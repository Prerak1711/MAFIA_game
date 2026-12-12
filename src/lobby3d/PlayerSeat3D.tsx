import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { AVATAR_PRESETS, type AvatarPreset } from '../components/Avatars';
import type { RoomMember } from '../shared/types';
import type { SeatTransform } from './seatLayout';

interface PlayerSeat3DProps {
  seatTransform: SeatTransform;
  coasterTransform: SeatTransform;
  member: RoomMember | null;
  isHost: boolean;
  isMe: boolean;
  isHovered: boolean;
  isSelected: boolean;
  isSoftwareGl: boolean;
  reducedMotion: boolean;
  contactShadowMap: THREE.CanvasTexture;
  onHoverChange: (userId: string | null) => void;
  onSelect: (userId: string) => void;
}

/**
 * Multi-part procedural 3D noir headwear matching the existing 12 AVATAR_PRESETS archetypes.
 */
const NoirHeadwear: React.FC<{ preset: AvatarPreset }> = ({ preset }) => {
  switch (preset.hat) {
    case 'fedora':
      return (
        <group position={[0, 0.14, 0]} rotation={[0.08, 0, -0.05]}>
          {/* Wide pinched fedora brim */}
          <mesh position={[0, 0, 0]} scale={[1.05, 1, 1.22]}>
            <cylinderGeometry args={[0.25, 0.27, 0.026, 22]} />
            <meshStandardMaterial color={preset.coat} roughness={0.78} metalness={0.05} />
          </mesh>
          {/* Tapered crown */}
          <mesh position={[0, 0.085, 0]} scale={[0.92, 1, 1.05]}>
            <cylinderGeometry args={[0.135, 0.165, 0.16, 20]} />
            <meshStandardMaterial color={preset.coat} roughness={0.76} metalness={0.05} />
          </mesh>
          {/* Accent satin hatband */}
          <mesh position={[0, 0.032, 0]} scale={[0.95, 1, 1.07]}>
            <cylinderGeometry args={[0.162, 0.167, 0.032, 20]} />
            <meshStandardMaterial color={preset.accent} roughness={0.35} metalness={0.28} />
          </mesh>
        </group>
      );

    case 'homburg':
      return (
        <group position={[0, 0.145, 0]}>
          {/* Curled executive brim */}
          <mesh position={[0, 0.004, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.21, 0.025, 10, 24]} />
            <meshStandardMaterial color={preset.coat} roughness={0.74} metalness={0.06} />
          </mesh>
          <mesh position={[0, 0, 0]}>
            <cylinderGeometry args={[0.21, 0.21, 0.02, 22]} />
            <meshStandardMaterial color={preset.coat} roughness={0.74} metalness={0.06} />
          </mesh>
          {/* Taller structured crown */}
          <mesh position={[0, 0.1, 0]}>
            <cylinderGeometry args={[0.14, 0.16, 0.19, 20]} />
            <meshStandardMaterial color={preset.coat} roughness={0.74} metalness={0.06} />
          </mesh>
          {/* Champagne ribbon */}
          <mesh position={[0, 0.035, 0]}>
            <cylinderGeometry args={[0.158, 0.162, 0.032, 20]} />
            <meshStandardMaterial color={preset.accent} roughness={0.28} metalness={0.65} />
          </mesh>
        </group>
      );

    case 'beret':
      return (
        <group position={[0.03, 0.155, -0.01]} rotation={[0.05, 0, -0.26]}>
          <mesh scale={[1.15, 0.42, 1.15]}>
            <sphereGeometry args={[0.185, 20, 14]} />
            <meshStandardMaterial color={preset.coat} roughness={0.86} metalness={0.03} />
          </mesh>
          {/* Beret stem */}
          <mesh position={[0, 0.085, 0]}>
            <cylinderGeometry args={[0.01, 0.014, 0.045, 8]} />
            <meshStandardMaterial color={preset.accent} roughness={0.4} metalness={0.3} />
          </mesh>
        </group>
      );

    case 'cap':
      return (
        <group position={[0, 0.135, 0.01]}>
          <mesh scale={[1.02, 0.62, 1.08]}>
            <sphereGeometry args={[0.175, 18, 12]} />
            <meshStandardMaterial color={preset.coat} roughness={0.82} metalness={0.04} />
          </mesh>
          {/* Forward visor peak */}
          <mesh position={[0, -0.025, 0.16]} rotation={[0.18, 0, 0]} scale={[1.1, 0.25, 1.0]}>
            <cylinderGeometry args={[0.13, 0.14, 0.05, 16, 1, false, -Math.PI * 0.55, Math.PI * 1.1]} />
            <meshStandardMaterial color={preset.accent} roughness={0.42} metalness={0.18} />
          </mesh>
        </group>
      );

    case 'veil':
      return (
        <group position={[0, 0.15, 0]} rotation={[0.06, 0, 0.08]}>
          {/* Dramatic wide noir hat */}
          <mesh scale={[1.22, 1, 1.12]}>
            <cylinderGeometry args={[0.27, 0.29, 0.022, 24]} />
            <meshStandardMaterial color={preset.coat} roughness={0.68} metalness={0.12} />
          </mesh>
          <mesh position={[0, 0.065, 0]}>
            <cylinderGeometry args={[0.13, 0.16, 0.12, 18]} />
            <meshStandardMaterial color={preset.coat} roughness={0.68} metalness={0.12} />
          </mesh>
          {/* Accent ribbon */}
          <mesh position={[0, 0.028, 0]}>
            <cylinderGeometry args={[0.155, 0.16, 0.028, 18]} />
            <meshStandardMaterial color={preset.accent} roughness={0.32} metalness={0.45} />
          </mesh>
          {/* Translucent gossamer veil */}
          <mesh position={[0, -0.07, 0.14]} rotation={[-0.14, 0, 0]}>
            <cylinderGeometry args={[0.17, 0.2, 0.15, 18, 1, true, -Math.PI * 0.42, Math.PI * 0.84]} />
            <meshStandardMaterial
              color="#1A151D"
              transparent
              opacity={0.48}
              roughness={0.8}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
        </group>
      );

    case 'none':
    default:
      return (
        <group position={[0, 0.12, -0.02]}>
          {/* Sculpted noir slicked hair crown */}
          <mesh scale={[1.02, 0.68, 1.06]}>
            <sphereGeometry args={[0.155, 16, 12]} />
            <meshStandardMaterial color="#16141A" roughness={0.34} metalness={0.18} />
          </mesh>
        </group>
      );
  }
};

