import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { NightSceneTextures } from './nightTextures';

interface NoirCityPlazaProps {
  textures: NightSceneTextures;
  hasBackTerrace: boolean;
  moonTintHex: string;
  accentHex: string;
  isSoftwareGl: boolean;
  reducedMotion: boolean;
}

interface BuildingSpec {
  x: number;
  z: number;
  w: number;
  h: number;
  d: number;
  hasSpire: boolean;
  hasCrown: boolean;
}

const SKYLINE_BUILDINGS: BuildingSpec[] = [
  // Left noir skyline wing (varied stepped art-deco silhouettes framing the open midnight sky)
  { x: -16.8, z: -15.5, w: 4.2, h: 7.4, d: 4.0, hasSpire: false, hasCrown: true },
  { x: -12.6, z: -18.2, w: 3.4, h: 9.2, d: 3.6, hasSpire: true, hasCrown: true },
  { x: -9.0, z: -17.0, w: 3.1, h: 6.0, d: 3.4, hasSpire: false, hasCrown: false },
  { x: -5.8, z: -20.5, w: 3.2, h: 7.6, d: 3.6, hasSpire: false, hasCrown: true },
  // Right noir skyline wing (leaves clear sky notch for Full Moon)
  { x: 6.2, z: -20.8, w: 3.2, h: 6.6, d: 3.6, hasSpire: false, hasCrown: true },
  { x: 9.6, z: -17.0, w: 3.1, h: 5.8, d: 3.4, hasSpire: false, hasCrown: false },
  { x: 13.0, z: -18.4, w: 3.5, h: 9.4, d: 3.6, hasSpire: true, hasCrown: true },
  { x: 17.0, z: -15.2, w: 4.0, h: 7.2, d: 4.0, hasSpire: false, hasCrown: true },
  // Outer framing side facades (open outdoor avenue, never boxed)
  { x: -15.5, z: -6.5, w: 3.4, h: 6.8, d: 4.5, hasSpire: false, hasCrown: false },
  { x: 15.5, z: -6.5, w: 3.4, h: 7.0, d: 4.5, hasSpire: false, hasCrown: false },
  // Distant misty background towers
  { x: -10.8, z: -26.5, w: 4.6, h: 10.6, d: 4.2, hasSpire: true, hasCrown: true },
  { x: -4.2, z: -28.0, w: 3.8, h: 8.4, d: 4.2, hasSpire: false, hasCrown: true },
  { x: 4.5, z: -28.0, w: 3.8, h: 7.4, d: 4.2, hasSpire: false, hasCrown: true },
  { x: 11.4, z: -26.2, w: 4.6, h: 10.8, d: 4.2, hasSpire: true, hasCrown: true },
];

const STREETLAMP_POSITIONS: Array<[number, number, number]> = [
  [-6.9, 0, -1.6],
  [6.9, 0, -1.6],
  [-8.2, 0, -7.8],
  [8.2, 0, -7.8],
];

/**
 * Multi-part procedural Art-Deco Vintage Noir Streetlamp (grounded at y = 0).
 */
const NoirStreetlamp: React.FC<{
  position: [number, number, number];
  contactShadowMap: THREE.CanvasTexture;
  lampIndex: number;
  withLight: boolean;
  reducedMotion: boolean;
}> = ({ position, contactShadowMap, lampIndex, withLight, reducedMotion }) => {
  const lightRef = useRef<THREE.PointLight>(null);
  const bulbMatRef = useRef<THREE.MeshStandardMaterial>(null);

  useFrame(({ clock }) => {
    if (reducedMotion) return;
    const t = clock.getElapsedTime() + lampIndex * 1.9;
    const flicker = 1 + Math.sin(t * 2.4) * 0.045 + Math.sin(t * 7.1) * 0.02;
    if (lightRef.current) {
      lightRef.current.intensity = 4.6 * flicker;
    }
    if (bulbMatRef.current) {
      bulbMatRef.current.emissiveIntensity = 1.9 * flicker;
    }
  });

  return (
    <group position={position}>
      {/* Contact shadow */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, 0]}>
        <circleGeometry args={[0.72, 18]} />
        <meshBasicMaterial map={contactShadowMap} transparent opacity={0.55} depthWrite={false} />
      </mesh>
      {/* Stepped cast-iron plinth */}
      <mesh position={[0, 0.22, 0]}>
        <cylinderGeometry args={[0.16, 0.24, 0.44, 10]} />
        <meshStandardMaterial color="#181B24" roughness={0.52} metalness={0.68} />
      </mesh>
      {/* Fluted iron column */}
      <mesh position={[0, 2.05, 0]}>
        <cylinderGeometry args={[0.065, 0.11, 3.3, 10]} />
        <meshStandardMaterial color="#1C202B" roughness={0.44} metalness={0.74} />
      </mesh>
      {/* Brass collar ornament */}
      <mesh position={[0, 3.52, 0]}>
        <cylinderGeometry args={[0.14, 0.08, 0.14, 10]} />
        <meshStandardMaterial color="#9E7E3C" roughness={0.28} metalness={0.85} />
      </mesh>
      {/* Glass lantern housing */}
      <mesh position={[0, 3.84, 0]}>
        <cylinderGeometry args={[0.22, 0.14, 0.52, 6]} />
        <meshStandardMaterial
          ref={bulbMatRef}
          color="#F8DE9B"
          emissive="#F4BA58"
          emissiveIntensity={1.9}
          roughness={0.22}
          metalness={0.1}
        />
      </mesh>
      {/* Lantern peaked cap & finial */}
      <mesh position={[0, 4.2, 0]}>
        <coneGeometry args={[0.28, 0.24, 6]} />
        <meshStandardMaterial color="#181B24" roughness={0.4} metalness={0.78} />
      </mesh>
      <mesh position={[0, 4.38, 0]}>
        <sphereGeometry args={[0.045, 10, 8]} />
        <meshStandardMaterial color="#C8A24D" roughness={0.25} metalness={0.88} />
      </mesh>
      {withLight && (
        <pointLight
          ref={lightRef}
          position={[0, 3.7, 0]}
          color="#F5C469"
          intensity={4.6}
          distance={14}
          decay={1.8}
        />
      )}
    </group>
  );
};

