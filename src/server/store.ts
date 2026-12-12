import fs from 'node:fs';
import path from 'node:path';
import type { PersistedState } from './gameEngine.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'mafia-store.json');

function createSeededState(): PersistedState {
  const now = new Date().toISOString();
  return {
    profiles: {
      'seed-1': { id: 'seed-1', username: 'Don Valerio', avatar_id: 0, created_at: now },
      'seed-2': { id: 'seed-2', username: 'Inspector Reed', avatar_id: 2, created_at: now },
      'seed-3': { id: 'seed-3', username: 'Clara Bellini', avatar_id: 5, created_at: now },
      'seed-4': { id: 'seed-4', username: 'Dr. Moreau', avatar_id: 3, created_at: now },
      'seed-5': { id: 'seed-5', username: 'Sora Kurosawa', avatar_id: 7, created_at: now },
      'seed-6': { id: 'seed-6', username: 'Silvio Marchetti', avatar_id: 1, created_at: now },
    },
    stats: {
      'seed-1': {
        user_id: 'seed-1',
        games_played: 24,
        wins: 17,
        wins_as_mafia: 9,
        wins_as_town: 8,
        kills: 14,
        correct_votes: 11,
      },
      'seed-2': {
        user_id: 'seed-2',
        games_played: 21,
        wins: 14,
        wins_as_mafia: 4,
        wins_as_town: 10,
        kills: 5,
        correct_votes: 18,
      },
      'seed-3': {
        user_id: 'seed-3',
        games_played: 18,
        wins: 11,
        wins_as_mafia: 5,
        wins_as_town: 6,
        kills: 7,
        correct_votes: 9,
      },
      'seed-4': {
        user_id: 'seed-4',
        games_played: 15,
        wins: 9,
        wins_as_mafia: 2,
        wins_as_town: 7,
        kills: 3,
        correct_votes: 10,
      },
      'seed-5': {
        user_id: 'seed-5',
        games_played: 12,
        wins: 7,
        wins_as_mafia: 3,
        wins_as_town: 4,
        kills: 4,
        correct_votes: 8,
      },
      'seed-6': {
        user_id: 'seed-6',
        games_played: 10,
        wins: 5,
        wins_as_mafia: 3,
        wins_as_town: 2,
        kills: 5,
        correct_votes: 4,
      },
    },
    history: [],
  };
}

export function loadPersistedState(): PersistedState {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as PersistedState;
      if (parsed && parsed.profiles && parsed.stats) {
        return parsed;
      }
    }
  } catch {
    // Fall through to seeded state
  }
  const seeded = createSeededState();
  savePersistedState(seeded);
  return seeded;
}

export function savePersistedState(state: PersistedState): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STORE_PATH, JSON.stringify(state, null, 2), 'utf8');
  } catch {
    // Ignore transient disk write failures
  }
}
