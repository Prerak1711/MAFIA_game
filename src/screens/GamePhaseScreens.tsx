import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  Moon,
  RotateCcw,
  Scale,
  Search,
  Shield,
  Skull,
  Sun,
  Trophy,
} from 'lucide-react';
import type {
  ChatChannel,
  ChatMessage,
  ClientGameSnapshot,
  EliminationPayload,
  NightActionKind,
  NightResultPayload,
  ReactionBroadcast,
  VoteTallyPayload,
} from '../shared/types';
import { PlayerAvatar } from '../components/Avatars';
import {
  ActionButton,
  ChatPanel,
  ROLE_META,
  RoleCard,
  TimerRing,
} from '../components/DesignSystem';
import { audioEngine, getVotingTickSoundKind } from '../services/audio';

interface PhaseCommonProps {
  snapshot: ClientGameSnapshot;
  currentUserId: string;
  remainingSeconds: number;
  totalPhaseSeconds: number;
}

/* ============================================================================
 * SCREEN 7 — ROLE REVEAL
 * ============================================================================ */
export const RoleRevealScreen: React.FC<PhaseCommonProps> = ({
  snapshot,
  remainingSeconds,
  totalPhaseSeconds,
}) => {
  const [revealed, setRevealed] = useState(false);
  const myRole = snapshot.my_role;

  return (
    <div className="min-h-screen bg-[#0E0E11] px-4 sm:px-8 py-8 flex flex-col items-center justify-center gap-6 animate-fade-slide">
      <div className="flex flex-col items-center text-center gap-3">
        <TimerRing
          remainingSeconds={remainingSeconds}
          totalSeconds={totalPhaseSeconds}
          label="Night falls in"
        />
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#F2F2F2]">
          Secret Role Assignment
        </h1>
        <p className="text-sm text-[#A0A0AB] max-w-md">
          Tap the sealed dossier below to inspect your role privately. Tap again to conceal it.
        </p>
      </div>

      {myRole && (
        <RoleCard
          role={myRole.role}
          revealed={revealed}
          onToggleReveal={() => setRevealed((r) => !r)}
          teammates={myRole.teammates}
        />
      )}
    </div>
  );
};

/* ============================================================================
 * SCREEN 8 — NIGHT
 * ============================================================================ */
interface NightScreenProps extends PhaseCommonProps {
  onSubmitNightAction: (action: NightActionKind, targetId: string) => Promise<void>;
  onSendMessage: (channel: ChatChannel, body: string) => Promise<void>;
}

