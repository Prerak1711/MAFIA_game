import { TIMER_PRESETS, type GamePhase, type Role, type TimerPreset } from '../shared/types';
import { getRoleLimitsForPlayerCount } from '../shared/roleConfig';

export const PLAY_GAME_HREF = '/?autostart=1';
export const HOME_HREF = '/';
export const SHARE_GAME_URL = 'https://www.mafiag.me/';

export interface GuideRoleDefinition {
  id: Role;
  name: string;
  team: 'mafia' | 'town' | 'neutral';
  teamLabel: string;
  shortTag: string;
  accent: string;
  textColor: string;
  objective: string;
  ability: string;
  restrictions: string;
  investigationRead: 'Mafia' | 'Not Mafia';
  strategy: string;
  maxPlayersNote: string;
  isOptional?: boolean;
}

export const GUIDE_ROLE_ORDER: readonly Role[] = [
  'godfather',
  'mafia',
  'detective',
  'doctor',
  'civilian',
  'jester',
];

export const GUIDE_ROLES: readonly GuideRoleDefinition[] = [
  {
    id: 'godfather',
    name: 'Godfather',
    team: 'mafia',
    teamLabel: 'Mafia Syndicate',
    shortTag: 'Investigation-Immune Leader',
    accent: '#E0243F',
    textColor: '#F26B7A',
    objective: 'Eliminate or outnumber living Town players alongside your Mafia teammates.',
    ability:
      'Coordinates in private Mafia night chat, votes on nightly eliminations, and breaks ties whenever your target is among the top tied choices.',
    restrictions: 'Active automatically when a match has 2 or more Mafia (1 slot).',
    investigationRead: 'Not Mafia',
    strategy:
      'Because the Detective receives a Not Mafia verdict on you, speak confidently in daytime debates and draw focus away from exposed teammates.',
    maxPlayersNote: '1 slot whenever total Mafia ≥ 2',
  },
  {
    id: 'mafia',
    name: 'Mafia',
    team: 'mafia',
    teamLabel: 'Mafia Syndicate',
    shortTag: 'Hidden Night Operative',
    accent: '#B3122B',
    textColor: '#F26B7A',
    objective: 'Help living Mafia equal or outnumber living Town players.',
    ability:
      'Plans in the private Mafia Whisper channel during Night and casts a nightly kill vote targeting any living non-Mafia player.',
    restrictions: 'Cannot target fellow Mafia. In 5-player matches (1 Mafia), no Godfather is assigned.',
    investigationRead: 'Mafia',
    strategy:
      'Avoid always voting in lockstep with your partner. Build a calm, consistent daytime story before suspicion lands on you.',
    maxPlayersNote: '1 (5 players) up to 4 total Mafia team (13–15 players)',
  },
  {
    id: 'detective',
    name: 'Detective',
    team: 'town',
    teamLabel: 'Town Council',
    shortTag: 'Classic Police / Cop',
    accent: '#60A5FA',
    textColor: '#7CC4FA',
    objective: 'Eliminate every Mafia member—including the Godfather—to win for the Town.',
    ability:
      'Secretly investigates one living player each night and receives a private report: Mafia or Not Mafia.',
    restrictions: 'Cannot investigate yourself. Crucially, the Godfather reads as Not Mafia.',
    investigationRead: 'Not Mafia',
    strategy:
      'Do not reveal your role immediately after one clear check. Wait until your findings can swing a real vote or expose a contradiction.',
    maxPlayersNote: '0–1 (5–12 players) · 0–2 (13–15 players)',
  },
  {
    id: 'doctor',
    name: 'Doctor',
    team: 'town',
    teamLabel: 'Town Council',
    shortTag: 'Night Protector',
    accent: '#3FB950',
    textColor: '#6EE792',
    objective: 'Keep Town voices alive until every Mafia member is eliminated.',
    ability:
      'Selects one other living player each night to shield from the Mafia hit. Matching targets prevent the night casualty.',
    restrictions:
      'Cannot protect yourself. Cannot protect the same player two nights in a row (skipping a night resets that lock).',
    investigationRead: 'Not Mafia',
    strategy:
      'Dawn never announces whether you made a save—so keep your identity quiet and rotate protection toward players driving smart deductions.',
    maxPlayersNote: '0–1 (5–7 players) · 0–2 (8–15 players)',
  },
  {
    id: 'civilian',
    name: 'Civilian',
    team: 'town',
    teamLabel: 'Town Council',
    shortTag: 'Deduction & Vote',
    accent: '#D4AF37',
    textColor: '#F1D98C',
    objective: 'Deduce who is lying through conversation and votes to eliminate the Mafia.',
    ability:
      'No night action—your edge is freedom to challenge suspects publicly and cast an equal daytime vote.',
    restrictions: 'Always at least 2 Citizens assigned before the optional Jester swap.',
    investigationRead: 'Not Mafia',
    strategy:
      'Track vote swings, silence during close eliminations, and players who suddenly defend a suspect right before the tally closes.',
    maxPlayersNote: 'At least 2 (before optional Jester swap)',
  },
  {
    id: 'jester',
    name: 'Jester',
    team: 'neutral',
    teamLabel: 'Independent · Neutral',
    shortTag: 'Optional Wildcard',
    accent: '#A855F7',
    textColor: '#C084FC',
    objective: 'Trick the Town into eliminating you by daytime vote to win individually.',
    ability:
      'No night action. If voted out during the day, MafiaG announces your solo victory and the main match continues for Town and Mafia.',
    restrictions:
      'Off by default (host toggle, max 1, replaces 1 Civilian). Night kills, ties, skips, leaving, AFK removal, or surviving do not win.',
    investigationRead: 'Not Mafia',
    strategy:
      'Be subtly evasive rather than begging for votes. A Town suspicious of a sloppy alibi is far more likely to vote you out.',
    maxPlayersNote: '0–1 (optional host toggle)',
    isOptional: true,
  },
];

