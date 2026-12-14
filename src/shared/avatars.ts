export type MafiaAvatarSlug =
  | 'mafia_01'
  | 'mafia_02'
  | 'mafia_03'
  | 'mafia_04'
  | 'mafia_05'
  | 'mafia_06'
  | 'mafia_07'
  | 'mafia_08'
  | 'mafia_09'
  | 'mafia_10'
  | 'mafia_11'
  | 'mafia_12';

export interface AvatarPreset {
  /** Stable integer ID persisted across Supabase, Firestore, and WebSocket payloads (0..11). */
  id: number;
  /** Stable string identifier (mafia_01..mafia_12). */
  slug: MafiaAvatarSlug;
  /** Display name for accessibility, tooltips, and onboarding selection. */
  label: string;
  /** Public asset path for the individual portrait PNG. */
  imageUrl: string;
  /** Subtle ambient glow tint matching the portrait's cinematic rim lighting. */
  glowColor: string;
  /** Subtle resting border color for unselected cards. */
  borderColor: string;
  /** Preserved palette & silhouette traits used by 3D lobby/night figures. */
  bgFrom: string;
  bgTo: string;
  accent: string;
  hat: 'fedora' | 'beret' | 'none' | 'homburg' | 'cap' | 'veil';
  coat: string;
  detail: 'rose' | 'monocle' | 'scarf' | 'tie' | 'collar' | 'pin';
}

export const AVATAR_PRESETS: readonly AvatarPreset[] = [
  {
    id: 0,
    slug: 'mafia_01',
    label: 'The Don',
    imageUrl: '/assets/avatars/mafia_01.png',
    glowColor: 'rgba(196, 30, 58, 0.38)',
    borderColor: 'rgba(180, 48, 66, 0.55)',
    bgFrom: '#3B0E16',
    bgTo: '#12080A',
    accent: '#D4AF37',
    hat: 'fedora',
    coat: '#16141A',
    detail: 'tie',
  },
  {
    id: 1,
    slug: 'mafia_02',
    label: 'Lady Crimson',
    imageUrl: '/assets/avatars/mafia_02.png',
    glowColor: 'rgba(200, 35, 63, 0.36)',
    borderColor: 'rgba(176, 52, 74, 0.52)',
    bgFrom: '#380F1B',
    bgTo: '#12080D',
    accent: '#E03E5A',
    hat: 'beret',
    coat: '#18141B',
    detail: 'rose',
  },
  {
    id: 2,
    slug: 'mafia_03',
    label: 'The Enforcer',
    imageUrl: '/assets/avatars/mafia_03.png',
    glowColor: 'rgba(59, 130, 246, 0.34)',
    borderColor: 'rgba(84, 132, 206, 0.52)',
    bgFrom: '#10223C',
    bgTo: '#090E18',
    accent: '#60A5FA',
    hat: 'none',
    coat: '#1B2230',
    detail: 'tie',
  },
  {
    id: 3,
    slug: 'mafia_04',
    label: 'The Shadow',
    imageUrl: '/assets/avatars/mafia_04.png',
    glowColor: 'rgba(16, 185, 129, 0.32)',
    borderColor: 'rgba(58, 152, 124, 0.5)',
    bgFrom: '#0F2622',
    bgTo: '#08100F',
    accent: '#34D399',
    hat: 'veil',
    coat: '#151B1B',
    detail: 'collar',
  },
  {
    id: 4,
    slug: 'mafia_05',
    label: 'The Surgeon',
    imageUrl: '/assets/avatars/mafia_05.png',
    glowColor: 'rgba(34, 197, 94, 0.32)',
    borderColor: 'rgba(66, 158, 108, 0.5)',
    bgFrom: '#112A1F',
    bgTo: '#09120D',
    accent: '#4ADE80',
    hat: 'none',
    coat: '#263432',
    detail: 'pin',
  },
  {
    id: 5,
    slug: 'mafia_06',
    label: 'The Detective',
    imageUrl: '/assets/avatars/mafia_06.png',
    glowColor: 'rgba(217, 119, 6, 0.34)',
    borderColor: 'rgba(176, 126, 74, 0.52)',
    bgFrom: '#2E1E12',
    bgTo: '#110C08',
    accent: '#D69449',
    hat: 'cap',
    coat: '#34261B',
    detail: 'monocle',
  },
  {
    id: 6,
    slug: 'mafia_07',
    label: 'Phantom',
    imageUrl: '/assets/avatars/mafia_07.png',
    glowColor: 'rgba(168, 85, 247, 0.34)',
    borderColor: 'rgba(146, 98, 186, 0.5)',
    bgFrom: '#271433',
    bgTo: '#0F0A14',
    accent: '#C084FC',
    hat: 'none',
    coat: '#1A1621',
    detail: 'scarf',
  },
  {
    id: 7,
    slug: 'mafia_08',
    label: 'The Viper',
    imageUrl: '/assets/avatars/mafia_08.png',
    glowColor: 'rgba(220, 38, 38, 0.34)',
    borderColor: 'rgba(174, 70, 62, 0.52)',
    bgFrom: '#311412',
    bgTo: '#110909',
    accent: '#F87171',
    hat: 'none',
    coat: '#1C1618',
    detail: 'collar',
  },
  {
    id: 8,
    slug: 'mafia_09',
    label: 'The Boss',
    imageUrl: '/assets/avatars/mafia_09.png',
    glowColor: 'rgba(148, 163, 184, 0.34)',
    borderColor: 'rgba(132, 152, 168, 0.52)',
    bgFrom: '#17232A',
    bgTo: '#0B0F13',
    accent: '#CBD5E1',
    hat: 'homburg',
    coat: '#2A2E35',
    detail: 'tie',
  },
  {
    id: 9,
    slug: 'mafia_10',
    label: 'The Trickster',
    imageUrl: '/assets/avatars/mafia_10.png',
    glowColor: 'rgba(225, 29, 72, 0.38)',
    borderColor: 'rgba(182, 54, 68, 0.55)',
    bgFrom: '#360F14',
    bgTo: '#120809',
    accent: '#FB7185',
    hat: 'veil',
    coat: '#2C1116',
    detail: 'collar',
  },
  {
    id: 10,
    slug: 'mafia_11',
    label: 'The Baron',
    imageUrl: '/assets/avatars/mafia_11.png',
    glowColor: 'rgba(139, 92, 246, 0.36)',
    borderColor: 'rgba(130, 96, 198, 0.52)',
    bgFrom: '#241638',
    bgTo: '#0D0916',
    accent: '#A78BFA',
    hat: 'none',
    coat: '#231D2B',
    detail: 'scarf',
  },
  {
    id: 11,
    slug: 'mafia_12',
    label: 'The Operator',
    imageUrl: '/assets/avatars/mafia_12.png',
    glowColor: 'rgba(192, 38, 211, 0.34)',
    borderColor: 'rgba(164, 78, 178, 0.52)',
    bgFrom: '#2C1232',
    bgTo: '#100814',
    accent: '#E879F9',
    hat: 'cap',
    coat: '#1B1522',
    detail: 'pin',
  },
] as const;

