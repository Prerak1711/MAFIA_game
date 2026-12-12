# Cinematic 3D Night Phase Gameplay System — Implementation Plan

> **Status:** Planning & Architecture Specification (Zero source code modified yet)  
> **Repository:** `https://github.com/Prerak1711/MAFIA_game`  
> **Frontend (Vercel):** `https://mafiagame-mu.vercel.app/`  
> **Backend (Render):** `https://mafia-game-ycqk.onrender.com`  
> **Stack:** React 19, TypeScript, Vite, Tailwind CSS, React Three Fiber (`@react-three/fiber`), Drei (`@react-three/drei`), Three.js, Express, `ws`, Firebase Authentication & Admin SDK

---

## Confirmed Design Decisions

These four product decisions are locked in for this plan:

1. **3D Target Presentation:** **Interactive 3D noir plaza silhouettes synced with HUD cards** — living players stand around a rain-slicked nocturnal city plaza beneath moonlight and brass streetlamps; hovering or clicking a 3D silhouette or its corresponding bottom-dock HUD card stays bi-directionally synchronized.
2. **Detective Investigation Timing:** **Keep current rule: resolve at dawn, show history dossier at night** — `MafiaGameEngine.resolveNightAndAdvance()` remains unchanged; the Detective selects a suspect at night, sees all prior nights' `snapshot.private_results` in a private Dossier panel during night, and receives tonight's result at dawn in `MorningAndDiscussionScreen`.
3. **Action Lock-In Behavior:** **Hard-lock choice after one confirmation per night** — once a player confirms their night action, the server locks it for that `day_number` and rejects any subsequent submission with the existing `ALREADY_SUBMITTED` (`409 Conflict`) error code.
4. **Mafia & Fallen Chat UI:** **Collapsible Whisper Drawer** — keeps the 3D noir night city unobstructed by default; living Mafia access the private `mafia` Syndicate Whisper drawer and eliminated players access the `dead` Afterlife Whisper drawer, with unread badge indicators when collapsed.

---

## 1. Existing Architecture Analysis

Every design decision below is grounded directly in the inspected repository code:

### 1.1 Game Loop & Phase Lifecycle (`src/server/gameEngine.ts`, `src/shared/types.ts`)
- **Authoritative State Machine:** `MafiaGameEngine` manages rooms, games, timers, bots, and transitions in-memory on the Render Express server (and mirrors locally in `src/services/localRuntime.ts` for offline solo fallback).
- **Phase Flow:** `role_reveal` (15s fixed, early-advances when all humans mark ready) $\rightarrow$ `night` $\rightarrow$ `morning` (8s) $\rightarrow$ `discussion` $\rightarrow$ `voting` $\rightarrow$ `elimination` (7s) $\rightarrow$ next `night` (incrementing `day_number`) or `game_over`.
- **Night Timer Presets (`TIMER_PRESETS` in `src/shared/types.ts`):**
  - `fast`: `30s`
  - `normal`: `45s`
  - `slow`: `60s`
- **Server Tick & Early Night Resolution (`src/server/appFactory.ts`, `src/server/gameEngine.ts`):**
  - `appFactory.ts` runs a 1-second interval calling `engine.tick(Date.now())` and broadcasting updated snapshots whenever `advancePhase` triggers.
  - Inside `submitNightAction()`, after storing the validated action, the engine checks `allNightActorsSubmitted(game)`. If every living eligible actor (`godfather`, `mafia`, `detective`, `doctor`) has submitted, `resolveNightAndAdvance()` fires immediately without waiting for `phase_ends_at`.
  - When `phase_ends_at` expires before everyone submits, `tick()` calls `resolveNightAndAdvance()`, records AFK penalties (`afk_count += 1`) for connected non-bot actors who missed their action, and resolves night actions.
- **Bot Night Actions (`src/server/botOrchestrator.ts`):**
  - `runBotNightActions()` runs on a timer after `transitionToPhase(room, game, 'night', now)` and submits realistic bot actions through the same `engine.submitNightAction()` pipeline.
- **Night Resolution Rules (`resolveNightAndAdvance()` in `src/server/gameEngine.ts`):**
  - **Mafia Kill:** Majority target among living Mafia actions (`action === 'kill'`); ties break in favor of the living **Godfather's** target (or first listed tie).
  - **Doctor Protection:** If Doctor's `protect` target matches the Mafia kill target, the kill is blocked (`savedByDoctor = true`). Doctor's `last_protected_id` updates to the chosen target (or clears to `null` if Doctor did not submit), and `self_protect_used` flips to `true` permanently if Doctor protected themselves.
  - **Detective Investigation:** Computes `verdict: 'mafia' | 'not_mafia'` where **`godfather` explicitly investigates as `'not_mafia'`** (`secret.team === 'mafia' && secret.role !== 'godfather'`). Appends a `PrivateInvestigationResult` scoped to `user_id: detAction.actor_id` for `day_number`.
  - **Morning Result Projection (`night_result`):** Sets `eliminated_user_id`, `eliminated_username`, `eliminated_role`, and `headline` (`"No one was eliminated last night."` when saved or no kill—intentionally never leaking whether the Doctor intervened).
  - **Win Check:** Checks `checkWinCondition()` immediately after death; transitions to `game_over` if Mafia $\ge$ Town or Mafia $= 0$, else transitions to `'morning'`.

### 1.2 Existing Night Phase REST & WebSocket Contracts (`src/server/appFactory.ts`, `src/server/validation.ts`, `src/services/api.ts`)
- **REST Endpoints (All Protected by Firebase Admin `requireAuth` + Rate Limiter + Membership Guard):**
  - `POST /api/games/:gameId/night-action`
    - Middleware: `requireAuth`, `rateLimiter.middleware('gameAction')`, `requireGameMembership(gameId, uid)`
    - Validated body (`validateNightActionInput` in `src/server/validation.ts`): `{ action: 'kill' | 'investigate' | 'protect', target_id: string }`
    - Response: `{ snapshot: ClientGameSnapshot }` (filtered specifically for caller UID)
  - `POST /api/games/:gameId/messages`
    - Middleware: `requireAuth`, `rateLimiter.middleware('gameAction')`
    - Validated body: `{ channel: 'mafia' | 'dead', body: string }` (trimmed, 1–300 chars)
    - Response: `{ message: ChatMessage, snapshot: ClientGameSnapshot }`
  - `POST /api/games/:gameId/advance`
    - Host-only fallback when `now >= phase_ends_at` (`expected_phase: 'night'`), protected by `advancingGames` lock.
- **WebSocket Transport (`/ws`):**
  - Authenticated via `Sec-WebSocket-Protocol: ['mafia-v1', 'bearer.<firebaseIdToken>']` (verified by Firebase Admin `verifyIdToken` in `appFactory.ts`).
  - Whenever room state changes, `broadcastRoomSnapshot(roomId)` iterates subscribed sockets and computes an **individualized `getClientSnapshot(roomId, socket.userId)`** per connection—never broadcasting raw game state or cross-player secrets.