/**
 * Accent detail (crimson lapel rose, gold monocle, silk scarf, tie, pin, or collar)
 * with deliberate material contrast against the matte wool trench coat.
 */
const NoirCoatDetail: React.FC<{ preset: AvatarPreset }> = ({ preset }) => {
  switch (preset.detail) {
    case 'rose':
      return (
        <group position={[0.11, 0.14, 0.155]}>
          <mesh>
            <dodecahedronGeometry args={[0.032, 0]} />
            <meshStandardMaterial color="#C81D3A" roughness={0.42} metalness={0.08} />
          </mesh>
          <mesh position={[-0.015, -0.028, -0.005]} rotation={[0, 0, 0.4]}>
            <boxGeometry args={[0.016, 0.035, 0.008]} />
            <meshStandardMaterial color="#255436" roughness={0.6} />
          </mesh>
        </group>
      );

    case 'monocle':
      return (
        <group position={[-0.062, 0.46, 0.148]}>
          <mesh>
            <torusGeometry args={[0.034, 0.006, 8, 18]} />
            <meshStandardMaterial color="#E6C35A" metalness={0.92} roughness={0.18} />
          </mesh>
          <mesh>
            <circleGeometry args={[0.03, 14]} />
            <meshStandardMaterial
              color="#C8E0FF"
              transparent
              opacity={0.32}
              roughness={0.1}
              metalness={0.4}
            />
          </mesh>
        </group>
      );

    case 'scarf':
      return (
        <group position={[0, 0.28, 0.02]}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.125, 0.038, 10, 20]} />
            <meshStandardMaterial color={preset.accent} roughness={0.78} metalness={0.04} />
          </mesh>
          <mesh position={[0.075, -0.11, 0.13]} rotation={[0.1, 0, -0.15]}>
            <boxGeometry args={[0.068, 0.19, 0.025]} />
            <meshStandardMaterial color={preset.accent} roughness={0.78} metalness={0.04} />
          </mesh>
        </group>
      );

    case 'tie':
      return (
        <group position={[0, 0.14, 0.155]}>
          <mesh position={[0, 0.08, 0]}>
            <octahedronGeometry args={[0.028, 0]} />
            <meshStandardMaterial color={preset.accent} roughness={0.32} metalness={0.22} />
          </mesh>
          <mesh position={[0, -0.025, 0]}>
            <coneGeometry args={[0.034, 0.19, 4]} />
            <meshStandardMaterial color={preset.accent} roughness={0.32} metalness={0.22} />
          </mesh>
        </group>
      );

    case 'pin':
      return (
        <mesh position={[-0.1, 0.15, 0.155]}>
          <octahedronGeometry args={[0.024, 0]} />
          <meshStandardMaterial color="#F1D98C" metalness={0.95} roughness={0.15} />
        </mesh>
      );

    case 'collar':
    default:
      return (
        <group position={[0, 0.27, -0.02]}>
          <mesh rotation={[0.12, 0, 0]}>
            <cylinderGeometry args={[0.155, 0.165, 0.11, 18, 1, true, Math.PI * 0.25, Math.PI * 1.5]} />
            <meshStandardMaterial
              color={preset.coat}
              roughness={0.75}
              metalness={0.06}
              side={THREE.DoubleSide}
            />
          </mesh>
        </group>
      );
  }
};

