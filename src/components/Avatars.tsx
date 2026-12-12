import React from 'react';
import { Crown } from 'lucide-react';

export interface AvatarPreset {
  id: number;
  label: string;
  bgFrom: string;
  bgTo: string;
  accent: string;
  hat: 'fedora' | 'beret' | 'none' | 'homburg' | 'cap' | 'veil';
  coat: string;
  detail: 'rose' | 'monocle' | 'scarf' | 'tie' | 'collar' | 'pin';
}

export const AVATAR_PRESETS: AvatarPreset[] = [
  { id: 0, label: 'The Don', bgFrom: '#2A1217', bgTo: '#100B0D', accent: '#D4AF37', hat: 'homburg', coat: '#1A1A22', detail: 'rose' },
  { id: 1, label: 'Consigliere', bgFrom: '#1D1A26', bgTo: '#0E0D14', accent: '#C49A45', hat: 'none', coat: '#24212E', detail: 'tie' },
  { id: 2, label: 'The Sleuth', bgFrom: '#131C2B', bgTo: '#0A0E16', accent: '#7CA3D6', hat: 'fedora', coat: '#1D2533', detail: 'collar' },
  { id: 3, label: 'The Surgeon', bgFrom: '#11241E', bgTo: '#0A1310', accent: '#4FA882', hat: 'none', coat: '#1A2B26', detail: 'pin' },
  { id: 4, label: 'Informant', bgFrom: '#261D13', bgTo: '#110D09', accent: '#D69449', hat: 'cap', coat: '#29221A', detail: 'scarf' },
  { id: 5, label: 'The Heiress', bgFrom: '#2C1421', bgTo: '#120A0E', accent: '#E07A96', hat: 'beret', coat: '#291722', detail: 'pin' },
  { id: 6, label: 'Bartender', bgFrom: '#231A15', bgTo: '#0F0C0A', accent: '#C98E5B', hat: 'none', coat: '#2A211C', detail: 'tie' },
  { id: 7, label: 'Journalist', bgFrom: '#182128', bgTo: '#0B0F13', accent: '#86B3C9', hat: 'fedora', coat: '#212A32', detail: 'collar' },
  { id: 8, label: 'The Judge', bgFrom: '#241E15', bgTo: '#110E0A', accent: '#D4AF37', hat: 'homburg', coat: '#1F1B17', detail: 'monocle' },
  { id: 9, label: 'The Tailor', bgFrom: '#1D231C', bgTo: '#0D100D', accent: '#8FB58A', hat: 'cap', coat: '#222921', detail: 'scarf' },
  { id: 10, label: 'The Widow', bgFrom: '#23131A', bgTo: '#0D080B', accent: '#C95A72', hat: 'veil', coat: '#1B1117', detail: 'rose' },
  { id: 11, label: 'Watchman', bgFrom: '#171A24', bgTo: '#0B0C11', accent: '#A6A6C2', hat: 'cap', coat: '#202430', detail: 'collar' },
];

