import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { NEUTRAL_SUSPENSE_COLORS, type RoleRevealTheme } from './roleRevealThemes';
import type { CardKinematics } from './revealStateMachine';

interface RoleParticles3DProps {
  theme: RoleRevealTheme;
  kinematicsRef: React.MutableRefObject<CardKinematics>;
  isSoftwareGl: boolean;
  reducedMotion: boolean;
}

interface ParticleSeed {
  angle: number;
  radius: number;
  yOffset: number;
  zOffset: number;
  speed: number;
  size: number;
  phase: number;
  useSecondary: boolean;
}

// Pre-allocated module-scope scratch objects for zero-GC per-frame updates
const _dummy = new THREE.Object3D();
const _neutralPrimary = new THREE.Color(NEUTRAL_SUSPENSE_COLORS.particlePrimary);
const _neutralSecondary = new THREE.Color(NEUTRAL_SUSPENSE_COLORS.particleSecondary);
const _rolePrimary = new THREE.Color();
const _roleSecondary = new THREE.Color();
const _blendedPrimary = new THREE.Color();
const _blendedSecondary = new THREE.Color();

/**
 * Single InstancedMesh atmospheric particle system with role-specific motion
 * signatures (rising embers, crimson ash, detective sweep motes, healing rise, golden lantern dust).
 */
export const RoleParticles3D: React.FC<RoleParticles3DProps> = ({
  theme,
  kinematicsRef,
  isSoftwareGl,
  reducedMotion,
}) => {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const count = 64;

  const seeds = useMemo<ParticleSeed[]>(() => {
    const list: ParticleSeed[] = [];
    for (let i = 0; i < count; i++) {
      // Deterministic golden-ratio spiral distribution (reproducible across renders)
      const frac = (i + 0.5) / count;
      const angle = i * 2.3999632;
      const radius = 1.15 + Math.sqrt(frac) * 2.9;
      list.push({
        angle,
        radius,
        yOffset: ((i * 37) % 100) / 100 * 5.2 - 2.2,
        zOffset: (((i * 53) % 100) / 100 - 0.5) * 3.4 - 0.6,
        speed: 0.22 + ((i * 19) % 100) / 100 * 0.45,
        size: 0.018 + ((i * 29) % 100) / 100 * 0.026,
        phase: (i * 1.7) % (Math.PI * 2),
        useSecondary: i % 3 === 0,
      });
    }
    return list;
  }, [count]);

  const geometry = useMemo(() => new THREE.OctahedronGeometry(1, 0), []);
  const material = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    []
  );

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useFrame((state) => {
    const inst = meshRef.current;
    if (!inst) return;

    const k = kinematicsRef.current;
    const t = reducedMotion ? 1.2 : state.clock.elapsedTime;
    const mix = k.roleAtmosphereMix;
    const burst = k.particleBurst;

    _rolePrimary.set(theme.particlePrimary);
    _roleSecondary.set(theme.particleSecondary);
    _blendedPrimary.copy(_neutralPrimary).lerp(_rolePrimary, mix);
    _blendedSecondary.copy(_neutralSecondary).lerp(_roleSecondary, mix);

    for (let i = 0; i < count; i++) {
      const s = seeds[i];
      let x = Math.cos(s.angle + t * 0.12 * s.speed) * s.radius;
      let y = s.yOffset;
      let z = s.zOffset;

      if (theme.particleBehavior === 'embers_and_gold' || theme.particleBehavior === 'healing_rise') {
        // Rising embers / healing motes wrapping cleanly vertically
        const riseSpeed = theme.particleBehavior === 'embers_and_gold' ? 0.65 : 0.48;
        y = ((((s.yOffset + t * s.speed * riseSpeed) + 2.4) % 5.2) + 5.2) % 5.2 - 2.4;
        x += Math.sin(t * 1.4 + s.phase) * 0.16;
      } else if (theme.particleBehavior === 'crimson_ash') {
        // Sinister drifting embers & falling ash
        y = ((((s.yOffset - t * s.speed * 0.34) + 2.4) % 5.2) + 5.2) % 5.2 - 2.4;
        x += Math.cos(t * 0.9 + s.phase) * 0.24;
      } else if (theme.particleBehavior === 'investigation_sweep') {
        // Cool horizontal scanning sweep lines
        x = Math.cos(s.angle + t * 0.32 * s.speed) * (s.radius * 1.08);
        y = s.yOffset + Math.sin(t * 1.2 + s.phase) * 0.12;
      } else {
        // Warm golden lantern motes / silver drift
        y = s.yOffset + Math.sin(t * 0.75 * s.speed + s.phase) * 0.38;
        x += Math.cos(t * 0.55 + s.phase) * 0.18;
      }

      // Outward burst impulse right at the flip midpoint
      if (burst > 0.01) {
        const radialBoost = 1 + burst * 0.55;
        x *= radialBoost;
        y += burst * (s.yOffset > 0 ? 0.32 : -0.18);
      }

      const twinkle = 0.72 + Math.sin(t * 2.6 + s.phase) * 0.28;
      const scale = s.size * (1 + burst * 0.65) * twinkle;

      _dummy.position.set(x, y + 0.35, z);
      _dummy.rotation.set(t * 0.5 + s.phase, t * 0.7 + s.phase, 0);
      _dummy.scale.setScalar(scale);
      _dummy.updateMatrix();
      inst.setMatrixAt(i, _dummy.matrix);
      inst.setColorAt(i, s.useSecondary ? _blendedSecondary : _blendedPrimary);
    }

    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, material, count]}
      frustumCulled={false}
    />
  );
};