/**
 * Floating metallic 3D Host Crown hovering subtly above the room host's headwear.
 */
const HostCrown3D: React.FC<{ reducedMotion: boolean }> = ({ reducedMotion }) => {
  const crownRef = useRef<THREE.Group | null>(null);

  useFrame(({ clock }) => {
    if (!crownRef.current || reducedMotion) return;
    const t = clock.getElapsedTime();
    crownRef.current.rotation.y = t * 0.65;
    crownRef.current.position.y = 0.84 + Math.sin(t * 2.2) * 0.024;
  });

  const spikes = [0, 1, 2, 3, 4];

  return (
    <group ref={crownRef} position={[0, 0.84, 0]}>
      <mesh>
        <cylinderGeometry args={[0.12, 0.105, 0.055, 18]} />
        <meshStandardMaterial
          color="#F0CE6B"
          emissive="#A67C1E"
          emissiveIntensity={0.45}
          metalness={0.94}
          roughness={0.16}
        />
      </mesh>
      {spikes.map((i) => {
        const a = (i / spikes.length) * Math.PI * 2;
        return (
          <mesh key={i} position={[Math.cos(a) * 0.105, 0.055, Math.sin(a) * 0.105]}>
            <coneGeometry args={[0.024, 0.068, 6]} />
            <meshStandardMaterial
              color="#F6DD8C"
              emissive="#B88924"
              emissiveIntensity={0.5}
              metalness={0.94}
              roughness={0.16}
            />
          </mesh>
        );
      })}
    </group>
  );
};

/**
 * Crisp high-DPI 3D billboard nameplate rendered via a procedural CanvasTexture sprite.
 * Avoids React 19 multi-root unmount races and per-frame DOM thrashing while keeping
 * player names, Host crown markers, Ready status, and connection state razor sharp.
 */
