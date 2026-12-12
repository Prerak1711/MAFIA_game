import type { RoomMember } from '../shared/types';

export interface TableMetrics {
  seatCount: number;
  tableRadius: number;
  chairRadius: number;
  avatarRadius: number;
  coasterRadius: number;
}

export interface SeatTransform {
  seatIndex: number;
  angle: number;
  x: number;
  z: number;
  /** Y-axis rotation (radians) so the chair/avatar faces inward toward table center (0, 0, 0). */
  rotationY: number;
}

export interface ResponsiveCameraConfig {
  fov: number;
  distance: number;
  height: number;
  minDistance: number;
  maxDistance: number;
}

export const MIN_VISUAL_SEATS = 8;
export const MAX_VISUAL_SEATS = 15;

/**
 * Dynamically scales the circular Mafia table and seat ring so 1–8 players sit
 * around an intimate 8-seat parlor table, expanding smoothly up to 15 seats with
 * comfortable chord clearance and zero chair overlap.
 */
export function computeTableMetrics(memberCount: number): TableMetrics {
  const clampedMembers = Math.max(0, Math.min(MAX_VISUAL_SEATS, Math.floor(memberCount)));
  const seatCount = Math.max(MIN_VISUAL_SEATS, clampedMembers);

  // Expand table radius gently as seats grow from 8 -> 15 so adjacent seats always have >= 1.45m spacing
  const extraSeats = Math.max(0, seatCount - MIN_VISUAL_SEATS);
  const tableRadius = Number((2.45 + extraSeats * 0.145).toFixed(3));
  const chairRadius = Number((tableRadius + 0.72).toFixed(3));
  const avatarRadius = Number((tableRadius + 0.66).toFixed(3));
  const coasterRadius = Number((tableRadius - 0.32).toFixed(3));

  return {
    seatCount,
    tableRadius,
    chairRadius,
    avatarRadius,
    coasterRadius,
  };
}

/**
 * Computes polar world coordinates on the XZ plane for a seat around the circular table.
 * Seat 0 sits directly opposite the default camera (+Z camera looks toward -Z head of table),
 * making Seat 0 (the Host) the dramatic focal head of the table on entrance.
 */
export function getSeatTransform(
  seatIndex: number,
  seatCount: number,
  radius: number
): SeatTransform {
  const safeCount = Math.max(1, seatCount);
  const normalizedIndex = ((seatIndex % safeCount) + safeCount) % safeCount;
  // Angle = -PI/2 puts seat 0 at (x = 0, z = -radius), directly facing the camera at +Z
  const angle = -Math.PI / 2 + (normalizedIndex / safeCount) * Math.PI * 2;
  const x = Math.cos(angle) * radius;
  const z = Math.sin(angle) * radius;
  // Facing inward toward (0, 0, 0) in Three.js (+Z forward local axis)
  const rotationY = Math.atan2(-x, -z);

  return {
    seatIndex: normalizedIndex,
    angle,
    x,
    z,
    rotationY,
  };
}

/**
 * Returns the Euclidean chord spacing between two adjacent chairs at `chairRadius`.
 */
export function computeAdjacentSeatSpacing(seatCount: number, chairRadius: number): number {
  if (seatCount <= 1) return chairRadius * 2;
  return 2 * chairRadius * Math.sin(Math.PI / seatCount);
}

/**
 * Assigns each active RoomMember a deterministic, stable seat index around the table.
 * - The host is pinned to seat 0 (head of table) unless another seat was explicitly preserved.
 * - Existing seated players keep their seat index as other players join or leave, avoiding jarring shuffling.
 */
export function assignStableSeats(
  members: RoomMember[],
  hostUserId: string,
  previousAssignments: ReadonlyMap<string, number>,
  seatCount: number
): Map<string, number> {
  const next = new Map<string, number>();
  const used = new Set<number>();

  const activeIds = new Set(members.map((m) => m.user_id));

  // 1. Anchor host to seat 0 if host is in the room
  const hostMember = members.find((m) => m.user_id === hostUserId);
  if (hostMember) {
    next.set(hostMember.user_id, 0);
    used.add(0);
  }

  // 2. Preserve existing valid seat indices for returning non-host members
  for (const m of members) {
    if (next.has(m.user_id)) continue;
    const prevSeat = previousAssignments.get(m.user_id);
    if (
      prevSeat !== undefined &&
      prevSeat >= 0 &&
      prevSeat < seatCount &&
      !used.has(prevSeat) &&
      activeIds.has(m.user_id)
    ) {
      next.set(m.user_id, prevSeat);
      used.add(prevSeat);
    }
  }

  // 3. Place newly joined members in balanced alternating seats flanking the host
  // Order: 1, seatCount-1, 2, seatCount-2, ... so small lobbies look symmetrically balanced
  const balancedOrder: number[] = [];
  for (let offset = 1; offset <= Math.ceil(seatCount / 2); offset++) {
    const right = offset % seatCount;
    const left = (seatCount - offset) % seatCount;
    if (!balancedOrder.includes(right)) balancedOrder.push(right);
    if (!balancedOrder.includes(left)) balancedOrder.push(left);
  }
  if (!balancedOrder.includes(0)) balancedOrder.push(0);

  for (const m of members) {
    if (next.has(m.user_id)) continue;
    const openSeat = balancedOrder.find((idx) => !used.has(idx));
    if (openSeat !== undefined) {
      next.set(m.user_id, openSeat);
      used.add(openSeat);
    }
  }

  return next;
}

/**
 * Computes responsive perspective camera framing so desktop widescreens enjoy
 * cinematic depth while portrait tablets and phones frame the full circular table cleanly.
 */
export function computeResponsiveCamera(
  aspect: number,
  tableRadius: number
): ResponsiveCameraConfig {
  const safeAspect = Math.max(0.45, Math.min(2.6, Number.isFinite(aspect) ? aspect : 16 / 9));
  const isPortrait = safeAspect < 0.85;
  const isCompact = safeAspect < 1.2;

  const fov = isPortrait ? 52 : isCompact ? 47 : 42;
  const baseDistance = tableRadius * 2.55;
  const portraitBoost = isPortrait ? (0.85 - safeAspect) * 4.4 + 1.25 : 0;
  const distance = Number(Math.min(9.2, baseDistance + portraitBoost).toFixed(3));
  const height = Number((isPortrait ? 4.45 : 3.75 + (tableRadius - 2.45) * 0.45).toFixed(3));

  return {
    fov,
    distance,
    height,
    minDistance: Number(Math.max(3.6, tableRadius + 1.85).toFixed(3)),
    maxDistance: 9.6,
  };
}

/**
 * Computes a gentle camera target bias toward a hovered or selected seat so the
 * table stays centered while lending dramatic focus to the inspected player.
 */
export function computeSeatFocusTarget(
  seat: Pick<SeatTransform, 'x' | 'z'> | null,
  focusStrength = 0.28
): [number, number, number] {
  if (!seat) return [0, 0.92, 0];
  const clamped = Math.max(0, Math.min(0.6, focusStrength));
  return [
    Number((seat.x * clamped).toFixed(3)),
    1.05,
    Number((seat.z * clamped).toFixed(3)),
  ];
}
