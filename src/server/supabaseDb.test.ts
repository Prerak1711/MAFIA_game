import test from 'node:test';
import assert from 'node:assert/strict';
import { getSupabaseConfig } from './supabaseDb.ts';

test('getSupabaseConfig accepts new SUPABASE_SECRET_KEY (sb_secret_*) and strips quotes', () => {
  const cfg = getSupabaseConfig({
    SUPABASE_URL: ' "https://example.supabase.co/" ',
    SUPABASE_SECRET_KEY: '"sb_secret_test_key_123456"',
  });

  assert.ok(cfg);
  assert.equal(cfg.url, 'https://example.supabase.co');
  assert.equal(cfg.secretKey, 'sb_secret_test_key_123456');
  assert.equal(cfg.keyType, 'secret');
});

test('getSupabaseConfig prefers SUPABASE_SECRET_KEY over legacy SUPABASE_SERVICE_ROLE_KEY', () => {
  const cfg = getSupabaseConfig({
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_SECRET_KEY: 'sb_secret_preferred_key',
    SUPABASE_SERVICE_ROLE_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.legacy',
  });

  assert.ok(cfg);
  assert.equal(cfg.secretKey, 'sb_secret_preferred_key');
  assert.equal(cfg.keyType, 'secret');
});

test('getSupabaseConfig falls back to legacy SUPABASE_SERVICE_ROLE_KEY when SUPABASE_SECRET_KEY is absent', () => {
  const cfg = getSupabaseConfig({
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.legacy',
  });

  assert.ok(cfg);
  assert.equal(cfg.secretKey, 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.legacy');
  assert.equal(cfg.keyType, 'legacy_service_role');
});

test('getSupabaseConfig rejects browser publishable keys (sb_publishable_*)', () => {
  const cfg = getSupabaseConfig({
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_SECRET_KEY: 'sb_publishable_do_not_use_on_server',
  });

  assert.equal(cfg, null);
});