/**
 * Hero landmark: Art-Deco Midnight Clocktower rising in the distant center vista
 * behind the suspect plaza, giving immediate cinematic depth & silhouette focus.
 */
const NoirClocktowerLandmark: React.FC<{ facadeWindowMap: THREE.CanvasTexture }> = ({
  facadeWindowMap,
}) => {
  return (
    <group position={[0, 0, -21.0]}>
      {/* Base masonry plinth */}
      <mesh position={[0, 2.5, 0]}>
        <boxGeometry args={[4.6, 5.0, 4.4]} />
        <meshStandardMaterial
          color="#ffffff"
          map={facadeWindowMap}
          roughness={0.74}
          metalness={0.14}
        />
      </mesh>
      {/* Recessed upper belfry shaft */}
      <mesh position={[0, 6.2, 0]}>
        <boxGeometry args={[3.4, 3.4, 3.4]} />
        <meshStandardMaterial color="#111623" roughness={0.68} metalness={0.22} />
      </mesh>
      {/* Illuminated clock face rim (antique brass) */}
      <mesh position={[0, 6.45, 1.74]}>
        <torusGeometry args={[1.02, 0.095, 10, 28]} />
        <meshStandardMaterial color="#C9A24B" roughness={0.28} metalness={0.85} />
      </mesh>
      {/* Illuminated midnight clock face */}
      <mesh position={[0, 6.45, 1.72]}>
        <circleGeometry args={[0.96, 24]} />
        <meshStandardMaterial
          color="#F5E1AF"
          emissive="#E5B75B"
          emissiveIntensity={1.35}
          roughness={0.35}
        />
      </mesh>
      {/* Clock hands set near midnight (11:55) */}
      <mesh position={[-0.12, 6.64, 1.77]} rotation={[0, 0, 0.48]}>
        <boxGeometry args={[0.07, 0.56, 0.03]} />
        <meshStandardMaterial color="#10131C" roughness={0.5} />
      </mesh>
      <mesh position={[0.03, 6.72, 1.78]} rotation={[0, 0, -0.14]}>
        <boxGeometry args={[0.055, 0.76, 0.03]} />
        <meshStandardMaterial color="#10131C" roughness={0.5} />
      </mesh>
      {/* Stepped art-deco crown & spire */}
      <mesh position={[0, 8.45, 0]}>
        <boxGeometry args={[2.35, 1.2, 2.35]} />
        <meshStandardMaterial color="#161C2C" roughness={0.58} metalness={0.32} />
      </mesh>
      <mesh position={[0, 9.85, 0]}>
        <coneGeometry args={[1.18, 1.85, 4]} />
        <meshStandardMaterial color="#1A2234" roughness={0.45} metalness={0.48} />
      </mesh>
      <mesh position={[0, 11.4, 0]}>
        <cylinderGeometry args={[0.035, 0.085, 1.6, 8]} />
        <meshStandardMaterial color="#D4AF37" roughness={0.25} metalness={0.9} />
      </mesh>
    </group>
  );
};

