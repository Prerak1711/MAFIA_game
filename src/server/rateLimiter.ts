import type express from 'express';

export interface RateLimitPolicy {
  windowMs: number;
  maxPerUid?: number;
  maxPerIp: number;
  message?: string;
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSec: number;
  remaining: number;
}

/**
 * Pluggable backing store interface.
 * Defaults to a bounded in-memory sliding window store for single-instance Render deployments.
 * For horizontally scaled multi-instance Render deployments, wire a Redis-backed implementation
 * using REDIS_URL (e.g., atomic ZREMRANGEBYSCORE/ZADD/PEXPIRE).
 */
export interface RateLimitStore {
  consume(key: string, maxRequests: number, windowMs: number, nowMs: number): Promise<RateLimitResult>;
}

export class MemoryRateLimitStore implements RateLimitStore {
  private buckets = new Map<string, number[]>();
  private maxTrackedKeys: number;
  private lastCleanupMs = 0;

  constructor(maxTrackedKeys = 20_000) {
    this.maxTrackedKeys = maxTrackedKeys;
  }

  async consume(
    key: string,
    maxRequests: number,
    windowMs: number,
    nowMs: number
  ): Promise<RateLimitResult> {
    this.maybePrune(nowMs);

    const existing = this.buckets.get(key) ?? [];
    const fresh = existing.filter((ts) => nowMs - ts < windowMs);

    if (fresh.length >= maxRequests) {
      const oldest = fresh[0] ?? nowMs;
      const retryAfterMs = Math.max(1000, windowMs - (nowMs - oldest));
      this.buckets.set(key, fresh);
      return {
        allowed: false,
        retryAfterSec: Math.ceil(retryAfterMs / 1000),
        remaining: 0,
      };
    }

    fresh.push(nowMs);
    this.buckets.set(key, fresh);
    return {
      allowed: true,
      retryAfterSec: 0,
      remaining: Math.max(0, maxRequests - fresh.length),
    };
  }

  private maybePrune(nowMs: number): void {
    if (this.buckets.size < this.maxTrackedKeys && nowMs - this.lastCleanupMs < 60_000) {
      return;
    }
    this.lastCleanupMs = nowMs;
    const maxRetentionMs = 10 * 60_000;
    for (const [k, timestamps] of this.buckets.entries()) {
      const recent = timestamps.filter((ts) => nowMs - ts < maxRetentionMs);
      if (recent.length === 0) {
        this.buckets.delete(k);
      } else {
        this.buckets.set(k, recent);
      }
    }
    // Hard eviction cap against cardinality flood attacks
    if (this.buckets.size >= this.maxTrackedKeys) {
      const excess = this.buckets.size - Math.floor(this.maxTrackedKeys * 0.8);
      let removed = 0;
      for (const k of this.buckets.keys()) {
        this.buckets.delete(k);
        removed++;
        if (removed >= excess) break;
      }
    }
  }
}

export const RATE_LIMIT_POLICIES = {
  authProfile: {
    windowMs: 60_000,
    maxPerUid: 20,
    maxPerIp: 35,
    message: 'Too many profile or session requests. Please wait a moment.',
  },
  roomCreate: {
    windowMs: 60_000,
    maxPerUid: 6,
    maxPerIp: 12,
    message: 'Too many room creation attempts. Please wait before creating another room.',
  },
  roomJoin: {
    windowMs: 60_000,
    maxPerUid: 15,
    maxPerIp: 25,
    message: 'Too many room join attempts. Please wait a moment.',
  },
  roomJoinFailed: {
    windowMs: 5 * 60_000,
    maxPerUid: 8,
    maxPerIp: 15,
    message: 'Too many invalid room codes. Please wait a few minutes.',
  },
  roomBrowse: {
    windowMs: 60_000,
    maxPerUid: 30,
    maxPerIp: 60,
    message: 'Too many room list refreshes. Please wait a moment.',
  },
  roomAdmin: {
    windowMs: 30_000,
    maxPerUid: 15,
    maxPerIp: 30,
    message: 'Too many lobby management actions. Slow down.',
  },
  reaction: {
    windowMs: 15_000,
    maxPerUid: 10,
    maxPerIp: 20,
    message: 'You are sending reactions too quickly.',
  },
  gameAction: {
    windowMs: 10_000,
    maxPerUid: 15,
    maxPerIp: 30,
    message: 'Too many game actions in a short time.',
  },
  chatMessage: {
    windowMs: 10_000,
    maxPerUid: 8,
    maxPerIp: 20,
    message: 'You are sending messages too quickly. Please pause for a moment.',
  },
  gameAdvance: {
    windowMs: 15_000,
    maxPerUid: 6,
    maxPerIp: 12,
    message: 'Too many phase advance requests.',
  },
  wsConnect: {
    windowMs: 60_000,
    maxPerUid: 12,
    maxPerIp: 20,
    message: 'Too many WebSocket connection attempts.',
  },
  publicRead: {
    windowMs: 60_000,
    maxPerIp: 60,
    message: 'Too many requests. Please try again shortly.',
  },
  voiceToken: {
    windowMs: 60_000,
    maxPerUid: 20,
    maxPerIp: 40,
    message: 'Too many voice channel token requests. Please wait a moment.',
  },
} as const satisfies Record<string, RateLimitPolicy>;

