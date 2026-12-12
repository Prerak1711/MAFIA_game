import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { AVATAR_PRESETS, type AvatarPreset } from '../components/Avatars';
import type { NightTargetOption } from './nightRoleRegistry';
import type { PlazaFigureSlot } from './nightPlazaLayout';
import { createSuspectNameplateTexture } from './nightTextures';

interface NightSuspectFigure3DProps {
  option: NightTargetOption;
  slot: PlazaFigureSlot;
  accentHex: string;
  ringHex: string;
  isHovered: boolean;
  isSelected: boolean;
  isLocked: boolean;
  canInteract: boolean;
  contactShadowMap: THREE.CanvasTexture;
  isSoftwareGl: boolean;
  reducedMotion: boolean;
  onHoverChange: (userId: string | null) => void;
  onSelect: (userId: string) => void;
}

const SilhouetteHeadwear: React.FC<{ preset: AvatarPreset; dimmed: boolean }> = ({
  preset,
  dimmed,
}) => {
  const hatColor = dimmed ? '#161922' : preset.coat;
  const bandColor = dimmed ? '#334155' : preset.accent;

  switch (preset.hat) {
    case 'fedora':
      return (
        <group position={[0, 0.145, 0]} rotation={[0.08, 0, -0.05]}>
          <mesh scale={[1.05, 1, 1.2]}>
            <cylinderGeometry args={[0.25, 0.27, 0.026, 18]} />
            <meshStandardMaterial color={hatColor} roughness={0.76} metalness={0.08} />
          </mesh>
          <mesh position={[0, 0.085, 0]} scale={[0.92, 1, 1.05]}>
            <cylinderGeometry args={[0.135, 0.165, 0.16, 16]} />
            <meshStandardMaterial color={hatColor} roughness={0.74} metalness={0.08} />
          </mesh>
          <mesh position={[0, 0.032, 0]} scale={[0.95, 1, 1.07]}>
            <cylinderGeometry args={[0.162, 0.167, 0.032, 16]} />
            <meshStandardMaterial color={bandColor} roughness={0.34} metalness={0.35} />
          </mesh>
        </group>
      );

    case 'homburg':
      return (
        <group position={[0, 0.15, 0]}>
          <mesh position={[0, 0.004, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.21, 0.024, 8, 20]} />
            <meshStandardMaterial color={hatColor} roughness={0.72} metalness={0.1} />
          </mesh>
          <mesh position={[0, 0.1, 0]}>
            <cylinderGeometry args={[0.14, 0.16, 0.19, 16]} />
            <meshStandardMaterial color={hatColor} roughness={0.72} metalness={0.1} />
          </mesh>
          <mesh position={[0, 0.035, 0]}>
            <cylinderGeometry args={[0.158, 0.162, 0.032, 16]} />
            <meshStandardMaterial color={bandColor} roughness={0.28} metalness={0.62} />
          </mesh>
        </group>
      );

    case 'beret':
      return (
        <group position={[0.03, 0.155, -0.01]} rotation={[0.05, 0, -0.25]}>
          <mesh scale={[1.15, 0.42, 1.15]}>
            <sphereGeometry args={[0.185, 16, 12]} />
            <meshStandardMaterial color={hatColor} roughness={0.85} metalness={0.04} />
          </mesh>
          <mesh position={[0, 0.085, 0]}>
            <cylinderGeometry args={[0.01, 0.014, 0.045, 8]} />
            <meshStandardMaterial color={bandColor} roughness={0.4} metalness={0.3} />
          </mesh>
        </group>
      );

    case 'cap':
      return (
        <group position={[0, 0.138, 0.01]}>
          <mesh scale={[1.02, 0.62, 1.08]}>
            <sphereGeometry args={[0.175, 16, 10]} />
            <meshStandardMaterial color={hatColor} roughness={0.8} metalness={0.05} />
          </mesh>
          <mesh position={[0, -0.025, 0.155]} rotation={[0.18, 0, 0]} scale={[1.1, 0.25, 1.0]}>
            <cylinderGeometry
              args={[0.13, 0.14, 0.05, 14, 1, false, -Math.PI * 0.55, Math.PI * 1.1]}
            />
            <meshStandardMaterial color={bandColor} roughness={0.42} metalness={0.2} />
          </mesh>
        </group>
      );

    case 'veil':
      return (
        <group position={[0, 0.15, 0]} rotation={[0.06, 0, 0.08]}>
          <mesh scale={[1.2, 1, 1.1]}>
            <cylinderGeometry args={[0.26, 0.28, 0.022, 18]} />
            <meshStandardMaterial color={hatColor} roughness={0.68} metalness={0.14} />
          </mesh>
          <mesh position={[0, 0.065, 0]}>
            <cylinderGeometry args={[0.13, 0.16, 0.12, 16]} />
            <meshStandardMaterial color={hatColor} roughness={0.68} metalness={0.14} />
          </mesh>
          <mesh position={[0, 0.028, 0]}>
            <cylinderGeometry args={[0.155, 0.16, 0.028, 16]} />
            <meshStandardMaterial color={bandColor} roughness={0.32} metalness={0.45} />
          </mesh>
        </group>
      );

    case 'none':
    default:
      return (
        <group position={[0, 0.12, -0.02]}>
          <mesh scale={[1.02, 0.68, 1.06]}>
            <sphereGeometry args={[0.155, 14, 10]} />
            <meshStandardMaterial color="#181B24" roughness={0.36} metalness={0.2} />
          </mesh>
        </group>
      );
  }
};

