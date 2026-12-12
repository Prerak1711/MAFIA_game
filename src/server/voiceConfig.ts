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

/**
 * Reads LiveKit Cloud configuration from backend environment variables only.
 * Returns null gracefully when voice chat is disabled or credentials are absent.
 */
export function getLiveKitConfig(
  env: Record<string, string | undefined> = process.env
): LiveKitConfig | null {
  const explicitToggle = env.VOICE_CHAT_ENABLED?.trim().toLowerCase();
  if (explicitToggle === 'false' || explicitToggle === '0' || explicitToggle === 'off') {
    return null;
  }

  const rawUrl = env.LIVEKIT_URL?.trim() ?? '';
  const apiKey = env.LIVEKIT_API_KEY?.trim() ?? '';
  const apiSecret = env.LIVEKIT_API_SECRET?.trim() ?? '';

  if (!rawUrl || !apiKey || !apiSecret) {
    return null;
  }

  const normalized = normalizeLiveKitUrls(rawUrl);
  if (!normalized) {
    return null;
  }

  const roomHmacSecret = env.LIVEKIT_ROOM_HMAC_SECRET?.trim() || apiSecret;

  return {
    wsUrl: normalized.wsUrl,
    httpUrl: normalized.httpUrl,
    apiKey,
    apiSecret,
    roomHmacSecret,
  };
}
