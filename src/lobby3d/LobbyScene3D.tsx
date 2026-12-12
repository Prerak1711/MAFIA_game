import React, { Component, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { RoomMember } from '../shared/types';
import {
  assignStableSeats,
  computeResponsiveCamera,
  computeSeatFocusTarget,
  computeTableMetrics,
  getSeatTransform,
} from './seatLayout';
import { createParlorTextures } from './proceduralTextures';
import { NoirMeetingRoom } from './NoirMeetingRoom';
import { PlayerSeat3D } from './PlayerSeat3D';

export interface LobbyScene3DProps {
  members: RoomMember[];
  hostUserId: string;
  currentUserId: string;
  hoveredMemberId: string | null;
  selectedMemberId: string | null;
  isSoftwareGl: boolean;
  reducedMotion: boolean;
  isLaunching: boolean;
  onHoverMember: (userId: string | null) => void;
  onSelectMember: (userId: string) => void;
  onWebGLFailure: () => void;
}

// Pre-allocated scratch vectors for zero-GC camera damping
const _targetVec = new THREE.Vector3();
const _launchPos = new THREE.Vector3();
const _launchLook = new THREE.Vector3(0, 1.02, 0);

/**
 * Software-WebGL Coalesced Demand Driver (Three.js skill directive):
 * On SwiftShader / CPU WebGL, runs frameloop="demand" and coalesces state/prop updates
 * through WebGL2 fenceSync (`afterDraw`), preventing endless CPU frame loops from starving
 * DOM events or headless screenshots while guaranteeing crisp rendered updates.
 */
const SoftwareGlDemandSync: React.FC<{
  isSoftwareGl: boolean;
  revisionKey: string;
}> = ({ isSoftwareGl, revisionKey }) => {
  const { gl, invalidate } = useThree();
  const busyRef = useRef(false);
  const dirtyRef = useRef(false);

  useEffect(() => {
    if (!isSoftwareGl) return;
    let alive = true;
    let timerId = 0;

    const triggerRender = () => {
      if (!alive) return;
      if (busyRef.current) {
        dirtyRef.current = true;
        return;
      }
      busyRef.current = true;
      dirtyRef.current = false;
      invalidate();

      const finish = () => {
        if (!alive) return;
        busyRef.current = false;
        if (dirtyRef.current) {
          dirtyRef.current = false;
          triggerRender();
        }
      };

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
            timerId = window.setTimeout(poll, 8);
          } else {
            if (sync) ctx.deleteSync(sync);
            timerId = window.setTimeout(finish, 80);
          }
        };
        timerId = window.setTimeout(poll, 8);
      } else {
        timerId = window.setTimeout(finish, 80);
      }
    };

    // Draw initial settled frame and one follow-up after RoomEnvironment attaches
    triggerRender();
    const followUp = window.setTimeout(triggerRender, 160);

    return () => {
      alive = false;
      busyRef.current = false;
      window.clearTimeout(timerId);
      window.clearTimeout(followUp);
    };
  }, [gl, invalidate, isSoftwareGl, revisionKey]);

  return null;
};

/**
 * Orchestrates entrance camera sweep, slow ambient table orbit, damped drag-to-look,
 * subtle hover/selected seat focus, and dramatic match-start push-in toward the table dossier.
 */
