import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { RoleRevealTheme } from './roleRevealThemes';
import type { RoleCardTextureBundle } from './cardTextures';
import type { CardKinematics } from './revealStateMachine';
import { RoleEmblem3D } from './RoleEmblem3D';

interface RoleCard3DProps {
  theme: RoleRevealTheme;
  textures: RoleCardTextureBundle;
  kinematicsRef: React.MutableRefObject<CardKinematics>;
  pointerRef: React.MutableRefObject<{ x: number; y: number }>;
  isSoftwareGl: boolean;
  reducedMotion: boolean;
  onCardClick: () => void;
}

const CARD_W = 2.15;
const CARD_H = 3.25;
const CARD_D = 0.075;
const CORNER_R = 0.14;

const _sealedRimColor = new THREE.Color('#C8A24A');
const _roleRimColor = new THREE.Color();

function createRoundedCardShape(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return s;
}

function createCardCoreGeometry(): THREE.ExtrudeGeometry {
  const shape = createRoundedCardShape(CARD_W, CARD_H, CORNER_R);
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: CARD_D,
    bevelEnabled: true,
    bevelThickness: 0.016,
    bevelSize: 0.016,
    bevelSegments: 3,
    curveSegments: 12,
  });
  geom.center();
  return geom;
}

function createMetallicRimGeometry(): THREE.ExtrudeGeometry {
  const outer = createRoundedCardShape(CARD_W + 0.035, CARD_H + 0.035, CORNER_R + 0.015);
  const hole = createRoundedCardShape(CARD_W - 0.08, CARD_H - 0.08, Math.max(0.04, CORNER_R - 0.04));
  outer.holes.push(hole);

  const geom = new THREE.ExtrudeGeometry(outer, {
    depth: CARD_D + 0.012,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 2,
    curveSegments: 12,
  });
  geom.center();
  return geom;
}

/**
 * Embossed 3D tarot-scale Role Card:
 * - Local +Z faces camera at rotationY = 0 (Sealed Syndicate Back + 3D Crimson Wax Seal)
 * - Local -Z faces camera at rotationY = Math.PI (Embossed Role Front + Floating 3D Emblem)
 */
