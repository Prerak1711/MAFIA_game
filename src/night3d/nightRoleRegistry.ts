import type {
  ClientGameSnapshot,
  GamePlayerPublic,
  NightActionKind,
  Role,
} from '../shared/types.ts';

export type NightDrawerKind = 'mafia' | 'dossier' | 'dead' | null;

export type NightLockSfxKind =
  | 'night_lock_kill'
  | 'night_lock_investigate'
  | 'night_lock_protect';

export interface NightRoleConfig {
  id: string;
  title: string;
  subtitle: string;
  actionKind: NightActionKind | null;
  actionVerb: string;
  confirmLabel: (targetName: string) => string;
  lockedSummary: (targetName: string) => string;
  waitingHeadline: string;
  waitingBody: string;
  drawerKind: NightDrawerKind;
  lockSfx: NightLockSfxKind | null;
  /** Visual accent tokens tuned for dark midnight noir contrast */
  accentHex: string;
  secondaryHex: string;
  ringHex: string;
  fogTintHex: string;
  moonTintHex: string;
  ctaBgClass: string;
  ctaBorderClass: string;
  badgeBorderClass: string;
  badgeTextClass: string;
  /** Optional role rule note displayed in the HUD header */
  ruleHint: string | null;
}

export interface NightTargetOption {
  player: GamePlayerPublic;
  eligible: boolean;
  disabledReason: string | null;
  isMe: boolean;
  isMafiaAlly: boolean;
  allyVoters: Array<{ userId: string; username: string; isGodfather: boolean }>;
}

export const FALLEN_SPECTATOR_CONFIG: NightRoleConfig = {
  id: 'fallen_spectator',
  title: 'Fallen Observer',
  subtitle: 'Watch the rain-swept city from beyond the veil',
  actionKind: null,
  actionVerb: 'Observe',
  confirmLabel: () => 'Observing',
  lockedSummary: () => 'Observing from the shadows',
  waitingHeadline: 'The City Moves Without You',
  waitingBody: 'You have been eliminated. Watch the midnight plaza or whisper with other fallen players.',
  drawerKind: 'dead',
  lockSfx: null,
  accentHex: '#818CF8',
  secondaryHex: '#64748B',
  ringHex: '#818CF8',
  fogTintHex: '#0A0D18',
  moonTintHex: '#94A3B8',
  ctaBgClass: 'bg-[#312E81]',
  ctaBorderClass: 'border-[#818CF8]/50',
  badgeBorderClass: 'border-[#818CF8]/45',
  badgeTextClass: 'text-[#C7D2FE]',
  ruleHint: null,
};