export interface GuidePhaseStep {
  id: GamePhase;
  number: string;
  label: string;
  title: string;
  summary: string;
  whatToDo: string;
  visualKey: 'lobby' | 'reveal' | 'night' | 'morning' | 'discussion' | 'voting' | 'elimination' | 'gameover';
  voiceChannel: string;
  durationSeconds: (preset: TimerPreset) => number | null;
}

export const GUIDE_PHASES: readonly GuidePhaseStep[] = [
  {
    id: 'lobby',
    number: '01',
    label: 'Lobby',
    title: 'Gather 5–15 Players in the Lobby',
    summary:
      'Create a Private room with a 6-character code or open a Public lobby under Browse Rooms. The host sets timers, role counts, reveal-on-death rules, and the optional Jester—or adds bots to fill seats.',
    whatToDo: 'Share the code, pick Fast / Normal / Slow timers, and ready up.',
    visualKey: 'lobby',
    voiceChannel: 'Lobby Voice',
    durationSeconds: () => null,
  },
  {
    id: 'role_reveal',
    number: '02',
    label: 'Role Reveal',
    title: 'Flip Your Secret Identity Card',
    summary:
      'The server deals secret roles privately to each device. Mafia teammates see each other’s names; nobody else sees your card. Ready up to enter Night early.',
    whatToDo: 'Keep your screen private and note your exact win condition.',
    visualKey: 'reveal',
    voiceChannel: 'Silent',
    durationSeconds: (preset) => TIMER_PRESETS[preset].role_reveal,
  },
  {
    id: 'night',
    number: '03',
    label: 'Night',
    title: 'Secret Moves Under Cover of Dark',
    summary:
      'Mafia coordinate in private Whisper chat and vote on one target. The Detective investigates one living player. The Doctor protects one other living player. Resolves early once everyone eligible submits.',
    whatToDo: 'Act quickly and quietly—Town sleeps until dawn.',
    visualKey: 'night',
    voiceChannel: 'Mafia Only',
    durationSeconds: (preset) => TIMER_PRESETS[preset].night,
  },
  {
    id: 'morning',
    number: '04',
    label: 'Dawn',
    title: 'Discover Who Survived the Night',
    summary:
      'Dawn reveals whether someone fell overnight—or that the city woke unscathed. It never reveals whether a Doctor actually made a save. Night deaths reveal roles only if enabled by the host.',
    whatToDo: 'Read the casualty result closely before speaking.',
    visualKey: 'morning',
    voiceChannel: 'Town / Dead Split',
    durationSeconds: (preset) => TIMER_PRESETS[preset].morning,
  },
  {
    id: 'discussion',
    number: '05',
    label: 'Discussion',
    title: 'Interrogate, Bluff & Read the Room',
    summary:
      'Living players debate in Town Square chat and voice chat (when enabled). Eliminated players talk separately in the Afterlife channel. Mark ready when your group is ready to vote.',
    whatToDo: 'Challenge weak stories, compare leads, and notice who stays quiet.',
    visualKey: 'discussion',
    voiceChannel: 'Town / Dead Split',
    durationSeconds: (preset) => TIMER_PRESETS[preset].discussion,
  },
  {
    id: 'voting',
    number: '06',
    label: 'Voting',
    title: 'Cast Your Verdict or Skip',
    summary:
      'Every living player votes to eliminate one suspect—or skips. You can change your vote until the timer expires or all alive players have voted.',
    whatToDo: 'Watch last-second vote switches; strict plurality eliminates.',
    visualKey: 'voting',
    voiceChannel: 'Town / Dead Split',
    durationSeconds: (preset) => TIMER_PRESETS[preset].voting,
  },
  {
    id: 'elimination',
    number: '07',
    label: 'Elimination',
    title: 'Strict Plurality Verdict & Reveal',
    summary:
      'A tie or Skip spares everyone. A strict plurality eliminates the suspect and always reveals their role. If that player is the Jester, their solo win is announced—and the main match continues.',
    whatToDo: 'Note the revealed role to sharpen your reads for the next round.',
    visualKey: 'elimination',
    voiceChannel: 'Silent',
    durationSeconds: (preset) => TIMER_PRESETS[preset].elimination,
  },
  {
    id: 'game_over',
    number: '08',
    label: 'Game Over',
    title: 'All Roles Exposed & Rematch Ready',
    summary:
      'Town wins the moment every Mafia member (including the Godfather) is gone. Mafia wins as soon as living Mafia equal or outnumber living Town. Every identity is revealed and the post-match lounge opens.',
    whatToDo: 'Review your stats and launch a rematch with one click.',
    visualKey: 'gameover',
    voiceChannel: 'Post-Match Lounge',
    durationSeconds: () => null,
  },
];