- **Existing `ClientGameSnapshot` Fields Consumed During Night:**
  - `game`: `id`, `phase` (`'night'`), `day_number`, `phase_ends_at`, `server_time`, `players[]` (public fields only: `user_id, username, avatar_id, is_bot, seat, is_alive, is_connected, afk_count, revealed_role, died_on_day`), `night_submitted_count`, `night_eligible_count`.
  - `my_role`: `{ role, team, teammates: Array<{ user_id, username, role }>, doctor_constraints?: { self_protect_used, last_protected_id } }`.
  - `my_night_target_id: string | null`: Caller's already-submitted target for `game.day_number`.
  - `mafia_night_targets: Record<string, string>`: Populated **only** when viewer is on `team === 'mafia'` during `'night'`; maps `actor_id -> target_id` so Mafia teammates see live consensus before locking in.
  - `private_results: PrivateInvestigationResult[]`: Strictly filtered to `r.user_id === viewerUserId`; contains prior nights' Detective dossiers.
  - `messages: ChatMessage[]`: Server-filtered by channel eligibility (`'mafia'` only for living Mafia at night; `'dead'` only for eliminated players).

### 1.3 Existing 3D Lobby, Role Reveal & Audio Systems (`src/lobby3d/*`, `src/roleReveal3d/*`, `src/services/audio.ts`)
- **Reusable 3D Infrastructure Already Proven in This Repo:**
  - `src/lobby3d/PlayerSeat3D.tsx`: Procedural noir silhouette figures & headwear matched to `AVATAR_PRESETS` (`fedora`, `beret`, `homburg`, `cloche`, `cap`, `trilby`, `coat`, etc.) using pure Three.js primitives (zero external `.glb`/`.gltf` files, zero 404s).
  - `src/lobby3d/LobbyScene3D.tsx` & `src/roleReveal3d/RoleRevealScene3D.tsx`: Proven WebGL capability check, `isSoftwareGl` detection (SwiftShader/llvmpipe/Mesa), `frameloop={isSoftwareGl ? 'demand' : 'always'}` with coalesced WebGL2 `fenceSync` demand pacing, `<ErrorBoundary>` + `webglcontextlost` recovery, and `prefers-reduced-motion` support.
  - `src/roleReveal3d/roleRevealThemes.ts`: Established role palette system (`godfather`, `mafia`, `detective`, `doctor`, `civilian`, plus pre-wired extension themes for `bodyguard`, `jester`, `serial_killer`).
  - `src/roleReveal3d/revealStateMachine.ts`: Pure deterministic state machine pattern tested via `node:test` (`npx --yes tsx --test`).
- **Existing Night Screen (`src/screens/GamePhaseScreens.tsx`, lines 53–390):**
  - Currently renders a flat 2D card (`NightScreen`) with props: `{ snapshot, currentUserId, remainingSeconds, totalPhaseSeconds, onSubmitNightAction, onSendMessage }`.
  - Rendered from `src/App.tsx` (lines 657–680) whenever `activeGame.phase === 'night'`.
- **Existing Audio System (`src/services/audio.ts`):**
  - `resolveMusicTrack('role_reveal')` and `resolveMusicTrack('night')` **both map to `'night'` (`After Dark`)**, so transitioning from Role Reveal to Night 1 already keeps the nocturnal soundtrack looping seamlessly without restarting or overlapping.
  - `src/App.tsx` already triggers `audioEngine.play('night')` on entering `'night'` and `audioEngine.play('morning')` on entering `'morning'`.

---

## 2. Relevant Files to Modify

Only minimal, surgical modifications to existing files are required:

1. **`src/server/gameEngine.ts`**
   - In `submitNightAction()` (around line 828): enforce the **hard-lock after one confirmation per night** rule by checking `if (game.night_actions[key]) throw new MafiaError('ALREADY_SUBMITTED', 'Your night action is already locked in for tonight.');` before validating/writing.
   - No changes to `resolveNightAndAdvance()`, `getClientSnapshot()`, role assignment, Detective dawn timing, Doctor constraints, or win conditions.
2. **`src/server/gameEngine.test.ts`**
   - Add unit tests verifying:
     - Submitting a second night action on the same `day_number` throws `ALREADY_SUBMITTED` and preserves the original locked target.
     - On the next night (`day_number + 1`), the same player can submit a fresh action cleanly.
     - Security/privacy invariants: `mafia_night_targets` is `{}` for non-Mafia; `private_results` never leaks across players; dead players cannot submit night actions or post in `mafia` chat.
3. **`src/screens/GamePhaseScreens.tsx`**
   - Update `NightScreen` to delegate cleanly to `<CinematicNightPhaseScreen />` (mirroring the exact delegation pattern used by `RoleRevealScreen` $\rightarrow$ `CinematicRoleRevealScreen` and `LobbyScreen` $\rightarrow$ `CinematicLobbyScreen`).
4. **`src/services/audio.ts`**
   - Add lightweight procedural Web Audio SFX kinds to `SoundEffectKind`: `'night_select'`, `'night_lock_kill'`, `'night_lock_investigate'`, `'night_lock_protect'`, and `'night_whisper'`, synthesized cleanly with subtle nocturnal timbres and respecting `soundEnabled`.
5. **`src/App.tsx`**
   - Enhance the `onSubmitNightAction` callback passed to `NightScreen` (lines 660–671) so it returns `Promise<{ ok: boolean; error?: string }>` (still calling `showToast` on unexpected errors, while letting the 3D Night HUD immediately clear `submitting` state and display precise inline validation feedback if the server rejects an action).
   - Ensure `toast` z-index clears the Night Phase bottom dock cleanly on desktop and mobile.

> **Preserved Untouched:** `src/lobby3d/*`, `src/roleReveal3d/*`, `src/components/FirebaseProvider.tsx`, `src/server/auth.ts`, `src/server/appFactory.ts` (already maps `ALREADY_SUBMITTED` $\rightarrow$ HTTP `409`), `src/server/validation.ts`, `src/services/api.ts` (already contains `ERROR_MESSAGES.ALREADY_SUBMITTED`).

---

## 3. New Files to Create

All Night Phase 3D, HUD, state-machine, and fallback modules live cleanly in a dedicated `src/night3d/` directory matching the repo's established `src/lobby3d/` and `src/roleReveal3d/` architecture:

| File | Responsibility |
| --- | --- |
| `src/night3d/nightStateMachine.ts` | Pure deterministic state machine (`ENTERING`, `ACTIVE_SELECTION`, `SUBMITTING`, `LOCKED_WAITING`, `PASSIVE_WATCH`, `FALLEN_SPECTATOR`, `EXITING_DAWN`), session key `${gameId}:${dayNumber}`, reconnect fast-forward logic, and transition reducers. |
| `src/night3d/nightStateMachine.test.ts` | `node:test` unit suite covering phase entry, reconnect mid-night, hard-lock sync from `my_night_target_id`, Civilian/Dead modes, reduced-motion instant settle, and multi-night transitions. |
| `src/night3d/nightRoleRegistry.ts` | Extensible role-action configuration registry mapping `godfather`, `mafia`, `detective`, `doctor`, `civilian` (plus future-ready descriptors for `bodyguard`, `jester`, `serial_killer`, and unknown fallback) to action kind, lighting palette, copy, target eligibility rules, and lock-in SFX. |
| `src/night3d/nightRoleRegistry.test.ts` | `node:test` unit suite verifying Mafia friendly-fire exclusion, Detective self-exclusion, Doctor `self_protect_used` & `last_protected_id` constraints, Godfather badge differentiation, and unknown-role safe fallback. |
| `src/night3d/nightPlazaLayout.ts` | Pure responsive geometry math computing 3D semicircular/arc suspect positions on the noir plaza for 2–15 players, camera rig waypoints (`entry`, `overview`, `focusTarget`, `locked`, `dawn`), and viewport framing for desktop & mobile. |
| `src/night3d/nightPlazaLayout.test.ts` | `node:test` unit suite verifying zero overlapping silhouettes across 3–15 players, valid camera distances, and responsive FOV adjustments. |
| `src/night3d/nightTextures.ts` | Procedural `CanvasTexture` generator creating wet rain-slicked cobblestones, lit art-deco noir window facades, radial ground contact shadows, and moonlit haze sprite textures (with proper `.dispose()` cleanup and zero external assets). |
| `src/night3d/NoirCityPlaza.tsx` | 3D nocturnal environment: moonlit skyline silhouettes (`InstancedMesh`), rain-slicked cobblestone plaza, warm brass noir streetlamps with subtle flicker, wrought-iron railings, volumetric moonlight cone, and deep midnight `FogExp2`. |
| `src/night3d/NightSuspectFigure3D.tsx` | Interactive 3D noir silhouette figures (reusing `AVATAR_PRESETS` headwear/coat profiles, grounded at bottom-center with contact shadows), hover/selected rim light + role-colored ground ring, locked target beacon, Mafia ally target markers, and compact diegetic nameplates. |
| `src/night3d/NightWeatherParticles3D.tsx` | GPU-efficient `InstancedMesh` rain streaks and slow-drifting moonlight mist/ember motes tinted subtly by role ambiance, pausing gracefully under `prefers-reduced-motion`. |
| `src/night3d/NightScene3D.tsx` | Top-level R3F `<Canvas>` orchestrator with `SoftwareGlNightPacer` (`frameloop={isSoftwareGl ? 'demand' : 'always'}` + coalesced WebGL2 `fenceSync`), smooth `THREE.MathUtils.damp` camera choreography, pointer raycasting, `webglcontextlost` recovery, and `NightSceneErrorBoundary`. |
| `src/night3d/NightActionDock.tsx` | Clean, single-level glass-free semi-opaque HUD bottom dock: synchronized compact suspect cards (clickable/keyboard-accessible), single-step selection + explicit **Confirm & Lock** CTA, Doctor constraint helper badges, Civilian Silent Watch panel, Fallen Spectator notice, and collapsible `Hide HUD` (`H`) toggle. |
| `src/night3d/NightWhisperDrawer.tsx` | Collapsible side/bottom drawer for private Mafia Syndicate Chat (`mafia` channel), Fallen Afterlife Chat (`dead` channel), and Detective Investigation Dossier (`private_results` history) with unread badge counter and keyboard `Esc` dismissal. |
| `src/night3d/NightFallback2D.tsx` | Full-featured 2D Noir fallback UI (automatically used when WebGL is unavailable, after context loss, or when toggled via `2D View`) sharing the exact same role registry, lock-in flow, and Whisper/Dossier drawer. |
| `src/night3d/CinematicNightPhaseScreen.tsx` | Main screen coordinator wiring `ClientGameSnapshot`, `nightStateMachine`, `NightScene3D` / `NightFallback2D`, `NightActionDock`, `NightWhisperDrawer`, top status strip, audio cue deduplication, and seamless dark-curtain entry/exit transitions. |

---

## 4. Night Phase State Machine

To ensure WebSocket snapshot updates (every 1s or whenever another player acts/chats) **never restart intro animations, never reset camera focus, and never duplicate sound cues**, the client state machine is anchored strictly to `nightSessionKey = "${game.id}:${game.day_number}"`.

```
                    +-------------------+
                    |     ENTERING      |  (0.0s -> 1.4s dark curtain lift + rooftop-to-plaza sweep;
                    | (skip if >3s into |   0.0s instant settle on reconnect or prefers-reduced-motion)
                    |  night/reconnect) |
                    +---------+---------+
                              |
          +-------------------+-------------------+-----------------------+
          | (dead player)     | (civilian/passive)| (living active role)  |
          v                   v                   v                       |
+-------------------+ +---------------+ +-------------------+             |
| FALLEN_SPECTATOR  | | PASSIVE_WATCH | | ACTIVE_SELECTION  |<--+         |
| (observe city +   | | (noir watch + | | (hover/select 3D  |   | (server |
|  Afterlife drawer)| |  ambient tips)| |  figure or card)  |   |  reject)|
+---------+---------+ +-------+-------+ +---------+---------+   |         |
          |                   |                   | Confirm     |         |
          |                   |                   v             |         |
          |                   |         +-------------------+---+         |
          |                   |         |    SUBMITTING     |             |
          |                   |         | (POST night-action|             |
          |                   |         |  button disabled) |             |
          |                   |         +---------+---------+             |
          |                   |                   | snapshot.my_night_target_id !== null
          |                   |                   v                       |
          |                   |         +-------------------+               |
          |                   |         |  LOCKED_WAITING   |               |
          |                   |         | (hard-locked beam |               |
          |                   |         |  + awaiting dawn) |               |
          |                   |         +---------+---------+               |
          |                   |                   |                       |
          +-------------------+-------------------+-----------------------+
                              |  server phase !== 'night' (morning / game_over)
                              v
                    +-------------------+
                    |   EXITING_DAWN    |  (brief 350ms horizon brighten handoff)
                    +-------------------+
```

### Key State Invariants
- **Authoritative Lock Sync:** If `snapshot.my_night_target_id` is non-null on initial mount (e.g., player refreshed or reconnected mid-night), the state machine immediately initializes in `LOCKED_WAITING` with `lockedTargetId = snapshot.my_night_target_id` and skips the intro sweep.
- **No Premature Client Lock:** Clicking **Confirm & Lock** transitions `ACTIVE_SELECTION -> SUBMITTING` (disabling the button to prevent double-submit). It only enters `LOCKED_WAITING` when the server returns a snapshot containing `my_night_target_id`, or if the server responds `ALREADY_SUBMITTED` (in which case it resyncs from the authoritative snapshot).
- **Zero Intro Replay on Snapshot Ticks:** Subsequent WS snapshots with the same `nightSessionKey` update `players`, `mafia_night_targets`, `messages`, `private_results`, and `remainingSeconds` in place without mutating `stage` back to `ENTERING`.

---

## 5. Role-Action Interface Architecture

