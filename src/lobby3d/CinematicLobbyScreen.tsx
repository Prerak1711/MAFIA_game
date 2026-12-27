import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Box,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Crown,
  Globe,
  LayoutGrid,
  Lock,
  LogOut,
  Play,
  Plus,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  UserMinus,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  RoleConfig,
  Room,
  RoomMember,
  RoomSettings,
  RoomVisibility,
  TimerPreset,
} from '../shared/types';
import { getDefaultRoleConfig, validateRoleConfig } from '../shared/roleConfig';
import { PlayerAvatar } from '../components/Avatars';
import { ActionButton } from '../components/DesignSystem';
import { RoleConfigPanel } from '../components/RoleConfigPanel';
import { audioEngine } from '../services/audio';
import { useVoice } from '../voice/VoiceProvider';
import { detectWebGLSupport } from './proceduralTextures';
import { LobbyScene3D } from './LobbyScene3D';

export interface CinematicLobbyProps {
  room: Room;
  members: RoomMember[];
  currentUserId: string;
  onToggleReady: (ready: boolean) => Promise<void>;
  onKick: (targetUserId: string) => Promise<void>;
  onAddBots: (count: number) => Promise<void>;
  onUpdateSettings: (patch: Partial<RoomSettings>) => Promise<void>;
  onUpdateVisibility: (visibility: RoomVisibility) => Promise<void>;
  onStartGame: () => Promise<void>;
  onLeaveRoom: () => Promise<void>;
  onNotify: (msg: string) => void;
}

type DockDrawer = 'none' | 'roster' | 'settings';

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handler = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener?.('change', handler);
    return () => mq.removeEventListener?.('change', handler);
  }, []);

  return reduced;
}

