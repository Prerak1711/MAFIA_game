import test from 'node:test';
import assert from 'node:assert/strict';
import { computeNightCamera, computePlazaPositions } from './nightPlazaLayout.ts';

test('computePlazaPositions produces non-overlapping spaced positions for 2..15 players', () => {
  for (let count = 2; count <= 15; count++) {
    const ids = Array.from({ length: count }, (_, i) => `p-${i + 1}`);
    const desktopSlots = computePlazaPositions(ids, false);
    assert.equal(desktopSlots.length, count);

    // Every pair of silhouettes must keep at least 1.05m horizontal/3D clearance
    for (let i = 0; i < desktopSlots.length; i++) {
      for (let j = i + 1; j < desktopSlots.length; j++) {
        const a = desktopSlots[i];
        const b = desktopSlots[j];
        const dist = Math.hypot(a.x - b.x, a.z - b.z);
        assert.ok(
          dist >= 1.05,
          `Expected >= 1.05m spacing for count=${count}, got ${dist.toFixed(2)}m between ${a.userId} and ${b.userId}`
        );
      }
    }

    // 9+ players use staggered two-row amphitheater
    if (count >= 9) {
      assert.ok(desktopSlots.some((s) => s.row === 1 && s.y > 0));
    } else {
      assert.ok(desktopSlots.every((s) => s.row === 0 && s.y === 0));
    }
  }
});

test('computeNightCamera adapts FOV and pullback cleanly across desktop, tablet, and mobile', () => {
  const desktop = computeNightCamera(1440 / 900);
  const tablet = computeNightCamera(768 / 1024);
  const mobile = computeNightCamera(390 / 844);

  assert.ok(mobile.fov > desktop.fov, 'Mobile uses wider FOV to keep plaza arc framed');
  assert.ok(mobile.restPosition[2] > desktop.restPosition[2], 'Mobile pulls camera back cleanly');
  assert.ok(tablet.restPosition[2] > desktop.restPosition[2]);
});