export const NIGHT_ROLE_REGISTRY: Record<string, NightRoleConfig> = {
  godfather: {
    id: 'godfather',
    title: 'Godfather — Syndicate Boss',
    subtitle: 'Coordinate with the family and seal tonight’s contract',
    actionKind: 'kill',
    actionVerb: 'Mark Target',
    confirmLabel: (name) => `Confirm Hit on ${name}`,
    lockedSummary: (name) => `Contract sealed on ${name}`,
    waitingHeadline: 'Contract Sealed',
    waitingBody: 'Your order is locked for tonight. Your word breaks any Syndicate tie at dawn.',
    drawerKind: 'mafia',
    lockSfx: 'night_lock_kill',
    accentHex: '#DC2626',
    secondaryHex: '#D4AF37',
    ringHex: '#E0243F',
    fogTintHex: '#13090E',
    moonTintHex: '#F3C87B',
    ctaBgClass: 'bg-[#991B1B] hover:bg-[#B91C1C]',
    ctaBorderClass: 'border-[#D4AF37]/70',
    badgeBorderClass: 'border-[#D4AF37]/60',
    badgeTextClass: 'text-[#F3D785]',
    ruleHint: 'Your selection breaks Syndicate ties · Appears Not Mafia to Detective',
  },
  mafia: {
    id: 'mafia',
    title: 'Mafia — Syndicate Operative',
    subtitle: 'Choose a living town member to eliminate under cover of dark',
    actionKind: 'kill',
    actionVerb: 'Mark Target',
    confirmLabel: (name) => `Confirm Kill on ${name}`,
    lockedSummary: (name) => `Target locked on ${name}`,
    waitingHeadline: 'Order Sealed',
    waitingBody: 'Your choice is locked in for tonight. Awaiting dawn resolution.',
    drawerKind: 'mafia',
    lockSfx: 'night_lock_kill',
    accentHex: '#E0243F',
    secondaryHex: '#991B1B',
    ringHex: '#E0243F',
    fogTintHex: '#13080D',
    moonTintHex: '#E5A3AF',
    ctaBgClass: 'bg-[#9F1239] hover:bg-[#BE123C]',
    ctaBorderClass: 'border-[#FB7185]/60',
    badgeBorderClass: 'border-[#E0243F]/55',
    badgeTextClass: 'text-[#FDA4AF]',
    ruleHint: 'Coordinate silently in Syndicate Whispers before locking in',
  },
  detective: {
    id: 'detective',
    title: 'Detective — Night Inquiry',
    subtitle: 'Select one living suspect to investigate before sunrise',
    actionKind: 'investigate',
    actionVerb: 'Investigate',
    confirmLabel: (name) => `Confirm Inquiry on ${name}`,
    lockedSummary: (name) => `Surveillance locked on ${name}`,
    waitingHeadline: 'Surveillance Dispatched',
    waitingBody: 'Your inquiry is locked for tonight. Your private result will arrive at dawn.',
    drawerKind: 'dossier',
    lockSfx: 'night_lock_investigate',
    accentHex: '#38BDF8',
    secondaryHex: '#2563EB',
    ringHex: '#38BDF8',
    fogTintHex: '#07111F',
    moonTintHex: '#93C5FD',
    ctaBgClass: 'bg-[#0369A1] hover:bg-[#0284C7]',
    ctaBorderClass: 'border-[#38BDF8]/65',
    badgeBorderClass: 'border-[#38BDF8]/55',
    badgeTextClass: 'text-[#BAE6FD]',
    ruleHint: 'Result delivered privately at dawn · Review prior leads in Case Dossier',
  },
  doctor: {
    id: 'doctor',
    title: 'Doctor — Night Protection',
    subtitle: 'Choose one living player to shield from a midnight attack',
    actionKind: 'protect',
    actionVerb: 'Protect',
    confirmLabel: (name) => `Confirm Protection on ${name}`,
    lockedSummary: (name) => `Protection locked on ${name}`,
    waitingHeadline: 'Sanctuary Set',
    waitingBody: 'Your ward is locked for tonight. Stay alert until morning breaks.',
    drawerKind: null,
    lockSfx: 'night_lock_protect',
    accentHex: '#10B981',
    secondaryHex: '#34D399',
    ringHex: '#10B981',
    fogTintHex: '#071514',
    moonTintHex: '#A7F3D0',
    ctaBgClass: 'bg-[#047857] hover:bg-[#059669]',
    ctaBorderClass: 'border-[#34D399]/60',
    badgeBorderClass: 'border-[#10B981]/55',
    badgeTextClass: 'text-[#A7F3D0]',
    ruleHint: null,
  },
  civilian: {
    id: 'civilian',
    title: 'Civilian — Night Watch',
    subtitle: 'Lock your doors and wait quietly for morning',
    actionKind: null,
    actionVerb: 'Wait',
    confirmLabel: () => 'Waiting',
    lockedSummary: () => 'Keeping watch until dawn',
    waitingHeadline: 'Town Sleeps in Shadow',
    waitingBody: 'You have no night ability. Watch the rain-swept plaza and prepare your case for dawn.',
    drawerKind: null,
    lockSfx: null,
    accentHex: '#C4A46B',
    secondaryHex: '#94A3B8',
    ringHex: '#C4A46B',
    fogTintHex: '#090D16',
    moonTintHex: '#CBD5E1',
    ctaBgClass: 'bg-[#334155]',
    ctaBorderClass: 'border-[#94A3B8]/40',
    badgeBorderClass: 'border-[#C4A46B]/45',
    badgeTextClass: 'text-[#E7D3A8]',
    ruleHint: null,
  },
  // Pre-wired future role extension hooks (safe passive watch unless engine enables night actions)
  bodyguard: {
    id: 'bodyguard',
    title: 'Bodyguard — Night Vigil',
    subtitle: 'Standing guard through the dark hours',
    actionKind: null,
    actionVerb: 'Guard',
    confirmLabel: () => 'Standing Guard',
    lockedSummary: () => 'Standing guard',
    waitingHeadline: 'Standing Vigil',
    waitingBody: 'Hold steady until morning arrives.',
    drawerKind: null,
    lockSfx: null,
    accentHex: '#F59E0B',
    secondaryHex: '#B45309',
    ringHex: '#F59E0B',
    fogTintHex: '#110E08',
    moonTintHex: '#FDE68A',
    ctaBgClass: 'bg-[#B45309]',
    ctaBorderClass: 'border-[#F59E0B]/50',
    badgeBorderClass: 'border-[#F59E0B]/50',
    badgeTextClass: 'text-[#FDE68A]',
    ruleHint: null,
  },
  jester: {
    id: 'jester',
    title: 'Jester — Midnight Mischief',
    subtitle: 'Wait in the wings for daylight theatre',
    actionKind: null,
    actionVerb: 'Wait',
    confirmLabel: () => 'Waiting',
    lockedSummary: () => 'Waiting for morning',
    waitingHeadline: 'Curtain Closed Until Dawn',
    waitingBody: 'Your stage opens when the town wakes.',
    drawerKind: null,
    lockSfx: null,
    accentHex: '#A855F7',
    secondaryHex: '#C084FC',
    ringHex: '#A855F7',
    fogTintHex: '#100918',
    moonTintHex: '#E9D5FF',
    ctaBgClass: 'bg-[#6B21A8]',
    ctaBorderClass: 'border-[#C084FC]/50',
    badgeBorderClass: 'border-[#A855F7]/50',
    badgeTextClass: 'text-[#E9D5FF]',
    ruleHint: null,
  },
  serial_killer: {
    id: 'serial_killer',
    title: 'Lone Wolf — Midnight Shadow',
    subtitle: 'Prowl the quiet streets before sunrise',
    actionKind: null,
    actionVerb: 'Wait',
    confirmLabel: () => 'Waiting',
    lockedSummary: () => 'Waiting for dawn',
    waitingHeadline: 'Shadows Gather',
    waitingBody: 'The streets stay quiet until morning.',
    drawerKind: null,
    lockSfx: null,
    accentHex: '#F43F5E',
    secondaryHex: '#E11D48',
    ringHex: '#F43F5E',
    fogTintHex: '#14080E',
    moonTintHex: '#FECDD3',
    ctaBgClass: 'bg-[#9F1239]',
    ctaBorderClass: 'border-[#F43F5E]/50',
    badgeBorderClass: 'border-[#F43F5E]/50',
    badgeTextClass: 'text-[#FECDD3]',
    ruleHint: null,
  },
};