const SeatNameplate3D: React.FC<{
  username: string;
  isHost: boolean;
  isMe: boolean;
  isBot: boolean;
  isReady: boolean;
  isConnected: boolean;
  isHighlighted: boolean;
  yOffset: number;
}> = ({
  username,
  isHost,
  isMe,
  isBot,
  isReady,
  isConnected,
  isHighlighted,
  yOffset,
}) => {
  const texture = useMemo(() => {
    const w = 360;
    const h = 104;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;

    ctx.clearRect(0, 0, w, h);

    // Rounded dark noir card background
    const r = 18;
    const pad = 6;
    const bx = pad;
    const by = pad;
    const bw = w - pad * 2;
    const bh = h - pad * 2;

    ctx.beginPath();
    ctx.moveTo(bx + r, by);
    ctx.lineTo(bx + bw - r, by);
    ctx.quadraticCurveTo(bx + bw, by, bx + bw, by + r);
    ctx.lineTo(bx + bw, by + bh - r);
    ctx.quadraticCurveTo(bx + bw, by + bh, bx + bw - r, by + bh);
    ctx.lineTo(bx + r, by + bh);
    ctx.quadraticCurveTo(bx, by + bh, bx, by + bh - r);
    ctx.lineTo(bx, by + r);
    ctx.quadraticCurveTo(bx, by, bx + r, by);
    ctx.closePath();

    ctx.fillStyle = isHighlighted
      ? 'rgba(28, 22, 32, 0.96)'
      : isMe
      ? 'rgba(24, 18, 26, 0.94)'
      : 'rgba(15, 15, 22, 0.90)';
    ctx.fill();

    ctx.lineWidth = isHighlighted ? 4 : 2.5;
    ctx.strokeStyle = isHighlighted
      ? '#D4AF37'
      : isHost
      ? 'rgba(212, 175, 55, 0.78)'
      : isMe
      ? 'rgba(179, 18, 43, 0.85)'
      : 'rgba(72, 72, 92, 0.8)';
    ctx.stroke();

    // Primary Player Name line
    const prefix = isHost ? '★ ' : isBot ? '◆ ' : '';
    const rawLabel = `${prefix}${username}${isMe ? ' (You)' : ''}`;
    const displayLabel = rawLabel.length > 20 ? `${rawLabel.slice(0, 19)}…` : rawLabel;

    ctx.font = '600 26px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = isHost ? '#F6E1A1' : '#F4F4F8';
    ctx.fillText(displayLabel, w / 2, 39);

    // Secondary Status line (never color-only, explicit readable label)
    let statusText = 'Waiting';
    let statusColor = '#A4A4B4';
    if (!isConnected && !isBot) {
      statusText = 'Reconnecting';
      statusColor = '#F85149';
    } else if (isHost) {
      statusText = 'Host · Ready';
      statusColor = '#D4AF37';
    } else if (isReady) {
      statusText = isBot ? 'Bot · Ready' : '✓ Ready';
      statusColor = '#3FB950';
    }

    ctx.font = '500 20px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillStyle = statusColor;
    ctx.fillText(statusText, w / 2, 72);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }, [username, isHost, isMe, isBot, isReady, isConnected, isHighlighted]);

  useEffect(() => {
    return () => {
      texture.dispose();
    };
  }, [texture]);

  return (
    <sprite position={[0, yOffset, 0]} scale={[1.08, 0.31, 1]}>
      <spriteMaterial map={texture} transparent depthWrite={false} />
    </sprite>
  );
};

