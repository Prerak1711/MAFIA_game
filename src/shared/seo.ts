import { getRoleLimitsForPlayerCount } from './roleConfig';

export const SEO_CONFIG = {
  siteName: 'MafiaG',
  canonicalUrl: 'https://www.mafiag.me/',
  title: 'MafiaG — Free Online Multiplayer Mafia Game',
  description:
    'Play Mafia online with friends in MafiaG, a free browser social deduction party game for 5–15 players with private rooms, secret roles, and voice chat.',
  ogImageUrl: 'https://www.mafiag.me/og-image.jpg',
  ogImageWidth: 1200,
  ogImageHeight: 630,
  ogImageAlt: 'MafiaG — Online Multiplayer Mafia Game set in a rain-slicked midnight alleyway',
  locale: 'en_US',
  themeColor: '#0E0E11',
  defaultRobots: 'index, follow, max-image-preview:large',
  privateRobots: 'noindex, nofollow',
} as const;

export interface HowToPlayStep {
  step: number;
  title: string;
  description: string;
}

export const HOW_TO_PLAY_STEPS: readonly HowToPlayStep[] = [
  {
    step: 1,
    title: 'Create a Private Room',
    description:
      'Pick an alias and portrait, press Enter the City, sign in with Google, and click Create Room. Choose Fast, Normal, or Slow phase timers and whether eliminated players reveal their role.',
  },
  {
    step: 2,
    title: 'Invite Friends With a Code',
    description:
      'Share the generated 6-character room code or invite link with 5 to 15 players. Need extra seats to test a lobby? Add server-driven bots in one click.',
  },
  {
    step: 3,
    title: 'Configure Roles & Reveal Cards',
    description:
      'The host balances Mafia, Doctor, and Detective counts inside validated limits for your group size. Once everyone is ready, each device privately receives its secret role.',
  },
  {
    step: 4,
    title: 'Survive Night, Debate & Vote',
    description:
      'Mafia plot together during Night while the Detective investigates and the Doctor protects. At Dawn, talk in Town Square or voice chat and vote to eliminate suspects.',
  },
];

export interface RoleBalanceRow {
  label: string;
  samplePlayerCount: number;
  minMafia: number;
  maxMafia: number;
  maxDoctors: number;
  maxDetectives: number;
}

const ROLE_BALANCE_BRACKETS: ReadonlyArray<{ label: string; samplePlayerCount: number }> = [
  { label: '5 players', samplePlayerCount: 5 },
  { label: '6–7 players', samplePlayerCount: 6 },
  { label: '8–10 players', samplePlayerCount: 8 },
  { label: '11–12 players', samplePlayerCount: 11 },
  { label: '13–15 players', samplePlayerCount: 13 },
];

export const ROLE_BALANCE_ROWS: readonly RoleBalanceRow[] = ROLE_BALANCE_BRACKETS.map(
  ({ label, samplePlayerCount }) => {
    const limits = getRoleLimitsForPlayerCount(samplePlayerCount);
    if (!limits) {
      throw new Error(`Invalid player count bracket: ${samplePlayerCount}`);
    }
    return {
      label,
      samplePlayerCount,
      minMafia: limits.minMafia,
      maxMafia: limits.maxMafia,
      maxDoctors: limits.maxDoctors,
      maxDetectives: limits.maxDetectives,
    };
  }
);

export interface FaqItem {
  question: string;
  answer: string;
}

