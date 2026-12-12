import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { RoleRevealTheme } from './roleRevealThemes';
import type { CardKinematics } from './revealStateMachine';

interface RoleEmblem3DProps {
  theme: RoleRevealTheme;
  kinematicsRef: React.MutableRefObject<CardKinematics>;
  isSoftwareGl: boolean;
  reducedMotion: boolean;
}

/**
 * Shared ExtrudeGeometry builders for crisp beveled 3D role emblems.
 */
function buildShieldGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.48);
  shape.bezierCurveTo(0.24, 0.48, 0.42, 0.36, 0.42, 0.24);
  shape.lineTo(0.38, -0.14);
  shape.bezierCurveTo(0.34, -0.34, 0.14, -0.46, 0, -0.54);
  shape.bezierCurveTo(-0.14, -0.46, -0.34, -0.34, -0.38, -0.14);
  shape.lineTo(-0.42, 0.24);
  shape.bezierCurveTo(-0.42, 0.36, -0.24, 0.48, 0, 0.48);

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.075,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.022,
    bevelSegments: 3,
    curveSegments: 16,
  });
  geom.center();
  return geom;
}

function buildStarGeometry(points: number, outerR: number, innerR: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.055,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.016,
    bevelSegments: 2,
  });
  geom.center();
  return geom;
}

function buildDaggerBladeGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.56);
  shape.lineTo(0.085, 0.02);
  shape.lineTo(0.052, -0.18);
  shape.lineTo(-0.052, -0.18);
  shape.lineTo(-0.085, 0.02);
  shape.closePath();

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.032,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.012,
    bevelSegments: 2,
  });
  geom.center();
  return geom;
}

/**
 * Floating composite 3–10 part procedural 3D role emblem hovering cleanly in front
 * of the embossed card face with subtle oscillation and material contrast.
 */
