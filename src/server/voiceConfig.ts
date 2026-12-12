export interface LiveKitConfig {
  /** WebSocket URL passed to clients (wss://... or ws://...) */
  wsUrl: string;
  /** HTTP(S) URL used by LiveKit RoomServiceClient on the backend */
  httpUrl: string;
  apiKey: string;
  apiSecret: string;
  /** Secret key used for HMAC-SHA256 derivation of opaque LiveKit room names */
  roomHmacSecret: string;
}

/**
 * Normalizes a LiveKit server URL into matching WebSocket (`wss://`) and HTTP (`https://`) forms.
 */
export function normalizeLiveKitUrls(rawUrl: string): { wsUrl: string; httpUrl: string } | null {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol !== 'wss:' &&
      parsed.protocol !== 'ws:' &&
      parsed.protocol !== 'https:' &&
      parsed.protocol !== 'http:'
    ) {
      return null;
    }

    const isSecure = parsed.protocol === 'wss:' || parsed.protocol === 'https:';
    const wsProto = isSecure ? 'wss:' : 'ws:';
    const httpProto = isSecure ? 'https:' : 'http:';
    const basePath = parsed.pathname === '/' ? '' : parsed.pathname;

    return {
      wsUrl: `${wsProto}//${parsed.host}${basePath}`,
      httpUrl: `${httpProto}//${parsed.host}${basePath}`,
    };
  } catch {
    return null;
  }
}

function cleanEnvValue(raw: string | undefined): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export interface LiveKitConfigDiagnostics {
  enabled: boolean;
  reason: 'ok' | 'explicitly_disabled' | 'missing_vars' | 'invalid_url';
  missing: string[];
}

/**
 * Returns non-secret startup diagnostics for LiveKit configuration.
 */
export function getLiveKitConfigDiagnostics(
  env: Record<string, string | undefined> = process.env
): LiveKitConfigDiagnostics {
  const explicitToggle = cleanEnvValue(env.VOICE_CHAT_ENABLED).toLowerCase();
  if (explicitToggle === 'false' || explicitToggle === '0' || explicitToggle === 'off') {
    return { enabled: false, reason: 'explicitly_disabled', missing: [] };
  }

  const rawUrl = cleanEnvValue(env.LIVEKIT_URL) || cleanEnvValue(env.LIVEKIT_WS_URL);
  const apiKey = cleanEnvValue(env.LIVEKIT_API_KEY);
  const apiSecret = cleanEnvValue(env.LIVEKIT_API_SECRET);

  const missing: string[] = [];
  if (!rawUrl) missing.push('LIVEKIT_URL');
  if (!apiKey) missing.push('LIVEKIT_API_KEY');
  if (!apiSecret) missing.push('LIVEKIT_API_SECRET');

  if (missing.length > 0) {
    return { enabled: false, reason: 'missing_vars', missing };
  }

  if (!normalizeLiveKitUrls(rawUrl)) {
    return { enabled: false, reason: 'invalid_url', missing: [] };
  }

  return { enabled: true, reason: 'ok', missing: [] };
}

/**
 * Reads LiveKit Cloud configuration from backend environment variables only.
 * Returns null gracefully when voice chat is disabled or credentials are absent.
 */
export function getLiveKitConfig(
  env: Record<string, string | undefined> = process.env
): LiveKitConfig | null {
  const explicitToggle = cleanEnvValue(env.VOICE_CHAT_ENABLED).toLowerCase();
  if (explicitToggle === 'false' || explicitToggle === '0' || explicitToggle === 'off') {
    return null;
  }

  const rawUrl = cleanEnvValue(env.LIVEKIT_URL) || cleanEnvValue(env.LIVEKIT_WS_URL);
  const apiKey = cleanEnvValue(env.LIVEKIT_API_KEY);
  const apiSecret = cleanEnvValue(env.LIVEKIT_API_SECRET);

  if (!rawUrl || !apiKey || !apiSecret) {
    return null;
  }

  const normalized = normalizeLiveKitUrls(rawUrl);
  if (!normalized) {
    return null;
  }

  const roomHmacSecret = cleanEnvValue(env.LIVEKIT_ROOM_HMAC_SECRET) || apiSecret;

  return {
    wsUrl: normalized.wsUrl,
    httpUrl: normalized.httpUrl,
    apiKey,
    apiSecret,
    roomHmacSecret,
  };
}
