// Generates static, crawlable pages into public/. Run: node scripts/seo-pages.mjs
import fs from 'node:fs';
const site = 'https://www.mafiag.me';
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const pages = {
  'play-mafia-online': ['Play Mafia Online in Your Browser', 'Start a Mafia match in your browser: what you need, how long setup takes and how to practice with bots. No download.', 'Play Mafia online', `
<p>MafiaG runs in a desktop or mobile browser. It deals the roles and runs the phases, so nobody has to sit out as moderator.</p>
<h2>What you need</h2><p>A modern browser, a display name and a portrait. Online rooms require Google sign-in. As a guest you can try the Quick Solo Lobby with bots.</p>
<h2>No group yet?</h2><p>Sign in, open Browse Rooms and join a public lobby that has space. New to the game? Read <a href="/how-to-play-mafia">the rules</a> first.</p>
<h2>Short on players?</h2><p>A match needs at least five players. The host can add bots to fill empty ones or to practise alone.</p>
<h2>Set the pace</h2><p>Choose Fast, Normal or Slow phase timers when you create the room. Fast suits groups that know the rules; Slow gives new players time to think.</p>`],
  'mafia-game-with-friends': ['Mafia Game With Friends: Private Rooms', 'Create a private MafiaG room, share a 6-character code or invite link, and play Mafia with 5 to 15 friends.', 'Play Mafia with friends', `
<h2>Create a room</h2><p>You and your friends each need to sign in with Google. Select Enter the City, then Create Room. Pick the timers and whether eliminated players reveal their role.</p>
<h2>Invite your group</h2><p>Send the 6-character code or the invite link. Friends choose Join Room and enter the code. Rooms hold up to 15 players. Keep the room Private so it stays out of room discovery; Public rooms are listed for any signed-in player.</p>
<p>Before you start, decide whether to add the <a href="/mafia-game-roles">Jester</a> for extra bluffing.</p>
<h3>Voice and text</h3><p>Talk in Town Square chat, or by voice when it is enabled. The Mafia have a private night channel.</p>
<h2>Tips for a good first game</h2><p>Use Slow timers, agree that nobody shows their screen, and ask each player to name one suspect before voting.</p>`],
  'how-to-play-mafia': ['How to Play Mafia: Rules and Strategy', 'Learn the rules of the Mafia party game: night actions, day discussion, voting, win conditions and beginner strategy.', 'How to play Mafia', `
<p>Mafia is a social deduction game. A hidden minority eliminates players at night while everyone else tries to identify them by day.</p>
<h2>A round</h2><ol><li>Night: the Mafia pick a target, the Detective investigates and the Doctor protects someone.</li><li>Dawn: the result of the night is revealed.</li><li>Discussion: players share suspicions and defend themselves.</li><li>Voting: the town chooses whom to eliminate.</li></ol>
<h2>How to win</h2><p>The town wins when every Mafia member, including the Godfather, is out. The Mafia win when they equal or outnumber the town. A Jester, if enabled, counts for neither side and wins alone by being voted out during the day. The match then carries on.</p>
<p>See what <a href="/mafia-game-roles">each role does</a>.</p>
<h2>Strategy</h2><h3>Town</h3><p>Track who voted for whom. Changed votes often tell you more than speeches.</p><h3>Mafia</h3><p>Keep one consistent story and avoid always voting together.</p>`],
  'mafia-game-roles': ['Mafia Game Roles: What Each One Does', 'MafiaG’s six roles explained: Godfather, Mafia, Detective, Doctor, Civilian and the neutral Jester, with tips.', 'Mafia game roles', `
<h2>Mafia side</h2><h3>Godfather</h3><p>Leads the Mafia (takes one Mafia slot when two or more Mafia play), looks innocent to the Detective, and breaks ties on the nightly hit. Can afford to speak up.</p><h3>Mafia</h3><p>Agrees on a night target in private chat. Blend in during the day.</p>
<h2>Town side</h2><h3>Detective</h3><p>Investigates one player each night. Beware: the Godfather reads as innocent. Reveal findings too early and you become the target.</p><h3>Doctor</h3><p>Protects another player each night — never yourself and never the same player twice in a row.</p><h3>Civilian</h3><p>Has no night action. Your vote and your memory are your tools.</p>
<h2>Neutral</h2><h3>Jester</h3><p>An optional role with its own goal: get eliminated by the daytime vote. Dying at night does not count, nor do ties, skips, or surviving until the end. If voted out by day, the Jester wins alone and the main match continues. Act suspicious, but not so obviously that the town catches on.</p>
<h2>Role counts</h2><p>The host can adjust Mafia, Doctor and Detective numbers within limits set by player count. An enabled Jester takes one Civilian slot.</p>
<p>Ready to use them? <a href="/mafia-game-with-friends">Set up a room</a>.</p>`],
  'online-social-deduction-games': ['Online Social Deduction Games Explained', 'What social deduction games are, how Mafia and Werewolf relate, and what to check before choosing one for your group.', 'Online social deduction games', `
<p>In a social deduction game, players hold hidden roles and work out who is lying through discussion and voting.</p>
<h2>Mafia and Werewolf</h2><p>Werewolf is a re-themed form of Mafia: werewolves replace the Mafia and villagers replace civilians. MafiaG uses the Mafia theme, with an optional neutral Jester. See <a href="/how-to-play-mafia">how a round works</a>.</p>
<h2>Choosing a game for your group</h2><h3>Group size</h3><p>Hidden-team games need enough players to create doubt. MafiaG supports 5 to 15, in <a href="/mafia-game-with-friends">private rooms</a> or public ones.</p><h3>Moderator</h3><p>A game that runs itself lets everyone play.</p><h3>Talking</h3><p>Voice chat feels closest to sitting at a table; text leaves a record you can reread.</p>`],
};
const links = Object.entries(pages).map(([s, p]) => `<a href="/${s}">${esc(p[2])}</a>`).join('');
const shell = (head, body) => `<!doctype html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
${head}
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cinzel:wght@700&family=Plus+Jakarta+Sans:wght@400;700&display=swap">
<link rel="stylesheet" href="/seo.css"></head><body><header><a href="/">MafiaG</a></header><main>${body}</main></body></html>
`;
for (const [slug, [title, desc, h1, content]] of Object.entries(pages)) {
  const url = `${site}/${slug}`, full = `${title} | MafiaG`;
  const ld = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'WebPage', '@id': url, url, name: full, description: desc, isPartOf: { '@id': `${site}/#website` } },
    { '@type': 'BreadcrumbList', itemListElement: [['Home', `${site}/`], [h1, url]].map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })) },
  ] };
  const og = [['og:type', 'website'], ['og:site_name', 'MafiaG'], ['og:image:width', '1200'], ['og:image:height', '630'], ['og:image:alt', 'MafiaG online Mafia game artwork'], ['og:title', full], ['og:description', desc], ['og:url', url], ['og:image', `${site}/og-image.jpg`]]
    .map(([k, v]) => `<meta property="${k}" content="${esc(v)}">`).join('\n');
  fs.writeFileSync(`public/${slug}.html`, shell(`<title>${esc(full)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(url)}">
${og}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(full)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${site}/og-image.jpg">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`,
    `<nav aria-label="Breadcrumb"><a href="/">Home</a> / ${esc(h1)}</nav><h1>${esc(h1)}</h1>${content}<p><a class="cta" href="/">Play MafiaG</a></p><nav class="more" aria-label="Guides">${links}</nav>`));
}
fs.writeFileSync('public/404.html', shell('<title>Page not found | MafiaG</title><meta name="robots" content="noindex">',
  `<h1>Page not found</h1><p>This address doesn't exist. Check the link, or head back to the game.</p><p><a class="cta" href="/">Play MafiaG</a></p><nav class="more" aria-label="Guides">${links}</nav>`));
fs.writeFileSync('public/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${['', ...Object.keys(pages)].map((s) => `  <url>\n    <loc>${site}/${s}</loc>\n  </url>`).join('\n')}
</urlset>
`);