export const NightScreen: React.FC<NightScreenProps> = ({
  snapshot,
  currentUserId,
  remainingSeconds,
  totalPhaseSeconds,
  onSubmitNightAction,
  onSendMessage,
}) => {
  const game = snapshot.game!;
  const myRole = snapshot.my_role!;
  const me = game.players.find((p) => p.user_id === currentUserId);
  const isAlive = Boolean(me?.is_alive);

  const [selectedTarget, setSelectedTarget] = useState<string | null>(
    snapshot.my_night_target_id
  );
  const [submitting, setSubmitting] = useState(false);
  const [watchCount, setWatchCount] = useState(0);
  const [chatChannel, setChatChannel] = useState<ChatChannel>(
    !isAlive ? 'dead' : myRole.team === 'mafia' ? 'mafia' : 'day'
  );

  const actionKind: NightActionKind | null = useMemo(() => {
    if (!isAlive) return null;
    if (myRole.team === 'mafia') return 'kill';
    if (myRole.role === 'detective') return 'investigate';
    if (myRole.role === 'doctor') return 'protect';
    return null;
  }, [isAlive, myRole]);

  const mafiaTeammateIds = new Set(myRole.teammates.map((t) => t.user_id));

  const getDisabledReason = (targetId: string): string | null => {
    if (!actionKind) return 'No night action';
    if (actionKind === 'kill') {
      if (targetId === currentUserId || mafiaTeammateIds.has(targetId)) {
        return 'Syndicate ally';
      }
    }
    if (actionKind === 'investigate' && targetId === currentUserId) {
      return 'Cannot investigate self';
    }
    if (actionKind === 'protect' && myRole.doctor_constraints) {
      if (targetId === currentUserId && myRole.doctor_constraints.self_protect_used) {
        return 'Self-protect used';
      }
      if (myRole.doctor_constraints.last_protected_id === targetId) {
        return 'Protected last night';
      }
    }
    return null;
  };

  const actionTitle =
    actionKind === 'kill'
      ? 'Select Tonight’s Target'
      : actionKind === 'investigate'
      ? 'Choose a Suspect to Investigate'
      : actionKind === 'protect'
      ? 'Choose Someone to Protect'
      : 'Keep Watch Through the Night';

  const ActionIcon =
    actionKind === 'kill'
      ? Skull
      : actionKind === 'investigate'
      ? Search
      : actionKind === 'protect'
      ? Shield
      : Eye;

  const confirmAction = async () => {
    if (!actionKind || !selectedTarget || submitting) return;
    setSubmitting(true);
    try {
      await onSubmitNightAction(actionKind, selectedTarget);
    } finally {
      setSubmitting(false);
    }
  };

  const alivePlayers = game.players.filter((p) => p.is_alive);

  return (
    <div
      className="min-h-screen px-4 sm:px-8 py-6 sm:py-8 animate-fade-slide"
      style={{
        background:
          'radial-gradient(ellipse at top right, rgba(44, 62, 112, 0.28), transparent 55%), #090B12',
      }}
    >
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Top Night HUD Bar */}
        <header className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-white/10">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-[#13192A] border border-[#60A5FA]/35 flex items-center justify-center text-[#93C5FD]">
              <Moon className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs text-[#93C5FD] tabular-nums">
                Night {game.day_number} · Your Role: {ROLE_META[myRole.role].name}
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F2F2F2]">
                {actionTitle}
              </h1>
            </div>
          </div>

          <TimerRing
            remainingSeconds={remainingSeconds}
            totalSeconds={totalPhaseSeconds}
            label="Dawn in"
          />
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Primary Action Area */}
          <section className="lg:col-span-7 bg-[#141620] border border-[#252A3D] rounded-2xl p-6 space-y-5">
            {!isAlive ? (
              <div className="py-10 text-center space-y-3">
                <Skull className="w-10 h-10 text-[#6B6B75] mx-auto" />
                <h2 className="font-display text-xl text-[#F2F2F2]">
                  You Have Fallen
                </h2>
                <p className="text-sm text-[#A0A0AB] max-w-md mx-auto">
                  The living move in silence tonight. You may observe the match and speak with
                  other fallen players in the Afterlife channel.
                </p>
              </div>
            ) : actionKind ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm text-[#A0A0AB]">{ROLE_META[myRole.role].nightRule}</p>
                  {snapshot.my_night_target_id && (
                    <span className="text-xs text-[#3FB950] font-semibold inline-flex items-center gap-1 shrink-0">
                      <CheckCircle2 className="w-4 h-4" />
                      Action Locked
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {alivePlayers.map((p) => {
                    const reason = getDisabledReason(p.user_id);
                    const isSelected = selectedTarget === p.user_id;
                    const mafiaVoters =
                      myRole.team === 'mafia'
                        ? Object.entries(snapshot.mafia_night_targets)
                            .filter(([, targetId]) => targetId === p.user_id)
                            .map(
                              ([actorId]) =>
                                game.players.find((gp) => gp.user_id === actorId)?.username ??
                                'Ally'
                            )
                        : [];

                    return (
                      <button
                        key={p.user_id}
                        type="button"
                        disabled={Boolean(reason)}
                        aria-label={`Select ${p.username}`}
                        onClick={() => setSelectedTarget(p.user_id)}
                        className={`flex items-center justify-between gap-3 p-3.5 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                          isSelected
                            ? 'bg-[#28131A] border-[#E0243F] shadow-[0_0_20px_rgba(224,36,63,0.2)]'
                            : 'bg-[#1A1D2B] border-[#2A2F42] hover:border-[#D4AF37]/60'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <PlayerAvatar
                            avatarId={p.avatar_id}
                            username={p.username}
                            size="sm"
                            isAlive={p.is_alive}
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#F2F2F2] truncate">
                              {p.username}
                              {p.user_id === currentUserId ? ' (You)' : ''}
                            </p>
                            <p className="text-xs text-[#A0A0AB]">
                              {reason
                                ? reason
                                : mafiaVoters.length > 0
                                ? `Marked by ${mafiaVoters.join(', ')}`
                                : `Seat ${p.seat}`}
                            </p>
                          </div>
                        </div>
                        {isSelected && <ActionIcon className="w-4 h-4 text-[#E0243F] shrink-0" />}
                      </button>
                    );
                  })}
                </div>

                <ActionButton
                  fullWidth
                  disabled={!selectedTarget || submitting}
                  onClick={confirmAction}
                >
                  <ActionIcon className="w-4 h-4" />
                  {submitting
                    ? 'Submitting…'
                    : snapshot.my_night_target_id
                    ? 'Update Night Choice'
                    : actionKind === 'kill'
                    ? 'Confirm Target'
                    : actionKind === 'investigate'
                    ? 'Confirm Investigation'
                    : 'Confirm Protection'}
                </ActionButton>
              </>
            ) : (
              /* Calm waiting UI for Civilians so timing never reveals roles (§5.3) */
              <div className="py-6 space-y-5">
                <div className="space-y-2">
                  <h2 className="font-display text-xl text-[#F2F2F2]">
                    The Streets Are Quiet
                  </h2>
                  <p className="text-sm text-[#A0A0AB] leading-relaxed">
                    As a Civilian, you have no night ability. Stay attentive—review the roster
                    and prepare your questions for sunrise.
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {alivePlayers.map((p) => (
                    <button
                      key={p.user_id}
                      type="button"
                      onClick={() => setWatchCount((c) => c + 1)}
                      className="flex items-center gap-2.5 p-3 rounded-xl bg-[#1A1D2B] border border-[#262B3D] hover:border-[#D4AF37]/40 text-left cursor-pointer"
                    >
                      <PlayerAvatar avatarId={p.avatar_id} username={p.username} size="xs" />
                      <span className="text-xs font-medium text-[#F2F2F2] truncate">
                        {p.username}
                      </span>
                    </button>
                  ))}
                </div>
                <p className="text-xs text-[#6B6B75]">
                  {watchCount > 0
                    ? 'Noted silently in your personal watch log.'
                    : 'Tap any portrait to keep your screen active while others act.'}
                </p>
              </div>
            )}
          </section>

          {/* Right Column: Mafia Private Chat OR Detective Notebook OR Night Status */}
          <aside className="lg:col-span-5 space-y-4">
            {myRole.team === 'mafia' && isAlive && (
              <ChatPanel
                messages={snapshot.messages}
                activeChannel="mafia"
                availableChannels={['mafia']}
                canSend
                placeholder="Whisper to fellow Mafia…"
                onSelectChannel={setChatChannel}
                onSendMessage={(body) => onSendMessage('mafia', body)}
              />
            )}

            {!isAlive && (
              <ChatPanel
                messages={snapshot.messages}
                activeChannel={chatChannel === 'dead' ? 'dead' : 'dead'}
                availableChannels={['dead']}
                canSend
                placeholder="Speak in the Afterlife channel…"
                onSelectChannel={setChatChannel}
                onSendMessage={(body) => onSendMessage('dead', body)}
              />
            )}

            {myRole.role === 'detective' && (
              <div className="bg-[#141620] border border-[#252A3D] rounded-2xl p-5 space-y-3">
                <h2 className="font-display text-lg font-bold text-[#F2F2F2]">
                  Private Investigation Dossier
                </h2>
                {snapshot.private_results.length === 0 ? (
                  <p className="text-xs text-[#A0A0AB]">
                    Your investigation results appear here each morning and stay strictly private.
                  </p>
                ) : (
                  <div className="divide-y divide-[#23283A]">
                    {snapshot.private_results.map((r) => {
                      const subject = game.players.find(
                        (p) => p.user_id === r.payload.target_user_id
                      );
                      const isMafia = r.payload.result === 'mafia';
                      return (
                        <div
                          key={r.id}
                          className="py-2.5 flex items-center justify-between gap-2 text-sm"
                        >
                          <span className="text-[#F2F2F2]">
                            Night {r.day} · {subject?.username ?? 'Suspect'}
                          </span>
                          <span
                            className={`font-semibold text-xs ${
                              isMafia ? 'text-[#F85149]' : 'text-[#3FB950]'
                            }`}
                          >
                            {isMafia ? 'Mafia' : 'Not Mafia'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <div className="bg-[#141620] border border-[#252A3D] rounded-2xl p-5 space-y-2">
              <h3 className="font-display text-sm font-bold text-[#F1D98C]">
                Night Progress
              </h3>
              <p className="text-xs text-[#A0A0AB] leading-relaxed">
                Night ends automatically when the timer expires or all night operatives finalize
                their decisions.
              </p>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * SCREEN 9 — MORNING & DISCUSSION
 * ============================================================================ */
interface MorningDiscussionProps extends PhaseCommonProps {
  reactions: ReactionBroadcast[];
  onSendMessage: (channel: ChatChannel, body: string) => Promise<void>;
  onSendReaction: (emoji: string) => Promise<void>;
  onMarkReadyToVote: () => Promise<void>;
}

export const MorningAndDiscussionScreen: React.FC<MorningDiscussionProps> = ({
  snapshot,
  currentUserId,
  remainingSeconds,
  totalPhaseSeconds,
  reactions,
  onSendMessage,
  onSendReaction,
  onMarkReadyToVote,
}) => {
  const game = snapshot.game!;
  const me = game.players.find((p) => p.user_id === currentUserId);
  const isAlive = Boolean(me?.is_alive);
  const isMorning = game.phase === 'morning';

  const availableChannels: ChatChannel[] = isAlive ? ['day'] : ['day', 'dead'];
  const [channel, setChannel] = useState<ChatChannel>(isAlive ? 'day' : 'dead');

  const lastNightEvent = [...game.events]
    .reverse()
    .find((e) => e.type === 'night_result' && e.day === game.day_number);
  const nightPayload = lastNightEvent?.payload as NightResultPayload | undefined;
  const fallenPlayer = nightPayload?.died_user_id
    ? game.players.find((p) => p.user_id === nightPayload.died_user_id)
    : null;

  const latestPrivateResult =
    snapshot.private_results.length > 0
      ? snapshot.private_results[snapshot.private_results.length - 1]
      : null;

  const readyToVote = game.discussion_ready_user_ids.includes(currentUserId);

  return (
    <div
      className="min-h-screen px-4 sm:px-8 py-6 sm:py-8 animate-fade-slide"
      style={{
        background:
          'radial-gradient(ellipse at top left, rgba(212, 175, 55, 0.16), transparent 52%), #12100E',
      }}
    >
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Top Day Bar */}
        <header className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-white/10">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-[#221B12] border border-[#D4AF37]/45 flex items-center justify-center text-[#F1D98C]">
              <Sun className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs text-[#F1D98C] tabular-nums">
                Day {game.day_number} · {isMorning ? 'Morning Report' : 'Town Discussion'}
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F2F2F2]">
                {isMorning ? 'Dawn Breaks Over the City' : 'Debate & Uncover the Syndicate'}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-4">
            {!isMorning && isAlive && (
              <ActionButton
                variant={readyToVote ? 'secondary' : 'primary'}
                onClick={onMarkReadyToVote}
                disabled={readyToVote}
              >
                <Scale className="w-4 h-4" />
                {readyToVote ? 'Ready for Vote' : 'Proceed to Vote'}
              </ActionButton>
            )}
            <TimerRing
              remainingSeconds={remainingSeconds}
              totalSeconds={totalPhaseSeconds}
              label={isMorning ? 'Discussion in' : 'Voting in'}
            />
          </div>
        </header>

        {/* Morning Announcement Banner (never leaks Doctor save) */}
        <section
          className={`rounded-2xl p-5 sm:p-6 border flex flex-wrap items-center justify-between gap-4 ${
            fallenPlayer
              ? 'bg-[#211116] border-[#B3122B]/70'
              : 'bg-[#191714] border-[#D4AF37]/40'
          }`}
        >
          <div className="flex items-center gap-4">
            {fallenPlayer ? (
              <PlayerAvatar
                avatarId={fallenPlayer.avatar_id}
                username={fallenPlayer.username}
                size="md"
                isAlive={false}
              />
            ) : (
              <div className="w-12 h-12 rounded-full bg-[#242019] border border-[#D4AF37]/50 flex items-center justify-center text-[#F1D98C]">
                <Sun className="w-5 h-5" />
              </div>
            )}
            <div>
              <p className="text-xs text-[#F1D98C]">Morning Announcement</p>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-[#F2F2F2]">
                {fallenPlayer
                  ? `${fallenPlayer.username} was found eliminated at dawn.`
                  : 'Dawn breaks — no one died during the night.'}
              </h2>
              {fallenPlayer && nightPayload?.revealed_role && (
                <p className="text-sm text-[#D6D6DF] mt-0.5">
                  Revealed Role:{' '}
                  <strong className="text-[#E0243F]">
                    {ROLE_META[nightPayload.revealed_role].name}
                  </strong>
                </p>
              )}
            </div>
          </div>

          {latestPrivateResult && latestPrivateResult.day === game.day_number && (
            <div className="px-4 py-3 rounded-xl bg-[#13192A] border border-[#60A5FA]/45 text-sm">
              <p className="text-xs text-[#93C5FD]">Private Detective Lead</p>
              <p className="text-[#F2F2F2] font-semibold mt-0.5">
                {game.players.find(
                  (p) => p.user_id === latestPrivateResult.payload.target_user_id
                )?.username ?? 'Suspect'}
                :{' '}
                <span
                  className={
                    latestPrivateResult.payload.result === 'mafia'
                      ? 'text-[#F85149]'
                      : 'text-[#3FB950]'
                  }
                >
                  {latestPrivateResult.payload.result === 'mafia' ? 'Mafia' : 'Not Mafia'}
                </span>
              </p>
            </div>
          )}
        </section>

        {/* Live reaction ticker (cosmetic public signals) */}
        {reactions.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 text-xs text-[#F1D98C]">
            {reactions.slice(-4).map((r, i) => (
              <span key={`${r.timestamp}-${i}`} className="animate-fade-slide">
                {r.sender_name} signaled “{r.emoji}”
              </span>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Roster */}
          <section className="lg:col-span-5 bg-[#17171C] border border-[#282834] rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[#F2F2F2]">
                City Roster
              </h2>
              <span className="text-xs text-[#A0A0AB] tabular-nums">
                {game.players.filter((p) => p.is_alive).length} Alive ·{' '}
                {game.players.filter((p) => !p.is_alive).length} Fallen
              </span>
            </div>

            <div className="space-y-2.5">
              {game.players.map((p) => (
                <div
                  key={p.user_id}
                  className={`flex items-center justify-between gap-3 p-3 rounded-xl border ${
                    p.is_alive
                      ? 'bg-[#1F1F26] border-[#2C2C38]'
                      : 'bg-[#131317] border-[#21212A] opacity-65'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <PlayerAvatar
                      avatarId={p.avatar_id}
                      username={p.username}
                      size="xs"
                      isAlive={p.is_alive}
                      isConnected={p.is_connected}
                      showPresenceDot
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#F2F2F2] truncate">
                        {p.username}
                        {p.user_id === currentUserId ? ' (You)' : ''}
                      </p>
                      <p className="text-xs text-[#A0A0AB]">
                        {p.is_alive
                          ? p.afk_count >= 2
                            ? 'AFK Warning'
                            : 'Alive'
                          : p.revealed_role
                          ? `Eliminated · ${ROLE_META[p.revealed_role].name}`
                          : 'Eliminated'}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Day / Dead Chat Panel */}
          <section className="lg:col-span-7 flex flex-col">
            <ChatPanel
              messages={snapshot.messages}
              activeChannel={channel}
              availableChannels={availableChannels}
              canSend={
                (channel === 'day' && isAlive) || (channel === 'dead' && !isAlive)
              }
              placeholder={
                channel === 'dead'
                  ? 'Speak with other fallen players…'
                  : isAlive
                  ? 'Share your alibi or accusation…'
                  : 'Only living players may speak in Town Square.'
              }
              onSelectChannel={setChannel}
              onSendMessage={(body) => onSendMessage(channel, body)}
              onSendReaction={isAlive ? onSendReaction : undefined}
            />
          </section>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * SCREEN 10 — VOTING
 * ============================================================================ */
interface VotingScreenProps extends PhaseCommonProps {
  onCastVote: (targetId: string | null) => Promise<void>;
}

export const VotingScreen: React.FC<VotingScreenProps> = ({
  snapshot,
  currentUserId,
  remainingSeconds,
  totalPhaseSeconds,
  onCastVote,
}) => {
  const game = snapshot.game!;
  const me = game.players.find((p) => p.user_id === currentUserId);
  const isAlive = Boolean(me?.is_alive);

  const [selected, setSelected] = useState<string | null | undefined>(
    snapshot.my_vote_target_id
  );
  const [submitting, setSubmitting] = useState(false);

  const alivePlayers = game.players.filter((p) => p.is_alive);
  const hasSubmitted = snapshot.my_vote_target_id !== undefined;

  // Custom voting countdown ticks & incoming ballot ticks
  const lastTickSecRef = useRef<number | null>(null);
  const prevVotedCountRef = useRef<number>(game.voted_count);

  useEffect(() => {
    const sec = Math.ceil(remainingSeconds);
    if (sec !== lastTickSecRef.current) {
      lastTickSecRef.current = sec;
      const tickKind = getVotingTickSoundKind(remainingSeconds);
      if (tickKind) {
        audioEngine.play(tickKind);
      }
    }
  }, [remainingSeconds]);

  useEffect(() => {
    if (game.voted_count > prevVotedCountRef.current) {
      audioEngine.play('vote_tick');
    }
    prevVotedCountRef.current = game.voted_count;
  }, [game.voted_count]);

  const handleConfirm = async () => {
    if (!isAlive || selected === undefined || submitting) return;
    setSubmitting(true);
    try {
      await onCastVote(selected);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0E0E11] px-4 sm:px-8 py-6 sm:py-8 animate-fade-slide">
      <div className="max-w-5xl mx-auto space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#252530]">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-[#261218] border border-[#E0243F]/50 flex items-center justify-center text-[#E0243F]">
              <Scale className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs text-[#F1D98C] tabular-nums">
                Day {game.day_number} · Secret Ballot
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F2F2F2]">
                Cast Your Verdict
              </h1>
            </div>
          </div>

          <TimerRing
            remainingSeconds={remainingSeconds}
            totalSeconds={totalPhaseSeconds}
            label="Verdict in"
          />
        </header>

        {/* Live X of Y voted bar (strictly no voter names revealed) */}
        <div className="bg-[#17171C] border border-[#282834] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
          <p className="text-sm text-[#D6D6DF]">
            Ballots are sealed until resolution. Strict plurality eliminates; ties spare everyone.
          </p>
          <span className="font-timer text-xl text-[#F1D98C] tabular-nums" data-testid="vote-progress">
            {game.voted_count} of {game.eligible_voters_count} voted
          </span>
        </div>

        {/* Alive Player Grid + Skip Option */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {alivePlayers.map((p) => {
            const isSelected = selected === p.user_id;
            return (
              <button
                key={p.user_id}
                type="button"
                disabled={!isAlive}
                aria-label={`Vote for ${p.username}`}
                onClick={() => setSelected(p.user_id)}
                aria-pressed={isSelected}
                className={`p-4 rounded-2xl border text-left flex items-center gap-4 transition-all cursor-pointer disabled:opacity-50 ${
                  isSelected
                    ? 'bg-[#281319] border-[#E0243F] shadow-[0_0_24px_rgba(224,36,63,0.22)]'
                    : 'bg-[#17171C] border-[#282834] hover:border-[#D4AF37]/60'
                }`}
              >
                <PlayerAvatar avatarId={p.avatar_id} username={p.username} size="md" />
                <div className="min-w-0">
                  <p className="text-base font-semibold text-[#F2F2F2] truncate">
                    {p.username}
                    {p.user_id === currentUserId ? ' (You)' : ''}
                  </p>
                  <p className="text-xs text-[#A0A0AB] mt-0.5">
                    {isSelected ? 'Selected for elimination' : `Seat ${p.seat}`}
                  </p>
                </div>
              </button>
            );
          })}

          {/* Skip / Abstain option */}
          <button
            type="button"
            disabled={!isAlive}
            aria-label="Vote to Skip or Abstain"
            onClick={() => setSelected(null)}
            aria-pressed={selected === null}
            className={`p-4 rounded-2xl border text-left flex items-center gap-4 transition-all cursor-pointer disabled:opacity-50 ${
              selected === null
                ? 'bg-[#231E14] border-[#D4AF37]'
                : 'bg-[#17171C] border-[#282834] hover:border-[#D4AF37]/60'
            }`}
          >
            <div className="w-14 h-14 rounded-full bg-[#1F1F26] border border-[#323242] flex items-center justify-center text-[#F1D98C] shrink-0">
              <Scale className="w-6 h-6" />
            </div>
            <div>
              <p className="text-base font-semibold text-[#F2F2F2]">Skip / Abstain</p>
              <p className="text-xs text-[#A0A0AB] mt-0.5">Vote to spare everyone today</p>
            </div>
          </button>
        </section>

        {isAlive ? (
          <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
            <span className="text-sm text-[#A0A0AB]">
              {hasSubmitted
                ? 'Your ballot is recorded. You may still change it before time expires.'
                : 'Select a player or Skip, then confirm your ballot.'}
            </span>
            <ActionButton
              disabled={selected === undefined || submitting}
              onClick={handleConfirm}
              className="min-w-[220px]"
            >
              {submitting
                ? 'Sealing Ballot…'
                : hasSubmitted
                ? 'Update Vote'
                : 'Confirm Vote'}
            </ActionButton>
          </div>
        ) : (
          <p className="text-sm text-[#A0A0AB] text-center py-4">
            Eliminated players cannot cast ballots. Waiting for the living to decide.
          </p>
        )}
      </div>
    </div>
  );
};

/* ============================================================================
 * SCREEN 11 — ELIMINATION
 * ============================================================================ */
export const EliminationScreen: React.FC<PhaseCommonProps> = ({
  snapshot,
  remainingSeconds,
  totalPhaseSeconds,
}) => {
  const game = snapshot.game!;
  const day = game.day_number;

  const tallyEvent = [...game.events]
    .reverse()
    .find((e) => e.type === 'vote_tally' && e.day === day);
  const elimEvent = [...game.events]
    .reverse()
    .find((e) => e.type === 'elimination' && e.day === day);

  const tallyPayload = tallyEvent?.payload as VoteTallyPayload | undefined;
  const elimPayload = elimEvent?.payload as EliminationPayload | undefined;

  const eliminatedPlayer = elimPayload?.eliminated_user_id
    ? game.players.find((p) => p.user_id === elimPayload.eliminated_user_id)
    : null;

  const totalVotes = Math.max(
    1,
    (tallyPayload?.tally ?? []).reduce((sum, item) => sum + item.count, 0)
  );

  // Theatrical drumroll followed by heavy elimination drum impact on verdict reveal
  const playedDayRef = useRef<string | null>(null);
  useEffect(() => {
    const cueKey = `${game.id}:${day}:${eliminatedPlayer?.user_id ?? 'none'}`;
    if (playedDayRef.current === cueKey) return;
    playedDayRef.current = cueKey;

    audioEngine.play('elimination_drumroll');
    const impactTimer = window.setTimeout(() => {
      audioEngine.play(eliminatedPlayer ? 'elimination_drum' : 'vote');
    }, 960);

    return () => window.clearTimeout(impactTimer);
  }, [day, eliminatedPlayer, game.id]);

  return (
    <div className="min-h-screen bg-[#0E0E11] px-4 sm:px-8 py-8 flex items-center justify-center animate-fade-slide">
      <div className="w-full max-w-3xl bg-[#17171C] border border-[#2A2A36] rounded-2xl p-6 sm:p-10 space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs text-[#D4AF37]">Day {day} Verdict</p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#F2F2F2] mt-1">
              {eliminatedPlayer
                ? `${eliminatedPlayer.username} Has Been Eliminated`
                : tallyPayload?.outcome === 'tie'
                ? 'Vote Tied — Nobody Eliminated'
                : 'Town Abstained — Nobody Eliminated'}
            </h1>
          </div>
          <TimerRing
            remainingSeconds={remainingSeconds}
            totalSeconds={totalPhaseSeconds}
            label="Next phase"
          />
        </div>

        {/* Eliminated Player Ash-Dissolve Showcase */}
        {eliminatedPlayer && (
          <div className="flex flex-col sm:flex-row items-center gap-6 p-6 rounded-2xl bg-[#111116] border border-[#B3122B]/60">
            <PlayerAvatar
              avatarId={eliminatedPlayer.avatar_id}
              username={eliminatedPlayer.username}
              size="xl"
              isAlive={false}
              ashDissolve
            />
            <div className="text-center sm:text-left space-y-1.5">
              <p className="text-xs text-[#A0A0AB]">True Identity Revealed</p>
              <h2 className="font-display text-3xl font-bold text-[#E0243F]">
                {elimPayload?.revealed_role
                  ? ROLE_META[elimPayload.revealed_role].name
                  : 'Unknown'}
              </h2>
              {elimPayload?.revealed_role && (
                <p className="text-sm text-[#D6D6DF]">
                  {ROLE_META[elimPayload.revealed_role].teamLabel}
                </p>
              )}
            </div>
          </div>
        )}

        {/* Animated Sequential Vote Tally Bars */}
        {tallyPayload && tallyPayload.tally.length > 0 && (
          <div className="space-y-3">
            <h3 className="font-display text-sm font-bold text-[#F1D98C]">
              Final Ballot Tally
            </h3>
            <div className="space-y-2.5">
              {tallyPayload.tally.map((entry, idx) => {
                const label = entry.target_user_id
                  ? game.players.find((p) => p.user_id === entry.target_user_id)?.username ??
                    'Player'
                  : 'Skip / Abstain';
                const pct = Math.round((entry.count / totalVotes) * 100);
                const isVictim =
                  Boolean(entry.target_user_id) &&
                  entry.target_user_id === elimPayload?.eliminated_user_id;

                return (
                  <div key={`${entry.target_user_id ?? 'skip'}-${idx}`} className="space-y-1">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium text-[#F2F2F2]">{label}</span>
                      <span className="font-timer text-[#F1D98C] tabular-nums">
                        {entry.count} {entry.count === 1 ? 'vote' : 'votes'}
                      </span>
                    </div>
                    <div className="h-3 rounded-full bg-[#0E0E11] overflow-hidden">
                      <div
                        className={`h-full rounded-full animate-bar-fill ${
                          isVictim ? 'bg-[#E0243F]' : 'bg-[#D4AF37]/70'
                        }`}
                        style={{
                          width: `${pct}%`,
                          animationDelay: `${idx * 120}ms`,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

/* ============================================================================
 * SCREEN 12 — RESULTS (GAME OVER)
 * ============================================================================ */
interface ResultsScreenProps {
  snapshot: ClientGameSnapshot;
  currentUserId: string;
  onPlayAgain: () => Promise<void>;
  onLeaveRoom: () => Promise<void>;
}

export const ResultsScreen: React.FC<ResultsScreenProps> = ({
  snapshot,
  currentUserId,
  onPlayAgain,
  onLeaveRoom,
}) => {
  const [returning, setReturning] = useState(false);
  const game = snapshot.game!;
  const myRole = snapshot.my_role;
  const winner = game.winner ?? 'town';
  const didIWin = myRole ? myRole.team === winner : false;

  const timelineEvents = game.events.filter(
    (e) => e.type === 'night_result' || e.type === 'elimination' || e.type === 'game_over'
  );

  return (
    <div className="min-h-screen bg-[#0E0E11] px-4 sm:px-8 py-8 sm:py-12 animate-fade-slide">
      <div className="max-w-5xl mx-auto space-y-8">
        {/* Winner Banner */}
        <section
          className={`rounded-2xl p-8 sm:p-10 border text-center space-y-4 ${
            winner === 'town'
              ? 'bg-gradient-to-b from-[#231D11] to-[#17171C] border-[#D4AF37]'
              : 'bg-gradient-to-b from-[#2A1016] to-[#17171C] border-[#E0243F]'
          }`}
        >
          <Trophy
            className={`w-12 h-12 mx-auto ${
              winner === 'town' ? 'text-[#D4AF37]' : 'text-[#E0243F]'
            }`}
          />
          <p className="text-xs tracking-wide text-[#F1D98C]">
            {didIWin ? 'Your Faction Prevailed' : 'Match Concluded'}
          </p>
          <h1 className="font-display text-4xl sm:text-5xl font-bold text-[#F2F2F2]">
            {winner === 'town' ? 'TOWN VICTORY' : 'MAFIA VICTORY'}
          </h1>
          <p className="text-sm text-[#D6D6DF] max-w-lg mx-auto">
            {winner === 'town'
              ? 'Every member of the Mafia Syndicate has been exposed and eliminated.'
              : 'The Mafia Syndicate seized control of the city under cover of darkness.'}
          </p>

          <div className="flex flex-wrap items-center justify-center gap-4 pt-3">
            <ActionButton
              data-start="true"
              disabled={returning}
              onClick={async () => {
                setReturning(true);
                try {
                  await onPlayAgain();
                } finally {
                  setReturning(false);
                }
              }}
            >
              <RotateCcw className="w-4 h-4" />
              {returning ? 'Returning to Lobby…' : 'Play Again'}
            </ActionButton>
            <ActionButton variant="secondary" onClick={onLeaveRoom}>
              Leave Table
            </ActionButton>
          </div>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* All Roles Revealed */}
          <section className="lg:col-span-7 bg-[#17171C] border border-[#282834] rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-xl font-bold text-[#F2F2F2]">
              Full Cast Revealed
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {game.players.map((p) => {
                const role = p.revealed_role ?? 'civilian';
                const isMafia = role === 'mafia' || role === 'godfather';
                return (
                  <div
                    key={p.user_id}
                    className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#1F1F26] border border-[#2C2C38]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <PlayerAvatar
                        avatarId={p.avatar_id}
                        username={p.username}
                        size="sm"
                        isAlive={p.is_alive}
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#F2F2F2] truncate">
                          {p.username}
                          {p.user_id === currentUserId ? ' (You)' : ''}
                        </p>
                        <p
                          className={`text-xs font-semibold ${
                            isMafia ? 'text-[#E0243F]' : 'text-[#F1D98C]'
                          }`}
                        >
                          {ROLE_META[role].name}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs text-[#A0A0AB] shrink-0">
                      {p.is_alive ? 'Survived' : `Day ${p.died_on_day ?? '?'}`}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Chronological Match Timeline */}
          <section className="lg:col-span-5 bg-[#17171C] border border-[#282834] rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-xl font-bold text-[#F2F2F2]">
              Chronicle of Events
            </h2>
            <ol className="space-y-3 text-sm">
              {timelineEvents.map((ev) => {
                let text = '';
                if (ev.type === 'night_result') {
                  const p = ev.payload as NightResultPayload;
                  const victim = p.died_user_id
                    ? game.players.find((gp) => gp.user_id === p.died_user_id)?.username
                    : null;
                  text = victim
                    ? `Night ${ev.day}: ${victim} was eliminated.`
                    : `Night ${ev.day}: No one died.`;
                } else if (ev.type === 'elimination') {
                  const p = ev.payload as EliminationPayload;
                  const victim = p.eliminated_user_id
                    ? game.players.find((gp) => gp.user_id === p.eliminated_user_id)?.username
                    : null;
                  text = victim
                    ? `Day ${ev.day}: Town voted out ${victim}${
                        p.revealed_role ? ` (${ROLE_META[p.revealed_role].name})` : ''
                      }.`
                    : `Day ${ev.day}: No consensus — nobody eliminated.`;
                } else if (ev.type === 'game_over') {
                  text =
                    winner === 'town'
                      ? 'Match End: Town Council secured the city.'
                      : 'Match End: Mafia Syndicate claimed the city.';
                }
                return (
                  <li
                    key={ev.id}
                    className="pb-3 border-b border-[#252530] last:border-b-0 text-[#D6D6DF]"
                  >
                    {text}
                  </li>
                );
              })}
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
};
