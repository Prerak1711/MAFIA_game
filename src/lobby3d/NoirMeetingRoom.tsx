import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { ProceduralTextureBundle } from './proceduralTextures';

interface NoirMeetingRoomProps {
  tableRadius: number;
  textures: ProceduralTextureBundle;
  isSoftwareGl: boolean;
  reducedMotion: boolean;
  isLaunching: boolean;
}

const DUST_COUNT = 44;
const _moteDummy = new THREE.Object3D();

/**
 * Generates the mandatory procedural RoomEnvironment PMREM texture so brushed brass,
 * lacquered walnut, leather chairs, and golden host crowns reflect realistic highlights
 * on both GPU and software-WebGL renderers, and disposes cleanly on unmount.
 */
export const ParlorEnvironmentMap: React.FC = () => {
  const { gl, scene } = useThree();

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const roomEnv = new RoomEnvironment();
    const renderTarget = pmrem.fromScene(roomEnv, 0.04);
    const prevEnv = scene.environment;

    scene.environment = renderTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    return () => {
      if (scene.environment === renderTarget.texture) {
        scene.environment = prevEnv;
      }
      renderTarget.dispose();
    };
  }, [gl, scene]);

  return null;
};

/**
 * Subtle floating warm dust motes drifting through the hanging lamp cones.
 * Uses a single InstancedMesh with pre-allocated scratch transforms (zero per-frame GC).
 */
