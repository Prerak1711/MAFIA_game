// Generates static, crawlable pages into public/. Run: node scripts/seo-pages.mjs
import fs from 'node:fs';
const site = 'https://www.mafiag.me';
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const rolesFaq = [
  {
    q: 'What does the Police (Detective) do in a Mafia game?',
    a: 'In MafiaG, the classic Police or Cop role is named Detective. Each night, the Detective secretly investigates one living player and receives a private result showing whether that player is Mafia or Not Mafia. The critical exception is the Godfather, who appears as Not Mafia to the Detective.',
  },
  {
    q: 'Does the Police or Detective catch the Godfather?',
    a: 'No. In MafiaG, the Godfather reads as Not Mafia (innocent) on the Detective’s nightly investigation. To expose a Godfather, the town needs to compare night results, watch voting patterns, and spot contradictions during daytime discussion.',
  },
  {
    q: 'Can the Doctor save themselves in MafiaG?',
    a: 'No. A Doctor can only protect another living player each night—never themselves. A Doctor also cannot protect the same player on two consecutive nights. If a Doctor skips protecting for a night, their last-protected restriction resets.',
  },
  {
    q: 'What happens when the Jester is voted out?',
    a: 'The Jester is an optional neutral role turned off by default. If the host enables it and the town eliminates the Jester by daytime vote, MafiaG announces that the Jester has fooled the town and the Jester wins individually. The main match then continues for the remaining Mafia and Town players. Dying at night, ties, skips, leaving, AFK removals, or surviving to the end do not trigger a Jester win.',
  },
  {
    q: 'How many Mafia, Doctors, and Detectives can play?',
    a: 'MafiaG supports 5 to 15 players. Total Mafia ranges from 1 (in 5-player games) up to 4 (in 13–15-player games), with the Godfather taking one Mafia slot whenever at least 2 Mafia play. Hosts can assign 0 to 1 Doctor for 5–7 players or 0 to 2 Doctors for 8–15 players, and 0 to 1 Detective for 5–12 players or 0 to 2 Detectives for 13–15 players, while keeping at least 2 Citizens.',
  },
  {
    q: 'Does MafiaG include Bodyguard, Serial Killer, or Vigilante roles?',
    a: 'No. MafiaG currently includes six playable roles: Godfather, Mafia, Detective (Police/Cop), Doctor, Civilian, and the optional neutral Jester. Only these roles can be assigned in matches.',
  },
];

