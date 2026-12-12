import React, { Component, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { NightRoleConfig, NightTargetOption } from './nightRoleRegistry';
import type { NightStage } from './nightStateMachine';
import {
  computeNightCamera,
  computePlazaPositions,
  type PlazaFigureSlot,
} from './nightPlazaLayout';
import { createNightSceneTextures } from './nightTextures';
import { NoirCityPlaza } from './NoirCityPlaza';
import { NightSuspectFigure3D } from './NightSuspectFigure3D';
import { NightWeatherParticles3D } from './NightWeatherParticles3D';

export interface NightScene3DProps {
  roleConfig: NightRoleConfig;
  targets: NightTargetOption[];
  stage: NightStage;
  entryProgress: number;
  hoveredTargetId: string | null;
  selectedTargetId: string | null;
  lockedTargetId: string | null;
  canInteract: boolean;
  isSoftwareGl: boolean;
  reducedMotion: boolean;
  onHoverChange: (userId: string | null) => void;
  onSelectTarget: (userId: string) => void;
  onWebGLFailure: () => void;
}

// Scratch vectors for zero-GC camera damping
const _targetCamPos = new THREE.Vector3();
const _targetLookAt = new THREE.Vector3();
const _currentLookAt = new THREE.Vector3(0, 0.85, -2.2);

/**
 * Coalesced WebGL2 fenceSync demand driver for SwiftShader / software WebGL.
 * Smoothly steps through ENTERING curtain lift and interaction updates, then rests
 * idle so HUD interactions and screenshots never experience main-thread stalls.
 */
const SoftwareGlNightPacer: React.FC<{
  isSoftwareGl: boolean;
  stage: NightStage;
  hoveredTargetId: string | null;
  selectedTargetId: string | null;
  lockedTargetId: string | null;
  targetCount: number;
}> = ({
  isSoftwareGl,
  stage,
  hoveredTargetId,
  selectedTargetId,
  lockedTargetId,
  targetCount,
}) => {
  const { gl, invalidate } = useThree();

  useEffect(() => {
    if (!isSoftwareGl) return;
    let alive = true;
    let timerId = 0;
    let rafId = 0;

    const isAnimating = stage === 'ENTERING';

    const drawStep = (remainingSettledDraws: number) => {
      if (!alive) return;
      invalidate();

      const scheduleNext = () => {
        if (!alive) return;
        if (isAnimating) {
          timerId = window.setTimeout(() => drawStep(0), 220);
        } else if (remainingSettledDraws > 0) {
          timerId = window.setTimeout(() => drawStep(remainingSettledDraws - 1), 160);
        }
      };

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

    // Trigger immediate draw + 2 damped settle draws on focus/selection change
    drawStep(isAnimating ? 0 : 2);

    return () => {
      alive = false;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
    };
  }, [gl, invalidate, isSoftwareGl, stage, hoveredTargetId, selectedTargetId, lockedTargetId, targetCount]);

  return null;
};

const NightPlazaContent: React.FC<NightScene3DProps> = ({
  roleConfig,
  targets,
  stage,
  entryProgress,
  hoveredTargetId,
  selectedTargetId,
  lockedTargetId,
  canInteract,
  isSoftwareGl,
  reducedMotion,
  onHoverChange,
  onSelectTarget,
}) => {
  const { gl, scene, camera, size } = useThree();
  const focusLightRef = useRef<THREE.PointLight>(null);

  const aspect = size.width / Math.max(1, size.height);
  const isCompact = size.width < 768;

  const camRig = useMemo(() => computeNightCamera(aspect), [aspect]);

  const userIdsKey = targets.map((t) => t.player.user_id).join(',');
  const slots = useMemo(
    () =>
      computePlazaPositions(
        targets.map((t) => t.player.user_id),
        isCompact
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [userIdsKey, isCompact]
  );

  const slotMap = useMemo(() => {
    const map = new Map<string, PlazaFigureSlot>();
    for (const s of slots) map.set(s.userId, s);
    return map;
  }, [slots]);

  const textures = useMemo(
    () => createNightSceneTextures(gl.capabilities.getMaxAnisotropy()),
    [gl]
  );

  useEffect(() => {
    return () => {
      textures.dispose();
    };
  }, [textures]);

  // Procedural Studio IBL (RoomEnvironment on GPU; instant studio map on software WebGL) + Horizon Fog
  useEffect(() => {
    const bgColor = new THREE.Color(roleConfig.fogTintHex);
    scene.background = bgColor;
    scene.fog = new THREE.FogExp2(bgColor.getHex(), 0.032);

    if (isSoftwareGl) {
      const envCanvas = document.createElement('canvas');
      envCanvas.width = 64;
      envCanvas.height = 32;
      const ctx = envCanvas.getContext('2d');
      if (ctx) {
        const g = ctx.createLinearGradient(0, 0, 0, 32);
        g.addColorStop(0, '#1D2944');
        g.addColorStop(0.32, '#5F77A0');
        g.addColorStop(0.55, '#191D2B');
        g.addColorStop(0.8, '#3D2E1E');
        g.addColorStop(1, '#090C14');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 64, 32);
      }
      const envTex = new THREE.CanvasTexture(envCanvas);
      envTex.mapping = THREE.EquirectangularReflectionMapping;
      envTex.colorSpace = THREE.SRGBColorSpace;
      envTex.needsUpdate = true;
      scene.environment = envTex;
      return () => {
        scene.environment = null;
        envTex.dispose();
      };
    }

    const pmrem = new THREE.PMREMGenerator(gl);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmrem.dispose();

    return () => {
      scene.environment = null;
      envTarget.dispose();
    };
  }, [gl, scene, isSoftwareGl, roleConfig.fogTintHex]);

  // Sync camera FOV smoothly on resize
  useEffect(() => {
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = camRig.fov;
      camera.updateProjectionMatrix();
    }
  }, [camera, camRig.fov]);

  // Reset camera immediately on initial mount to avoid jump
  const initializedCamRef = useRef(false);
  useEffect(() => {
    if (!initializedCamRef.current) {
      initializedCamRef.current = true;
      const startPos = entryProgress < 1 ? camRig.entryPosition : camRig.restPosition;
      camera.position.set(startPos[0], startPos[1], startPos[2]);
      _currentLookAt.set(camRig.restLookAt[0], camRig.restLookAt[1], camRig.restLookAt[2]);
      camera.lookAt(_currentLookAt);
    }
  }, [camera, camRig, entryProgress]);

  // Smooth exponential camera choreography & focus spotlight tracking
  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.1);
    const t = clock.getElapsedTime();

    const activeFocusId = lockedTargetId ?? selectedTargetId ?? hoveredTargetId;
    const focusSlot = activeFocusId ? slotMap.get(activeFocusId) : undefined;

    if (stage === 'ENTERING' && entryProgress < 1 && !reducedMotion) {
      const ease = 1 - Math.pow(1 - entryProgress, 3);
      _targetCamPos.set(
        THREE.MathUtils.lerp(camRig.entryPosition[0], camRig.restPosition[0], ease),
        THREE.MathUtils.lerp(camRig.entryPosition[1], camRig.restPosition[1], ease),
        THREE.MathUtils.lerp(camRig.entryPosition[2], camRig.restPosition[2], ease)
      );
      _targetLookAt.set(camRig.restLookAt[0], camRig.restLookAt[1], camRig.restLookAt[2]);
    } else {
      const swayX = reducedMotion || isSoftwareGl ? 0 : Math.sin(t * 0.28) * 0.18;
      const swayY = reducedMotion || isSoftwareGl ? 0 : Math.cos(t * 0.22) * 0.05;
      const focusShiftX = focusSlot ? focusSlot.x * camRig.focusShiftScale : 0;
      const lockedPull = stage === 'LOCKED_WAITING' ? camRig.lockedPullbackZ : 0;

      _targetCamPos.set(
        camRig.restPosition[0] + focusShiftX + swayX,
        camRig.restPosition[1] + swayY,
        camRig.restPosition[2] + lockedPull
      );

      _targetLookAt.set(
        focusSlot ? focusSlot.x * 0.45 : camRig.restLookAt[0],
        focusSlot ? focusSlot.y + 1.1 : camRig.restLookAt[1],
        focusSlot ? focusSlot.z * 0.35 - 1.3 : camRig.restLookAt[2]
      );
    }

    const dampFactor = isSoftwareGl || reducedMotion ? 16 : 4.2;
    camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetCamPos.x, dampFactor, dt);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetCamPos.y, dampFactor, dt);
    camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetCamPos.z, dampFactor, dt);

    _currentLookAt.x = THREE.MathUtils.damp(_currentLookAt.x, _targetLookAt.x, dampFactor, dt);
    _currentLookAt.y = THREE.MathUtils.damp(_currentLookAt.y, _targetLookAt.y, dampFactor, dt);
    _currentLookAt.z = THREE.MathUtils.damp(_currentLookAt.z, _targetLookAt.z, dampFactor, dt);
    camera.lookAt(_currentLookAt);

    if (focusLightRef.current) {
      const lx = focusSlot ? focusSlot.x : 0;
      const ly = focusSlot ? focusSlot.y + 2.75 : 3.2;
      const lz = focusSlot ? focusSlot.z + 0.85 : -1.2;
      focusLightRef.current.position.x = THREE.MathUtils.damp(
        focusLightRef.current.position.x,
        lx,
        8,
        dt
      );
      focusLightRef.current.position.y = THREE.MathUtils.damp(
        focusLightRef.current.position.y,
        ly,
        8,
        dt
      );
      focusLightRef.current.position.z = THREE.MathUtils.damp(
        focusLightRef.current.position.z,
        lz,
        8,
        dt
      );
      const targetIntensity = focusSlot ? (lockedTargetId ? 5.2 : 3.8) : 1.1;
      focusLightRef.current.intensity = THREE.MathUtils.damp(
        focusLightRef.current.intensity,
        targetIntensity,
        7,
        dt
      );
    }
  });

  return (
    <>
      <SoftwareGlNightPacer
        isSoftwareGl={isSoftwareGl}
        stage={stage}
        hoveredTargetId={hoveredTargetId}
        selectedTargetId={selectedTargetId}
        lockedTargetId={lockedTargetId}
        targetCount={targets.length}
      />

      {/* Balanced Nocturnal 3-Point Rig: Cool Moonlight Key + Hemisphere Fill + Warm Lamps + Role Focus */}
      <hemisphereLight args={['#3A527A', '#141118', 0.92]} />
      <directionalLight
        position={[8, 15, -12]}
        color={roleConfig.moonTintHex}
        intensity={1.75}
        castShadow={!isSoftwareGl}
        shadow-mapSize={[1024, 1024]}
        shadow-camera-near={1}
        shadow-camera-far={42}
        shadow-camera-left={-12}
        shadow-camera-right={12}
        shadow-camera-top={12}
        shadow-camera-bottom={-12}
        shadow-bias={-0.0005}
        shadow-normalBias={0.02}
      />
      {/* Gentle cool front fill so noir silhouettes retain crisp coat/hat contours */}
      <directionalLight position={[-4, 5, 11]} color="#7D98C2" intensity={0.62} />

      {/* Role-tinted dynamic focus light tracking hovered/selected/locked suspect */}
      <pointLight
        ref={focusLightRef}
        position={[0, 3.0, -1.2]}
        color={roleConfig.accentHex}
        intensity={1.4}
        distance={9.5}
        decay={1.8}
      />

      <NoirCityPlaza
        textures={textures}
        hasBackTerrace={targets.length >= 9}
        moonTintHex={roleConfig.moonTintHex}
        accentHex={roleConfig.accentHex}
        isSoftwareGl={isSoftwareGl}
        reducedMotion={reducedMotion}
      />

      {targets.map((option) => {
        const slot = slotMap.get(option.player.user_id);
        if (!slot) return null;
        return (
          <NightSuspectFigure3D
            key={option.player.user_id}
            option={option}
            slot={slot}
            accentHex={roleConfig.accentHex}
            ringHex={roleConfig.ringHex}
            isHovered={hoveredTargetId === option.player.user_id}
            isSelected={selectedTargetId === option.player.user_id}
            isLocked={lockedTargetId === option.player.user_id}
            canInteract={canInteract}
            contactShadowMap={textures.contactShadowMap}
            isSoftwareGl={isSoftwareGl}
            reducedMotion={reducedMotion}
            onHoverChange={onHoverChange}
            onSelect={onSelectTarget}
          />
        );
      })}

      <NightWeatherParticles3D
        accentHex={roleConfig.accentHex}
        reducedMotion={reducedMotion || isSoftwareGl}
      />
    </>
  );
};

