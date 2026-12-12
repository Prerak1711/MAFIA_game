# Cinematic 3D Role Reveal System — Implementation Plan

> **Status**: Planning Document Only (No Source Code Modified)  
> **Project**: MAFIA Multiplayer Web Game (`React 19 + TypeScript + Vite + R3F/Drei/Three.js` on Vercel; `Express + ws + Firebase Admin` on Render)  
> **Confirmed Design Decisions**:
> - **Continue & Timer Sync**: Server-synced `Continue` acknowledgment (`POST /api/games/:gameId/role-reveal-ready`) with an extended **15-second** `role_reveal` phase timer across all presets (`fast`, `normal`, `slow`).
> - **Flip Choreography**: **Auto-flip after a short suspense beat**, with tap/click on the card (or `Space`/`Enter`) to skip straight into the flip.
> - **3D Card Face Design**: **Embossed 3D card** with procedural foil/filigree relief and a **floating 3D composite role emblem** hovering above the revealed front face.
> - **Godfather Variant**: Distinct **crimson-and-gold Godfather crown theme** (separate from standard crimson Mafia) while displaying the private Mafia Syndicate allies list.

---

## 1. Existing Architecture Analysis

### 1.1 Frontend Stack & Runtime Composition
- **Framework & 3D Stack** (`package.json`):
  - `react` `^19.0.0`, `react-dom` `^19.0.0`, `typescript` `^5.8.2`, `vite` `^6.2.0`, `tailwindcss` `^4.1.0`.
  - `three` `^0.187.0`, `@types/three` `^0.187.0`, `@react-three/fiber` `^9.8.2`, `@react-three/drei` `^10.7.9`.
  - **No new npm dependencies are required**; all 3D rendering, procedural PBR textures, instanced particles, and Web Audio synthesis can be implemented using installed packages.
- **Root State & Phase Routing** (`src/App.tsx`):
  - Manages Firebase Auth (`useFirebaseAuth`), transport bootstrap (`mafiaApi`), WebSocket subscription (`MafiaRealtimeClient`), server clock offset (`serverOffsetMs`), and a 250ms UI tick (`nowMs`) computing `remainingSeconds` and `totalPhaseSeconds`.
  - Renders full-screen in-game phase routes when `activeRoom && activeGame && snapshot` are present (lines 602–733). Specifically:
    - Line 642 renders `{activeGame.phase === 'role_reveal' && <RoleRevealScreen {...common} />}`.
  - Keeps a single persistent `<AudioControl />` mounted top-right (`z-50`) and drives `audioEngine.setMusicTrack(currentMusicTrack)` via `resolveMusicTrack(...)` (lines 381–390).
  - Runs a host-only idempotent fallback (`mafiaApi.advancePhase`) if `syncedNow >= activeGame.phase_ends_at + 400` (lines 365–378).
- **Current Role Reveal Screen** (`src/screens/GamePhaseScreens.tsx`, lines 44–78):
  - Minimal 2D CSS-flip screen wrapping `<RoleCard />` from `src/components/DesignSystem.tsx` with a `<TimerRing />`.
  - Currently requires manual tap to flip, has no Continue button, no role-specific 3D staging/lighting/particles, and only runs for 8 seconds.
- **Existing 3D Lobby Implementation** (`src/lobby3d/`):
  - `CinematicLobbyScreen.tsx`: Full-viewport 3D lobby with `usePrefersReducedMotion`, `detectWebGLSupport()`, `2D View` toggle, WebGL error boundary fallback, and a 680ms camera push-in (`isLaunching`) inside `handleStartGame` before invoking `onStartGame()`.
  - `LobbyScene3D.tsx`: Proven React 19 + R3F v9 patterns:
    - `ACESFilmicToneMapping`, `SRGBColorSpace`, `dpr={isSoftwareGl ? 1 : [1, 2]}`, `antialias: !isSoftwareGl`.
    - `SoftwareGlDemandSync` using `frameloop={isSoftwareGl ? 'demand' : 'always'}` and WebGL2 `fenceSync` (`afterDraw`) so headless/SwiftShader browsers never starve DOM events.
    - `SceneErrorBoundary` + `webglcontextlost` / `webglcontextrestored` listeners triggering clean 2D fallback.
    - **Critical React 19 lesson already validated in this codebase**: Avoid Drei `<Html>` (which triggers synchronous nested-root unmount warnings in React 19); keep essential UI text in semantic DOM overlays above the canvas and use procedural `CanvasTexture` / meshes inside the 3D scene.
  - `proceduralTextures.ts`: Exports cached `detectWebGLSupport()` (detecting WebGL2/WebGL and SwiftShader/software rasterizers via `WEBGL_debug_renderer_info` and immediately releasing the probe via `WEBGL_lose_context`).

### 1.2 Backend, Role Assignment & Real-Time Synchronization
- **Server-Authoritative Game Engine** (`src/server/gameEngine.ts`):
  - `startGame(roomId, hostId)` (lines 660–741) verifies host status, player count (5–15), and ready state, shuffles `buildRoleDeck(members.length)` server-side, stores private assignments in `game.roles: Record<string, SecretPlayerRole>`, initializes `phase: 'role_reveal'` with `phase_ends_at = now + room.settings.durations.role_reveal * 1000`, and calls `this.notifyRoom(room.id)`.
  - `advancePhase(gameId, ...)` (lines 1015–1069) transitions `role_reveal -> night` once `now >= phase_ends_at`.
  - `tick()` (lines 1075–1125) runs every 1s on the server (and in `LocalMafiaRuntime`) to advance expired phases automatically.
  - **Existing early-advance pattern**: `markDiscussionReady(gameId, userId)` (lines 890–913) appends `userId` to `game.discussion_ready_user_ids` and immediately transitions `discussion -> voting` once all alive human players (`!p.is_bot && p.is_alive`) are present in that array.
- **Role Privacy & RLS Boundary** (`src/server/gameEngine.ts`, lines 1461–1605; `src/server/appFactory.ts`, lines 201–223):
  - `broadcastRoomSnapshot(roomId)` iterates over each non-bot member and generates a **unique, per-UID snapshot** via `engine.getClientSnapshot(roomId, member.user_id)`, sending it strictly to `clientSockets.get(member.user_id)`.
  - Inside `getClientSnapshot`:
    - `game.players[i].revealed_role` is always `null` for living players.
    - `my_role` contains ONLY the authenticated viewer's own `role`, `team`, `teammates` (populated ONLY if `viewerSecret.team === 'mafia'`), and `doctor_constraints` (populated ONLY if `viewerSecret.role === 'doctor'`).
- **Transport & Auth** (`src/server/appFactory.ts`, `src/services/api.ts`, `src/services/localRuntime.ts`):
  - REST endpoints use `requireAuth` (Firebase Admin JWT verification via `Authorization: Bearer <idToken>`) and never trust `x-user-id` or body-supplied user IDs.
  - WebSocket (`/ws`) authenticates on HTTP upgrade via `Sec-WebSocket-Protocol: ['mafia-v1', 'bearer.<idToken>']`.
  - Offline/solo fallback transparently routes `mafiaApi.*` calls to `LocalMafiaRuntime` (same `MafiaGameEngine` class).

