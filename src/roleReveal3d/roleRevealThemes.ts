import type { SoundEffectKind } from '../services/audio.ts';

export type RoleEmblemArchetype =
  | 'godfather_crown'
  | 'mafia_dagger'
  | 'detective_lens'
  | 'doctor_shield'
  | 'civilian_lantern'
  | 'generic_sigil';

export type ParticleBehavior =
  | 'embers_and_gold'
  | 'crimson_ash'
  | 'investigation_sweep'
  | 'healing_rise'
  | 'golden_motes'
  | 'silver_drift';

export interface RoleRevealTheme {
  id: string;
  label: string;
  alignmentLabel: string;
  emblem: RoleEmblemArchetype;
  particleBehavior: ParticleBehavior;
  sfxCue: SoundEffectKind;
  /** Primary directional/spot illumination color on reveal */
  keyLightColor: string;
  /** Secondary rim/edge highlight color */
  rimLightColor: string;
  /** Atmospheric void / fog tint */
  fogColor: string;
  /** Card front metallic border & filigree color */
  frameColor: string;
  /** Card front dark recessed velvet/enamel center color */
  faceCenterColor: string;
  /** Secondary ornamental accent inside card face & emblem */
  accentColor: string;
  /** Accessible UI accent hex for kicker text and borders */
  uiAccent: string;
  /** Particle primary and secondary colors */
  particlePrimary: string;
  particleSecondary: string;
  /** Subtle ambient backdrop radial glow CSS color */
  fallbackGlow: string;
}

export const NEUTRAL_SUSPENSE_COLORS = {
  keyLightColor: '#D4AF37',
  rimLightColor: '#64748B',
  fogColor: '#07070A',
  particlePrimary: '#D4AF37',
  particleSecondary: '#94A3B8',
} as const;

