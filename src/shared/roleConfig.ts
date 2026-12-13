export const MIN_PLAYERS = 5;
export const MAX_PLAYERS = 15;
export const MIN_CITIZENS = 2;

export interface RoleConfig {
  mafia: number;
  doctor: number;
  detective: number;
}

export interface RoleLimits {
  minMafia: number;
  maxMafia: number;
  minDoctors: number;
  maxDoctors: number;
  minDetectives: number;
  maxDetectives: number;
  minCitizens: number;
}

export interface RoleConfigValidationResult {
  valid: boolean;
  errors: string[];
  citizens: number;
  limits: RoleLimits | null;
}

export interface RoleStepperBound {
  min: number;
  max: number;
  canIncrement: boolean;
  canDecrement: boolean;
}

export interface RoleStepperBounds {
  mafia: RoleStepperBound;
  doctor: RoleStepperBound;
  detective: RoleStepperBound;
}

/**
 * Exact Role Restriction Table:
 * - 5 players:    minMafia 1, maxMafia 1, maxDoctors 1, maxDetectives 1
 * - 6-7 players:  minMafia 1, maxMafia 2, maxDoctors 1, maxDetectives 1
 * - 8-10 players: minMafia 2, maxMafia 3, maxDoctors 2, maxDetectives 1
 * - 11-12 players:minMafia 3, maxMafia 3, maxDoctors 2, maxDetectives 1
 * - 13-15 players:minMafia 3, maxMafia 4, maxDoctors 2, maxDetectives 2
 */
export function getRoleLimitsForPlayerCount(totalPlayers: number): RoleLimits | null {
  if (!Number.isInteger(totalPlayers) || totalPlayers < MIN_PLAYERS || totalPlayers > MAX_PLAYERS) {
    return null;
  }

  if (totalPlayers === 5) {
    return {
      minMafia: 1,
      maxMafia: 1,
      minDoctors: 0,
      maxDoctors: 1,
      minDetectives: 0,
      maxDetectives: 1,
      minCitizens: MIN_CITIZENS,
    };
  }

  if (totalPlayers <= 7) {
    return {
      minMafia: 1,
      maxMafia: 2,
      minDoctors: 0,
      maxDoctors: 1,
      minDetectives: 0,
      maxDetectives: 1,
      minCitizens: MIN_CITIZENS,
    };
  }

  if (totalPlayers <= 10) {
    return {
      minMafia: 2,
      maxMafia: 3,
      minDoctors: 0,
      maxDoctors: 2,
      minDetectives: 0,
      maxDetectives: 1,
      minCitizens: MIN_CITIZENS,
    };
  }

  if (totalPlayers <= 12) {
    return {
      minMafia: 3,
      maxMafia: 3,
      minDoctors: 0,
      maxDoctors: 2,
      minDetectives: 0,
      maxDetectives: 1,
      minCitizens: MIN_CITIZENS,
    };
  }

  return {
    minMafia: 3,
    maxMafia: 4,
    minDoctors: 0,
    maxDoctors: 2,
    minDetectives: 0,
    maxDetectives: 2,
    minCitizens: MIN_CITIZENS,
  };
}

export function getEffectiveLimitsPlayerCount(totalPlayers: number): number {
  if (!Number.isFinite(totalPlayers)) return MIN_PLAYERS;
  return Math.max(MIN_PLAYERS, Math.min(MAX_PLAYERS, Math.floor(totalPlayers)));
}

export function getDefaultRoleConfig(totalPlayers: number): RoleConfig {
  const effective = getEffectiveLimitsPlayerCount(totalPlayers);
  if (effective === 5) return { mafia: 1, doctor: 1, detective: 1 };
  if (effective <= 9) return { mafia: 2, doctor: 1, detective: 1 };
  if (effective <= 12) return { mafia: 3, doctor: 2, detective: 1 };
  if (effective === 13) return { mafia: 3, doctor: 2, detective: 2 };
  return { mafia: 4, doctor: 2, detective: 2 };
}

export function calculateCitizenCount(totalPlayers: number, config: RoleConfig): number {
  return totalPlayers - config.mafia - config.doctor - config.detective;
}

export interface ValidateRoleConfigOptions {
  /**
   * When true, lobbies with fewer than MIN_PLAYERS (e.g. 1-4 players still waiting
   * for friends to join) are validated against the 5-player minimum baseline so hosts
   * can pre-configure roles before everyone joins. Game start MUST keep this false.
   */
  allowUnderMinPlayers?: boolean;
}

