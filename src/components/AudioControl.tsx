import React, { useEffect, useRef, useState } from 'react';
import { Music, SlidersHorizontal, Volume2, VolumeX } from 'lucide-react';
import {
  MUSIC_TRACK_META,
  audioEngine,
  type AudioSettings,
  type MusicTrackId,
} from '../services/audio';

interface AudioControlProps {
  settings: AudioSettings;
  activeTrack: MusicTrackId;
  onUpdate: (next: AudioSettings) => void;
}

/**
 * Compact, persistent neo-noir audio dock available on every screen (desktop & mobile).
 * Provides one-tap music mute/unmute plus an expandable volume slider and SFX toggle.
 */
export const AudioControl: React.FC<AudioControlProps> = ({
  settings,
  activeTrack,
  onUpdate,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const isMuted = !settings.musicEnabled || settings.musicVolume <= 0;
  const volumePercent = Math.round(settings.musicVolume * 100);
  const trackMeta = MUSIC_TRACK_META[activeTrack];

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleToggleMute = () => {
    audioEngine.unlockFromUserGesture();
    if (isMuted) {
      onUpdate({
        ...settings,
        musicEnabled: true,
        musicVolume: settings.musicVolume > 0.05 ? settings.musicVolume : 0.55,
      });
    } else {
      onUpdate({
        ...settings,
        musicEnabled: false,
      });
    }
  };

  const handleVolumeChange = (nextVolume: number) => {
    audioEngine.unlockFromUserGesture();
    onUpdate({
      ...settings,
      musicEnabled: nextVolume > 0,
      musicVolume: nextVolume,
    });
  };

  return (
    <div
      ref={containerRef}
      className="fixed top-3.5 right-3.5 sm:top-4 sm:right-5 z-[60] flex flex-col items-end gap-2"
    >
      {/* Compact bar: one-tap Mute/Unmute + Slider Popover Trigger */}
      <div className="flex items-center rounded-xl bg-[#14141A] border border-[#2C2C38] shadow-lg overflow-hidden">
        <button
          type="button"
          onClick={handleToggleMute}
          aria-label={isMuted ? 'Unmute background music' : 'Mute background music'}
          aria-pressed={!isMuted}
          title={isMuted ? 'Unmute music' : 'Mute music'}
          className={`h-10 px-3 flex items-center gap-2 text-xs font-medium transition-colors cursor-pointer ${
            isMuted
              ? 'text-[#8D8D99] hover:text-[#F2F2F2]'
              : 'text-[#F1D98C] hover:bg-[#1E1E27]'
          }`}
        >
          {isMuted ? (
            <VolumeX className="w-4 h-4 shrink-0" />
          ) : (
            <Volume2 className="w-4 h-4 shrink-0" />
          )}
          <span className="hidden sm:inline whitespace-nowrap">
            {isMuted ? 'Muted' : `${volumePercent}%`}
          </span>
        </button>

        <div className="w-px h-5 bg-[#282834]" aria-hidden="true" />

        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-label="Open audio volume controls"
          aria-expanded={open}
          title="Audio & volume"
          className={`h-10 w-9 flex items-center justify-center transition-colors cursor-pointer ${
            open
              ? 'bg-[#26141A] text-[#F1D98C]'
              : 'text-[#A0A0AB] hover:text-[#F2F2F2] hover:bg-[#1E1E27]'
          }`}
        >
          <SlidersHorizontal className="w-4 h-4" />
        </button>
      </div>

      {/* Expandable Volume & Soundtrack Panel */}
      {open && (
        <div
          role="dialog"
          aria-label="Music and sound controls"
          className="w-[19rem] max-w-[calc(100vw-2rem)] rounded-2xl bg-[#15151B] border border-[#2E2E3B] shadow-2xl p-4 space-y-4"
        >
          <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#242430]">
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-wider text-[#D4AF37] flex items-center gap-1.5">
                <Music className="w-3.5 h-3.5 shrink-0" />
                Score
              </p>
              <p className="text-sm font-semibold text-[#F2F2F2] truncate mt-0.5">
                {trackMeta.label}
              </p>
              <p className="text-xs text-[#A0A0AB] truncate">{trackMeta.mood}</p>
            </div>
            <button
              type="button"
              onClick={handleToggleMute}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer shrink-0 ${
                isMuted
                  ? 'bg-[#1F1F26] border-[#2F2F3D] text-[#A0A0AB] hover:text-[#F2F2F2]'
                  : 'bg-[#281318] border-[#D4AF37]/50 text-[#F1D98C]'
              }`}
            >
              {isMuted ? 'Unmute' : 'Mute'}
            </button>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="floating-music-volume" className="text-[#D6D6DF] font-medium">
                Music Volume
              </label>
              <span className="font-timer text-[#F1D98C] tabular-nums">
                {isMuted ? '0%' : `${volumePercent}%`}
              </span>
            </div>
            <input
              id="floating-music-volume"
              type="range"
              min={0}
              max={100}
              step={1}
              value={isMuted ? 0 : volumePercent}
              onChange={(e) => handleVolumeChange(Number(e.target.value) / 100)}
              className="w-full h-1.5 rounded-lg appearance-none bg-[#2A2A36] accent-[#D4AF37] cursor-pointer"
            />
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-[#242430]">
            <div>
              <p className="text-xs font-medium text-[#F2F2F2]">Sound Effects</p>
              <p className="text-[11px] text-[#8D8D99]">Phase cues, ticks & drums</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.soundEnabled}
              aria-label="Toggle sound effects"
              onClick={() =>
                onUpdate({ ...settings, soundEnabled: !settings.soundEnabled })
              }
              className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
                settings.soundEnabled ? 'bg-[#B3122B]' : 'bg-[#2C2C38]'
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-[#F2F2F2] transition-transform ${
                  settings.soundEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