export const DEFAULT_AVATAR_PRESET: AvatarPreset = AVATAR_PRESETS[0];

const AVATAR_BY_SLUG = new Map<string, AvatarPreset>(
  AVATAR_PRESETS.map((preset) => [preset.slug, preset]),
);

/**
 * Parses a numeric ID (0..11) or stable slug ("mafia_01".."mafia_12") into a
 * valid numeric avatar ID, returning null if unrecognized.
 */
export function parseAvatarId(input: unknown): number | null {
  if (typeof input === 'number') {
    if (Number.isInteger(input) && input >= 0 && input < AVATAR_PRESETS.length) {
      return input;
    }
    return null;
  }

  if (typeof input === 'string') {
    const trimmed = input.trim().toLowerCase();
    if (!trimmed) return null;

    const bySlug = AVATAR_BY_SLUG.get(trimmed);
    if (bySlug) return bySlug.id;

    if (/^\d+$/.test(trimmed)) {
      const parsed = Number(trimmed);
      if (Number.isInteger(parsed) && parsed >= 0 && parsed < AVATAR_PRESETS.length) {
        return parsed;
      }
    }
  }

  return null;
}

/**
 * Resolves any avatar identifier (numeric 0..11, slug mafia_01..mafia_12,
 * or legacy/invalid value) safely to a guaranteed Mafia AvatarPreset.
 */
export function resolveAvatarPreset(input: number | string | null | undefined): AvatarPreset {
  const parsed = parseAvatarId(input);
  if (parsed !== null) {
    return AVATAR_PRESETS[parsed];
  }
  return DEFAULT_AVATAR_PRESET;
}

/**
 * Normalizes any avatar input to a valid persisted integer ID (0..11),
 * falling back to 0 (mafia_01) for missing or invalid legacy values.
 */
export function normalizeAvatarId(input: number | string | null | undefined): number {
  return resolveAvatarPreset(input).id;
}
