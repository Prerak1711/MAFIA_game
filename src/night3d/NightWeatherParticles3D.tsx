import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';

interface NightWeatherParticles3DProps {
  accentHex: string;
  reducedMotion: boolean;
}

const RAIN_COUNT = 150;
const MOTE_COUNT = 44;

// Pre-allocated scratch helpers for zero-GC animation loop
const _dummy = new THREE.Object3D();

interface RainSeed {
  x: number;
  y: number;
  z: number;
  speed: number;
  len: number;
}

interface MoteSeed {
  x: number;
  y: number;
  z: number;
  driftX: number;
  driftY: number;
  phase: number;
  scale: number;
}

/**
 * GPU-efficient InstancedMesh nocturnal rain streaks + drifting moonlit mist motes.
 */
export const NightWeatherParticles3D: React.FC<NightWeatherParticles3DProps> = ({
  accentHex,
  reducedMotion,
}) => {
  const rainRef = useRef<THREE.InstancedMesh>(null);
  const moteRef = useRef<THREE.InstancedMesh>(null);

  const { rainSeeds, moteSeeds } = useMemo(() => {
    let seed = 1947;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const rSeeds: RainSeed[] = Array.from({ length: RAIN_COUNT }, () => ({
      x: (rand() - 0.5) * 22,
      y: rand() * 11,
      z: -15 + rand() * 19,
      speed: 8.5 + rand() * 4.5,
      len: 0.38 + rand() * 0.32,
    }));

    const mSeeds: MoteSeed[] = Array.from({ length: MOTE_COUNT }, () => ({
      x: (rand() - 0.5) * 14,
      y: 0.35 + rand() * 4.2,
      z: -10 + rand() * 13,
      driftX: (rand() - 0.5) * 0.35,
      driftY: 0.14 + rand() * 0.22,
      phase: rand() * Math.PI * 2,
      scale: 0.014 + rand() * 0.014,
    }));

    return { rainSeeds: rSeeds, moteSeeds: mSeeds };
  }, []);

  // Populate initial transforms immediately so even demand-mode first frame shows rich atmosphere
  useEffect(() => {
    if (rainRef.current) {
      for (let i = 0; i < RAIN_COUNT; i++) {
        const r = rainSeeds[i];
        _dummy.position.set(r.x, r.y, r.z);
        _dummy.rotation.set(0, 0, 0.11);
        _dummy.scale.set(1, r.len, 1);
        _dummy.updateMatrix();
        rainRef.current.setMatrixAt(i, _dummy.matrix);
      }
      rainRef.current.instanceMatrix.needsUpdate = true;
    }

    if (moteRef.current) {
      for (let i = 0; i < MOTE_COUNT; i++) {
        const m = moteSeeds[i];
        _dummy.position.set(m.x, m.y, m.z);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.setScalar(m.scale);
        _dummy.updateMatrix();
        moteRef.current.setMatrixAt(i, _dummy.matrix);
      }
      moteRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [rainSeeds, moteSeeds]);

  useFrame(({ clock }, delta) => {
    if (reducedMotion) return;
    const dt = Math.min(delta, 0.1);
    const t = clock.getElapsedTime();

    if (rainRef.current) {
      for (let i = 0; i < RAIN_COUNT; i++) {
        const r = rainSeeds[i];
        r.y -= r.speed * dt;
        r.x -= r.speed * 0.11 * dt;
        if (r.y < 0.05) {
          r.y = 10.5 + (i % 5) * 0.4;
          r.x = ((i * 3.7) % 24) - 12;
        }
        _dummy.position.set(r.x, r.y, r.z);
        _dummy.rotation.set(0, 0, 0.11);
        _dummy.scale.set(1, r.len, 1);
        _dummy.updateMatrix();
        rainRef.current.setMatrixAt(i, _dummy.matrix);
      }
      rainRef.current.instanceMatrix.needsUpdate = true;
    }

    if (moteRef.current) {
      for (let i = 0; i < MOTE_COUNT; i++) {
        const m = moteSeeds[i];
        const mx = m.x + Math.sin(t * 0.45 + m.phase) * 0.55;
        const my = ((m.y + t * m.driftY) % 4.2) + 0.25;
        const mz = m.z + Math.cos(t * 0.35 + m.phase) * 0.45;
        _dummy.position.set(mx, my, mz);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.setScalar(m.scale);
        _dummy.updateMatrix();
        moteRef.current.setMatrixAt(i, _dummy.matrix);
      }
      moteRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group>
      {/* Diagonal rain streaks catching moonlight */}
      <instancedMesh ref={rainRef} args={[undefined, undefined, RAIN_COUNT]} frustumCulled={false}>
        <boxGeometry args={[0.008, 0.85, 0.008]} />
        <meshBasicMaterial color="#9BB6D8" transparent opacity={0.22} depthWrite={false} />
      </instancedMesh>

      {/* Drifting atmospheric mist / role-tinted embers */}
      <instancedMesh ref={moteRef} args={[undefined, undefined, MOTE_COUNT]} frustumCulled={false}>
        <icosahedronGeometry args={[1, 0]} />
        <meshBasicMaterial color={accentHex} transparent opacity={0.34} depthWrite={false} />
      </instancedMesh>
    </group>
  );
};
