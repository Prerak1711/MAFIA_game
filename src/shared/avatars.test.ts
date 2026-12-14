import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  AVATAR_PRESETS,
  DEFAULT_AVATAR_PRESET,
  normalizeAvatarId,
  parseAvatarId,
  resolveAvatarPreset,
} from './avatars.ts';

test('defines 12 unique Mafia avatars with stable mafia_01..mafia_12 slugs', () => {
  assert.equal(AVATAR_PRESETS.length, 12);

  const ids = new Set<number>();
  const slugs = new Set<string>();
  const urls = new Set<string>();

  AVATAR_PRESETS.forEach((preset, index) => {
    const expectedSlug = `mafia_${String(index + 1).padStart(2, '0')}`;
    assert.equal(preset.id, index);
    assert.equal(preset.slug, expectedSlug);
    assert.equal(preset.imageUrl, `/assets/avatars/${expectedSlug}.png`);
    assert.ok(preset.label.length >= 3);

    ids.add(preset.id);
    slugs.add(preset.slug);
    urls.add(preset.imageUrl);
  });

  assert.equal(ids.size, 12);
  assert.equal(slugs.size, 12);
  assert.equal(urls.size, 12);
});

test('all 12 individual Mafia avatar PNG files exist in public/assets/avatars', () => {
  for (const preset of AVATAR_PRESETS) {
    const diskPath = path.join(process.cwd(), 'public', preset.imageUrl.replace(/^\//, ''));
    assert.ok(fs.existsSync(diskPath), `Missing avatar asset on disk: ${diskPath}`);
    const stat = fs.statSync(diskPath);
    assert.ok(stat.size > 5_000, `Avatar asset looks unexpectedly small: ${diskPath} (${stat.size} bytes)`);
  }
});

test('resolves numeric IDs, string slugs, and safely falls back on invalid/legacy IDs', () => {
  assert.equal(resolveAvatarPreset(0).slug, 'mafia_01');
  assert.equal(resolveAvatarPreset(11).slug, 'mafia_12');
  assert.equal(resolveAvatarPreset('mafia_05').id, 4);
  assert.equal(resolveAvatarPreset(' MAFIA_12 ').id, 11);
  assert.equal(resolveAvatarPreset('7').slug, 'mafia_08');

  // Legacy, out-of-range, and malformed inputs fall back cleanly to mafia_01
  assert.equal(resolveAvatarPreset(-1), DEFAULT_AVATAR_PRESET);
  assert.equal(resolveAvatarPreset(99), DEFAULT_AVATAR_PRESET);
  assert.equal(resolveAvatarPreset(Number.NaN), DEFAULT_AVATAR_PRESET);
  assert.equal(resolveAvatarPreset(null), DEFAULT_AVATAR_PRESET);
  assert.equal(resolveAvatarPreset(undefined), DEFAULT_AVATAR_PRESET);
  assert.equal(resolveAvatarPreset('cat_01'), DEFAULT_AVATAR_PRESET);
  assert.equal(normalizeAvatarId('unknown_avatar'), 0);

  // Strict parser rejects out-of-range or malformed inputs
  assert.equal(parseAvatarId(12), null);
  assert.equal(parseAvatarId(-1), null);
  assert.equal(parseAvatarId('mafia_13'), null);
  assert.equal(parseAvatarId(3.5), null);
});
