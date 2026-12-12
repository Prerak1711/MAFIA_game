export interface PlazaFigureSlot {
  userId: string;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  row: 0 | 1;
}

export interface NightCameraRigConfig {
  fov: number;
  entryPosition: [number, number, number];
  restPosition: [number, number, number];
  restLookAt: [number, number, number];
  focusShiftScale: number;
  lockedPullbackZ: number;
}

/**
 * Computes responsive 3D plaza positions for 1..15 living players arranged along
 * a moonlit semicircular noir courtyard arc.
 * - Up to 8 players: single clean crescent arc at ground elevation y = 0.
 * - 9..15 players: staggered 2-row amphitheater arc (back terrace slightly elevated
 *   by y = 0.24m) so zero silhouettes ever overlap or clip off-screen.
 */
export function computePlazaPositions(
  userIds: readonly string[],
  isCompactViewport: boolean
): PlazaFigureSlot[] {
  const count = userIds.length;
  if (count === 0) return [];

  const slots: PlazaFigureSlot[] = [];

  if (count <= 8) {
    const radiusX = isCompactViewport ? 4.3 : 5.4;
    const radiusZ = isCompactViewport ? 2.6 : 3.2;
    const maxAngle = count === 1 ? 0 : Math.min(Math.PI * 0.43, 0.22 * (count - 1));

    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0 : (i / (count - 1)) * 2 - 1; // -1 .. +1
      const angle = t * maxAngle;
      const x = Math.sin(angle) * radiusX;
      const z = -Math.cos(angle) * radiusZ - 0.6;
      // Face gently inward toward the foreground camera vantage point (0, 0, 9.5)
      const rotationY = Math.atan2(-x, 9.5 - z);
      slots.push({ userId: userIds[i], x, y: 0, z, rotationY, row: 0 });
    }
    return slots;
  }

  // Two-row staggered amphitheater for 9..15 players
  const frontCount = Math.ceil(count / 2);
  const backCount = count - frontCount;

  const frontRadiusX = isCompactViewport ? 4.6 : 5.6;
  const frontRadiusZ = isCompactViewport ? 2.2 : 2.6;
  const backRadiusX = isCompactViewport ? 5.3 : 6.6;
  const backRadiusZ = isCompactViewport ? 4.2 : 4.8;

  const frontMaxAngle = Math.PI * 0.42;
  const backMaxAngle = Math.PI * 0.45;

  for (let i = 0; i < frontCount; i++) {
    const t = frontCount === 1 ? 0 : (i / (frontCount - 1)) * 2 - 1;
    const angle = t * frontMaxAngle;
    const x = Math.sin(angle) * frontRadiusX;
    const z = -Math.cos(angle) * frontRadiusZ + 0.1;
    const rotationY = Math.atan2(-x, 9.5 - z);
    slots.push({ userId: userIds[i], x, y: 0, z, rotationY, row: 0 });
  }

  for (let j = 0; j < backCount; j++) {
    const t = backCount === 1 ? 0 : (j / (backCount - 1)) * 2 - 1;
    const angle = t * backMaxAngle;
    const x = Math.sin(angle) * backRadiusX;
    const z = -Math.cos(angle) * backRadiusZ - 1.1;
    const rotationY = Math.atan2(-x, 9.5 - z);
    slots.push({ userId: userIds[frontCount + j], x, y: 0.24, z, rotationY, row: 1 });
  }

  return slots;
}

/**
 * Responsive camera framing ensuring the entire suspect crescent sits cleanly
 * in the upper-center safe viewport above the bottom Action Dock on desktop and mobile.
 */
export function computeNightCamera(aspect: number): NightCameraRigConfig {
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 16 / 9;

  if (safeAspect < 0.72) {
    // Portrait mobile (e.g. 390x844, aspect ~0.46)
    return {
      fov: 54,
      entryPosition: [0, 7.2, 16.5],
      restPosition: [0, 3.6, 13.0],
      restLookAt: [0, 0.55, -2.0],
      focusShiftScale: 0.32,
      lockedPullbackZ: 0.9,
    };
  }

  if (safeAspect < 1.15) {
    // Tablet / square split-view
    return {
      fov: 48,
      entryPosition: [0, 6.4, 14.5],
      restPosition: [0, 3.3, 11.2],
      restLookAt: [0, 0.75, -2.1],
      focusShiftScale: 0.34,
      lockedPullbackZ: 0.75,
    };
  }

  // Standard & wide desktop (e.g. 1440x900, aspect 1.6)
  return {
    fov: 42,
    entryPosition: [0, 6.2, 13.4],
    restPosition: [0, 3.05, 9.8],
    restLookAt: [0, 0.85, -2.2],
    focusShiftScale: 0.36,
    lockedPullbackZ: 0.65,
  };
}