export const RoleEmblem3D: React.FC<RoleEmblem3DProps> = ({
  theme,
  kinematicsRef,
  isSoftwareGl,
  reducedMotion,
}) => {
  const rootRef = useRef<THREE.Group>(null);
  const orbitRingRef = useRef<THREE.Mesh>(null);

  const customGeometries = useMemo(() => {
    const shield = theme.emblem === 'doctor_shield' ? buildShieldGeometry() : null;
    const star = theme.emblem === 'detective_lens' ? buildStarGeometry(6, 0.34, 0.16) : null;
    const blade = theme.emblem === 'mafia_dagger' ? buildDaggerBladeGeometry() : null;
    return { shield, star, blade };
  }, [theme.emblem]);

  useEffect(() => {
    return () => {
      customGeometries.shield?.dispose();
      customGeometries.star?.dispose();
      customGeometries.blade?.dispose();
    };
  }, [customGeometries]);

  useFrame((state, rawDelta) => {
    const group = rootRef.current;
    if (!group) return;

    const emergence = kinematicsRef.current.emblemEmergence;
    const dt = Math.min(rawDelta, 0.05);
    const t = state.clock.elapsedTime;
    const targetScale = emergence > 0.01 ? 0.25 + emergence * 0.75 : 0.0001;
    const nextScale = isSoftwareGl
      ? targetScale
      : THREE.MathUtils.damp(group.scale.x, targetScale, 8, dt);

    group.scale.setScalar(nextScale);
    group.visible = nextScale > 0.02;

    const floatZ = 0.12 + emergence * 0.14 + (reducedMotion || isSoftwareGl ? 0 : Math.sin(t * 2.2) * 0.025);
    group.position.z = floatZ;

    if (!reducedMotion && !isSoftwareGl) {
      group.rotation.y = Math.sin(t * 1.15) * 0.22;
      group.rotation.x = Math.cos(t * 0.9) * 0.08;
      if (orbitRingRef.current) {
        orbitRingRef.current.rotation.z = t * 0.45;
      }
    } else {
      group.rotation.set(0.06, 0.14, 0);
    }
  });

  // -------------------------------------------------------------------------
  // 1. GODFATHER — Crimson & Gold Royal Crown Signet
  // -------------------------------------------------------------------------
  if (theme.emblem === 'godfather_crown') {
    const spikeAngles = [0, 1, 2, 3, 4].map((i) => (i / 5) * Math.PI * 2);
    return (
      <group ref={rootRef}>
        {/* Outer royal gold orbiting filigree ring */}
        <mesh ref={orbitRingRef} position={[0, 0, -0.05]}>
          <torusGeometry args={[0.56, 0.02, 12, 36]} />
          <meshStandardMaterial
            color="#E8C55B"
            metalness={0.94}
            roughness={0.18}
            emissive="#8F6A14"
            emissiveIntensity={0.25}
          />
        </mesh>

        {/* Sculpted crown assembly pitched slightly toward viewer */}
        <group position={[0, -0.06, 0.04]} rotation={[0.28, 0, 0]}>
          {/* Crown gold base band */}
          <mesh position={[0, -0.1, 0]}>
            <cylinderGeometry args={[0.32, 0.28, 0.16, 24]} />
            <meshStandardMaterial color="#E5C158" metalness={0.95} roughness={0.18} />
          </mesh>
          {/* Crimson enameled center trim band */}
          <mesh position={[0, -0.1, 0]}>
            <cylinderGeometry args={[0.326, 0.292, 0.055, 24]} />
            <meshStandardMaterial
              color="#B3122B"
              metalness={0.35}
              roughness={0.32}
              emissive="#5A0614"
              emissiveIntensity={0.45}
            />
          </mesh>
          {/* Plush dark crimson velvet crown cap */}
          <mesh position={[0, 0.02, 0]} scale={[1, 0.72, 1]}>
            <sphereGeometry args={[0.27, 20, 14]} />
            <meshStandardMaterial color="#6D0A1B" metalness={0.1} roughness={0.82} />
          </mesh>
          {/* 5 Golden crown spikes + pearl/gold finials */}
          {spikeAngles.map((ang, idx) => {
            const x = Math.sin(ang) * 0.285;
            const z = Math.cos(ang) * 0.285;
            return (
              <group key={idx} position={[x, 0.09, z]} rotation={[Math.cos(ang) * 0.16, 0, -Math.sin(ang) * 0.16]}>
                <mesh>
                  <coneGeometry args={[0.065, 0.28, 8]} />
                  <meshStandardMaterial color="#F1D98C" metalness={0.94} roughness={0.16} />
                </mesh>
                <mesh position={[0, 0.15, 0]}>
                  <sphereGeometry args={[0.036, 12, 10]} />
                  <meshStandardMaterial
                    color="#FFF1C2"
                    metalness={0.92}
                    roughness={0.12}
                    emissive="#D4AF37"
                    emissiveIntensity={0.35}
                  />
                </mesh>
              </group>
            );
          })}
          {/* Radiant front crimson ruby cabochon centerpiece */}
          <mesh position={[0, -0.09, 0.31]}>
            <octahedronGeometry args={[0.075, 1]} />
            <meshStandardMaterial
              color="#E0243F"
              metalness={0.25}
              roughness={0.1}
              emissive="#990D22"
              emissiveIntensity={0.85}
            />
          </mesh>
        </group>
      </group>
    );
  }

  // -------------------------------------------------------------------------
  // 2. MAFIA — Crossed Crimson & Brushed Steel Syndicate Stiletto Crest
  // -------------------------------------------------------------------------
  if (theme.emblem === 'mafia_dagger' && customGeometries.blade) {
    const bladeGeometry = customGeometries.blade;
    return (
      <group ref={rootRef}>
        {/* Crimson-edged outer syndicate ring */}
        <mesh ref={orbitRingRef} position={[0, 0, -0.04]}>
          <torusGeometry args={[0.52, 0.03, 12, 36]} />
          <meshStandardMaterial
            color="#A61C31"
            metalness={0.78}
            roughness={0.28}
            emissive="#4A0712"
            emissiveIntensity={0.45}
          />
        </mesh>

        {/* Crossed pair of stilettos */}
        {[-0.56, 0.56].map((tilt, idx) => (
          <group key={idx} rotation={[0, 0, tilt]} position={[0, 0.04, idx === 0 ? 0.02 : 0.07]}>
            <mesh geometry={bladeGeometry} position={[0, 0.18, 0]}>
              <meshStandardMaterial color="#D4D8E0" metalness={0.92} roughness={0.18} />
            </mesh>
            {/* Crossguard */}
            <mesh position={[0, -0.14, 0]}>
              <boxGeometry args={[0.3, 0.042, 0.055]} />
              <meshStandardMaterial color="#B89140" metalness={0.9} roughness={0.25} />
            </mesh>
            {/* Wrapped obsidian grip */}
            <mesh position={[0, -0.32, 0]}>
              <cylinderGeometry args={[0.036, 0.03, 0.3, 12]} />
              <meshStandardMaterial color="#1E1B24" metalness={0.15} roughness={0.82} />
            </mesh>
            {/* Crimson pommel jewel */}
            <mesh position={[0, -0.49, 0]}>
              <octahedronGeometry args={[0.05, 0]} />
              <meshStandardMaterial
                color="#E0243F"
                metalness={0.35}
                roughness={0.16}
                emissive="#8F0E22"
                emissiveIntensity={0.75}
              />
            </mesh>
          </group>
        ))}

        {/* Central crimson medallion rivet */}
        <mesh position={[0, -0.04, 0.12]}>
          <octahedronGeometry args={[0.095, 0]} />
          <meshStandardMaterial
            color="#E0243F"
            metalness={0.3}
            roughness={0.14}
            emissive="#990D22"
            emissiveIntensity={0.8}
          />
        </mesh>
      </group>
    );
  }

  // -------------------------------------------------------------------------
  // 3. DETECTIVE — Sapphire Magnifying Lens & 6-Point Precinct Star
  // -------------------------------------------------------------------------
  if (theme.emblem === 'detective_lens' && customGeometries.star) {
    return (
      <group ref={rootRef}>
        {/* Outer precision radar ring */}
        <mesh ref={orbitRingRef} position={[0, 0, -0.05]}>
          <torusGeometry args={[0.56, 0.018, 12, 36]} />
          <meshStandardMaterial
            color="#60A5FA"
            metalness={0.86}
            roughness={0.22}
            emissive="#1D4ED8"
            emissiveIntensity={0.4}
          />
        </mesh>

        {/* Sculpted 6-point metallic precinct star behind lens */}
        <mesh geometry={customGeometries.star} position={[-0.08, 0.08, -0.01]}>
          <meshStandardMaterial
            color="#CBD5E1"
            metalness={0.92}
            roughness={0.22}
            emissive="#1E3A8A"
            emissiveIntensity={0.25}
          />
        </mesh>

        {/* Magnifying glass pitched dynamically over the star */}
        <group position={[0.06, 0.04, 0.09]} rotation={[0, 0, -0.52]}>
          {/* Steel bezel ring */}
          <mesh>
            <torusGeometry args={[0.31, 0.042, 14, 32]} />
            <meshStandardMaterial color="#93C5FD" metalness={0.92} roughness={0.18} />
          </mesh>
          {/* Optical sapphire lens disk (uses standard material on software WebGL to avoid physical shader compile) */}
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.29, 0.29, 0.022, 28]} />
            {isSoftwareGl ? (
              <meshStandardMaterial
                color="#93C5FD"
                metalness={0.2}
                roughness={0.14}
                transparent
                opacity={0.42}
                emissive="#1D4ED8"
                emissiveIntensity={0.28}
              />
            ) : (
              <meshPhysicalMaterial
                color="#93C5FD"
                metalness={0.05}
                roughness={0.08}
                transmission={0.85}
                transparent
                opacity={0.92}
                ior={1.52}
                thickness={0.4}
                clearcoat={1}
                emissive="#1D4ED8"
                emissiveIntensity={0.22}
              />
            )}
          </mesh>
          {/* Handle ferrule & dark walnut grip */}
          <mesh position={[0, -0.36, 0]}>
            <cylinderGeometry args={[0.046, 0.04, 0.1, 12]} />
            <meshStandardMaterial color="#CBD5E1" metalness={0.9} roughness={0.2} />
          </mesh>
          <mesh position={[0, -0.58, 0]}>
            <cylinderGeometry args={[0.052, 0.042, 0.36, 14]} />
            <meshStandardMaterial color="#272024" metalness={0.12} roughness={0.78} />
          </mesh>
        </group>
      </group>
    );
  }

  // -------------------------------------------------------------------------
  // 4. DOCTOR — Emerald Heraldic Shield & Raised Platinum Cross
  // -------------------------------------------------------------------------
  if (theme.emblem === 'doctor_shield' && customGeometries.shield) {
    return (
      <group ref={rootRef}>
        {/* Restorative emerald aura ring */}
        <mesh ref={orbitRingRef} position={[0, 0, -0.05]}>
          <torusGeometry args={[0.56, 0.02, 12, 36]} />
          <meshStandardMaterial
            color="#34D399"
            metalness={0.85}
            roughness={0.22}
            emissive="#065F46"
            emissiveIntensity={0.5}
          />
        </mesh>

        {/* Beveled heraldic shield */}
        <mesh geometry={customGeometries.shield} position={[0, 0, 0.01]}>
          <meshStandardMaterial
            color="#0B3B2B"
            metalness={0.55}
            roughness={0.28}
            emissive="#064E3B"
            emissiveIntensity={0.35}
          />
        </mesh>

        {/* Raised platinum & luminous emerald medical cross */}
        <group position={[0, 0.02, 0.09]}>
          <mesh>
            <boxGeometry args={[0.14, 0.44, 0.055]} />
            <meshStandardMaterial
              color="#D1FAE5"
              metalness={0.88}
              roughness={0.16}
              emissive="#10B981"
              emissiveIntensity={0.42}
            />
          </mesh>
          <mesh>
            <boxGeometry args={[0.44, 0.14, 0.055]} />
            <meshStandardMaterial
              color="#D1FAE5"
              metalness={0.88}
              roughness={0.16}
              emissive="#10B981"
              emissiveIntensity={0.42}
            />
          </mesh>
          <mesh position={[0, 0, 0.032]}>
            <octahedronGeometry args={[0.068, 0]} />
            <meshStandardMaterial
              color="#34D399"
              metalness={0.4}
              roughness={0.12}
              emissive="#10B981"
              emissiveIntensity={0.9}
            />
          </mesh>
        </group>
      </group>
    );
  }

  // -------------------------------------------------------------------------
  // 5. CIVILIAN — Warm Golden Noir Street Lantern Crest
  // -------------------------------------------------------------------------
  if (theme.emblem === 'civilian_lantern') {
    const ribAngles = [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2];
    return (
      <group ref={rootRef}>
        <mesh ref={orbitRingRef} position={[0, 0, -0.05]}>
          <torusGeometry args={[0.54, 0.02, 12, 36]} />
          <meshStandardMaterial
            color="#D4AF37"
            metalness={0.9}
            roughness={0.22}
            emissive="#785A14"
            emissiveIntensity={0.3}
          />
        </mesh>

        <group position={[0, -0.02, 0.04]}>
          {/* Lantern peaked brass hood */}
          <mesh position={[0, 0.34, 0]}>
            <coneGeometry args={[0.26, 0.22, 6]} />
            <meshStandardMaterial color="#D4AF37" metalness={0.92} roughness={0.24} />
          </mesh>
          {/* Top hanging ring */}
          <mesh position={[0, 0.48, 0]}>
            <torusGeometry args={[0.065, 0.018, 10, 20]} />
            <meshStandardMaterial color="#F1D98C" metalness={0.92} roughness={0.2} />
          </mesh>
          {/* Warm glowing amber lantern glass core */}
          <mesh position={[0, 0.04, 0]}>
            <cylinderGeometry args={[0.17, 0.14, 0.38, 6]} />
            <meshStandardMaterial
              color="#FDE68A"
              metalness={0.1}
              roughness={0.2}
              emissive="#F59E0B"
              emissiveIntensity={1.2}
            />
          </mesh>
          {/* Dark wrought-iron protective cage ribs */}
          {ribAngles.map((ang, idx) => (
            <mesh key={idx} position={[Math.cos(ang) * 0.185, 0.04, Math.sin(ang) * 0.185]}>
              <cylinderGeometry args={[0.016, 0.016, 0.42, 8]} />
              <meshStandardMaterial color="#27242C" metalness={0.75} roughness={0.48} />
            </mesh>
          ))}
          {/* Lantern pedestal base */}
          <mesh position={[0, -0.2, 0]}>
            <cylinderGeometry args={[0.2, 0.24, 0.12, 6]} />
            <meshStandardMaterial color="#B59030" metalness={0.9} roughness={0.28} />
          </mesh>
        </group>
      </group>
    );
  }

  // -------------------------------------------------------------------------
  // 6. GENERIC / FUTURE ROLE — Faceted Metallic Gyro Medallion
  // -------------------------------------------------------------------------
  return (
    <group ref={rootRef}>
      <mesh ref={orbitRingRef} position={[0, 0, -0.02]}>
        <torusGeometry args={[0.5, 0.024, 12, 36]} />
        <meshStandardMaterial
          color={theme.frameColor}
          metalness={0.9}
          roughness={0.2}
          emissive={theme.keyLightColor}
          emissiveIntensity={0.3}
        />
      </mesh>
      <mesh rotation={[Math.PI / 3, Math.PI / 4, 0]}>
        <torusGeometry args={[0.36, 0.018, 12, 32]} />
        <meshStandardMaterial color={theme.accentColor} metalness={0.85} roughness={0.22} />
      </mesh>
      <mesh position={[0, 0, 0.05]}>
        <octahedronGeometry args={[0.22, 0]} />
        <meshStandardMaterial
          color={theme.accentColor}
          metalness={0.5}
          roughness={0.14}
          emissive={theme.keyLightColor}
          emissiveIntensity={0.65}
        />
      </mesh>
    </group>
  );
};