export interface RoleLimitRow {
  players: string;
  mafia: string;
  godfather: string;
  doctors: string;
  detectives: string;
}

export const GUIDE_ROLE_LIMIT_ROWS: readonly RoleLimitRow[] = [
  { players: '5 players', sample: 5, gf: '0 (standard Mafia)' },
  { players: '6–7 players', sample: 6, gf: '1 when Mafia = 2' },
  { players: '8–10 players', sample: 8, gf: '1' },
  { players: '11–12 players', sample: 11, gf: '1' },
  { players: '13–15 players', sample: 13, gf: '1' },
].map(({ players, sample, gf }) => {
  const limits = getRoleLimitsForPlayerCount(sample)!;
  return {
    players,
    mafia: limits.minMafia === limits.maxMafia ? `${limits.minMafia}` : `${limits.minMafia}–${limits.maxMafia}`,
    godfather: gf,
    doctors: `0–${limits.maxDoctors}`,
    detectives: `0–${limits.maxDetectives}`,
  };
});

/* ---------------- Standalone Interactive DEMO Round ---------------- */

export type DemoSuspectId = 'viktor' | 'elena' | 'marco' | 'nadia';

export interface DemoSuspect {
  id: DemoSuspectId;
  name: string;
  avatarId: number;
  seatLabel: string;
  secretRole: Role;
  investigationVerdict: 'mafia' | 'not_mafia';
  alibi: string;
  voteTendency: string;
  outcomeNote: string;
}

