import type http from 'node:http';
import type express from 'express';
import {
  AuthVerificationError,
  verifyFirebaseIdToken,
  type TokenVerifier,
  type VerifiedFirebaseUser,
} from './firebaseAdmin.ts';

declare global {
  namespace Express {
    interface Request {
      auth?: VerifiedFirebaseUser;
    }
  }
}

export const WS_SUBPROTOCOL = 'mafia-v1';
export const WS_BEARER_PREFIX = 'bearer.';

/**
 * Extracts a Bearer JWT strictly from the Authorization header.
 * Never reads x-user-id, query strings, or request body fields.
 */
export function extractBearerToken(authorizationHeader?: string): string | null {
  if (!authorizationHeader || typeof authorizationHeader !== 'string') return null;
  const match = /^Bearer\s+(\S+)$/i.exec(authorizationHeader.trim());
  return match ? match[1] : null;
}

/**
 * Extracts a Firebase ID token during the WebSocket HTTP upgrade handshake.
 * Accepts either:
 *  1. `Authorization: Bearer <token>` header (non-browser/service/test clients)
 *  2. `Sec-WebSocket-Protocol: mafia-v1, bearer.<token>` (browsers, without leaking tokens in URLs)
 *
 * Explicitly rejects URL query parameters (`?userId=...` / `?token=...`).
 */
export function extractWebSocketToken(req: http.IncomingMessage): string | null {
  const fromHeader = extractBearerToken(req.headers.authorization);
  if (fromHeader) return fromHeader;

  const rawProto = req.headers['sec-websocket-protocol'];
  if (typeof rawProto === 'string') {
    const parts = rawProto
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    for (const part of parts) {
      if (part.startsWith(WS_BEARER_PREFIX) && part.length > WS_BEARER_PREFIX.length + 10) {
        return part.slice(WS_BEARER_PREFIX.length);
      }
    }
  }

  return null;
}

/**
 * Express middleware that requires a valid Firebase ID token on every protected endpoint.
 * Attaches the verified user (`req.auth`) and never trusts `x-user-id`.
 */
export function createRequireAuthMiddleware(
  verifyToken: TokenVerifier = verifyFirebaseIdToken
): express.RequestHandler {
  return async (req, res, next) => {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      res.status(401).json({
        error: {
          code: 'AUTH_REQUIRED',
          message: 'Authentication required. Please sign in to continue.',
        },
      });
      return;
    }

    try {
      req.auth = await verifyToken(token);
      next();
    } catch (err) {
      if (err instanceof AuthVerificationError) {
        res.status(err.status).json({
          error: {
            code: err.code,
            message: err.message,
          },
        });
        return;
      }
      res.status(401).json({
        error: {
          code: 'INVALID_TOKEN',
          message: 'Invalid authentication token.',
        },
      });
    }
  };
}

/**
 * Helper to read the verified UID from an authenticated Express request.
 * Throws 401 if somehow invoked without requireAuth middleware.
 */
export function requireVerifiedUid(req: express.Request): string {
  const uid = req.auth?.uid;
  if (!uid) {
    throw new AuthVerificationError('AUTH_REQUIRED', 'Authentication required.', 401);
  }
  return uid;
}
