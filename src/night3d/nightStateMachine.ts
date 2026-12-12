import type { NightActionKind } from '../shared/types.ts';

export type NightStage =
  | 'ENTERING'
  | 'ACTIVE_SELECTION'
  | 'SUBMITTING'
  | 'LOCKED_WAITING'
  | 'PASSIVE_WATCH'
  | 'FALLEN_SPECTATOR'
  | 'EXITING_DAWN';

export interface NightMachineState {
  sessionKey: string;
  stage: NightStage;
  entryElapsedSec: number;
  selectedTargetId: string | null;
  lockedTargetId: string | null;
  submitError: string | null;
}

export interface NightMachineInitParams {
  gameId: string;
  dayNumber: number;
  isAlive: boolean;
  actionKind: NightActionKind | null;
  serverLockedTargetId: string | null;
  elapsedNightSec: number;
  reducedMotion: boolean;
}

export const NIGHT_ENTRY_DURATION_SEC = 1.35;
export const NIGHT_RECONNECT_SKIP_THRESHOLD_SEC = 3.0;

export function makeNightSessionKey(gameId: string, dayNumber: number): string {
  return `${gameId}:${dayNumber}`;
}

export function resolveSettledNightStage(params: {
  isAlive: boolean;
  actionKind: NightActionKind | null;
  serverLockedTargetId: string | null;
}): NightStage {
  if (!params.isAlive) return 'FALLEN_SPECTATOR';
  if (!params.actionKind) return 'PASSIVE_WATCH';
  if (params.serverLockedTargetId) return 'LOCKED_WAITING';
  return 'ACTIVE_SELECTION';
}

export function createInitialNightMachine(params: NightMachineInitParams): NightMachineState {
  const sessionKey = makeNightSessionKey(params.gameId, params.dayNumber);
  const settledStage = resolveSettledNightStage({
    isAlive: params.isAlive,
    actionKind: params.actionKind,
    serverLockedTargetId: params.serverLockedTargetId,
  });

  const shouldSkipEntry =
    params.reducedMotion ||
    Boolean(params.serverLockedTargetId) ||
    params.elapsedNightSec >= NIGHT_RECONNECT_SKIP_THRESHOLD_SEC;

  return {
    sessionKey,
    stage: shouldSkipEntry ? settledStage : 'ENTERING',
    entryElapsedSec: shouldSkipEntry ? NIGHT_ENTRY_DURATION_SEC : 0,
    selectedTargetId: params.serverLockedTargetId,
    lockedTargetId: params.serverLockedTargetId,
    submitError: null,
  };
}

export function advanceNightEntry(
  state: NightMachineState,
  deltaSec: number,
  settledParams: {
    isAlive: boolean;
    actionKind: NightActionKind | null;
    serverLockedTargetId: string | null;
  }
): NightMachineState {
  if (state.stage !== 'ENTERING') return state;
  const safeDelta = Math.max(0, Math.min(0.25, deltaSec));
  const nextElapsed = state.entryElapsedSec + safeDelta;
  if (nextElapsed >= NIGHT_ENTRY_DURATION_SEC) {
    return {
      ...state,
      entryElapsedSec: NIGHT_ENTRY_DURATION_SEC,
      stage: resolveSettledNightStage(settledParams),
    };
  }
  return {
    ...state,
    entryElapsedSec: nextElapsed,
  };
}

export function selectNightTarget(
  state: NightMachineState,
  targetId: string | null
): NightMachineState {
  // Never change selection once submitting, locked, passive, dead, or exiting
  if (state.stage !== 'ACTIVE_SELECTION' && state.stage !== 'ENTERING') {
    return state;
  }
  if (state.lockedTargetId) return state;
  return {
    ...state,
    selectedTargetId: targetId,
    submitError: null,
  };
}

export function beginNightSubmit(state: NightMachineState): NightMachineState {
  if (state.stage !== 'ACTIVE_SELECTION' || !state.selectedTargetId || state.lockedTargetId) {
    return state;
  }
  return {
    ...state,
    stage: 'SUBMITTING',
    submitError: null,
  };
}

export function handleNightSubmitError(
  state: NightMachineState,
  errorMessage: string,
  serverLockedTargetId: string | null
): NightMachineState {
  if (serverLockedTargetId) {
    return {
      ...state,
      stage: 'LOCKED_WAITING',
      selectedTargetId: serverLockedTargetId,
      lockedTargetId: serverLockedTargetId,
      submitError: errorMessage,
    };
  }
  if (state.stage === 'SUBMITTING') {
    return {
      ...state,
      stage: 'ACTIVE_SELECTION',
      submitError: errorMessage,
    };
  }
  return {
    ...state,
    submitError: errorMessage,
  };
}

/**
 * Synchronizes the local night machine with an authoritative ClientGameSnapshot update.
 * Never replays ENTERING when staying inside the same (gameId, dayNumber) session.
 */
export function syncNightFromSnapshot(
  state: NightMachineState,
  params: NightMachineInitParams & { phaseIsNight: boolean; eligibleTargetIds: ReadonlySet<string> }
): NightMachineState {
  if (!params.phaseIsNight) {
    return {
      ...state,
      stage: 'EXITING_DAWN',
    };
  }

  const nextKey = makeNightSessionKey(params.gameId, params.dayNumber);
  if (nextKey !== state.sessionKey) {
    return createInitialNightMachine(params);
  }

  // If server confirms a locked target, always transition cleanly to LOCKED_WAITING
  if (params.serverLockedTargetId) {
    return {
      ...state,
      stage: 'LOCKED_WAITING',
      entryElapsedSec: NIGHT_ENTRY_DURATION_SEC,
      selectedTargetId: params.serverLockedTargetId,
      lockedTargetId: params.serverLockedTargetId,
      submitError: null,
    };
  }

  // If player died or has no action, lock into spectator / passive watch (preserving ENTERING if still lifting curtain)
  if (!params.isAlive) {
    return state.stage === 'ENTERING'
      ? state
      : { ...state, stage: 'FALLEN_SPECTATOR', selectedTargetId: null, submitError: null };
  }

  if (!params.actionKind) {
    return state.stage === 'ENTERING'
      ? state
      : { ...state, stage: 'PASSIVE_WATCH', selectedTargetId: null, submitError: null };
  }

  // Clear local selection if the currently highlighted target is no longer eligible
  const validSelected =
    state.selectedTargetId && params.eligibleTargetIds.has(state.selectedTargetId)
      ? state.selectedTargetId
      : null;

  return {
    ...state,
    selectedTargetId: validSelected,
  };
}

export function getNightEntryProgress(state: NightMachineState): number {
  if (state.stage !== 'ENTERING') return 1;
  return Math.max(0, Math.min(1, state.entryElapsedSec / NIGHT_ENTRY_DURATION_SEC));
}
