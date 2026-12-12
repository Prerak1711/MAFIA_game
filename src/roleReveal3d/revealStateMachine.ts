export type RevealStage =
  | 'ENTERING'
  | 'SUSPENSE_SPIN'
  | 'FLIPPING'
  | 'REVEALED'
  | 'ACKNOWLEDGED'
  | 'EXITING';

export const REVEAL_TIMING = {
  ENTERING_DURATION: 0.65,
  SUSPENSE_DURATION: 1.6,
  FLIP_DURATION: 0.9,
  LATE_JOIN_THRESHOLD_SEC: 4.5,
} as const;

export interface RevealMachineState {
  gameId: string;
  stage: RevealStage;
  stageElapsed: number;
  totalElapsed: number;
  concealed: boolean;
  hasTriggeredRiser: boolean;
  hasTriggeredRevealCue: boolean;
}

export interface InitialRevealOptions {
  gameId: string;
  reducedMotion: boolean;
  remainingSeconds: number;
  alreadyAcknowledged: boolean;
}

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function easeOutQuint(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 5);
}

export function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/**
 * Computes the deterministic starting state for a match's role reveal.
 * Fast-forwards straight to REVEALED or ACKNOWLEDGED on reduced motion,
 * mid-phase reconnects, or already-acknowledged snapshots.
 */
export function createInitialRevealState(options: InitialRevealOptions): RevealMachineState {
  const { gameId, reducedMotion, remainingSeconds, alreadyAcknowledged } = options;

  if (alreadyAcknowledged) {
    return {
      gameId,
      stage: 'ACKNOWLEDGED',
      stageElapsed: 0,
      totalElapsed: 0,
      concealed: false,
      hasTriggeredRiser: true,
      hasTriggeredRevealCue: true,
    };
  }

  if (reducedMotion || remainingSeconds < REVEAL_TIMING.LATE_JOIN_THRESHOLD_SEC) {
    return {
      gameId,
      stage: 'REVEALED',
      stageElapsed: 0,
      totalElapsed: 0,
      concealed: false,
      hasTriggeredRiser: true,
      hasTriggeredRevealCue: false,
    };
  }

  return {
    gameId,
    stage: 'ENTERING',
    stageElapsed: 0,
    totalElapsed: 0,
    concealed: false,
    hasTriggeredRiser: false,
    hasTriggeredRevealCue: false,
  };
}

/**
 * Pure frame advancement reducer for the role reveal state machine.
 */
export function advanceRevealState(
  state: RevealMachineState,
  deltaSeconds: number
): RevealMachineState {
  const dt = Math.max(0, Math.min(deltaSeconds, 1.5));
  if (dt === 0) return state;

  let stage = state.stage;
  let stageElapsed = state.stageElapsed + dt;
  const totalElapsed = state.totalElapsed + dt;

  // Cascade across stage boundaries when a low-FPS/software-WebGL frame spans multiple beats
  while (true) {
    if (stage === 'ENTERING' && stageElapsed >= REVEAL_TIMING.ENTERING_DURATION) {
      stage = 'SUSPENSE_SPIN';
      stageElapsed -= REVEAL_TIMING.ENTERING_DURATION;
      continue;
    }
    if (stage === 'SUSPENSE_SPIN' && stageElapsed >= REVEAL_TIMING.SUSPENSE_DURATION) {
      stage = 'FLIPPING';
      stageElapsed -= REVEAL_TIMING.SUSPENSE_DURATION;
      continue;
    }
    if (stage === 'FLIPPING' && stageElapsed >= REVEAL_TIMING.FLIP_DURATION) {
      stage = 'REVEALED';
      stageElapsed -= REVEAL_TIMING.FLIP_DURATION;
      continue;
    }
    break;
  }

  return {
    ...state,
    stage,
    stageElapsed,
    totalElapsed,
  };
}

/**
 * Allows the player to tap/click the card or press Space/Enter during ENTERING
 * or SUSPENSE_SPIN to skip immediately into the dramatic flip.
 */
export function skipToFlip(state: RevealMachineState): RevealMachineState {
  if (state.stage === 'ENTERING' || state.stage === 'SUSPENSE_SPIN') {
    return {
      ...state,
      stage: 'FLIPPING',
      stageElapsed: 0,
    };
  }
  return state;
}

export function markStateAcknowledged(state: RevealMachineState): RevealMachineState {
  if (state.stage === 'ACKNOWLEDGED' || state.stage === 'EXITING') {
    return state;
  }
  return {
    ...state,
    stage: 'ACKNOWLEDGED',
    stageElapsed: 0,
  };
}

export function toggleRoleConcealed(state: RevealMachineState): RevealMachineState {
  if (state.stage !== 'REVEALED' && state.stage !== 'ACKNOWLEDGED') {
    return state;
  }
  return {
    ...state,
    concealed: !state.concealed,
  };
}

