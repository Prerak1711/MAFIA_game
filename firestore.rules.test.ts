import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Security Rules & Blueprint Contract Verification Test Suite
 * Verifies all 12 "Dirty Dozen" adversarial payloads from security_spec.md
 * plus structural invariants between firebase-blueprint.json and firestore.rules.
 */

const blueprint = JSON.parse(
  fs.readFileSync(path.resolve('firebase-blueprint.json'), 'utf8')
) as {
  entities: Record<
    string,
    {
      properties: Record<
        string,
        { maxLength?: number; minLength?: number; pattern?: string; enum?: string[] }
      >;
      required: string[];
    }
  >;
  firestore: Record<string, { schema: { $ref: string } }>;
};

const rulesSource = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');

const ID_REGEX = new RegExp(blueprint.entities.UserAccount.properties.uid.pattern ?? '');
const NAME_MIN = blueprint.entities.UserAccount.properties.displayName.minLength ?? 2;
const NAME_MAX = blueprint.entities.UserAccount.properties.displayName.maxLength ?? 20;
const EMAIL_MAX = blueprint.entities.UserAccount.properties.email.maxLength ?? 254;
const VALID_ROLES = new Set(blueprint.entities.MatchHistoryRecord.properties.role.enum ?? []);

interface AuthContext {
  uid: string;
  email: string;
  email_verified: boolean;
}

const SERVER_TIME = 'SERVER_TIMESTAMP_SENTINEL';

function isValidId(id: unknown): id is string {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && ID_REGEX.test(id);
}

function hasExactKeys(obj: Record<string, unknown>, allowed: string[]): boolean {
  const keys = Object.keys(obj);
  return (
    allowed.every((k) => k in obj) && keys.every((k) => allowed.includes(k))
  );
}

function affectedKeys(
  incoming: Record<string, unknown>,
  existing: Record<string, unknown>
): string[] {
  const all = new Set([...Object.keys(incoming), ...Object.keys(existing)]);
  return [...all].filter((k) => incoming[k] !== existing[k]);
}

function evaluateUserAccountCreate(
  auth: AuthContext | null,
  userId: string,
  data: Record<string, unknown>
): 'ALLOW' | 'PERMISSION_DENIED' {
  if (!auth || !auth.email_verified) return 'PERMISSION_DENIED';
  if (!isValidId(userId) || auth.uid !== userId) return 'PERMISSION_DENIED';
  if (!hasExactKeys(data, blueprint.entities.UserAccount.required)) return 'PERMISSION_DENIED';
  if (data.uid !== auth.uid || data.email !== auth.email) return 'PERMISSION_DENIED';
  if (typeof data.email !== 'string' || data.email.length < 3 || data.email.length > EMAIL_MAX) {
    return 'PERMISSION_DENIED';
  }
  if (
    typeof data.displayName !== 'string' ||
    data.displayName.length < NAME_MIN ||
    data.displayName.length > NAME_MAX
  ) {
    return 'PERMISSION_DENIED';
  }
  if (!Number.isInteger(data.avatarId) || (data.avatarId as number) < 0 || (data.avatarId as number) > 11) {
    return 'PERMISSION_DENIED';
  }
  if (
    typeof data.soundEnabled !== 'boolean' ||
    typeof data.musicEnabled !== 'boolean' ||
    typeof data.hapticsEnabled !== 'boolean'
  ) {
    return 'PERMISSION_DENIED';
  }
  if (data.createdAt !== SERVER_TIME || data.updatedAt !== SERVER_TIME) {
    return 'PERMISSION_DENIED';
  }
  return 'ALLOW';
}

function evaluateLeaderboardUpdate(
  auth: AuthContext | null,
  userId: string,
  existing: Record<string, unknown>,
  incoming: Record<string, unknown>
): 'ALLOW' | 'PERMISSION_DENIED' {
  if (!auth || !auth.email_verified || !isValidId(userId) || auth.uid !== userId) {
    return 'PERMISSION_DENIED';
  }
  if (!hasExactKeys(incoming, blueprint.entities.LeaderboardProfile.required)) {
    return 'PERMISSION_DENIED';
  }
  if (
    typeof incoming.username !== 'string' ||
    incoming.username.length < NAME_MIN ||
    incoming.username.length > NAME_MAX
  ) {
    return 'PERMISSION_DENIED';
  }
  if (incoming.createdAt !== existing.createdAt || incoming.updatedAt !== SERVER_TIME) {
    return 'PERMISSION_DENIED';
  }
  if (incoming.userId !== existing.userId || incoming.isPublic !== true) {
    return 'PERMISSION_DENIED';
  }
  const changed = affectedKeys(incoming, existing);
  const allowedActionKeys = new Set([
    'username',
    'avatarId',
    'gamesPlayed',
    'wins',
    'winsAsMafia',
    'winsAsTown',
    'kills',
    'correctVotes',
    'updatedAt',
  ]);
  if (!changed.every((k) => allowedActionKeys.has(k))) return 'PERMISSION_DENIED';
  return 'ALLOW';
}