An extensible `NightRoleActionRegistry` (`src/night3d/nightRoleRegistry.ts`) maps every `Role` to a declarative descriptor so adding future roles (`bodyguard`, `jester`, `serial_killer`, etc.) requires adding one registry entry rather than scattering `if/else` branches across 3D and UI components.

### Role Configuration Matrix

| Role | Engine Action | Scene Accent & Atmosphere | Eligible Targets (Client Preview + Server Enforced) | Role-Specific UI & Visuals |
| --- | --- | --- | --- | --- |
| **Godfather** (`godfather`) | `'kill'` | Deep crimson + antique gold (`#DC2626` / `#D4AF37`); warm amber-red streetlamp rim | Living non-Mafia players (`p.is_alive && !teammateIds.has(p.user_id) && p.user_id !== me`) | Distinct **"Godfather — Syndicate Boss"** header noting tie-breaker authority; live ally target pins on 3D figures & cards (`mafia_night_targets`); **Mafia Whisper Drawer** (`mafia` channel). |
| **Mafia** (`mafia`) | `'kill'` | Sinister crimson (`#E0243F`); blood-red moonlight tint & ember drift | Living non-Mafia players | **"Mafia — Syndicate Operative"** header; displays Syndicate teammates & their live target votes on 3D plaza figures + cards; **Mafia Whisper Drawer** (`mafia` channel). |
| **Detective** (`detective`) | `'investigate'` | Sapphire blue (`#38BDF8` / `#2563EB`); cool searchlight beam onto focused suspect | Living players except self (`p.is_alive && p.user_id !== me`) | **"Detective — Night Inquiry"** header; clear micro-note *"Result delivered privately at dawn"*; collapsible **Case Dossier** drawer displaying all prior nights' `snapshot.private_results` (`Mafia` vs `Not Mafia`). |
| **Doctor** (`doctor`) | `'protect'` | Emerald teal (`#10B981` / `#34D399`); soft protective lantern halo on focused figure | Living players excluding `last_protected_id`, and excluding self if `self_protect_used === true` | **"Doctor — Night Protection"** header; displays clear inline constraint states (*"Self-protection available (1x)"* vs *"Self-protection used"*, and marks `last_protected_id` card/figure with *"Protected last night — unavailable"*). |
| **Civilian** (`civilian`) | `null` (passive) | Warm muted amber & midnight slate (`#94A3B8` / `#C4A46B`); calm rain-swept plaza | None (figures appear as atmospheric town silhouettes without target rings) | **"Town Sleeps — Stay Vigilant"** calm waiting panel; atmospheric nocturnal watch view with no actionable buttons; timer counts cleanly down to dawn. |
| **Eliminated Player** (any role, `!me.is_alive`) | `null` (spectator) | Desaturated moonlit silver-indigo (`#818CF8` / `#64748B`); misty higher vantage point | None | **"Fallen Observer"** banner; unobstructed view of the sleeping city; collapsible **Afterlife Whisper Drawer** (`dead` channel). |
| **Future Roles** (`bodyguard`, `jester`, `serial_killer`, unknown) | Registry lookup | Reuses theme tokens from `src/roleReveal3d/roleRevealThemes.ts` | Falls back safely to `PASSIVE_WATCH` unless registered with an active `NightActionKind` | Zero crashes or broken layouts if backend introduces new roles later. |