const rolesContent = `
<p class="lead">Looking for what the <strong>Police (Detective)</strong> does in Mafia, or how the <strong>Godfather</strong> hides from investigations? This complete guide covers all six playable roles in MafiaG, exact night-action rules, role limits for 5–15 players, and winning strategy.</p>

<aside class="quick-answer" aria-label="Quick answer about the Police role in Mafia">
  <span class="quick-answer-label">Quick Answer</span>
  <p><strong>What does Police do in a Mafia game?</strong> In MafiaG, the Police (or Cop) role is called the <strong>Detective</strong>. Every night, the Detective investigates one living player and privately learns whether that player reads as <em>Mafia</em> or <em>Not Mafia</em>—with one crucial twist: the <strong>Godfather</strong> always reads as <em>Not Mafia</em>.</p>
</aside>

<div class="cta-row">
  <a class="cta" href="/">Play Mafia G Free</a>
  <a class="cta-secondary" href="/play-mafia-online">How to start a browser match</a>
</div>

<nav class="jump-nav" aria-label="On this page">
  <a href="#town-roles">Town (Police, Doctor, Civilian)</a>
  <a href="#mafia-roles">Mafia &amp; Godfather</a>
  <a href="#jester-role">Jester</a>
  <a href="#role-counts">Role Limits</a>
  <a href="#round-resolution">Night &amp; Day Rules</a>
  <a href="#faq">FAQ</a>
</nav>

<h2 id="town-roles">Town Council Roles</h2>
<p class="role-group-intro">The Town wins when every Mafia member—including the Godfather—is eliminated.</p>

<article class="role-card" id="detective">
  <div class="role-card-head">
    <h3>Detective</h3>
    <span class="role-alignment align-town">Town · Classic Police / Cop</span>
  </div>
  <p>If you learned Mafia at a table or in another app, the Detective is the role you know as the <strong>Police</strong> or <strong>Cop</strong>. Each night, the Detective privately picks one living player to investigate and receives a secret verdict: <strong>Mafia</strong> or <strong>Not Mafia</strong>. No other player sees the result.</p>
  <p>The catch is the <strong>Godfather</strong>: a Godfather always returns <em>Not Mafia</em>, so a clear report never guarantees someone is safe unless you have also accounted for the Godfather. Sharing your claim too early makes you the Mafia’s top target—especially if the Doctor cannot protect you twice in a row.</p>
  <dl class="role-meta">
    <div><dt>Night action</dt><dd>Investigate 1 living player</dd></div>
    <div><dt>Reads Godfather as</dt><dd>Not Mafia (innocent)</dd></div>
    <div><dt>Max per match</dt><dd>1 (5–12 players) · 2 (13–15)</dd></div>
  </dl>
</article>

<article class="role-card" id="doctor">
  <div class="role-card-head">
    <h3>Doctor</h3>
    <span class="role-alignment align-town">Town · Protection</span>
  </div>
  <p>Each night, the Doctor chooses <strong>one other living player</strong> to protect from the Mafia’s nightly hit. If the Mafia targets that same player, the attack is blocked. MafiaG’s Dawn announcement never reveals whether a Doctor actually made a save—only the night’s casualty outcome—so keep your reads discreet.</p>
  <p>Two strict rules stop the Doctor from stalling the game: you <strong>cannot protect yourself</strong>, and you <strong>cannot protect the same player two nights in a row</strong>. If you skip protecting for a night, that repeat restriction resets. In larger lobbies with two Doctors, each Doctor protects independently.</p>
  <dl class="role-meta">
    <div><dt>Night action</dt><dd>Protect 1 other living player</dd></div>
    <div><dt>Restrictions</dt><dd>No self-save · No consecutive repeat</dd></div>
    <div><dt>Max per match</dt><dd>1 (5–7 players) · 2 (8–15)</dd></div>
  </dl>
</article>

<article class="role-card" id="civilian">
  <div class="role-card-head">
    <h3>Civilian</h3>
    <span class="role-alignment align-town">Town · Deduction &amp; Vote</span>
  </div>
  <p>Civilians have no night action, which means they can never be caught sneaking a claim that clashes with the log—and their daytime vote counts just as much as the Detective’s. Good Civilians track who pushed early accusations, who switched votes at the last second, and who stayed suspiciously silent during close rounds.</p>
  <dl class="role-meta">
    <div><dt>Night action</dt><dd>None</dd></div>
    <div><dt>Investigation result</dt><dd>Not Mafia</dd></div>
    <div><dt>Minimum assigned</dt><dd>At least 2 (before Jester swap)</dd></div>
  </dl>
</article>

<h2 id="mafia-roles">Mafia Syndicate Roles</h2>
<p class="role-group-intro">The Mafia win when living Mafia equal or outnumber living Town players (an optional neutral Jester does not count toward either side).</p>

<article class="role-card" id="godfather">
  <div class="role-card-head">
    <h3>Godfather</h3>
    <span class="role-alignment align-mafia">Mafia · Investigation-Immune</span>
  </div>
  <p>Whenever a match has <strong>two or more Mafia</strong>, one Mafia slot automatically becomes the Godfather. The Godfather shares private night chat and voting with the Mafia team, and holds two critical advantages: they <strong>appear as Not Mafia</strong> to the Detective (Police), and they <strong>break ties</strong> on the Mafia’s nightly hit whenever the Godfather’s vote is among the tied top targets.</p>
  <p>Because investigations clear you, you can afford to speak up, guide daytime discussion, and even let a confirmed-innocent read shield you—while your teammates take care of riskier bluffs.</p>
  <dl class="role-meta">
    <div><dt>When active</dt><dd>1 slot when total Mafia ≥ 2</dd></div>
    <div><dt>Detective sees</dt><dd>Not Mafia (innocent)</dd></div>
    <div><dt>Special power</dt><dd>Breaks Mafia night-target ties</dd></div>
  </dl>
</article>

<article class="role-card" id="mafia">
  <div class="role-card-head">
    <h3>Mafia</h3>
    <span class="role-alignment align-mafia">Mafia · Night Hit</span>
  </div>
  <p>Regular Mafia members coordinate in the private Mafia night channel and vote on one living player to eliminate each night. Unlike the Godfather, a Mafia member <strong>reads as Mafia</strong> if the Detective investigates them. In 5-player matches (where there is only 1 Mafia), there is no Godfather—the lone Mafia slot is a standard Mafia member.</p>
  <dl class="role-meta">
    <div><dt>Night action</dt><dd>Vote on nightly target in private chat</dd></div>
    <div><dt>Detective sees</dt><dd>Mafia</dd></div>
    <div><dt>Goal</dt><dd>Equal or outnumber living Town</dd></div>
  </dl>
</article>

<h2 id="jester-role">Neutral Role (Optional)</h2>
<p class="role-group-intro">Hosts can toggle the Jester on before starting a room; it is turned off by default.</p>

<article class="role-card" id="jester">
  <div class="role-card-head">
    <h3>Jester</h3>
    <span class="role-alignment align-jester">Independent · Neutral</span>
  </div>
  <p>An optional role with its own goal: get eliminated by the daytime vote. Dying at night does not count, nor do ties, skips, or surviving until the end. When enabled, a single Jester replaces one Civilian slot (maximum one Jester per match) and has no night action.</p>
  <p>If the town votes out the Jester during the day, MafiaG announces that the Jester has fooled the town, awards the Jester an individual win, and the main match continues for the remaining Town and Mafia players. Leaving early or being removed for inactivity does not count as a Jester victory. The best Jester acts just suspicious enough to draw votes without screaming “vote me out.”</p>
  <dl class="role-meta">
    <div><dt>Default</dt><dd>Off (host toggle, max 1)</dd></div>
    <div><dt>Replaces</dt><dd>1 Civilian slot</dd></div>
    <div><dt>Win trigger</dt><dd>Eliminated by daytime vote only</dd></div>
  </dl>
</article>

<h2 id="role-counts">Official MafiaG Role Limits (5–15 Players)</h2>
<p>Before starting a game on <a href="/">MafiaG</a>, the host can adjust Mafia, Doctor, and Detective counts inside these exact server-enforced limits. At least two Citizens are always kept before any optional Jester swap.</p>
<div class="table-wrap" role="region" aria-label="Role limits by player count" tabindex="0">
  <table>
    <thead>
      <tr>
        <th scope="col">Players</th>
        <th scope="col">Mafia team</th>
        <th scope="col">Godfather</th>
        <th scope="col">Max Doctors</th>
        <th scope="col">Max Detectives</th>
      </tr>
    </thead>
    <tbody>
      <tr><td>5 players</td><td>1</td><td>0 (standard Mafia only)</td><td>1</td><td>1</td></tr>
      <tr><td>6–7 players</td><td>1–2</td><td>1 if Mafia = 2</td><td>1</td><td>1</td></tr>
      <tr><td>8–10 players</td><td>2–3</td><td>1</td><td>2</td><td>1</td></tr>
      <tr><td>11–12 players</td><td>3</td><td>1</td><td>2</td><td>1</td></tr>
      <tr><td>13–15 players</td><td>3–4</td><td>1</td><td>2</td><td>2</td></tr>
    </tbody>
  </table>
</div>
<p class="caption">Minimum Doctor and Detective count is 0 for every lobby size, so hosts can run classic stripped-down setups too.</p>

<h2 id="round-resolution">How Night and Day Resolution Works</h2>
<ul>
  <li><strong>Night actions stay secret:</strong> The Mafia team votes on a target, the Detective (Police) investigates one living player, and the Doctor protects one other living player.</li>
  <li><strong>Daytime voting requires a strict plurality:</strong> If two or more suspects tie for the highest vote—or the town votes to skip—nobody is eliminated that day.</li>
  <li><strong>Role reveals:</strong> A player eliminated by daytime vote always has their role revealed. Night deaths reveal roles only when the host enables role-reveal on death.</li>
  <li><strong>Detective vs. Godfather matchup:</strong> If you are new to the game, read the full <a href="/how-to-play-mafia">how to play Mafia guide</a> or learn how to <a href="/mafia-game-with-friends">host a private room with friends</a>.</li>
</ul>

<h2 id="faq">Frequently Asked Questions</h2>
<div class="faq-list">
  ${rolesFaq.map((item) => `<details class="faq-item"><summary>${esc(item.q)}</summary><div class="faq-answer"><p>${esc(item.a)}</p></div></details>`).join('\n  ')}
</div>

<section class="cta-band" aria-label="Start playing MafiaG">
  <h2>Ready to Put These Roles to the Test?</h2>
  <p>Launch a free browser game on <a href="/">MafiaG</a> with 5–15 friends or practice in the Quick Solo Lobby with bots—no download required.</p>
  <div class="cta-row">
    <a class="cta" href="/">Play Mafia G Free</a>
    <a class="cta-secondary" href="/play-mafia-online">Play Mafia online guide</a>
  </div>
</section>`;