export const PlayerSeat3D: React.FC<PlayerSeat3DProps> = ({
  seatTransform,
  coasterTransform,
  member,
  isHost,
  isMe,
  isHovered,
  isSelected,
  isSoftwareGl,
  reducedMotion,
  contactShadowMap,
  onHoverChange,
  onSelect,
}) => {
  const seatGroupRef = useRef<THREE.Group | null>(null);
  const avatarGroupRef = useRef<THREE.Group | null>(null);
  const instantPose = reducedMotion || isSoftwareGl;
  const presenceRef = useRef(member ? (instantPose ? 1 : 0.001) : 0);

  const preset = useMemo<AvatarPreset>(() => {
    const idx = member ? Math.abs(member.avatar_id) % AVATAR_PRESETS.length : 0;
    return AVATAR_PRESETS[idx];
  }, [member]);

  const activeHighlight = isHovered || isSelected;
  const isReadyOrHost = Boolean(member && (member.is_ready || isHost));

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = clock.getElapsedTime();

    // Smooth join/leave animation for the seated avatar
    const targetPresence = member ? 1 : 0;
    presenceRef.current = instantPose
      ? targetPresence
      : THREE.MathUtils.damp(presenceRef.current, targetPresence, 7.5, dt);

    if (avatarGroupRef.current) {
      const p = presenceRef.current;
      const breath = !instantPose && member ? Math.sin(t * 1.9 + seatTransform.seatIndex * 1.3) * 0.012 : 0;
      const hoverLift = activeHighlight ? 0.035 : 0;
      avatarGroupRef.current.position.y = 0.54 + (1 - p) * -0.22 + breath + hoverLift;
      avatarGroupRef.current.scale.setScalar(Math.max(0.001, 0.85 + p * 0.15));
      avatarGroupRef.current.rotation.y =
        !instantPose && member
          ? Math.sin(t * 0.65 + seatTransform.seatIndex * 2.1) * 0.06
          : 0;
    }

    // Subtle chair pull-in when occupied or hovered
    if (seatGroupRef.current) {
      const pullIn = member ? (activeHighlight ? 0.12 : 0.07) : 0;
      const targetX = seatTransform.x - Math.cos(seatTransform.angle) * pullIn;
      const targetZ = seatTransform.z - Math.sin(seatTransform.angle) * pullIn;
      seatGroupRef.current.position.x = instantPose
        ? targetX
        : THREE.MathUtils.damp(seatGroupRef.current.position.x, targetX, 6.5, dt);
      seatGroupRef.current.position.z = instantPose
        ? targetZ
        : THREE.MathUtils.damp(seatGroupRef.current.position.z, targetZ, 6.5, dt);
    }
  });

  const handlePointerOver = (e: ThreeEvent<PointerEvent>) => {
    if (!member) return;
    e.stopPropagation();
    document.body.style.cursor = 'pointer';
    onHoverChange(member.user_id);
  };

  const handlePointerOut = (e: ThreeEvent<PointerEvent>) => {
    if (!member) return;
    e.stopPropagation();
    document.body.style.cursor = 'auto';
    onHoverChange(null);
  };

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    if (!member) return;
    e.stopPropagation();
    onSelect(member.user_id);
  };

  const coasterColor = !member
    ? '#2A2524'
    : isHost
    ? '#D4AF37'
    : member.is_ready
    ? '#3FB950'
    : '#7A7A88';

  return (
    <>
      {/* Table-Edge Seat Coaster Indicator (grounded on tabletop y = 0.85) */}
      <group position={[coasterTransform.x, 0.852, coasterTransform.z]}>
        <mesh>
          <cylinderGeometry args={[0.145, 0.155, 0.012, 20]} />
          <meshStandardMaterial
            color="#19161A"
            roughness={0.5}
            metalness={0.22}
          />
        </mesh>
        <mesh position={[0, 0.008, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.128, 0.011, 8, 24]} />
          <meshStandardMaterial
            color={coasterColor}
            emissive={member && (isReadyOrHost || activeHighlight) ? coasterColor : '#000000'}
            emissiveIntensity={activeHighlight ? 1.5 : isReadyOrHost ? 0.85 : 0.1}
            metalness={0.8}
            roughness={0.25}
          />
        </mesh>
      </group>

      {/* Parlor Chair + Stylized 3D Noir Avatar Group (Grounded at y = 0) */}
      <group
        ref={seatGroupRef}
        position={[seatTransform.x, 0, seatTransform.z]}
        rotation={[0, seatTransform.rotationY, 0]}
      >
        {/* Floor Contact Shadow under Chair */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.028, 0]}>
          <circleGeometry args={[0.56, 20]} />
          <meshBasicMaterial
            map={contactShadowMap}
            transparent
            opacity={0.62}
            depthWrite={false}
          />
        </mesh>

        {/* Subtle Selection / Hover Floor Ring */}
        {member && (activeHighlight || isMe) && (
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.034, 0]}>
            <ringGeometry args={[0.46, 0.52, 28]} />
            <meshBasicMaterial
              color={isHost ? '#D4AF37' : activeHighlight ? '#F1D98C' : '#B3122B'}
              transparent
              opacity={activeHighlight ? 0.72 : 0.38}
              depthWrite={false}
            />
          </mesh>
        )}

        {/* Composite Multi-Part Noir Parlor Chair */}
        <group>
          {/* 4 Tapered Walnut Legs */}
          {[
            [-0.22, 0.24, -0.22],
            [0.22, 0.24, -0.22],
            [-0.22, 0.24, 0.22],
            [0.22, 0.24, 0.22],
          ].map(([lx, ly, lz], i) => (
            <mesh key={i} position={[lx, ly, lz]} castShadow={!isSoftwareGl}>
              <cylinderGeometry args={[0.028, 0.02, 0.48, 8]} />
              <meshStandardMaterial color="#23140D" roughness={0.44} metalness={0.1} />
            </mesh>
          ))}

          {/* Walnut Seat Frame */}
          <mesh position={[0, 0.47, 0]} castShadow={!isSoftwareGl} receiveShadow={!isSoftwareGl}>
            <boxGeometry args={[0.56, 0.055, 0.54]} />
            <meshStandardMaterial color="#2A1810" roughness={0.4} metalness={0.12} />
          </mesh>

          {/* Tufted Leather Seat Cushion */}
          <mesh position={[0, 0.515, 0.01]} receiveShadow={!isSoftwareGl}>
            <boxGeometry args={[0.5, 0.06, 0.48]} />
            <meshStandardMaterial
              color={member ? '#28161C' : '#1E171B'}
              roughness={0.62}
              metalness={0.06}
            />
          </mesh>

          {/* Backrest Side Uprights (Walnut) */}
          <mesh position={[-0.24, 0.86, -0.24]} castShadow={!isSoftwareGl}>
            <boxGeometry args={[0.055, 0.78, 0.055]} />
            <meshStandardMaterial color="#26160F" roughness={0.42} metalness={0.1} />
          </mesh>
          <mesh position={[0.24, 0.86, -0.24]} castShadow={!isSoftwareGl}>
            <boxGeometry args={[0.055, 0.78, 0.055]} />
            <meshStandardMaterial color="#26160F" roughness={0.42} metalness={0.1} />
          </mesh>

          {/* Sculpted Upholstered Backrest Panel */}
          <mesh position={[0, 0.9, -0.245]} castShadow={!isSoftwareGl}>
            <boxGeometry args={[0.45, 0.62, 0.065]} />
            <meshStandardMaterial
              color={member ? '#31151D' : '#1F181D'}
              roughness={0.72}
              metalness={0.05}
            />
          </mesh>

          {/* Brass Top Rail Trim */}
          <mesh position={[0, 1.24, -0.24]}>
            <boxGeometry args={[0.55, 0.045, 0.065]} />
            <meshStandardMaterial color="#9E7E36" metalness={0.86} roughness={0.28} />
          </mesh>

          {/* Side Armrests */}
          <mesh position={[-0.26, 0.67, 0.01]}>
            <boxGeometry args={[0.05, 0.045, 0.46]} />
            <meshStandardMaterial color="#2A1810" roughness={0.42} metalness={0.1} />
          </mesh>
          <mesh position={[0.26, 0.67, 0.01]}>
            <boxGeometry args={[0.05, 0.045, 0.46]} />
            <meshStandardMaterial color="#2A1810" roughness={0.42} metalness={0.1} />
          </mesh>
        </group>

        {/* Stylized 3D Noir Seated Player Figure (Only Rendered When Real Member Occupies Seat) */}
        {member && (
          <group ref={avatarGroupRef} position={[0, 0.54, -0.02]}>
            {/* Invisible Hit Proxy Cylinder for Snappy Hover/Click Raycasting */}
            <mesh
              position={[0, 0.52, 0]}
              onPointerOver={handlePointerOver}
              onPointerOut={handlePointerOut}
              onClick={handleClick}
            >
              <cylinderGeometry args={[0.38, 0.38, 1.15, 10]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>

            {/* Tailored Trench Coat / Suit Torso */}
            <mesh position={[0, 0.24, 0]} castShadow={!isSoftwareGl}>
              <cylinderGeometry args={[0.175, 0.23, 0.48, 18]} />
              <meshStandardMaterial
                color={preset.coat}
                roughness={0.82}
                metalness={0.05}
              />
            </mesh>

            {/* Broad Noir Coat Shoulders */}
            <mesh position={[0, 0.43, 0]} scale={[1.38, 0.58, 0.82]} castShadow={!isSoftwareGl}>
              <sphereGeometry args={[0.19, 18, 12]} />
              <meshStandardMaterial
                color={preset.coat}
                roughness={0.8}
                metalness={0.05}
              />
            </mesh>

            {/* Crisp Dress Shirt V-Front */}
            <mesh position={[0, 0.34, 0.142]} rotation={[0, 0, Math.PI]}>
              <coneGeometry args={[0.088, 0.22, 4]} />
              <meshStandardMaterial color="#E6E1D8" roughness={0.55} metalness={0.02} />
            </mesh>

            {/* Coat Satin Lapels */}
            <mesh position={[-0.075, 0.34, 0.145]} rotation={[0, 0, 0.22]}>
              <boxGeometry args={[0.058, 0.23, 0.026]} />
              <meshStandardMaterial color={preset.accent} roughness={0.38} metalness={0.18} />
            </mesh>
            <mesh position={[0.075, 0.34, 0.145]} rotation={[0, 0, -0.22]}>
              <boxGeometry args={[0.058, 0.23, 0.026]} />
              <meshStandardMaterial color={preset.accent} roughness={0.38} metalness={0.18} />
            </mesh>

            {/* Seated Forearms Resting Toward Table */}
            <mesh position={[-0.22, 0.26, 0.14]} rotation={[1.05, 0, 0.18]}>
              <cylinderGeometry args={[0.05, 0.058, 0.32, 12]} />
              <meshStandardMaterial color={preset.coat} roughness={0.82} metalness={0.04} />
            </mesh>
            <mesh position={[0.22, 0.26, 0.14]} rotation={[1.05, 0, -0.18]}>
              <cylinderGeometry args={[0.05, 0.058, 0.32, 12]} />
              <meshStandardMaterial color={preset.coat} roughness={0.82} metalness={0.04} />
            </mesh>

            {/* Neck & Sculpted Dark-Noir Head with Brow Shadow / Shades */}
            <mesh position={[0, 0.51, 0]}>
              <cylinderGeometry args={[0.062, 0.075, 0.1, 12]} />
              <meshStandardMaterial color="#382F2A" roughness={0.72} />
            </mesh>
            <mesh position={[0, 0.65, 0.01]} scale={[0.96, 1.06, 0.98]} castShadow={!isSoftwareGl}>
              <sphereGeometry args={[0.145, 20, 16]} />
              <meshStandardMaterial
                color={activeHighlight ? '#B8A08E' : '#968072'}
                roughness={0.68}
                metalness={0.04}
              />
            </mesh>
            {/* Dramatic Noir Brow Shadow / Dark Shades Band */}
            <mesh position={[0, 0.675, 0.095]} scale={[1.02, 0.9, 0.72]}>
              <cylinderGeometry args={[0.132, 0.128, 0.056, 18, 1, false, -Math.PI * 0.42, Math.PI * 0.84]} />
              <meshStandardMaterial color="#111118" roughness={0.22} metalness={0.42} />
            </mesh>
            {/* Subtle Nose Bridge Accent */}
            <mesh position={[0, 0.635, 0.148]} rotation={[0.18, 0, 0]}>
              <boxGeometry args={[0.022, 0.042, 0.024]} />
              <meshStandardMaterial color="#826D60" roughness={0.7} />
            </mesh>

            {/* Signature Archetype Detail (Rose / Monocle / Scarf / Tie / Pin / Collar) */}
            <group position={[0, 0.22, 0]}>
              <NoirCoatDetail preset={preset} />
            </group>

            {/* Signature Archetype Headwear (Fedora / Homburg / Beret / Cap / Veil / Hair) */}
            <group position={[0, 0.65, 0.01]}>
              <NoirHeadwear preset={preset} />
            </group>

            {/* Golden 3D Host Crown */}
            {isHost && <HostCrown3D reducedMotion={reducedMotion} />}

            {/* Crisp High-DPI 3D Billboard Seat Nameplate */}
            <SeatNameplate3D
              username={member.username}
              isHost={isHost}
              isMe={isMe}
              isBot={member.is_bot}
              isReady={member.is_ready}
              isConnected={member.is_connected}
              isHighlighted={activeHighlight}
              yOffset={isHost ? 1.24 : 1.08}
            />
          </group>
        )}
      </group>
    </>
  );
};