export const CinematicLobbyScreen: React.FC<CinematicLobbyProps> = ({
  room,
  members,
  currentUserId,
  onToggleReady,
  onKick,
  onAddBots,
  onUpdateSettings,
  onUpdateVisibility,
  onStartGame,
  onLeaveRoom,
  onNotify,
}) => {
  const webgl = useMemo(() => detectWebGLSupport(), []);
  const reducedMotion = usePrefersReducedMotion();
  const { isUserSpeaking } = useVoice();

  const [use2DFallback, setUse2DFallback] = useState(!webgl.supported);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [activeDrawer, setActiveDrawer] = useState<DockDrawer>('none');
  const [hoveredMemberId, setHoveredMemberId] = useState<string | null>(null);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);

  const [copied, setCopied] = useState(false);
  const [starting, setStarting] = useState(false);
  const [addingBots, setAddingBots] = useState(false);
  const [updatingRoleConfig, setUpdatingRoleConfig] = useState(false);
  const [updatingJester, setUpdatingJester] = useState(false);
  const [updatingVisibility, setUpdatingVisibility] = useState(false);
  const [togglingReady, setTogglingReady] = useState(false);
  const jesterEnabled = Boolean(room.settings.enabled_roles?.jester);

  const isHost = room.host_user_id === currentUserId;
  const visibility: RoomVisibility = room.visibility === 'public' ? 'public' : 'private';
  const me = members.find((m) => m.user_id === currentUserId);
  const nonHostMembers = members.filter((m) => m.user_id !== room.host_user_id);
  const allNonHostReady = nonHostMembers.every((m) => m.is_ready);
  const readyCount = members.filter((m) => m.is_ready || m.user_id === room.host_user_id).length;

  const activeRoleConfig: RoleConfig = useMemo(
    () => room.settings.role_config ?? getDefaultRoleConfig(members.length),
    [room.settings.role_config, members.length],
  );
  const roleValidation = useMemo(
    () => validateRoleConfig(members.length, activeRoleConfig),
    [members.length, activeRoleConfig],
  );

  const canStart =
    isHost &&
    members.length >= 5 &&
    members.length <= 15 &&
    allNonHostReady &&
    roleValidation.valid;
  const fillNeeded = Math.max(0, 5 - members.length);

  const selectedMember = useMemo(
    () => members.find((m) => m.user_id === selectedMemberId) ?? null,
    [members, selectedMemberId]
  );

  // Clear selection if selected member leaves the room
  useEffect(() => {
    if (selectedMemberId && !members.some((m) => m.user_id === selectedMemberId)) {
      setSelectedMemberId(null);
    }
  }, [members, selectedMemberId]);

  // Keyboard shortcut: 'H' toggles Cinema Mode (hide/show bottom HUD), 'Escape' closes drawers
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.key === 'Escape') {
        setActiveDrawer('none');
        setSelectedMemberId(null);
      } else if ((e.key === 'h' || e.key === 'H') && !e.metaKey && !e.ctrlKey && !e.altKey) {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const copyCode = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopied(true);
      audioEngine.play('click');
      onNotify(`Room code ${room.code} copied.`);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      onNotify(`Room code: ${room.code}`);
    }
  }, [room.code, onNotify]);

  const shareInvite = useCallback(async () => {
    const url = `${window.location.origin}${window.location.pathname}?join=${room.code}`;
    audioEngine.play('click');
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Join my Mafia Table',
          text: `Enter Mafia room ${room.code}`,
          url,
        });
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      onNotify('Invite link copied to clipboard.');
    } catch {
      onNotify(`Share code ${room.code}`);
    }
  }, [room.code, onNotify]);

  const handleStartGame = useCallback(async () => {
    if (!canStart || starting) return;
    setStarting(true);
    setActiveDrawer('none');
    setSelectedMemberId(null);
    audioEngine.play('flip');
    try {
      // Brief cinematic camera push-in beat before server transition on hardware GPUs
      if (!reducedMotion && !use2DFallback && !webgl.isSoftwareGl) {
        await new Promise((resolve) => window.setTimeout(resolve, 680));
      }
      await onStartGame();
    } finally {
      setStarting(false);
    }
  }, [canStart, starting, reducedMotion, use2DFallback, webgl.isSoftwareGl, onStartGame]);

  const handleToggleReady = useCallback(async () => {
    if (togglingReady) return;
    setTogglingReady(true);
    audioEngine.play('click');
    try {
      await onToggleReady(!me?.is_ready);
    } finally {
      setTogglingReady(false);
    }
  }, [togglingReady, me?.is_ready, onToggleReady]);

  const handleAddBots = useCallback(
    async (count: number) => {
      setAddingBots(true);
      audioEngine.play('click');
      try {
        await onAddBots(count);
      } finally {
        setAddingBots(false);
      }
    },
    [onAddBots]
  );

  const handleSelectMember = useCallback((userId: string) => {
    audioEngine.play('click');
    setSelectedMemberId((prev) => (prev === userId ? null : userId));
  }, []);

  const handleUpdateRoleConfig = useCallback(
    async (nextConfig: RoleConfig) => {
      setUpdatingRoleConfig(true);
      audioEngine.play('click');
      try {
        await onUpdateSettings({ role_config: nextConfig });
      } finally {
        setUpdatingRoleConfig(false);
      }
    },
    [onUpdateSettings],
  );

  const startStatusText =
    members.length < 5
      ? `${5 - members.length} more ${5 - members.length === 1 ? 'player' : 'players'} needed`
      : !roleValidation.valid
      ? roleValidation.errors[0]
      : !allNonHostReady
      ? 'Waiting for players to ready up'
      : 'All players ready';

  return (
    <div
      className="relative w-full h-[100dvh] overflow-hidden bg-[#090A0F] select-none"
      data-testid="cinematic-lobby-root"
      data-render-mode={use2DFallback ? '2d' : '3d'}
    >
      {/* =====================================================================
          1. FULL-VIEWPORT 3D MAFIA PARLOR (OR GRACEFUL 2D NOIR FALLBACK)
         ===================================================================== */}
      {!use2DFallback ? (
        <div className="absolute inset-0 z-0">
          <LobbyScene3D
            members={members}
            hostUserId={room.host_user_id}
            currentUserId={currentUserId}
            hoveredMemberId={hoveredMemberId}
            selectedMemberId={selectedMemberId}
            isSoftwareGl={webgl.isSoftwareGl}
            reducedMotion={reducedMotion}
            isLaunching={starting && !webgl.isSoftwareGl}
            onHoverMember={setHoveredMemberId}
            onSelectMember={handleSelectMember}
            onWebGLFailure={() => setUse2DFallback(true)}
          />
        </div>
      ) : (
        /* Graceful 2D Noir Parlor Fallback when WebGL is unavailable or user switches to 2D */
        <div
          className="absolute inset-0 z-0 overflow-y-auto pt-24 pb-36 px-4 sm:px-8"
          style={{
            background:
              'radial-gradient(ellipse at 50% 24%, rgba(62, 34, 22, 0.45) 0%, rgba(14, 14, 18, 0.96) 62%, #090A0F 100%)',
          }}
        >
          <div className="max-w-4xl mx-auto space-y-5">
            <div className="text-center space-y-1">
              <h2 className="font-display text-2xl font-bold text-[#F2F2F2]">
                Syndicate Parlor Table
              </h2>
              <p className="text-xs text-[#A0A0AB]">
                Classic 2D parlor view · All multiplayer & host controls active
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {members.map((m) => {
                const memberIsHost = m.user_id === room.host_user_id;
                const isMe = m.user_id === currentUserId;
                const speaking = isUserSpeaking(m.user_id);
                return (
                  <div
                    key={m.user_id}
                    className={`flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#15151C] border transition-colors ${
                      speaking ? 'border-[#D4AF37] shadow-[0_0_16px_rgba(212,175,55,0.25)]' : 'border-[#2C2C38]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={speaking ? 'rounded-full ring-2 ring-[#D4AF37]' : ''}>
                        <PlayerAvatar
                          avatarId={m.avatar_id}
                          username={m.username}
                          size="sm"
                          isHost={memberIsHost}
                          isConnected={m.is_connected}
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#F2F2F2] truncate">
                          {m.username}
                          {isMe ? ' (You)' : ''}
                        </p>
                        <p className="text-xs text-[#A0A0AB]">
                          {speaking
                            ? 'Speaking'
                            : memberIsHost
                            ? 'Host · Ready'
                            : m.is_bot
                            ? 'Bot · Ready'
                            : m.is_ready
                            ? 'Ready'
                            : 'Waiting'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {(m.is_ready || memberIsHost) && (
                        <ShieldCheck className="w-4 h-4 text-[#3FB950]" />
                      )}
                      {isHost && !memberIsHost && (
                        <button
                          type="button"
                          aria-label={`Kick ${m.username}`}
                          onClick={() => onKick(m.user_id)}
                          className="w-8 h-8 rounded-lg hover:bg-[#7A0C1E]/50 text-[#A0A0AB] hover:text-[#F85149] flex items-center justify-center cursor-pointer"
                        >
                          <UserMinus className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Subtle Noir Edge Vignette (Pointer-Events None so 3D Drag & Hover Stay 100% Responsive) */}
      <div
        className="pointer-events-none absolute inset-0 z-10"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(0,0,0,0) 56%, rgba(6,6,10,0.68) 100%)',
        }}
      />

      {/* =====================================================================
          2. TOP HUD BAR (Prominent Room Code, Copy, Invite, Count & Leave)
             Reserves right space so persistent AudioControl never collides.
         ===================================================================== */}
      <header className="pointer-events-none fixed top-0 left-0 right-0 z-20 px-3.5 sm:px-5 pt-3.5 sm:pt-4">
        <div className="flex items-start justify-between gap-3 pr-[7.5rem] sm:pr-[10.25rem]">
          {/* Left: Room Code + Actions + Unboxed Player Count Metadata */}
          <div
            className="pointer-events-auto rounded-2xl border border-[#2C2C38] px-3.5 py-2.5 sm:px-4 sm:py-3 shadow-xl max-w-full"
            style={{ backgroundColor: 'rgba(15, 15, 21, 0.90)' }}
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <div className="flex items-baseline gap-2.5">
                <span className="text-[11px] font-medium text-[#D4AF37] whitespace-nowrap">
                  Room
                </span>
                <h1
                  className="font-timer text-xl sm:text-2xl tracking-[0.2em] font-semibold text-[#F2F2F2] leading-none"
                  data-testid="lobby-room-code"
                >
                  {room.code}
                </h1>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={copyCode}
                  aria-label="Copy room code"
                  className="h-8 px-2.5 rounded-lg bg-[#1F1F28] hover:bg-[#2B2B38] border border-[#323240] text-xs font-medium text-[#F1D98C] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy Code'}</span>
                </button>
                <button
                  type="button"
                  onClick={shareInvite}
                  aria-label="Invite friends"
                  className="h-8 px-2.5 rounded-lg bg-[#1F1F28] hover:bg-[#2B2B38] border border-[#323240] text-xs font-medium text-[#F2F2F2] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span className="hidden xs:inline sm:inline">Invite</span>
                </button>
              </div>
            </div>

            {/* Clean Unboxed Metadata Line (Zero Static Pills) */}
            <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs text-[#A0A0AB] tabular-nums">
              <span
                data-testid="lobby-room-visibility"
                className={`inline-flex items-center gap-1 font-medium ${
                  visibility === 'public' ? 'text-[#3FB950]' : 'text-[#D4AF37]'
                }`}
              >
                {visibility === 'public' ? (
                  <Globe className="w-3.5 h-3.5" />
                ) : (
                  <Lock className="w-3.5 h-3.5" />
                )}
                {visibility === 'public' ? 'Public' : 'Private'}
              </span>
              <span aria-hidden="true">·</span>
              <span data-testid="lobby-player-count" className="text-[#F2F2F2] font-medium">
                {members.length} / 15 Seated
              </span>
              <span aria-hidden="true">·</span>
              <span>{readyCount} Ready</span>
              <span aria-hidden="true" className="hidden sm:inline">·</span>
              <span className="hidden sm:inline">
                {room.settings.timer_preset.charAt(0).toUpperCase() +
                  room.settings.timer_preset.slice(1)}{' '}
                Pace
              </span>
            </div>
          </div>

          {/* Right (Left of AudioControl): 2D/3D Switch + Leave Room */}
          <div className="pointer-events-auto flex items-center gap-2 shrink-0">
            {webgl.supported && (
              <button
                type="button"
                onClick={() => {
                  audioEngine.play('click');
                  setUse2DFallback((prev) => !prev);
                }}
                aria-label={use2DFallback ? 'Switch to 3D parlor view' : 'Switch to 2D parlor view'}
                title={use2DFallback ? 'Switch to 3D Parlor' : 'Switch to 2D View'}
                className="h-10 px-3 rounded-xl border border-[#2C2C38] text-xs font-medium text-[#D6D6DF] hover:text-[#F1D98C] hover:border-[#D4AF37]/50 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                style={{ backgroundColor: 'rgba(18, 18, 25, 0.90)' }}
              >
                {use2DFallback ? <Box className="w-4 h-4" /> : <LayoutGrid className="w-4 h-4" />}
                <span className="hidden md:inline">{use2DFallback ? '3D Parlor' : '2D View'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onLeaveRoom}
              aria-label="Leave room"
              className="h-10 px-3 rounded-xl border border-[#2C2C38] text-xs font-medium text-[#D6D6DF] hover:text-[#F85149] hover:border-[#F85149]/50 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              style={{ backgroundColor: 'rgba(18, 18, 25, 0.90)' }}
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">Leave Room</span>
            </button>
          </div>
        </div>
      </header>

      {/* =====================================================================
          3. SELECTED 3D SEAT INSPECTOR POPOVER (Optional, Right Above Dock)
         ===================================================================== */}
      {selectedMember && !dockCollapsed && activeDrawer === 'none' && (
        <div
          className="fixed bottom-28 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-2rem)] max-w-xs rounded-2xl border border-[#D4AF37]/50 p-3.5 shadow-2xl animate-fade-slide"
          style={{ backgroundColor: 'rgba(18, 18, 25, 0.94)' }}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <PlayerAvatar
                avatarId={selectedMember.avatar_id}
                username={selectedMember.username}
                size="sm"
                isHost={selectedMember.user_id === room.host_user_id}
                isConnected={selectedMember.is_connected}
              />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#F2F2F2] truncate">
                  {selectedMember.username}
                  {selectedMember.user_id === currentUserId ? ' (You)' : ''}
                </p>
                <p className="text-xs text-[#A0A0AB]">
                  {selectedMember.user_id === room.host_user_id
                    ? 'Room Host · Ready'
                    : selectedMember.is_bot
                    ? 'Syndicate Bot · Ready'
                    : !selectedMember.is_connected
                    ? 'Disconnected'
                    : selectedMember.is_ready
                    ? 'Ready for deal'
                    : 'Waiting to ready up'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {isHost && selectedMember.user_id !== room.host_user_id && (
                <button
                  type="button"
                  aria-label={`Kick ${selectedMember.username}`}
                  onClick={async () => {
                    await onKick(selectedMember.user_id);
                    setSelectedMemberId(null);
                  }}
                  className="h-8 px-2.5 rounded-lg bg-[#2C1217] hover:bg-[#4A1722] border border-[#7A0C1E] text-xs font-medium text-[#F85149] inline-flex items-center gap-1 cursor-pointer"
                >
                  <UserMinus className="w-3.5 h-3.5" />
                  Kick
                </button>
              )}
              <button
                type="button"
                aria-label="Close seat details"
                onClick={() => setSelectedMemberId(null)}
                className="w-8 h-8 rounded-lg text-[#A0A0AB] hover:text-[#F2F2F2] hover:bg-[#242430] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          4. COLLAPSIBLE BOTTOM CONTROL DOCK (Zero Side-Panel Viewport Occlusion)
         ===================================================================== */}
      <div className="pointer-events-none fixed bottom-0 left-0 right-0 z-30 flex flex-col items-center px-3 pb-3.5 sm:pb-5">
        {/* Slide-Up Expandable Drawer (Roster or Host Table Settings) */}
        {!dockCollapsed && activeDrawer !== 'none' && (
          <div
            role="dialog"
            aria-label={activeDrawer === 'roster' ? 'Seated players roster' : 'Table settings'}
            className="pointer-events-auto mb-2.5 w-full max-w-[38rem] max-h-[56vh] sm:max-h-[64vh] flex flex-col overflow-hidden rounded-2xl border border-[#2F2F3D] shadow-2xl animate-fade-slide"
            style={{ backgroundColor: 'rgba(17, 17, 23, 0.96)' }}
          >
            <div className="shrink-0 flex items-center justify-between px-4 py-3 border-b border-[#262632]">
              <h2 className="font-display text-base font-bold text-[#F2F2F2] inline-flex items-center gap-2">
                {activeDrawer === 'roster' ? (
                  <>
                    <Users className="w-4 h-4 text-[#D4AF37]" />
                    Seated Players ({members.length} / 15)
                  </>
                ) : (
                  <>
                    <SlidersHorizontal className="w-4 h-4 text-[#D4AF37]" />
                    Table Settings & Bots
                  </>
                )}
              </h2>
              <button
                type="button"
                aria-label="Close panel"
                onClick={() => setActiveDrawer('none')}
                className="w-8 h-8 rounded-lg text-[#A0A0AB] hover:text-[#F2F2F2] hover:bg-[#242430] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4">
            {activeDrawer === 'roster' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {members.map((m) => {
                  const memberIsHost = m.user_id === room.host_user_id;
                  const isMe = m.user_id === currentUserId;
                  const speaking = isUserSpeaking(m.user_id);
                  return (
                    <div
                      key={m.user_id}
                      className={`flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-[#1D1D26] border transition-colors ${
                        speaking ? 'border-[#D4AF37]' : 'border-[#2C2C38]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedMemberId(m.user_id);
                          setActiveDrawer('none');
                        }}
                        className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer flex-1"
                      >
                        <div className={speaking ? 'rounded-full ring-2 ring-[#D4AF37]' : ''}>
                          <PlayerAvatar
                            avatarId={m.avatar_id}
                            username={m.username}
                            size="sm"
                            isHost={memberIsHost}
                            isConnected={m.is_connected}
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#F2F2F2] truncate">
                            {m.username}
                            {isMe ? ' (You)' : ''}
                          </p>
                          <p className="text-[11px] text-[#A0A0AB] inline-flex items-center gap-1">
                            {!m.is_connected && !m.is_bot ? (
                              <>
                                <WifiOff className="w-3 h-3 text-[#F85149]" />
                                <span className="text-[#F85149]">Offline</span>
                              </>
                            ) : memberIsHost ? (
                              <>
                                <Crown className="w-3 h-3 text-[#F1D98C]" />
                                <span className="text-[#F1D98C]">Host</span>
                              </>
                            ) : m.is_bot ? (
                              'Bot · Ready'
                            ) : m.is_ready ? (
                              'Ready'
                            ) : (
                              'Waiting'
                            )}
                          </p>
                        </div>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {(m.is_ready || memberIsHost) && (
                          <ShieldCheck className="w-4 h-4 text-[#3FB950]" aria-label="Ready" />
                        )}
                        {isHost && !memberIsHost && (
                          <button
                            type="button"
                            aria-label={`Kick ${m.username}`}
                            onClick={() => onKick(m.user_id)}
                            className="w-8 h-8 rounded-lg hover:bg-[#7A0C1E]/50 text-[#A0A0AB] hover:text-[#F85149] flex items-center justify-center cursor-pointer transition-colors"
                          >
                            <UserMinus className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-4">
                <div className="space-y-2 pb-3 border-b border-[#252531]">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#D6D6DF] font-medium">Room Visibility</span>
                    {!isHost && (
                      <span className="text-[#8D8D99]">
                        {visibility === 'public' ? 'Public (Host controlled)' : 'Private (Host controlled)'}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1 p-1 bg-[#0E0E13] rounded-xl border border-[#252531]">
                    {(['private', 'public'] as RoomVisibility[]).map((option) => {
                      const active = visibility === option;
                      return (
                        <button
                          key={option}
                          type="button"
                          disabled={!isHost || room.status !== 'lobby' || starting || updatingVisibility}
                          aria-pressed={active}
                          onClick={async () => {
                            if (active) return;
                            setUpdatingVisibility(true);
                            try {
                              await onUpdateVisibility(option);
                            } finally {
                              setUpdatingVisibility(false);
                            }
                          }}
                          className={`flex-1 py-2 text-xs font-medium rounded-lg inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:cursor-default ${
                            active
                              ? option === 'public'
                                ? 'bg-[#1D3528] text-[#7EE787]'
                                : 'bg-[#2E2414] text-[#F1D98C]'
                              : 'text-[#A0A0AB] hover:text-[#F2F2F2]'
                          }`}
                        >
                          {option === 'public' ? (
                            <Globe className="w-3.5 h-3.5" />
                          ) : (
                            <Lock className="w-3.5 h-3.5" />
                          )}
                          <span className="capitalize">{option}</span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-[#8D8D99]">
                    {visibility === 'public'
                      ? 'Visible in Available Rooms. Anyone signed in can join.'
                      : 'Hidden from Available Rooms. Invite code required.'}
                  </p>
                </div>

                <RoleConfigPanel
                  totalPlayers={members.length}
                  roleConfig={activeRoleConfig}
                  isHost={isHost}
                  isLocked={room.status !== 'lobby' || starting}
                  updating={updatingRoleConfig}
                  onChange={handleUpdateRoleConfig}
                />

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#D6D6DF] font-medium">Phase Timer Pace</span>
                    {!isHost && <span className="text-[#8D8D99]">Host controlled</span>}
                  </div>
                  <div className="flex items-center gap-1 p-1 bg-[#0E0E13] rounded-xl border border-[#252531]">
                    {(['fast', 'normal', 'slow'] as TimerPreset[]).map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        disabled={!isHost}
                        onClick={() => onUpdateSettings({ timer_preset: preset })}
                        className={`flex-1 py-2 text-xs font-medium rounded-lg capitalize transition-colors cursor-pointer disabled:cursor-default ${
                          room.settings.timer_preset === preset
                            ? 'bg-[#B3122B] text-[#F2F2F2]'
                            : 'text-[#A0A0AB] hover:text-[#F2F2F2]'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 py-2.5 border-t border-[#252531] text-xs">
                  <div className="space-y-0.5 min-w-0">
                    <div className="inline-flex items-center gap-1.5 text-[#D6D6DF] font-medium">
                      <Sparkles className="w-3.5 h-3.5 text-[#C084FC] shrink-0" />
                      <span>Enable Jester</span>
                    </div>
                    <p className="text-[11px] text-[#8D8D99]">
                      Independent role · replaces 1 Civilian slot. Wins only if voted out by day.
                    </p>
                  </div>
                  {isHost ? (
                    <button
                      type="button"
                      role="switch"
                      aria-checked={jesterEnabled}
                      aria-label="Enable Jester"
                      disabled={room.status !== 'lobby' || starting || updatingJester}
                      onClick={async () => {
                        setUpdatingJester(true);
                        audioEngine.play('click');
                        try {
                          await onUpdateSettings({
                            enabled_roles: {
                              bodyguard: Boolean(room.settings.enabled_roles?.bodyguard),
                              jester: !jesterEnabled,
                              serial_killer: Boolean(room.settings.enabled_roles?.serial_killer),
                            },
                          });
                        } finally {
                          setUpdatingJester(false);
                        }
                      }}
                      className={`px-3 py-1.5 rounded-lg border font-semibold cursor-pointer transition-colors shrink-0 disabled:opacity-50 disabled:cursor-default ${
                        jesterEnabled
                          ? 'bg-[#2B173D] border-[#A855F7]/70 text-[#E9D5FF] hover:bg-[#371E4F]'
                          : 'bg-[#1F1F28] border-[#323240] text-[#A0A0AB] hover:bg-[#2A2A36] hover:text-[#F2F2F2]'
                      }`}
                    >
                      {jesterEnabled ? 'On' : 'Off'}
                    </button>
                  ) : (
                    <span
                      className={`font-semibold shrink-0 ${
                        jesterEnabled ? 'text-[#C084FC]' : 'text-[#A0A0AB]'
                      }`}
                    >
                      {jesterEnabled ? 'On' : 'Off'}
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between py-2.5 border-y border-[#252531] text-xs">
                  <span className="text-[#D6D6DF]">Reveal role on elimination</span>
                  {isHost ? (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSettings({
                          reveal_role_on_death: !room.settings.reveal_role_on_death,
                        })
                      }
                      className="px-3 py-1.5 rounded-lg bg-[#1F1F28] border border-[#323240] text-[#F1D98C] font-semibold cursor-pointer hover:bg-[#2A2A36]"
                    >
                      {room.settings.reveal_role_on_death ? 'Enabled' : 'Hidden'}
                    </button>
                  ) : (
                    <span className="text-[#F2F2F2] font-medium">
                      {room.settings.reveal_role_on_death ? 'Enabled' : 'Hidden'}
                    </span>
                  )}
                </div>

                {isHost && members.length < 15 && (
                  <div className="space-y-2">
                    <p className="text-xs text-[#A0A0AB]">
                      Populate empty chairs with AI bots to start faster:
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {fillNeeded > 0 && (
                        <ActionButton
                          variant="secondary"
                          disabled={addingBots}
                          onClick={() => handleAddBots(fillNeeded)}
                          className="flex-1 min-w-[11rem]"
                        >
                          <Bot className="w-4 h-4" />
                          Fill to 5 Players (+{fillNeeded} Bots)
                        </ActionButton>
                      )}
                      <ActionButton
                        variant="ghost"
                        disabled={addingBots}
                        onClick={() => handleAddBots(1)}
                        className="flex-1 min-w-[9rem]"
                      >
                        <Plus className="w-4 h-4" />
                        Add 1 Bot Player
                      </ActionButton>
                    </div>
                  </div>
                )}
              </div>
            )}
            </div>
          </div>
        )}

        {/* Collapse / Expand Cinema Mode Handle */}
        <button
          type="button"
          onClick={() => {
            setDockCollapsed((prev) => !prev);
            setActiveDrawer('none');
          }}
          aria-expanded={!dockCollapsed}
          aria-label={dockCollapsed ? 'Show lobby controls' : 'Hide lobby controls'}
          className="pointer-events-auto mb-1.5 px-3 py-1 rounded-t-xl rounded-b-lg border border-[#2C2C38] text-[11px] font-medium text-[#A0A0AB] hover:text-[#F1D98C] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          style={{ backgroundColor: 'rgba(15, 15, 21, 0.88)' }}
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              Show Controls
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              Hide Controls
            </>
          )}
        </button>

        {/* Main Compact Horizontal Control Dock */}
        {!dockCollapsed && (
          <div
            className="pointer-events-auto w-full max-w-[52rem] rounded-2xl border border-[#2E2E3C] px-3 py-2.5 sm:px-4 sm:py-3 shadow-2xl"
            style={{ backgroundColor: 'rgba(15, 15, 21, 0.92)' }}
          >
            {isHost && members.length >= 5 && !roleValidation.valid && activeDrawer !== 'settings' && (
              <div
                role="alert"
                className="mb-2.5 flex items-center justify-between gap-2 rounded-xl bg-[#2B1218] border border-[#E0243F]/70 px-3 py-2 text-xs text-[#FFD7DC]"
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <AlertTriangle className="w-4 h-4 text-[#F85149] shrink-0" />
                  <span className="truncate">{roleValidation.errors[0]}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setActiveDrawer('settings')}
                  className="shrink-0 px-2.5 py-1 rounded-lg bg-[#B3122B] hover:bg-[#CE1936] text-[11px] font-semibold text-[#F2F2F2] cursor-pointer"
                >
                  Adjust Roles
                </button>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              {/* Left Utility Triggers: Roster & Table Settings */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setActiveDrawer((prev) => (prev === 'roster' ? 'none' : 'roster'))
                  }
                  aria-expanded={activeDrawer === 'roster'}
                  className={`h-10 px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    activeDrawer === 'roster'
                      ? 'bg-[#28151B] border-[#D4AF37]/60 text-[#F1D98C]'
                      : 'bg-[#1C1C25] border-[#2E2E3B] text-[#E2E2EA] hover:bg-[#252531]'
                  }`}
                >
                  <Users className="w-4 h-4 shrink-0" />
                  <span>Players</span>
                  <span className="text-[#A0A0AB] tabular-nums">{members.length}/15</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setActiveDrawer((prev) => (prev === 'settings' ? 'none' : 'settings'))
                  }
                  aria-expanded={activeDrawer === 'settings'}
                  className={`h-10 px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    activeDrawer === 'settings'
                      ? 'bg-[#28151B] border-[#D4AF37]/60 text-[#F1D98C]'
                      : 'bg-[#1C1C25] border-[#2E2E3B] text-[#E2E2EA] hover:bg-[#252531]'
                  }`}
                >
                  <SlidersHorizontal className="w-4 h-4 shrink-0" />
                  <span>{isHost ? 'Settings & Bots' : 'Settings'}</span>
                </button>

                {/* Quick Host Fill-Bots Shortcut when < 5 players */}
                {isHost && fillNeeded > 0 && (
                  <button
                    type="button"
                    disabled={addingBots}
                    onClick={() => handleAddBots(fillNeeded)}
                    className="hidden md:inline-flex h-10 px-3 rounded-xl border border-[#343444] bg-[#1F1F29] hover:bg-[#2A2A37] text-xs font-medium text-[#F1D98C] items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <Bot className="w-4 h-4 shrink-0" />
                    <span>Fill +{fillNeeded} Bots</span>
                  </button>
                )}
              </div>

              {/* Right Primary Action: Host Start Game OR Player Ready Toggle */}
              <div className="flex items-center gap-3 ml-auto">
                {isHost ? (
                  <>
                    <span className="hidden lg:inline text-xs text-[#A0A0AB] whitespace-nowrap">
                      {startStatusText}
                    </span>
                    <ActionButton
                      disabled={!canStart || starting}
                      onClick={handleStartGame}
                      className="h-10 px-5 text-xs sm:text-sm"
                    >
                      <Play className="w-4 h-4 shrink-0" />
                      <span>{starting ? 'Dealing Roles…' : 'Start Game'}</span>
                    </ActionButton>
                  </>
                ) : (
                  <ActionButton
                    variant={me?.is_ready ? 'secondary' : 'primary'}
                    disabled={togglingReady}
                    onClick={handleToggleReady}
                    className="h-10 px-5 text-xs sm:text-sm"
                  >
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span>{me?.is_ready ? 'Cancel Ready' : 'Mark Ready'}</span>
                  </ActionButton>
                )}
              </div>
            </div>

            {/* Subtle single-line interaction hint on desktop */}
            {!use2DFallback && (
              <p className="hidden sm:block text-[11px] text-[#7D7D8C] mt-2 text-center">
                Drag to inspect the room · Hover or click any seated player · Press H to hide controls
              </p>
            )}
          </div>
        )}
      </div>

      {/* =====================================================================
          5. CINEMATIC GAME-START CURTAIN OVERLAY
         ===================================================================== */}
      {starting && (
        <div
          className="fixed inset-0 z-40 flex flex-col items-center justify-center pointer-events-none transition-opacity duration-500"
          style={{
            background:
              'radial-gradient(circle at center, rgba(16, 10, 12, 0.68) 0%, rgba(6, 6, 9, 0.97) 75%)',
          }}
        >
          <p className="font-display text-2xl sm:text-3xl font-bold tracking-wider text-[#F1D98C]">
            Dealing Secret Roles…
          </p>
          <p className="text-xs text-[#C4C4D0] mt-2">
            The syndicate doors are locking
          </p>
        </div>
      )}
    </div>
  );
};
