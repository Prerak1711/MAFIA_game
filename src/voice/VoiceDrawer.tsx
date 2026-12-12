import React, { useEffect } from 'react';
import {
  AlertTriangle,
  HeadphoneOff,
  Headphones,
  Lock,
  Mic,
  MicOff,
  Music,
  Radio,
  RefreshCw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { PlayerAvatar } from '../components/Avatars';
import { useVoice } from './VoiceProvider';

/**
 * Expandable Noir Voice Chat Drawer:
 * - Desktop: Crisp anchored lower-left card clearing 3D Lobby & 3D Night Plaza HUDs.
 * - Mobile (<640px): Thumb-reachable bottom sheet with safe-area padding.
 * - Strictly avoids backdrop-blur over WebGL canvases.
 */
export const VoiceDrawer: React.FC = () => {
  const {
    status,
    channelKind,
    theme,
    isMicMuted,
    isDeafened,
    isPttActive,
    audioPlaybackBlocked,
    participants,
    error,
    settings,
    isOnlineAuthenticated,
    drawerOpen,
    setDrawerOpen,
    toggleMic,
    setPttPressed,
    toggleDeafen,
    setVolume,
    setInputMode,
    setAutoDuckMusic,
    toggleLocalParticipantMute,
    unlockAudioPlayback,
    retryConnection,
  } = useVoice();

  // Close drawer on Escape
  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen, setDrawerOpen]);

  if (!drawerOpen) return null;

  const isConnected = status === 'connected';
  const isSilent = status === 'silent' || channelKind === 'none';

  const statusText = (() => {
    switch (status) {
      case 'connected':
        return 'Live WebRTC';
      case 'connecting':
        return 'Connecting…';
      case 'reconnecting':
        return 'Reconnecting…';
      case 'silent':
        return 'Phase Silenced';
      case 'unavailable':
        return isOnlineAuthenticated ? 'Server Voice Off' : 'Offline Solo Mode';
      case 'error':
        return 'Disconnected';
      default:
        return 'Standby';
    }
  })();

  const isOfflineSolo = status === 'unavailable' && !isOnlineAuthenticated;
  const displayTitle = isOfflineSolo
    ? 'Voice Chat'
    : status === 'unavailable'
    ? 'Voice Disabled'
    : theme.title;
  const displayBadge = isOfflineSolo ? 'OFFLINE' : theme.badgeText;
  const displaySubtitle = isOfflineSolo
    ? 'Available in signed-in online multiplayer rooms'
    : status === 'unavailable'
    ? 'Live voice server is not configured for this match'
    : theme.subtitle;

  return (
    <>
      {/* Mobile Click-Away Scrim */}
      <div
        aria-hidden="true"
        onClick={() => setDrawerOpen(false)}
        className="sm:hidden fixed inset-0 z-[58] bg-black/60"
      />

      <section
        role="dialog"
        aria-label="Voice chat controls"
        data-testid="voice-drawer"
        className="fixed z-[59] inset-x-0 bottom-0 sm:inset-x-auto sm:left-5 sm:bottom-44 w-full sm:w-[356px] max-h-[76dvh] sm:max-h-[68vh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-[#0D1018] border-t sm:border border-white/15 shadow-[0_24px_60px_rgba(0,0,0,0.85)] overflow-hidden"
      >
        {/* Header */}
        <header className="px-4 py-3.5 border-b border-white/10 bg-[#111520] space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {theme.isPrivate ? (
                <Lock className="w-4 h-4 shrink-0" style={{ color: theme.accentHex }} />
              ) : (
                <Radio className="w-4 h-4 shrink-0" style={{ color: theme.accentHex }} />
              )}
              <h2 className="text-sm font-semibold text-[#F2F2F2] leading-tight">
                {displayTitle}
              </h2>
            </div>

            <button
              type="button"
              aria-label="Close voice chat panel"
              onClick={() => setDrawerOpen(false)}
              className="w-8 h-8 -mr-1 rounded-lg flex items-center justify-center shrink-0 text-[#A0A0AB] hover:text-[#F2F2F2] hover:bg-white/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span
              className="text-[10px] font-bold tracking-wider px-1.5 py-0.5 rounded bg-white/5 border border-white/10"
              style={{ color: theme.accentHex }}
            >
              {displayBadge}
            </span>
            <span className="text-[11px] font-medium text-[#A0A0AB]">{statusText}</span>
          </div>

          <p className="text-xs text-[#9CA3AF] leading-snug">{displaySubtitle}</p>
        </header>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          {/* Audio Playback Blocked Banner (iOS / Safari) */}
          {audioPlaybackBlocked && isConnected && (
            <button
              type="button"
              onClick={() => void unlockAudioPlayback()}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#2A2112] border border-[#D4AF37] text-xs font-semibold text-[#F1D98C] flex items-center justify-center gap-2 cursor-pointer hover:bg-[#362A16]"
            >
              <Volume2 className="w-4 h-4" />
              Tap to Enable Voice Audio
            </button>
          )}

          {/* Error / Reconnect Banner */}
          {error && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-[#261217] border border-[#E0243F]/60 text-xs text-[#F5D0D6] flex items-start gap-2.5"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 text-[#E0243F] mt-0.5" />
              <div className="flex-1 space-y-2">
                <p>{error.message}</p>
                <button
                  type="button"
                  onClick={retryConnection}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#E0243F]/20 border border-[#E0243F]/50 text-[#F2F2F2] font-semibold hover:bg-[#E0243F]/30 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Retry Voice
                </button>
              </div>
            </div>
          )}

          {/* Primary Controls: Mic & Speaker/Deafen */}
          <div className="grid grid-cols-2 gap-2.5">
            {settings.inputMode === 'ptt' ? (
              <button
                type="button"
                disabled={!isConnected}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                  void setPttPressed(true);
                }}
                onPointerUp={() => void setPttPressed(false)}
                onPointerCancel={() => void setPttPressed(false)}
                className={`h-11 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 select-none touch-none transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                  isPttActive
                    ? 'bg-[#D4AF37] text-[#0B0E16] border-[#D4AF37]'
                    : 'bg-[#171B26] text-[#F2F2F2] border-white/10 hover:bg-[#1E2331]'
                }`}
              >
                <Radio className="w-4 h-4" />
                {isPttActive ? 'Transmitting…' : 'Hold to Talk [V]'}
              </button>
            ) : (
              <button
                type="button"
                disabled={!isConnected}
                onClick={() => void toggleMic()}
                className={`h-11 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                  isConnected && !isMicMuted
                    ? 'bg-[#D4AF37] text-[#0B0E16] border-[#D4AF37]'
                    : 'bg-[#171B26] text-[#F2F2F2] border-white/10 hover:bg-[#1E2331]'
                }`}
              >
                {isConnected && !isMicMuted ? (
                  <>
                    <Mic className="w-4 h-4" />
                    Mic Live
                  </>
                ) : (
                  <>
                    <MicOff className="w-4 h-4" />
                    Mic Muted
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => void toggleDeafen()}
              className={`h-11 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                isDeafened
                  ? 'bg-[#2A151B] text-[#FCA5A5] border-[#E0243F]/60'
                  : 'bg-[#171B26] text-[#F2F2F2] border-white/10 hover:bg-[#1E2331]'
              }`}
            >
              {isDeafened ? (
                <>
                  <HeadphoneOff className="w-4 h-4" />
                  Deafened
                </>
              ) : (
                <>
                  <Headphones className="w-4 h-4" />
                  Audio On
                </>
              )}
            </button>
          </div>

          {/* Input Mode + Auto-Duck Controls */}
          <div className="p-3 rounded-xl bg-[#131722] border border-white/10 space-y-3">
            {/* Input Mode Segmented Switch */}
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-[#C5C8D4] font-medium">Mic Mode</span>
              <div className="inline-flex rounded-lg bg-[#0B0E16] p-0.5 border border-white/10">
                <button
                  type="button"
                  onClick={() => void setInputMode('toggle')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                    settings.inputMode === 'toggle'
                      ? 'bg-[#22283A] text-[#F1D98C]'
                      : 'text-[#8C91A1] hover:text-[#F2F2F2]'
                  }`}
                >
                  Toggle
                </button>
                <button
                  type="button"
                  onClick={() => void setInputMode('ptt')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                    settings.inputMode === 'ptt'
                      ? 'bg-[#22283A] text-[#F1D98C]'
                      : 'text-[#8C91A1] hover:text-[#F2F2F2]'
                  }`}
                >
                  Push-to-Talk
                </button>
              </div>
            </div>

            {/* Master Voice Volume Slider */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="voice-volume-slider" className="text-[#C5C8D4] font-medium flex items-center gap-1.5">
                  <Volume2 className="w-3.5 h-3.5 text-[#D4AF37]" />
                  Voice Volume
                </label>
                <span className="text-[#A0A0AB] tabular-nums">
                  {isDeafened ? '0%' : `${Math.round(settings.volume * 100)}%`}
                </span>
              </div>
              <input
                id="voice-volume-slider"
                type="range"
                min={0}
                max={100}
                value={isDeafened ? 0 : Math.round(settings.volume * 100)}
                onChange={(e) => {
                  const pct = Number(e.target.value) / 100;
                  setVolume(pct);
                }}
                className="w-full accent-[#D4AF37] cursor-pointer"
              />
            </div>

            {/* Auto-Duck Background Music Toggle */}
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/5">
              <span className="text-xs text-[#C5C8D4] font-medium flex items-center gap-1.5">
                <Music className="w-3.5 h-3.5 text-[#D4AF37]" />
                Duck music while speaking
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={settings.autoDuckMusic}
                aria-label="Duck background music while players speak"
                onClick={() => setAutoDuckMusic(!settings.autoDuckMusic)}
                className={`w-10 h-6 rounded-full p-0.5 transition-colors cursor-pointer ${
                  settings.autoDuckMusic ? 'bg-[#D4AF37]' : 'bg-[#262B3A]'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-[#0B0E16] transition-transform ${
                    settings.autoDuckMusic ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Channel Participants List (strictly scoped to authorized channel members) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#8C91A1]">
                Channel Participants
              </h3>
              <span className="text-[11px] text-[#8C91A1] tabular-nums">
                {isConnected ? participants.length : 0}
              </span>
            </div>

            {status === 'unavailable' ? (
              <div className="p-3 rounded-xl bg-[#131722] border border-white/10 text-xs text-[#A0A0AB] leading-relaxed">
                {isOnlineAuthenticated
                  ? 'Live voice chat is not configured on this server yet. Add LiveKit Cloud credentials on the backend to enable real-time voice.'
                  : 'Sign in with Google and join an online multiplayer room to use real-time voice chat. Offline solo bot matches run locally.'}
              </div>
            ) : isSilent ? (
              <div className="p-3 rounded-xl bg-[#131722] border border-white/10 text-xs text-[#A0A0AB] leading-relaxed">
                Voice channels are silenced during this phase to protect secret roles and match integrity. Your mic will start muted when voice reopens.
              </div>
            ) : participants.length === 0 ? (
              <div className="p-3 rounded-xl bg-[#131722] border border-white/10 text-xs text-[#A0A0AB]">
                Waiting for players to connect to {theme.title}…
              </div>
            ) : (
              <ul className="space-y-1.5">
                {participants.map((p) => (
                  <li
                    key={p.uid}
                    className={`flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl border transition-colors ${
                      p.isSpeaking
                        ? 'bg-[#191D2B] border-[#D4AF37]/60'
                        : 'bg-[#131722] border-white/5'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`rounded-full p-0.5 transition-shadow ${
                          p.isSpeaking
                            ? 'ring-2 ring-[#D4AF37] shadow-[0_0_12px_rgba(212,175,55,0.45)]'
                            : ''
                        }`}
                      >
                        <PlayerAvatar
                          avatarId={p.avatarId}
                          username={p.username}
                          size="sm"
                          isAlive={channelKind !== 'dead'}
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#F2F2F2] truncate">
                          {p.username}
                          {p.isLocal ? ' (You)' : ''}
                        </p>
                        <p className="text-[10px] text-[#9CA3AF]">
                          {p.isSpeaking
                            ? 'Speaking'
                            : p.isMicMuted
                            ? 'Muted'
                            : 'Listening'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {p.isSpeaking && (
                        <span
                          aria-label="Speaking"
                          className="flex items-end gap-0.5 h-3.5 px-1"
                        >
                          <span className="w-0.5 h-2 bg-[#D4AF37] animate-pulse rounded-full" />
                          <span className="w-0.5 h-3.5 bg-[#D4AF37] animate-pulse rounded-full" />
                          <span className="w-0.5 h-2.5 bg-[#D4AF37] animate-pulse rounded-full" />
                        </span>
                      )}
                      {p.isMicMuted ? (
                        <MicOff className="w-3.5 h-3.5 text-[#71717A]" />
                      ) : (
                        <Mic className="w-3.5 h-3.5 text-[#3FB950]" />
                      )}
                      {!p.isLocal && (
                        <button
                          type="button"
                          aria-label={
                            p.isLocallyMuted
                              ? `Unmute ${p.username} for yourself`
                              : `Mute ${p.username} for yourself`
                          }
                          onClick={() => toggleLocalParticipantMute(p.uid)}
                          className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                            p.isLocallyMuted
                              ? 'bg-[#2A151B] text-[#E0243F]'
                              : 'text-[#8C91A1] hover:text-[#F2F2F2] hover:bg-white/10'
                          }`}
                        >
                          {p.isLocallyMuted ? (
                            <VolumeX className="w-3.5 h-3.5" />
                          ) : (
                            <Volume2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>
    </>
  );
};
