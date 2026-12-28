import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FAQ_ITEMS,
  HOW_TO_PLAY_STEPS,
  ROLE_BALANCE_ROWS,
  SEO_CONFIG,
  buildStructuredData,
  resolveRobotsDirective,
} from './seo';
import { getRoleLimitsForPlayerCount } from './roleConfig';

const ROOT_DIR = process.cwd();

test('SEO metadata uses canonical www.mafiag.me domain and SERP-safe lengths', () => {
  assert.equal(SEO_CONFIG.canonicalUrl, 'https://www.mafiag.me/');
  assert.equal(SEO_CONFIG.ogImageUrl, 'https://www.mafiag.me/og-image.jpg');
  assert.ok(
    SEO_CONFIG.title.length >= 30 && SEO_CONFIG.title.length <= 60,
    `Title length ${SEO_CONFIG.title.length} should be 30–60 characters`
  );
  assert.ok(
    SEO_CONFIG.description.length >= 120 && SEO_CONFIG.description.length <= 160,
    `Description length ${SEO_CONFIG.description.length} should be 120–160 characters`
  );
});

test('resolveRobotsDirective prevents indexing of private room and autostart query URLs', () => {
  assert.equal(resolveRobotsDirective(''), 'index, follow, max-image-preview:large');
  assert.equal(resolveRobotsDirective('?utm_source=friend'), 'index, follow, max-image-preview:large');
  assert.equal(resolveRobotsDirective('?join=ABC234'), 'noindex, nofollow');
  assert.equal(resolveRobotsDirective('?autostart=1'), 'noindex, nofollow');
});

test('ROLE_BALANCE_ROWS mirrors exact authoritative roleConfig limits', () => {
  assert.equal(ROLE_BALANCE_ROWS.length, 5);
  for (const row of ROLE_BALANCE_ROWS) {
    const limits = getRoleLimitsForPlayerCount(row.samplePlayerCount);
    assert.ok(limits, `Expected limits for ${row.samplePlayerCount} players`);
    assert.equal(row.minMafia, limits.minMafia);
    assert.equal(row.maxMafia, limits.maxMafia);
    assert.equal(row.maxDoctors, limits.maxDoctors);
    assert.equal(row.maxDetectives, limits.maxDetectives);
  }
});

test('Structured data contains truthful WebSite, VideoGame, and FAQPage entries with no fabricated metrics', () => {
  const schema = buildStructuredData();
  assert.equal(schema['@context'], 'https://schema.org');
  const types = schema['@graph'].map((node) => node['@type']);
  assert.deepEqual(types, ['WebSite', ['VideoGame', 'WebApplication'], 'FAQPage']);

  const serialized = JSON.stringify(schema);
  assert.ok(!serialized.includes('aggregateRating'), 'Must not invent aggregateRating');
  assert.ok(!serialized.includes('reviewCount'), 'Must not invent reviewCount');
  assert.ok(!serialized.includes('downloadCount'), 'Must not invent downloadCount');

  const faqNode = schema['@graph'][2] as { mainEntity: Array<{ name: string; acceptedAnswer: { text: string } }> };
  assert.equal(faqNode.mainEntity.length, FAQ_ITEMS.length);
  assert.ok(HOW_TO_PLAY_STEPS.length >= 4);
});

test('index.html metadata, canonical URL, favicon links, and JSON-LD stay synced with seo.ts', () => {
  const html = fs.readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf8');
  assert.ok(html.includes(`<title>${SEO_CONFIG.title}</title>`));
  assert.ok(html.includes(`content="${SEO_CONFIG.description}"`));
  assert.ok(html.includes(`<link rel="canonical" href="${SEO_CONFIG.canonicalUrl}" />`));
  assert.ok(html.includes(`property="og:url" content="${SEO_CONFIG.canonicalUrl}"`));
  assert.ok(html.includes(`property="og:image" content="${SEO_CONFIG.ogImageUrl}"`));
  assert.ok(html.includes(`name="twitter:card" content="summary_large_image"`));
  assert.ok(html.includes(`rel="icon" type="image/svg+xml" href="/favicon.svg"`));
  assert.ok(html.includes(`rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png"`));
  assert.ok(html.includes(`rel="manifest" href="/site.webmanifest"`));

  const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(ldMatch, 'Expected application/ld+json script block in index.html');
  const parsedLd = JSON.parse(ldMatch[1]);
  assert.deepEqual(parsedLd, buildStructuredData());
});

test('public/sitemap.xml and public/robots.txt are valid and exclude private room URLs', () => {
  const sitemap = fs.readFileSync(path.join(ROOT_DIR, 'public/sitemap.xml'), 'utf8');
  assert.ok(sitemap.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(sitemap.includes('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'));
  const locs = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
  assert.deepEqual(locs, ['', 'play-mafia-online', 'mafia-game-with-friends', 'how-to-play-mafia', 'mafia-game-roles', 'online-social-deduction-games'].map((slug) => SEO_CONFIG.canonicalUrl + slug));
  assert.ok(!sitemap.includes('?join='));
  assert.ok(!sitemap.includes('?autostart='));

  const robots = fs.readFileSync(path.join(ROOT_DIR, 'public/robots.txt'), 'utf8');
  assert.ok(robots.includes('User-agent: *'));
  assert.ok(robots.includes('Allow: /'));
  assert.ok(robots.includes('Disallow: /*?join='));
  assert.ok(robots.includes(`Sitemap: ${SEO_CONFIG.canonicalUrl}sitemap.xml`));
});
