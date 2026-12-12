import fs from 'node:fs';
import path from 'node:path';
import {
  cert,
  getApp,
  getApps,
  initializeApp,
  type App,
  type ServiceAccount,
} from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

export interface VerifiedFirebaseUser {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
}

export type TokenVerifier = (token: string) => Promise<VerifiedFirebaseUser>;

export class AuthVerificationError extends Error {
  status: number;
  code: 'AUTH_REQUIRED' | 'INVALID_TOKEN' | 'TOKEN_EXPIRED' | 'AUTH_UNAVAILABLE';

  constructor(
    code: 'AUTH_REQUIRED' | 'INVALID_TOKEN' | 'TOKEN_EXPIRED' | 'AUTH_UNAVAILABLE',
    message: string,
    status = 401
  ) {
    super(message);
    this.code = code;
    this.status = status;
    this.name = 'AuthVerificationError';
  }
}

interface AppletFirebaseConfig {
  projectId?: string;
}

function readFallbackProjectId(): string | null {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) return null;
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as AppletFirebaseConfig;
    const pid = parsed.projectId?.trim();
    if (!pid || pid === 'remixed-project-id' || pid === 'DEFAULT_GHP_PROJECT') {
      return null;
    }
    return pid;
  } catch {
    return null;
  }
}

function parseServiceAccountFromEnv(): ServiceAccount | null {
  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (rawJson) {
    try {
      const decoded = rawJson.startsWith('{')
        ? rawJson
        : Buffer.from(rawJson, 'base64').toString('utf8');
      const parsed = JSON.parse(decoded) as {
        project_id?: string;
        projectId?: string;
        client_email?: string;
        clientEmail?: string;
        private_key?: string;
        privateKey?: string;
      };
      const projectId = parsed.project_id ?? parsed.projectId;
      const clientEmail = parsed.client_email ?? parsed.clientEmail;
      const privateKey = (parsed.private_key ?? parsed.privateKey)?.replace(/\\n/g, '\n');
      if (projectId && clientEmail && privateKey) {
        return { projectId, clientEmail, privateKey };
      }
    } catch {
      console.error(
        JSON.stringify({
          level: 'error',
          event: 'firebase_admin_env_parse_failed',
          detail: 'FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON or base64 JSON.',
        })
      );
    }
  }

  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n').trim();

  if (projectId && clientEmail && privateKey) {
    return { projectId, clientEmail, privateKey };
  }

  return null;
}

let cachedHasServiceAccount = false;

/**
 * Initializes the Firebase Admin SDK singleton safely.
 * - Uses Render service account environment variables when configured.
 * - Otherwise initializes with projectId alone, which is sufficient for
 *   cryptographic verifyIdToken(token) against Google's public JWKS without IAM.
 */
export function getFirebaseAdminApp(): App {
  if (getApps().length > 0) {
    return getApp();
  }

  const serviceAccount = parseServiceAccountFromEnv();
  if (serviceAccount) {
    cachedHasServiceAccount = true;
    return initializeApp({
      credential: cert(serviceAccount),
      projectId: serviceAccount.projectId,
    });
  }

  const projectId = process.env.FIREBASE_PROJECT_ID?.trim() || readFallbackProjectId();
  if (!projectId) {
    throw new AuthVerificationError(
      'AUTH_UNAVAILABLE',
      'Authentication service is not configured.',
      503
    );
  }

  cachedHasServiceAccount = false;
  return initializeApp({ projectId });
}

const JWT_FORMAT_REGEX = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const MAX_TOKEN_LENGTH = 8192;

/**
 * Verifies a Firebase ID token using Firebase Admin SDK.
 * Never trusts client-provided UIDs; extracts UID exclusively from the verified JWT.
 */
export async function verifyFirebaseIdToken(token: string): Promise<VerifiedFirebaseUser> {
  const trimmed = typeof token === 'string' ? token.trim() : '';
  if (!trimmed || trimmed.length > MAX_TOKEN_LENGTH || !JWT_FORMAT_REGEX.test(trimmed)) {
    throw new AuthVerificationError('INVALID_TOKEN', 'Invalid authentication token.', 401);
  }

  try {
    const app = getFirebaseAdminApp();
    // Token revocation checks require IAM credentials; only enable when service account + flag are set.
    const checkRevoked =
      cachedHasServiceAccount && process.env.FIREBASE_CHECK_REVOKED === 'true';
    const decoded = await getAuth(app).verifyIdToken(trimmed, checkRevoked);

    if (!decoded?.uid || typeof decoded.uid !== 'string' || decoded.uid.length > 128) {
      throw new AuthVerificationError('INVALID_TOKEN', 'Invalid authentication token.', 401);
    }

    return {
      uid: decoded.uid,
      email: typeof decoded.email === 'string' ? decoded.email : null,
      emailVerified: Boolean(decoded.email_verified),
      name: typeof decoded.name === 'string' ? decoded.name : null,
    };
  } catch (err) {
    if (err instanceof AuthVerificationError) throw err;

    const code = (err as { code?: string })?.code ?? '';
    if (code === 'auth/id-token-expired') {
      throw new AuthVerificationError(
        'TOKEN_EXPIRED',
        'Authentication session expired. Please sign in again.',
        401
      );
    }
    if (code === 'auth/id-token-revoked') {
      throw new AuthVerificationError(
        'INVALID_TOKEN',
        'Authentication session has been revoked.',
        401
      );
    }

    throw new AuthVerificationError(
      'INVALID_TOKEN',
      'Invalid or unauthorized authentication token.',
      401
    );
  }
}