const pages = {
  'play-mafia-online': {
    title: 'Play Mafia Online in Your Browser',
    desc: 'Start a Mafia match in your browser: what you need, how long setup takes and how to practice with bots. No download.',
    h1: 'Play Mafia online',
    content: `
<p>MafiaG runs in a desktop or mobile browser. It deals the roles and runs the phases, so nobody has to sit out as moderator.</p>
<h2>What you need</h2><p>A modern browser, a display name and a portrait. Online rooms require Google sign-in. As a guest you can try the Quick Solo Lobby with bots.</p>
<h2>No group yet?</h2><p>Sign in, open Browse Rooms and join a public lobby that has space. New to the game? Read <a href="/how-to-play-mafia">the rules</a> first.</p>
<h2>Short on players?</h2><p>A match needs at least five players. The host can add bots to fill empty ones or to practise alone.</p>
<h2>Set the pace</h2><p>Choose Fast, Normal or Slow phase timers when you create the room. Fast suits groups that know the rules; Slow gives new players time to think.</p>`,
  },
  'mafia-game-with-friends': {
    title: 'Mafia Game With Friends: Private Rooms',
    desc: 'Create a private MafiaG room, share a 6-character code or invite link, and play Mafia with 5 to 15 friends.',
    h1: 'Play Mafia with friends',
    content: `
<h2>Create a room</h2><p>You and your friends each need to sign in with Google. Select Enter the City, then Create Room. Pick the timers and whether eliminated players reveal their role.</p>
<h2>Invite your group</h2><p>Send the 6-character code or the invite link. Friends choose Join Room and enter the code. Rooms hold up to 15 players. Keep the room Private so it stays out of room discovery; Public rooms are listed for any signed-in player.</p>
<p>Before you start, decide whether to add the <a href="/mafia-game-roles">Jester</a> for extra bluffing.</p>
<h3>Voice and text</h3><p>Talk in Town Square chat, or by voice when it is enabled. The Mafia have a private night channel.</p>
<h2>Tips for a good first game</h2><p>Use Slow timers, agree that nobody shows their screen, and ask each player to name one suspect before voting.</p>`,
  },
  'how-to-play-mafia': {
    title: 'How to Play Mafia: Rules and Strategy',
    desc: 'Learn the rules of the Mafia party game: night actions, day discussion, voting, win conditions and beginner strategy.',
    h1: 'How to play Mafia',
    content: `
<p>Mafia is a social deduction game. A hidden minority eliminates players at night while everyone else tries to identify them by day.</p>
<h2>A round</h2><ol><li>Night: the Mafia pick a target, the Detective investigates and the Doctor protects someone.</li><li>Dawn: the result of the night is revealed.</li><li>Discussion: players share suspicions and defend themselves.</li><li>Voting: the town chooses whom to eliminate.</li></ol>
<h2>How to win</h2><p>The town wins when every Mafia member, including the Godfather, is out. The Mafia win when they equal or outnumber the town. A Jester, if enabled, counts for neither side and wins alone by being voted out during the day. The match then carries on.</p>
<p>See what <a href="/mafia-game-roles">each role does</a>.</p>
<h2>Strategy</h2><h3>Town</h3><p>Track who voted for whom. Changed votes often tell you more than speeches.</p><h3>Mafia</h3><p>Keep one consistent story and avoid always voting together.</p>`,
  },
  'mafia-game-roles': {
    title: 'Mafia Game Roles: Police, Godfather & More',
    desc: 'Learn what the Police (Detective) does in Mafia, why the Godfather appears innocent, and how Mafia, Doctor, Civilian, and Jester work on MafiaG.',
    h1: 'Mafia game roles',
    displayH1: 'Mafia Game Roles: Police (Detective), Godfather & Full Guide',
    content: rolesContent,
    hideBottomCta: true,
    article: true,
    faq: rolesFaq,
  },
  'online-social-deduction-games': {
    title: 'Online Social Deduction Games Explained',
    desc: 'What social deduction games are, how Mafia and Werewolf relate, and what to check before choosing one for your group.',
    h1: 'Online social deduction games',
    content: `
<p>In a social deduction game, players hold hidden roles and work out who is lying through discussion and voting.</p>
<h2>Mafia and Werewolf</h2><p>Werewolf is a re-themed form of Mafia: werewolves replace the Mafia and villagers replace civilians. MafiaG uses the Mafia theme, with an optional neutral Jester. See <a href="/how-to-play-mafia">how a round works</a>.</p>
<h2>Choosing a game for your group</h2><h3>Group size</h3><p>Hidden-team games need enough players to create doubt. MafiaG supports 5 to 15, in <a href="/mafia-game-with-friends">private rooms</a> or public ones.</p><h3>Moderator</h3><p>A game that runs itself lets everyone play.</p><h3>Talking</h3><p>Voice chat feels closest to sitting at a table; text leaves a record you can reread.</p>`,
  },
};

