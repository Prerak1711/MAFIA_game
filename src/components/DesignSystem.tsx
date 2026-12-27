import React, { useEffect, useRef, useState } from 'react';
import { Send, Shield, Search, Skull, Sparkles, Users, Crown } from 'lucide-react';
import type { ChatChannel, ChatMessage, Role } from '../shared/types';
import { PlayerAvatar } from './Avatars';
import { audioEngine } from '../services/audio';
import roleGodfatherImg from '../assets/images/role_godfather_1797050348052.jpg';
import roleDetectiveImg from '../assets/images/role_detective_1797050349428.jpg';
import roleDoctorImg from '../assets/images/role_doctor_1797050350084.jpg';
import roleCivilianImg from '../assets/images/role_civilian_1797050349797.jpg';
import roleJesterImg from '../assets/images/role_jester_portrait_1798291960344.jpg';

// Generated noir role portrait assets (bundled via Vite static imports)
export const ROLE_ARTWORK: Record<Role, string> = {
  godfather: roleGodfatherImg,
  mafia: roleGodfatherImg,
  detective: roleDetectiveImg,
  doctor: roleDoctorImg,
  civilian: roleCivilianImg,
  jester: roleJesterImg,
};

export const ROLE_META: Record<
  Role,
  {
    name: string;
    teamLabel: string;
    accent: string;
    summary: string;
    nightRule: string;
  }
> = {
  godfather: {
    name: 'Godfather',
    teamLabel: 'Mafia Syndicate',
    accent: '#E0243F',
    summary:
      'Head of the Syndicate. You appear innocent to the Detective and break ties on the nightly hit.',
    nightRule: 'Choose a townsfolk target with your Mafia allies.',
  },
  mafia: {
    name: 'Mafia',
    teamLabel: 'Mafia Syndicate',
    accent: '#B3122B',
    summary:
      'Coordinate in secret under cover of night to eliminate the Town until your numbers prevail.',
    nightRule: 'Vote on tonight’s target in private with fellow Mafia.',
  },
  detective: {
    name: 'Detective',
    teamLabel: 'Town Council',
    accent: '#60A5FA',
    summary:
      'Investigate one suspect each night to uncover Mafia members. Beware: the Godfather reads as innocent.',
    nightRule: 'Select one player to secretly investigate tonight.',
  },
  doctor: {
    name: 'Doctor',
    teamLabel: 'Town Council',
    accent: '#3FB950',
    summary:
      'Guard one ally each night from the Syndicate. You cannot protect yourself or shield the same player two nights in a row.',
    nightRule: 'Select another living player to protect through the night.',
  },
  civilian: {
    name: 'Civilian',
    teamLabel: 'Town Council',
    accent: '#D4AF37',
    summary:
      'Your mind and your vote are your weapons. Watch behavior closely, challenge alibis, and expose the Mafia by day.',
    nightRule: 'Keep watch until dawn breaks.',
  },
  jester: {
    name: 'Jester',
    teamLabel: 'Independent · Neutral',
    accent: '#A855F7',
    summary:
      'You win alone only if the Town votes to eliminate you during the day. Night kills, ties, and survival mean defeat.',
    nightRule: 'You have no night action — wait to weave your deception at dawn.',
  },
};

export const MafiaEmblem: React.FC<{ compact?: boolean }> = ({ compact = false }) => (
  <div className="inline-flex items-center gap-3 select-none">
    <svg
      viewBox="0 0 40 40"
      className={compact ? 'w-8 h-8 shrink-0' : 'w-12 h-12 shrink-0'}
      aria-hidden="true"
    >
      <polygon
        points="20,2 37,11 37,29 20,38 3,29 3,11"
        fill="#17171C"
        stroke="#D4AF37"
        strokeWidth="1.5"
      />
      <polygon
        points="20,7 32,14 32,26 20,33 8,26 8,14"
        fill="#7A0C1E"
        opacity="0.85"
      />
      {/* Stylized crimson dagger & fedora crest */}
      <path
        d="M12 22 Q20 17 28 22 Q20 24.5 12 22 Z"
        fill="#F1D98C"
      />
      <path d="M15.5 21 L17.5 14 Q20 13 22.5 14 L24.5 21 Z" fill="#0E0E11" />
      <path d="M20 24 L20 31" stroke="#D4AF37" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
    <span
      className={`font-display font-bold tracking-[0.22em] text-[#F2F2F2] whitespace-nowrap shrink-0 ${
        compact ? 'text-xl' : 'text-4xl sm:text-5xl'
      }`}
    >
      MAFIA
    </span>
  </div>
);

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  fullWidth?: boolean;
}