export type RateLimitPolicyName = keyof typeof RATE_LIMIT_POLICIES;

export function normalizeClientIp(rawIp: string | undefined): string {
  if (!rawIp) return 'unknown';
  const trimmed = rawIp.trim();
  if (trimmed.startsWith('::ffff:')) {
    return trimmed.slice(7);
  }
  return trimmed.slice(0, 64);
}

export class RateLimiterService {
  private store: RateLimitStore;
  private policies: Record<RateLimitPolicyName, RateLimitPolicy>;
  private nowFn: () => number;

  constructor(options?: {
    store?: RateLimitStore;
    policies?: Partial<Record<RateLimitPolicyName, RateLimitPolicy>>;
    nowFn?: () => number;
  }) {
    this.store = options?.store ?? new MemoryRateLimitStore();
    this.policies = { ...RATE_LIMIT_POLICIES, ...(options?.policies ?? {}) };
    this.nowFn = options?.nowFn ?? (() => Date.now());
  }

  async check(
    policyName: RateLimitPolicyName,
    identity: { uid?: string | null; ip?: string | null }
  ): Promise<RateLimitResult & { message: string }> {
    const policy = this.policies[policyName];
    const now = this.nowFn();
    let remaining = Number.POSITIVE_INFINITY;

    if (identity.ip) {
      const safeIp = normalizeClientIp(identity.ip);
      const ipRes = await this.store.consume(
        `rl:${policyName}:ip:${safeIp}`,
        policy.maxPerIp,
        policy.windowMs,
        now
      );
      if (!ipRes.allowed) {
        return {
          ...ipRes,
          message: policy.message ?? 'Rate limit exceeded. Please wait.',
        };
      }
      remaining = Math.min(remaining, ipRes.remaining);
    }

    if (identity.uid && policy.maxPerUid !== undefined) {
      const uidRes = await this.store.consume(
        `rl:${policyName}:uid:${identity.uid}`,
        policy.maxPerUid,
        policy.windowMs,
        now
      );
      if (!uidRes.allowed) {
        return {
          ...uidRes,
          message: policy.message ?? 'Rate limit exceeded. Please wait.',
        };
      }
      remaining = Math.min(remaining, uidRes.remaining);
    }

    return {
      allowed: true,
      retryAfterSec: 0,
      remaining: Number.isFinite(remaining) ? remaining : 0,
      message: '',
    };
  }

  middleware(policyName: RateLimitPolicyName): express.RequestHandler {
    return async (req, res, next) => {
      try {
        const uid = req.auth?.uid ?? null;
        const ip = normalizeClientIp(req.ip ?? req.socket.remoteAddress);
        const result = await this.check(policyName, { uid, ip });
        if (!result.allowed) {
          res.setHeader('Retry-After', String(result.retryAfterSec));
          res.status(429).json({
            error: {
              code: 'RATE_LIMITED',
              message: result.message,
            },
          });
          return;
        }
        next();
      } catch {
        // Fail closed on unexpected limiter store errors for write endpoints
        res.status(429).json({
          error: {
            code: 'RATE_LIMITED',
            message: 'Unable to process request right now. Please try again.',
          },
        });
      }
    };
  }
}
