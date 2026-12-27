import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  Bot,
  Check,
  Copy,
  Globe,
  KeyRound,
  Lock,
  LogOut,
  Play,
  Plus,
  Share2,
  ShieldCheck,
  UserMinus,
  Users,
} from 'lucide-react';
import {
  TIMER_PRESETS,
  type GameHistoryEntry,
  type PlayerStats,
  type Profile,
  type RoleConfig,
  type Room,
  type RoomMember,
  type RoomSettings,
  type RoomVisibility,
  type TimerPreset,
} from '../shared/types';
import { PlayerAvatar } from '../components/Avatars';
import { ActionButton, ROLE_META } from '../components/DesignSystem';
import { CinematicLobbyScreen } from '../lobby3d/CinematicLobbyScreen';

interface HomeScreenProps {
  profile: Profile;
  stats: PlayerStats;
  recentGame: GameHistoryEntry | null;
  onCreateRoom: () => void;
  onBrowseRooms: () => void;
  onJoinRoom: () => void;
  onQuickSoloMatch: () => Promise<void>;
  onOpenRules: () => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  profile,
  stats,
  recentGame,
  onCreateRoom,
  onBrowseRooms,
  onJoinRoom,
  onQuickSoloMatch,
  onOpenRules,
}) => {
  const [launchingSolo, setLaunchingSolo] = useState(false);

  const losses = stats.losses ?? Math.max(0, stats.games_played - stats.wins);
  const winRate =
    stats.win_rate !== undefined
      ? Math.round(stats.win_rate)
      : stats.games_played > 0
      ? Math.round((stats.wins / stats.games_played) * 100)
      : 0;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-10 space-y-8 animate-fade-slide">
      {/* Welcome header */}
      <header className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-[#252530]">
        <div className="flex items-center gap-4">
          <PlayerAvatar avatarId={profile.avatar_id} username={profile.username} size="lg" />
          <div>
            <p className="text-xs text-[#D4AF37]">Active Operative</p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F2F2F2]">
              {profile.username}
            </h1>
            <p className="text-xs text-[#A0A0AB] mt-0.5 tabular-nums">
              {stats.games_played} Matches · {stats.wins}W – {losses}L · {winRate}% Win Rate
            </p>
          </div>
        </div>
        <ActionButton variant="ghost" onClick={onOpenRules}>
          Game Rules
        </ActionButton>
      </header>

      {/* Primary Action Grid */}
      <section className="grid grid-cols-1 md:grid-cols-12 gap-6 items-stretch">
        {/* Dominant Focal Anchor: Host a Room */}
        <div className="md:col-span-7 bg-[#17171C] border border-[#D4AF37]/45 rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-3">
            <p className="text-xs text-[#F1D98C]">Host a Table · 5–15 Players</p>
            <h2 className="font-display text-3xl font-bold text-[#F2F2F2]">
              Host a Room
            </h2>
            <p className="text-sm text-[#A0A0AB] leading-relaxed">
              Open a private invite-only lobby or list your table publicly so other players can
              join directly—or fill open seats with server-driven bots.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <ActionButton onClick={onCreateRoom}>
              <Plus className="w-4 h-4" />
              Create Room
            </ActionButton>
            <ActionButton
              variant="secondary"
              disabled={launchingSolo}
              onClick={async () => {
                setLaunchingSolo(true);
                try {
                  await onQuickSoloMatch();
                } finally {
                  setLaunchingSolo(false);
                }
              }}
            >
              <Bot className="w-4 h-4" />
              {launchingSolo ? 'Preparing Table…' : 'Quick Solo Lobby (5P)'}
            </ActionButton>
          </div>
        </div>

        {/* Secondary Action: Browse Public Rooms & Join By Code */}
        <div className="md:col-span-5 bg-[#17171C] border border-[#282834] rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-3">
            <p className="text-xs text-[#D4AF37] inline-flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5" />
              Find a Match
            </p>
            <h2 className="font-display text-2xl font-bold text-[#F2F2F2]">
              Join Room
            </h2>
            <p className="text-sm text-[#A0A0AB] leading-relaxed">
              Browse live public lobbies or enter a 6-character code shared by your host.
            </p>
          </div>
          <div className="space-y-2.5">
            <ActionButton fullWidth onClick={onBrowseRooms}>
              <Globe className="w-4 h-4" />
              Browse Rooms
            </ActionButton>
            <ActionButton variant="secondary" fullWidth onClick={onJoinRoom}>
              <KeyRound className="w-4 h-4" />
              Enter Room Code
            </ActionButton>
          </div>
        </div>
      </section>

      {/* Bottom Row: Role Breakdown & Recent Match */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-[#17171C] border border-[#282834] rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg font-bold text-[#F2F2F2]">
              The Six Roles
            </h3>
            <span className="text-xs text-[#A0A0AB]">Balanced for 5–15 players</span>
          </div>
          <div className="divide-y divide-[#252530]">
            {(['godfather', 'mafia', 'detective', 'doctor', 'civilian', 'jester'] as const).map((role) => (
              <div key={role} className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-[#F2F2F2]">
                    {ROLE_META[role].name}
                    <span
                      className={`text-xs font-normal ml-2 ${
                        role === 'jester' ? 'text-[#C084FC]' : 'text-[#A0A0AB]'
                      }`}
                    >
                      · {ROLE_META[role].teamLabel}
                    </span>
                  </p>
                  <p className="text-xs text-[#A0A0AB] mt-0.5 leading-relaxed">
                    {ROLE_META[role].summary}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 bg-[#17171C] border border-[#282834] rounded-2xl p-6 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <h3 className="font-display text-lg font-bold text-[#F2F2F2]">
              Recent Match
            </h3>
            {recentGame ? (
              <div className="space-y-3 pt-1">
                <div className="flex items-baseline justify-between">
                  <span
                    className={`font-display text-xl font-bold ${
                      recentGame.won ? 'text-[#3FB950]' : 'text-[#F85149]'
                    }`}
                  >
                    {recentGame.won ? 'Victory' : 'Defeat'}
                  </span>
                  <span className="text-xs text-[#A0A0AB]">
                    {new Date(recentGame.ended_at).toLocaleDateString()}
                  </span>
                </div>
                <p className="text-sm text-[#D6D6DF]">
                  Played as <strong className="text-[#F1D98C]">{ROLE_META[recentGame.role].name}</strong>
                  {' · '}
                  {recentGame.winner === 'town' ? 'Town won' : 'Mafia won'}
                </p>
                <p className="text-xs text-[#A0A0AB] tabular-nums">
                  {recentGame.player_count} players · {recentGame.days_played}{' '}
                  {recentGame.days_played === 1 ? 'day' : 'days'} ·{' '}
                  {recentGame.survived ? 'Survived' : 'Eliminated'}
                </p>
              </div>
            ) : (
              <p className="text-sm text-[#A0A0AB] leading-relaxed">
                No completed matches yet. Create a room or launch a 5-player solo lobby to play
                your first full game of Mafia.
              </p>
            )}
          </div>
          <div className="pt-4 border-t border-[#252530] text-xs text-[#A0A0AB]">
            Win condition: Town wins when all Mafia fall; Mafia wins when alive Mafia equal or
            outnumber alive Town. Optional Jester wins alone if voted out by day.
          </div>
        </div>
      </section>
    </div>
  );
};

interface CreateRoomScreenProps {
  onBack: () => void;
  onCreate: (
    preset: TimerPreset,
    revealRoleOnDeath: boolean,
    visibility: RoomVisibility
  ) => Promise<void>;
}

export const CreateRoomScreen: React.FC<CreateRoomScreenProps> = ({ onBack, onCreate }) => {
  const [preset, setPreset] = useState<TimerPreset>('normal');
  const [revealOnDeath, setRevealOnDeath] = useState(true);
  const [visibility, setVisibility] = useState<RoomVisibility>('private');
  const [creating, setCreating] = useState(false);

  const durations = TIMER_PRESETS[preset];

  const handleCreate = async () => {
    setCreating(true);
    try {
      await onCreate(preset, revealOnDeath, visibility);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-8 py-8 space-y-6 animate-fade-slide">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm text-[#A0A0AB] hover:text-[#F2F2F2] cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Home
      </button>

      <div className="bg-[#17171C] border border-[#282834] rounded-2xl p-6 sm:p-8 space-y-8">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#F2F2F2]">
            Create Room
          </h1>
          <p className="text-sm text-[#A0A0AB] mt-1">
            Choose room visibility, phase timers, and death reveal rules before inviting players.
          </p>
        </div>

        {/* Room Visibility Selector */}
        <div className="space-y-3">
          <span className="block text-sm font-medium text-[#F2F2F2]">Room Visibility</span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              aria-pressed={visibility === 'private'}
              onClick={() => setVisibility('private')}
              className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
                visibility === 'private'
                  ? 'bg-[#281318] border-[#D4AF37] text-[#F2F2F2]'
                  : 'bg-[#1F1F26] border-[#2C2C38] text-[#A0A0AB] hover:text-[#F2F2F2]'
              }`}
            >
              <span className="inline-flex items-center gap-2 font-display text-base font-bold">
                <Lock className="w-4 h-4 text-[#D4AF37]" />
                Private
              </span>
              <span className="block text-xs mt-1 leading-relaxed opacity-85">
                Hidden from room discovery. Joinable only with your 6-character code.
              </span>
            </button>
            <button
              type="button"
              aria-pressed={visibility === 'public'}
              onClick={() => setVisibility('public')}
              className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
                visibility === 'public'
                  ? 'bg-[#14221B] border-[#3FB950] text-[#F2F2F2]'
                  : 'bg-[#1F1F26] border-[#2C2C38] text-[#A0A0AB] hover:text-[#F2F2F2]'
              }`}
            >
              <span className="inline-flex items-center gap-2 font-display text-base font-bold">
                <Globe className="w-4 h-4 text-[#3FB950]" />
                Public
              </span>
              <span className="block text-xs mt-1 leading-relaxed opacity-85">
                Listed in Available Rooms so signed-in players can join without a code.
              </span>
            </button>
          </div>
        </div>

        {/* Timer Preset Selector */}
        <div className="space-y-3">
          <span className="block text-sm font-medium text-[#F2F2F2]">Phase Timer Preset</span>
          <div className="grid grid-cols-3 gap-3">
            {(['fast', 'normal', 'slow'] as TimerPreset[]).map((key) => {
              const active = preset === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setPreset(key)}
                  className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
                    active
                      ? 'bg-[#281318] border-[#D4AF37] text-[#F2F2F2]'
                      : 'bg-[#1F1F26] border-[#2C2C38] text-[#A0A0AB] hover:text-[#F2F2F2]'
                  }`}
                >
                  <span className="block font-display text-base font-bold capitalize">
                    {key}
                  </span>
                  <span className="block text-xs mt-1 tabular-nums opacity-80">
                    Night {TIMER_PRESETS[key].night}s · Vote {TIMER_PRESETS[key].voting}s
                  </span>
                </button>
              );
            })}
          </div>
          <p className="text-xs text-[#A0A0AB] tabular-nums">
            Role Reveal {durations.role_reveal}s · Night {durations.night}s · Morning{' '}
            {durations.morning}s · Discussion {durations.discussion}s · Voting {durations.voting}s
            · Elimination {durations.elimination}s
          </p>
        </div>

        {/* Role Reveal on Death Toggle */}
        <div className="flex items-center justify-between gap-4 py-4 border-y border-[#252530]">
          <div>
            <p className="text-sm font-medium text-[#F2F2F2]">Reveal Role on Death</p>
            <p className="text-xs text-[#A0A0AB] mt-0.5">
              Announce a player’s true role when eliminated during Night or Voting.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={revealOnDeath}
            aria-label="Reveal Role on Death"
            onClick={() => setRevealOnDeath((v) => !v)}
            className={`w-12 h-7 rounded-full p-1 transition-colors cursor-pointer shrink-0 ${
              revealOnDeath ? 'bg-[#B3122B]' : 'bg-[#2C2C38]'
            }`}
          >
            <span
              className={`block w-5 h-5 rounded-full bg-[#F2F2F2] transition-transform ${
                revealOnDeath ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <ActionButton fullWidth disabled={creating} onClick={handleCreate}>
          {creating ? 'Creating Room…' : 'Create Room'}
        </ActionButton>
      </div>
    </div>
  );
};

interface JoinRoomScreenProps {
  initialCode?: string;
  onBack: () => void;
  onJoin: (code: string) => Promise<void>;
}

export const JoinRoomScreen: React.FC<JoinRoomScreenProps> = ({
  initialCode = '',
  onBack,
  onJoin,
}) => {
  const cleanedInitial = initialCode
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
  const [chars, setChars] = useState<string[]>(() =>
    Array.from({ length: 6 }, (_, i) => cleanedInitial[i] ?? '')
  );
  const [error, setError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);

  const code = chars.join('');

  const updateChar = (index: number, value: string) => {
    const clean = value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!clean) {
      const next = [...chars];
      next[index] = '';
      setChars(next);
      return;
    }

    // Handle paste of multi-char string into any box
    if (clean.length > 1) {
      const next = [...chars];
      for (let i = 0; i < 6; i++) {
        next[i] = clean[i] ?? '';
      }
      setChars(next);
      const focusIdx = Math.min(5, clean.length);
      inputsRef.current[focusIdx]?.focus();
      return;
    }

    const next = [...chars];
    next[index] = clean[0];
    setChars(next);
    if (index < 5) {
      inputsRef.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !chars[index] && index > 0) {
      inputsRef.current[index - 1]?.focus();
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (code.length !== 6) {
      setError('Enter all 6 characters of the room code.');
      return;
    }
    setError(null);
    setJoining(true);
    try {
      await onJoin(code);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to join room.');
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="max-w-xl mx-auto px-4 sm:px-8 py-8 space-y-6 animate-fade-slide">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm text-[#A0A0AB] hover:text-[#F2F2F2] cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Home
      </button>

      <form
        onSubmit={handleSubmit}
        className="bg-[#17171C] border border-[#282834] rounded-2xl p-6 sm:p-8 space-y-6"
      >
        <div>
          <h1 className="font-display text-3xl font-bold text-[#F2F2F2]">
            Join Private Room
          </h1>
          <p className="text-sm text-[#A0A0AB] mt-1">
            Enter or paste the 6-character code from your host.
          </p>
        </div>

        <div className="grid grid-cols-6 gap-2 sm:gap-3" role="group" aria-label="6-character room code">
          {chars.map((ch, idx) => (
            <input
              key={idx}
              ref={(el) => {
                inputsRef.current[idx] = el;
              }}
              type="text"
              inputMode="text"
              maxLength={6}
              value={ch}
              aria-label={`Room code character ${idx + 1}`}
              onChange={(e) => updateChar(idx, e.target.value)}
              onKeyDown={(e) => handleKeyDown(idx, e)}
              className="h-14 sm:h-16 text-center font-timer text-2xl sm:text-3xl font-semibold uppercase rounded-xl bg-[#0E0E11] border border-[#2E2E3B] focus:border-[#D4AF37] text-[#F2F2F2] focus:outline-none"
            />
          ))}
        </div>

        {error && (
          <p role="alert" className="text-sm text-[#F85149]">
            {error}
          </p>
        )}

        <ActionButton type="submit" fullWidth disabled={joining}>
          {joining ? 'Joining Room…' : 'Join Room'}
        </ActionButton>
      </form>
    </div>
  );
};

interface LobbyScreenProps {
  room: Room;
  members: RoomMember[];
  currentUserId: string;
  onToggleReady: (ready: boolean) => Promise<void>;
  onKick: (targetUserId: string) => Promise<void>;
  onAddBots: (count: number) => Promise<void>;
  onUpdateSettings: (patch: {
    timer_preset?: TimerPreset;
    reveal_role_on_death?: boolean;
    role_config?: RoleConfig;
    enabled_roles?: RoomSettings['enabled_roles'];
    visibility?: RoomVisibility;
  }) => Promise<void>;
  onUpdateVisibility: (visibility: RoomVisibility) => Promise<void>;
  onStartGame: () => Promise<void>;
  onLeaveRoom: () => Promise<void>;
  onNotify: (msg: string) => void;
}

export const LobbyScreen: React.FC<LobbyScreenProps> = (props) => {
  return <CinematicLobbyScreen {...props} />;
};