/**
 * Interactive 3D Noir Suspect Silhouette grounded flush on the wet plaza cobblestones (y = 0).
 * Built as a 9-part composite procedural figure synced bi-directionally with HUD target cards.
 */
export const NightSuspectFigure3D: React.FC<NightSuspectFigure3DProps> = ({
  option,
  slot,
  accentHex,
  ringHex,
  isHovered,
  isSelected,
  isLocked,
  canInteract,
  contactShadowMap,
  isSoftwareGl,
  reducedMotion,
  onHoverChange,
  onSelect,
}) => {
  const figureGroupRef = useRef<THREE.Group>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const beamRef = useRef<THREE.Mesh>(null);

  const preset = AVATAR_PRESETS[option.player.avatar_id % AVATAR_PRESETS.length] ?? AVATAR_PRESETS[0];
  const highlighted = isHovered || isSelected || isLocked;
  const dimmed = canInteract && !option.eligible && !option.isMafiaAlly && !isLocked;

  const nameplateTag = useMemo(() => {
    if (isLocked) return 'Locked';
    if (isSelected) return 'Selected';
    if (option.allyVoters.length > 0) {
      const hasBoss = option.allyVoters.some((v) => v.isGodfather);
      return hasBoss
        ? `Boss +${option.allyVoters.length}`
        : `Syndicate (${option.allyVoters.length})`;
    }
    if (option.isMafiaAlly) return option.isMe ? 'You · Mafia' : 'Syndicate';
    if (option.isMe) return 'You';
    if (option.disabledReason) return 'Unavailable';
    return null;
  }, [
    isLocked,
    isSelected,
    option.allyVoters,
    option.isMafiaAlly,
    option.isMe,
    option.disabledReason,
  ]);

  const nameplateTex = useMemo(
    () =>
      createSuspectNameplateTexture({
        username: option.player.username,
        tag: nameplateTag,
        accentHex,
        highlighted,
        locked: isLocked,
        dimmed,
      }),
    [option.player.username, nameplateTag, accentHex, highlighted, isLocked, dimmed]
  );

  useEffect(() => {
    return () => {
      nameplateTex.dispose();
    };
  }, [nameplateTex]);

  useEffect(() => {
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, []);

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.1);
    const t = clock.getElapsedTime();

    if (figureGroupRef.current) {
      // Subtle poised lift on focus/selection without detaching shadow
      const targetScale = isLocked ? 1.055 : isSelected ? 1.04 : isHovered ? 1.025 : 1.0;
      const s = THREE.MathUtils.damp(figureGroupRef.current.scale.x, targetScale, 8, dt);
      figureGroupRef.current.scale.set(s, s, s);

      if (!reducedMotion) {
        const sway = Math.sin(t * 1.15 + option.player.seat * 1.3) * 0.018;
        figureGroupRef.current.rotation.z = sway;
      }
    }

    if (ringRef.current) {
      const targetRingScale = isLocked ? 1.08 : isSelected ? 1.15 : isHovered ? 1.1 : 0.94;
      const rs = THREE.MathUtils.damp(ringRef.current.scale.x, targetRingScale, 9, dt);
      ringRef.current.scale.set(rs, rs, 1);
    }

    if (beamRef.current) {
      const mat = beamRef.current.material as THREE.MeshBasicMaterial;
      const targetOpacity = isLocked ? 0.24 : isSelected ? 0.16 : isHovered ? 0.09 : 0;
      mat.opacity = THREE.MathUtils.damp(mat.opacity, targetOpacity, 8, dt);
    }
  });

  const handlePointerOver = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (canInteract && option.eligible) {
      document.body.style.cursor = 'pointer';
      onHoverChange(option.player.user_id);
    }
  };

  const handlePointerOut = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    document.body.style.cursor = 'auto';
    onHoverChange(null);
  };

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (canInteract && option.eligible) {
      onSelect(option.player.user_id);
    }
  };

  const coatColor = dimmed ? '#181C26' : preset.coat;
  const accentColor = dimmed ? '#3A4356' : preset.accent;
  const ringOpacity = isLocked
    ? 0.95
    : isSelected
      ? 0.88
      : isHovered
        ? 0.72
        : option.allyVoters.length > 0
          ? 0.62
          : option.eligible && canInteract
            ? 0.26
            : 0.08;

  const hasGodfatherVote = option.allyVoters.some((v) => v.isGodfather);

  return (
    <group position={[slot.x, slot.y, slot.z]} rotation={[0, slot.rotationY, 0]}>
      {/* Grounded radial contact shadow disc */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, 0]}>
        <circleGeometry args={[0.62, 20]} />
        <meshBasicMaterial map={contactShadowMap} transparent opacity={0.68} depthWrite={false} />
      </mesh>

      {/* Interactive role-colored ground ring (disjoint Y = 0.024, zero Z-fighting) */}
      <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.024, 0]}>
        <ringGeometry args={[0.48, isLocked || isSelected ? 0.62 : 0.56, 32]} />
        <meshBasicMaterial
          color={option.allyVoters.length > 0 && !isSelected && !isLocked ? '#E0243F' : ringHex}
          transparent
          opacity={ringOpacity}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Soft translucent vertical focus / lock-in beacon */}
      <mesh ref={beamRef} position={[0, 1.45, 0]}>
        <cylinderGeometry args={[0.38, 0.56, 2.85, 18, 1, true]} />
        <meshBasicMaterial
          color={accentHex}
          transparent
          opacity={0}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Composite 9-part Noir Figure (bottom-center grounded at y = 0) */}
      <group ref={figureGroupRef}>
        {/* Boots / Shoes */}
        <mesh position={[-0.1, 0.07, 0.04]} castShadow={!isSoftwareGl}>
          <boxGeometry args={[0.12, 0.14, 0.24]} />
          <meshStandardMaterial color="#0D0F15" roughness={0.34} metalness={0.22} />
        </mesh>
        <mesh position={[0.1, 0.07, 0.04]} castShadow={!isSoftwareGl}>
          <boxGeometry args={[0.12, 0.14, 0.24]} />
          <meshStandardMaterial color="#0D0F15" roughness={0.34} metalness={0.22} />
        </mesh>

        {/* Tailored Trousers */}
        <mesh position={[-0.1, 0.42, 0]} castShadow={!isSoftwareGl}>
          <cylinderGeometry args={[0.085, 0.075, 0.62, 10]} />
          <meshStandardMaterial color="#131620" roughness={0.82} metalness={0.05} />
        </mesh>
        <mesh position={[0.1, 0.42, 0]} castShadow={!isSoftwareGl}>
          <cylinderGeometry args={[0.085, 0.075, 0.62, 10]} />
          <meshStandardMaterial color="#131620" roughness={0.82} metalness={0.05} />
        </mesh>

        {/* Flared Noir Trench Coat Skirt & Torso */}
        <mesh position={[0, 0.94, 0]} castShadow={!isSoftwareGl}>
          <cylinderGeometry args={[0.25, 0.34, 0.88, 16]} />
          <meshStandardMaterial
            color={coatColor}
            emissive={highlighted ? accentHex : '#000000'}
            emissiveIntensity={isLocked ? 0.18 : isSelected ? 0.14 : isHovered ? 0.08 : 0}
            roughness={0.78}
            metalness={0.08}
          />
        </mesh>

        {/* Broad Trench Coat Shoulders */}
        <mesh position={[0, 1.36, 0]} scale={[1.38, 0.45, 0.82]} castShadow={!isSoftwareGl}>
          <sphereGeometry args={[0.23, 16, 10]} />
          <meshStandardMaterial color={coatColor} roughness={0.76} metalness={0.08} />
        </mesh>

        {/* Upturned Collar & Accent Scarf/Lapel */}
        <mesh position={[0, 1.44, -0.02]}>
          <cylinderGeometry args={[0.145, 0.165, 0.13, 14, 1, true, Math.PI * 0.2, Math.PI * 1.6]} />
          <meshStandardMaterial
            color={coatColor}
            roughness={0.72}
            metalness={0.1}
            side={THREE.DoubleSide}
          />
        </mesh>
        <mesh position={[0, 1.31, 0.17]}>
          <boxGeometry args={[0.08, 0.34, 0.035]} />
          <meshStandardMaterial color={accentColor} roughness={0.34} metalness={0.32} />
        </mesh>

        {/* Sculpted Shadowed Head & Matching Noir Headwear */}
        <group position={[0, 1.63, 0]}>
          <mesh castShadow={!isSoftwareGl}>
            <sphereGeometry args={[0.155, 16, 14]} />
            <meshStandardMaterial
              color={dimmed ? '#3A3E4A' : '#7B746D'}
              roughness={0.68}
              metalness={0.06}
            />
          </mesh>
          <SilhouetteHeadwear preset={preset} dimmed={dimmed} />
        </group>

        {/* Mafia Ally Consensus Marker (floating crimson/gold diamond above hat) */}
        {option.allyVoters.length > 0 && (
          <mesh position={[0, 2.08, 0]} rotation={[0, Math.PI / 4, 0]}>
            <octahedronGeometry args={[0.095, 0]} />
            <meshStandardMaterial
              color={hasGodfatherVote ? '#D4AF37' : '#E0243F'}
              emissive={hasGodfatherVote ? '#D4AF37' : '#E0243F'}
              emissiveIntensity={1.1}
              roughness={0.22}
              metalness={0.75}
            />
          </mesh>
        )}
      </group>

      {/* Compact Diegetic Nameplate Sprite (no DOM-over-WebGL jitter) */}
      <sprite position={[0, 2.38, 0]} scale={[1.55, 0.42, 1]}>
        <spriteMaterial map={nameplateTex} transparent depthWrite={false} />
      </sprite>

      {/* Invisible simplified proxy cylinder for clean, zero-stutter pointer raycasting */}
      <mesh
        position={[0, 1.05, 0]}
        onPointerOver={handlePointerOver}
        onPointerOut={handlePointerOut}
        onClick={handleClick}
      >
        <cylinderGeometry args={[0.52, 0.52, 2.15, 8]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
};