export const ROLE_REVEAL_THEMES: Record<string, RoleRevealTheme> = {
  godfather: {
    id: 'godfather',
    label: 'Godfather',
    alignmentLabel: 'Mafia Syndicate',
    emblem: 'godfather_crown',
    particleBehavior: 'embers_and_gold',
    sfxCue: 'reveal_godfather',
    keyLightColor: '#D91B3A',
    rimLightColor: '#E8C55B',
    fogColor: '#0B0406',
    frameColor: '#D4AF37',
    faceCenterColor: '#1B090D',
    accentColor: '#C8102E',
    uiAccent: '#F1D98C',
    particlePrimary: '#E0243F',
    particleSecondary: '#F1D98C',
    fallbackGlow: 'rgba(200, 16, 46, 0.34)',
  },
  mafia: {
    id: 'mafia',
    label: 'Mafia',
    alignmentLabel: 'Mafia Syndicate',
    emblem: 'mafia_dagger',
    particleBehavior: 'crimson_ash',
    sfxCue: 'reveal_mafia',
    keyLightColor: '#C41631',
    rimLightColor: '#7F1D2D',
    fogColor: '#0A0406',
    frameColor: '#A61C31',
    faceCenterColor: '#16080B',
    accentColor: '#E0243F',
    uiAccent: '#F87171',
    particlePrimary: '#DC2626',
    particleSecondary: '#881337',
    fallbackGlow: 'rgba(179, 18, 43, 0.32)',
  },
  detective: {
    id: 'detective',
    label: 'Detective',
    alignmentLabel: 'Town Council',
    emblem: 'detective_lens',
    particleBehavior: 'investigation_sweep',
    sfxCue: 'reveal_detective',
    keyLightColor: '#3B82F6',
    rimLightColor: '#93C5FD',
    fogColor: '#040812',
    frameColor: '#60A5FA',
    faceCenterColor: '#0A1324',
    accentColor: '#93C5FD',
    uiAccent: '#93C5FD',
    particlePrimary: '#60A5FA',
    particleSecondary: '#DBEAFE',
    fallbackGlow: 'rgba(59, 130, 246, 0.30)',
  },
  doctor: {
    id: 'doctor',
    label: 'Doctor',
    alignmentLabel: 'Town Council',
    emblem: 'doctor_shield',
    particleBehavior: 'healing_rise',
    sfxCue: 'reveal_doctor',
    keyLightColor: '#10B981',
    rimLightColor: '#A7F3D0',
    fogColor: '#040D0A',
    frameColor: '#34D399',
    faceCenterColor: '#071B14',
    accentColor: '#6EE7B7',
    uiAccent: '#6EE7B7',
    particlePrimary: '#34D399',
    particleSecondary: '#D1FAE5',
    fallbackGlow: 'rgba(16, 185, 129, 0.28)',
  },
  civilian: {
    id: 'civilian',
    label: 'Civilian',
    alignmentLabel: 'Town Council',
    emblem: 'civilian_lantern',
    particleBehavior: 'golden_motes',
    sfxCue: 'reveal_civilian',
    keyLightColor: '#D4AF37',
    rimLightColor: '#94A3B8',
    fogColor: '#0A0907',
    frameColor: '#D4AF37',
    faceCenterColor: '#17140D',
    accentColor: '#F1D98C',
    uiAccent: '#F1D98C',
    particlePrimary: '#E8C55B',
    particleSecondary: '#CBD5E1',
    fallbackGlow: 'rgba(212, 175, 55, 0.26)',
  },
  // Pre-configured support for planned expansion roles in RoomSettings.enabled_roles
  bodyguard: {
    id: 'bodyguard',
    label: 'Bodyguard',
    alignmentLabel: 'Town Council',
    emblem: 'doctor_shield',
    particleBehavior: 'silver_drift',
    sfxCue: 'reveal_generic',
    keyLightColor: '#94A3B8',
    rimLightColor: '#E2E8F0',
    fogColor: '#06080D',
    frameColor: '#CBD5E1',
    faceCenterColor: '#111622',
    accentColor: '#94A3B8',
    uiAccent: '#CBD5E1',
    particlePrimary: '#CBD5E1',
    particleSecondary: '#64748B',
    fallbackGlow: 'rgba(148, 163, 184, 0.26)',
  },
  jester: {
    id: 'jester',
    label: 'Jester',
    alignmentLabel: 'Independent',
    emblem: 'generic_sigil',
    particleBehavior: 'silver_drift',
    sfxCue: 'reveal_generic',
    keyLightColor: '#A855F7',
    rimLightColor: '#E9D5FF',
    fogColor: '#0A0510',
    frameColor: '#C084FC',
    faceCenterColor: '#180B24',
    accentColor: '#D8B4FE',
    uiAccent: '#D8B4FE',
    particlePrimary: '#C084FC',
    particleSecondary: '#F5D0FE',
    fallbackGlow: 'rgba(168, 85, 247, 0.28)',
  },
  serial_killer: {
    id: 'serial_killer',
    label: 'Serial Killer',
    alignmentLabel: 'Independent',
    emblem: 'mafia_dagger',
    particleBehavior: 'crimson_ash',
    sfxCue: 'reveal_mafia',
    keyLightColor: '#EA580C',
    rimLightColor: '#FDBA74',
    fogColor: '#0D0604',
    frameColor: '#F97316',
    faceCenterColor: '#1C0D07',
    accentColor: '#FB923C',
    uiAccent: '#FDBA74',
    particlePrimary: '#F97316',
    particleSecondary: '#9A3412',
    fallbackGlow: 'rgba(234, 88, 12, 0.28)',
  },
};

function formatUnknownRoleLabel(role: string): string {
  return role
    .split(/[_\-\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ') || 'Operative';
}

/**
 * Resolves a visual theme for any backend-assigned role string,
 * dynamically supporting future roles without throwing or losing visual polish.
 */
export function resolveRoleRevealTheme(role: string | null | undefined): RoleRevealTheme {
  const key = (role ?? '').trim().toLowerCase();
  if (key && key in ROLE_REVEAL_THEMES) {
    return ROLE_REVEAL_THEMES[key];
  }

  const formatted = formatUnknownRoleLabel(key || 'operative');
  return {
    id: key || 'unknown',
    label: formatted,
    alignmentLabel: 'Secret Assignment',
    emblem: 'generic_sigil',
    particleBehavior: 'silver_drift',
    sfxCue: 'reveal_generic',
    keyLightColor: '#A1A1AA',
    rimLightColor: '#D4AF37',
    fogColor: '#08080C',
    frameColor: '#C4B581',
    faceCenterColor: '#15151C',
    accentColor: '#E4E4E7',
    uiAccent: '#E4E4E7',
    particlePrimary: '#D4AF37',
    particleSecondary: '#A1A1AA',
    fallbackGlow: 'rgba(212, 175, 55, 0.22)',
  };
}