const LobbyCameraRig: React.FC<{
  tableRadius: number;
  focusSeat: { x: number; z: number } | null;
  isSoftwareGl: boolean;
  reducedMotion: boolean;
  isLaunching: boolean;
}> = ({ tableRadius, focusSeat, isSoftwareGl, reducedMotion, isLaunching }) => {
  const { camera, size, invalidate } = useThree();
  const controlsRef = useRef<OrbitControlsImpl | null>(null);

  const isDraggingRef = useRef(false);
  const lastUserInteractRef = useRef(0);
  const skipIntro = reducedMotion || isSoftwareGl;
  const entranceDoneRef = useRef(skipIntro);
  const orbitAngleRef = useRef(0);

  const camConfig = useMemo(
    () => computeResponsiveCamera(size.width / Math.max(1, size.height), tableRadius),
    [size.width, size.height, tableRadius]
  );

  // Sync perspective FOV & settled framing on resize / orientation change
  useEffect(() => {
    const persp = camera as THREE.PerspectiveCamera;
    if (persp.isPerspectiveCamera && Math.abs(persp.fov - camConfig.fov) > 0.2) {
      persp.fov = camConfig.fov;
      persp.updateProjectionMatrix();
    }
    if (isSoftwareGl && !isDraggingRef.current && !isLaunching) {
      camera.position.set(0.55, camConfig.height, camConfig.distance);
      if (controlsRef.current) {
        controlsRef.current.target.set(0, 0.92, 0);
        controlsRef.current.update();
      } else {
        camera.lookAt(0, 0.92, 0);
      }
      invalidate();
    }
  }, [camera, camConfig.fov, camConfig.height, camConfig.distance, isSoftwareGl, isLaunching, invalidate]);

  // Set dramatic elevated start angle on GPU mount, or crisp framed angle on software WebGL / reduced motion
  useEffect(() => {
    if (skipIntro) {
      camera.position.set(0.55, camConfig.height, camConfig.distance);
      camera.lookAt(0, 0.92, 0);
      entranceDoneRef.current = true;
    } else {
      camera.position.set(1.6, camConfig.height + 2.1, camConfig.distance + 2.4);
      camera.lookAt(0, 0.92, 0);
      entranceDoneRef.current = false;
    }
    // Only run on initial mount of the lobby canvas
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useFrame((_state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const controls = controlsRef.current;

    // 1. Cinematic match-start push-in toward the center dossier
    if (isLaunching) {
      _launchPos.set(0, 1.95, 1.45);
      camera.position.lerp(_launchPos, isSoftwareGl ? 0.65 : 1 - Math.exp(-3.6 * dt));
      if (controls) {
        controls.target.lerp(_launchLook, isSoftwareGl ? 0.65 : 1 - Math.exp(-5 * dt));
        controls.update();
      } else {
        camera.lookAt(_launchLook);
      }
      return;
    }

    // 2. Smooth entrance glide on GPU (yields immediately if user interacts)
    if (!entranceDoneRef.current && !isDraggingRef.current) {
      const targetX = Math.sin(orbitAngleRef.current) * camConfig.distance;
      const targetZ = Math.cos(orbitAngleRef.current) * camConfig.distance;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, targetX, 2.4, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, camConfig.height, 2.4, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, targetZ, 2.4, dt);

      const distErr =
        Math.hypot(camera.position.x - targetX, camera.position.z - targetZ) +
        Math.abs(camera.position.y - camConfig.height);
      if (distErr < 0.09) {
        entranceDoneRef.current = true;
      }
    } else if (!reducedMotion && !isSoftwareGl && !isDraggingRef.current) {
      // 3. Slow atmospheric orbit after 3.2s of idle following manual drag (GPU continuous mode)
      const idleSec = performance.now() / 1000 - lastUserInteractRef.current;
      if (idleSec > 3.2) {
        const currentR = Math.hypot(camera.position.x, camera.position.z);
        const desiredR = THREE.MathUtils.clamp(currentR, camConfig.minDistance, camConfig.maxDistance);
        const currentAngle = Math.atan2(camera.position.x, camera.position.z);
        const nextAngle = currentAngle + dt * 0.085;
        camera.position.x = Math.sin(nextAngle) * desiredR;
        camera.position.z = Math.cos(nextAngle) * desiredR;
      }
    }

    // 4. Gentle focus shift toward hovered or selected seated player
    if (controls && !isDraggingRef.current) {
      const [fx, fy, fz] = computeSeatFocusTarget(focusSeat, 0.28);
      _targetVec.set(fx, fy, fz);
      const distSq = controls.target.distanceToSquared(_targetVec);
      if (isSoftwareGl) {
        if (distSq > 1e-5) {
          controls.target.copy(_targetVec);
          controls.update();
        }
      } else {
        controls.target.lerp(_targetVec, 1 - Math.exp(-4.5 * dt));
        controls.update();
      }
    } else if (controls && !isSoftwareGl) {
      controls.update();
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enablePan={false}
      enableZoom
      enableDamping={!isSoftwareGl}
      dampingFactor={0.07}
      rotateSpeed={0.58}
      zoomSpeed={0.75}
      minPolarAngle={0.46}
      maxPolarAngle={1.24}
      minDistance={camConfig.minDistance}
      maxDistance={camConfig.maxDistance}
      onChange={() => {
        if (isSoftwareGl && isDraggingRef.current) invalidate();
      }}
      onStart={() => {
        isDraggingRef.current = true;
        entranceDoneRef.current = true;
      }}
      onEnd={() => {
        isDraggingRef.current = false;
        lastUserInteractRef.current = performance.now() / 1000;
        if (isSoftwareGl) invalidate();
      }}
    />
  );
};

/**
 * Inner scene graph owning shared procedural textures with guaranteed GPU disposal on unmount.
 */
const ParlorSceneContent: React.FC<LobbyScene3DProps> = ({
  members,
  hostUserId,
  currentUserId,
  hoveredMemberId,
  selectedMemberId,
  isSoftwareGl,
  reducedMotion,
  isLaunching,
  onHoverMember,
  onSelectMember,
}) => {
  const { gl } = useThree();
  const seatMapRef = useRef<Map<string, number>>(new Map());

  const textures = useMemo(
    () => createParlorTextures(gl.capabilities.getMaxAnisotropy()),
    [gl]
  );

  useEffect(() => {
    return () => {
      textures.dispose();
    };
  }, [textures]);

  const metrics = useMemo(() => computeTableMetrics(members.length), [members.length]);

  const seatAssignments = useMemo(() => {
    const next = assignStableSeats(members, hostUserId, seatMapRef.current, metrics.seatCount);
    seatMapRef.current = next;
    return next;
  }, [members, hostUserId, metrics.seatCount]);

  // Reverse lookup seatIndex -> RoomMember
  const seatOccupants = useMemo(() => {
    const bySeat = new Map<number, RoomMember>();
    for (const member of members) {
      const idx = seatAssignments.get(member.user_id);
      if (idx !== undefined) bySeat.set(idx, member);
    }
    return bySeat;
  }, [members, seatAssignments]);

  const seatSlots = useMemo(() => {
    return Array.from({ length: metrics.seatCount }, (_, idx) => ({
      seatIndex: idx,
      seatTransform: getSeatTransform(idx, metrics.seatCount, metrics.chairRadius),
      coasterTransform: getSeatTransform(idx, metrics.seatCount, metrics.coasterRadius),
    }));
  }, [metrics.seatCount, metrics.chairRadius, metrics.coasterRadius]);

  const activeFocusId = hoveredMemberId ?? selectedMemberId;
  const focusSeat = useMemo(() => {
    if (!activeFocusId) return null;
    const idx = seatAssignments.get(activeFocusId);
    if (idx === undefined) return null;
    return getSeatTransform(idx, metrics.seatCount, metrics.chairRadius);
  }, [activeFocusId, seatAssignments, metrics.seatCount, metrics.chairRadius]);

  const revisionKey = useMemo(() => {
    const memberSig = members
      .map((m) => `${m.user_id}:${m.avatar_id}:${m.is_ready ? 1 : 0}:${m.is_connected ? 1 : 0}`)
      .join('|');
    return `${memberSig}|${hostUserId}|${hoveredMemberId ?? ''}|${selectedMemberId ?? ''}|${isLaunching ? 1 : 0}`;
  }, [members, hostUserId, hoveredMemberId, selectedMemberId, isLaunching]);

  return (
    <>
      <SoftwareGlDemandSync isSoftwareGl={isSoftwareGl} revisionKey={revisionKey} />

      <LobbyCameraRig
        tableRadius={metrics.tableRadius}
        focusSeat={focusSeat}
        isSoftwareGl={isSoftwareGl}
        reducedMotion={reducedMotion}
        isLaunching={isLaunching}
      />

      <NoirMeetingRoom
        tableRadius={metrics.tableRadius}
        textures={textures}
        isSoftwareGl={isSoftwareGl}
        reducedMotion={reducedMotion}
        isLaunching={isLaunching}
      />

      {seatSlots.map(({ seatIndex, seatTransform, coasterTransform }) => {
        const occupant = seatOccupants.get(seatIndex) ?? null;
        return (
          <PlayerSeat3D
            key={seatIndex}
            seatTransform={seatTransform}
            coasterTransform={coasterTransform}
            member={occupant}
            isHost={Boolean(occupant && occupant.user_id === hostUserId)}
            isMe={Boolean(occupant && occupant.user_id === currentUserId)}
            isHovered={Boolean(occupant && occupant.user_id === hoveredMemberId)}
            isSelected={Boolean(occupant && occupant.user_id === selectedMemberId)}
            isSoftwareGl={isSoftwareGl}
            reducedMotion={reducedMotion}
            contactShadowMap={textures.contactShadowMap}
            onHoverChange={onHoverMember}
            onSelect={onSelectMember}
          />
        );
      })}
    </>
  );
};

interface ErrorBoundaryState {
  hasError: boolean;
}

class SceneErrorBoundary extends Component<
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
 * Isolated R3F Canvas container with WebGL context-loss protection, ACES filmic tone mapping,
 * software-WebGL pacing, and strict cleanup.
 */
export const LobbyScene3D: React.FC<LobbyScene3DProps> = (props) => {
  const [contextLost, setContextLost] = useState(false);

  if (contextLost) {
    return null;
  }

  return (
    <SceneErrorBoundary onError={props.onWebGLFailure}>
      <div
        className="w-full h-full relative"
        data-testid="lobby-3d-canvas"
        aria-label="Interactive 3D Mafia meeting room"
      >
        <Canvas
          frameloop={props.isSoftwareGl ? 'demand' : 'always'}
          shadows={props.isSoftwareGl ? false : 'percentage'}
          dpr={props.isSoftwareGl ? 1 : [1, 2]}
          camera={{ fov: 42, near: 0.1, far: 45, position: [0, 4.1, 7.2] }}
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
          <ParlorSceneContent {...props} />
        </Canvas>
      </div>
    </SceneErrorBoundary>
  );
};