export const NoirAvatarArt: React.FC<{ avatarId: number; className?: string }> = ({
  avatarId,
  className = 'w-full h-full',
}) => {
  const preset = AVATAR_PRESETS[Math.abs(avatarId) % AVATAR_PRESETS.length];
  const gradId = `av-bg-${preset.id}`;

  return (
    <svg
      viewBox="0 0 80 80"
      className={className}
      role="img"
      aria-label={preset.label}
    >
      <defs>
        <radialGradient id={gradId} cx="35%" cy="28%" r="75%">
          <stop offset="0%" stopColor={preset.bgFrom} />
          <stop offset="100%" stopColor={preset.bgTo} />
        </radialGradient>
      </defs>

      <rect width="80" height="80" fill={`url(#${gradId})`} />

      {/* Subtle rim glow */}
      <circle cx="40" cy="34" r="24" fill={preset.accent} opacity="0.09" />

      {/* Shoulders & tailored coat */}
      <path
        d="M12 80 C14 61 24 54 40 54 C56 54 66 61 68 80 Z"
        fill={preset.coat}
        stroke="#0A0A0D"
        strokeWidth="1.5"
      />
      {/* Coat lapels */}
      <path
        d="M31 55 L40 69 L49 55"
        fill="none"
        stroke={preset.accent}
        strokeWidth="1.6"
        opacity="0.7"
      />
      <path d="M35 55 L40 67 L45 55 Z" fill="#EAE2D2" opacity="0.16" />

      {/* Head & neck chiaroscuro */}
      <rect x="35" y="45" width="10" height="11" rx="4" fill="#9E826E" />
      <ellipse cx="40" cy="36" rx="12" ry="14" fill="#C9AC96" />
      {/* Dramatic noir shadow on right half of face */}
      <path
        d="M40 22 C47 22 52 28 52 36 C52 44 47 50 40 50 Z"
        fill="#141114"
        opacity="0.32"
      />

      {/* Eyes */}
      <rect x="33.5" y="34.5" width="3.5" height="2" rx="1" fill="#171419" />
      <rect x="43" y="34.5" width="3.5" height="2" rx="1" fill="#171419" />

      {/* Mouth / jaw shadow */}
      <path
        d="M36 43 Q40 44.5 44 43"
        stroke="#5E463B"
        strokeWidth="1.4"
        fill="none"
        strokeLinecap="round"
      />

      {/* Hat variants */}
      {preset.hat === 'fedora' && (
        <g>
          <path d="M22 27 Q40 22 58 27 Q40 31 22 27 Z" fill="#14151C" stroke={preset.accent} strokeWidth="0.7" />
          <path d="M28 26 L31 14 Q40 12 49 14 L52 26 Z" fill="#1A1C26" />
          <path d="M29 24 L51 24" stroke={preset.accent} strokeWidth="2" />
        </g>
      )}
      {preset.hat === 'homburg' && (
        <g>
          <path d="M21 26 Q40 20 59 26 Q40 29 21 26 Z" fill="#161419" stroke={preset.accent} strokeWidth="0.8" />
          <path d="M28 25 C29 14 34 12 40 12 C46 12 51 14 52 25 Z" fill="#1D1A21" />
          <path d="M29 23.5 L51 23.5" stroke={preset.accent} strokeWidth="1.8" />
        </g>
      )}
      {preset.hat === 'beret' && (
        <g>
          <path d="M26 27 C24 17 38 12 53 19 C56 21 53 26 48 26 Z" fill="#2A141E" stroke={preset.accent} strokeWidth="0.8" />
        </g>
      )}
      {preset.hat === 'cap' && (
        <g>
          <path d="M26 27 C27 17 36 15 47 18 C52 20 55 24 56 27 Z" fill="#212329" />
          <path d="M26 27 L58 28.5 L53 30 L27 28.5 Z" fill="#14151A" />
        </g>
      )}
      {preset.hat === 'veil' && (
        <g>
          <path d="M24 27 C25 14 55 14 56 27 Z" fill="#1A1016" stroke={preset.accent} strokeWidth="0.7" />
          <path d="M27 27 L53 27 L50 38 L30 38 Z" fill="#0E090D" opacity="0.45" />
        </g>
      )}
      {preset.hat === 'none' && (
        <path
          d="M28 33 C28 22 34 19 40 19 C46 19 52 22 52 33 C49 26 44 25 40 25 C36 25 31 26 28 33 Z"
          fill="#1B181E"
        />
      )}

      {/* Signature details */}
      {preset.detail === 'rose' && (
        <circle cx="48" cy="64" r="3.4" fill="#B3122B" stroke="#F1D98C" strokeWidth="0.6" />
      )}
      {preset.detail === 'monocle' && (
        <g>
          <circle cx="44.8" cy="35.5" r="4.2" fill="none" stroke="#D4AF37" strokeWidth="1.2" />
          <line x1="48.8" y1="37" x2="50" y2="52" stroke="#D4AF37" strokeWidth="0.7" opacity="0.7" />
        </g>
      )}
      {preset.detail === 'tie' && (
        <path d="M38.5 56 L41.5 56 L42.5 72 L40 76 L37.5 72 Z" fill="#B3122B" />
      )}
      {preset.detail === 'scarf' && (
        <path d="M29 53 Q40 59 51 53 L49 60 Q40 65 31 60 Z" fill={preset.accent} opacity="0.85" />
      )}
      {preset.detail === 'pin' && (
        <circle cx="47.5" cy="63" r="2.2" fill={preset.accent} />
      )}
    </svg>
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
  return (
    <div className="relative inline-flex shrink-0" title={username}>
      <div
        className={`${SIZE_MAP[size]} rounded-full overflow-hidden relative transition-all duration-200 ${
          isHost
            ? 'ring-2 ring-[#D4AF37] ring-offset-2 ring-offset-[#17171C]'
            : 'ring-1 ring-[#2D2D38]'
        } ${!isAlive ? 'grayscale opacity-60' : ''} ${ashDissolve ? 'animate-ash-dissolve' : ''}`}
      >
        <NoirAvatarArt avatarId={avatarId} />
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
          className="absolute -top-1.5 -right-1 w-5 h-5 rounded-full bg-[#17171C] border border-[#D4AF37] flex items-center justify-center text-[#D4AF37]"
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