export function isRoleVisibleStage(stage: RevealStage): boolean {
  return stage === 'REVEALED' || stage === 'ACKNOWLEDGED';
}

export interface ResponsiveRevealCamera {
  fov: number;
  baseZ: number;
  baseY: number;
  cardRestY: number;
  lookAtY: number;
}

/**
 * Responsive viewport math ensuring the embossed 3D card sits cleanly above the
 * bottom role dossier panel on desktop, tablet, and narrow portrait mobile screens.
 */
export function computeResponsiveRevealCamera(aspect: number): ResponsiveRevealCamera {
  if (aspect < 0.85) {
    return {
      fov: 46,
      baseZ: 8.45,
      baseY: 0.22,
      cardRestY: 0.82,
      lookAtY: 0.16,
    };
  }
  if (aspect < 1.25) {
    return {
      fov: 42,
      baseZ: 7.65,
      baseY: 0.16,
      cardRestY: 0.72,
      lookAtY: 0.16,
    };
  }
  return {
    fov: 38,
    baseZ: 7.45,
    baseY: 0.14,
    cardRestY: 0.72,
    lookAtY: 0.14,
  };
}

export interface CardKinematics {
  positionY: number;
  scale: number;
  rotationY: number;
  rotationX: number;
  rotationZ: number;
  /** 0 = neutral noir suspense lighting, 1 = full role-specific atmosphere */
  roleAtmosphereMix: number;
  /** 0 = emblem hidden, 1 = floating 3D emblem fully emerged above card face */
  emblemEmergence: number;
  /** 0 = normal drift, >0 = radial burst impulse right after flip midpoint */
  particleBurst: number;
  /** 0..1 dark entry curtain opacity */
  entryVeilOpacity: number;
}

/**
 * Pure kinematic evaluator turning state machine progress into smooth card,
 * lighting, emblem, and particle parameters.
 */
export function evaluateRevealKinematics(
  state: RevealMachineState,
  cardRestY: number,
  reducedMotion: boolean
): CardKinematics {
  if (state.stage === 'ENTERING') {
    const p = easeOutQuint(state.stageElapsed / REVEAL_TIMING.ENTERING_DURATION);
    return {
      positionY: cardRestY - (1 - p) * 0.9,
      scale: 0.82 + p * 0.18,
      rotationY: (1 - p) * -0.35,
      rotationX: (1 - p) * 0.18,
      rotationZ: 0,
      roleAtmosphereMix: 0,
      emblemEmergence: 0,
      particleBurst: 0,
      entryVeilOpacity: clamp01(1 - p * 1.15),
    };
  }

  if (state.stage === 'SUSPENSE_SPIN') {
    const t = state.stageElapsed;
    const p = clamp01(t / REVEAL_TIMING.SUSPENSE_DURATION);
    const sway = Math.sin(t * 2.4) * 0.24;
    const floatY = Math.sin(t * 2.1) * 0.055;
    return {
      positionY: cardRestY + floatY,
      scale: 1 + p * 0.04,
      rotationY: sway,
      rotationX: 0.04 * Math.sin(t * 1.7),
      rotationZ: -sway * 0.14,
      roleAtmosphereMix: p * 0.18,
      emblemEmergence: 0,
      particleBurst: 0,
      entryVeilOpacity: 0,
    };
  }

  if (state.stage === 'FLIPPING') {
    const raw = clamp01(state.stageElapsed / REVEAL_TIMING.FLIP_DURATION);
    const flipEase = easeInOutCubic(raw);
    const atmosphere = clamp01((raw - 0.35) / 0.55);
    const emblem = easeOutQuint(clamp01((raw - 0.52) / 0.48));
    const burst = raw >= 0.45 ? Math.sin(clamp01((raw - 0.45) / 0.55) * Math.PI) : 0;
    return {
      positionY: cardRestY + Math.sin(raw * Math.PI) * 0.16,
      scale: 1.04 - Math.sin(raw * Math.PI) * 0.04,
      rotationY: flipEase * Math.PI,
      rotationX: Math.sin(raw * Math.PI) * 0.12,
      rotationZ: Math.sin(raw * Math.PI) * -0.09,
      roleAtmosphereMix: atmosphere,
      emblemEmergence: emblem,
      particleBurst: burst,
      entryVeilOpacity: 0,
    };
  }

  // REVEALED / ACKNOWLEDGED / EXITING
  const targetRotY = state.concealed ? 0 : Math.PI;
  const floatY = reducedMotion ? 0 : Math.sin(state.totalElapsed * 1.55) * 0.04;
  return {
    positionY: cardRestY + floatY,
    scale: 1,
    rotationY: targetRotY,
    rotationX: 0,
    rotationZ: 0,
    roleAtmosphereMix: state.concealed ? 0.25 : 1,
    emblemEmergence: state.concealed ? 0 : 1,
    particleBurst: 0,
    entryVeilOpacity: 0,
  };
}