export const NoirCityPlaza: React.FC<NoirCityPlazaProps> = ({
  textures,
  hasBackTerrace,
  moonTintHex,
  accentHex,
  isSoftwareGl,
  reducedMotion,
}) => {
  // Precompute curved balustrade posts along the rear plaza overlook
  const railingPosts = useMemo(() => {
    const posts: Array<[number, number, number]> = [];
    const total = 15;
    for (let i = 0; i < total; i++) {
      const t = (i / (total - 1)) * 2 - 1;
      const angle = t * Math.PI * 0.47;
      const x = Math.sin(angle) * 9.8;
      const z = -Math.cos(angle) * 6.8 - 2.6;
      posts.push([x, 0, z]);
    }
    return posts;
  }, []);

  return (
    <group>
      {/* Endless rain-slicked basalt cobblestone expanse */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0, -4]}
        receiveShadow={!isSoftwareGl}
      >
        <planeGeometry args={[76, 76]} />
        <meshStandardMaterial
          color="#ffffff"
          map={textures.cobbleColorMap}
          roughnessMap={textures.cobbleRoughnessMap}
          bumpMap={textures.cobbleBumpMap}
          bumpScale={0.04}
          roughness={0.78}
          metalness={0.22}
        />
      </mesh>

      {/* Subtle inlaid compass / courtyard medallion in the foreground plaza (disjoint Y = 0.02) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.018, -1.6]}>
        <ringGeometry args={[2.1, 2.32, 48]} />
        <meshStandardMaterial
          color="#262B3A"
          roughness={0.48}
          metalness={0.45}
          polygonOffset
          polygonOffsetFactor={-1}
        />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.019, -1.6]}>
        <ringGeometry args={[5.9, 6.08, 64]} />
        <meshStandardMaterial
          color={accentHex}
          emissive={accentHex}
          emissiveIntensity={0.25}
          transparent
          opacity={0.45}
          roughness={0.4}
          polygonOffset
          polygonOffsetFactor={-1}
        />
      </mesh>

      {/* Optional elevated rear stone terrace when 9..15 living players form 2 rows */}
      {hasBackTerrace && (
        <mesh position={[0, 0.12, -5.6]} receiveShadow={!isSoftwareGl}>
          <cylinderGeometry args={[7.4, 7.7, 0.24, 36, 1, false, Math.PI * 0.55, Math.PI * 0.9]} />
          <meshStandardMaterial color="#141824" roughness={0.72} metalness={0.18} />
        </mesh>
      )}

      {/* Low stone overlook wall + wrought-iron plaza bollards bounding the courtyard edge */}
      {railingPosts.map(([x, y, z], idx) => (
        <group key={idx} position={[x, y, z]}>
          <mesh position={[0, 0.42, 0]}>
            <cylinderGeometry args={[0.09, 0.13, 0.84, 8]} />
            <meshStandardMaterial color="#191E2B" roughness={0.5} metalness={0.65} />
          </mesh>
          <mesh position={[0, 0.88, 0]}>
            <sphereGeometry args={[0.1, 8, 8]} />
            <meshStandardMaterial color="#8E7238" roughness={0.32} metalness={0.82} />
          </mesh>
        </group>
      ))}

      {/* Four vintage brass noir streetlamps flanking the plaza (first 2 emit warm point light) */}
      {STREETLAMP_POSITIONS.map((pos, idx) => (
        <NoirStreetlamp
          key={idx}
          position={pos}
          contactShadowMap={textures.contactShadowMap}
          lampIndex={idx}
          withLight={idx < 2}
          reducedMotion={reducedMotion}
        />
      ))}

      {/* Distant Hero Landmark: Art-Deco Midnight Clocktower */}
      <NoirClocktowerLandmark facadeWindowMap={textures.facadeWindowMap} />

      {/* Multi-part Art-Deco Noir Skyline Towers */}
      {SKYLINE_BUILDINGS.map((b, idx) => (
        <group key={idx} position={[b.x, 0, b.z]}>
          <mesh position={[0, b.h / 2, 0]}>
            <boxGeometry args={[b.w, b.h, b.d]} />
            <meshStandardMaterial
              color="#ffffff"
              map={textures.facadeWindowMap}
              roughness={0.78}
              metalness={0.12}
            />
          </mesh>
          {b.hasCrown && (
            <mesh position={[0, b.h + 0.75, 0]}>
              <boxGeometry args={[b.w * 0.68, 1.5, b.d * 0.68]} />
              <meshStandardMaterial color="#101522" roughness={0.64} metalness={0.28} />
            </mesh>
          )}
          {b.hasSpire && (
            <mesh position={[0, b.h + 2.7, 0]}>
              <cylinderGeometry args={[0.04, 0.14, 2.6, 8]} />
              <meshStandardMaterial color="#27314A" roughness={0.45} metalness={0.6} />
            </mesh>
          )}
        </group>
      ))}

      {/* Luminous Midnight Full Moon + Atmospheric Halo framed in upper-right sky */}
      <group position={[6.2, 8.6, -30]}>
        <mesh>
          <sphereGeometry args={[1.7, 24, 18]} />
          <meshBasicMaterial color={moonTintHex} fog={false} />
        </mesh>
        <sprite scale={[10.5, 10.5, 1]}>
          <spriteMaterial
            map={textures.moonHaloMap}
            color={moonTintHex}
            transparent
            opacity={0.78}
            depthWrite={false}
            fog={false}
          />
        </sprite>
      </group>
    </group>
  );
};