const links = Object.entries(pages).map(([s, p]) => `<a href="/${s}">${esc(p.h1)}</a>`).join('');
const shell = (head, body) => `<!doctype html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
${head}
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cinzel:wght@700&family=Plus+Jakarta+Sans:wght@400;500;700&display=swap">
<link rel="stylesheet" href="/seo.css"></head><body>
<a class="skip-link" href="#main-content">Skip to content</a>
<header class="site-header"><div class="header-inner"><a class="brand" href="/">MafiaG</a><nav class="site-nav" aria-label="Primary"><a href="/">Home</a><a href="/play-mafia-online">Play Online</a></nav></div></header>
<main id="main-content">${body}</main>
<footer class="site-footer">MafiaG — Free online social deduction party game.</footer>
</body></html>
`;

const howToPlayFaq = [
  {
    q: 'What is Mafia G?',
    a: 'Mafia G is a free, browser-based online multiplayer Mafia game (social deduction party game). The server secretly assigns roles, enforces every rule, manages timed night and day phases, and hosts role-gated text and optional voice chat—no download or moderator required.',
  },
  {
    q: 'How many players can play?',
    a: 'Rooms support 5 to 15 players. At least 5 players are required to start a match, and the host can add bots to practice solo or fill open seats.',
  },
  {
    q: 'How do I create a room?',
    a: 'Click Enter the Game, sign in with Google, choose Create Room, pick Fast, Normal, or Slow timers and Private or Public visibility, and adjust Mafia, Doctor, Detective, or optional Jester settings before starting.',
  },
  {
    q: 'How do I join a room?',
    a: 'Signed-in players can choose Join Room and enter a friend’s 6-character code, click a direct invite link (?join=CODE), or pick an open seat in Browse Rooms for public lobbies. Guests can immediately practice in the Quick Solo Lobby with bots.',
  },
  {
    q: 'How are roles assigned?',
    a: 'When the host starts the match, the server shuffles and assigns roles randomly using a cryptographically secure generator. Each player receives only their own secret card privately on their device.',
  },
  {
    q: 'What happens during the night?',
    a: 'Mafia members whisper privately and vote on one living target to eliminate. The Detective investigates one living player and privately receives Mafia or Not Mafia (with the Godfather reading as Not Mafia). The Doctor protects one other living player without self-saving or repeating consecutive nights.',
  },
  {
    q: 'How does voting work?',
    a: 'During Voting, every living player votes for a living suspect or chooses Skip. You may switch your vote until time runs out or everyone votes. Elimination requires a strict plurality—ties and skips spare everyone. Voted-out players always have their role revealed.',
  },
  {
    q: 'How do I win?',
    a: 'Town wins when every Mafia member (including the Godfather) is eliminated. Mafia wins when living Mafia equal or outnumber living Town players. If the optional Jester is enabled, the Jester wins individually only by being eliminated via daytime vote, and the main match then continues.',
  },
  {
    q: 'Can I play with friends?',
    a: 'Yes. Create a Private room so strangers cannot discover it in Browse Rooms, then share your 6-character room code or direct invite link with 5 to 15 friends.',
  },
  {
    q: 'Is voice chat available?',
    a: 'Yes—when LiveKit voice chat is enabled on the server, Mafia G provides phase-aware voice channels: Lobby voice before start, Mafia-only voice at night, separate living Town and Dead Shadow Lounge channels by day, silence during reveals, and a Post-Match Lounge at game over.',
  },
];

