import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Clock,
  Globe,
  KeyRound,
  Plus,
  RefreshCw,
  Timer,
  Users,
} from 'lucide-react';
import type { PublicRoomSummary } from '../shared/types';
import { mafiaApi } from '../services/api';
import { ActionButton } from '../components/DesignSystem';

const POLL_INTERVAL_MS = 5000;

interface BrowseRoomsScreenProps {
  refreshKey: number;
  onBack: () => void;
  onJoinPublicRoom: (roomId: string) => Promise<void>;
  onCreateRoom: () => void;
  onJoinByCode: () => void;
}

function formatRelativeAge(createdAtIso: string, nowMs: number): string {
  const createdMs = Date.parse(createdAtIso);
  if (!Number.isFinite(createdMs)) return 'Just now';
  const diffSec = Math.max(0, Math.floor((nowMs - createdMs) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  return `${diffHours}h ago`;
}

function formatExactTime(createdAtIso: string): string {
  const date = new Date(createdAtIso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export const BrowseRoomsScreen: React.FC<BrowseRoomsScreenProps> = ({
  refreshKey,
  onBack,
  onJoinPublicRoom,
  onCreateRoom,
  onJoinByCode,
}) => {
  const [rooms, setRooms] = useState<PublicRoomSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [joiningRoomId, setJoiningRoomId] = useState<string | null>(null);
  const [lastUpdatedMs, setLastUpdatedMs] = useState<number | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);

  const mountedRef = useRef(true);
  const inFlightRef = useRef(false);

  const fetchRooms = useCallback(async (mode: 'initial' | 'poll' | 'manual') => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    if (mode === 'initial') setLoading(true);
    else if (mode === 'manual') setRefreshing(true);

    try {
      const res = await mafiaApi.listPublicRooms();
      if (!mountedRef.current) return;
      setRooms(res.rooms);
      setError(null);
      const now = Date.now();
      setLastUpdatedMs(now);
      if (typeof res.server_time === 'number' && Number.isFinite(res.server_time)) {
        setServerOffsetMs(res.server_time - now);
      }
    } catch (err) {
      if (!mountedRef.current) return;
      setError(err instanceof Error ? err.message : 'Unable to load available rooms.');
    } finally {
      inFlightRef.current = false;
      if (mountedRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void fetchRooms('initial');
    const intervalId = window.setInterval(() => {
      void fetchRooms('poll');
    }, POLL_INTERVAL_MS);

    return () => {
      mountedRef.current = false;
      window.clearInterval(intervalId);
    };
  }, [fetchRooms]);

  useEffect(() => {
    if (refreshKey > 0) {
      void fetchRooms('manual');
    }
  }, [fetchRooms, refreshKey]);

  const handleJoin = async (roomId: string) => {
    setJoiningRoomId(roomId);
    try {
      await onJoinPublicRoom(roomId);
    } catch {
      // App displays error toast; immediately refresh list to remove stale/full rooms
      await fetchRooms('manual');
    } finally {
      if (mountedRef.current) {
        setJoiningRoomId(null);
      }
    }
  };

  const nowMs = Date.now() + serverOffsetMs;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-10 space-y-6 animate-fade-slide">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-4 pr-[7.5rem] sm:pr-[10.25rem]">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm text-[#A0A0AB] hover:text-[#F2F2F2] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Home
        </button>
      </div>

      {/* Heading */}
      <header className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-[#252530]">
        <div className="space-y-1.5">
          <p className="text-xs text-[#D4AF37] inline-flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5" />
            Live Public Discovery · Refreshes every 5s
            {lastUpdatedMs !== null && !error && (
              <span className="text-[#8D8D99] hidden sm:inline">
                · Updated{' '}
                {new Date(lastUpdatedMs).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })}
              </span>
            )}
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#F2F2F2]">
            Available Rooms
          </h1>
          <p className="text-sm text-[#A0A0AB]">
            Join an open public table instantly — no invite code required.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void fetchRooms('manual')}
            disabled={refreshing || loading}
            aria-label="Refresh available rooms"
            className="h-11 px-3.5 rounded-xl bg-[#17171C] hover:bg-[#1F1F28] border border-[#2C2C38] text-sm font-medium text-[#D6D6DF] hover:text-[#F2F2F2] inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <ActionButton variant="secondary" onClick={onJoinByCode}>
            <KeyRound className="w-4 h-4" />
            Join by Code
          </ActionButton>
          <ActionButton onClick={onCreateRoom}>
            <Plus className="w-4 h-4" />
            Host a Room
          </ActionButton>
        </div>
      </header>

      {/* Loading State */}
      {loading && (
        <div
          aria-busy="true"
          aria-label="Loading public rooms"
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
        >
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="bg-[#17171C] border border-[#282834] rounded-2xl p-5 space-y-4 animate-pulse"
            >
              <div className="flex items-center justify-between">
                <div className="h-4 w-24 rounded bg-[#242430]" />
                <div className="h-4 w-16 rounded bg-[#242430]" />
              </div>
              <div className="h-6 w-3/5 rounded bg-[#242430]" />
              <div className="h-2 w-full rounded bg-[#242430]" />
              <div className="grid grid-cols-2 gap-2">
                <div className="h-4 w-20 rounded bg-[#242430]" />
                <div className="h-4 w-20 rounded bg-[#242430]" />
              </div>
              <div className="h-10 w-full rounded-xl bg-[#242430]" />
            </div>
          ))}
        </div>
      )}

      {/* Error State */}
      {!loading && error && (
        <div
          role="alert"
          className="bg-[#17171C] border border-[#F85149]/50 rounded-2xl p-8 text-center space-y-4"
        >
          <div className="w-12 h-12 mx-auto rounded-xl bg-[#2A1217] border border-[#F85149]/40 flex items-center justify-center">
            <AlertCircle className="w-6 h-6 text-[#F85149]" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h2 className="font-display text-xl font-bold text-[#F2F2F2]">
              Could Not Load Rooms
            </h2>
            <p className="text-sm text-[#A0A0AB]">{error}</p>
          </div>
          <ActionButton variant="secondary" onClick={() => void fetchRooms('initial')}>
            <RefreshCw className="w-4 h-4" />
            Retry
          </ActionButton>
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && rooms.length === 0 && (
        <div className="bg-[#17171C] border border-[#282834] rounded-2xl p-10 text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-xl bg-[#1F1F28] border border-[#2E2E3B] flex items-center justify-center">
            <Globe className="w-6 h-6 text-[#D4AF37]" />
          </div>
          <div className="space-y-1.5 max-w-md mx-auto">
            <h2 className="font-display text-2xl font-bold text-[#F2F2F2]">
              No Public Rooms Open
            </h2>
            <p className="text-sm text-[#A0A0AB] leading-relaxed">
              Every public lobby is either full or already in progress. Open a new public table
              and let other players join you, or enter a private invite code.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <ActionButton onClick={onCreateRoom}>
              <Plus className="w-4 h-4" />
              Create Public Room
            </ActionButton>
            <ActionButton variant="secondary" onClick={onJoinByCode}>
              <KeyRound className="w-4 h-4" />
              Join by Code
            </ActionButton>
          </div>
        </div>
      )}

      {/* Room Cards Grid */}
      {!loading && !error && rooms.length > 0 && (
        <section
          aria-label="Open public rooms"
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
        >
          {rooms.map((room) => {
            const fillPercent = Math.min(
              100,
              Math.max(4, Math.round((room.player_count / room.max_players) * 100))
            );
            const isJoiningThis = joiningRoomId === room.id;
            const paceLabel =
              room.timer_preset.charAt(0).toUpperCase() + room.timer_preset.slice(1);

            return (
              <article
                key={room.id}
                data-testid="public-room-card"
                className="bg-[#17171C] border border-[#282834] hover:border-[#D4AF37]/50 rounded-2xl p-5 flex flex-col justify-between gap-5 transition-colors"
              >
                <div className="space-y-4">
                  {/* Status + Created Time */}
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 text-[#3FB950] font-medium">
                      <Globe className="w-3.5 h-3.5" />
                      Public Room
                    </span>
                    <span
                      title={formatExactTime(room.created_at)}
                      className="inline-flex items-center gap-1 text-[#A0A0AB] tabular-nums"
                    >
                      <Clock className="w-3.5 h-3.5" />
                      {formatRelativeAge(room.created_at, nowMs)}
                    </span>
                  </div>

                  {/* Host Username */}
                  <div className="min-w-0">
                    <p className="text-[11px] uppercase tracking-wider text-[#8D8D99]">Host</p>
                    <h2 className="font-display text-xl font-bold text-[#F2F2F2] truncate mt-0.5">
                      {room.host_username}
                    </h2>
                  </div>

                  {/* Seat Capacity Bar */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs tabular-nums">
                      <span className="inline-flex items-center gap-1.5 text-[#F2F2F2] font-semibold">
                        <Users className="w-3.5 h-3.5 text-[#D4AF37]" />
                        {room.player_count} / {room.max_players} Players
                      </span>
                      <span className="text-[#F1D98C] font-medium">
                        {room.available_seats}{' '}
                        {room.available_seats === 1 ? 'seat open' : 'seats open'}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-[#242430] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#B3122B] to-[#D4AF37] transition-all duration-300"
                        style={{ width: `${fillPercent}%` }}
                      />
                    </div>
                  </div>

                  {/* Timer Preset */}
                  <div className="flex items-center justify-between text-xs pt-2 border-t border-[#252530]">
                    <span className="inline-flex items-center gap-1.5 text-[#A0A0AB]">
                      <Timer className="w-3.5 h-3.5" />
                      Timer Preset
                    </span>
                    <span className="text-[#F2F2F2] font-semibold">{paceLabel}</span>
                  </div>
                </div>

                <ActionButton
                  fullWidth
                  disabled={joiningRoomId !== null}
                  onClick={() => void handleJoin(room.id)}
                >
                  {isJoiningThis ? 'Joining Room…' : 'Join Room'}
                </ActionButton>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
};