export const ActionButton: React.FC<ButtonProps> = ({
  variant = 'primary',
  fullWidth = false,
  className = '',
  onClick,
  children,
  ...rest
}) => {
  const base =
    'inline-flex items-center justify-center gap-2 min-h-[52px] px-6 py-3 rounded-[14px] text-sm font-semibold whitespace-nowrap shrink-0 transition-all duration-150 ease-out active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37] disabled:opacity-45 disabled:pointer-events-none cursor-pointer';

  const styles = {
    primary:
      'bg-[#B3122B] hover:bg-[#E0243F] text-[#F2F2F2] border border-[#D4AF37]/75 shadow-[0_6px_24px_rgba(179,18,43,0.32)]',
    secondary:
      'bg-[#17171C] hover:bg-[#1F1F26] text-[#F1D98C] border border-[#D4AF37]/70',
    danger:
      'bg-[#7A0C1E] hover:bg-[#B3122B] text-[#F2F2F2] border border-[#F85149]/50',
    ghost:
      'bg-transparent hover:bg-[#1F1F26] text-[#A0A0AB] hover:text-[#F2F2F2] border border-transparent',
  }[variant];

  return (
    <button
      type={rest.type ?? 'button'}
      className={`${base} ${styles} ${fullWidth ? 'w-full' : ''} ${className}`}
      onClick={(e) => {
        audioEngine.play('click');
        onClick?.(e);
      }}
      {...rest}
    >
      {children}
    </button>
  );
};

interface TimerRingProps {
  remainingSeconds: number;
  totalSeconds: number;
  label?: string;
  size?: number;
}

export const TimerRing: React.FC<TimerRingProps> = ({
  remainingSeconds,
  totalSeconds,
  label,
  size = 76,
}) => {
  const safeTotal = Math.max(1, totalSeconds);
  const clamped = Math.max(0, Math.min(safeTotal, remainingSeconds));
  const progress = clamped / safeTotal;
  const radius = (size - 8) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - progress);
  const isUrgent = clamped <= 10;

  return (
    <div className="inline-flex flex-col items-center gap-1 shrink-0" aria-live="polite">
      <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="#17171C"
            stroke="#272732"
            strokeWidth="4"
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={isUrgent ? '#E0243F' : '#D4AF37'}
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            className="transition-[stroke-dashoffset] duration-300 ease-linear"
          />
        </svg>
        <span
          className={`absolute font-timer text-2xl font-semibold ${
            isUrgent ? 'text-[#E0243F]' : 'text-[#F2F2F2]'
          }`}
        >
          {Math.ceil(clamped)}s
        </span>
      </div>
      {label && <span className="text-xs text-[#A0A0AB]">{label}</span>}
    </div>
  );
};

interface RoleCardProps {
  role: Role;
  revealed: boolean;
  onToggleReveal?: () => void;
  teammates?: Array<{ user_id: string; username: string; role: Role }>;
}