### 1.3 Audio Architecture (`src/services/audio.ts`)
- Single global singleton `audioEngine = new NoirAudioEngine()`.
- `resolveMusicTrack(...)` maps `role_reveal` and `night` to `'night'` (`After Dark`), preventing an awkward music restart when `role_reveal` transitions into `night`.
- `play(kind: SoundEffectKind)` synthesizes zero-dependency procedural Web Audio SFX (`tone`, `noiseBurst`, `drumStrike`) respecting `soundEnabled` and `hapticsEnabled`.

---

## 2. Relevant Files That Must Be Modified

| File Path | Exact Responsibility & Planned Modifications |
| :--- | :--- |
| `src/shared/types.ts` | 1. Update `TIMER_PRESETS.{fast,normal,slow}.role_reveal` from `8` to `15` seconds.<br>2. Add `role_reveal_ready_user_ids: string[]` to `GamePublicState`. |
| `src/server/gameEngine.ts` | 1. Add `role_reveal_ready_user_ids: string[]` to `InternalGame`, initialized to `[]` in `startGame()` and reset in `transitionToPhase()`.<br>2. Include `role_reveal_ready_user_ids: [...internalGame.role_reveal_ready_user_ids]` in `getClientSnapshot()`.<br>3. Add `markRoleRevealReady(gameId: string, userId: string): void` mirroring `markDiscussionReady` (verifies `game.phase === 'role_reveal'`, player membership, idempotently adds `userId`, and advances `role_reveal -> night` immediately once all alive connected/present human players have acknowledged).<br>4. Do **not** alter `buildRoleDeck`, role shuffling, or `my_role` RLS filtering. |
| `src/server/appFactory.ts` | Add `POST /api/games/:gameId/role-reveal-ready` protected by `requireAuth`, `rateLimiter.middleware('gameAction')`, `validateEntityId`, and `requireGameMembership(gameId, uid)`, returning `{ snapshot }` filtered for `uid`. |
| `src/services/localRuntime.ts` | Add `markRoleRevealReady(userId: string, gameId: string): { snapshot: ClientGameSnapshot }` delegating to `this.engine.markRoleRevealReady(gameId, userId)` so solo/offline play has full parity. |
| `src/services/api.ts` | Add `mafiaApi.markRoleRevealReady(gameId: string)` using `runWithFallback(...)` calling `POST /api/games/${gameId}/role-reveal-ready` (with graceful handling if a legacy backend returns `404` during rolling deployment). |
| `src/services/audio.ts` | Extend `SoundEffectKind` with role-reveal procedural cues: `'reveal_riser'`, `'reveal_flip'`, `'reveal_godfather'`, `'reveal_mafia'`, `'reveal_detective'`, `'reveal_doctor'`, `'reveal_civilian'`, `'reveal_generic'`, and implement their synthesized envelopes in `NoirAudioEngine.play()`. Keep single `audioEngine` instance. |
| `src/App.tsx` | Pass `onAcknowledgeRoleReveal` callback to `<RoleRevealScreen />` (calling `mafiaApi.markRoleRevealReady(activeGame.id)` and `applySnapshot`, gracefully catching `404` / `WRONG_PHASE` if phase already advanced). Ensure no duplicate `flip` SFX collides on entry. |
| `src/screens/GamePhaseScreens.tsx` | Update `RoleRevealScreen` signature to accept `onAcknowledgeRoleReveal: () => Promise<void>` and delegate rendering to `<CinematicRoleRevealScreen />` (preserving clean export compatibility for `src/App.tsx`). |
| `src/lobby3d/CinematicLobbyScreen.tsx` | Smoothly coordinate the existing 680ms `isLaunching` fade-to-dark curtain (`rgba(7, 7, 10, 0.96)`) so the transition from the 3D lobby into the dark opening frame of `CinematicRoleRevealScreen` feels seamless without a white/gray flash. |
| `package.json` | Update `"test"` script to run both server tests and the new pure role-reveal state machine / theme tests (plus existing `seatLayout.test.ts`). |

---

## 3. New Files That Should Be Created

Create a dedicated, modular folder `src/roleReveal3d/` paralleling `src/lobby3d/`:

| New File Path | Purpose |
| :--- | :--- |
| `src/roleReveal3d/roleRevealThemes.ts` | Data-driven theme registry (`ROLE_REVEAL_THEMES`) mapping `godfather`, `mafia`, `detective`, `doctor`, `civilian`, plus future roles (`bodyguard`, `jester`, `serial_killer`) and a safe deterministic fallback (`resolveRoleRevealTheme(role: string)`) covering colors, key/fill/rim light intensities, fog tint, particle physics mode, emblem archetype, SFX cue ID, and UI accent tokens. |
| `src/roleReveal3d/revealStateMachine.ts` | Pure, zero-DOM deterministic state machine (`RevealPhase`: `'ENTERING' \| 'SUSPENSE_SPIN' \| 'FLIPPING' \| 'REVEALED' \| 'ACKNOWLEDGED' \| 'EXITING'`), timing constants, easing helpers (`easeOutQuint`, `easeInOutCubic`), skip-to-flip reducer, reduced-motion & late-join initial-state resolver, and card/camera interpolation math. |
| `src/roleReveal3d/revealStateMachine.test.ts` | `node:test` unit test suite verifying every state transition, skip behavior, reduced-motion shortcut, late-join fast-forward (`remainingSeconds < 4.5`), dynamic future-role theme fallback, and zero-overlap cue guards. |
| `src/roleReveal3d/cardTextures.ts` | Procedural HTML5 2D `CanvasTexture` generator (`createRoleCardTextures(theme, maxAnisotropy)`) producing high-DPI sRGB albedo + linear grayscale emboss bump maps for: (1) Sealed Syndicate Card Back, (2) Embossed Role Card Front (art-deco border, guilloché pattern, corner rivets, pedestal frame for the 3D emblem), and (3) Soft radial glow / spotlight halo texture. Exposes `.dispose()` for strict GPU cleanup. |
| `src/roleReveal3d/RoleEmblem3D.tsx` | Composite 3–10 part procedural `THREE.Group` models hovering at `z = +0.16` above the revealed card face with spring emergence and gentle float: `GodfatherCrownEmblem` (crimson-and-gold crown + ruby cabochon), `MafiaDaggerEmblem` (crossed crimson/steel stiletto & syndicate ring), `DetectiveLensEmblem` (sapphire magnifying lens + 6-point star), `DoctorShieldEmblem` (heraldic shield + brushed emerald/platinum cross), `CivilianLanternEmblem` (golden noir street-lantern crest), and `GenericSigilEmblem` (faceted metallic medallion for future roles). |
| `src/roleReveal3d/RoleCard3D.tsx` | Multi-part 3D beveled tarot-scale card (`ExtrudeGeometry` bevel core + metallic filigree frame + sealed back wax medallion + front embossed face plate + mounted `<RoleEmblem3D />`), driven purely by state-machine progress (`flipAngle`, `hoverY`, `tiltX/Z`, `emblemLift`) with interactive pointer hover parallax and click-to-skip / privacy conceal tap. |
| `src/roleReveal3d/RoleParticles3D.tsx` | Single `THREE.InstancedMesh` atmospheric particle system (zero per-frame GC via module-scope scratch vectors/matrices, `frustumCulled={false}`) supporting role-specific behaviors: rising embers & gold flakes (Godfather), drifting crimson ash (Mafia), cool horizontal scan dust + prism motes (Detective), ascending emerald healing motes (Doctor), and warm lantern sparks (Civilian). |
| `src/roleReveal3d/RoleRevealScene3D.tsx` | Isolated R3F `<Canvas>` host with `ACESFilmicToneMapping`, `SRGBColorSpace`, procedural `RoomEnvironment` + `PMREMGenerator` IBL (disposed on unmount), role-reactive 3-point chiaroscuro lighting rig (max 1 shadow caster), `FogExp2`, animated `RevealCameraRig` (dolly-in during suspense, gentle recoil & hero framing on flip, subtle pointer parallax), `SoftwareGlDemandSync` (`fenceSync` coalescing on SwiftShader), `SceneErrorBoundary`, and `webglcontextlost` recovery. |
| `src/roleReveal3d/RoleRevealFallback2D.tsx` | Polished non-WebGL / 2D-toggle fallback screen matching each role's visual palette (crimson-gold Godfather, dark crimson Mafia, cobalt Detective, emerald Doctor, warm gold Civilian), reduced-motion-safe reveal card, Syndicate allies list, privacy hide toggle, and Continue button. |
| `src/roleReveal3d/CinematicRoleRevealScreen.tsx` | Top-level orchestrator binding `snapshot.my_role`, `remainingSeconds`, `totalPhaseSeconds`, `game.role_reveal_ready_user_ids`, `detectWebGLSupport()`, `usePrefersReducedMotion()`, state machine clock, deduplicated `audioEngine` cues, `<RoleRevealScene3D />` / `<RoleRevealFallback2D />`, and semantic DOM overlays (top countdown + 2D toggle; bottom role title/description/teammates/Continue HUD). |

