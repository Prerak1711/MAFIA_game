import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_VISUAL_SEATS,
  MIN_VISUAL_SEATS,
  assignStableSeats,
  computeAdjacentSeatSpacing,
  computeResponsiveCamera,
  computeSeatFocusTarget,
  computeTableMetrics,
  getSeatTransform,
} from './seatLayout';
import type { RoomMember } from '../shared/types';

function makeMember(id: string, overrides: Partial<RoomMember> = {}): RoomMember {
  return {
    room_id: 'room-1',
    user_id: id,
    username: `Player_${id}`,
    avatar_id: 0,
    is_ready: true,
    is_bot: false,
    is_connected: true,
    last_seen: Date.now(),
    joined_at: Date.now(),
    ...overrides,
  };
}

test('computeTableMetrics scales from 8 default seats up to 15 without crowding', () => {
  const small = computeTableMetrics(1);
  assert.equal(small.seatCount, MIN_VISUAL_SEATS);
  assert.ok(small.chairRadius > small.tableRadius);
  assert.ok(small.coasterRadius < small.tableRadius);

  const medium = computeTableMetrics(8);
  assert.equal(medium.seatCount, 8);

  const full = computeTableMetrics(15);
  assert.equal(full.seatCount, MAX_VISUAL_SEATS);
  assert.ok(full.tableRadius > small.tableRadius);

  // Every seat count from 8 to 15 must maintain comfortable chair spacing (>= 1.45m)
  for (let count = 1; count <= 15; count++) {
    const m = computeTableMetrics(count);
    const spacing = computeAdjacentSeatSpacing(m.seatCount, m.chairRadius);
    assert.ok(
      spacing >= 1.45,
      `Expected seat spacing >= 1.45m for ${count} members (got ${spacing.toFixed(3)}m)`
    );
  }
});

test('getSeatTransform places seat 0 at head of table (-Z) facing inward toward origin', () => {
  const head = getSeatTransform(0, 8, 3.2);
  assert.ok(Math.abs(head.x) < 1e-6);
  assert.ok(Math.abs(head.z + 3.2) < 1e-6);
  // Facing +Z (toward table center from -Z) has rotationY = 0
  assert.ok(Math.abs(head.rotationY) < 1e-6);

  const opposite = getSeatTransform(4, 8, 3.2);
  assert.ok(Math.abs(opposite.x) < 1e-6);
  assert.ok(Math.abs(opposite.z - 3.2) < 1e-6);
  assert.ok(Math.abs(Math.abs(opposite.rotationY) - Math.PI) < 1e-6);
});

test('assignStableSeats anchors host to seat 0 and preserves existing seats across joins and leaves', () => {
  const m1 = makeMember('host');
  const m2 = makeMember('p2');
  const m3 = makeMember('p3');
  const m4 = makeMember('p4');

  const first = assignStableSeats([m1, m2, m3], 'host', new Map(), 8);
  assert.equal(first.get('host'), 0);
  assert.equal(first.size, 3);
  assert.equal(new Set(first.values()).size, 3);

  const p2Seat = first.get('p2');
  const p3Seat = first.get('p3');

  // Add m4 and remove m2: p3 must stay in the exact same chair
  const second = assignStableSeats([m1, m3, m4], 'host', first, 8);
  assert.equal(second.get('host'), 0);
  assert.equal(second.get('p3'), p3Seat);
  assert.equal(second.has('p2'), false);
  assert.equal(second.has('p4'), true);
  assert.equal(new Set(second.values()).size, 3);
  assert.notEqual(p2Seat, undefined);
});

test('computeResponsiveCamera widens FOV and increases distance on portrait mobile viewports', () => {
  const desktop = computeResponsiveCamera(1440 / 900, 2.45);
  const mobile = computeResponsiveCamera(390 / 844, 2.45);

  assert.ok(mobile.fov > desktop.fov);
  assert.ok(mobile.distance > desktop.distance);
  assert.ok(mobile.distance <= mobile.maxDistance);
  assert.ok(desktop.distance >= desktop.minDistance);
});

test('computeSeatFocusTarget returns neutral table center when unhovered and biased target on hover', () => {
  assert.deepEqual(computeSeatFocusTarget(null), [0, 0.92, 0]);
  const focused = computeSeatFocusTarget({ x: 3.0, z: -2.0 }, 0.3);
  assert.deepEqual(focused, [0.9, 1.05, -0.6]);
});