export function resolveNightRoleConfig(
  role: Role | string | null | undefined,
  isAlive: boolean
): NightRoleConfig {
  if (!isAlive) return FALLEN_SPECTATOR_CONFIG;
  if (!role) return NIGHT_ROLE_REGISTRY.civilian;
  return NIGHT_ROLE_REGISTRY[role] ?? NIGHT_ROLE_REGISTRY.civilian;
}

/**
 * Pure target eligibility evaluator synchronized identically across the 3D plaza
 * silhouettes and the HUD suspect cards. Server remains authoritative.
 */
export function evaluateNightTargets(
  snapshot: ClientGameSnapshot,
  currentUserId: string
): NightTargetOption[] {
  const game = snapshot.game;
  if (!game) return [];

  const me = game.players.find((p) => p.user_id === currentUserId);
  const isAlive = Boolean(me?.is_alive);
  const myRole = snapshot.my_role?.role ?? null;
  const myTeam = snapshot.my_role?.team ?? null;
  const config = resolveNightRoleConfig(myRole, isAlive);

  const teammates = snapshot.my_role?.teammates ?? [];
  const teammateIds = new Set(teammates.map((t) => t.user_id));
  const doctorConstraints = snapshot.my_role?.doctor_constraints;

  // Map targetId -> list of Mafia allies currently targeting that player
  const allyVotesByTarget = new Map<
    string,
    Array<{ userId: string; username: string; isGodfather: boolean }>
  >();

  if (isAlive && myTeam === 'mafia') {
    for (const [actorId, targetId] of Object.entries(snapshot.mafia_night_targets ?? {})) {
      const player = game.players.find((p) => p.user_id === actorId);
      if (!player) continue;
      const teammateMeta = teammates.find((t) => t.user_id === actorId);
      const isGodfather =
        actorId === currentUserId ? myRole === 'godfather' : teammateMeta?.role === 'godfather';
      const list = allyVotesByTarget.get(targetId) ?? [];
      list.push({
        userId: actorId,
        username: actorId === currentUserId ? `${player.username} (You)` : player.username,
        isGodfather,
      });
      allyVotesByTarget.set(targetId, list);
    }
  }

  const livingPlayers = [...game.players]
    .filter((p) => p.is_alive)
    .sort((a, b) => a.seat - b.seat);

  return livingPlayers.map((player) => {
    const isMe = player.user_id === currentUserId;
    const isMafiaAlly = isAlive && myTeam === 'mafia' && (isMe || teammateIds.has(player.user_id));
    const allyVoters = allyVotesByTarget.get(player.user_id) ?? [];

    if (!isAlive || !config.actionKind) {
      return {
        player,
        eligible: false,
        disabledReason: null,
        isMe,
        isMafiaAlly,
        allyVoters,
      };
    }

    if (config.actionKind === 'kill') {
      if (isMe) {
        return {
          player,
          eligible: false,
          disabledReason: 'Cannot target yourself',
          isMe,
          isMafiaAlly,
          allyVoters,
        };
      }
      if (teammateIds.has(player.user_id)) {
        return {
          player,
          eligible: false,
          disabledReason: 'Syndicate ally',
          isMe,
          isMafiaAlly,
          allyVoters,
        };
      }
    } else if (config.actionKind === 'investigate') {
      if (isMe) {
        return {
          player,
          eligible: false,
          disabledReason: 'Cannot investigate yourself',
          isMe,
          isMafiaAlly,
          allyVoters,
        };
      }
    } else if (config.actionKind === 'protect') {
      if (isMe && doctorConstraints?.self_protect_used) {
        return {
          player,
          eligible: false,
          disabledReason: 'Self-protect already used',
          isMe,
          isMafiaAlly,
          allyVoters,
        };
      }
      if (doctorConstraints?.last_protected_id === player.user_id) {
        return {
          player,
          eligible: false,
          disabledReason: 'Protected last night',
          isMe,
          isMafiaAlly,
          allyVoters,
        };
      }
    }

    return {
      player,
      eligible: true,
      disabledReason: null,
      isMe,
      isMafiaAlly,
      allyVoters,
    };
  });
}

/**
 * Computes human-readable Doctor rule banner copy based on server-provided doctor_constraints.
 */
export function buildDoctorRuleHint(
  snapshot: ClientGameSnapshot
): string | null {
  if (snapshot.my_role?.role !== 'doctor') return null;
  const constraints = snapshot.my_role.doctor_constraints;
  if (!constraints) return 'Choose one living player to protect tonight';

  const selfPart = constraints.self_protect_used
    ? 'Self-protection used'
    : 'Self-protection available (1 left)';

  const lastPlayer = constraints.last_protected_id
    ? snapshot.game?.players.find((p) => p.user_id === constraints.last_protected_id)
    : null;

  if (lastPlayer) {
    return `${selfPart} · Cannot repeat ${lastPlayer.username}`;
  }
  return `${selfPart} · Cannot protect the same player two nights in a row`;
}