export function validateRoleConfig(
  totalPlayers: number,
  config: RoleConfig,
  options?: ValidateRoleConfigOptions,
): RoleConfigValidationResult {
  const errors: string[] = [];

  if (!Number.isInteger(totalPlayers)) {
    return {
      valid: false,
      errors: ['Total player count must be a whole number.'],
      citizens: 0,
      limits: null,
    };
  }

  if (totalPlayers > MAX_PLAYERS) {
    return {
      valid: false,
      errors: [`Maximum ${MAX_PLAYERS} players are allowed in a room.`],
      citizens: calculateCitizenCount(totalPlayers, config),
      limits: null,
    };
  }

  const effectivePlayers =
    options?.allowUnderMinPlayers && totalPlayers < MIN_PLAYERS ? MIN_PLAYERS : totalPlayers;

  if (!options?.allowUnderMinPlayers && totalPlayers < MIN_PLAYERS) {
    return {
      valid: false,
      errors: [`At least ${MIN_PLAYERS} players are required to start a match.`],
      citizens: calculateCitizenCount(totalPlayers, config),
      limits: getRoleLimitsForPlayerCount(MIN_PLAYERS),
    };
  }

  const limits = getRoleLimitsForPlayerCount(effectivePlayers);
  if (!limits) {
    return {
      valid: false,
      errors: [`Player count must be between ${MIN_PLAYERS} and ${MAX_PLAYERS}.`],
      citizens: 0,
      limits: null,
    };
  }

  const { mafia, doctor, detective } = config;
  const citizens = calculateCitizenCount(effectivePlayers, config);

  if (!Number.isInteger(mafia) || !Number.isInteger(doctor) || !Number.isInteger(detective)) {
    errors.push('Role counts must be whole numbers.');
  }

  if (mafia < 1) {
    errors.push('At least 1 Mafia must be assigned.');
  } else if (mafia < limits.minMafia) {
    errors.push(`Minimum ${limits.minMafia} Mafia required for ${effectivePlayers} players.`);
  }

  if (mafia > limits.maxMafia) {
    errors.push(`Maximum ${limits.maxMafia} Mafia allowed for ${effectivePlayers} players.`);
  }

  if (mafia * 2 >= effectivePlayers) {
    errors.push('Mafia must be fewer than half of the total players.');
  }

  if (doctor < limits.minDoctors) {
    errors.push('Doctor count cannot be negative.');
  } else if (doctor > limits.maxDoctors) {
    errors.push(
      `Maximum ${limits.maxDoctors} ${limits.maxDoctors === 1 ? 'Doctor' : 'Doctors'} allowed for ${effectivePlayers} players.`,
    );
  }

  if (detective < limits.minDetectives) {
    errors.push('Detective count cannot be negative.');
  } else if (detective > limits.maxDetectives) {
    errors.push(
      `Maximum ${limits.maxDetectives} ${limits.maxDetectives === 1 ? 'Detective' : 'Detectives'} allowed for ${effectivePlayers} players.`,
    );
  }

  if (citizens < MIN_CITIZENS) {
    errors.push(`At least ${MIN_CITIZENS} Citizens must remain after role assignment.`);
  }

  return {
    valid: errors.length === 0,
    errors,
    citizens,
    limits,
  };
}

export function getRoleStepperBounds(
  totalPlayers: number,
  config: RoleConfig,
): RoleStepperBounds {
  const effectivePlayers = getEffectiveLimitsPlayerCount(totalPlayers);
  const limits = getRoleLimitsForPlayerCount(effectivePlayers)!;
  const citizens = calculateCitizenCount(effectivePlayers, config);

  const canAddAnyRole = citizens > MIN_CITIZENS;
  const maxMafiaHalfLimit = Math.floor((effectivePlayers - 1) / 2);
  const effectiveMaxMafia = Math.min(limits.maxMafia, maxMafiaHalfLimit);

  return {
    mafia: {
      min: limits.minMafia,
      max: effectiveMaxMafia,
      canIncrement: config.mafia < effectiveMaxMafia && canAddAnyRole,
      canDecrement: config.mafia > limits.minMafia,
    },
    doctor: {
      min: limits.minDoctors,
      max: limits.maxDoctors,
      canIncrement: config.doctor < limits.maxDoctors && canAddAnyRole,
      canDecrement: config.doctor > limits.minDoctors,
    },
    detective: {
      min: limits.minDetectives,
      max: limits.maxDetectives,
      canIncrement: config.detective < limits.maxDetectives && canAddAnyRole,
      canDecrement: config.detective > limits.minDetectives,
    },
  };
}
