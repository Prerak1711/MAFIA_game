import React, { useEffect, useState } from 'react';
import { Award, Check, Cloud, Info, LogOut, Save, Volume2, VolumeX } from 'lucide-react';
import type {
  GameHistoryEntry,
  LeaderboardEntry,
  PlayerStats,
  Profile,
} from '../shared/types';
import { AvatarPickerGrid, PlayerAvatar, resolveAvatarPreset } from '../components/Avatars';
import { ActionButton, ROLE_META } from '../components/DesignSystem';
import { audioEngine, type AudioSettings } from '../services/audio';

/* ============================================================================
 * SCREEN 13 — PROFILE
 * ============================================================================ */
interface ProfileScreenProps {
  profile: Profile;
  stats: PlayerStats;
  history: GameHistoryEntry[];
  onSaveProfile: (username: string, avatarId: number) => Promise<void>;
  cloudEmail?: string | null;
  signingIn?: boolean;
  onGoogleSignIn?: () => Promise<void>;
  onGoogleSignOut?: () => Promise<void>;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  profile,
  stats,
  history,
  onSaveProfile,
  cloudEmail,
  signingIn = false,
  onGoogleSignIn,
  onGoogleSignOut,
}) => {
  const [username, setUsername] = useState(profile.username);
  const [avatarId, setAvatarId] = useState(profile.avatar_id);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setUsername(profile.username);
    setAvatarId(profile.avatar_id);
  }, [profile.username, profile.avatar_id]);

  const losses = stats.losses ?? Math.max(0, stats.games_played - stats.wins);
  const winRate =
    stats.win_rate !== undefined
      ? Math.round(stats.win_rate)
      : stats.games_played > 0
      ? Math.round((stats.wins / stats.games_played) * 100)
      : 0;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (username.trim().length < 2) return;
    setSaving(true);
    try {
      await onSaveProfile(username.trim(), avatarId);
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 2000);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-10 space-y-8 animate-fade-slide">
      <header className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-[#252530]">
        <div>
          <p className="text-xs text-[#D4AF37]">Personal Dossier</p>
          <h1 className="font-display text-3xl font-bold text-[#F2F2F2] mt-1">
            Profile & Career Record
          </h1>
        </div>

        <div className="flex items-center gap-3">
          {cloudEmail ? (
            <>
              <div className="text-right">
                <p className="text-xs text-[#A0A0AB]">Google Cloud Sync</p>
                <p className="text-sm font-medium text-[#F1D98C]">{cloudEmail}</p>
              </div>
              {onGoogleSignOut && (
                <button
                  type="button"
                  onClick={() => void onGoogleSignOut()}
                  className="h-10 px-3.5 rounded-xl bg-[#1F1F26] hover:bg-[#2A2A35] border border-[#2F2F3D] text-xs font-medium text-[#F2F2F2] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5 text-[#A0A0AB]" />
                  Sign Out
                </button>
              )}
            </>
          ) : (
            onGoogleSignIn && (
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void onGoogleSignIn()}
                className="h-10 px-4 rounded-xl bg-[#26141A] hover:bg-[#341A22] border border-[#D4AF37]/50 text-xs font-semibold text-[#F1D98C] inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer transition-colors"
              >
                <Cloud className="w-4 h-4" />
                {signingIn ? 'Connecting…' : 'Sign in with Google'}
              </button>
            )
          )}
        </div>
      </header>

      {/* Stats Strip */}
      <section className={`grid grid-cols-2 sm:grid-cols-3 gap-3 ${(stats.wins_as_jester ?? 0) > 0 ? 'lg:grid-cols-7' : 'lg:grid-cols-6'}`}>
        {[
          { label: 'Matches', value: stats.games_played },
          { label: 'Wins', value: stats.wins },
          { label: 'Losses', value: losses },
          { label: 'Win Rate', value: `${winRate}%` },
          { label: 'Town Wins', value: stats.wins_as_town },
          { label: 'Mafia Wins', value: stats.wins_as_mafia },
          ...((stats.wins_as_jester ?? 0) > 0
            ? [{ label: 'Jester Wins', value: stats.wins_as_jester ?? 0 }]
            : []),
        ].map((item) => (
          <div
            key={item.label}
            className="bg-[#17171C] border border-[#282834] rounded-2xl p-4"
          >
            <p className="text-xs text-[#A0A0AB]">{item.label}</p>
            <p className="font-timer text-3xl font-semibold text-[#F2F2F2] mt-1 tabular-nums">
              {item.value}
            </p>
          </div>
        ))}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Identity Editor */}
        <form
          onSubmit={handleSave}
          className="lg:col-span-6 bg-[#141419] border border-[#282834] rounded-2xl p-6 space-y-5 shadow-[0_14px_40px_rgba(0,0,0,0.45)]"
        >
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="font-display text-xl font-bold tracking-[0.04em] uppercase text-[#F2F2F2]">
                Edit Alias & Portrait
              </h2>
              <span className="text-xs font-medium text-[#F5C518]">
                {resolveAvatarPreset(avatarId).label}
              </span>
            </div>
            <div className="h-[2px] w-full max-w-[260px] rounded-full bg-gradient-to-r from-[#D91E36] via-[#B3122B] to-transparent shadow-[0_0_10px_rgba(217,30,54,0.65)]" />
          </div>

          <div className="space-y-2">
            <label htmlFor="profile-username" className="block text-sm text-[#D6D6DF]">
              Username
            </label>
            <input
              id="profile-username"
              type="text"
              maxLength={20}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full h-12 px-4 rounded-xl bg-[#0D0D11] border border-[#343444] focus:border-[#F5C518] text-[#F2F2F2] focus:outline-none transition-colors"
            />
          </div>

          <AvatarPickerGrid
            selectedAvatarId={avatarId}
            onSelect={setAvatarId}
          />

          <ActionButton type="submit" fullWidth disabled={saving}>
            {savedNotice ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
            {savedNotice ? 'Profile Saved' : saving ? 'Saving…' : 'Save Changes'}
          </ActionButton>
        </form>

        {/* Match History */}
        <section className="lg:col-span-6 bg-[#17171C] border border-[#282834] rounded-2xl p-6 space-y-4">
          <h2 className="font-display text-xl font-bold text-[#F2F2F2]">
            Match History
          </h2>
          {history.length === 0 ? (
            <p className="text-sm text-[#A0A0AB] py-8 text-center">
              Completed games will appear here with your secret role and survival outcome.
            </p>
          ) : (
            <div className="divide-y divide-[#252530]">
              {history.map((item) => (
                <div
                  key={`${item.game_id}-${item.ended_at}`}
                  className="py-3.5 first:pt-0 last:pb-0 flex items-center justify-between gap-4"
                >
                  <div>
                    <p
                      className={`text-sm font-semibold ${
                        item.role === 'jester' ? 'text-[#C084FC]' : 'text-[#F2F2F2]'
                      }`}
                    >
                      {ROLE_META[item.role].name}
                      {item.team === 'neutral' && (
                        <span className="text-xs font-normal text-[#A855F7] ml-1.5">
                          (Independent)
                        </span>
                      )}
                      <span className="text-xs font-normal text-[#A0A0AB] ml-2">
                        · {item.player_count} players · {item.days_played}d
                      </span>
                    </p>
                    <p className="text-xs text-[#A0A0AB] mt-0.5">
                      {item.survived ? 'Survived' : 'Eliminated'} ·{' '}
                      {new Date(item.ended_at).toLocaleDateString()}
                    </p>
                  </div>
                  <span
                    className={`text-sm font-semibold ${
                      item.won
                        ? item.role === 'jester'
                          ? 'text-[#C084FC]'
                          : 'text-[#3FB950]'
                        : 'text-[#F85149]'
                    }`}
                  >
                    {item.won ? 'Won' : 'Lost'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

/* ============================================================================
 * SCREEN 14 — LEADERBOARD
 * ============================================================================ */
interface LeaderboardScreenProps {
  entries: LeaderboardEntry[];
  currentUserId: string;
  isCloudSignedIn?: boolean;
  signingIn?: boolean;
  onGoogleSignIn?: () => Promise<void>;
}

export const LeaderboardScreen: React.FC<LeaderboardScreenProps> = ({
  entries,
  currentUserId,
  isCloudSignedIn = false,
  signingIn = false,
  onGoogleSignIn,
}) => {
  const myEntry = entries.find((e) => e.user_id === currentUserId);

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-8 py-6 sm:py-10 space-y-6 animate-fade-slide">
      <header className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-[#252530]">
        <div>
          <p className="text-xs text-[#D4AF37]">
            {isCloudSignedIn ? 'Live Cloud Standings' : 'City Standings'}
          </p>
          <h1 className="font-display text-3xl font-bold text-[#F2F2F2] mt-1">
            Top 50 Leaderboard
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          {!isCloudSignedIn && onGoogleSignIn && (
            <button
              type="button"
              disabled={signingIn}
              onClick={() => void onGoogleSignIn()}
              className="h-10 px-4 rounded-xl bg-[#26141A] hover:bg-[#341A22] border border-[#D4AF37]/50 text-xs font-semibold text-[#F1D98C] inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer transition-colors"
            >
              <Cloud className="w-4 h-4" />
              {signingIn ? 'Connecting…' : 'Sign in with Google for Cloud Leaderboard'}
            </button>
          )}
          {myEntry && (
            <div className="text-right">
              <p className="text-xs text-[#A0A0AB]">Your Standing</p>
              <p className="font-timer text-2xl font-semibold text-[#F1D98C] tabular-nums">
                Rank #{myEntry.rank} · {myEntry.wins} Wins
              </p>
            </div>
          )}
        </div>
      </header>

      <section className="bg-[#17171C] border border-[#282834] rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#252530] text-xs text-[#A0A0AB]">
                <th className="py-3.5 px-5 font-medium">Rank</th>
                <th className="py-3.5 px-4 font-medium">Player</th>
                <th className="py-3.5 px-4 font-medium text-right">Matches</th>
                <th className="py-3.5 px-4 font-medium text-right">Wins</th>
                <th className="py-3.5 px-5 font-medium text-right">Win Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#22222C] text-sm">
              {entries.map((entry) => {
                const isMe = entry.user_id === currentUserId;
                return (
                  <tr
                    key={entry.user_id}
                    className={isMe ? 'bg-[#26141A]' : 'hover:bg-[#1D1D24]'}
                  >
                    <td className="py-3.5 px-5 font-timer text-base text-[#F1D98C] tabular-nums">
                      {entry.rank <= 3 ? (
                        <span className="inline-flex items-center gap-1.5">
                          <Award className="w-4 h-4 text-[#D4AF37]" />#{entry.rank}
                        </span>
                      ) : (
                        `#${entry.rank}`
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        <PlayerAvatar
                          avatarId={entry.avatar_id}
                          username={entry.username}
                          size="xs"
                        />
                        <span className="font-semibold text-[#F2F2F2]">
                          {entry.username}
                          {isMe ? ' (You)' : ''}
                        </span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right text-[#A0A0AB] tabular-nums">
                      {entry.games_played}
                    </td>
                    <td className="py-3.5 px-4 text-right font-semibold text-[#F2F2F2] tabular-nums">
                      {entry.wins}
                    </td>
                    <td className="py-3.5 px-5 text-right text-[#F1D98C] tabular-nums">
                      {entry.win_rate.toFixed(1)}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

/* ============================================================================
 * SCREEN 15 — SETTINGS
 * ============================================================================ */
interface SettingsScreenProps {
  audioSettings: AudioSettings;
  onUpdateAudio: (next: AudioSettings) => void;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  audioSettings,
  onUpdateAudio,
}) => {
  const ToggleRow: React.FC<{
    label: string;
    description: string;
    checked: boolean;
    onToggle: () => void;
  }> = ({ label, description, checked, onToggle }) => (
    <div className="flex items-center justify-between gap-4 py-4">
      <div>
        <p className="text-sm font-semibold text-[#F2F2F2]">{label}</p>
        <p className="text-xs text-[#A0A0AB] mt-0.5">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={onToggle}
        className={`w-12 h-7 rounded-full p-1 transition-colors cursor-pointer shrink-0 ${
          checked ? 'bg-[#B3122B]' : 'bg-[#2C2C38]'
        }`}
      >
        <span
          className={`block w-5 h-5 rounded-full bg-[#F2F2F2] transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-8 py-6 sm:py-10 space-y-8 animate-fade-slide">
      <header className="pb-5 border-b border-[#252530]">
        <p className="text-xs text-[#D4AF37]">Preferences</p>
        <h1 className="font-display text-3xl font-bold text-[#F2F2F2] mt-1">
          Settings & Rules Guide
        </h1>
      </header>

      <section className="bg-[#17171C] border border-[#282834] rounded-2xl px-6 divide-y divide-[#252530]">
        <ToggleRow
          label="Sound Effects"
          description="Synthesized audio cues for card flips, voting ticks, elimination drums, and verdicts."
          checked={audioSettings.soundEnabled}
          onToggle={() =>
            onUpdateAudio({ ...audioSettings, soundEnabled: !audioSettings.soundEnabled })
          }
        />
        <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
          <span className="text-xs text-[#A0A0AB]">Preview custom audio cues</span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!audioSettings.soundEnabled}
              onClick={() => audioEngine.play('voting_start')}
              className="px-3 py-1.5 rounded-lg bg-[#1F1F26] hover:bg-[#2A2A35] border border-[#2F2F3D] text-xs font-medium text-[#F2F2F2] disabled:opacity-40 cursor-pointer transition-colors whitespace-nowrap shrink-0"
            >
              Voting Start
            </button>
            <button
              type="button"
              disabled={!audioSettings.soundEnabled}
              onClick={() => audioEngine.play('vote_tick')}
              className="px-3 py-1.5 rounded-lg bg-[#1F1F26] hover:bg-[#2A2A35] border border-[#2F2F3D] text-xs font-medium text-[#F2F2F2] disabled:opacity-40 cursor-pointer transition-colors whitespace-nowrap shrink-0"
            >
              Vote Tick
            </button>
            <button
              type="button"
              disabled={!audioSettings.soundEnabled}
              onClick={() => audioEngine.play('vote_tick_urgent')}
              className="px-3 py-1.5 rounded-lg bg-[#1F1F26] hover:bg-[#2A2A35] border border-[#2F2F3D] text-xs font-medium text-[#F1D98C] disabled:opacity-40 cursor-pointer transition-colors whitespace-nowrap shrink-0"
            >
              Final-10s Tick
            </button>
            <button
              type="button"
              disabled={!audioSettings.soundEnabled}
              onClick={() => {
                audioEngine.play('elimination_drumroll');
                window.setTimeout(() => audioEngine.play('elimination_drum'), 960);
              }}
              className="px-3 py-1.5 rounded-lg bg-[#281318] hover:bg-[#3A1921] border border-[#D4AF37]/50 text-xs font-medium text-[#F2F2F2] disabled:opacity-40 cursor-pointer transition-colors whitespace-nowrap shrink-0"
            >
              Elimination Drums
            </button>
          </div>
        </div>
        <ToggleRow
          label="Background Music"
          description="Dynamic neo-noir soundtrack synchronized to Main Menu, Waiting Room, Night, Day, Voting, and Game Over."
          checked={audioSettings.musicEnabled}
          onToggle={() => {
            audioEngine.unlockFromUserGesture();
            onUpdateAudio({
              ...audioSettings,
              musicEnabled: !audioSettings.musicEnabled,
              musicVolume:
                !audioSettings.musicEnabled && audioSettings.musicVolume <= 0.05
                  ? 0.55
                  : audioSettings.musicVolume,
            });
          }}
        />
        <div className="py-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="settings-music-volume" className="text-sm font-semibold text-[#F2F2F2]">
              Music Volume
            </label>
            <span className="font-timer text-sm text-[#F1D98C] tabular-nums">
              {!audioSettings.musicEnabled ? 'Muted' : `${Math.round(audioSettings.musicVolume * 100)}%`}
            </span>
          </div>
          <input
            id="settings-music-volume"
            type="range"
            min={0}
            max={100}
            step={1}
            value={audioSettings.musicEnabled ? Math.round(audioSettings.musicVolume * 100) : 0}
            onChange={(e) => {
              const nextVol = Number(e.target.value) / 100;
              audioEngine.unlockFromUserGesture();
              onUpdateAudio({
                ...audioSettings,
                musicEnabled: nextVol > 0,
                musicVolume: nextVol,
              });
            }}
            className="w-full h-1.5 rounded-lg appearance-none bg-[#2A2A36] accent-[#D4AF37] cursor-pointer"
          />
        </div>
        <ToggleRow
          label="Haptic Feedback"
          description="Tactile vibration pulses on supported touch devices."
          checked={audioSettings.hapticsEnabled}
          onToggle={() =>
            onUpdateAudio({
              ...audioSettings,
              hapticsEnabled: !audioSettings.hapticsEnabled,
            })
          }
        />
        <div className="flex items-center justify-between gap-4 py-4">
          <div className="flex items-center gap-2 text-sm text-[#F2F2F2]">
            {audioSettings.soundEnabled ? (
              <Volume2 className="w-4 h-4 text-[#D4AF37]" />
            ) : (
              <VolumeX className="w-4 h-4 text-[#6B6B75]" />
            )}
            <span>Language</span>
          </div>
          <span className="text-sm text-[#A0A0AB]">English</span>
        </div>
      </section>

      <section className="bg-[#17171C] border border-[#282834] rounded-2xl p-6 space-y-4">
        <h2 className="font-display text-lg font-bold text-[#F2F2F2] inline-flex items-center gap-2">
          <Info className="w-5 h-5 text-[#D4AF37]" />
          Custom Role Configuration (5–15 Players)
        </h2>
        <p className="text-sm text-[#A0A0AB] leading-relaxed">
          The room host can customize Mafia, Doctor, and Detective counts in the lobby within the
          balance limits for your player count (up to 4 Mafia, 2 Doctors, and 2 Detectives in
          13–15 player games). At least 2 Citizens must always remain, Mafia must stay fewer than
          half the table, and a Godfather takes 1 Mafia slot whenever 2 or more Mafia are active.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-[#D6D6DF]">
          <div className="p-3.5 rounded-xl bg-[#1F1F26]">
            <p className="font-semibold text-[#F1D98C] mb-1">Night Resolution Order</p>
            <p className="text-[#A0A0AB]">
              1. Mafia majority (Godfather breaks ties). 2. Doctors protect another player silently
              (no self-protection and no consecutive repeats). 3. Detectives receive private results
              (Godfather reads as Not Mafia).
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-[#1F1F26]">
            <p className="font-semibold text-[#F1D98C] mb-1">Voting & Win Conditions</p>
            <p className="text-[#A0A0AB]">
              Strict plurality eliminates; ties or Skip spare everyone. Town wins when all Mafia
              are dead; Mafia wins when alive Mafia equal or outnumber alive Town.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