class NightSceneErrorBoundary extends Component<
  { onError: () => void; children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { onError: () => void; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

export const NightScene3D: React.FC<NightScene3DProps> = (props) => {
  const [contextLost, setContextLost] = useState(false);

  if (contextLost) return null;

  return (
    <NightSceneErrorBoundary onError={props.onWebGLFailure}>
      <div
        data-testid="night-3d-canvas"
        className="absolute inset-0 w-full h-full select-none"
      >
        <Canvas
          frameloop={props.isSoftwareGl ? 'demand' : 'always'}
          shadows={!props.isSoftwareGl}
          dpr={props.isSoftwareGl ? 1 : [1, 2]}
          camera={{ fov: 42, near: 0.2, far: 95, position: [0, 3.05, 9.8] }}
          gl={{
            antialias: !props.isSoftwareGl,
            powerPreference: 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.15,
          }}
          onCreated={({ gl }) => {
            gl.outputColorSpace = THREE.SRGBColorSpace;
            const canvas = gl.domElement;
            const handleContextLost = (event: Event) => {
              event.preventDefault();
              setContextLost(true);
              props.onWebGLFailure();
            };
            canvas.addEventListener('webglcontextlost', handleContextLost, { once: true });
          }}
        >
          <NightPlazaContent {...props} />
        </Canvas>
      </div>
    </NightSceneErrorBoundary>
  );
};