export const DEMO_SUSPECTS: readonly DemoSuspect[] = [
  {
    id: 'viktor',
    name: 'Viktor',
    avatarId: 0,
    seatLabel: 'Seat 2',
    secretRole: 'godfather',
    investigationVerdict: 'not_mafia',
    alibi: '“I stayed calm all morning. Maybe we shouldn’t rush a vote without real proof.”',
    voteTendency: 'Deflects suspicion toward Marco right before the timer ends.',
    outcomeNote:
      'Viktor was the Godfather! Remember: the Godfather reads as Not Mafia to the Detective—so catching him required reading his deflection and vote timing, not trusting the report alone.',
  },
  {
    id: 'elena',
    name: 'Elena',
    avatarId: 1,
    seatLabel: 'Seat 3',
    secretRole: 'mafia',
    investigationVerdict: 'mafia',
    alibi: '“I was barely watching who went quiet. Why are you asking me first?”',
    voteTendency: 'Votes quickly alongside Viktor and avoids defending anyone else.',
    outcomeNote:
      'Elena was Mafia! Standard Mafia members read as Mafia under investigation. Eliminating her leaves only the Godfather still hiding in plain sight.',
  },
  {
    id: 'marco',
    name: 'Marco',
    avatarId: 2,
    seatLabel: 'Seat 4',
    secretRole: 'jester',
    investigationVerdict: 'not_mafia',
    alibi: '“Sure, vote me out if it makes you feel smarter. I definitely didn’t see anything.”',
    voteTendency: 'Smirks, gives vague answers, and tries just hard enough to look guilty.',
    outcomeNote:
      'Marco fooled the Town! Because you voted out the Jester during the day, the Jester wins individually—and the real Mafia match carries on.',
  },
  {
    id: 'nadia',
    name: 'Nadia',
    avatarId: 11,
    seatLabel: 'Seat 5',
    secretRole: 'doctor',
    investigationVerdict: 'not_mafia',
    alibi: '“Nobody died last night. Keep your eyes on who keeps changing their story.”',
    voteTendency: 'Calmly compares alibis and questions Elena’s sudden push.',
    outcomeNote:
      'Nadia was the Doctor—she had quietly protected Seat 6 overnight! Eliminating an ally gives the Syndicate a massive edge going into the next night.',
  },
];

export interface DemoNightResult {
  suspect: DemoSuspect;
  label: 'Mafia' | 'Not Mafia';
  explanation: string;
}

export function resolveDemoNight(targetId: DemoSuspectId): DemoNightResult {
  const suspect = DEMO_SUSPECTS.find((s) => s.id === targetId) ?? DEMO_SUSPECTS[0];
  if (suspect.investigationVerdict === 'mafia') {
    return {
      suspect,
      label: 'Mafia',
      explanation: `Your private case file returns MAFIA on ${suspect.name}. Nobody else in town sees this result.`,
    };
  }
  return {
    suspect,
    label: 'Not Mafia',
    explanation: `Your private case file returns NOT MAFIA on ${suspect.name}. Keep in mind: Civilians, the Doctor, the Jester—and even the Godfather—all read as Not Mafia.`,
  };
}

export interface DemoVoteOutcome {
  type: 'eliminated' | 'skipped' | 'tie';
  votedFor: DemoSuspect | null;
  headline: string;
  subline: string;
  detail: string;
  jesterWon: boolean;
  mafiaCaught: boolean;
}

export function resolveDemoVote(choice: DemoSuspectId | 'skip'): DemoVoteOutcome {
  if (choice === 'skip') {
    return {
      type: 'skipped',
      votedFor: null,
      headline: 'Vote Skipped — Nobody Eliminated',
      subline: 'Town chose caution for Day 1.',
      detail:
        'When the room skips or ties on a strict plurality vote, nobody is eliminated and the city moves to the next Night phase—giving the Mafia another chance to strike.',
      jesterWon: false,
      mafiaCaught: false,
    };
  }

  const suspect = DEMO_SUSPECTS.find((s) => s.id === choice) ?? DEMO_SUSPECTS[0];
  const jesterWon = suspect.secretRole === 'jester';
  const mafiaCaught = suspect.secretRole === 'mafia' || suspect.secretRole === 'godfather';

  if (jesterWon) {
    return {
      type: 'eliminated',
      votedFor: suspect,
      headline: `${suspect.name} Was the Jester`,
      subline: 'Solo Jester Victory — Main Match Continues',
      detail: suspect.outcomeNote,
      jesterWon: true,
      mafiaCaught: false,
    };
  }

  if (mafiaCaught) {
    return {
      type: 'eliminated',
      votedFor: suspect,
      headline: `You Caught ${suspect.name} (${suspect.secretRole === 'godfather' ? 'Godfather' : 'Mafia'})`,
      subline: 'Daytime Role Reveal Confirmed',
      detail: suspect.outcomeNote,
      jesterWon: false,
      mafiaCaught: true,
    };
  }

  return {
    type: 'eliminated',
    votedFor: suspect,
    headline: `${suspect.name} Was the Doctor`,
    subline: 'Innocent Town Ally Eliminated',
    detail: suspect.outcomeNote,
    jesterWon: false,
    mafiaCaught: false,
  };
}

