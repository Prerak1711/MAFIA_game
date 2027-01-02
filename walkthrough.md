# Security Summary

**Reviewed Files**: Full codebase (frontend, Express/WebSocket server, game engine, bots, voice service, Firebase config & rules, Supabase migrations, build & hosting config)
**Issues Resolved This Pass**: 10 areas hardened across dependencies, WebSockets, anti-cheat, headers, build, validation, and memory bounds
**Verification**: `100/100` automated tests passed, `tsc --noEmit` passed with zero errors, `vite build` succeeded with `0` source maps and `0` leaked backend secrets in `dist/`.

### Issues Resolved
| Area | File | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|
| Vulnerable WebSocket Library | `package.json`, `bun.lock` | `ws@8.23.2` had two high-severity denial-of-service advisories involving decompression handling and frame parsing. | High | Fixed | Upgraded `ws` to `8.23.4` and disabled WebSocket compression (`perMessageDeflate: false`) on the server. |
| Spoofable Client IP on WebSocket Upgrade | `src/server/appFactory.ts` | WebSocket handshake rate limiting read the leftmost `X-Forwarded-For` address, allowing a caller behind a single proxy to rotate fake headers and bypass the per-IP limit. | High | Fixed | Added `extractTrustedClientIp()` to read the rightmost trusted proxy hop matching Express `trust proxy: 1`. |
| WebSocket Flood, Origin & Resource Caps | `src/server/appFactory.ts` | Missing `Origin` headers were accepted in production, no per-IP or global active socket caps existed, unresponsive sockets were never reaped, slow consumers lacked backpressure protection, and inbound messages had no per-socket throttle. | High | Fixed | Required allowlisted `Origin` on `/ws` in production, added `MAX_TOTAL_SOCKETS` (2,000), `MAX_SOCKETS_PER_IP` (15), `isAlive` heartbeat reaping every 30s, `bufferedAmount` slow-consumer termination (256 KB), and a per-socket message limit (20 messages / 10s, closing with `1008`). |
| Private Room Join Race & Expiration Gap | `src/server/gameEngine.ts` | `joinRoom` did not check room expiration, `active_game_id`, or hold the `joiningRooms` lock with post-leave re-validation like `joinPublicRoom`. | High | Fixed | Mirrored `joinPublicRoom` expiration, active-game, lock, and atomic post-leave re-validation guards inside `joinRoom`. |
| Stale Day/Phase Replay Protection & Chat Throttling | `src/server/validation.ts`, `src/server/gameEngine.ts`, `src/server/rateLimiter.ts`, `src/server/appFactory.ts` | Game action and chat routes lacked optional `expected_day` / `expected_phase` checks to reject delayed replays across rounds, and chat shared the looser general action limit. | High | Fixed | Added `validateExpectedDay`, optional `{ phase, day }` checks on `submitNightAction`, `castVote`, and `sendMessage` (rejecting mismatches with `409 WRONG_PHASE`), and a dedicated `chatMessage` rate-limit policy (8 / 10s / user, 20 / 10s / IP). |
| Production Build & Client Log Privacy | `vite.config.ts`, `src/firebase.ts` | Vite config lacked explicit production settings disabling source maps and stripping `debugger` and debug console calls; `handleFirestoreError` logged user email addresses to the browser console. | Medium | Fixed | Configured `sourcemap: false`, `minify: 'esbuild'`, `cssMinify: true`, `target: 'es2020'`, and production dropping of `debugger` and `console.log`/`debug`/`info`; removed `email` fields from `handleFirestoreError` console output. |
| Custom Domain Origin & Browser Security Headers | `src/server/appFactory.ts`, `vercel.json` | `https://www.mafiag.me` was missing from default allowed origins; API responses lacked strict CSP and `X-Permitted-Cross-Domain-Policies`, production `/api/health` exposed `missing_tables`, static serving lacked `dotfiles: 'ignore'`, and `vercel.json` lacked CSP and `Cross-Origin-Opener-Policy`. | Medium | Fixed | Added `https://www.mafiag.me` to exact allowlisted origins, set `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` on `/api/*`, `X-Permitted-Cross-Domain-Policies: none` globally, `dotfiles: 'ignore'`, redacted `missing_tables` in production `/api/health`, and added CSP + `Cross-Origin-Opener-Policy: same-origin-allow-popups` in `vercel.json` without breaking embedded previews. |
| Invisible Unicode Spoofing & Path Encoding | `src/server/validation.ts`, `src/services/api.ts` | Zero-width and bidirectional override characters were allowed in usernames and chat messages; some client API paths interpolated IDs without `encodeURIComponent`. | Medium | Fixed | Stripped zero-width and bidi override characters in `validateUsernameInput` and `validateChatBodyInput`; wrapped all `roomId`/`gameId` path parameters with `encodeURIComponent`. |
| Unbounded In-Memory Caches & Timers | `src/server/appFactory.ts`, `src/server/gameEngine.ts`, `src/server/botOrchestrator.ts` | `verifiedEmailsByUid`, `persistedMatchIds`, engine rate/join buckets, and bot phase-tracking maps lacked bounding/pruning over long uptimes. | Medium | Fixed | Capped `verifiedEmailsByUid` and `persistedMatchIds` at 5,000 entries, added periodic 60s bucket pruning in `engine.tick()`, and pruned inactive game keys in `bots.tickBots()`. |
| Security Event Observability | `src/server/appFactory.ts` | Rejected CORS preflights, WebSocket auth/origin failures, floods, caps, and phase/day rejections were not logged in a structured format. | Low | Fixed | Added `logSecurityEvent()` emitting sanitized JSON warnings without tokens, secrets, or email addresses. |

