import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  GameHistoryEntry,
  LeaderboardEntry,
  MatchWinner,
  PlayerStats,
  Profile,
  Role,
  Team,
} from '../shared/types';
import { clampVolume, type AudioSettings } from './audio';

// =============================================================================
// Blueprint-Synchronized Constraints (verbatim from firebase-blueprint.json)
// =============================================================================
export const BLUEPRINT_ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;
export const BLUEPRINT_ID_MAX_LEN = 128;
export const BLUEPRINT_USERNAME_MIN_LEN = 2;
export const BLUEPRINT_USERNAME_MAX_LEN = 20;
export const BLUEPRINT_EMAIL_MAX_LEN = 254;
export const BLUEPRINT_AVATAR_MIN = 0;
export const BLUEPRINT_AVATAR_MAX = 11;
export const BLUEPRINT_STAT_MAX = 100000;
export const BLUEPRINT_DAYS_MIN = 1;
export const BLUEPRINT_DAYS_MAX = 100;
export const BLUEPRINT_PLAYERS_MIN = 5;
export const BLUEPRINT_PLAYERS_MAX = 15;
const VALID_ROLES = new Set<Role>([
  'mafia',
  'godfather',
  'detective',
  'doctor',
  'civilian',
  'jester',
]);
const VALID_TEAMS = new Set<Team>(['mafia', 'town', 'neutral']);
const VALID_WINNERS = new Set<MatchWinner>(['mafia', 'town']);

export function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, BLUEPRINT_ID_MAX_LEN);
  return cleaned.length > 0 && BLUEPRINT_ID_PATTERN.test(cleaned)
    ? cleaned
    : `id_${Date.now()}`;
}

export function sanitizeUsername(raw: string | null | undefined): string {
  const trimmed = (raw ?? '').trim().slice(0, BLUEPRINT_USERNAME_MAX_LEN);
  if (trimmed.length >= BLUEPRINT_USERNAME_MIN_LEN) return trimmed;
  return 'Syndicate Agent';
}

export function sanitizeAvatarId(raw: number | null | undefined): number {
  const n = Math.floor(Number(raw ?? 0));
  if (!Number.isFinite(n)) return 0;
  return Math.max(BLUEPRINT_AVATAR_MIN, Math.min(BLUEPRINT_AVATAR_MAX, n));
}

function clampStat(raw: number | undefined): number {
  const n = Math.floor(Number(raw ?? 0));
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(BLUEPRINT_STAT_MAX, n));
}

export function sanitizeStats(userId: string, stats: Partial<PlayerStats>): PlayerStats {
  const gamesPlayed = clampStat(stats.games_played);
  const wins = Math.min(gamesPlayed, clampStat(stats.wins));
  const rawMafia = clampStat(stats.wins_as_mafia);
  const rawTown = clampStat(stats.wins_as_town);
  const winsAsMafia = Math.min(wins, rawMafia);
  const winsAsTown = Math.min(Math.max(0, wins - winsAsMafia), rawTown);

  return {
    user_id: userId,
    games_played: gamesPlayed,
    wins,
    wins_as_mafia: winsAsMafia,
    wins_as_town: winsAsTown,
    kills: clampStat(stats.kills),
    correct_votes: clampStat(stats.correct_votes),
  };
}

export function mergeMonotonicStats(
  userId: string,
  cloud: Partial<PlayerStats>,
  local: Partial<PlayerStats>
): PlayerStats {
  return sanitizeStats(userId, {
    games_played: Math.max(cloud.games_played ?? 0, local.games_played ?? 0),
    wins: Math.max(cloud.wins ?? 0, local.wins ?? 0),
    wins_as_mafia: Math.max(cloud.wins_as_mafia ?? 0, local.wins_as_mafia ?? 0),
    wins_as_town: Math.max(cloud.wins_as_town ?? 0, local.wins_as_town ?? 0),
    kills: Math.max(cloud.kills ?? 0, local.kills ?? 0),
    correct_votes: Math.max(cloud.correct_votes ?? 0, local.correct_votes ?? 0),
  });
}

export interface CloudHydrationResult {
  profile: Profile;
  stats: PlayerStats;
  audioSettings: AudioSettings;
  history: GameHistoryEntry[];
}

