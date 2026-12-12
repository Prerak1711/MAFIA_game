# Secure Real-Time Voice Chat Implementation Plan — Mafia Multiplayer Game

> **Status**: Implementation Specification (No source code modified yet)  
> **Target Stack**: React 19 + TypeScript + Vite (Vercel) · Express + `ws` + Firebase Admin SDK (Render) · LiveKit Cloud (WebRTC SFU)  
> **Repository**: `https://github.com/Prerak1711/MAFIA_game`  
> **Frontend**: `https://mafiagame-mu.vercel.app/`  
> **Backend**: `https://mafia-game-ycqk.onrender.com`

---

## 1. Existing Repository Audit & Architectural Baseline

This plan is grounded strictly in the verified architecture of the current codebase:

| Layer | Inspected Files | Verified Current Behavior |
|---|---|---|
| **Server Entry & HTTP/WS Factory** | `server.ts`, `src/server/appFactory.ts` | Express 4 (`createAppServer`) with strict CORS allowlist (`https://mafiagame-mu.vercel.app`, `CORS_ORIGINS`, `FRONTEND_URL`), security headers (`Permissions-Policy`, `X-Content-Type-Options`, `X-Frame-Options`), and `WebSocketServer({ path: '/ws' })`. |
| **Authentication** | `src/server/firebaseAdmin.ts`, `src/server/authMiddleware.ts`, `src/components/FirebaseProvider.tsx` | Every protected REST route uses `createAuthMiddleware` verifying `Authorization: Bearer <Firebase ID Token>` via `verifyFirebaseIdToken` (`firebase-admin/auth`), setting `req.auth = { uid, email, emailVerified, name }`. WebSocket authenticates via `Sec-WebSocket-Protocol: mafia-v1, bearer.<token>` (`extractWebSocketBearerToken`). Client never sends trusted `x-user-id`. |
| **Rate Limiting & Validation** | `src/server/rateLimiter.ts`, `src/server/validation.ts` | Per-UID + per-IP fixed-window rate limiter (`RATE_LIMIT_POLICIES`), strict ID/enum/payload validators (`validateEntityId`, `isPlainObject`, etc.). |
| **Authoritative Game Engine** | `src/server/gameEngine.ts`, `src/server/store.ts`, `src/shared/types.ts` | `MafiaGameEngine` manages `rooms`, `roomMembers`, `games`, role assignment (`mafia`, `godfather`, `detective`, `doctor`, `civilian`), phases (`lobby`, `role_reveal`, `night`, `morning`, `discussion`, `voting`, `elimination`, `game_over`), 1-second server `tick()`, and RLS-filtered `getClientSnapshot(roomId, viewerUserId)`. |
| **Frontend API & Realtime** | `src/services/api.ts`, `src/App.tsx` | `detectTransportMode()` detects `'remote'` vs `'local'` (`LocalMafiaRuntime` offline solo fallback). `apiRequest()` attaches Firebase ID tokens and auto-retries once on `TOKEN_EXPIRED`. `MafiaRealtimeClient` handles WS `snapshot`, `reaction`, `kicked` events with exponential backoff. |
| **Audio Engine & HUD** | `src/services/audio.ts`, `src/components/AudioControl.tsx`, `src/lobby3d/CinematicLobbyScreen.tsx`, `src/night3d/CinematicNightPhaseScreen.tsx`, `src/screens/GamePhaseScreens.tsx` | `NoirAudioEngine` drives procedural Web Audio music via `masterMusicGain` (`GainNode`) and phase SFX. `AudioControl` is anchored top-right (`fixed top-3.5 right-3.5 sm:top-4 sm:right-5 z-[60]`). 3D Lobby (`LobbyScene3D`) and 3D Night Plaza (`NightScene3D`) render full-viewport WebGL canvases with bottom action docks and collapsible drawers. |

---

## 2. Locked Product & UX Decisions

The following voice behaviors are locked in for this implementation:

1. **Microphone Control**: Mute/unmute toggle button **plus optional Push-to-Talk (PTT)** (`V` key on desktop when not focused in a text input, and press-and-hold PTT option on mobile when PTT mode is enabled in the Voice Drawer).
2. **Default Microphone State**: **Always start muted** on initial voice join and automatically re-mute on every phase/channel switch to prevent accidental hot-mic leaks.
3. **Background Music Integration**: **Gentle auto-ducking** via `NoirAudioEngine` whenever any voice participant (remote or local) is actively speaking (smoothly ramping music gain to ~30% of user volume, releasing smoothly back to 100% after ~900ms of silence).
4. **Full Phase-by-Phase Voice Matrix**:
   - **`lobby`**: All human room members share the **Parlor Lobby** voice channel.
   - **`role_reveal`**: **Completely silent / disconnected** for all players (no LiveKit token issued; lobby voice room forcibly closed server-side on `startGame`).
   - **`night`**:
     - Living `mafia` / `godfather` (`team === 'mafia'` & `is_alive === true`) -> **Syndicate Private Channel** (strictly Mafia-only).
     - Eliminated players (`is_alive === false`) -> **Shadow Lounge (Dead Channel)** (isolated from living and Mafia).
     - Living non-Mafia (`detective`, `doctor`, `civilian`, future town roles) -> **Completely silent / disconnected** (no token issued).
   - **`morning`**, **`discussion`**, **`voting`**:
     - Living players (`is_alive === true`) -> **Town Square (Living Channel)**.
     - Eliminated players (`is_alive === false`) -> **Shadow Lounge (Dead Channel)** — **must NOT hear or speak to living players**.
   - **`elimination`**: **Completely silent / disconnected** for all players during the dramatic 8-second verdict reveal beat (prevents last-second verbal spoilers as the eliminated player's role is revealed; `day_living` room is closed immediately when voting resolves).
   - **`game_over`**: **Post-Match Lounge (All Players)** — all living and eliminated human players reunite in one channel to debrief and celebrate; transitions back to Lobby voice when `returnToLobby` / `playAgain` runs.

---

## 3. Technology Evaluation: Why LiveKit Cloud + WebRTC

### 3.1 Why LiveKit Cloud Is Ideal for This Mafia Architecture

| Requirement | Mesh P2P WebRTC (Rejected) | LiveKit Cloud SFU (Recommended) |
|---|---|---|
| **15-Player Room Scalability** | Fails above ~6 players (`N*(N-1)` uplinks choke mobile CPU & upload bandwidth). | Single audio uplink per player to LiveKit SFU; effortlessly handles 15 simultaneous players + mobile devices. |
| **Strict Server-Enforced Isolation** | Peers know each other's signaling addresses; hard to enforce instant revocation. | Server signs short-lived JWT grants bound to opaque room names AND can invoke `RoomServiceClient.removeParticipant()` / `deleteRoom()` to forcibly sever media streams immediately on death, kick, leave, or phase change. |
| **Render Free/Starter Compatibility** | Requires building & scaling your own TURN/STUN relay servers. | Zero media traffic touches Render! Render only runs lightweight REST JWT signing + tiny RoomService HTTP calls; LiveKit Cloud handles global WebRTC edge routing, STUN/TURN, Opus audio, and ICE reconnection. |
| **Speaking Indicators & Mobile Audio** | Requires manual Web Audio `AnalyserNode` polling per peer. | Native `RoomEvent.ActiveSpeakersChanged` (server-side audio level detection, sorted loudest-first), `AudioPresets.speech`, DTX (discontinuous transmission), RED (redundant audio encoding), and clean `room.startAudio()` Safari/iOS autoplay unlock. |
| **No Secrets in Frontend** | N/A | `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` stay strictly on Render. Frontend receives only a short-lived participant JWT + public `wss://*.livekit.cloud` URL. |

### 3.2 Required Dependencies

- **Backend (Render / Node)**:
  - `livekit-server-sdk` (`^2.x`): Provides `AccessToken` (JWT minting with `VideoGrant`) and `RoomServiceClient` (`removeParticipant`, `deleteRoom`, `listParticipants`).
- **Frontend (Vercel / Browser)**:
  - `livekit-client` (`^2.x`): Provides `Room`, `RoomEvent`, `Track`, `AudioPresets`, `ConnectionState`, `LocalParticipant.setMicrophoneEnabled()`, `RemoteAudioTrack.attach()` / `setVolume()`.
  - *(Note: Using `livekit-client` directly instead of `@livekit/components-react` avoids pulling heavy default CSS/video-conference UI kits that clash with our bespoke dark-noir Tailwind v4 aesthetic and keeps the bundle lean.)*

### 3.3 Required Environment Variables

**Backend Only (Render Environment Variables — NEVER expose to client / NEVER prefix with `VITE_`)**:
```env
LIVEKIT_URL=wss://your-project.livekit.cloud
LIVEKIT_API_KEY=APIxxxxxxxxxxxx
LIVEKIT_API_SECRET=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
# Optional dedicated HMAC key for opaque LiveKit room IDs (falls back to LIVEKIT_API_SECRET if omitted)
LIVEKIT_ROOM_HMAC_SECRET=random-32-byte-hex-secret
# Optional feature toggle (defaults to true when LIVEKIT_URL, API_KEY, and API_SECRET are all set)
VOICE_CHAT_ENABLED=true
```
> **Note on `RoomServiceClient` URL**: LiveKit's `RoomServiceClient` uses HTTPS (`https://your-project.livekit.cloud`), while `livekit-client` connects over WSS (`wss://your-project.livekit.cloud`). Normalize automatically on the backend: `toHttpUrl(LIVEKIT_URL)` replaces `wss://` -> `https://` and `ws://` -> `http://`.

**Frontend (Vercel Environment Variables)**:
- **Zero LiveKit secrets!** Even `LIVEKIT_URL` does not need to be hardcoded on Vercel—the backend returns `{ ws_url }` inside the `POST /api/rooms/:roomId/voice/token` response, ensuring single-source configuration on Render and allowing instant backend-controlled toggling.
- Existing `VITE_API_BASE_URL=https://mafia-game-ycqk.onrender.com` remains unchanged.

---

## 4. Deep Security Audit of Current Backend & Threat Model

Inspecting the actual codebase revealed **7 concrete security & operational gaps** that MUST be addressed before shipping voice chat:

### Gap 1 (CRITICAL BLOCKER): `Permissions-Policy` Header Explicitly Blocks Microphone Access
- **Exact Location**: `src/server/appFactory.ts:297`
  ```ts
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  ```
- **Impact**: `microphone=()` instructs browsers to unconditionally deny `navigator.mediaDevices.getUserMedia({ audio: true })` whenever the app is served via Express (local dev or unified Render deploy).
- **Fix**: Change to `camera=(), microphone=(self), geolocation=()`. Also ensure Vercel does not emit a conflicting `Permissions-Policy: microphone=()` header (add/verify `vercel.json` header `Permissions-Policy: camera=(), microphone=(self), geolocation=()`).

### Gap 2 (CRITICAL SECURITY): Passive Token Issuance Does NOT Revoke Already-Connected WebRTC Streams
- **Vulnerability**: A LiveKit JWT is only validated when a participant *connects* to a room. Once connected to `day_living` or `night_mafia`, if a player is eliminated, kicked, leaves the room, or the phase switches from `lobby` -> `role_reveal` or `night` -> `morning`, a tampered/lagged client that ignores a frontend `room.disconnect()` event would **continue listening to and speaking in the LiveKit room!**
- **Mandatory Defense-in-Depth Mitigation**:
  1. **Active Server-Side Eviction (`RoomServiceClient`)**:
     - On `startGame` (`lobby` -> `role_reveal`): Call `roomService.deleteRoom(lobbyLkRoomName)`.
     - On `transitionToPhase`: Delete closed rooms from the previous phase (e.g., leaving `night` deletes `night_mafia`; leaving `voting` -> `elimination` deletes `day_living`; entering `game_over` deletes `day_living` and `dead`).
     - On player elimination (`resolveNightAndAdvance`, `resolveVotingAndAdvance`, `incrementAfk` 3rd strike): Immediately call `roomService.removeParticipant(activeRoomName, victimUserId)`.
     - On `leaveRoom` (`src/server/gameEngine.ts:537`) & `kickMember` (`src/server/gameEngine.ts:603`): Immediately call `roomService.removeParticipant(activeRoomName, targetUserId)` (and `deleteRoom` if the room is torn down).
  2. **Phase-Epoch Scoped Opaque Room Names**: Every phase instance gets a distinct HMAC-derived room name (`v1_<24-hex-hmac>`), so even if a `deleteRoom` call transiently fails, eligible players immediately move into a brand-new room while any straggler is stranded alone in an empty dead room.
  3. **Short Token TTL**: Mint LiveKit JWTs with `ttl: '10m'` (600 seconds) so leaked/cached tokens expire rapidly and cannot be replayed in later rounds.

### Gap 3 (CRITICAL SECURITY): Client Must Never Specify Channel, Role, Phase, or User ID
- **Vulnerability**: If an endpoint accepted `{ channel: 'mafia' }` or `{ role: 'mafia' }`, an attacker could probe or spoof access to private Mafia channels.
- **Fix**: `POST /api/rooms/:roomId/voice/token` takes **NO request body parameters for role, channel, phase, or userId**. The backend reads `req.auth.uid` exclusively from `verifyFirebaseIdToken` (`src/server/authMiddleware.ts`) and computes the caller's single authorized channel strictly from authoritative `MafiaGameEngine` state.

### Gap 4 (CRITICAL PRIVACY): Zero Role or Channel-Existence Leakage via Room Names, Metadata, or Errors
- **Vulnerability**:
  - Predictable room names like `room_ABC123_night_mafia` expose room naming patterns.
  - Putting `role: "godfather"` in LiveKit participant `metadata` would expose the Godfather's exact role or leak via logs/devtools.
  - Returning HTTP `403` with `"Only Mafia can join night voice"` vs `"Silent phase"` could leak role/phase telemetry.
- **Fix**:
  - Derive opaque room names via `HMAC-SHA256(LIVEKIT_ROOM_HMAC_SECRET, "lk:v1:${roomId}:${gameId}:${epoch}:${channelKind}").slice(0, 24)` -> `mf_${hash}`.
  - LiveKit JWT `identity` = verified Firebase `uid`, `name` = sanitized `member.username`, `metadata` = `JSON.stringify({ avatar_id: member.avatar_id })` ONLY (never `role`, never `team`).
  - When a player is ineligible for voice in the current phase (`role_reveal`, `elimination`, or living non-Mafia during `night`), return HTTP `200 OK` with a uniform `{ allowed: false, channel_kind: 'none', channel_label: 'Voice Muted', reason: 'PHASE_SILENT', voice_epoch }` — indistinguishable across non-Mafia roles and producing zero noisy HTTP 403 errors in browser DevTools.
  - For non-members of the room, return standard `403 NOT_IN_ROOM` (matching `appFactory.ts` membership checks).

### Gap 5: Token Endpoint Rate-Limiting & Abuse Prevention
- **Inspected Gap**: `src/server/rateLimiter.ts` currently defines policies for `general`, `roomCreate`, `roomJoin`, `chat`, `nightAction`, `vote`, `reaction`, `advance`, `profile`, `ready`, `kick` — none for voice token minting.
- **Fix**: Add `voiceToken: { windowMs: 60_000, maxPerUid: 20, maxPerIp: 40 }` in `src/server/rateLimiter.ts` so phase transitions (max ~4/min) and reconnects work smoothly while blocking token-minting floods and LiveKit quota abuse.

### Gap 6: WebSocket Disconnect vs. Voice Persistence & Multi-Tab Echo
- **Inspected Gap**: In `src/server/appFactory.ts:807-815`, `ws.on('close')` removes the socket from `clientSockets` without notifying `engine` immediately (`engine.tick()` waits 20s before marking `is_connected = false`). Meanwhile, `MAX_SOCKETS_PER_UID = 5` allows multiple tabs.
- **Mitigation**:
  - LiveKit natively enforces unique `identity` (`uid`) per room: if a user opens a second tab and joins voice, LiveKit disconnects the older duplicate participant (`DisconnectReason.DUPLICATE_IDENTITY`), preventing feedback loops! Handle `DUPLICATE_IDENTITY` cleanly in the frontend UI (`"Voice active in another tab"` without auto-reconnecting in an infinite tug-of-war).
  - If a player signs out (`handleGoogleSignOut` in `src/App.tsx:480`), gets kicked (`onKicked` in `src/App.tsx:327`), or leaves the room (`handleLeaveRoom` in `src/App.tsx:527`), immediately tear down the LiveKit `Room` on the client AND evict via `RoomServiceClient` on the backend.

### Gap 7: Render Cold-Start / Restart Determinism & Offline Solo Fallback
- **Inspected Gap**:
  - `src/server/store.ts` persists rooms/games across Render restarts. If voice epochs were purely random in-memory UUIDs, a Render restart would split reconnecting players across different LiveKit rooms.
  - Local solo mode (`detectTransportMode() === 'local'` or unauthenticated guest in `src/services/api.ts`) has no backend or Firebase ID token.
- **Fix**:
  - Derive `epoch` deterministically from persisted game state:
    - Lobby: `lobby:${room.id}:${room.voice_epoch}` (persisted integer on `Room`, incremented on `returnToLobby` so a fresh post-match lobby gets a clean voice room).
    - In-Game: `${game.id}:d${game.day_number}:${channelBucket}` where `channelBucket` is `'day'` (`morning`/`discussion`/`voting`), `'night_mafia'`, `'dead'` (`game.id:dead` so dead players stay smoothly connected across night/day without jarring reconnects except during silent `elimination`), or `'post_game'`.
  - When `transportMode === 'local'` or `!firebaseUser` or `VOICE_CHAT_ENABLED === false`, return graceful `{ available: false }` state and hide/disable live voice cleanly without errors.

---

## 5. End-to-End Architecture & Channel Resolution

### 5.1 System Architecture Diagram

```text
+-------------------------------------------------------------------------+
|                   REACT FRONTEND (Vercel / Browser)                     |
|  Firebase Auth (ID Token) + MafiaRealtimeClient (WS) + VoiceProvider    |
|  [Floating Voice Pill] <-> [Expandable Noir Drawer] <-> NoirAudioEngine |
+----------------------+----------------------------------+---------------+
                       |                                  |
    1. HTTPS POST /api/rooms/:roomId/voice/token          | 4. WebRTC Audio
       Authorization: Bearer <Firebase ID Token>          |    (WSS + SRTP/Opus)
    2. WSS /ws (snapshot + voice_sync events)             |
                       v                                  |
+---------------------------------------------------+     |
|            RENDER BACKEND (Express + ws)          |     |
|  createAuthMiddleware -> verifyFirebaseIdToken()  |     |
|  voiceRateLimiter     -> check('voiceToken')      |     |
|  MafiaGameEngine      -> authoritative state      |     |
|  VoiceChannelResolver -> (room, game, uid) -> ch  |     |
|  LiveKitVoiceService  -> AccessToken (10m JWT)    |     |
|                       -> RoomServiceClient        |     |
+----------------------+----------------------------+     |
                       |                                  |
    3. Server-to-Server HTTPS (LiveKit API Key/Secret)    |
       deleteRoom() / removeParticipant() on phase/death  |
                       v                                  v
+-------------------------------------------------------------------------+
|                        LIVEKIT CLOUD (WebRTC SFU)                       |
|  Opaque HMAC-Named Isolated Audio Rooms (Audio-Only, No Data Channels)  |
|  [mf_a91c... Lobby]  [mf_4e8b... Day Living]  [mf_f20d... Night Mafia]  |
|  [mf_7c31... Dead Lounge]                     [mf_91ab... Post-Game]    |
+-------------------------------------------------------------------------+
```

### 5.2 Server-Authoritative Channel Resolution Algorithm

Pure, unit-testable function `resolveVoiceChannel(room, game, userId)` in `src/server/voiceAccess.ts`:

```ts
export type VoiceChannelKind =
  | 'lobby'
  | 'day_living'
  | 'night_mafia'
  | 'dead'
  | 'post_game'
  | 'none';

export interface ResolvedVoiceAccess {
  allowed: boolean;
  channelKind: VoiceChannelKind;
  channelLabel: string;       // Public-safe UI label (e.g. "Town Square", "Syndicate Channel", "Shadow Lounge")
  roomScopeKey: string | null; // Deterministic key hashed via HMAC-SHA256 to form LiveKit room name
  reason: 'OK' | 'PHASE_SILENT' | 'NOT_IN_ROOM' | 'BOT_NOT_ALLOWED' | 'VOICE_DISABLED';
  canPublish: boolean;
  canSubscribe: boolean;
}
```

| `room.status` | `game.phase` | Caller State | `channelKind` | `allowed` | `roomScopeKey` | Notes |
|---|---|---|---|---|---|---|
| `'lobby'` | `null` | Member (`!is_bot`) | `'lobby'` | `true` | `lobby:${room.id}:${room.voice_epoch}` | All human lobby members |
| `'playing'` | `'role_reveal'` | Any member | `'none'` | `false` | `null` | Strict silence; Lobby room deleted on `startGame` |
| `'playing'` | `'night'` | Alive & `team === 'mafia'` | `'night_mafia'` | `true` | `game:${game.id}:d${day}:mafia` | Mafia + Godfather private channel |
| `'playing'` | `'night'` | Dead (`!is_alive`) | `'dead'` | `true` | `game:${game.id}:dead` | Isolated Shadow Lounge |
| `'playing'` | `'night'` | Alive & `team !== 'mafia'` | `'none'` | `false` | `null` | Detective/Doctor/Civilian silent |
| `'playing'` | `'morning' \| 'discussion' \| 'voting'` | Alive (`is_alive`) | `'day_living'` | `true` | `game:${game.id}:d${day}:day` | Living-only public Town Square |
| `'playing'` | `'morning' \| 'discussion' \| 'voting'` | Dead (`!is_alive`) | `'dead'` | `true` | `game:${game.id}:dead` | Dead cannot hear or speak to living |
| `'playing'` | `'elimination'` | Any member | `'none'` | `false` | `null` | 8s dramatic verdict silence; `day_living` deleted |
| `'finished'` | `'game_over'` | Any member | `'post_game'` | `true` | `game:${game.id}:post_game` | All players reunited post-match |

> **Extensibility**: When future roles (e.g., `bodyguard`, `jester`, `serial_killer` already stubbed in `RoomSettings.enabled_roles`) are added, `resolveVoiceChannel` keys off `secret.team === 'mafia'` (or a declarative `ROLE_VOICE_POLICY` map), requiring zero changes to LiveKit plumbing.

---

## 6. Cinematic Noir Voice UI Specification

### 6.1 Visual Design & Layout Placement (Zero Overlap Over 3D Lobby & 3D Night Plaza)

- **Aesthetic**: Dark noir gold-and-crimson palette (`#0B0E16` / `#13151E` crisp solid/high-opacity fills, `border-white/15`, `#D4AF37` gold accents, `#E0243F` crimson Mafia accents, `#7C8598` ghostly slate for Dead Lounge). **Strictly NO `backdrop-blur` over WebGL canvases** (`LobbyScene3D` and `NightScene3D`) to preserve crisp 60fps rendering.
- **Placement Strategy** (verified against `AudioControl.tsx`, `CinematicLobbyScreen.tsx`, `CinematicNightPhaseScreen.tsx`, `NightWhisperDrawer.tsx`, and `GamePhaseScreens.tsx`):
  - `AudioControl` occupies `fixed top-3.5 right-3.5 sm:top-4 sm:right-5 z-[60]`.
  - Bottom action docks occupy `bottom-0` (`h-20` to `h-36` on desktop/mobile).
  - `NightWhisperDrawer` occupies `right-4 bottom-24 md:bottom-44`.
  - **Floating Voice Control Pill** anchors at **`fixed bottom-24 left-3.5 sm:bottom-28 sm:left-5 z-[55]`** in 3D/full-screen phases (and `bottom-5 left-5` on scrollable 2D Day/Voting/Game Over screens), keeping it completely clear of `AudioControl` (top-right), `NightWhisperDrawer` (bottom-right), and bottom action docks!
  - **Mobile (`< 640px`)**: Compact 44x44px circular Floating Mic/Voice trigger + bottom-sheet Voice Drawer (`max-h-[65dvh]`, thumb-reachable controls, safe-area padding `pb-[env(safe-area-inset-bottom)]`).

### 6.2 Required UI Controls & Indicators

1. **Floating Voice Pill (Always Accessible Inside a Room)**:
   - One-tap **Mic Mute/Unmute** button (`44px+` hit target, live pulsing ring when transmitting).
   - **Channel Badge + Connection Dot** (Emerald = Connected, Amber pulse = Reconnecting, Slate = Silent Phase, Crimson = Error/Mic Denied).
   - **Active Speaker Mini-Indicator** (shows currently speaking player's avatar/name or count when drawer is collapsed).
   - **Expand Drawer** chevron button.
2. **Expandable Noir Voice Drawer**:
   - **Channel Header**: Active channel name (`Parlor Lobby`, `Town Square`, `Syndicate Private`, `Shadow Lounge`, `Post-Match Lounge`, or `Voice Silenced`), lock/privacy badge for Mafia & Dead channels, and connection latency/status indicator.
   - **Participant List**: Shows **only participants authorized in the current voice channel** (never leaks who is in another channel!). Each row renders `PlayerAvatar`, username, animated waveform/gold ring while speaking, muted-mic badge, and optional per-player volume mute toggle.
   - **Primary Controls Row**:
     - **Mic Toggle** (Mute / Unmute) + **Input Mode Selector** (`Toggle` vs `Push-to-Talk [V]`).
     - **Speaker / Deafen Toggle** (mutes all incoming remote audio tracks without leaving the room; auto-mutes mic when deafened).
     - **Master Voice Volume Slider** (`0%` – `100%`, persisted in `localStorage` under `mafia_voice_settings_v1`).
     - **Music Auto-Duck Toggle** (defaults ON; calls `audioEngine.setVoiceDucking(isAnyoneSpeaking)`).
   - **Audio Autoplay Unlock Banner**: If Safari/iOS blocks remote audio autoplay (`RoomEvent.AudioPlaybackStatusChanged` -> `!room.canPlaybackAudio`), display a prominent gold `"Tap to Enable Voice Audio"` button calling `room.startAudio()`.
   - **Reconnecting & Error States**: Clear inline banner with one-tap `Retry Voice` button for mic permission denied (`NotAllowedError`), no microphone found (`NotFoundError`), duplicate tab (`DUPLICATE_IDENTITY`), or transient network drop.

---

## 7. Twelve-Phase Step-by-Step Implementation Roadmap

Execute these 12 phases in strict order. Every phase has explicit files, interfaces, tests, and exit criteria.

---

### Phase 1 — LiveKit Cloud Setup & Environment Configuration

- **Goal**: Provision LiveKit Cloud project, install official v2 SDKs, configure environment variables, and unblock the browser microphone header.
- **External Setup**:
  1. Create a LiveKit Cloud project (`https://cloud.livekit.io/`).
  2. Copy `LIVEKIT_URL` (`wss://<subdomain>.livekit.cloud`), `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET`.
  3. Generate a 32-byte hex `LIVEKIT_ROOM_HMAC_SECRET`.
- **Dependencies to Install**:
  - `livekit-server-sdk` (runtime backend)
  - `livekit-client` (runtime frontend)
- **Files to Modify**:
  - `package.json`: Add `livekit-server-sdk` and `livekit-client`.
  - `.env.example`: Document `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `LIVEKIT_ROOM_HMAC_SECRET`, and `VOICE_CHAT_ENABLED` under a clearly labeled backend-only section (never `VITE_*`).
  - `src/server/appFactory.ts:297`: Update `Permissions-Policy` header from `camera=(), microphone=(), geolocation=()` to `camera=(), microphone=(self), geolocation=()`.
- **Files to Create**:
  - `src/server/voiceConfig.ts`: Reads and validates LiveKit env vars, normalizes `wss://` -> `https://` for `RoomServiceClient`, and exports `getLiveKitConfig(): LiveKitConfig | null`.
- **Testing Requirements**:
  - Unit test `voiceConfig.test.ts` verifying missing env vars gracefully disable voice (`null`), `wss://` normalizes to `https://`, and HMAC fallback works.
  - Verify `GET /api/health` includes `{ ok: true, voice_enabled: boolean }` (never leaking keys or URLs) and returns `Permissions-Policy: camera=(), microphone=(self), geolocation=()`.
- **Risks**: Forgetting `Permissions-Policy` on Express or Vercel silently breaks `getUserMedia` in production.
- **Acceptance Criteria**: Dependencies installed, `.env.example` updated, `voiceConfig.ts` loads cleanly with or without LiveKit env vars, and `Permissions-Policy` permits `microphone=(self)`.

---

### Phase 2 — Backend Authentication & LiveKit Token Generation

- **Goal**: Create the authenticated REST endpoint that verifies Firebase ID tokens, enforces rate limits, and mints short-lived LiveKit participant tokens on the backend only.
- **Files to Create**:
  - `src/server/voiceService.ts`: Wraps `AccessToken` and `RoomServiceClient` from `livekit-server-sdk` behind a mockable `VoiceTransportAdapter` interface (so unit tests run without hitting LiveKit Cloud!). Exports:
    - `mintParticipantToken({ roomName, uid, displayName, avatarId, canPublish, canSubscribe })`: creates `new AccessToken(apiKey, apiSecret, { identity: uid, name: displayName, metadata: JSON.stringify({ avatar_id: avatarId }), ttl: '10m' })` with `addGrant({ roomJoin: true, room: roomName, canPublish, canSubscribe, canPublishData: false })` and returns `await token.toJwt()`.
    - `evictParticipant(roomName, uid)`: calls `roomService.removeParticipant(roomName, uid)` (ignoring benign `404` when participant/room is already absent).
    - `closeVoiceRoom(roomName)`: calls `roomService.deleteRoom(roomName)` (ignoring benign `404`).
- **Files to Modify**:
  - `src/shared/types.ts`: Add `VoiceChannelKind`, `VoiceTokenResponse`, `VoiceSyncEventPayload`, and optional `voice_epoch: number` on `Room`.
  - `src/server/rateLimiter.ts`: Add `voiceToken: { windowMs: 60_000, maxPerUid: 20, maxPerIp: 40 }` to `RATE_LIMIT_POLICIES`.
  - `src/server/appFactory.ts`: Register `POST /api/rooms/:roomId/voice/token` protected by `requireAuth` (`createAuthMiddleware`) and `rateLimiter.check('voiceToken', ...)`.
- **REST Endpoint Contract**:
  - **Request**: `POST /api/rooms/:roomId/voice/token` with header `Authorization: Bearer <Firebase ID Token>` and empty body `{}`.
  - **Response (`200 OK` when allowed)**:
    ```json
    {
      "allowed": true,
      "channel_kind": "lobby",
      "channel_label": "Parlor Lobby",
      "ws_url": "wss://your-project.livekit.cloud",
      "token": "<signed-livekit-jwt>",
      "expires_at": 1730000600000,
      "voice_revision": "lobby:room_1:0"
    }
    ```
  - **Response (`200 OK` when phase is silent or voice unavailable)**:
    ```json
    {
      "allowed": false,
      "channel_kind": "none",
      "channel_label": "Voice Silenced",
      "reason": "PHASE_SILENT",
      "voice_revision": "game:g_1:role_reveal"
    }
    ```
  - **Error Responses**: `401 AUTH_REQUIRED / INVALID_TOKEN / TOKEN_EXPIRED`, `403 NOT_IN_ROOM`, `429 RATE_LIMITED`.
- **Testing Requirements**:
  - Extend `src/server/security.test.ts`: unauthenticated requests return `401`; non-members return `403`; client-supplied `{ role: 'mafia', channel: 'night_mafia', user_id: 'other' }` body fields are completely ignored; rate limit triggers `429` after threshold.
- **Risks**: Exposing `LIVEKIT_API_SECRET` in error logs — catch LiveKit SDK errors and log sanitized error codes only.
- **Acceptance Criteria**: Authenticated room member receives a valid LiveKit JWT signed server-side; zero secrets exist in frontend or error responses.

---

### Phase 3 — Secure Channel Access Control & Active Server-Side Eviction

- **Goal**: Build the authoritative channel resolver, opaque HMAC room naming, and engine lifecycle hooks that forcibly disconnect/evict ineligible players on phase changes, deaths, kicks, and leaves.
- **Files to Create**:
  - `src/server/voiceAccess.ts`:
    - Pure `resolveVoiceAccess(room, game, userId)` implementing the exact phase/role/alive matrix in Section 5.2.
    - Pure `deriveOpaqueLiveKitRoomName(scopeKey, hmacSecret)` using `crypto.createHmac('sha256', hmacSecret).update(scopeKey).digest('hex').slice(0, 24)` -> `mf_<24hex>`.
    - Pure `computeActiveVoiceRoomsForState(room, game)` returning the set of LiveKit room scope keys valid for a given room/game state (used to diff and delete closed rooms on transitions).
  - `src/server/voiceAccess.test.ts`: Exhaustive unit tests covering every phase × role × alive/dead combination.
- **Files to Modify**:
  - `src/server/gameEngine.ts`:
    - Add `voice_epoch: 0` to `Room` creation (`createRoom`, line 455) and increment `room.voice_epoch += 1` in `returnToLobby` (`line 745`).
    - Add optional lifecycle event listener `onVoiceLifecycleEvent(evt)` emitted synchronously on:
      - `leaveRoom` (line 537): `{ type: 'member_removed', roomId, userId, roomClosed }`
      - `kickMember` (line 603): `{ type: 'member_removed', roomId, userId, roomClosed: false }`
      - `startGame` (line 661): `{ type: 'phase_changed', roomId, previousScopeKeys, nextPhase: 'role_reveal' }`
      - `transitionToPhase` (line 1163): `{ type: 'phase_changed', roomId, previousScopeKeys, nextPhase }`
      - `resolveNightAndAdvance` (line 1257), `resolveVotingAndAdvance` (line 1356), `incrementAfk` (line 1395): `{ type: 'player_eliminated', roomId, gameId, userId, previousDayScopeKey }`
      - `finishGame` (line 1421) & `returnToLobby` (line 745): `{ type: 'phase_changed', ... }`
  - `src/server/appFactory.ts`: Subscribe `voiceService` to `engine.onVoiceLifecycleEvent(...)` so `removeParticipant` / `deleteRoom` run immediately (non-blocking with retry/error logging so game ticks never stall), and push `{ type: 'voice_sync', data: { reason, room_id, voice_revision } }` over WebSocket to affected users!
- **WebSocket Event Added**:
  - Server -> Client: `{ type: 'voice_sync', data: { room_id: string, reason: 'phase_changed' | 'eliminated' | 'revoked' } }`
- **Testing Requirements**:
  - Verify `resolveVoiceAccess` denies non-Mafia during `night`, denies everyone during `role_reveal` and `elimination`, separates dead vs living during `morning`/`discussion`/`voting`, and produces opaque unguessable room names.
  - Verify with a mock `VoiceTransportAdapter` that `startGame` calls `closeVoiceRoom(lobbyRoom)`, day elimination calls `evictParticipant` + `closeVoiceRoom(dayRoom)`, and `kickMember`/`leaveRoom` call `evictParticipant`.
- **Risks**: LiveKit `RoomServiceClient` HTTP latency must never block `MafiaGameEngine.tick()` — dispatch eviction promises asynchronously with structured logging and a single 500ms retry on transient 5xx.
- **Acceptance Criteria**: Server-side eviction fires on every death, kick, leave, and phase boundary; all unit tests pass.

---

### Phase 4 — Frontend Voice Client Engine & Cinematic Noir UI

- **Goal**: Build the LiveKit WebRTC client controller, React context, `NoirAudioEngine` ducking hook, and the dark-noir Floating Voice Pill + Expandable Drawer UI.
- **Files to Create**:
  - `src/voice/voiceTypes.ts`: Frontend state types (`VoiceConnectionStatus`, `VoiceInputMode`, `VoiceParticipantState`, `VoiceSettings`, `VoiceErrorCode`).
  - `src/voice/voiceClient.ts`: Pure wrapper around `livekit-client` `Room`:
    - Configures `new Room({ adaptiveStream: false, dynacast: false, audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, publishDefaults: { audioPreset: AudioPresets.speech, dtx: true, red: true } })`.
    - Handles `RoomEvent.TrackSubscribed` / `TrackUnsubscribed` (attaches/detaches hidden `<audio>` elements, applies master voice volume & deafen state cleanly, zero DOM leaks).
    - Handles `RoomEvent.ActiveSpeakersChanged` (updates speaking UIDs + triggers music ducking callback).
    - Handles `RoomEvent.ParticipantConnected` / `ParticipantDisconnected` / `TrackMuted` / `TrackUnmuted`.
    - Handles `RoomEvent.Reconnecting` / `Reconnected` / `Disconnected` (special-casing `DisconnectReason.DUPLICATE_IDENTITY` to stop reconnect loops).
    - Handles `RoomEvent.AudioPlaybackStatusChanged` -> exposes `audioPlaybackBlocked` + `unlockAudioPlayback()` calling `room.startAudio()`.
    - Guarantees **start muted** (`setMicrophoneEnabled(false)`) upon every `connect()`.
  - `src/voice/VoiceProvider.tsx`: React Context + `useVoice()` hook managing lifecycle, token fetching via `mafiaApi.getVoiceToken(roomId)`, input mode (`toggle` vs `ptt`), keyboard `V` PTT listener (ignoring `<input>`/`<textarea>`), local `VoiceSettings` persistence (`mafia_voice_settings_v1`), and clean teardown on unmount / sign-out / kick / leave.
  - `src/voice/VoiceFloatingControl.tsx`: Compact floating noir pill (mic toggle, speaking glow, channel status dot, active speaker name, drawer toggle) + Push-to-Talk hold button when PTT mode is active.
  - `src/voice/VoiceDrawer.tsx`: Expandable noir drawer (channel header & privacy indicator, participant list with `PlayerAvatar` + animated speaking bars + per-user local mute, Mic Toggle / PTT toggle, Speaker/Deafen toggle, Master Voice Volume slider, Music Auto-Duck toggle, Autoplay Unlock banner, error/reconnect controls).
- **Files to Modify**:
  - `src/services/api.ts`: Add `mafiaApi.getVoiceToken(roomId)` (returns `{ allowed: false, reason: 'VOICE_DISABLED' }` in `localRuntime`) and add `onVoiceSync` listener to `MafiaRealtimeClient` (`src/services/api.ts:440`).
  - `src/services/audio.ts`: Add `setVoiceDucking(active: boolean)` to `NoirAudioEngine` that smoothly ramps a dedicated ducking multiplier (e.g., `0.32` when speaking, `1.0` after 900ms silence) into `masterMusicGain` without overwriting the user's saved `musicVolume` slider.
- **Testing Requirements**:
  - Unit test `src/voice/voiceStateMachine.test.ts` (pure transition logic: start-muted enforcement, deafen auto-mutes mic, duplicate-tab stops retry, PTT keydown/keyup guard when focused in input).
  - Verify `NoirAudioEngine.setVoiceDucking(true/false)` restores exact user `musicVolume` cleanly.
- **Risks**: Unreleased `MediaStreamTrack` keeping browser mic indicator active after disconnect — always call `room.localParticipant.setMicrophoneEnabled(false)` AND `room.disconnect(true)` in cleanup + `beforeunload`.
- **Acceptance Criteria**: Voice UI renders cleanly in dark noir theme with zero `backdrop-blur` over WebGL, mic starts muted, volume/deafen/speaking indicators work, and music ducks gently during speech.

---

### Phase 5 — Lobby Voice Chat Integration

- **Goal**: Enable full-room voice chat inside the 3D Parlor Lobby (`CinematicLobbyScreen`) and 2D Lobby fallback, including live speaking rings on player cards/roster.
- **Files to Modify**:
  - `src/App.tsx`: Wrap authenticated room/game views in `<VoiceProvider>` driven by `activeRoom`, `activeGame`, `snapshot`, `firebaseUser`, and `wsConnected`; mount `<VoiceFloatingControl />` + `<VoiceDrawer />` inside the room/game shell (hidden outside rooms on Splash/Home/Profile).
  - `src/lobby3d/CinematicLobbyScreen.tsx`: Consume `useVoice()` to display subtle speaking indicator rings on the Lobby Roster Drawer and 2D fallback player cards (strictly non-obstructive over `LobbyScene3D`; bots clearly marked as non-voice).
- **Testing Requirements**:
  - Two authenticated players join the same lobby room -> both connect to `Parlor Lobby` voice, start muted, can unmute and hear each other, speaking indicators animate, host kicking Player B immediately disconnects Player B from lobby voice.
  - Solo local/guest mode -> voice widget cleanly indicates online multiplayer required (or stays hidden without errors).
- **Risks**: Overlap with Lobby bottom dock or top-right `AudioControl` — verify positioning at `1440×900` and `390×844`.
- **Acceptance Criteria**: All human lobby players communicate reliably; kick/leave immediately revokes voice; 3D Lobby framerate unaffected.

---

### Phase 6 — Day Phase Voice Chat (Morning, Discussion & Voting)

- **Goal**: Connect living players to the `Town Square` public voice channel across `morning`, `discussion`, and `voting` phases, with live speaking indicators on player cards and strict living-only isolation.
- **Files to Modify**:
  - `src/screens/GamePhaseScreens.tsx`:
    - In `MorningAndDiscussionScreen` and `VotingScreen`, consume `useVoice()` to show a subtle speaking ring next to living players currently speaking in `Town Square` (only for participants inside the viewer's own channel — dead players never see living speaking rings!).
    - Ensure Day chat + Voting cards maintain clean bottom spacing so `VoiceFloatingControl` never covers the "Proceed to Vote" or "Confirm Vote" buttons.
- **Testing Requirements**:
  - Living players seamlessly join `Town Square` at `morning`, stay connected without reconnecting through `discussion` and `voting`, and start muted on initial `morning` transition.
  - Entering `elimination` immediately disconnects living players (`day_living` closed server-side) for the 8-second dramatic verdict beat.
- **Risks**: Unnecessary reconnect jitter between `morning` -> `discussion` -> `voting` — solved by sharing the single deterministic `game:${game.id}:d${day}:day` room scope key across all three Day sub-phases!
- **Acceptance Criteria**: Seamless living-only Day voice across `morning`/`discussion`/`voting`; instant silence on `elimination`.

---

### Phase 7 — Night Mafia Private Voice Chat & Role Reveal Silence

- **Goal**: Enforce absolute silence during `role_reveal`, provide an isolated crimson-themed `Syndicate Private` voice channel for living Mafia/Godfather during `night`, and enforce silence for living non-Mafia roles.
- **Files to Modify**:
  - `src/roleReveal3d/CinematicRoleRevealScreen.tsx`: Display a subtle, non-intrusive `"Voice Muted for Role Reveal"` status chip if voice was active in the lobby; verify zero audio streams remain open during the 15s reveal.
  - `src/night3d/CinematicNightPhaseScreen.tsx`:
    - For living Mafia/Godfather: Voice Drawer & Floating Pill adopt crimson-gold Syndicate accent styling (`Syndicate Private`), showing only living Mafia teammates in the voice participant list.
    - For living Detective/Doctor/Civilian: Floating Pill displays `"Night Silence"` (locked/disabled mic, zero connection to LiveKit, zero hint that Mafia have a voice channel).
    - Position Floating Pill on bottom-left (`bottom-24 left-3.5 md:bottom-44 md:left-5`) clearing both `NightActionDock` (bottom-center) and `NightWhisperDrawer` (bottom-right).
- **Testing Requirements**:
  - When host starts match, all lobby voice streams drop within `<500ms` during `role_reveal`.
  - During `night`, 2 living Mafia/Godfather players speak privately; Detective, Doctor, and Civilian receive `{ allowed: false, reason: 'PHASE_SILENT' }`, cannot hear Mafia, and cannot guess or join the HMAC-derived Mafia LiveKit room.
  - When `night` ends (`morning`), Mafia room is deleted server-side via `RoomServiceClient.deleteRoom`.
- **Risks**: Role leak if Mafia mic stayed hot across the `night` -> `morning` transition — eliminated because every phase switch forces `setMicrophoneEnabled(false)` (start muted)!
- **Acceptance Criteria**: 100% private Mafia night voice; zero access or leakage to non-Mafia; total silence during `role_reveal`.

---

### Phase 8 — Dead-Player Voice Chat (Shadow Lounge Isolation)

- **Goal**: Give eliminated players their own persistent, isolated `Shadow Lounge` voice channel across Day and Night phases while strictly preventing them from hearing or speaking to living players.
- **Files to Modify**:
  - `src/server/voiceAccess.ts` & `src/server/appFactory.ts`: Ensure eliminated players receive tokens ONLY for `game:${game.id}:dead` during `night`, `morning`, `discussion`, and `voting` (silent during the 8s `elimination` verdict beat, then reunited in `post_game` on `game_over`).
  - `src/voice/VoiceDrawer.tsx` & `src/voice/VoiceFloatingControl.tsx`: Apply ghostly slate-indigo styling (`Shadow Lounge · Fallen Players Only`) so dead players clearly know they are isolated from the living table.
- **Testing Requirements**:
  - Night kill victim wakes up on `morning` and is routed directly to `Shadow Lounge` (never `Town Square`).
  - Day vote victim is immediately evicted from `Town Square` upon entering `elimination`, and enters `Shadow Lounge` on the next `night` and subsequent Days.
  - Two eliminated players converse freely in `Shadow Lounge` during both Day and Night; living players hear nothing from them, and dead players hear nothing from living players or Mafia.
- **Risks**: Newly dead player retaining cached Day token — prevented by `RoomServiceClient.removeParticipant` + `deleteRoom` + new day epoch room names.
- **Acceptance Criteria**: Strict bidirectional audio isolation between living and dead players across all phases; smooth reunion on `game_over`.

---

### Phase 9 — Authoritative Game Phase Synchronization & Reconnection Resilience

- **Goal**: Guarantee rock-solid synchronization between `MafiaGameEngine` state transitions, WebSocket snapshots, and LiveKit room membership—including rapid phase skips, browser reloads, and temporary network drops.
- **Files to Create**:
  - `src/voice/useVoicePhaseSync.ts`: Dedicated state-reconciliation hook that computes the client's desired `voiceRevision` from `(room?.id, room?.status, room?.voice_epoch, game?.id, game?.day_number, game?.phase, me?.is_alive)` and serializes disconnect -> fetch fresh token -> connect transitions through an async transition queue (preventing overlapping race conditions when phases advance quickly!).
- **Files to Modify**:
  - `src/voice/VoiceProvider.tsx`: Integrate `useVoicePhaseSync` + listen to WS `voice_sync` events as an immediate trigger for revocation/refresh. Handle token expiry refresh seamlessly before the 10-minute JWT TTL if a long lobby/discussion runs over 8 minutes.
  - `src/App.tsx`: Ensure `handleLeaveRoom`, `handleGoogleSignOut`, and `onKicked` invoke `voice.forceDisconnect()` immediately.
- **Testing Requirements**:
  - Rapid phase sequence (`lobby` -> `role_reveal` -> `night` -> `morning` -> `discussion` -> `voting` -> `elimination` -> `night` -> `game_over` -> `playAgain`) leaves zero orphaned LiveKit connections or double-attached `<audio>` elements.
  - Mid-match browser refresh (`F5`) re-authenticates via Firebase Auth, loads active snapshot, and cleanly reconnects to the exact authorized voice channel (starting muted).
  - Simulated offline/online network toggle shows `"Reconnecting voice…"` and automatically re-acquires a fresh token if the previous one expired.
- **Risks**: Stale async `connect()` resolving after phase already moved to `role_reveal` — solved with a monotonically increasing `transitionSeqRef` cancellation token that aborts stale connects immediately.
- **Acceptance Criteria**: Zero stuck connections, zero stale audio streams, seamless recovery from disconnects and reloads.

---

### Phase 10 — Mobile Optimization (iOS Safari, Android Chrome & Responsive HUD)

- **Goal**: Deliver frictionless voice chat on mobile phones without Safari autoplay traps, layout collisions, or audio routing glitches.
- **Files to Modify**:
  - `src/voice/voiceClient.ts`:
    - Explicitly handle Safari/iOS `AudioContext` / HTMLAudioElement autoplay unlock via `room.startAudio()` on first tap + `AudioPlaybackStatusChanged` fallback banner.
    - Configure WebRTC speech constraints (`echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1`) and `AudioPresets.speech` (~20–24 kbps Opus) to minimize mobile battery & cellular data usage.
    - Handle `visibilitychange` (app background/foreground on mobile): gracefully verify track/connection health when returning to tab and re-sync if OS suspended WebRTC.
  - `src/voice/VoiceFloatingControl.tsx` & `src/voice/VoiceDrawer.tsx`:
    - Mobile bottom-sheet drawer (`inset-x-0 bottom-0 rounded-t-2xl max-h-[65dvh]`), minimum `44×44px` touch targets, touch-friendly Hold-to-Talk button when PTT mode is selected, and `env(safe-area-inset-bottom)` padding.
    - Verify zero overlap on `390×844` mobile viewports across Lobby 3D/2D, Night 3D/2D, Morning/Discussion, Voting, and Results screens.
- **Testing Requirements**:
  - Playwright mobile (`390×844`) layout verification across all phases + manual test on real iOS Safari and Android Chrome for mic permission, loudspeaker playback, background/foreground resume, and Push-to-Talk touch handling.
- **Risks**: iOS Safari suspending microphone capture when switching apps — surface a clear `"Tap to Reconnect Mic"` prompt if `LocalTrack.mediaStreamTrack.readyState === 'ended'`.
- **Acceptance Criteria**: Smooth audio, zero overlapping HUD controls, and clear mic/autoplay prompts on iOS Safari and Android Chrome.

---

### Phase 11 — Automated Testing & Security Audit

- **Goal**: Achieve comprehensive automated test coverage across backend access control, security hardening, and frontend voice state transitions before deployment.
- **Files to Create / Extend**:
  - `src/server/voiceAccess.test.ts`: Unit tests for channel matrix, HMAC room opacity, epoch rotation.
  - `src/server/security.test.ts`: Integration tests for `POST /api/rooms/:roomId/voice/token` auth, membership, spoofing rejection, rate limiting, `Permissions-Policy` header, and mock LiveKit `RoomServiceClient` eviction assertions on kill/vote/AFK/kick/leave/startGame.
  - `src/voice/voiceStateMachine.test.ts`: Unit tests for transition queue cancellation, start-muted guarantee, deafen/mute coupling, PTT focus guard, duplicate-tab handling, and `NoirAudioEngine` ducking.
- **Security Audit Checklist**:
  1. Confirm `LIVEKIT_API_SECRET` and `LIVEKIT_API_KEY` never appear in `dist/` frontend bundle (`grep` audit after `npm run build`).
  2. Confirm client cannot join Mafia channel via modified HTTP payload, forged room name, or replayed token from an earlier phase.
  3. Confirm dead players cannot receive Day tokens AND are actively evicted from LiveKit on elimination.
  4. Confirm no `role` or `team` field appears in LiveKit JWT claims, participant metadata, or public voice responses.
  5. Confirm `npm run lint` (`tsc --noEmit`), `npm run build`, and `npx tsx --test` all pass with zero warnings/errors.
- **Acceptance Criteria**: 100% of unit, integration, and security tests pass; zero secrets in frontend build output.

---

### Phase 12 — Vercel & Render Production Deployment

- **Goal**: Deploy backend and frontend cleanly with zero downtime, correct environment variables, CORS/header verification, and live multi-device smoke testing.
- **Backend Deployment (Render — `https://mafia-game-ycqk.onrender.com`)**:
  1. Add Render Environment Variables: `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `LIVEKIT_ROOM_HMAC_SECRET`, `VOICE_CHAT_ENABLED=true`.
  2. Confirm existing `CORS_ORIGINS` / `FRONTEND_URL` includes `https://mafiagame-mu.vercel.app`.
  3. Deploy Render service first so `POST /api/rooms/:roomId/voice/token` and updated `Permissions-Policy` are live before frontend calls them.
  4. Verify `GET https://mafia-game-ycqk.onrender.com/api/health` returns `{ ok: true, voice_enabled: true }`.
- **Frontend Deployment (Vercel — `https://mafiagame-mu.vercel.app/`)**:
  1. Verify `vercel.json` (create if absent) sets `Permissions-Policy: camera=(), microphone=(self), geolocation=()` so Vercel's CDN permits microphone access cleanly.
  2. Confirm `VITE_API_BASE_URL=https://mafia-game-ycqk.onrender.com` and verify **zero** `LIVEKIT_*` vars exist in Vercel project settings.
  3. Deploy Vercel production build (`npm run build`).
  4. Verify HTTPS origin + WebRTC WSS connection to `*.livekit.cloud` (no CSP/mixed-content blocks).
- **Post-Deploy Live Verification**:
  - Run a full 5-player live match (including at least 1 mobile browser + 2 desktop browsers) verifying Lobby voice -> Role Reveal silence -> Night Mafia private voice + Town silence -> Day living voice -> Elimination silence -> Dead Shadow Lounge isolation -> Game Over reunion.
- **Acceptance Criteria**: Production voice chat works end-to-end across Vercel + Render + LiveKit Cloud with zero console errors, zero leaked secrets, and verified isolation.

---

## 8. Complete Verification & Security Testing Matrix

| # | Test Scenario | Automated / Manual | Expected Outcome |
|---|---|---|---|
| 1 | **Lobby Voice Chat** | Automated + Live | All authenticated human players in lobby join `Parlor Lobby`, start muted, can toggle mic/PTT, hear each other, see speaking rings, and adjust volume/deafen. |
| 2 | **Role Reveal Mute** | Automated + Live | On `startGame`, server deletes Lobby LiveKit room; all clients disconnect immediately; `POST /voice/token` returns `{ allowed: false, reason: 'PHASE_SILENT' }`; mic cannot transmit during 15s reveal. |
| 3 | **Night Mafia Private Voice** | Automated + Live | Living Mafia & Godfather receive tokens for the same opaque `night_mafia` room, see only Mafia teammates in Voice Drawer, and speak privately with crimson theme. |
| 4 | **Detective / Doctor / Civilian Denied Mafia Voice** | Automated + Security Audit | Living non-Mafia players receive `{ allowed: false, reason: 'PHASE_SILENT' }` during `night`; forged request bodies (`{ channel: 'mafia' }`) are ignored; they cannot hear Mafia or guess the HMAC room name. |
| 5 | **Day Phase Living Public Voice** | Automated + Live | Living players join `Town Square` at `morning` and remain seamlessly connected through `discussion` and `voting` (starting muted on phase entry); `elimination` silences all living players. |
| 6 | **Dead Players Separated From Living During Day** | Automated + Security Audit | Eliminated players receive tokens for `Shadow Lounge` (`dead`) only; they **cannot hear or speak to** living players in `Town Square`, and do not see living speakers. |
| 7 | **Dead Players Talk to Other Dead Players** | Automated + Live | 2+ eliminated players converse freely in `Shadow Lounge` during both Day and Night phases; living players and Mafia hear zero audio from `Shadow Lounge`. |
| 8 | **Eliminated Player Immediately Loses Day Voice Access** | Automated + Live | When a player dies via night kill, day vote, or 3rd AFK strike, backend calls `RoomServiceClient.removeParticipant()` / `deleteRoom()` and pushes WS `voice_sync`; client immediately drops Day audio and cannot rejoin Day even with a cached/replayed request. |
| 9 | **Microphone Mute/Unmute & Push-to-Talk** | Automated + Live | Mic starts muted on every join & phase switch; clicking mic button toggles transmission; in PTT mode, holding `V` (desktop) or Hold-to-Talk button (mobile) transmits only while held and ignores `V` inside text chat inputs. |
| 10 | **Reconnect, Refresh & Duplicate Tab Handling** | Automated + Live | Network drop displays reconnecting banner and auto-recovers with fresh token; F5 reload rejoins correct channel muted; opening a 2nd tab shows `"Voice active in another tab"` without reconnect oscillation; leaving/kicking/signing out fully releases browser mic hardware. |
| 11 | **Mobile Browser Compatibility** | Playwright (`390×844`) + Device Test | iOS Safari & Android Chrome grant mic permission (`Permissions-Policy: microphone=(self)`), unlock remote audio via `room.startAudio()`, render bottom-sheet drawer cleanly without overlapping 3D/2D docks, and gently duck noir background music during speech. |
