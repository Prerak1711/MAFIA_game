import React, { Component, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { NEUTRAL_SUSPENSE_COLORS, type RoleRevealTheme } from './roleRevealThemes';
import {
  computeResponsiveRevealCamera,
  evaluateRevealKinematics,
  type CardKinematics,
  type RevealMachineState,
  type RevealStage,
} from './revealStateMachine';
import { createRoleCardTextures } from './cardTextures';
import { RoleCard3D } from './RoleCard3D';
import { RoleParticles3D } from './RoleParticles3D';

export interface RoleRevealScene3DProps {
  theme: RoleRevealTheme;
  stage: RevealStage;
  concealed: boolean;
  machineStateRef: React.MutableRefObject<RevealMachineState>;
  isSoftwareGl: boolean;
  reducedMotion: boolean;
  onCardClick: () => void;
  onWebGLFailure: () => void;
}

// Module-scope scratch colors for zero-GC lighting interpolation
const _neutralKey = new THREE.Color(NEUTRAL_SUSPENSE_COLORS.keyLightColor);
const _neutralRim = new THREE.Color(NEUTRAL_SUSPENSE_COLORS.rimLightColor);
const _neutralFog = new THREE.Color(NEUTRAL_SUSPENSE_COLORS.fogColor);
const _roleKey = new THREE.Color();
const _roleRim = new THREE.Color();
const _roleFog = new THREE.Color();

/**
 * Coalesced WebGL2 fenceSync demand driver for SwiftShader / software WebGL.
 * Drives frames smoothly during active reveal animation stages, then rests idle
 * once REVEALED/ACKNOWLEDGED settles so UI clicks and screenshots never stall.
 */
const SoftwareGlRevealPacer: React.FC<{
  isSoftwareGl: boolean;
  stage: RevealStage;
  concealed: boolean;
  themeId: string;
}> = ({ isSoftwareGl, stage, concealed, themeId }) => {
  const { gl, invalidate } = useThree();

  useEffect(() => {
    if (!isSoftwareGl) return;
    let alive = true;
    let timerId = 0;
    let rafId = 0;

    const isAnimating = stage === 'ENTERING' || stage === 'SUSPENSE_SPIN' || stage === 'FLIPPING';

    const drawStep = (remainingSettledDraws: number) => {
      if (!alive) return;
      invalidate();

      const scheduleNext = () => {
        if (!alive) return;
        if (isAnimating) {
          timerId = window.setTimeout(() => drawStep(0), 260);
        } else if (remainingSettledDraws > 0) {
          timerId = window.setTimeout(() => drawStep(remainingSettledDraws - 1), 220);
        }
      };

      // Wait until R3F actually flushes this invalidated frame inside rAF before inserting fenceSync
      rafId = window.requestAnimationFrame(() => {
        if (!alive) return;
        const ctx = gl.getContext() as WebGL2RenderingContext;
        if (ctx && typeof ctx.fenceSync === 'function') {
          const sync = ctx.fenceSync(ctx.SYNC_GPU_COMMANDS_COMPLETE, 0);
          ctx.flush();
          const poll = () => {
            if (!alive) {
              if (sync) ctx.deleteSync(sync);
              return;
            }
            const status = sync ? ctx.getSyncParameter(sync, ctx.SYNC_STATUS) : ctx.SIGNALED;
            if (status === ctx.UNSIGNALED) {
              timerId = window.setTimeout(poll, 16);
            } else {
              if (sync) ctx.deleteSync(sync);
              scheduleNext();
            }
          };
          timerId = window.setTimeout(poll, 16);
        } else {
          scheduleNext();
        }
      });
    };

    drawStep(0);

    return () => {
      alive = false;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
    };
  }, [gl, invalidate, isSoftwareGl, stage, concealed, themeId]);

  return null;
};

/**
 * Inner 3D stage owning procedural RoomEnvironment IBL, dynamic role-reactive
 * 3-point lighting, responsive camera dolly, beveled embossed card, and particles.
 */
const RevealStageContent: React.FC<RoleRevealScene3DProps> = ({
  theme,
  stage,
  concealed,
  machineStateRef,
  isSoftwareGl,
  reducedMotion,
  onCardClick,
}) => {
  const { gl, scene, camera, size, invalidate } = useThree();
  const keyLightRef = useRef<THREE.DirectionalLight>(null);
  const rimLightRef = useRef<THREE.SpotLight>(null);
  const swRimLightRef = useRef<THREE.DirectionalLight>(null);
  const bgFogRef = useRef<THREE.FogExp2 | null>(null);
  const pointerRef = useRef({ x: 0, y: 0 });

  const camConfig = useMemo(
    () => computeResponsiveRevealCamera(size.width / Math.max(1, size.height)),
    [size.width, size.height]
  );

  const kinematicsRef = useRef<CardKinematics>(
    evaluateRevealKinematics(machineStateRef.current, camConfig.cardRestY, reducedMotion)
  );

  // Procedural Studio IBL + FogExp2 with guaranteed GPU disposal
  // (Hardware GPU uses full RoomEnvironment PMREM; software WebGL uses an instant
  // procedural equirectangular studio map so metallic rims & emblems still gleam with zero CPU stall)
  useEffect(() => {
    const bg = new THREE.Color(NEUTRAL_SUSPENSE_COLORS.fogColor);
    scene.background = bg;
    const fog = new THREE.FogExp2(bg.getHex(), 0.055);
    scene.fog = fog;
    bgFogRef.current = fog;

    if (isSoftwareGl) {
      const envCanvas = document.createElement('canvas');
      envCanvas.width = 64;
      envCanvas.height = 32;
      const ctx = envCanvas.getContext('2d');
      if (ctx) {
        const g = ctx.createLinearGradient(0, 0, 0, 32);
        g.addColorStop(0, '#5E5344');
        g.addColorStop(0.32, '#D8C292');
        g.addColorStop(0.52, '#2B2836');
        g.addColorStop(0.75, '#4A3832');
        g.addColorStop(1, '#101018');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 64, 32);
        // Studio softbox highlights for crisp metallic reflections
        ctx.fillStyle = '#FFF4DC';
        ctx.fillRect(10, 5, 14, 7);
        ctx.fillStyle = '#DCEBFF';
        ctx.fillRect(42, 7, 12, 6);
      }
      const envTex = new THREE.CanvasTexture(envCanvas);
      envTex.mapping = THREE.EquirectangularReflectionMapping;
      envTex.colorSpace = THREE.SRGBColorSpace;
      envTex.needsUpdate = true;
      scene.environment = envTex;
      invalidate();

      return () => {
        scene.environment = null;
        scene.fog = null;
        bgFogRef.current = null;
        envTex.dispose();
      };
    }

    const pmrem = new THREE.PMREMGenerator(gl);
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;

    pmrem.dispose();
    roomEnv.dispose();
    invalidate();

    return () => {
      scene.environment = null;
      scene.fog = null;
      bgFogRef.current = null;
      envRT.dispose();
    };
  }, [gl, scene, isSoftwareGl, invalidate]);

  // Procedural card textures with strict cleanup
  const textures = useMemo(
    () => createRoleCardTextures(theme, gl.capabilities.getMaxAnisotropy()),
    [theme, gl]
  );

  useEffect(() => {
    return () => {
      textures.dispose();
    };
  }, [textures]);

  // Pointer parallax tracking (passive, zero React re-renders)
  useEffect(() => {
    if (reducedMotion || isSoftwareGl) return;
    const onPointerMove = (e: PointerEvent) => {
      pointerRef.current.x = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      pointerRef.current.y = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => window.removeEventListener('pointermove', onPointerMove);
  }, [reducedMotion, isSoftwareGl]);

  // Keep perspective camera FOV responsive on resize
  useEffect(() => {
    const persp = camera as THREE.PerspectiveCamera;
    if (persp.isPerspectiveCamera && Math.abs(persp.fov - camConfig.fov) > 0.2) {
      persp.fov = camConfig.fov;
      persp.updateProjectionMatrix();
    }
    if (isSoftwareGl) {
      camera.position.set(0, camConfig.baseY, camConfig.baseZ);
      camera.lookAt(0, camConfig.lookAtY, 0);
      invalidate();
    }
  }, [camera, camConfig, isSoftwareGl, invalidate]);

  useFrame((_state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const mState = machineStateRef.current;
    const k = evaluateRevealKinematics(mState, camConfig.cardRestY, reducedMotion);
    kinematicsRef.current = k;

    // 1. Dynamic lighting & fog blend from neutral gold suspense to role palette
    _roleKey.set(theme.keyLightColor);
    _roleRim.set(theme.rimLightColor);
    _roleFog.set(theme.fogColor);

    if (keyLightRef.current) {
      keyLightRef.current.color.copy(_neutralKey).lerp(_roleKey, k.roleAtmosphereMix);
      keyLightRef.current.intensity = 1.65 + k.roleAtmosphereMix * 0.9 + k.particleBurst * 1.1;
    }

    if (rimLightRef.current) {
      rimLightRef.current.color.copy(_neutralRim).lerp(_roleRim, k.roleAtmosphereMix);
      rimLightRef.current.intensity = 14 + k.roleAtmosphereMix * 16 + k.particleBurst * 14;
    }

    if (swRimLightRef.current) {
      swRimLightRef.current.color.copy(_neutralRim).lerp(_roleRim, k.roleAtmosphereMix);
      swRimLightRef.current.intensity = 1.15 + k.roleAtmosphereMix * 1.0 + k.particleBurst * 0.8;
    }

    if (scene.background instanceof THREE.Color) {
      scene.background.copy(_neutralFog).lerp(_roleFog, k.roleAtmosphereMix);
      if (bgFogRef.current) {
        bgFogRef.current.color.copy(scene.background);
      }
    }

    // 2. Smooth cinematic camera dolly-in during suspense & recoil on reveal
    let targetZ = camConfig.baseZ;
    if (!reducedMotion) {
      if (mState.stage === 'ENTERING') {
        targetZ = camConfig.baseZ + 0.95;
      } else if (mState.stage === 'SUSPENSE_SPIN') {
        targetZ = camConfig.baseZ - 0.38;
      } else if (mState.stage === 'FLIPPING') {
        targetZ = camConfig.baseZ + 0.25 * k.particleBurst;
      }
    }

    const targetX = reducedMotion || isSoftwareGl ? 0 : pointerRef.current.x * 0.22;
    const targetY = camConfig.baseY + (reducedMotion || isSoftwareGl ? 0 : -pointerRef.current.y * 0.12);

    if (isSoftwareGl || reducedMotion) {
      camera.position.set(targetX, targetY, targetZ);
    } else {
      camera.position.x = THREE.MathUtils.damp(camera.position.x, targetX, 3.6, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, targetY, 3.6, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, targetZ, 3.2, dt);
    }
    camera.lookAt(0, camConfig.lookAtY, 0);
  });

  return (
    <>
      <SoftwareGlRevealPacer
        isSoftwareGl={isSoftwareGl}
        stage={stage}
        concealed={concealed}
        themeId={theme.id}
      />

      {/* Cool-shadow / warm-highlight hemisphere fill (never flat white ambient) */}
      <hemisphereLight args={['#CBD5E1', '#0B0B11', 0.42]} />

      {/* Primary Key Light (max 1 shadow caster) */}
      <directionalLight
        ref={keyLightRef}
        position={[2.4, 3.8, 5.2]}
        intensity={1.8}
        color={NEUTRAL_SUSPENSE_COLORS.keyLightColor}
        castShadow={!isSoftwareGl}
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-bias={-0.0005}
        shadow-normalBias={0.02}
      />

      {/* Dramatic Role-Tinted Rim Light (lean directional rim on software WebGL, full spot+underfill on GPU) */}
      {isSoftwareGl ? (
        <directionalLight
          ref={swRimLightRef}
          position={[-2.8, 3.6, -2.6]}
          intensity={1.25}
          color={NEUTRAL_SUSPENSE_COLORS.rimLightColor}
        />
      ) : (
        <>
          <spotLight
            ref={rimLightRef}
            position={[-2.8, 4.2, -3.2]}
            angle={0.68}
            penumbra={0.85}
            intensity={18}
            distance={16}
            decay={1.6}
            color={NEUTRAL_SUSPENSE_COLORS.rimLightColor}
          />

          {/* Subtle warm under-fill so lower card bevel catches edge luster */}
          <pointLight position={[0, -2.4, 2.8]} intensity={3.2} distance={8} color={theme.frameColor} />
        </>
      )}

      {/* Grounded subtle noir stage reflection disk deep below the floating card */}
      <mesh position={[0, -1.75, -0.4]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow={!isSoftwareGl}>
        <circleGeometry args={[5.5, 40]} />
        <meshStandardMaterial
          color="#0B0B10"
          metalness={0.35}
          roughness={0.78}
        />
      </mesh>

      <RoleCard3D
        theme={theme}
        textures={textures}
        kinematicsRef={kinematicsRef}
        pointerRef={pointerRef}
        isSoftwareGl={isSoftwareGl}
        reducedMotion={reducedMotion}
        onCardClick={onCardClick}
      />

      <RoleParticles3D
        theme={theme}
        kinematicsRef={kinematicsRef}
        isSoftwareGl={isSoftwareGl}
        reducedMotion={reducedMotion}
      />
    </>
  );
};

interface ErrorBoundaryState {
  hasError: boolean;
}

class RevealSceneErrorBoundary extends Component<
  { onError: () => void; children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(): void {
    this.props.onError();
  }

  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

/**
 * Isolated R3F Canvas for the Cinematic 3D Role Reveal with ACES tone mapping,
 * WebGL context-loss recovery, and strict GPU cleanup.
 */
export const RoleRevealScene3D: React.FC<RoleRevealScene3DProps> = (props) => {
  const [contextLost, setContextLost] = useState(false);

  if (contextLost) return null;

  return (
    <RevealSceneErrorBoundary onError={props.onWebGLFailure}>
      <div
        className="w-full h-full relative"
        data-testid="role-reveal-3d-canvas"
        aria-label="Cinematic 3D secret role reveal card"
      >
        <Canvas
          frameloop={props.isSoftwareGl ? 'demand' : 'always'}
          shadows={props.isSoftwareGl ? false : 'percentage'}
          dpr={props.isSoftwareGl ? 1 : [1, 2]}
          camera={{ fov: 38, near: 0.1, far: 30, position: [0, 0.08, 6.25] }}
          gl={{
            antialias: !props.isSoftwareGl,
            powerPreference: 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.12,
            outputColorSpace: THREE.SRGBColorSpace,
          }}
          onCreated={({ gl }) => {
            const canvas = gl.domElement;
            const handleLost = (e: Event) => {
              e.preventDefault();
              setContextLost(true);
              props.onWebGLFailure();
            };
            const handleRestored = () => {
              setContextLost(false);
            };
            canvas.addEventListener('webglcontextlost', handleLost, false);
            canvas.addEventListener('webglcontextrestored', handleRestored, false);
          }}
        >
          <RevealStageContent {...props} />
        </Canvas>
      </div>
    </RevealSceneErrorBoundary>
  );
};