export const FAQ_ITEMS: readonly FaqItem[] = [
  {
    question: 'What is MafiaG?',
    answer:
      'MafiaG is a free browser-based online multiplayer Mafia game and social deduction party game. Groups of 5 to 15 players join a private or public room, receive secret roles kept on the server, and compete across night actions, dawn revelations, live discussions, and voting rounds.',
  },
  {
    question: 'Is MafiaG free to play in the browser?',
    answer:
      'Yes. MafiaG runs directly in modern desktop and mobile web browsers with no download required. You can try the Quick Solo Lobby with bots as a guest. Creating or joining an online multiplayer room requires Google sign-in.',
  },
  {
    question: 'How many players can join a MafiaG room?',
    answer:
      'Each room supports 5 to 15 players. At least 5 players are required to start a match, and the host can add bots to fill open seats if you want to practice solo or round out a smaller group.',
  },
  {
    question: 'How do I create a room and invite friends?',
    answer:
      'Select Enter the City, sign in with Google, click Create Room, pick your timer preset and reveal-on-death setting, and share the 6-character room code or direct invite link with your friends. Friends sign in with Google, click Join Room and enter the code. Hosts can instead make a room Public so signed-in players find it under Browse Rooms.',
  },
  {
    question: 'What roles are included in MafiaG?',
    answer:
      'MafiaG includes six roles: Godfather (leads the Mafia Syndicate and appears innocent to investigations), Mafia (coordinates nightly eliminations in private chat), Detective (investigates one suspect each night), Doctor (protects another player each night without repeating consecutive targets), Civilian (deduces the Mafia and votes by day), and an optional neutral Jester (wins individually if voted out during the day).',
  },
  {
    question: 'Can the host customize how many Mafia, Doctors, and Detectives play?',
    answer:
      'Yes. Before starting a match, the host can adjust Mafia, Doctor, and Detective counts in the lobby within balanced server-enforced limits for your player count. At least 2 Citizens always remain, Mafia must stay fewer than half of the room, and configurations lock once the game begins.',
  },
  {
    question: 'How do Town and Mafia win a match?',
    answer:
      'The Town Council wins as soon as every Mafia member (including the Godfather) is eliminated. The Mafia Syndicate wins when the number of living Mafia equals or outnumbers the living Town players. A neutral Jester wins individually if eliminated by daytime vote, and the match continues.',
  },
  {
    question: 'Does MafiaG support voice chat and text chat?',
    answer:
      'Yes. Matches include server-gated text channels (Town Square for day debate, private Mafia Whisper at night, and Afterlife chat for eliminated players) alongside phase-aware LiveKit voice chat when enabled on the server.',
  },
];

export function resolveRobotsDirective(search: string): string {
  const params = new URLSearchParams(search);
  const joinCode = params.get('join');
  const autoStart = params.get('autostart');
  if ((joinCode && joinCode.trim().length > 0) || autoStart === '1') {
    return SEO_CONFIG.privateRobots;
  }
  return SEO_CONFIG.defaultRobots;
}

export function buildStructuredData() {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${SEO_CONFIG.canonicalUrl}#website`,
        name: SEO_CONFIG.siteName,
        alternateName: 'MAFIA',
        url: SEO_CONFIG.canonicalUrl,
        description: SEO_CONFIG.description,
        inLanguage: 'en',
      },
      {
        '@type': 'VideoGame',
        '@id': `${SEO_CONFIG.canonicalUrl}#game`,
        name: SEO_CONFIG.siteName,
        alternateName: 'MafiaG Online Mafia Game',
        url: SEO_CONFIG.canonicalUrl,
        image: SEO_CONFIG.ogImageUrl,
        description:
          'A free browser multiplayer Mafia social deduction party game for 5–15 players with private 6-character room codes, customizable secret roles, server-authoritative game phases, private chat channels, voting, and voice chat support.',
        genre: ['Social Deduction', 'Party Game', 'Strategy'],
        gamePlatform: 'Web Browser',
        applicationCategory: 'GameApplication',
        operatingSystem: 'Any',
        playMode: ['MultiPlayer', 'CoOp'],
        numberOfPlayers: {
          '@type': 'QuantitativeValue',
          minValue: 5,
          maxValue: 15,
        },
        inLanguage: 'en',
        isAccessibleForFree: true,
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
          availability: 'https://schema.org/InStock',
        },
        featureList: [
          'Private rooms with 6-character invite codes for 5–15 players',
          'Public room discovery for signed-in players',
          'Server-authoritative secret roles: Godfather, Mafia, Detective, Doctor, Civilian, and optional neutral Jester',
          'Host-configurable role limits validated on the server',
          'Timed Night, Morning, Discussion, Voting, and Elimination phases',
          'Role-gated Town Square, Mafia Whisper, and Afterlife chat channels',
          'Optional bots for solo practice or filling open seats',
          'Match history, player stats, leaderboard, and optional Google sign-in',
        ],
      },
      {
        '@type': 'FAQPage',
        '@id': `${SEO_CONFIG.canonicalUrl}#faq`,
        mainEntity: FAQ_ITEMS.map((item) => ({
          '@type': 'Question',
          name: item.question,
          acceptedAnswer: {
            '@type': 'Answer',
            text: item.answer,
          },
        })),
      },
    ],
  };
}