export const RoleCard: React.FC<RoleCardProps> = ({
  role,
  revealed,
  onToggleReveal,
  teammates = [],
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const meta = ROLE_META[role];

  const RoleIcon =
    role === 'godfather'
      ? Crown
      : role === 'mafia'
      ? Skull
      : role === 'detective'
      ? Search
      : role === 'doctor'
      ? Shield
      : role === 'jester'
      ? Sparkles
      : Users;

  return (
    <div className="perspective-1200 w-full max-w-[320px] mx-auto">
      <button
        type="button"
        onClick={() => {
          audioEngine.play('flip');
          onToggleReveal?.();
        }}
        aria-pressed={revealed}
        aria-label={revealed ? `Hide ${meta.name} role card` : 'Reveal secret role card'}
        className={`relative w-full aspect-[3/4] preserve-3d transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37] rounded-2xl ${
          revealed ? 'rotate-y-180' : ''
        }`}
      >
        {/* Front (Sealed Back of Card) */}
        <div className="absolute inset-0 backface-hidden rounded-2xl bg-[#17171C] border border-[#D4AF37]/60 overflow-hidden flex flex-col items-center justify-between p-6 shadow-[0_24px_60px_rgba(0,0,0,0.65)]">
          <div className="absolute inset-0 pointer-events-none overflow-hidden">
            <div className="w-1/2 h-full bg-gradient-to-r from-transparent via-[#D4AF37]/12 to-transparent animate-gold-shimmer" />
          </div>
          <div className="w-full flex justify-between text-xs text-[#D4AF37]/80 font-display tracking-widest">
            <span>DOSSIER</span>
            <span>SEALED</span>
          </div>

          <div className="flex flex-col items-center gap-4 text-center z-10">
            <div className="w-20 h-20 rounded-full border border-[#D4AF37]/60 bg-[#0E0E11] flex items-center justify-center shadow-[0_0_32px_rgba(179,18,43,0.35)]">
              <span className="font-display text-3xl text-[#D4AF37]">M</span>
            </div>
            <div>
              <p className="font-display text-xl text-[#F2F2F2]">Your Secret Identity</p>
              <p className="text-xs text-[#A0A0AB] mt-1">
                Tap to reveal your role privately
              </p>
            </div>
          </div>

          <div className="text-xs text-[#A0A0AB] tracking-wide">
            Ensure nobody is looking at your screen
          </div>
        </div>

        {/* Back (Revealed Role Art) */}
        <div className="absolute inset-0 backface-hidden rotate-y-180 rounded-2xl bg-[#17171C] border border-[#D4AF37] overflow-hidden flex flex-col justify-end shadow-[0_24px_60px_rgba(179,18,43,0.28)]">
          {!imgFailed ? (
            <img
              src={ROLE_ARTWORK[role]}
              alt={`${meta.name} role card — ${meta.teamLabel} in MafiaG`}
              width={896}
              height={1200}
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className={`absolute inset-0 w-full h-full object-cover scale-[1.12] ${
                role === 'mafia' ? 'hue-rotate-[-10deg] contrast-110' : ''
              }`}
            />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-b from-[#25141A] to-[#0E0E11] flex items-center justify-center">
              <RoleIcon className="w-20 h-20 text-[#D4AF37]/40" />
            </div>
          )}

          {/* Measured dark scrim for guaranteed WCAG contrast */}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B0B0E] via-[#0B0B0E]/75 to-transparent" />

          <div className="relative z-10 p-5 space-y-2.5">
            <div className="flex items-center gap-2 text-xs text-[#F1D98C]">
              <RoleIcon className="w-4 h-4" />
              <span>{meta.teamLabel}</span>
            </div>
            <h3 className="font-display text-3xl font-bold text-[#F2F2F2] leading-tight">
              {meta.name}
            </h3>
            <p className="text-sm text-[#D6D6DF] leading-relaxed">{meta.summary}</p>
            {teammates.length > 0 && (
              <div className="pt-2 border-t border-white/10">
                <p className="text-xs text-[#F1D98C] mb-1">Syndicate Allies</p>
                <p className="text-sm text-[#F2F2F2] font-medium">
                  {teammates
                    .map((t) => `${t.username} (${ROLE_META[t.role].name})`)
                    .join(' · ')}
                </p>
              </div>
            )}
          </div>
        </div>
      </button>
    </div>
  );
};

interface ChatPanelProps {
  messages: ChatMessage[];
  activeChannel: ChatChannel;
  availableChannels: ChatChannel[];
  canSend: boolean;
  placeholder: string;
  onSelectChannel: (channel: ChatChannel) => void;
  onSendMessage: (body: string) => Promise<void>;
  onSendReaction?: (emoji: string) => void;
}

const CHANNEL_LABELS: Record<ChatChannel, string> = {
  day: 'Town Square',
  mafia: 'Mafia Whisper',
  dead: 'Afterlife',
};

const QUICK_REACTIONS = ['Suspect', 'Trust', 'Alert', 'Quiet'];

export const ChatPanel: React.FC<ChatPanelProps> = ({
  messages,
  activeChannel,
  availableChannels,
  canSend,
  placeholder,
  onSelectChannel,
  onSendMessage,
  onSendReaction,
}) => {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const filtered = messages.filter((m) => m.channel === activeChannel);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [filtered.length, activeChannel]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || !canSend || sending) return;
    setSending(true);
    try {
      await onSendMessage(text);
      setDraft('');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex flex-col h-full bg-[#17171C] border border-[#282834] rounded-2xl overflow-hidden">
      {/* Channel tabs */}
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[#252530]">
        <div className="flex items-center gap-1 bg-[#0E0E11] p-1 rounded-lg">
          {availableChannels.map((ch) => (
            <button
              key={ch}
              type="button"
              onClick={() => onSelectChannel(ch)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeChannel === ch
                  ? ch === 'mafia'
                    ? 'bg-[#7A0C1E] text-[#F2F2F2]'
                    : 'bg-[#262632] text-[#F2F2F2]'
                  : 'text-[#A0A0AB] hover:text-[#F2F2F2]'
              }`}
            >
              {CHANNEL_LABELS[ch]}
            </button>
          ))}
        </div>
        <span className="text-xs text-[#A0A0AB] tabular-nums">
          {filtered.length} {filtered.length === 1 ? 'note' : 'notes'}
        </span>
      </div>

      {/* Messages feed */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 min-h-[220px] max-h-[380px]">
        {filtered.length === 0 ? (
          <p className="text-sm text-[#A0A0AB] text-center py-8">
            {activeChannel === 'mafia'
              ? 'Coordinate silently with fellow Mafia members.'
              : activeChannel === 'dead'
              ? 'Fallen players may speak freely here.'
              : 'No statements yet. Share your suspicions before the vote.'}
          </p>
        ) : (
          filtered.map((msg) => (
            <div key={msg.id} className="flex items-start gap-3 animate-fade-slide">
              <PlayerAvatar
                avatarId={msg.sender_avatar_id}
                username={msg.sender_name}
                size="xs"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2">
                  <span className="text-xs font-semibold text-[#F1D98C] truncate">
                    {msg.sender_name}
                  </span>
                  <span className="text-[11px] text-[#6B6B75] tabular-nums">
                    {new Date(msg.created_at).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <p className="text-sm text-[#F2F2F2] leading-snug break-words mt-0.5">
                  {msg.body}
                </p>
              </div>
            </div>
          ))
        )}
        <div ref={bottomRef} />
      </div>

      {/* Quick accusations (Day discussion cosmetic broadcast) */}
      {onSendReaction && activeChannel === 'day' && canSend && (
        <div className="px-4 py-2 border-t border-[#252530] flex items-center gap-2 overflow-x-auto">
          <span className="text-xs text-[#A0A0AB] shrink-0">Quick signal:</span>
          {QUICK_REACTIONS.map((label) => (
            <button
              key={label}
              type="button"
              onClick={() => onSendReaction(label)}
              className="px-2.5 py-1 rounded-md bg-[#1F1F26] hover:bg-[#2A2A35] text-xs text-[#F1D98C] whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className="p-3 border-t border-[#252530] flex items-center gap-2 bg-[#131318]"
      >
        <input
          type="text"
          value={draft}
          maxLength={300}
          disabled={!canSend || sending}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={placeholder}
          aria-label="Chat message"
          className="flex-1 min-w-0 bg-[#1F1F26] border border-[#2F2F3D] focus:border-[#D4AF37] rounded-xl px-3.5 py-2.5 text-sm text-[#F2F2F2] placeholder:text-[#6B6B75] focus:outline-none disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={!canSend || !draft.trim() || sending}
          aria-label="Send message"
          className="h-10 w-10 rounded-xl bg-[#B3122B] hover:bg-[#E0243F] text-[#F2F2F2] flex items-center justify-center shrink-0 disabled:opacity-40 cursor-pointer transition-colors"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
};