### Prior Pass Fixes Still In Place
- `.gitignore` excludes `.env*`, service accounts, private keys, `data/mafia-store.json`, `.playwright-cli/`, and `dist/`.
- Unused reference screenshot with a personal name, temporary browser verification files, local smoke-test data store, and obsolete planning docs remain removed.

### Items Requiring Follow-Up
| Area | File | Status | Note |
|---|---|---|---|
| Firestore Stat Fallback Mode | `src/App.tsx`, `firestore.rules` | Needs Follow-Up | When Supabase is not configured on the backend, match stats fall back to client-side writes to Firestore `leaderboard/{userId}` and `users/{userId}/matchHistory/{matchId}`. Rules bound each increment, but a determined user could still script fake wins in fallback mode. Ensure Supabase is configured in production and consider retiring the Firestore stat-write fallback once active. |
| Dev-Only Linter Dependencies | `package.json`, `bun.lock` | Needs Follow-Up | `bun audit` shows 4 moderate advisories solely in dev-only `eslint` / `@firebase/eslint-plugin-security-rules` transitive dependency chains (`minimatch` and `@isaacs/nonrecursive-glob-match`). These are never bundled or deployed to Render or Vercel. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Backend Secrets Isolation | `src/server/supabaseDb.ts`, `src/server/voiceConfig.ts`, `src/server/firebaseAdmin.ts` | Supabase secret key, LiveKit credentials, and Firebase Admin credentials stay server-only in `process.env`; `dist/` bundle scan found zero secrets and zero `.map` files. |
| Server-Authoritative Roles & Actions | `src/server/gameEngine.ts` | CSPRNG role shuffling and room codes; strict role/phase/alive/host/target verification; `getClientSnapshot` isolates roles, Mafia targets, Mafia chat, Dead chat, and Detective results per verified UID. |
| Voice Chat Isolation | `src/server/voiceAccess.ts`, `src/server/voiceService.ts` | Opaque HMAC-SHA256 LiveKit room names, short-lived 600s tokens, `canPublishData: false`, silent denial for non-Mafia at night, Dead Lounge separation, and automatic eviction on elimination/leave/phase change. |
| Supabase Row Level Security | `supabase/migrations/001_init_mafia_schema.sql` | `FORCE ROW LEVEL SECURITY` on `users`, `matches`, and `match_players`; privileges revoked from `PUBLIC`, `anon`, and `authenticated`; idempotent `record_completed_match` RPC; email omitted from leaderboard queries. |
| Firestore Rules | `firestore.rules` | Default-deny catch-all, owner-only `/users/{userId}` with `list: false`, PII-free `/leaderboard`, immutable match history. |

