import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { FAQ_ITEMS, SEO_CONFIG } from './seo';

const root = path.resolve(import.meta.dirname, '../..');
execFileSync('node', ['scripts/seo-pages.mjs'], { cwd: root });
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');
const slugs = ['play-mafia-online', 'mafia-game-with-friends', 'how-to-play-mafia', 'mafia-game-roles', 'online-social-deduction-games'];
const pages = slugs.map((slug) => ({ slug, html: read(`public/${slug}.html`) }));
const pick = (html: string, re: RegExp) => html.match(re)?.[1] ?? assert.fail(`missing ${re}`);

test('five pages have unique titles, descriptions and correct canonicals', () => {
  assert.equal(new Set(pages.map((p) => pick(p.html, /<title>(.*?)<\/title>/))).size, 5);
  assert.equal(new Set(pages.map((p) => pick(p.html, /name="description" content="(.*?)"/))).size, 5);
  for (const { slug, html } of pages) {
    assert.equal(pick(html, /rel="canonical" href="(.*?)"/), SEO_CONFIG.canonicalUrl + slug);
  }
});

test('role guide and FAQ describe six roles, Jester and sign-in accurately', () => {
  const guide = read('public/mafia-game-roles.html');
  for (const role of ['Godfather', 'Mafia', 'Detective', 'Doctor', 'Civilian', 'Jester']) {
    assert.ok(guide.includes(`<h3>${role}</h3>`), role);
  }
  assert.match(guide, /optional role.*daytime vote\. Dying at night does not count/);
  assert.match(read('public/how-to-play-mafia.html'), /voted out during the day\. The match then carries on/);
  assert.match(read('public/play-mafia-online.html'), /Online rooms require Google sign-in/);
  assert.match(read('public/play-mafia-online.html'), /Sign in, open Browse Rooms/);
  const faq = FAQ_ITEMS.map((item) => item.answer).join(' ');
  assert.match(faq, /neutral Jester wins individually.*match continues/);
  assert.match(faq, /requires Google sign-in/);
  assert.match(faq, /signed-in players find it under Browse Rooms/);
});

test('sitemap has six URLs, 404 is noindex, internal links resolve', () => {
  const locs = [...read('public/sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g)];
  assert.equal(locs.length, 6);
  const notFound = read('public/404.html');
  assert.match(notFound, /name="robots" content="noindex"/);
  const valid = new Set(['/', ...slugs.map((s) => `/${s}`), '/favicon.svg', '/seo.css']);
  const sources = [notFound, ...pages.map((p) => p.html), read('src/components/LandingSeoContent.tsx')];
  for (const source of sources) {
    for (const [, href] of source.matchAll(/href="(\/[^"]*)"/g)) assert.ok(valid.has(href), href);
  }
});