for (const [slug, page] of Object.entries(pages)) {
  if (slug === 'how-to-play-mafia') {
    const stalePublicPath = 'public/how-to-play-mafia.html';
    if (fs.existsSync(stalePublicPath)) fs.unlinkSync(stalePublicPath);

    const url = `${site}/${slug}`;
    const fullTitle = "How to Play Mafia G – Rules, Roles & Beginner's Guide";
    const desc =
      'Learn how to play Mafia G, discover secret roles, understand game phases and master your strategy. Gather your friends and enter the ultimate social deduction game.';
    const ld = {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebPage',
          '@id': url,
          url,
          name: fullTitle,
          description: desc,
          isPartOf: { '@id': `${site}/#website` },
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            ['Home', `${site}/`],
            ['How to play Mafia', url],
          ].map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })),
        },
        {
          '@type': 'Article',
          '@id': `${url}#article`,
          headline: fullTitle,
          description: desc,
          url,
          image: `${site}/og-image.jpg`,
          mainEntityOfPage: { '@id': url },
          author: { '@type': 'Organization', name: 'MafiaG', url: `${site}/` },
          publisher: { '@type': 'Organization', name: 'MafiaG', url: `${site}/` },
        },
        {
          '@type': 'FAQPage',
          '@id': `${url}#faq`,
          mainEntity: howToPlayFaq.map((item) => ({
            '@type': 'Question',
            name: item.q,
            acceptedAnswer: { '@type': 'Answer', text: item.a },
          })),
        },
      ],
    };

    const og = [
      ['og:type', 'article'],
      ['og:site_name', 'MafiaG'],
      ['og:image:width', '1200'],
      ['og:image:height', '630'],
      ['og:image:alt', 'Mafia G noir alleyway key artwork'],
      ['og:title', fullTitle],
      ['og:description', desc],
      ['og:url', url],
      ['og:image', `${site}/og-image.jpg`],
    ]
      .map(([k, v]) => `<meta property="${k}" content="${esc(v)}">`)
      .join('\n');

    const rootHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(url)}">