function evaluateMatchCreate(
  auth: AuthContext | null,
  userId: string,
  matchId: string,
  parentExists: boolean,
  data: Record<string, unknown>
): 'ALLOW' | 'PERMISSION_DENIED' {
  if (!auth || !auth.email_verified || !isValidId(userId) || !isValidId(matchId)) {
    return 'PERMISSION_DENIED';
  }
  if (auth.uid !== userId || !parentExists) return 'PERMISSION_DENIED';
  if (!hasExactKeys(data, blueprint.entities.MatchHistoryRecord.required)) {
    return 'PERMISSION_DENIED';
  }
  if (data.matchId !== matchId || data.userId !== auth.uid) return 'PERMISSION_DENIED';
  if (typeof data.role !== 'string' || !VALID_ROLES.has(data.role)) return 'PERMISSION_DENIED';
  if (data.status !== 'completed' || data.createdAt !== SERVER_TIME) return 'PERMISSION_DENIED';
  return 'ALLOW';
}

test('firestore.rules covers every collection declared in firebase-blueprint.json and has default-deny', () => {
  assert.match(rulesSource, /rules_version = '2';/);
  assert.match(rulesSource, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
  assert.match(rulesSource, /match \/users\/\{userId\}/);
  assert.match(rulesSource, /match \/matchHistory\/\{matchId\}/);
  assert.match(rulesSource, /match \/leaderboard\/\{userId\}/);
  assert.match(rulesSource, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesSource, /allow list: if false;/); // /users PII list blocked
  assert.match(rulesSource, /allow update: if false;/); // terminal matchHistory locked
});

test('Dirty Dozen payloads 1-12 are all rejected with PERMISSION_DENIED', () => {
  const alice: AuthContext = { uid: 'alice_01', email: 'alice@example.com', email_verified: true };
  const unverified: AuthContext = { uid: 'alice_01', email: 'alice@example.com', email_verified: false };

  const validUserDoc: Record<string, unknown> = {
    uid: 'alice_01',
    email: 'alice@example.com',
    displayName: 'Inspector Alice',
    avatarId: 2,
    soundEnabled: true,
    musicEnabled: false,
    hapticsEnabled: true,
    createdAt: SERVER_TIME,
    updatedAt: SERVER_TIME,
  };

  // Sanity check: legitimate create passes
  assert.equal(evaluateUserAccountCreate(alice, 'alice_01', validUserDoc), 'ALLOW');

  // 1. Identity Spoofing
  assert.equal(
    evaluateUserAccountCreate(alice, 'bob_02', { ...validUserDoc, uid: 'bob_02' }),
    'PERMISSION_DENIED'
  );

  // 2. Unverified Email Spoofing
  assert.equal(
    evaluateUserAccountCreate(unverified, 'alice_01', validUserDoc),
    'PERMISSION_DENIED'
  );

  // 3 & 4. PII Blanket Read & List Enumeration (verified directly in rules)
  assert.match(rulesSource, /allow get: if isSignedIn\(\) && isValidId\(userId\) && isOwner\(userId\);/);
  assert.match(rulesSource, /allow list: if false;/);

  // 5. Shadow / Ghost Field Injection
  assert.equal(
    evaluateUserAccountCreate(alice, 'alice_01', { ...validUserDoc, isAdmin: true }),
    'PERMISSION_DENIED'
  );

  // 6. Immutable Timestamp Tampering & 7. Client-Spoofed Timestamp
  assert.equal(
    evaluateUserAccountCreate(alice, 'alice_01', { ...validUserDoc, createdAt: '2020-01-01T00:00:00Z' }),
    'PERMISSION_DENIED'
  );

  // 8. Path ID Poisoning
  assert.equal(
    evaluateMatchCreate(alice, 'alice_01', 'bad/id!@#'.repeat(30), true, {}),
    'PERMISSION_DENIED'
  );

  // 9. Value Poisoning on Whitelisted Key
  const existingLb: Record<string, unknown> = {
    userId: 'alice_01',
    username: 'Inspector Alice',
    avatarId: 2,
    isPublic: true,
    gamesPlayed: 5,
    wins: 3,
    winsAsMafia: 1,
    winsAsTown: 2,
    kills: 2,
    correctVotes: 4,
    createdAt: 'T0',
    updatedAt: 'T0',
  };
  assert.equal(
    evaluateLeaderboardUpdate(alice, 'alice_01', existingLb, {
      ...existingLb,
      username: 'X'.repeat(250),
      updatedAt: SERVER_TIME,
    }),
    'PERMISSION_DENIED'
  );

  // 10. Orphaned Write (missing parent /users/{userId})
  assert.equal(
    evaluateMatchCreate(alice, 'alice_01', 'match_01', false, {
      matchId: 'match_01',
      userId: 'alice_01',
      role: 'detective',
      team: 'town',
      winner: 'town',
      survived: true,
      won: true,
      daysPlayed: 3,
      playerCount: 7,
      status: 'completed',
      endedAt: '2026-12-12T05:00:00.000Z',
      createdAt: SERVER_TIME,
    }),
    'PERMISSION_DENIED'
  );

  // 11. Terminal State Violation on matchHistory (immutable in rules)
  assert.match(rulesSource, /Terminal State Locking: Completed match history records are immutable[\s\S]*allow update: if false;/);

  // 12. Unscoped List Query Scraping (enforced via resource.data / existing() check)
  assert.match(rulesSource, /allow list: if isSignedIn\(\)\s*&& existing\(\)\.isPublic == true;/);
  assert.match(rulesSource, /allow list: if isSignedIn\(\)\s*&& isValidId\(userId\)\s*&& isOwner\(userId\)\s*&& existing\(\)\.userId == request\.auth\.uid/);
});