export const RoleCard3D: React.FC<RoleCard3DProps> = ({
  theme,
  textures,
  kinematicsRef,
  pointerRef,
  isSoftwareGl,
  reducedMotion,
  onCardClick,
}) => {
  const cardGroupRef = useRef<THREE.Group>(null);
  const haloMeshRef = useRef<THREE.Mesh>(null);
  const rimMatRef = useRef<THREE.MeshStandardMaterial>(null);

  const geometries = useMemo(() => {
    const core = createCardCoreGeometry();
    const rim = createMetallicRimGeometry();
    return { core, rim };
  }, []);

  useEffect(() => {
    return () => {
      geometries.core.dispose();
      geometries.rim.dispose();
    };
  }, [geometries]);

  useFrame((_state, rawDelta) => {
    const group = cardGroupRef.current;
    if (!group) return;

    const k = kinematicsRef.current;
    const dt = Math.min(rawDelta, 0.05);

    // Subtle interactive pointer parallax once card is upright
    const parallaxScale = k.roleAtmosphereMix > 0.6 && !reducedMotion && !isSoftwareGl ? 1 : 0;
    const targetRotY = k.rotationY + pointerRef.current.x * 0.14 * parallaxScale;
    const targetRotX = k.rotationX - pointerRef.current.y * 0.09 * parallaxScale;

    if (isSoftwareGl || reducedMotion) {
      group.position.set(0, k.positionY, 0);
      group.scale.setScalar(k.scale);
      group.rotation.set(targetRotX, targetRotY, k.rotationZ);
    } else {
      group.position.y = THREE.MathUtils.damp(group.position.y, k.positionY, 10, dt);
      const nextScale = THREE.MathUtils.damp(group.scale.x, k.scale, 10, dt);
      group.scale.setScalar(nextScale);
      group.rotation.y = THREE.MathUtils.damp(group.rotation.y, targetRotY, 11, dt);
      group.rotation.x = THREE.MathUtils.damp(group.rotation.x, targetRotX, 10, dt);
      group.rotation.z = THREE.MathUtils.damp(group.rotation.z, k.rotationZ, 10, dt);
    }

    // Transition perimeter metallic rim from neutral sealed gold to role color mid-flip (zero pre-flip spoiler)
    if (rimMatRef.current) {
      _roleRimColor.set(theme.frameColor);
      rimMatRef.current.color.copy(_sealedRimColor).lerp(_roleRimColor, k.roleAtmosphereMix);
    }

    // Update backlight halo intensity softly with reveal mix
    if (haloMeshRef.current) {
      const mat = haloMeshRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.16 + k.roleAtmosphereMix * 0.42 + k.particleBurst * 0.28;
      const haloScale = 1 + k.roleAtmosphereMix * 0.18 + k.particleBurst * 0.25;
      haloMeshRef.current.scale.set(haloScale, haloScale * 1.32, 1);
    }
  });

  return (
    <group
      ref={cardGroupRef}
      onClick={(e) => {
        e.stopPropagation();
        onCardClick();
      }}
      onPointerOver={() => {
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto';
      }}
    >
      {/* Soft additive radial aura behind card */}
      <mesh ref={haloMeshRef} position={[0, 0, 0]} renderOrder={-1}>
        <planeGeometry args={[4.4, 4.4]} />
        <meshBasicMaterial
          map={textures.haloMap}
          color={theme.keyLightColor}
          transparent
          opacity={0.18}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Beveled obsidian card core */}
      <mesh geometry={geometries.core} castShadow={!isSoftwareGl} receiveShadow={!isSoftwareGl}>
        <meshStandardMaterial color="#121219" metalness={0.22} roughness={0.62} />
      </mesh>

      {/* Brushed metallic perimeter frame */}
      <mesh geometry={geometries.rim}>
        <meshStandardMaterial
          ref={rimMatRef}
          color="#C8A24A"
          metalness={0.92}
          roughness={0.22}
        />
      </mesh>

      {/* =====================================================================
          SEALED CARD BACK (+Z faces camera when rotationY === 0)
         ===================================================================== */}
      <group position={[0, 0, CARD_D / 2 + 0.018]}>
        <mesh>
          <planeGeometry args={[CARD_W - 0.11, CARD_H - 0.11]} />
          <meshStandardMaterial
            map={textures.backMap}
            bumpMap={isSoftwareGl ? null : textures.backBumpMap}
            bumpScale={0.022}
            metalness={0.48}
            roughness={0.42}
            polygonOffset
            polygonOffsetFactor={-1}
          />
        </mesh>

        {/* Raised 3D Crimson Wax Seal Medallion */}
        <group position={[0, 0, 0.025]} rotation={[Math.PI / 2, 0, 0]}>
          <mesh>
            <cylinderGeometry args={[0.31, 0.34, 0.042, 24]} />
            <meshStandardMaterial
              color="#8C0D21"
              metalness={0.15}
              roughness={0.34}
              emissive="#3A040D"
              emissiveIntensity={0.35}
            />
          </mesh>
          <mesh position={[0, 0.025, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.24, 0.022, 10, 24]} />
            <meshStandardMaterial color="#D4AF37" metalness={0.92} roughness={0.22} />
          </mesh>
          <mesh position={[0, 0.026, 0]}>
            <cylinderGeometry args={[0.11, 0.11, 0.016, 6]} />
            <meshStandardMaterial color="#E8C55B" metalness={0.94} roughness={0.18} />
          </mesh>
        </group>
      </group>

      {/* =====================================================================
          EMBOSSED CARD FRONT (-Z local rotated PI -> faces camera at rotationY === PI)
         ===================================================================== */}
      <group position={[0, 0, -(CARD_D / 2 + 0.018)]} rotation={[0, Math.PI, 0]}>
        <mesh>
          <planeGeometry args={[CARD_W - 0.11, CARD_H - 0.11]} />
          <meshStandardMaterial
            map={textures.frontMap}
            bumpMap={isSoftwareGl ? null : textures.frontBumpMap}
            bumpScale={0.03}
            metalness={0.56}
            roughness={0.34}
            polygonOffset
            polygonOffsetFactor={-1}
          />
        </mesh>

        {/* Subtle raised metallic corner rivets */}
        {[
          [-0.86, 1.4],
          [0.86, 1.4],
          [-0.86, -1.4],
          [0.86, -1.4],
        ].map(([rx, ry], idx) => (
          <mesh key={idx} position={[rx, ry, 0.015]}>
            <sphereGeometry args={[0.034, 10, 8]} />
            <meshStandardMaterial color={theme.frameColor} metalness={0.94} roughness={0.18} />
          </mesh>
        ))}

        {/* Floating Composite 3D Role Emblem hovering above the embossed front face */}
        <group position={[0, 0.06, 0]}>
          <RoleEmblem3D
            theme={theme}
            kinematicsRef={kinematicsRef}
            isSoftwareGl={isSoftwareGl}
            reducedMotion={reducedMotion}
          />
        </group>
      </group>
    </group>
  );
};