export async function hydrateAndEnsureCloudAccount(
  user: User,
  defaults: {
    displayName?: string | null;
    avatarId?: number;
    audioSettings: AudioSettings;
    localStats?: PlayerStats;
  }
): Promise<CloudHydrationResult> {
  const uid = user.uid;
  const userPath = `users/${uid}`;
  const lbPath = `leaderboard/${uid}`;
  const userRef = doc(db, 'users', uid);
  const lbRef = doc(db, 'leaderboard', uid);

  let userSnap;
  try {
    userSnap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  let lbSnap;
  try {
    lbSnap = await getDoc(lbRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, lbPath);
  }

  const email = (user.email ?? '').trim().slice(0, BLUEPRINT_EMAIL_MAX_LEN);
  const existingUser = userSnap.exists() ? userSnap.data() : null;
  const existingLb = lbSnap.exists() ? lbSnap.data() : null;

  const displayName = sanitizeUsername(
    (existingUser?.displayName as string | undefined) ??
      defaults.displayName ??
      user.displayName ??
      email.split('@')[0]
  );
  const avatarId = sanitizeAvatarId(
    (existingUser?.avatarId as number | undefined) ?? defaults.avatarId ?? 0
  );
  const audioSettings: AudioSettings = {
    soundEnabled:
      typeof existingUser?.soundEnabled === 'boolean'
        ? existingUser.soundEnabled
        : defaults.audioSettings.soundEnabled,
    musicEnabled:
      typeof existingUser?.musicEnabled === 'boolean'
        ? existingUser.musicEnabled
        : defaults.audioSettings.musicEnabled,
    musicVolume: clampVolume(defaults.audioSettings.musicVolume),
    hapticsEnabled:
      typeof existingUser?.hapticsEnabled === 'boolean'
        ? existingUser.hapticsEnabled
        : defaults.audioSettings.hapticsEnabled,
  };

  const cloudStats: Partial<PlayerStats> = existingLb
    ? {
        games_played: Number(existingLb.gamesPlayed ?? 0),
        wins: Number(existingLb.wins ?? 0),
        wins_as_mafia: Number(existingLb.winsAsMafia ?? 0),
        wins_as_town: Number(existingLb.winsAsTown ?? 0),
        kills: Number(existingLb.kills ?? 0),
        correct_votes: Number(existingLb.correctVotes ?? 0),
      }
    : {};

  const mergedStats = mergeMonotonicStats(uid, cloudStats, defaults.localStats ?? {});

  // Atomically create missing user and/or leaderboard docs in one batch (satisfies existsAfter)
  if ((!existingUser || !existingLb) && user.emailVerified && email.length >= 3) {
    const batch = writeBatch(db);
    if (!existingUser) {
      batch.set(userRef, {
        uid,
        email,
        displayName,
        avatarId,
        soundEnabled: audioSettings.soundEnabled,
        musicEnabled: audioSettings.musicEnabled,
        hapticsEnabled: audioSettings.hapticsEnabled,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    if (!existingLb) {
      batch.set(lbRef, {
        userId: uid,
        username: displayName,
        avatarId,
        isPublic: true,
        gamesPlayed: 0,
        wins: 0,
        winsAsMafia: 0,
        winsAsTown: 0,
        kills: 0,
        correctVotes: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `${userPath} & ${lbPath}`);
    }
  }

  const history = await fetchCloudMatchHistory(uid);

  return {
    profile: {
      id: uid,
      username: displayName,
      avatar_id: avatarId,
      created_at: new Date().toISOString(),
    },
    stats: mergedStats,
    audioSettings,
    history,
  };
}

export async function saveCloudProfile(
  user: User,
  username: string,
  avatarId: number,
  audioSettings: AudioSettings
): Promise<Profile> {
  const uid = user.uid;
  const cleanName = sanitizeUsername(username);
  const cleanAvatar = sanitizeAvatarId(avatarId);
  const userRef = doc(db, 'users', uid);
  const lbRef = doc(db, 'leaderboard', uid);
  const userPath = `users/${uid}`;
  const lbPath = `leaderboard/${uid}`;

  let userSnap;
  let lbSnap;
  try {
    [userSnap, lbSnap] = await Promise.all([getDoc(userRef), getDoc(lbRef)]);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `${userPath} & ${lbPath}`);
  }

  const email = (user.email ?? '').trim().slice(0, BLUEPRINT_EMAIL_MAX_LEN);
  const batch = writeBatch(db);

  if (userSnap.exists()) {
    batch.update(userRef, {
      displayName: cleanName,
      avatarId: cleanAvatar,
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(userRef, {
      uid,
      email,
      displayName: cleanName,
      avatarId: cleanAvatar,
      soundEnabled: audioSettings.soundEnabled,
      musicEnabled: audioSettings.musicEnabled,
      hapticsEnabled: audioSettings.hapticsEnabled,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  if (lbSnap.exists()) {
    batch.update(lbRef, {
      username: cleanName,
      avatarId: cleanAvatar,
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(lbRef, {
      userId: uid,
      username: cleanName,
      avatarId: cleanAvatar,
      isPublic: true,
      gamesPlayed: 0,
      wins: 0,
      winsAsMafia: 0,
      winsAsTown: 0,
      kills: 0,
      correctVotes: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${userPath} & ${lbPath}`);
  }

  return {
    id: uid,
    username: cleanName,
    avatar_id: cleanAvatar,
    created_at: new Date().toISOString(),
  };
}

export async function saveCloudAudioSettings(
  user: User,
  audioSettings: AudioSettings
): Promise<void> {
  const uid = user.uid;
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }
  if (!snap.exists()) return;

  try {
    await updateDoc(userRef, {
      soundEnabled: Boolean(audioSettings.soundEnabled),
      musicEnabled: Boolean(audioSettings.musicEnabled),
      hapticsEnabled: Boolean(audioSettings.hapticsEnabled),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export async function syncCloudMatchOutcome(
  user: User,
  latestMatch: GameHistoryEntry | null,
  localStats: PlayerStats
): Promise<void> {
  const uid = user.uid;
  const lbRef = doc(db, 'leaderboard', uid);
  const lbPath = `leaderboard/${uid}`;

  let lbSnap;
  try {
    lbSnap = await getDoc(lbRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, lbPath);
  }

  if (!lbSnap.exists()) return;

  const existingLb = lbSnap.data();
  const existingGamesPlayed = Number(existingLb.gamesPlayed ?? 0);
  const existingWins = Number(existingLb.wins ?? 0);
  const existingWinsAsMafia = Number(existingLb.winsAsMafia ?? 0);
  const existingWinsAsTown = Number(existingLb.winsAsTown ?? 0);
  const existingKills = Number(existingLb.kills ?? 0);
  const existingCorrectVotes = Number(existingLb.correctVotes ?? 0);

  // Enforce bounded single-match increments to match Firestore security rules
  const merged = mergeMonotonicStats(
    uid,
    {
      games_played: existingGamesPlayed,
      wins: existingWins,
      wins_as_mafia: existingWinsAsMafia,
      wins_as_town: existingWinsAsTown,
      kills: existingKills,
      correct_votes: existingCorrectVotes,
    },
    localStats
  );

  const boundedGamesPlayed = Math.min(existingGamesPlayed + 1, merged.games_played);
  const gamesDelta = boundedGamesPlayed - existingGamesPlayed;
  const boundedWins = Math.min(existingWins + gamesDelta, merged.wins);
  const boundedWinsAsMafia = Math.min(existingWinsAsMafia + gamesDelta, merged.wins_as_mafia);
  const boundedWinsAsTown = Math.min(
    existingWinsAsTown + gamesDelta,
    Math.max(existingWinsAsTown, boundedWins - boundedWinsAsMafia),
    merged.wins_as_town
  );
  const boundedKills = Math.min(existingKills + 10, merged.kills);
  const boundedCorrectVotes = Math.min(existingCorrectVotes + 10, merged.correct_votes);

  const batch = writeBatch(db);
  let hasWrite = false;

  const statsChanged =
    boundedGamesPlayed > existingGamesPlayed ||
    boundedWins > existingWins ||
    boundedWinsAsMafia > existingWinsAsMafia ||
    boundedWinsAsTown > existingWinsAsTown ||
    boundedKills > existingKills ||
    boundedCorrectVotes > existingCorrectVotes;

  if (statsChanged) {
    batch.update(lbRef, {
      gamesPlayed: boundedGamesPlayed,
      wins: boundedWins,
      winsAsMafia: boundedWinsAsMafia,
      winsAsTown: boundedWinsAsTown,
      kills: boundedKills,
      correctVotes: boundedCorrectVotes,
      updatedAt: serverTimestamp(),
    });
    hasWrite = true;
  }

  if (latestMatch) {
    const matchId = sanitizeId(latestMatch.game_id);
    const matchPath = `users/${uid}/matchHistory/${matchId}`;
    const matchRef = doc(db, 'users', uid, 'matchHistory', matchId);

    let existingMatch;
    try {
      existingMatch = await getDoc(matchRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, matchPath);
    }

    if (!existingMatch.exists()) {
      const role: Role = VALID_ROLES.has(latestMatch.role) ? latestMatch.role : 'civilian';
      const team: Team =
        role === 'mafia' || role === 'godfather'
          ? 'mafia'
          : role === 'jester'
            ? 'neutral'
            : 'town';
      const winner: MatchWinner = VALID_WINNERS.has(latestMatch.winner)
        ? latestMatch.winner
        : 'town';
      const won = role === 'jester' ? Boolean(latestMatch.won) : team === winner;
      const daysPlayed = Math.max(
        BLUEPRINT_DAYS_MIN,
        Math.min(BLUEPRINT_DAYS_MAX, Math.floor(latestMatch.days_played || 1))
      );
      const playerCount = Math.max(
        BLUEPRINT_PLAYERS_MIN,
        Math.min(BLUEPRINT_PLAYERS_MAX, Math.floor(latestMatch.player_count || 5))
      );
      const endedAt = (latestMatch.ended_at || new Date().toISOString()).slice(0, 40);

      batch.set(matchRef, {
        matchId,
        userId: uid,
        role,
        team,
        winner,
        survived: Boolean(latestMatch.survived),
        won,
        daysPlayed,
        playerCount,
        status: 'completed',
        endedAt,
        createdAt: serverTimestamp(),
      });
      hasWrite = true;
    }
  }

  if (!hasWrite) return;

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, lbPath);
  }
}

export async function fetchCloudMatchHistory(uid: string): Promise<GameHistoryEntry[]> {
  const path = `users/${uid}/matchHistory`;
  try {
    const q = query(
      collection(db, 'users', uid, 'matchHistory'),
      where('userId', '==', uid),
      limit(30)
    );
    const snap = await getDocs(q);
    const items: GameHistoryEntry[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        game_id: String(data.matchId ?? d.id),
        user_id: String(data.userId ?? uid),
        role: (VALID_ROLES.has(data.role) ? data.role : 'civilian') as Role,
        team: (VALID_TEAMS.has(data.team) ? data.team : 'town') as Team,
        winner: (VALID_WINNERS.has(data.winner) ? data.winner : 'town') as MatchWinner,
        survived: Boolean(data.survived),
        won: Boolean(data.won),
        days_played: Number(data.daysPlayed ?? 1),
        player_count: Number(data.playerCount ?? 5),
        ended_at: String(data.endedAt ?? new Date().toISOString()),
      };
    });
    return items.sort(
      (a, b) => new Date(b.ended_at).getTime() - new Date(a.ended_at).getTime()
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeCloudLeaderboard(
  onUpdate: (entries: LeaderboardEntry[]) => void
): Unsubscribe {
  const path = 'leaderboard';
  const liveQuery = query(
    collection(db, path),
    where('isPublic', '==', true),
    limit(50)
  );

  return onSnapshot(
    liveQuery,
    (snapshot) => {
      const raw: LeaderboardEntry[] = snapshot.docs.map((d) => {
        const data = d.data();
        const gamesPlayed = Number(data.gamesPlayed ?? 0);
        const wins = Number(data.wins ?? 0);
        return {
          user_id: String(data.userId ?? d.id),
          username: String(data.username ?? 'Agent'),
          avatar_id: sanitizeAvatarId(Number(data.avatarId ?? 0)),
          games_played: gamesPlayed,
          wins,
          win_rate: gamesPlayed > 0 ? (wins / gamesPlayed) * 100 : 0,
          rank: 0,
        };
      });

      raw.sort(
        (a, b) =>
          b.wins - a.wins ||
          b.win_rate - a.win_rate ||
          b.games_played - a.games_played ||
          a.username.localeCompare(b.username)
      );

      onUpdate(raw.map((entry, idx) => ({ ...entry, rank: idx + 1 })));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}