---

## 4. Role Reveal Animation Architecture

### 4.1 Visual Staging & Spatial Composition
- **Viewport**: Full-bleed `fixed inset-0 w-screen h-[100dvh] overflow-hidden bg-[#060609]`.
- **Card Framing**:
  - Card dimensions: `width = 2.15`, `height = 3.25`, `depth = 0.075` (classic vertical tarot/dossier proportion).
  - Positioned slightly above vertical center (`y = +0.32` on desktop, `y = +0.42` on mobile portrait) so the bottom semantic DOM panel (Role Title, Description, Allies, Continue CTA) **never overlaps or occludes the 3D card**.
  - Responsive camera distances computed from viewport aspect ratio:
    - Desktop (`aspect >= 1.25`): `fov = 38`, settled camera `z = 6.2`, `y = 0.25`.
    - Tablet / narrow desktop (`0.85 <= aspect < 1.25`): `fov = 42`, settled `z = 6.9`.
    - Mobile portrait (`aspect < 0.85`): `fov = 46`, settled `z = 7.8`, `y = 0.35`.

### 4.2 Role-Specific Visual Matrix (`roleRevealThemes.ts`)
| Role | Primary Key Light | Rim / Accent Light | Fog & Void Tint | Floating 3D Emblem | Particle Signature |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`godfather`** | Deep Crimson (`#C8102E`) | Champagne Gold (`#E5C158`) | `#0B0507` | Sculpted Gold Crown + Ruby Cabochon + Gold Orbit Ring | Rising crimson embers + bright gold foil flakes (2-tone instanced tint) |
| **`mafia`** | Dark Crimson (`#B3122B`) | Cold Slate-Red (`#5C101B`) | `#090406` | Crossed Stiletto Blades + Dark Crimson Ring | Slow drifting crimson ash & dark embers |
| **`detective`** | Cobalt Blue (`#3B82F6`) | Ice Cyan Rim (`#93C5FD`) | `#040812` | Brushed Steel Magnifying Lens + 6-Point Precinct Star | Subtle sweeping investigation light beam + floating blue-silver dust |
| **`doctor`** | Emerald Green (`#10B981`) | Soft Mint / Platinum (`#6EE7B7`) | `#040D0A` | Beveled Heraldic Shield + Raised Emerald/Platinum Cross | Gently ascending emerald restorative sparks |
| **`civilian`** | Warm Antique Gold (`#D4AF37`) | Cool Moonlight Fill (`#64748B`) | `#0A0907` | Noir Street Lantern + Warm Amber Core | Gentle warm golden lantern dust motes |
| **Future (`bodyguard`, `jester`, `serial_killer`, unknown)** | Registered palette or deterministic hash fallback (`#94A3B8` / `#A855F7` / `#F97316`) | Complementary metallic silver/gold rim | `#08080C` | Faceted Metallic Medallion Crest | Subtle ascending neutral silver/accent motes |