## PoC Verification

### 1. WebSocket Spoofed Header Rate-Limit Bypass & Production Origin Check
| Field | Value |
|---|---|
| Affected Files | `src/server/appFactory.ts` |
| Test Scenario | Repeated `/ws` handshakes rotating the leftmost `X-Forwarded-For` value while keeping the rightmost proxy hop constant, plus a production handshake omitting `Origin`. |
| Automated Tests | `src/server/security.test.ts` Tests 17, 18, and 19 |

| Step | What Happens | Outcome |
|---|---|---|
| 1 | Client sends `/ws` upgrades with `X-Forwarded-For: 10.0.0.1, 198.51.100.7`, `10.0.0.2, 198.51.100.7`, and `10.0.0.3, 198.51.100.7`. | Server extracts the rightmost hop (`198.51.100.7`); third attempt is rejected with `429`. |
| 2 | Client connects to `/ws` in production mode without an `Origin` header. | Rejected with `403 Forbidden`; `https://www.mafiag.me` succeeds with `101`. |
| 3 | Client floods 25 ping frames on an open WebSocket. | Closed immediately with policy violation code `1008`. |

### 2. Anti-Replay Stale Day/Phase Rejection & Dead Player Isolation
| Field | Value |
|---|---|
| Affected Files | `src/server/gameEngine.ts`, `src/server/validation.ts`, `src/server/appFactory.ts` |
| Test Scenario | Submitting delayed `night-action`, `vote`, and `messages` payloads referencing a stale `expected_day` or `expected_phase`, and attempting actions/chat as an eliminated player. |
| Automated Tests | `src/server/security.test.ts` Tests 15 and 16 |

| Step | What Happens | Outcome |
|---|---|---|
| 1 | Player sends `night-action`, `vote`, or `messages` with mismatched `expected_day` or `expected_phase`. | Rejected with `409 WRONG_PHASE`. |
| 2 | Eliminated Mafia player attempts `night-action`, `mafia` chat, `day` chat, and `vote`. | All blocked with `403` (`NOT_ALIVE` / `INVALID_CHANNEL`); `dead` channel remains accessible. |

### 3. Production Health Redaction, Unicode Spoofing Strip & Chat Rate Limit
| Field | Value |
|---|---|
| Affected Files | `src/server/appFactory.ts`, `src/server/validation.ts`, `src/server/rateLimiter.ts` |
| Test Scenario | Probing `/api/health?check_db=1` in production, sending zero-width/bidi override characters in usernames and chat, and exceeding 8 chat messages in 10 seconds. |
| Automated Tests | `src/server/security.test.ts` Tests 18, 20, and 21 |

| Step | What Happens | Outcome |
|---|---|---|
| 1 | Unauthenticated `GET /api/health?check_db=1` runs in production mode. | Returns strict API CSP, omits `missing_tables` and `database_issue`. |
| 2 | User submits `'A\u202E\u200Blex\uFEFF'` and `'hi\u202E\u200B there\uFEFF'`. | Stored as `'Alex'` and `'hi there'`. |
| 3 | User sends rapid chat messages beyond 8 in 10 seconds. | Blocked with `429 RATE_LIMITED`. |
| 4 | Player attempts `joinRoom` on an expired lobby code. | Rejected with `404 ROOM_NOT_FOUND`. |