const AtmosphericDustMotes: React.FC<{ reducedMotion: boolean }> = ({ reducedMotion }) => {
  const meshRef = useRef<THREE.InstancedMesh | null>(null);

  const motes = useMemo(() => {
    const list: Array<{
      angle: number;
      radius: number;
      baseY: number;
      speed: number;
      phase: number;
      scale: number;
    }> = [];
    for (let i = 0; i < DUST_COUNT; i++) {
      const t = i / DUST_COUNT;
      list.push({
        angle: t * Math.PI * 2 * 3.7,
        radius: 0.25 + ((i * 29) % 100) * 0.022,
        baseY: 1.35 + ((i * 17) % 100) * 0.018,
        speed: 0.14 + (i % 5) * 0.04,
        phase: i * 1.13,
        scale: 0.0045 + (i % 4) * 0.0014,
      });
    }
    return list;
  }, []);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    for (let i = 0; i < motes.length; i++) {
      const m = motes[i];
      _moteDummy.position.set(
        Math.cos(m.angle) * m.radius,
        m.baseY,
        Math.sin(m.angle) * m.radius
      );
      _moteDummy.scale.setScalar(m.scale);
      _moteDummy.updateMatrix();
      mesh.setMatrixAt(i, _moteDummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [motes]);

  useFrame(({ clock }) => {
    if (reducedMotion || !meshRef.current) return;
    const t = clock.getElapsedTime();
    const mesh = meshRef.current;
    for (let i = 0; i < motes.length; i++) {
      const m = motes[i];
      const a = m.angle + t * m.speed * 0.22;
      const y = m.baseY + Math.sin(t * m.speed + m.phase) * 0.18;
      _moteDummy.position.set(Math.cos(a) * m.radius, y, Math.sin(a) * m.radius);
      _moteDummy.scale.setScalar(m.scale);
      _moteDummy.updateMatrix();
      mesh.setMatrixAt(i, _moteDummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[undefined, undefined, DUST_COUNT]}
      frustumCulled={false}
    >
      <sphereGeometry args={[1, 6, 6]} />
      <meshBasicMaterial
        color="#F2C879"
        transparent
        opacity={0.26}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </instancedMesh>
  );
};

/**
 * Multi-part brass pendant lamp suspended above the Mafia circular table with subtle
 * filament flicker and warm volumetric cone glow.
 */
const HangingPendantLamp: React.FC<{
  position: [number, number, number];
  phaseOffset: number;
  lightConeMap: THREE.CanvasTexture;
  reducedMotion: boolean;
  isLaunching: boolean;
}> = ({ position, phaseOffset, lightConeMap, reducedMotion, isLaunching }) => {
  const lampGroupRef = useRef<THREE.Group | null>(null);
  const bulbMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const coneMatRef = useRef<THREE.MeshBasicMaterial | null>(null);

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = clock.getElapsedTime();

    if (!reducedMotion && lampGroupRef.current) {
      lampGroupRef.current.rotation.z = Math.sin(t * 0.55 + phaseOffset) * 0.014;
      lampGroupRef.current.rotation.x = Math.cos(t * 0.43 + phaseOffset) * 0.01;
    }

    const flicker = reducedMotion
      ? 1
      : 0.94 +
        Math.sin(t * 7.3 + phaseOffset) * 0.025 +
        Math.sin(t * 17.1 + phaseOffset * 2) * 0.018;

    const launchDim = isLaunching ? 0.52 : 1;

    if (bulbMatRef.current) {
      bulbMatRef.current.emissiveIntensity = THREE.MathUtils.damp(
        bulbMatRef.current.emissiveIntensity,
        2.6 * flicker * launchDim,
        6,
        dt
      );
    }
    if (coneMatRef.current) {
      coneMatRef.current.opacity = THREE.MathUtils.damp(
        coneMatRef.current.opacity,
        0.16 * flicker * launchDim,
        6,
        dt
      );
    }
  });

  return (
    <group position={position} ref={lampGroupRef}>
      {/* Ceiling brass canopy */}
      <mesh position={[0, 2.75, 0]}>
        <cylinderGeometry args={[0.16, 0.22, 0.09, 16]} />
        <meshStandardMaterial color="#8A6C32" metalness={0.85} roughness={0.28} />
      </mesh>
      {/* Braided suspension stem */}
      <mesh position={[0, 1.42, 0]}>
        <cylinderGeometry args={[0.018, 0.018, 2.65, 8]} />
        <meshStandardMaterial color="#231D18" metalness={0.45} roughness={0.65} />
      </mesh>
      {/* Sculpted brass socket collar */}
      <mesh position={[0, 0.14, 0]}>
        <cylinderGeometry args={[0.07, 0.11, 0.16, 16]} />
        <meshStandardMaterial color="#B58E43" metalness={0.88} roughness={0.24} />
      </mesh>
      {/* Classic noir banker/parlor domed shade */}
      <mesh position={[0, -0.05, 0]}>
        <cylinderGeometry args={[0.12, 0.48, 0.26, 24, 1, true]} />
        <meshStandardMaterial
          color="#16231C"
          metalness={0.3}
          roughness={0.34}
          side={THREE.DoubleSide}
        />
      </mesh>
      {/* Brass shade lip trim */}
      <mesh position={[0, -0.18, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.48, 0.018, 10, 28]} />
        <meshStandardMaterial color="#D4AF37" metalness={0.92} roughness={0.2} />
      </mesh>
      {/* Warm Edison filament bulb */}
      <mesh position={[0, -0.14, 0]}>
        <sphereGeometry args={[0.08, 14, 14]} />
        <meshStandardMaterial
          ref={bulbMatRef}
          color="#FFF2CC"
          emissive="#FFB84D"
          emissiveIntensity={2.6}
          roughness={0.15}
        />
      </mesh>
      {/* Soft gradient volumetric haze cone (zero hard bottom edge) */}
      <mesh position={[0, -1.24, 0]}>
        <cylinderGeometry args={[0.38, 1.48, 2.15, 28, 1, true]} />
        <meshBasicMaterial
          ref={coneMatRef}
          map={lightConeMap}
          color="#FFCE80"
          transparent
          opacity={0.16}
          side={THREE.DoubleSide}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
    </group>
  );
};

export const NoirMeetingRoom: React.FC<NoirMeetingRoomProps> = ({
  tableRadius,
  textures,
  isSoftwareGl,
  reducedMotion,
  isLaunching,
}) => {
  const keyLightRef = useRef<THREE.SpotLight | null>(null);
  const candleLightRef = useRef<THREE.PointLight | null>(null);
  const candleFlame1Ref = useRef<THREE.Mesh | null>(null);
  const candleFlame2Ref = useRef<THREE.Mesh | null>(null);

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = clock.getElapsedTime();

    const flicker = reducedMotion
      ? 1
      : 0.96 + Math.sin(t * 6.7) * 0.025 + Math.cos(t * 14.3) * 0.015;
    const candleFlicker = reducedMotion
      ? 1
      : 0.9 + Math.sin(t * 11.4) * 0.08 + Math.sin(t * 23.1) * 0.04;

    if (keyLightRef.current) {
      const target = (isLaunching ? 22 : 34) * flicker;
      keyLightRef.current.intensity = THREE.MathUtils.damp(
        keyLightRef.current.intensity,
        target,
        5,
        dt
      );
    }

    if (candleLightRef.current) {
      const target = (isLaunching ? 4.4 : 3.0) * candleFlicker;
      candleLightRef.current.intensity = THREE.MathUtils.damp(
        candleLightRef.current.intensity,
        target,
        6,
        dt
      );
    }

    if (!reducedMotion) {
      if (candleFlame1Ref.current) {
        candleFlame1Ref.current.scale.set(
          1,
          0.92 + Math.sin(t * 12) * 0.14,
          1
        );
      }
      if (candleFlame2Ref.current) {
        candleFlame2Ref.current.scale.set(
          1,
          0.92 + Math.cos(t * 10.5 + 1.2) * 0.14,
          1
        );
      }
    }
  });

  // 8-sided octagonal dark-noir chamber perimeter
  const wallRadius = 10.4;
  const wallSides = 8;
  const wallWidth = 2 * wallRadius * Math.tan(Math.PI / wallSides) + 0.25;
  const wallHeight = 7.4;

  const walls = useMemo(() => {
    return Array.from({ length: wallSides }, (_, idx) => {
      const angle = (idx / wallSides) * Math.PI * 2;
      const x = Math.sin(angle) * wallRadius;
      const z = -Math.cos(angle) * wallRadius;
      // Place tall noir city-view windows on the 3 dramatic back/flank walls
      const hasWindow = idx === 0 || idx === 1 || idx === 7;
      return { idx, angle, x, z, hasWindow };
    });
  }, []);

  const tableTopY = 0.84;
  const rugRadius = tableRadius + 1.85;

  return (
    <group>
      {/* Horizon-matched obsidian midnight backdrop and exponential fog */}
      <color attach="background" args={['#07080D']} />
      <fogExp2 attach="fog" args={['#07080D', 0.052]} />

      {/* Mandatory studio reflection environment */}
      <ParlorEnvironmentMap />

      {/* Warm / Cool Chiaroscuro Lighting Rig (1 shadow caster max for crisp performance) */}
      <hemisphereLight args={['#3E5580', '#18100C', 0.36]} />

      {/* Primary Warm Overhead Key Light over the circular table */}
      <spotLight
        ref={keyLightRef}
        position={[0, 5.2, 0.2]}
        angle={0.92}
        penumbra={0.78}
        intensity={34}
        distance={15}
        decay={1.65}
        color="#FFCA7E"
        castShadow={!isSoftwareGl}
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-bias={-0.0005}
        shadow-normalBias={0.02}
      />

      {/* Warm Candlelight Centerpiece Fill */}
      <pointLight
        ref={candleLightRef}
        position={[0, tableTopY + 0.52, 0]}
        intensity={3.0}
        distance={6.5}
        decay={1.8}
        color="#FF9D42"
      />

      {/* Cool Moonlit Window Rim Light for dramatic silhouette separation */}
      <directionalLight
        position={[-4.5, 4.8, -7.5]}
        intensity={0.85}
        color="#6E8EC4"
      />

      {/* Subtle Warm Accent Rim from opposite side so foreground figures read cleanly */}
      <directionalLight
        position={[5.5, 3.6, 6.2]}
        intensity={0.34}
        color="#D49B6A"
      />

      {/* Dark Parquet Floor (y = 0) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow={!isSoftwareGl}>
        <circleGeometry args={[wallRadius + 0.8, 48]} />
        <meshStandardMaterial
          color="#FFFFFF"
          map={textures.floorMap}
          bumpMap={textures.floorBumpMap}
          bumpScale={0.02}
          roughness={0.62}
          metalness={0.08}
        />
      </mesh>

      {/* Circular Crimson-Charcoal Parlor Rug (y = 0.02, disjoint depth prevents Z-fighting) */}
      <group position={[0, 0.02, 0]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow={!isSoftwareGl}>
          <circleGeometry args={[rugRadius, 48]} />
          <meshStandardMaterial color="#2A1117" roughness={0.92} metalness={0.02} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]}>
          <ringGeometry args={[rugRadius - 0.16, rugRadius - 0.06, 48]} />
          <meshStandardMaterial color="#8F7131" roughness={0.62} metalness={0.35} />
        </mesh>
      </group>

      {/* Soft Contact Shadow under Circular Table */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.032, 0]}>
        <circleGeometry args={[tableRadius * 1.14, 32]} />
        <meshBasicMaterial
          map={textures.contactShadowMap}
          transparent
          opacity={0.78}
          depthWrite={false}
        />
      </mesh>

      {/* Dark Ceiling Canopy */}
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, wallHeight - 0.6, 0]}>
        <circleGeometry args={[wallRadius + 0.5, 32]} />
        <meshStandardMaterial color="#0A0B0F" roughness={0.92} metalness={0.05} />
      </mesh>

      {/* Dark Paneled Walls & Tall Noir City-Light Windows */}
      {walls.map((w) => (
        <group key={w.idx} position={[w.x, 0, w.z]} rotation={[0, -w.angle, 0]}>
          {/* Solid lower wainscot paneling */}
          <mesh position={[0, 0.95, 0]} receiveShadow={!isSoftwareGl}>
            <boxGeometry args={[wallWidth, 1.9, 0.3]} />
            <meshStandardMaterial color="#120E11" roughness={0.76} metalness={0.06} />
          </mesh>
          {/* Chair rail trim */}
          <mesh position={[0, 1.94, 0.14]}>
            <boxGeometry args={[wallWidth, 0.09, 0.1]} />
            <meshStandardMaterial color="#241B17" roughness={0.48} metalness={0.14} />
          </mesh>

          {w.hasWindow ? (
            <>
              {/* Left & right solid wall piers framing tall window */}
              <mesh position={[-wallWidth * 0.34, 4.5, 0]}>
                <boxGeometry args={[wallWidth * 0.32, 5.2, 0.3]} />
                <meshStandardMaterial color="#0D0D13" roughness={0.88} metalness={0.04} />
              </mesh>
              <mesh position={[wallWidth * 0.34, 4.5, 0]}>
                <boxGeometry args={[wallWidth * 0.32, 5.2, 0.3]} />
                <meshStandardMaterial color="#0D0D13" roughness={0.88} metalness={0.04} />
              </mesh>
              {/* Top wall header */}
              <mesh position={[0, 6.45, 0]}>
                <boxGeometry args={[wallWidth, 1.3, 0.3]} />
                <meshStandardMaterial color="#0D0D13" roughness={0.88} metalness={0.04} />
              </mesh>
              {/* Glowing Midnight City Skyline outside window */}
              <mesh position={[0, 3.9, -0.35]}>
                <planeGeometry args={[wallWidth * 0.42, 3.95]} />
                <meshBasicMaterial map={textures.cityMap} fog={false} />
              </mesh>
              {/* Dark wooden window mullions */}
              <mesh position={[0, 3.9, 0.04]}>
                <boxGeometry args={[0.08, 3.85, 0.14]} />
                <meshStandardMaterial color="#171110" roughness={0.55} metalness={0.12} />
              </mesh>
              <mesh position={[0, 4.15, 0.04]}>
                <boxGeometry args={[wallWidth * 0.38, 0.08, 0.14]} />
                <meshStandardMaterial color="#171110" roughness={0.55} metalness={0.12} />
              </mesh>
              {/* Subtle translucent glass reflection layer */}
              <mesh position={[0, 3.9, 0.02]}>
                <planeGeometry args={[wallWidth * 0.37, 3.85]} />
                <meshStandardMaterial
                  color="#6E89B4"
                  transparent
                  opacity={0.1}
                  roughness={0.12}
                  metalness={0.5}
                  depthWrite={false}
                />
              </mesh>
            </>
          ) : (
            <mesh position={[0, 4.5, 0]}>
              <boxGeometry args={[wallWidth, 5.2, 0.3]} />
              <meshStandardMaterial color="#0D0D13" roughness={0.9} metalness={0.04} />
            </mesh>
          )}

          {/* Vertical corner pilaster column */}
          <mesh position={[wallWidth * 0.49, 3.4, 0.16]}>
            <boxGeometry args={[0.32, 6.8, 0.32]} />
            <meshStandardMaterial color="#171113" roughness={0.62} metalness={0.1} />
          </mesh>
        </group>
      ))}

      {/* =====================================================================
          COMPOSITE CIRCULAR WALNUT MAFIA TABLE (Grounded at y = 0)
         ===================================================================== */}
      <group position={[0, 0, 0]}>
        {/* Pedestal Tiered Base */}
        <mesh position={[0, 0.08, 0]} castShadow={!isSoftwareGl} receiveShadow={!isSoftwareGl}>
          <cylinderGeometry args={[0.92, 1.18, 0.16, 28]} />
          <meshStandardMaterial color="#1E120C" roughness={0.42} metalness={0.12} />
        </mesh>
        {/* Brass Foot Ring */}
        <mesh position={[0, 0.165, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.93, 0.022, 10, 32]} />
          <meshStandardMaterial color="#B8923A" metalness={0.88} roughness={0.24} />
        </mesh>
        {/* Fluted Central Walnut Column */}
        <mesh position={[0, 0.46, 0]} castShadow={!isSoftwareGl} receiveShadow={!isSoftwareGl}>
          <cylinderGeometry args={[0.42, 0.56, 0.64, 24]} />
          <meshStandardMaterial color="#25150E" roughness={0.45} metalness={0.1} />
        </mesh>
        {/* Under-table Apron Support */}
        <mesh position={[0, 0.74, 0]}>
          <cylinderGeometry args={[tableRadius * 0.88, tableRadius * 0.84, 0.09, 40]} />
          <meshStandardMaterial color="#1E110B" roughness={0.5} metalness={0.08} />
        </mesh>
        {/* Main Polished Walnut Circular Tabletop */}
        <mesh
          position={[0, tableTopY - 0.035, 0]}
          castShadow={!isSoftwareGl}
          receiveShadow={!isSoftwareGl}
        >
          <cylinderGeometry args={[tableRadius, tableRadius * 0.99, 0.08, 56]} />
          <meshStandardMaterial
            color="#FFFFFF"
            map={textures.woodMap}
            bumpMap={textures.woodBumpMap}
            bumpScale={0.012}
            roughness={0.28}
            metalness={0.1}
          />
        </mesh>
        {/* Molded Outer Rim Lip */}
        <mesh position={[0, tableTopY - 0.015, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[tableRadius, 0.042, 12, 56]} />
          <meshStandardMaterial color="#2D1A11" roughness={0.32} metalness={0.14} />
        </mesh>

        {/* Grounded Tabletop Centerpiece: Mafia Dossier, Brass Candlesticks & Vintage Deck */}
        <group position={[0, tableTopY + 0.005, 0]}>
          {/* Center leather syndicate mat */}
          <mesh position={[0, 0.006, 0]} receiveShadow={!isSoftwareGl}>
            <cylinderGeometry args={[0.72, 0.74, 0.012, 32]} />
            <meshStandardMaterial color="#191014" roughness={0.82} metalness={0.05} />
          </mesh>
          {/* Brass trim on center mat */}
          <mesh position={[0, 0.012, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.72, 0.01, 8, 36]} />
            <meshStandardMaterial color="#C9A23F" metalness={0.9} roughness={0.22} />
          </mesh>

          {/* Sealed Red-Ribbon Syndicate Dossier Folder */}
          <group position={[-0.08, 0.025, 0.06]} rotation={[0, 0.24, 0]}>
            <mesh castShadow={!isSoftwareGl}>
              <boxGeometry args={[0.46, 0.024, 0.34]} />
              <meshStandardMaterial color="#2D241C" roughness={0.78} metalness={0.05} />
            </mesh>
            {/* Wax Crimson Seal */}
            <mesh position={[0.04, 0.018, 0.02]}>
              <cylinderGeometry args={[0.052, 0.055, 0.014, 18]} />
              <meshStandardMaterial color="#B3122B" roughness={0.35} metalness={0.15} />
            </mesh>
            {/* Gold foil accent strip */}
            <mesh position={[-0.14, 0.014, 0]}>
              <boxGeometry args={[0.025, 0.004, 0.342]} />
              <meshStandardMaterial color="#D4AF37" metalness={0.88} roughness={0.24} />
            </mesh>
          </group>

          {/* Stacked Noir Role Deck */}
          <group position={[0.36, 0.032, 0.14]} rotation={[0, -0.45, 0]}>
            <mesh castShadow={!isSoftwareGl}>
              <boxGeometry args={[0.16, 0.045, 0.23]} />
              <meshStandardMaterial color="#1C1922" roughness={0.45} metalness={0.1} />
            </mesh>
            <mesh position={[0, 0.024, 0]}>
              <boxGeometry args={[0.13, 0.003, 0.195]} />
              <meshStandardMaterial color="#D4AF37" metalness={0.86} roughness={0.25} />
            </mesh>
          </group>

          {/* Tall Brass Candlestick 1 */}
          <group position={[-0.36, 0.01, -0.22]}>
            <mesh position={[0, 0.02, 0]}>
              <cylinderGeometry args={[0.05, 0.09, 0.04, 16]} />
              <meshStandardMaterial color="#C29B40" metalness={0.9} roughness={0.22} />
            </mesh>
            <mesh position={[0, 0.12, 0]}>
              <cylinderGeometry args={[0.018, 0.028, 0.18, 12]} />
              <meshStandardMaterial color="#B89036" metalness={0.9} roughness={0.24} />
            </mesh>
            <mesh position={[0, 0.27, 0]}>
              <cylinderGeometry args={[0.028, 0.03, 0.16, 12]} />
              <meshStandardMaterial color="#EDE4D1" roughness={0.72} metalness={0.02} />
            </mesh>
            <mesh ref={candleFlame1Ref} position={[0, 0.38, 0]}>
              <coneGeometry args={[0.022, 0.075, 10]} />
              <meshBasicMaterial color="#FFC864" />
            </mesh>
          </group>

          {/* Shorter Brass Candlestick 2 */}
          <group position={[0.22, 0.01, -0.34]}>
            <mesh position={[0, 0.018, 0]}>
              <cylinderGeometry args={[0.045, 0.08, 0.036, 16]} />
              <meshStandardMaterial color="#C29B40" metalness={0.9} roughness={0.22} />
            </mesh>
            <mesh position={[0, 0.09, 0]}>
              <cylinderGeometry args={[0.016, 0.024, 0.12, 12]} />
              <meshStandardMaterial color="#B89036" metalness={0.9} roughness={0.24} />
            </mesh>
            <mesh position={[0, 0.21, 0]}>
              <cylinderGeometry args={[0.026, 0.028, 0.13, 12]} />
              <meshStandardMaterial color="#EDE4D1" roughness={0.72} metalness={0.02} />
            </mesh>
            <mesh ref={candleFlame2Ref} position={[0, 0.3, 0]}>
              <coneGeometry args={[0.02, 0.068, 10]} />
              <meshBasicMaterial color="#FFC864" />
            </mesh>
          </group>
        </group>
      </group>

      {/* Warm Hanging Brass Pendant Lamps clearly framed above the Table */}
      <HangingPendantLamp
        position={[-0.84, 3.05, -0.05]}
        phaseOffset={0}
        lightConeMap={textures.lightConeMap}
        reducedMotion={reducedMotion}
        isLaunching={isLaunching}
      />
      <HangingPendantLamp
        position={[0.84, 3.05, -0.05]}
        phaseOffset={2.1}
        lightConeMap={textures.lightConeMap}
        reducedMotion={reducedMotion}
        isLaunching={isLaunching}
      />

      {/* Ambient Floating Dust Motes */}
      <AtmosphericDustMotes reducedMotion={reducedMotion} />
    </group>
  );
};