### 4.3 Choreography Timeline (Total Reveal Beats ≈ 3.15s out of 15s Timer)
1. **`0.00s – 0.65s` (`ENTERING`)**:
   - Full-screen dark veil fades from `opacity: 1 -> 0` (matching the lobby's dark launch curtain).
   - Overhead neutral amber spotlight fades up; sealed obsidian-and-gold card rises from `y = -0.6` to `y = +0.32` with `scale 0.82 -> 1.0`.
   - Plays `audioEngine.play('reveal_riser')` once.
2. **`0.65s – 2.25s` (`SUSPENSE_SPIN`)**:
   - Sealed card hovers gently (`Math.sin(t * 2.1) * 0.05`), sways on Y (`±16°`), and leans slightly forward as the camera slowly dollies in (`z: 7.1 -> 5.9`).
   - Subtle whisper-quiet prompt at bottom: `"Revealing your dossier… Tap card to flip now"`.
   - Clicking/tapping card or pressing `Space`/`Enter` immediately advances to `FLIPPING`.
3. **`2.25s – 3.15s` (`FLIPPING`)**:
   - Card executes an authoritative 180° Y-axis flip (`0 -> Math.PI`) with subtle Z-tilt flourish and brief camera recoil (`z: 5.9 -> 6.35 -> 6.2`) for physical impact.
   - At the 90° midpoint (`progress = 0.5`), scene key/rim lights cross-lerp from neutral noir gold into the assigned role's color palette, particle velocity bursts outward cleanly, and `audioEngine.play('reveal_flip')` + role-specific sting (`reveal_godfather` / `reveal_mafia` / `reveal_detective` / `reveal_doctor` / `reveal_civilian`) trigger once.
   - Floating 3D role emblem scales up smoothly (`0 -> 1`) via critically-damped spring from the card face to `z = +0.16`.
4. **`3.15s+` (`REVEALED`)**:
   - Card rests at hero angle with subtle pointer-driven parallax (`±8°` Y, `±5°` X) and continuous slow emblem float.
   - Semantic DOM overlay fades in (`opacity` + `translateY(10px -> 0)`, `280ms cubic-bezier(0.16, 1, 0.3, 1)`): role name, team label, summary, night ability, Syndicate teammates (Mafia only), privacy hide/peek toggle, and **Continue** button.
5. **On Continue (`ACKNOWLEDGED`)**:
   - Calls `onAcknowledgeRoleReveal()` -> `POST /api/games/:gameId/role-reveal-ready`.
   - Button updates to confirmed state (`Waiting for other players… (X / Y Ready)`).
   - If solo (1 human + bots) or last remaining human, the server immediately emits `game.phase = 'night'` and the app transitions smoothly into `NightScreen`.

---

## 5. Animation State Machine Design

Implemented as a pure TypeScript module (`src/roleReveal3d/revealStateMachine.ts`) completely decoupled from React and Three.js so it can be unit-tested deterministically.

```text
                     [Mount in phase === 'role_reveal']
                                     │
         ┌───────────────────────────┴───────────────────────────┐
         │ reducedMotion OR                                      │ normal motion &
         │ remainingSeconds < 4.5 OR                             │ remainingSeconds >= 4.5
         │ already acknowledged                                  ▼
         │                                               ┌──────────────┐
         │                                               │   ENTERING   │ (0.00s - 0.65s)
         │                                               └──────┬───────┘
         │                                                      │ elapsed >= 0.65s
         │                                                      ▼
         │                                               ┌──────────────┐
         │                             tap/Space/Enter   │SUSPENSE_SPIN │ (0.65s - 2.25s)
         │                            ┌──────────────────┤              │
         │                            │                  └──────┬───────┘
         │                            ▼                         │ elapsed >= 2.25s
         │                     ┌──────────────┐                 │
         │                     │   FLIPPING   │◄────────────────┘
         │                     │ (0.90s dur.) │
         │                     └──────┬───────┘
         │                            │ flipProgress >= 1.0
         ▼                            ▼
┌─────────────────────────────────────────────┐
│                  REVEALED                   │◄───┐ (Optional Privacy Toggle:
│  • Full role DOM panel + Continue CTA       │    │  user can temporarily flip
│  • Floating 3D emblem + gentle parallax     │───►┘  card face-down to shield
└─────────────────────┬───────────────────────┘       screen from bystanders)
                      │ User clicks "Continue" (or server marks ready)
                      ▼
┌─────────────────────────────────────────────┐
│                ACKNOWLEDGED                 │
│  • Locked ready; shows X / Y players ready  │
│  • Awaits server phase === 'night'          │
└─────────────────────┬───────────────────────┘
                      │ snapshot.game.phase !== 'role_reveal'
                      ▼
┌─────────────────────────────────────────────┐
│                   EXITING                   │
│  • Immediate unmount into NightScreen       │
└─────────────────────────────────────────────┘
```

### State Machine Contract
- **State Shape**:
  ```ts
  export type RevealStage =
    | 'ENTERING'
    | 'SUSPENSE_SPIN'
    | 'FLIPPING'
    | 'REVEALED'
    | 'ACKNOWLEDGED'
    | 'EXITING';

  export interface RevealMachineState {
    gameId: string;
    stage: RevealStage;
    stageElapsed: number;
    totalElapsed: number;
    concealed: boolean;       // Privacy shield toggle (available in REVEALED / ACKNOWLEDGED)
    hasTriggeredRiser: boolean;
    hasTriggeredRevealCue: boolean;
  }
  ```
- **Idempotency Guard**: Keyed strictly on `game.id`. Incoming WebSocket snapshot updates during `role_reveal` (e.g., another player clicking Continue or a heartbeat tick) **never** reset `RevealMachineState` or replay the animation.
- **Privacy Conceal Toggle**: In `REVEALED` or `ACKNOWLEDGED`, clicking the small `"Conceal Role"` button (or clicking the revealed card) smoothly flips the card back to face-down and masks the role description text without losing `ACKNOWLEDGED` status—preserving the existing physical-room screen-peeking privacy feature of the original game!

---

## 6. Multiplayer Event & Data Flow

### 6.1 End-to-End Sequence (Host + Remote Players + Bots)

```text
Host Client                   Render Backend (appFactory + gameEngine)           Other Player Clients
    │                                          │                                          │
    │ 1. Click "Start Game"                    │                                          │
    │    (680ms lobby camera push-in)          │                                          │
    │ 2. POST /api/rooms/:roomId/start ───────►│                                          │
    │    Authorization: Bearer <Firebase JWT>  │ 3. Verify JWT + Host + Ready             │
    │                                          │ 4. Shuffle deck & assign game.roles      │
    │                                          │    phase = 'role_reveal'                 │
    │                                          │    phase_ends_at = now + 15_000          │
    │                                          │    role_reveal_ready_user_ids = []       │
    │                                          │                                          │
    │ 5a. HTTP 200 { snapshot(for Host) } ◄────┤                                          │
    │                                          │ 5b. WS { type:'snapshot',                │
    │                                          │          data: snapshot(for UID_i) } ───►│
    │                                          │     (strictly per-UID filtered!)         │
    │                                          │                                          │
    │ 6. Both clients mount CinematicRoleRevealScreen with their own snapshot.my_role     │
    │    and run synchronized 3D reveal sequence locally (auto-flip ~2.25s)               │
    │                                          │                                          │
    │ 7. Click "Continue"                      │                                          │
    │    POST /api/games/:id/role-reveal-ready►│ 8. Verify JWT + game membership          │
    │                                          │    Add uid to role_reveal_ready_user_ids │
    │                                          │    Broadcast updated ready count         │
    │                                          │                                          │
    │                                          │◄── 9. Other humans click "Continue"      │
    │                                          │       OR 15s timer expires on tick()     │
    │                                          │                                          │
    │                                          │ 10. All alive humans ready (or expired): │
    │                                          │     transitionToPhase(game, 'night')     │
    │                                          │                                          │
    │◄────────── 11. WS { type:'snapshot', phase:'night' } ──────────────────────────────►│
    │                                          │                                          │
    ▼ Mount NightScreen                        ▼                                          ▼ Mount NightScreen
```

### 6.2 Synchronization Edge Cases
- **Bots**: `markRoleRevealReady` only requires all alive **human** players (`!p.is_bot && p.is_alive`) to acknowledge, matching `markDiscussionReady`. In a 5-player solo lobby (1 human + 4 bots), clicking Continue advances immediately to Night!
- **Disconnected Human Player**: If a human disconnects mid-`role_reveal` (`!p.is_connected`), either exclude disconnected humans from blocking early completion OR let the 15-second server timer advance cleanly—specifically, checking `aliveConnectedHumans = game.players.filter((p) => p.is_alive && !p.is_bot && p.is_connected)` guarantees a disconnected tab never stalls the whole table, while still preserving the 15s cap if everyone drops.
- **Page Refresh / Late Reconnect**: On reconnect, `GET /api/active-game` returns the exact current `phase`, `phase_ends_at`, `server_time`, `role_reveal_ready_user_ids`, and `my_role`. If the player's `userId` is already in `role_reveal_ready_user_ids`, the UI mounts directly in `ACKNOWLEDGED`. If `remainingSeconds < 4.5`, the state machine mounts directly in `REVEALED` so they never miss reading their role.
- **Host Phase-Advance Fallback**: `src/App.tsx` lines 365–378 already call `mafiaApi.advancePhase(activeGame.id, 'role_reveal')` at `phase_ends_at + 400ms` if the server tick hasn't arrived yet; zero changes needed there.

---

## 7. Role Privacy & Security Review

| Security Invariant | Verification & Enforcement Mechanism |
| :--- | :--- |
| **Server-Authoritative Role Assignment** | Roles continue to be generated exclusively in `MafiaGameEngine.startGame()` using `buildRoleDeck` + `shuffleArray`. Frontend never computes, predicts, or mutates roles. |
| **Zero Cross-Client Role Leakage** | `getClientSnapshot(roomId, viewerUserId)` returns `my_role` solely for `viewerUserId`. `game.players[i].revealed_role` remains `null` during `role_reveal`. `role_reveal_ready_user_ids` contains **only user IDs** (public acknowledgment state, identical to `discussion_ready_user_ids`)—never role names or teams. |
| **Mafia Syndicate Teammates Scoping** | `my_role.teammates` is populated server-side **only** when `viewerSecret.team === 'mafia'`. Town roles (`detective`, `doctor`, `civilian`) always receive `teammates: []`. |
| **Authenticated Identity Only** | `POST /api/games/:gameId/role-reveal-ready` uses `requireAuth` (Firebase Admin ID token verification), `requireVerifiedUid(req)`, and `requireGameMembership(gameId, uid)`. Never reads `x-user-id` or body-provided user IDs. |
| **WebSocket Isolation** | `broadcastRoomSnapshot(roomId)` continues computing a distinct snapshot per member UID and delivering only to `clientSockets.get(member.user_id)`. No shared/public WebSocket broadcast ever includes `roles` or `my_role`. |
| **No Console / Telemetry Leaks** | Client and server code must **never** `console.log(snapshot)`, `console.log(myRole)`, or attach `data-role="..."` attributes to publicly inspectable logs or server error logs. |
| **Rate Limiting & Validation** | `POST /api/games/:gameId/role-reveal-ready` applies `rateLimiter.middleware('gameAction')` and `validateEntityId(req.params.gameId, 'NOT_IN_ROOM')` and rejects calls outside `game.phase === 'role_reveal'` with `409 WRONG_PHASE`. |

---

## 8. Audio Integration Strategy

- **Single Audio Engine Instance**: Reuse `audioEngine` from `src/services/audio.ts` exclusively. Never create a second `AudioContext` or `<audio>` tag inside 3D components.
- **Background Music Continuity**:
  - `resolveMusicTrack` already maps both `'role_reveal'` and `'night'` to `'night'` (`After Dark`).
  - When transitioning from `lobby` (`The Parlor` or `mafia-theme.mp3`) into `role_reveal`, `audioEngine.setMusicTrack('night')` automatically crossfades smoothly into dark cinematic suspense with zero overlap, and keeps playing seamlessly into Night 1 without restarting!
- **New Synthesized Role-Reveal SFX Cues** (added to `SoundEffectKind` in `src/services/audio.ts`):
  - `'reveal_riser'`: Soft low-passed filtered breath swell + sub-bass D1→A1 rise (`0.9s`, low gain `0.06`) when `ENTERING` begins.
  - `'reveal_flip'`: Crisp parchment/card whoosh (`bandpass` noise burst) + subtle metallic click (`0.22s`) when `FLIPPING` starts.
  - `'reveal_godfather'`: Deep brassy fifth + regal low timpani strike + champagne shimmer overtone (`D2 + A2 + F#4`).
  - `'reveal_mafia'`: Sinister minor second / tritone noir sting (`D2 + Eb3`, muffled lowpass sawtooth + sub thump).
  - `'reveal_detective'`: Crisp investigative glass-bell minor-9th chime (`E4 -> B4 -> F#5`, clean sine/triangle).
  - `'reveal_doctor'`: Warm restorative emerald triad swell (`D4 -> F#4 -> A4`, soft attack sine chord).
  - `'reveal_civilian'`: Subtle warm golden lantern chord (`A3 -> E4`, gentle decay).
  - `'reveal_generic'`: Neutral noir mystery chord for any future dynamic role.
- **Deduplication & Autoplay Compliance**:
  - Track played cues per match in a `useRef<Set<string>>` keyed by `${game.id}:riser` and `${game.id}:reveal` so WebSocket updates or React StrictMode double-renders never double-trigger audio.
  - All cues respect `audioSettings.soundEnabled`, `audioSettings.hapticsEnabled`, and the existing `audioEngine.armAutoplayUnlock()` user-gesture gate (note: clicking "Start Game" or "Ready" in the lobby already unlocks `AudioContext`!).
  - Do not double-play `'night'` SFX prematurely during `role_reveal`; `src/App.tsx` plays `'night'` only when `currentPhase` transitions to `'night'`.

---

## 9. UI/UX Design Specification

### 9.1 Layout & Visual Hierarchy
- **Anti-Slop & Cleanliness Rules**:
  - Full-viewport 3D stage (`fixed inset-0`) with the embossed card + floating 3D emblem centered in the upper-middle 60% of the viewport.
  - **Zero** CSS `backdrop-filter` / `backdrop-blur` over the WebGL canvas (use solid dark noir translucent `rgba(12, 12, 17, 0.90)` panels with 1px hairline borders).
  - **Zero** static pill capsules or animated pulsing dots; metadata uses clean unboxed inline typography separated by `·`.
  - **Top-Right Safe Clearance**: Top bar reserves `pr-36 sm:pr-44` so controls never collide with the persistent `<AudioControl />`.
- **Top HUD Strip** (lightweight, non-occluding):
  - **Left**: Compact `<TimerRing size={58} />` (`Night falls in`) + quiet status text (`Secret Assignment · Night 1`).
  - **Right (left of AudioControl)**: Compact `2D View` / `3D View` toggle button (only shown when `webgl.supported` is true).
- **Center 3D Viewport**:
  - Unobstructed 3D card + floating metallic role emblem + role lighting + instanced particles.
  - During `ENTERING` / `SUSPENSE_SPIN`, only a quiet single-line hint appears near the bottom (`Revealing your role… Tap card or press Space to skip`).
- **Bottom Role Dossier Panel** (fades in at `REVEALED`, `max-w-xl w-[calc(100%-1.5rem)]`, anchored cleanly at bottom center without covering the card):
  - **Kicker**: Unboxed metadata line — e.g., `Mafia Syndicate · Secret Role` or `Town Council · Secret Role` tinted to the role's accessible accent color.
  - **Role Title**: `font-display text-3xl sm:text-4xl font-bold text-[#F2F2F2]` (`Godfather`, `Mafia`, `Detective`, `Doctor`, `Civilian`).
  - **Description & Ability**: Concise 1–2 line summary (`ROLE_META[role].summary`) plus muted 1-line night brief (`ROLE_META[role].nightRule`).
  - **Syndicate Allies Row** (Mafia / Godfather only, when `my_role.teammates.length > 0`): Clean hairline-separated row listing `Your Syndicate Allies:` followed by teammate names and role labels (`Vito (Mafia)`).
  - **Action Footer**:
    - Primary CTA: `<ActionButton variant="primary">Continue</ActionButton>` (switches to disabled/confirmed `"Ready · Waiting for players (X/Y)"` once clicked, or transitions immediately if last human).
    - Secondary utility button: `"Conceal"` / `"Show Role"` toggle (`EyeOff` / `Eye`) so players in shared rooms can hide their role immediately after reading it.
- **Responsive Mobile (`390×844`)**:
  - Camera pulls back (`z = 7.8`, card lifted to `y = +0.42`) so the card sits comfortably above the bottom dossier panel with zero horizontal overflow (`scrollWidth <= innerWidth`) and ≥44px touch targets on all buttons.

---

## 10. Implementation Phases in Exact Order

Execute strictly in this sequence to avoid circular dependencies or broken intermediate states:

1. **Phase 1 — Shared Contract & Server Synchronization (`types.ts`, `gameEngine.ts`, `appFactory.ts`, `localRuntime.ts`, `api.ts`)**
   - Update `TIMER_PRESETS.{fast,normal,slow}.role_reveal = 15` and add `role_reveal_ready_user_ids` to `GamePublicState` and `InternalGame`.
   - Implement `MafiaGameEngine.markRoleRevealReady(gameId, userId)` and expose `POST /api/games/:gameId/role-reveal-ready` with full Firebase Auth, rate limiting, membership check, and phase check.
   - Mirror `markRoleRevealReady` in `LocalMafiaRuntime` and `mafiaApi`.
   - Add unit tests in `src/server/gameEngine.test.ts` verifying: (a) 15s timer, (b) early transition to `night` once all connected alive humans acknowledge, (c) bots do not block humans, (d) `WRONG_PHASE` rejected outside `role_reveal`, (e) zero role data leaked in `role_reveal_ready_user_ids` or `game.players`.

2. **Phase 2 — Pure Role Theme Registry & Animation State Machine (`roleRevealThemes.ts`, `revealStateMachine.ts`, `revealStateMachine.test.ts`)**
   - Define `ROLE_REVEAL_THEMES` (including distinct `godfather` crimson-and-gold variant, `mafia`, `detective`, `doctor`, `civilian`, plus future role presets and dynamic fallback).
   - Implement pure deterministic `revealStateMachine.ts` with entering/suspense/flip/revealed/acknowledged/exiting transitions, tap-to-skip, reduced-motion immediate reveal, late-join fast-forward, and privacy conceal toggle.
   - Run `npx tsx --test src/roleReveal3d/revealStateMachine.test.ts` to confirm 100% deterministic logic before writing any 3D React code.

3. **Phase 3 — Synthesized Role-Reveal Audio Cues (`src/services/audio.ts`)**
   - Add `'reveal_riser'`, `'reveal_flip'`, and role-specific sting cues (`'reveal_godfather'`, `'reveal_mafia'`, `'reveal_detective'`, `'reveal_doctor'`, `'reveal_civilian'`, `'reveal_generic'`) to `NoirAudioEngine.play()`.
   - Verify no duplicate `AudioContext` or music overlap with `resolveMusicTrack`.

4. **Phase 4 — Procedural 3D Card, Floating Role Emblems & Instanced Particles (`cardTextures.ts`, `RoleEmblem3D.tsx`, `RoleCard3D.tsx`, `RoleParticles3D.tsx`)**
   - Build procedural high-DPI embossed front/back `CanvasTexture` + grayscale bump maps with strict `.dispose()`.
   - Build composite 3–10 part procedural 3D role emblems (`GodfatherCrownEmblem`, `MafiaDaggerEmblem`, `DetectiveLensEmblem`, `DoctorShieldEmblem`, `CivilianLanternEmblem`, `GenericSigilEmblem`).
   - Build beveled 3D card mesh mounting the floating emblem at `z = +0.16` with spring lift and flip interpolation.
   - Build single `InstancedMesh` role-reactive particle field with module-scope scratch math objects (zero GC in `useFrame`).

5. **Phase 5 — 3D Scene Host, Software-WebGL Pacer & 2D Fallback (`RoleRevealScene3D.tsx`, `RoleRevealFallback2D.tsx`)**
   - Assemble R3F `<Canvas>` with `RoomEnvironment` IBL, 3-point role-tinted lighting rig (≤1 shadow caster), `FogExp2`, animated `RevealCameraRig`, `SoftwareGlDemandSync` (`fenceSync` coalesced rendering for SwiftShader), `SceneErrorBoundary`, and `webglcontextlost` fallback.
   - Implement `RoleRevealFallback2D.tsx` with full theme parity, Mafia allies strip, privacy toggle, and Continue button.

6. **Phase 6 — Screen Integration & Lobby-to-Reveal Handoff (`CinematicRoleRevealScreen.tsx`, `GamePhaseScreens.tsx`, `App.tsx`, `CinematicLobbyScreen.tsx`)**
   - Build `CinematicRoleRevealScreen.tsx` coordinating state machine, deduplicated audio cues, 3D/2D view switching, and responsive bottom dossier HUD.
   - Wire `onAcknowledgeRoleReveal` in `src/App.tsx` and delegate `RoleRevealScreen` in `src/screens/GamePhaseScreens.tsx`.
   - Align the lobby launch fade-to-dark curtain in `CinematicLobbyScreen.tsx` for a seamless dark cut into `ENTERING`.

7. **Phase 7 — Automated Tests, Lint, Production Build & Multi-Browser Verification**
   - Run `npm run lint` (`tsc --noEmit`), `npm run build` (`vite build`), and all `node:test` suites.
   - Verify desktop (1440×900), mobile (390×844), reduced-motion, 2D fallback, WebGL context loss, and multi-browser multiplayer privacy.

---

## 11. Testing Strategy (Including Multi-Player Separate Browsers)

### 11.1 Automated Unit Tests (`node:test` via `tsx --test`)
- **`src/roleReveal3d/revealStateMachine.test.ts`**:
  - Standard timeline: `ENTERING -> SUSPENSE_SPIN -> FLIPPING -> REVEALED`.
  - Tap-to-skip from `ENTERING` or `SUSPENSE_SPIN` jumps cleanly to `FLIPPING`.
  - `prefers-reduced-motion: true` starts directly in `REVEALED` with `flipProgress = 1`.
  - Late reconnect (`remainingSeconds = 3.0`) starts directly in `REVEALED`.
  - `ACKNOWLEDGED` persists through privacy `concealed` toggles and repeated snapshots for the same `gameId`.
  - `resolveRoleRevealTheme('unknown_future_role')` returns a valid complete theme without throwing.
- **`src/server/gameEngine.test.ts`**:
  - `startGame` sets `phase_ends_at = now + 15_000` and `role_reveal_ready_user_ids = []`.
  - `markRoleRevealReady` advances `role_reveal -> night` immediately once all alive connected human players acknowledge (ignoring bots).
  - Calling `markRoleRevealReady` twice by the same player is idempotent.
  - Calling `markRoleRevealReady` during `night` throws `WRONG_PHASE`.
  - Snapshot privacy assertion: for 5 distinct players, `snapshot_A.my_role.role` is never present anywhere in `JSON.stringify(snapshot_B)` when `B` is on the opposing team (or Town).

### 11.2 Single-Player / Solo Browser Verification (Playwright / Desktop & Mobile)
- Launch Quick Solo Lobby (5P) -> click **Start Game**.
- Verify smooth dark transition from 3D lobby into 3D role reveal canvas at `1440×900` and `390×844` (no horizontal overflow, no overlap with `AudioControl`, zero React/WebGL/404 console errors).
- Verify auto-flip occurs after suspense beat, floating 3D emblem appears, role name & description appear, and clicking **Continue** advances immediately into `NightScreen` (1 human + 4 bots).
- Verify tap-to-skip during suspense, `Conceal` / `Show Role` toggle, `2D View` / `3D View` toggle, and `prefers-reduced-motion: reduce` emulation.

### 11.3 Multi-Player Verification Across Separate Browsers (Critical Privacy Test)
- Open **3–5 separate isolated browser contexts** (e.g., Chrome normal + Incognito + Firefox/Edge or Playwright isolated browser contexts signed into distinct Firebase Google accounts).
- Create a room in Browser A (Host); join with Browsers B and C (plus 2 bots to reach 5 players); mark all Ready; Host clicks **Start Game**.
- **Verify per-client isolation**:
  - Inspect DevTools **Network** (`/api/rooms/:id/start`, `/ws` frames, `/api/games/:id/role-reveal-ready`) in each browser: confirm **only** that player's own `my_role` (and `teammates` strictly for Mafia/Godfather) ever appears in the wire payload.
  - Confirm Town browsers never see Mafia identities, and Mafia browsers never see who is Detective vs Doctor vs Civilian.
- **Verify synchronized Continue**:
  - Browser A clicks **Continue** -> Browser A displays `Waiting for other players… (1 / 3 Ready)`, Browsers B & C see ready count update live via WebSocket without resetting their 3D card animation.
  - Browser B clicks **Continue** -> updates to `2 / 3 Ready`.
  - Browser C clicks **Continue** -> all 3 browsers transition simultaneously into `Night 1`.
- **Verify Timeout Fallback**:
  - Repeat a match where Browser C does **not** click Continue -> confirm all 3 browsers advance cleanly into `Night 1` when the 15-second countdown reaches `0s`.
- **Verify Mid-Reveal Refresh**:
  - Refresh Browser B at `t = 5s` -> confirm it reconnects via `/api/active-game`, restores its exact role without flashing another player's data, and transitions cleanly into Night.

---

## 12. Performance Optimization Plan

- **Zero Per-Frame Garbage Collection**: Pre-allocate all `THREE.Vector3`, `THREE.Object3D`, `THREE.Color`, and `THREE.Matrix4` helpers at module scope outside `useFrame`.
- **Instanced Particles**: Use a single `THREE.InstancedMesh` (≤ 80 instances on desktop GPU, ≤ 48 on mobile/software WebGL) for all ambient and reveal-burst particles—only 1 draw call.
- **Low-Draw-Call Composite Geometry**: Keep total scene draw calls ≤ 20 (card core, metallic frame, emblem 3–10 meshes, particles, contact halo), with `segments <= 24` on curved surfaces.
- **Controlled DPR & Shadows**: Cap `dpr` at `[1, 2]` on GPUs (`1` on mobile narrow screens or software WebGL), max **1** shadow caster (disabled on software WebGL), and avoid multi-pass post-processing (`EffectComposer`/Bloom) which causes major frame drops on mobile and stalls SwiftShader. Instead, achieve crisp luminous glow with calibrated emissive materials, additive radial halo planes, and `ACESFilmicToneMapping`.
- **Software-WebGL Pacing (`isSoftwareGl`)**: Reuse the proven `SoftwareGlDemandSync` pattern from `LobbyScene3D.tsx` (`frameloop="demand"` with WebGL2 `fenceSync` pacing during active animation stages, stopping frames once `REVEALED` settles) so CPU-rasterized devices remain responsive.
- **Strict Resource Disposal**: Dispose every procedural `CanvasTexture`, `PMREMGenerator`, `RoomEnvironment` render target, custom `BufferGeometry`, and `Material` inside `useEffect` cleanup on unmount so transitioning `Lobby3D -> RoleReveal3D -> NightScreen` leaves zero leaked WebGL memory or contexts.
- **No `backdrop-filter` Over Canvas**: Prevent compositor stalls by styling HUD panels with opaque/translucent dark `rgba(...)` backgrounds.

---

## 13. Error Handling & Fallback Behavior

| Failure Mode | Graceful Handling |
| :--- | :--- |
| **WebGL Unsupported / Disabled** | `detectWebGLSupport().supported === false` automatically renders `<RoleRevealFallback2D />` without attempting to mount `<Canvas>`. |
| **Runtime WebGL Context Loss (`webglcontextlost`)** | `RoleRevealScene3D` prevents default, switches state to `fallback2D`, and notifies parent to render `<RoleRevealFallback2D />` immediately—player still sees role and Continue CTA. |
| **Three.js / R3F Runtime Exception** | Caught by `SceneErrorBoundary`, seamlessly swapping to `<RoleRevealFallback2D />` with zero white-screen crash. |
| **Missing `snapshot.my_role` (Transient Sync Gap)** | Show a calm dark noir loading state (`"Unsealing your dossier…"`) with the live countdown ring until `my_role` arrives (or auto-fetch `getActiveGame()`). Never render a placeholder fake role. |
| **Backend Rolling-Deploy 404 on `/role-reveal-ready`** | If Vercel deploys before Render updates, catching `404` / `NOT_FOUND` on `markRoleRevealReady` still marks local `ACKNOWLEDGED` state (`Waiting for Night…`) and lets the server's existing phase timer transition cleanly into Night. |
| **Double-Click / Race on Continue** | Disable Continue button immediately while in-flight (`acknowledging = true`); backend `markRoleRevealReady` is idempotent and safely ignores duplicates; `WRONG_PHASE` (if timer just ticked to Night) is silently swallowed. |
| **AudioContext Blocked / Muted** | `audioEngine.play(...)` silently no-ops when muted or suspended without throwing; visual reveal proceeds unaffected. |
| **`prefers-reduced-motion: reduce`** | Disables spinning, camera dolly, and particle bursts; shows an immediate, calm, high-contrast reveal with full role info and Continue button. |

---

## 14. Deployment Strategy (Vercel + Render)

Because we are adding a new REST endpoint (`POST /api/games/:gameId/role-reveal-ready`) and extending `GamePublicState` with `role_reveal_ready_user_ids` + the 15s `role_reveal` timer, deploy in **backend-first order**:

1. **Step 1 — Deploy Backend to Render (`https://mafia-game-ycqk.onrender.com`)**:
   - Build command: `npm install` (or `yarn install --production=false` so `tsx` is installed; `tsx` is already in `dependencies`).
   - Start command: `npm start` (`tsx server.ts`).
   - Verify health check: `GET https://mafia-game-ycqk.onrender.com/api/health` returns `{ ok: true, server_time: ... }`.
   - Backward compatibility: existing Vercel clients ignore the extra `role_reveal_ready_user_ids` field on `GamePublicState`, so deploying Render first causes zero downtime.
2. **Step 2 — Deploy Frontend to Vercel (`https://mafiagame-mu.vercel.app`)**:
   - Build command: `npm run build` (`vite build`), Output directory: `dist`.
   - Ensure `VITE_API_BASE_URL=https://mafia-game-ycqk.onrender.com` remains configured in Vercel environment variables.
   - Verify bundle chunking (Three.js + R3F chunks are already shared with the 3D lobby, keeping incremental bundle size minimal).
3. **Step 3 — Post-Deploy Smoke Check**:
   - Verify CORS headers from Vercel to Render on `POST /api/games/:gameId/role-reveal-ready`.
   - Run a 2-browser + 3-bot private room match on production URLs and confirm WebSocket snapshot delivery, 3D reveal rendering, role isolation, Continue early-advance, and Night transition.

---

## 15. Potential Risks & Mitigations

| Risk | Severity | Mitigation |
| :--- | :---: | :--- |
| **WebGL Context Exhaustion (`Lobby3D -> RoleReveal3D` back-to-back mount)** | High | `LobbyScreen` unmounts cleanly when `activeGame` becomes non-null before `RoleRevealScreen` mounts; ensure both `LobbyScene3D` and `RoleRevealScene3D` explicitly dispose `PMREMGenerator`, `RoomEnvironment`, procedural `CanvasTexture`s, and geometries on unmount. |
| **React 19 + Drei `<Html>` Unmount Crash** | High | Do **not** use Drei `<Html>` anywhere in `roleReveal3d/`; keep all interactive labels, role descriptions, allies lists, and buttons in semantic React DOM overlays above the canvas. |
| **WebSocket Snapshot Churn Resetting Reveal Animation** | High | Anchor the reveal state machine strictly to `game.id` (never re-initialize on `snapshot` object identity changes); only react to `game.phase !== 'role_reveal'` for exit and `game.role_reveal_ready_user_ids` for the ready counter. |
| **Lobby-to-Reveal Transition Flash / Audio Double-Play** | Medium | Keep dark background `#060609` on both the lobby launch curtain and the role reveal root container; deduplicate audio cues per `game.id` via `useRef<Set<string>>`. |
| **Mobile GPU Frame Drops / Overdraw** | Medium | Single `InstancedMesh` for particles (capped at 48 on mobile), no `EffectComposer` bloom, no `backdrop-filter`, `dpr` capped at `[1, 1.5]` on narrow screens, and 1 shadow-free fallback mode on software WebGL. |
| **Role Card Obscured by Bottom DOM Panel on Small Phones** | Medium | Dynamically raise card Y-offset (`y = +0.42`) and increase camera distance (`z = 7.8`) when viewport aspect ratio `< 0.85`, and test explicitly at `390×844`. |
| **AFK Player Stalling Role Reveal** | Low | Server 15-second authoritative `phase_ends_at` timer guarantees automatic transition to `Night 1` regardless of whether all players click Continue. |

---

## 16. Acceptance Criteria

A release is ready to merge and deploy only when **every** criterion below passes:

- [ ] **Smooth Match Start Transition**: Clicking Start Game transitions seamlessly from the 3D lobby into a darkened 3D Role Reveal stage with zero flash or layout jump.
- [ ] **Full Reveal Sequence**: Sealed 3D card enters, performs suspense hover/rotation, auto-flips dramatically into an embossed role card with a floating 3D metallic role emblem, and supports tap/click/`Space` to skip straight to flip.
- [ ] **Distinct Role Styles**: `Godfather` (crimson & gold crown + allies), `Mafia` (dark crimson dagger + allies), `Detective` (cobalt lens/star + blue lighting), `Doctor` (emerald shield/cross + emerald lighting), and `Civilian` (warm gold lantern + golden lighting) each render distinct lighting, emblems, particles, and audio stings—plus dynamic theme fallback for future roles.
- [ ] **Strict Role Privacy**: In multi-browser testing, no client ever receives another player's secret role (except Mafia teammates' own `teammates` list), and `role_reveal_ready_user_ids` never exposes role data.
- [ ] **Server-Synced Continue & 15s Timer**: Clicking **Continue** calls `POST /api/games/:gameId/role-reveal-ready`, updates live `X / Y Ready` count across connected players, advances immediately to `Night 1` once all connected alive humans acknowledge, and auto-advances at 15s if any player does not click.
- [ ] **Audio Discipline**: Single global `audioEngine` instance, smooth soundtrack continuity from Lobby into Role Reveal & Night, deduplicated role-reveal SFX, zero overlapping tracks, full mute/volume persistence, and autoplay-policy compliance.
- [ ] **Accessibility & Fallbacks**: `prefers-reduced-motion` skips motion and reveals immediately; WebGL-unsupported devices and `webglcontextlost` cleanly display the 2D fallback; `Conceal / Show Role` privacy toggle works in both 3D and 2D modes.
- [ ] **Build & Test Health**: `npm run lint` (`tsc --noEmit`), `npm run build` (`vite build`), and all `node:test` suites (`gameEngine.test.ts`, `seatLayout.test.ts`, `revealStateMachine.test.ts`) pass with zero errors, and Playwright verification passes on desktop (`1440×900`) and mobile (`390×844`) with zero React/WebGL/404 console errors.