/* ---------------- Beginner Strategy Tips ---------------- */

export interface StrategyTip {
  title: string;
  body: string;
}

export const STRATEGY_BY_TEAM: Record<'town' | 'mafia' | 'jester', { label: string; tagline: string; tips: readonly StrategyTip[] }> = {
  town: {
    label: 'Town Council',
    tagline: 'Win through patience, voting memory, and sharp questioning.',
    tips: [
      {
        title: 'Watch Votes More Than Speeches',
        body: 'Anyone can sound convincing in chat. Track who pushed accusations early and who flipped their vote right before the deadline.',
      },
      {
        title: 'Protect Your Role Timing',
        body: 'If you are the Detective or Doctor, revealing too early paints a target on your back—especially since the Doctor cannot save you twice in a row.',
      },
      {
        title: 'Question “Clear” Reads Carefully',
        body: 'In games with 2 or more Mafia, the Godfather reads as Not Mafia. Use behavior and contradictions to double-check every clear report.',
      },
      {
        title: 'Don’t Rush Blind Accusations',
        body: 'Eliminating a vocal Civilian or Doctor hands the Syndicate a free round. Compare two suspects side by side before rallying the room.',
      },
    ],
  },
  mafia: {
    label: 'Mafia Syndicate',
    tagline: 'Blend in by day, split attention, and control the night vote.',
    tips: [
      {
        title: 'Stay Consistent Under Pressure',
        body: 'Decide on a believable story early. Shifting your logic between Day 1 and Day 2 is the fastest way to invite a Detective check.',
      },
      {
        title: 'Break Up Your Voting Pattern',
        body: 'If Mafia teammates always vote identically, sharp Civilians will link you immediately. Mix in safe disagreements when the town is split.',
      },
      {
        title: 'Let the Godfather Lead Publicly',
        body: 'Because the Godfather appears innocent to investigations, let them take bolder stances and break ties on high-value nightly hits.',
      },
      {
        title: 'Target the Players Connecting Dots',
        body: 'Quiet players are easy to suspect later. At night, prioritize the sharp voices steering votes and piecing together timelines.',
      },
    ],
  },
  jester: {
    label: 'Jester (Optional)',
    tagline: 'Walk the razor’s edge between suspicious and obviously baiting.',
    tips: [
      {
        title: 'Never Beg to Be Voted Out',
        body: 'Obvious reverse psychology makes veteran players ignore you—and leaves you alive until the game ends without a win.',
      },
      {
        title: 'Leave Small Contradictions',
        body: 'Give a slightly hesitant answer about who you suspect, then backtrack once challenged. Let Town convince themselves you are Mafia.',
      },
      {
        title: 'Stay Alive at Night',
        body: 'Night kills never trigger a Jester victory. Avoid sounding like a Detective or Doctor so the Syndicate leaves you for daytime voting.',
      },
      {
        title: 'Time Your Push With a Split Vote',
        body: 'When Town is nervous and needs a suspect during a tense round, subtle defensiveness turns a toss-up directly toward your name.',
      },
    ],
  },
};

/* ---------------- FAQ (Strictly Factual) ---------------- */

export interface GuideFaqItem {
  q: string;
  a: string;
}

export const GUIDE_FAQS: readonly GuideFaqItem[] = [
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