${og}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(fullTitle)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${site}/og-image.jpg">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700;800&family=Oswald:wght@500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
</head>
<body style="background:#0E0E11;color:#F2F2F2;margin:0;font-family:'Plus Jakarta Sans',system-ui,sans-serif;">
<div id="root">
<main id="main-content" style="max-width:780px;margin:0 auto;padding:48px 20px;">
<nav aria-label="Breadcrumb"><a href="/" style="color:#F1D98C;">Home</a> / How to play Mafia</nav>
<h1>Trust No One. Suspect Everyone. — How to Play Mafia G</h1>
<p>One city. Hidden identities. Impossible decisions. Mafia G is a free browser social deduction game for 5–15 players where the server deals secret roles, runs every timed phase, and hosts role-gated text and optional voice chat.</p>
<p><a href="/?autostart=1" rel="nofollow">Enter the Game</a></p>
<h2>Roles in Mafia G</h2>
<ul>
<li><strong>Godfather:</strong> Leads the Mafia team when 2 or more Mafia play, breaks night-target ties, and reads as Not Mafia to the Detective.</li>
<li><strong>Mafia:</strong> Coordinates privately at night to eliminate one living player and reads as Mafia under investigation.</li>
<li><strong>Detective (Police / Cop):</strong> Investigates one living player each night and privately receives Mafia or Not Mafia.</li>
<li><strong>Doctor:</strong> Protects one other living player each night (no self-save and no consecutive repeat).</li>
<li><strong>Civilian:</strong> Uses conversation, alibis, and voting memory to unmask the Mafia.</li>
<li><strong>Jester (Optional):</strong> Neutral wildcard turned off by default. Wins individually only when voted out during the day. The match then carries on for Town and Mafia.</li>
</ul>
<h2>The Eight Game Phases</h2>
<ol>
<li>Lobby (5–15 players, Private or Public room, Fast/Normal/Slow timers)</li>
<li>Role Reveal</li>
<li>Night</li>
<li>Dawn</li>
<li>Discussion</li>
<li>Voting (strict plurality; ties and skips spare everyone)</li>
<li>Elimination (daytime vote-outs always reveal roles)</li>
<li>Game Over</li>
</ol>
<h2>Frequently Asked Questions</h2>
${howToPlayFaq.map((item) => `<h3>${esc(item.q)}</h3><p>${esc(item.a)}</p>`).join('\n')}
<nav aria-label="Guides">${links}</nav>
</main>
</div>
<script type="module" src="/src/how-to-play-main.tsx"></script>
</body>
</html>
`;
    fs.writeFileSync(`${slug}.html`, rootHtml);
    continue;
  }

  const url = `${site}/${slug}`;
  const full = `${page.title} | MafiaG`;
  const heading = page.displayH1 ?? page.h1;
  const graph = [
    { '@type': 'WebPage', '@id': url, url, name: full, description: page.desc, isPartOf: { '@id': `${site}/#website` } },
    { '@type': 'BreadcrumbList', itemListElement: [['Home', `${site}/`], [page.h1, url]].map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })) },
  ];
  if (page.article) {
    graph.push({
      '@type': 'Article',
      '@id': `${url}#article`,
      headline: heading,
      description: page.desc,
      url,
      image: `${site}/og-image.jpg`,
      mainEntityOfPage: { '@id': url },
      author: { '@type': 'Organization', name: 'MafiaG', url: `${site}/` },
      publisher: { '@type': 'Organization', name: 'MafiaG', url: `${site}/` },
    });
  }
  if (page.faq?.length) {
    graph.push({
      '@type': 'FAQPage',
      '@id': `${url}#faq`,
      mainEntity: page.faq.map((item) => ({
        '@type': 'Question',
        name: item.q,
        acceptedAnswer: { '@type': 'Answer', text: item.a },
      })),
    });
  }
  const ld = { '@context': 'https://schema.org', '@graph': graph };
  const og = [
    ['og:type', page.article ? 'article' : 'website'],
    ['og:site_name', 'MafiaG'],
    ['og:image:width', '1200'],
    ['og:image:height', '630'],
    ['og:image:alt', 'MafiaG online Mafia game artwork'],
    ['og:title', full],
    ['og:description', page.desc],
    ['og:url', url],
    ['og:image', `${site}/og-image.jpg`],
  ].map(([k, v]) => `<meta property="${k}" content="${esc(v)}">`).join('\n');

  const bottomCta = page.hideBottomCta ? '' : '<p><a class="cta" href="/">Play MafiaG</a></p>';
  const mainInner = page.article
    ? `<article class="guide-article"><nav class="breadcrumb" aria-label="Breadcrumb"><a href="/">Home</a> / ${esc(page.h1)}</nav><h1>${esc(heading)}</h1>${page.content}${bottomCta}</article><nav class="more" aria-label="Guides">${links}</nav>`
    : `<nav class="breadcrumb" aria-label="Breadcrumb"><a href="/">Home</a> / ${esc(page.h1)}</nav><h1>${esc(heading)}</h1>${page.content}${bottomCta}<nav class="more" aria-label="Guides">${links}</nav>`;

  fs.writeFileSync(`public/${slug}.html`, shell(`<title>${esc(full)}</title>
<meta name="description" content="${esc(page.desc)}">
<link rel="canonical" href="${esc(url)}">
${og}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(full)}">
<meta name="twitter:description" content="${esc(page.desc)}">
<meta name="twitter:image" content="${site}/og-image.jpg">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`, mainInner));
}

fs.writeFileSync('public/404.html', shell('<title>Page not found | MafiaG</title><meta name="robots" content="noindex">',
  `<h1>Page not found</h1><p>This address doesn't exist. Check the link, or head back to the game.</p><p><a class="cta" href="/">Play MafiaG</a></p><nav class="more" aria-label="Guides">${links}</nav>`));
fs.writeFileSync('public/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${['', ...Object.keys(pages)].map((s) => `  <url>\n    <loc>${site}/${s}</loc>\n  </url>`).join('\n')}
</urlset>
`);

