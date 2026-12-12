import React from 'react';
import {
  ChevronUp,
  HeadphoneOff,
  Loader2,
  Lock,
  Mic,
  MicOff,
  Radio,
  Volume2,
  WifiOff,
} from 'lucide-react';
import type { GamePhase } from '../shared/types';
import { useVoice } from './VoiceProvider';

export interface VoiceFloatingControlProps {
  /** Current game phase (or null when in Lobby) for zero-overlap placement */
  phase: GamePhase | null;
}

/**
 * Compact dark-noir floating voice control anchored in the lower-left safe zone.
 * Avoids backdrop-blur over WebGL canvases for crisp 60fps 3D rendering.
 */
export const VoiceFloatingControl: React.FC<VoiceFloatingControlProps> = ({ phase }) => {
  const {
    status,
    channelKind,
    theme,
    isMicMuted,
    isDeafened,
    isPttActive,
    audioPlaybackBlocked,
    participants,
    speakingUserIds,
    settings,
    drawerOpen,
    toggleDrawer,
    toggleMic,
    setPttPressed,
    unlockAudioPlayback,
  } = useVoice();

  // Compute safe vertical clearance per screen so we never overlap bottom docks or AudioControl
  const anchorClass = (() => {
    if (phase === 'night') return 'bottom-28 sm:bottom-44 left-3.5 sm:left-5';
    if (!phase || phase === 'lobby') return 'bottom-24 sm:bottom-28 left-3.5 sm:left-5';
    return 'bottom-5 left-3.5 sm:left-5';
  })();

  // Role Reveal: subtle locked status chip only — never obstructs the 3D card or Continue button
  if (phase === 'role_reveal') {
    return (
      <div
        data-testid="voice-floating-control"
        data-voice-status="silent"
        className="fixed bottom-5 left-3.5 sm:left-5 z-[55] flex items-center gap-2 px-3 py-2 rounded-xl bg-[#0B0E16]/95 border border-white/15 text-xs text-[#A0A0AB] shadow-lg"
      >
        <MicOff className="w-3.5 h-3.5 text-[#71717A]" />
        <span>Voice Muted · Role Reveal</span>
      </div>
    );
  }

  const isConnected = status === 'connected';
  const isSilent = status === 'silent' || channelKind === 'none';
  const isError = status === 'error';
  const isReconnecting = status === 'reconnecting' || status === 'connecting';

  const activeSpeaker = participants.find((p) => speakingUserIds.includes(p.uid)) ?? null;

  const statusDotClass = (() => {
    if (isConnected) return 'bg-[#3FB950]';
    if (isReconnecting) return 'bg-[#D4AF37] animate-pulse';
    if (isError) return 'bg-[#E0243F]';
    return 'bg-[#6B7280]';
  })();

  return (
    <div
      data-testid="voice-floating-control"
      data-voice-status={status}
      data-voice-channel={channelKind}
      className={`fixed ${anchorClass} z-[55] flex flex-col items-start gap-2`}
    >
      {/* iOS / Safari Audio Playback Unlock Callout */}
      {audioPlaybackBlocked && isConnected && (
        <button
          type="button"
          onClick={() => void unlockAudioPlayback()}
          className="px-3 py-2 rounded-xl bg-[#2A2112] border border-[#D4AF37] text-xs font-semibold text-[#F1D98C] flex items-center gap-2 shadow-xl cursor-pointer hover:bg-[#362A16] transition-colors"
        >
          <Volume2 className="w-3.5 h-3.5" />
          Tap to Enable Voice Audio
        </button>
      )}

      {/* Main Floating Pill */}
      <div
        className="flex items-center gap-1.5 p-1.5 rounded-2xl bg-[#0B0E16]/95 border shadow-[0_12px_32px_rgba(0,0,0,0.65)] transition-colors"
        style={{
          borderColor:
            isConnected && !isMicMuted
              ? theme.accentHex
              : isError
              ? 'rgba(224, 36, 63, 0.7)'
              : 'rgba(255, 255, 255, 0.14)',
        }}
      >
        {/* Mic Control (Toggle or Hold-to-Talk in PTT mode) */}
        {settings.inputMode === 'ptt' && isConnected ? (
          <button
            type="button"
            aria-label={isPttActive ? 'Transmitting push-to-talk' : 'Hold to talk'}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture?.(e.pointerId);
              void setPttPressed(true);
            }}
            onPointerUp={() => void setPttPressed(false)}
            onPointerCancel={() => void setPttPressed(false)}
            className={`min-w-[44px] h-11 px-3 rounded-xl flex items-center justify-center gap-1.5 text-xs font-semibold transition-all select-none touch-none cursor-pointer ${
              isPttActive
                ? 'bg-[#D4AF37] text-[#0B0E16] shadow-[0_0_16px_rgba(212,175,55,0.45)]'
                : 'bg-[#171923] text-[#E5E7EB] border border-white/10 hover:bg-[#1F2230]'
            }`}
          >
            <Radio className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">{isPttActive ? 'Live' : 'Hold [V]'}</span>
          </button>
        ) : (
          <button
            type="button"
            aria-label={
              !isConnected
                ? 'Microphone unavailable'
                : isMicMuted
                ? 'Unmute microphone'
                : 'Mute microphone'
            }
            disabled={!isConnected}
            onClick={() => void toggleMic()}
            className={`w-11 h-11 rounded-xl flex items-center justify-center transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
              isConnected && !isMicMuted
                ? 'text-[#0B0E16] shadow-[0_0_16px_rgba(212,175,55,0.35)]'
                : 'bg-[#171923] text-[#D1D5DB] border border-white/10 hover:bg-[#222534]'
            }`}
            style={
              isConnected && !isMicMuted
                ? { backgroundColor: theme.accentHex }
                : undefined
            }
          >
            {isReconnecting ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#D4AF37]" />
            ) : isDeafened ? (
              <HeadphoneOff className="w-4 h-4 text-[#E0243F]" />
            ) : isConnected && !isMicMuted ? (
              <Mic className="w-4 h-4" />
            ) : (
              <MicOff className="w-4 h-4" />
            )}
          </button>
        )}

        {/* Channel Info & Expand Drawer Trigger */}
        <button
          type="button"
          aria-label="Open voice chat panel"
          aria-expanded={drawerOpen}
          onClick={toggleDrawer}
          className="h-11 px-2.5 sm:px-3 rounded-xl flex items-center gap-2 text-left hover:bg-white/5 transition-colors cursor-pointer"
        >
          <span className={`w-2 h-2 rounded-full shrink-0 ${statusDotClass}`} />
          <div className="min-w-0 max-w-[130px] sm:max-w-[165px]">
            <div className="flex items-center gap-1">
              {theme.isPrivate && isConnected && (
                <Lock className="w-3 h-3 shrink-0" style={{ color: theme.accentHex }} />
              )}
              {isError && <WifiOff className="w-3 h-3 shrink-0 text-[#E0243F]" />}
              <span className="text-xs font-semibold text-[#F2F2F2] truncate">
                {status === 'unavailable'
                  ? 'Voice Chat'
                  : isReconnecting
                  ? 'Connecting…'
                  : theme.title}
              </span>
            </div>
            <p className="text-[11px] text-[#9CA3AF] truncate leading-tight">
              {activeSpeaker
                ? `${activeSpeaker.username} speaking`
                : status === 'unavailable'
                ? 'Online rooms only'
                : isConnected
                ? `${participants.length} in channel`
                : isSilent
                ? 'Paused this phase'
                : isError
                ? 'Tap to reconnect'
                : 'Ready'}
            </p>
          </div>
          <ChevronUp
            className={`w-4 h-4 text-[#9CA3AF] shrink-0 transition-transform ${
              drawerOpen ? 'rotate-180' : ''
            }`}
          />
        </button>
      </div>
    </div>
  );
};
