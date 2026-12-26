import React, { useEffect, useState } from 'react';
import { Crown } from 'lucide-react';
import {
  AVATAR_PRESETS,
  DEFAULT_AVATAR_PRESET,
  normalizeAvatarId,
  resolveAvatarPreset,
  type AvatarPreset,
  type MafiaAvatarSlug,
} from '../shared/avatars';

export {
  AVATAR_PRESETS,
  DEFAULT_AVATAR_PRESET,
  normalizeAvatarId,
  resolveAvatarPreset,
  type AvatarPreset,
  type MafiaAvatarSlug,
};

interface NoirAvatarArtProps {
  avatarId: number | string | null | undefined;
  className?: string;
}

export const NoirAvatarArt: React.FC<NoirAvatarArtProps> = ({
  avatarId,
  className = 'w-full h-full',
}) => {
  const preset = resolveAvatarPreset(avatarId);
  const [fallbackStep, setFallbackStep] = useState<0 | 1 | 2>(0);

  useEffect(() => {
    setFallbackStep(0);
  }, [preset.slug]);

  if (fallbackStep === 2) {
    const initials = preset.label
      .split(/\s+/)
      .map((part) => part[0] ?? '')
      .join('')
      .slice(0, 2)
      .toUpperCase();

    return (
      <div
        role="img"
        aria-label={preset.label}
        style={{
          background: `radial-gradient(circle at 35% 28%, ${preset.bgFrom}, ${preset.bgTo})`,
        }}
        className={`${className} flex items-center justify-center font-display font-bold text-[#F1D98C] select-none`}
      >
        {initials}
      </div>
    );
  }

  const activeSrc =
    fallbackStep === 0 ? preset.imageUrl : DEFAULT_AVATAR_PRESET.imageUrl;

  return (
    <img
      src={activeSrc}
      alt={`${preset.label} — MafiaG player portrait`}
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={() => {
        setFallbackStep((prev) => {
          if (prev === 0 && preset.slug !== DEFAULT_AVATAR_PRESET.slug) {
            return 1;
          }
          return 2;
        });
      }}
      className={`${className} block w-full h-full object-cover object-center select-none bg-[#101016]`}
    />
  );
};

interface AvatarPickerGridProps {
  selectedAvatarId: number;
  onSelect: (avatarId: number) => void;
  showLabels?: boolean;
  className?: string;
}

export const AvatarPickerGrid: React.FC<AvatarPickerGridProps> = ({
  selectedAvatarId,
  onSelect,
  showLabels = false,
  className = '',
}) => {
  const activeId = normalizeAvatarId(selectedAvatarId);

  return (
    <div
      className={`grid grid-cols-3 sm:grid-cols-6 gap-2.5 sm:gap-3 ${className}`}
      role="radiogroup"
      aria-label="Choose Mafia Portrait"
    >
      {AVATAR_PRESETS.map((preset) => {
        const selected = preset.id === activeId;
        return (
          <button
            key={preset.slug}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={`Choose avatar ${preset.label}`}
            data-avatar-id={preset.slug}
            data-selected={selected ? 'true' : 'false'}
            title={preset.label}
            onClick={() => onSelect(preset.id)}
            style={
              selected
                ? {
                    boxShadow:
                      '0 0 0 2.5px #F5C518, 0 0 18px rgba(245, 197, 24, 0.45)',
                  }
                : {
                    boxShadow: `0 0 0 1.5px ${preset.borderColor}, 0 4px 14px ${preset.glowColor}`,
                  }
            }
            className={`group relative rounded-xl overflow-hidden bg-[#121218] transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5C518] focus-visible:ring-offset-2 focus-visible:ring-offset-[#17171C] ${
              selected
                ? 'scale-[1.03] z-10'
                : 'hover:scale-[1.03] hover:brightness-110'
            }`}
          >
            <div className="aspect-square w-full overflow-hidden rounded-xl bg-[#0D0D12]">
              <NoirAvatarArt
                avatarId={preset.id}
                className="w-full h-full transition-transform duration-200 group-hover:scale-105"
              />
            </div>
            {showLabels && (
              <span
                className={`block px-1 py-1 text-[10px] leading-tight truncate text-center bg-[#121218]/95 border-t border-white/5 ${
                  selected ? 'text-[#F5C518] font-semibold' : 'text-[#A0A0AB]'
                }`}
              >
                {preset.label}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};

interface PlayerAvatarProps {
  avatarId: number;
  username: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  isHost?: boolean;
  isAlive?: boolean;
  isConnected?: boolean;
  showPresenceDot?: boolean;
  ashDissolve?: boolean;
}

const SIZE_MAP = {
  xs: 'w-8 h-8',
  sm: 'w-10 h-10',
  md: 'w-14 h-14',
  lg: 'w-16 h-16',
  xl: 'w-24 h-24',
};

export const PlayerAvatar: React.FC<PlayerAvatarProps> = ({
  avatarId,
  username,
  size = 'md',
  isHost = false,
  isAlive = true,
  isConnected = true,
  showPresenceDot = false,
  ashDissolve = false,
}) => {
  const preset = resolveAvatarPreset(avatarId);

  return (
    <div
      className="relative inline-flex shrink-0"
      title={username}
      data-avatar-id={preset.slug}
    >
      <div
        className={`${SIZE_MAP[size]} rounded-full overflow-hidden relative bg-[#121218] transition-all duration-200 ${
          isHost
            ? 'ring-2 ring-[#F5C518] ring-offset-2 ring-offset-[#17171C] shadow-[0_0_12px_rgba(245,197,24,0.35)]'
            : 'ring-1 ring-[#3A3A48]'
        } ${!isAlive ? 'grayscale opacity-60' : ''} ${ashDissolve ? 'animate-ash-dissolve' : ''}`}
      >
        <NoirAvatarArt avatarId={preset.id} />
        {!isAlive && (
          <div
            className="absolute inset-0 pointer-events-none flex items-center justify-center"
            aria-label="Eliminated"
          >
            <div className="w-[125%] h-[2.5px] bg-[#E0243F] rotate-[-38deg] shadow-[0_0_6px_rgba(224,36,63,0.8)]" />
          </div>
        )}
      </div>

      {isHost && (
        <span
          className="absolute -top-1.5 -right-1 w-5 h-5 rounded-full bg-[#17171C] border border-[#F5C518] flex items-center justify-center text-[#F5C518]"
          title="Room Host"
        >
          <Crown className="w-3 h-3" />
        </span>
      )}

      {showPresenceDot && (
        <span
          className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-[#17171C] ${
            isConnected ? 'bg-[#3FB950]' : 'bg-[#6B6B75]'
          }`}
          title={isConnected ? 'Connected' : 'Disconnected'}
        />
      )}
    </div>
  );
};
