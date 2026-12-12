import React, { useEffect, useRef, useState } from 'react';
import {
  Crown,
  FileSearch,
  Ghost,
  MessageSquare,
  Send,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  ChatChannel,
  ChatMessage,
  ClientGameSnapshot,
  PrivateInvestigationResult,
} from '../shared/types';
import type { NightDrawerKind } from './nightRoleRegistry';

interface NightWhisperDrawerProps {
  open: boolean;
  drawerKind: NightDrawerKind;
  snapshot: ClientGameSnapshot;
  currentUserId: string;
  onClose: () => void;
  onSendMessage: (channel: ChatChannel, body: string) => Promise<void>;
}

export const NightWhisperDrawer: React.FC<NightWhisperDrawerProps> = ({
  open,
  drawerKind,
  snapshot,
  currentUserId,
  onClose,
  onSendMessage,
}) => {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const feedEndRef = useRef<HTMLDivElement>(null);

  const channel: ChatChannel | null =
    drawerKind === 'mafia' ? 'mafia' : drawerKind === 'dead' ? 'dead' : null;

  const messages: ChatMessage[] = channel
    ? snapshot.messages.filter((m) => m.channel === channel)
    : [];

  const dossier: PrivateInvestigationResult[] =
    drawerKind === 'dossier' ? [...snapshot.private_results].sort((a, b) => b.day - a.day) : [];

  useEffect(() => {
    if (open) {
      feedEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [open, messages.length]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || !drawerKind) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!channel) return;
    const trimmed = draft.trim();
    if (!trimmed || sending) return;
    setSending(true);
    try {
      await onSendMessage(channel, trimmed);
      setDraft('');
    } finally {
      setSending(false);
    }
  };

  const title =
    drawerKind === 'mafia'
      ? 'Syndicate Whispers'
      : drawerKind === 'dead'
        ? 'Afterlife Whispers'
        : 'Detective Case Dossier';

  const subtitle =
    drawerKind === 'mafia'
      ? 'Encrypted family channel — invisible to Town'
      : drawerKind === 'dead'
        ? 'Private channel for fallen players only'
        : 'Confidential investigation log from previous nights';

  const players = snapshot.game?.players ?? [];
  const teammates = snapshot.my_role?.teammates ?? [];
  const mafiaTargets = snapshot.mafia_night_targets ?? {};

  return (
    <aside
      data-testid="night-whisper-drawer"
      aria-label={title}
      className="fixed inset-x-0 bottom-0 z-40 flex max-h-[66dvh] flex-col rounded-t-2xl border-t border-white/15 bg-[#0C101A]/98 shadow-2xl md:inset-y-16 md:left-auto md:right-4 md:bottom-44 md:max-h-none md:w-84 md:rounded-2xl md:border"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {drawerKind === 'mafia' && <MessageSquare className="w-4 h-4 shrink-0 text-[#FB7185]" />}
          {drawerKind === 'dead' && <Ghost className="w-4 h-4 shrink-0 text-[#A5B4FC]" />}
          {drawerKind === 'dossier' && <FileSearch className="w-4 h-4 shrink-0 text-[#38BDF8]" />}
          <div className="min-w-0">
            <h3 className="font-serif text-sm font-semibold text-[#F3F4F6] truncate">{title}</h3>
            <p className="text-[11px] text-[#94A3B8] truncate">{subtitle}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={`Close ${title}`}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#141A29] text-[#CBD5E1] transition-colors hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Mafia Syndicate Roster Summary */}
      {drawerKind === 'mafia' && (
        <div className="border-b border-white/10 bg-[#140B10] px-4 py-2.5">
          <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#FDA4AF]">
            Syndicate Tonight
          </p>
          <div className="space-y-1">
            {[
              {
                user_id: currentUserId,
                username:
                  players.find((p) => p.user_id === currentUserId)?.username ?? 'You',
                role: snapshot.my_role?.role ?? 'mafia',
                isMe: true,
              },
              ...teammates.map((t) => ({ ...t, isMe: false })),
            ].map((ally) => {
              const targetId = mafiaTargets[ally.user_id];
              const targetName = targetId
                ? players.find((p) => p.user_id === targetId)?.username ?? 'Target'
                : null;
              const isAlive = players.find((p) => p.user_id === ally.user_id)?.is_alive ?? true;
              return (
                <div
                  key={ally.user_id}
                  className="flex items-center justify-between text-xs text-[#E2E8F0]"
                >
                  <span className="flex items-center gap-1.5 truncate">
                    {ally.role === 'godfather' && (
                      <Crown className="w-3.5 h-3.5 shrink-0 text-[#D4AF37]" />
                    )}
                    <span className={!isAlive ? 'line-through text-[#64748B]' : ''}>
                      {ally.username}
                      {ally.isMe ? ' (You)' : ''}
                    </span>
                  </span>
                  <span
                    className={`text-[11px] ${
                      targetName ? 'text-[#FDA4AF] font-medium' : 'text-[#64748B]'
                    }`}
                  >
                    {!isAlive ? 'Fallen' : targetName ? `→ ${targetName}` : 'Choosing…'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Body: Dossier List OR Private Chat Feed */}
      {drawerKind === 'dossier' ? (
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2.5">
          {dossier.length === 0 ? (
            <div className="rounded-xl border border-white/10 bg-[#101726] p-4 text-center">
              <FileSearch className="mx-auto mb-2 h-6 w-6 text-[#38BDF8]/70" />
              <p className="text-xs font-medium text-[#E2E8F0]">No Prior Investigations Yet</p>
              <p className="mt-1 text-[11px] leading-relaxed text-[#94A3B8]">
                Select a suspect on the plaza tonight. Your confidential result will arrive at dawn
                and remain archived here for future nights.
              </p>
            </div>
          ) : (
            dossier.map((entry) => {
              const isMafia = entry.payload.result === 'mafia';
              return (
                <div
                  key={entry.id}
                  className={`rounded-xl border p-3 ${
                    isMafia
                      ? 'border-[#E0243F]/55 bg-[#200E14]'
                      : 'border-[#10B981]/45 bg-[#0C1D1A]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                      Night {entry.day}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-bold ${
                        isMafia ? 'text-[#FDA4AF]' : 'text-[#6EE7B7]'
                      }`}
                    >
                      {isMafia ? (
                        <>
                          <ShieldAlert className="w-3.5 h-3.5" />
                          MAFIA
                        </>
                      ) : (
                        <>
                          <ShieldCheck className="w-3.5 h-3.5" />
                          NOT MAFIA
                        </>
                      )}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-semibold text-[#F3F4F6]">
                    {players.find((p) => p.user_id === entry.payload.target_user_id)?.username ??
                      'Suspect'}
                  </p>
                </div>
              );
            })
          )}
        </div>
      ) : (
        <>
          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2.5">
            {messages.length === 0 ? (
              <p className="py-8 text-center text-xs text-[#64748B]">
                {drawerKind === 'mafia'
                  ? 'No whispers yet. Coordinate tonight’s target quietly.'
                  : 'Silence in the afterlife. Share your thoughts with fallen players.'}
              </p>
            ) : (
              messages.map((msg) => {
                const isMine = msg.sender_id === currentUserId;
                return (
                  <div
                    key={msg.id}
                    className={`rounded-xl border px-3 py-2 text-xs ${
                      isMine
                        ? 'ml-4 border-white/15 bg-[#1A2133] text-[#F3F4F6]'
                        : 'mr-4 border-white/8 bg-[#121622] text-[#E2E8F0]'
                    }`}
                  >
                    <div className="mb-0.5 flex items-center justify-between gap-2 text-[10px] text-[#94A3B8]">
                      <span className="font-semibold text-[#CBD5E1]">{msg.sender_name}</span>
                    </div>
                    <p className="leading-relaxed break-words">{msg.body}</p>
                  </div>
                );
              })
            )}
            <div ref={feedEndRef} />
          </div>

          {/* Chat Composer */}
          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-2 border-t border-white/10 p-3"
          >
            <label htmlFor="night-whisper-input" className="sr-only">
              Send private whisper
            </label>
            <input
              id="night-whisper-input"
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={300}
              placeholder={
                drawerKind === 'mafia' ? 'Whisper to Syndicate…' : 'Whisper in the afterlife…'
              }
              className="min-h-[44px] flex-1 rounded-xl border border-white/15 bg-[#121725] px-3 text-xs text-[#F3F4F6] placeholder-[#64748B] focus:border-white/40 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!draft.trim() || sending}
              aria-label="Send whisper"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-[#1E293B] text-white transition-colors hover:bg-[#334155] disabled:opacity-40 cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </>
      )}
    </aside>
  );
};