### Target Eligibility Synchronization
- Both the 3D silhouettes (`NightSuspectFigure3D`) and the HUD cards (`NightActionDock`) consume the exact same `evaluateNightTargetEligibility(snapshot, currentUserId)` pure function from `nightRoleRegistry.ts`.
- Ineligible living players (e.g., Mafia teammates for Mafia, self for Detective, `last_protected_id` or used self-protect for Doctor) remain visible on the 3D plaza for spatial authenticity, styled subtly as non-selectable (ally badge for Mafia teammates, dimmed lock icon + tooltip reason for Doctor's unavailable targets), never clickable as an illegal target.

---

## 6. Multiplayer Data Flow

```
  [Client A: Mafia]         [Client B: Doctor]       [Render Express + WS Server]
         |                          |                             |
         |<== role_reveal ends (15s / all ready) ================>|
         |                          |    transitionToPhase('night')
         |                          |    runBotNightActions() (if bots)
         |<-- WS snapshot (uid A) --|                             |
         |    phase='night',        |--- WS snapshot (uid B) ---->|
         |    my_role=mafia,        |    phase='night',           |
         |    mafia_night_targets   |    my_role=doctor,          |
         |    (no doctor data)      |    doctor_constraints       |
         |                          |    (mafia_night_targets={}) |
         |                          |                             |
  [1. Hover/Click 3D figure]        |                             |
  [2. Click "Confirm Kill"]         |                             |
         |-- POST /api/games/:id/night-action ------------------->|
         |   Authorization: Bearer <Firebase ID Token>            |
         |   { action: "kill", target_id: "uid_C" }               |
         |                          |    requireAuth -> uid A     |
         |                          |    rateLimiter('gameAction')|
         |                          |    validateNightActionInput |
         |                          |    check ALREADY_SUBMITTED  |
         |                          |    store night_actions[key] |
         |                          |    allNightActorsSubmitted? |
         |<-- 200 { snapshot A } ---|      -> false (waiting B)   |
         |    my_night_target_id=C  |                             |
         |    (Client A -> LOCKED)  |                             |
         |<-- WS broadcast (uid A)--|--- WS broadcast (uid B) --->|
         |    (Mafia allies see C)  |    (B sees ZERO Mafia info) |
         |                          |                             |
         |                   [B clicks "Confirm Protect"]         |
         |                          |-- POST night-action ------->|
         |                          |   { action: "protect",      |
         |                          |     target_id: "uid_C" }    |
         |                          |    check ALREADY_SUBMITTED  |
         |                          |    allNightActorsSubmitted? |
         |                          |      -> TRUE!               |
         |                          |    resolveNightAndAdvance() |
         |                          |      Doctor blocks kill!    |
         |                          |      phase -> 'morning'     |
         |<-- WS snapshot (morning)-|--- WS snapshot (morning) -->|
         |    "No one was eliminated last night."                 |
         |    (Transition smoothly to MorningAndDiscussionScreen) |
```

### Disconnect / Reconnect Behavior
- If a player's WebSocket drops mid-night, `MafiaRealtimeClient` auto-reconnects with a fresh Firebase ID token and receives the latest per-UID `ClientGameSnapshot`.
- Because `my_night_target_id`, `mafia_night_targets`, `private_results`, `messages`, and `phase_ends_at` are all server-derived in `ClientGameSnapshot`, reconnecting restores the exact locked target, timer countdown, and Whisper Drawer history without any client-side persistence hacks.

---

## 7. Backend API and Event Changes (Minimal & Necessary Only)

- **New REST Endpoints Required:** **None (0).** Existing `POST /api/games/:gameId/night-action`, `POST /api/games/:gameId/messages`, and `POST /api/games/:gameId/advance` already cover 100% of Night Phase requirements.
- **New WebSocket Events Required:** **None (0).** Existing individualized `{ type: 'snapshot', data: ClientGameSnapshot }` messages already carry all required night state securely per UID.
- **One Surgical Engine Rule Change Required (`src/server/gameEngine.ts`):**
  - Currently, `MafiaGameEngine.submitNightAction()` overwrites `game.night_actions[key]` if called twice during the same night.
  - To honor the confirmed **hard-lock after one confirmation per night** rule authoritatively on the server (so no modified client or race condition can change a confirmed target), add 3 lines in `submitNightAction()`:
    ```ts
    const key = `${game.day_number}:${actorId}`;
    if (game.night_actions[key]) {
      throw new MafiaError(
        'ALREADY_SUBMITTED',
        'Your night action is already locked in for tonight.'
      );
    }
    ```
  - **Existing Plumbing Already Supports This:**
    - `ALREADY_SUBMITTED` is already defined in `ErrorCode` (`src/shared/types.ts`).
    - `appFactory.ts` already maps `ALREADY_SUBMITTED` to HTTP **`409 Conflict`**.
    - `src/services/api.ts` already maps `ALREADY_SUBMITTED` in `ERROR_MESSAGES`.
    - `src/services/localRuntime.ts` invokes the exact same `MafiaGameEngine`, so offline solo matches automatically inherit identical hard-lock enforcement.

---

## 8. Server-Authoritative Validation

All Night Phase mutations remain 100% server-authoritative:

| Validation Layer | Enforced In | Rule |
| --- | --- | --- |
| Identity | `src/server/auth.ts` (`requireAuth`) | Verified Firebase Admin ID token (`req.authUser.uid`). Client-supplied `x-user-id` is never trusted. |
| Rate Limiting | `src/server/appFactory.ts` | `rateLimiter.middleware('gameAction')` bounds night-action and chat spam per UID/IP. |
| Room Membership | `appFactory.ts` + `gameEngine.ts` | Caller UID must be a participant of `gameId`. |
| Input Schema | `src/server/validation.ts` | `action` must be `'kill' \| 'investigate' \| 'protect'`; `target_id` must pass `validateEntityId`; chat body trimmed `1..300` chars; channel `'mafia' \| 'dead'`. |
| Phase Guard | `gameEngine.ts` | Rejects with `WRONG_PHASE` if `game.phase !== 'night'`. |
| Life Guard | `gameEngine.ts` | Rejects with `NOT_ALIVE` if actor is dead or target is dead/missing. |
| Role-to-Action Guard | `gameEngine.ts` | `kill` requires `team === 'mafia'`; `investigate` requires `role === 'detective'`; `protect` requires `role === 'doctor'`. Civilians and mismatched roles receive `INVALID_ROLE_ACTION` (`403`). |
| Hard-Lock Guard *(New)* | `gameEngine.ts` | Rejects second submission for `${day_number}:${actorId}` with `ALREADY_SUBMITTED` (`409`). |
| Role-Specific Target Guards | `gameEngine.ts` | Mafia cannot target `team === 'mafia'`; Detective cannot target self; Doctor cannot self-protect twice (`self_protect_used`) or protect `last_protected_id` consecutively (`INVALID_TARGET`). |
| Chat Channel RLS | `gameEngine.ts` (`sendMessage`) | `'mafia'` requires `actor.is_alive && secret.team === 'mafia' && game.phase === 'night'`; `'dead'` requires `!actor.is_alive`. |
| Timer / Resolution | `gameEngine.ts` | Resolution runs strictly on server (`allNightActorsSubmitted` or `now >= phase_ends_at`). Client countdown is display-only, synced via `server_time` offset. |

---

## 9. Role Privacy and Security Analysis

Protecting hidden information is critical to Mafia gameplay integrity:

1. **Strict Per-UID Snapshot Projection (`getClientSnapshot`):**
   - Every WebSocket broadcast and REST response constructs a unique snapshot for `viewerUserId`.
   - `my_role` contains only the viewer's own role and team. `teammates` is populated exclusively when `viewerSecret.team === 'mafia'`.
   - `doctor_constraints` is populated exclusively when `viewerSecret.role === 'doctor'`.
2. **Mafia Consensus Isolation (`mafia_night_targets`):**
   - Populated **only** when `viewerSecret.team === 'mafia' && game.phase === 'night'`. Non-Mafia clients always receive `{}`.
3. **Detective Dossier Isolation (`private_results`):**
   - Filtered strictly by `r.user_id === viewerUserId`. Godfather intentionally resolves as `'not_mafia'` to preserve game balance.
4. **Anti-Meta-Gaming / Timing-Leak Prevention in UI:**
   - Although `ClientGameSnapshot` includes aggregate `night_submitted_count` / `night_eligible_count`, **the Night Phase UI will NOT render exact `X/Y submitted` counters**, because displaying `night_eligible_count` can leak how many power roles (Doctor/Detective/Mafia) remain alive mid-game, and live increments can leak which player just clicked.
   - Instead, the UI displays atmospheric status text only: *"The city moves in shadow…"* (before lock) and *"Order sealed — awaiting dawn"* (after lock).
5. **Doctor Save Secrecy:**
   - When the Doctor saves the Mafia's target, `night_result.headline` remains `"No one was eliminated last night."`—never exposing whether the Doctor intervened or Mafia failed to act.
6. **DOM & Console Hygiene:**
   - No `console.log` of `snapshot.my_role`, `mafia_night_targets`, or `private_results`.
   - No unused role data serialized into `data-*` attributes of ineligible players.
   - All chat messages render as safe React text nodes (no raw HTML injection).

---

## 10. UI/UX Specifications

### 10.1 Visual Direction & Palette
- **Theme:** Midnight Noir City Plaza — rain-slicked dark basalt cobblestones (`#0B0E16`), obsidian skyline silhouettes (`#07090F`), moonlit steel fog (`#121A2B`), warm brass streetlamps (`#D4AF37` / `#F5C76B`), and restrained role-accent rim lights:
  - **Godfather:** Deep Crimson `#DC2626` + Antique Gold `#D4AF37`
  - **Mafia:** Velvet Crimson `#E0243F`
  - **Detective:** Cold Sapphire `#38BDF8`
  - **Doctor:** Lantern Emerald `#10B981`
  - **Civilian:** Warm Slate Amber `#C4A46B`
  - **Fallen Spectator:** Moonlit Indigo `#818CF8`
- **Typography:** Preserve the app's editorial serif display font (`Cinzel` / `Playfair Display`) for Night header & role title, paired with clean sans-serif (`Inter`) for player names and `tabular-nums` monospace for the countdown clock.
- **No-Backdrop-Blur Rule Over WebGL:** Every HUD panel over `<Canvas>` uses crisp solid/semi-opaque dark fills (`bg-[#0E1118]/92 border border-white/12 shadow-2xl`) — **zero `backdrop-blur` / `backdrop-filter`** to preserve GPU framerate and eliminate compositor ghosting over WebGL.
- **Clean Hierarchy (Zero Clutter):**
  - **Zero static status pills** or pulsating dots.
  - **Top HUD Strip (Compact, clears top-right `AudioControl`):** Left displays `NIGHT {day_number}` + Role Title + subtle role emblem; Center displays clean `MM:SS` countdown bar; Right (positioned left of `AudioControl` with safe margin) offers compact `2D View` toggle + `Hide HUD` toggle + contextual drawer trigger (`Syndicate` / `Afterlife` / `Dossier` with numeric unread count only when $> 0$).
  - **Center Viewport (Unobstructed 3D Plaza):** At least 65% of the viewport showcases the rain-slicked nocturnal plaza, moonlit skyline, and interactive 3D suspect silhouettes.
  - **Unified Bottom Action Dock (`NightActionDock`):**
    - Single-level horizontal strip of compact suspect cards synchronized 1:1 with the 3D figures (clicking a 3D silhouette selects the card and smoothly pans camera focus; hovering a card highlights the matching 3D silhouette).
    - Right-aligned explicit action confirmation area showing selected target name + single **Confirm Kill / Confirm Investigation / Confirm Protection** button (disabled until a valid target is chosen, disabled immediately while `SUBMITTING`, and replaced by a calm **Locked: {Target Name} — Awaiting Dawn** seal once confirmed).
    - Doctor receives a single-line rule notice right inside the dock header (`Self-protect available (1 left)` / `Last protected: {Name}`).
    - Inline validation/error banner inside the dock if the server rejects an action (e.g., `ALREADY_SUBMITTED`, `INVALID_TARGET`, `RATE_LIMITED`).
  - **Collapsible Whisper / Dossier Drawer (`NightWhisperDrawer`):**
    - Closed by default so the 3D city remains cinematic and unobstructed.
    - Slides smoothly from the right on desktop (`w-80`) or bottom sheet on mobile (`max-h-[65dvh]`), with `Esc` and close button support.
    - For Mafia: live private `mafia` chat + compact Syndicate teammate roster showing each ally's currently locked target.
    - For Detective: private chronological Case Dossier of prior nights' `private_results` (with empty-state note on Night 1: *"Your first investigation report will arrive at dawn."*).
    - For Eliminated Players: live private `dead` Afterlife chat.

---

## 11. Animation and Camera Choreography

1. **Role Reveal $\rightarrow$ Night 1 Curtain Handoff:**
   - `CinematicNightPhaseScreen` mounts behind a full-screen `#07090F` curtain that fades smoothly to transparent over `0.65s` while the camera glides downward from a misty rooftop perspective (`y = 6.2, z = 13.5`) into the plaza vantage point (`y = 3.2, z = 10.2`), settling at `t = 1.4s`.
   - On reconnect mid-night or when `prefers-reduced-motion` is enabled, the curtain lifts instantly and the camera spawns directly at the settled vantage point.
2. **Ambient Plaza Life (Continuous Subtle Motion):**
   - Slow subtle breathing camera sway (`±0.18` units horizontal parallax) damped smoothly via `THREE.MathUtils.damp`.
   - Streetlamp point lights apply gentle organic filament flicker (`sin(t * 2.1) * 0.08 + sin(t * 7.3) * 0.03`).
   - `InstancedMesh` rain streaks descend diagonally across moonbeams; subtle mist motes drift across the cobblestone floor.
3. **Interactive Target Focus:**
   - Hovering or selecting a 3D suspect figure or its HUD card smoothly interpolates the camera `lookAt` and subtle lateral orbit offset toward that suspect's plaza coordinates (`damp` factor `4.5`).
   - Focused figure receives a vertical rim light, crisp role-accent ground ring, and lifted nameplate clarity.
4. **Lock-In Confirmation Choreography:**
   - Upon server-confirmed lock (`LOCKED_WAITING`), the locked target's ground ring tightens into a steady role-colored seal (crimson crosshair ring for Mafia/Godfather, sapphire searchlight cone for Detective, emerald sanctuary halo for Doctor), and the camera gently pulls back `0.6` units to a composed vigil overview while awaiting dawn.
5. **Dawn Handoff:**
   - When `snapshot.game.phase` transitions from `'night'` to `'morning'`, the horizon subtly warms before `MorningAndDiscussionScreen` renders.

---

## 12. Audio Strategy

- **Continuous Nocturnal Ambience (Zero Overlap / Zero Restart):**
  - `resolveMusicTrack` in `src/services/audio.ts` already maps both `'role_reveal'` and `'night'` to `'night'` (`After Dark`). Because `audioEngine.setMusicTrack('night')` is idempotent when the same track is active, entering Night 1 from Role Reveal keeps the soundtrack playing uninterrupted.
- **Deduplicated Night Phase SFX (`src/services/audio.ts`):**
  - Add 5 restrained procedural Web Audio cues (strictly respecting `audioSettings.soundEnabled` and global mute):
    - `'night_select'`: soft low muted click/paper-slide on target selection.
    - `'night_lock_kill'`: deep resonant bass thud + muted metallic latch on Mafia/Godfather kill confirmation.
    - `'night_lock_investigate'`: crisp noir shutter/chime chord on Detective lock-in.
    - `'night_lock_protect'`: warm low emerald harmonic swell on Doctor lock-in.
    - `'night_whisper'`: subtle soft tick when a new private Mafia or Afterlife message arrives while the drawer is closed.
  - Every cue is deduplicated via a `Set<string>` keyed by `${gameId}:${dayNumber}:${cueKey}` (e.g., `lock`, `enter`) so repeated WebSocket snapshots can never double-fire audio.
- **Dawn Audio:** Existing `audioEngine.play('morning')` in `src/App.tsx` handles the dawn transition cleanly.

---

## 13. Desktop and Mobile Responsiveness

### Desktop (`1440×900` and standard wide viewports)
- **3D Plaza Framing:** Camera FOV `42°`, wide semicircular arc holding up to 15 silhouettes cleanly inside the central safe zone (`x ∈ [-5.8, 5.8]`, staggered 2-row depth arc when living count $> 8$ so zero figures overlap or clip off-screen).
- **Top HUD Strip:** Single compact row (`h-14`), right controls padded `pr-36` so they never collide with the fixed top-right `AudioControl`.
- **Bottom Action Dock:** Centered floating bar (`max-w-5xl`), single-row suspect card scroller + pinned Confirm CTA on the right.
- **Whisper / Dossier Drawer:** Docked right-side overlay (`w-80`, `top-16 bottom-28`) leaving the center plaza visible.

### Mobile (`390×844` and narrow viewports)
- **3D Plaza Framing:** `computeNightCamera()` automatically widens FOV (`52°`) and pulls camera back (`z + 2.4`) with tighter horizontal arc spacing so all figures remain centered above the mobile bottom dock without horizontal overflow (`scrollWidth <= innerWidth`).
- **Top HUD Strip:** Compact two-part bar clearing `AudioControl`; concise role badge + countdown bar.
- **Bottom Action Dock:** Full-width anchored panel (`px-3 py-3`), horizontal touch-scrollable suspect card strip with `min-h-[44px]` touch targets, and full-width `48px` **Confirm & Lock** button underneath.
- **Whisper / Dossier Drawer:** Slides up as a clean bottom sheet (`max-h-[62dvh]`) with large close target (`44×44px`).
- **Accessibility:** Full keyboard navigation across suspect cards (`Tab` / `ArrowLeft` / `ArrowRight` / `Enter`), `H` to toggle HUD visibility, `Esc` to close drawers, WCAG AA contrast (`>= 4.5:1`) on all text, and `aria-live="polite"` announcements for lock-in and errors.

---

## 14. Error Handling and Fallback Behavior

1. **Automatic & Manual 2D Noir Fallback (`NightFallback2D.tsx`):**
   - Runs a lightweight WebGL support probe before mounting `<Canvas>`. If WebGL is unsupported, or if `NightSceneErrorBoundary` catches a runtime error, or if `webglcontextlost` fires without recovery, the screen seamlessly switches to `NightFallback2D`—a richly atmospheric dark noir 2D interface with the exact same role header, synchronized suspect grid, hard-lock confirmation, Doctor constraints, and Whisper/Dossier drawer.
   - Users can also manually toggle `2D View` / `3D View` from the top bar (persisted in `sessionStorage`) for low-power devices.
2. **Software WebGL / SwiftShader Parity (`isSoftwareGl`):**
   - Mirrors the proven pattern from `LobbyScene3D` / `RoleRevealScene3D`: detects software renderers (`SwiftShader`, `llvmpipe`, `Mesa`) and uses `frameloop="demand"` driven by a coalesced WebGL2 `fenceSync` pacer (`SoftwareGlNightPacer`), keeping identical scene composition and smooth UI responsiveness without starving the main thread.
3. **Network & Server Rejection Recovery:**
   - `409 ALREADY_SUBMITTED`: transitions cleanly into `LOCKED_WAITING` synced with `snapshot.my_night_target_id` and displays a calm notice (*"Your action is already locked for tonight."*).
   - `400 INVALID_TARGET` / `403 INVALID_ROLE_ACTION` / `429 RATE_LIMITED`: returns state from `SUBMITTING` back to `ACTIVE_SELECTION` and renders an inline error banner inside `NightActionDock`.
   - `409 WRONG_PHASE`: ignores silently as the incoming WS snapshot immediately transitions the screen to `morning`.
   - WebSocket drop: existing top reconnect banner in `App.tsx` stays visible; submitting disabled gracefully only while offline.
4. **Memory & GPU Cleanup:**
   - Every procedural `CanvasTexture`, `BufferGeometry`, and `Material` created in `nightTextures.ts` and `NightScene3D` is explicitly `.dispose()`d on unmount to prevent WebGL memory leaks across multi-night matches (Night 1 $\rightarrow$ Night 2 $\rightarrow$ Night 3…).

---

## 15. Testing Strategy

### 15.1 Deterministic Unit Tests (`npx --yes tsx --test`)
1. **`src/server/gameEngine.test.ts` (Extended):**
   - Hard-lock test: second `submitNightAction` in the same night throws `MafiaError('ALREADY_SUBMITTED')` and keeps the first target unchanged.
   - Next-night unlock test: on `day_number + 1`, the same player can submit a new night action cleanly.
   - Privacy & RLS tests: non-Mafia `getClientSnapshot` has `mafia_night_targets: {}`; Detective `private_results` never leaks to other players; dead players receive `NOT_ALIVE` on `submitNightAction` and `INVALID_CHANNEL` on `'mafia'` chat.
   - Doctor constraint tests: `self_protect_used` blocks second self-protection; `last_protected_id` blocks consecutive target protection.
   - Godfather tie-breaker & Detective `'not_mafia'` read of Godfather remain passing.
2. **`src/night3d/nightStateMachine.test.ts` (New):**
   - Entry transition (`ENTERING -> ACTIVE_SELECTION` vs `PASSIVE_WATCH` vs `FALLEN_SPECTATOR`).
   - Reconnect mid-night with `my_night_target_id` jumps directly to `LOCKED_WAITING`.
   - `prefers-reduced-motion` skips `ENTERING` animation immediately.
   - Repeated snapshot ticks with the same `${gameId}:${dayNumber}` never reset `stage` or selected target.
   - Advancing to `day_number + 1` cleanly resets the state machine for the new night.
3. **`src/night3d/nightRoleRegistry.test.ts` (New):**
   - Target eligibility filtering for Godfather, Mafia, Detective, Doctor (with `self_protect_used` and `last_protected_id`), Civilian, Fallen Spectator, and unknown future role.
4. **`src/night3d/nightPlazaLayout.test.ts` (New):**
   - Non-overlapping coordinates for `2..15` players; symmetric arc placement; valid desktop & mobile camera distance/FOV outputs.

### 15.2 Build, Typecheck & Lint Verification
- Run `compile_applet` and `lint_applet` (`tsc --noEmit`) together after implementation to guarantee zero TypeScript or bundle regressions.

### 15.3 Live Browser & Visual Verification (Playwright CLI)
- Verify desktop (`1440×900`) and mobile (`390×844`) viewports against the live local server (`http://localhost:3000`):
  - **Solo / Multi-Role Walkthrough:** Start match $\rightarrow$ Role Reveal $\rightarrow$ Night 1 transition (zero console errors, zero 404s, smooth dark curtain handoff).
  - **Interactive 3D Sync:** Hover/click a 3D silhouette and verify HUD card selection updates; click a HUD card and verify camera & figure highlight update.
  - **Hard-Lock Flow:** Confirm target, verify button locks into `LOCKED_WAITING` state, verify duplicate submission is prevented and rejected server-side.
  - **Role Views:** Inspect active role view (Mafia/Godfather with Syndicate Whisper Drawer, Detective with Dossier Drawer, Doctor with constraint badges), Civilian waiting view, and 2D Fallback toggle view.
  - **Responsive & Layout Audit:** Assert `scrollWidth <= innerWidth`, zero clipped buttons, zero overlap with `AudioControl`, crisp readability over the 3D plaza, and clean transition into `MorningAndDiscussionScreen` at dawn.

---

## 16. Implementation Phases (Exact Execution Order)

1. **Phase 1 — Server Hard-Lock & Engine Tests**
   - Add the `ALREADY_SUBMITTED` guard in `src/server/gameEngine.ts`.
   - Extend `src/server/gameEngine.test.ts` with hard-lock, multi-night, and privacy assertions; run `node:test`.
2. **Phase 2 — Pure Night State Machine, Role Registry & Plaza Math**
   - Implement `nightStateMachine.ts`, `nightRoleRegistry.ts`, and `nightPlazaLayout.ts` alongside their three `node:test` suites; verify 100% green unit tests.
3. **Phase 3 — Procedural 3D Noir City Plaza & Interactive Suspects**
   - Build `nightTextures.ts`, `NoirCityPlaza.tsx`, `NightSuspectFigure3D.tsx`, `NightWeatherParticles3D.tsx`, and `NightScene3D.tsx` (including `SoftwareGlNightPacer`, `NightSceneErrorBoundary`, and `webglcontextlost` handling).
4. **Phase 4 — HUD Dock, Collapsible Whisper/Dossier Drawer & 2D Fallback**
   - Build `NightActionDock.tsx`, `NightWhisperDrawer.tsx`, `NightFallback2D.tsx`, and `CinematicNightPhaseScreen.tsx`.
5. **Phase 5 — Audio Cues & App Integration**
   - Add Night Phase SFX cues to `src/services/audio.ts`.
   - Wire `NightScreen` in `src/screens/GamePhaseScreens.tsx` to `CinematicNightPhaseScreen` and refine `onSubmitNightAction` error propagation in `src/App.tsx`.
6. **Phase 6 — Verification, Browser Critique & Polish**
   - Run full unit test suite + `compile_applet` + `lint_applet`.
   - Inspect live desktop (`1440×900`) and mobile (`390×844`) Playwright captures across active roles, drawers, 2D fallback, and dawn transition; fix any visual or ergonomic issues and re-verify.

---

## 17. Deployment Order for Render and Vercel

Because the hard-lock enforcement lives on the server and uses the already-existing `ALREADY_SUBMITTED` (`409`) error contract:

1. **Deploy Render Backend First (`https://mafia-game-ycqk.onrender.com`):**
   - Push backend changes (`src/server/gameEngine.ts`) to GitHub so Render builds and restarts.
   - Verify `GET https://mafia-game-ycqk.onrender.com/api/health` returns `200 OK`.
   - *Backward Compatibility:* Existing Vercel clients already handle `ALREADY_SUBMITTED` (`409`) cleanly, so there is zero downtime during the rolling window.
2. **Deploy Vercel Frontend Second (`https://mafiagame-mu.vercel.app/`):**
   - Trigger/confirm Vercel production build (`npm run build`).
   - Smoke-test full end-to-end flow: Firebase Google Sign-In $\rightarrow$ 3D Parlor Lobby $\rightarrow$ 3D Role Reveal $\rightarrow$ 3D Night Phase $\rightarrow$ Dawn Morning $\rightarrow$ Voting.

---

## 18. Risks and Mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| **Software WebGL / SwiftShader CPU lag** | Sluggish HUD clicks or high frame latency on weak laptops/headless browsers | Reuse proven `isSoftwareGl` detection + `frameloop="demand"` + coalesced WebGL2 `fenceSync` pacer; zero `backdrop-filter` over `<Canvas>`; one-click `2D View` toggle. |
| **15-Player Plaza Crowding** | Overlapping silhouettes or off-screen targets in large lobbies | Staggered two-row amphitheater arc in `nightPlazaLayout.ts` tested across `2..15` players; HUD horizontal card strip guarantees every player is effortlessly selectable even in 15-player games. |
| **Solo / Bot Fast Auto-Resolution** | In solo matches where the player is Civilian or acts last, Night can resolve almost instantly | If the human player is Civilian in a bot-heavy room, bots resolve via existing `botOrchestrator.ts` staggered delays (never instant 0ms flicker); `CinematicNightPhaseScreen` handles rapid phase changes cleanly without dangling timers or disposed-texture errors. |
| **Duplicate Animations / Audio on WS Broadcasts** | 1s timer ticks or ally chat messages re-triggering entry sweep or lock SFX | Anchor state machine and SFX deduplication `Set` strictly to `${game.id}:${game.day_number}`. |
| **WebGL Memory Leaks Across Multi-Night Matches** | Progressive GPU memory growth across Night 1 $\rightarrow$ Night 5 | Explicit `.dispose()` cleanup in `useEffect` for all procedural `CanvasTexture`, `Geometry`, and `Material` instances whenever Night unmounts into Morning. |
| **Role-Count Meta-Gaming Leak** | Showing `2/4 submitted` reveals living power-role count | Never render raw `night_submitted_count` / `night_eligible_count` numbers in the UI; display narrative status text only. |

---

## 19. Acceptance Criteria

- [ ] **Seamless Entry & Exit:** Role Reveal transitions smoothly via a dark curtain and camera glide into the 3D nocturnal plaza on Night 1, and transitions smoothly to `MorningAndDiscussionScreen` when the server advances to `'morning'`.
- [ ] **Atmospheric 3D Noir Environment:** Rain-slicked cobblestone plaza, moonlit skyline silhouettes, warm flickering brass streetlamps, volumetric haze/fog, and `InstancedMesh` rain particles render cleanly with zero external model fetches and zero 404s.
- [ ] **Interactive 3D $\leftrightarrow$ HUD Synchronization:** Living players appear as styled 3D noir silhouettes around the plaza synced bi-directionally with accessible bottom-dock HUD cards (hovering/clicking either focuses the figure and highlights the target).
- [ ] **All Roles Supported Accurately:**
  - Godfather displays distinct crimson-and-gold Boss presentation, tie-breaker context, live ally target pins, and collapsible Mafia Whisper Drawer.
  - Mafia displays crimson Operative presentation, ally roster + live target consensus, friendly-fire exclusion, and collapsible Mafia Whisper Drawer.
  - Detective displays sapphire Investigation presentation, self-exclusion, dawn-timing note, and collapsible Case Dossier of prior nights' `private_results`.
  - Doctor displays emerald Protection presentation with accurate `self_protect_used` and `last_protected_id` rule enforcement.
  - Civilian displays a calm, atmospheric waiting experience with zero illegal actions.
  - Eliminated players display a Fallen Observer view with a collapsible Afterlife Whisper Drawer.
- [ ] **Authoritative Hard-Lock:** Confirming a night action locks the choice server-side for that `day_number`; any duplicate submission returns `409 ALREADY_SUBMITTED` and cannot overwrite the original target.
- [ ] **Strict Privacy & Security:** Zero role leaks, zero Mafia target leaks to non-Mafia clients, zero Detective dossier leaks across players, zero raw submitted-count role leaks, and full Firebase ID token authentication preserved.
- [ ] **Audio Continuity:** Night soundtrack flows continuously from Role Reveal without restarting or overlapping; night selection/lock/whisper SFX respect mute/sound settings and never double-fire on WS updates.
- [ ] **2D Fallback & Resilience:** Non-WebGL environments, `webglcontextlost`, or manual `2D View` switch seamlessly to `NightFallback2D` with full gameplay parity; reconnecting mid-night restores locked state without replaying intro.
- [ ] **Responsive & Accessible:** Verified clean on both desktop (`1440×900`) and mobile (`390×844`) with zero horizontal overflow, zero `AudioControl` overlap, `>= 44px` mobile touch targets, keyboard navigation, and `prefers-reduced-motion` support.
- [ ] **Zero Regressions:** Existing Firebase Auth, 3D Parlor Lobby, 3D Role Reveal, Day/Voting/Results phases, all `node:test` suites, `compile_applet`, and `lint_applet` pass cleanly.
