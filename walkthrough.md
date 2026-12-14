# Security Summary

**Reviewed Files**: 74 (source, server, frontend, Firebase rules, Supabase migrations, config, assets, and docs)
**Issues Resolved**: 6

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Missing Repository Exclusions | `.gitignore` | — | No `.gitignore` existed at the repository root, leaving local `.env` files, service account JSON files, private keys, runtime data, and build/temp artifacts unprotected against accidental commits. | High | Fixed | Created `.gitignore` covering `.env*` (keeping `!.env.example`), Firebase service accounts, private keys, `node_modules/`, `dist/`, `data/mafia-store.json`, `.playwright-cli/`, logs, IDE, and OS files. |
| Public Health Endpoint Rate Limiting & Detail Exposure | `src/server/appFactory.ts` | 635 | `GET /api/health` lacked rate limiting on `?check_db=1` and returned raw `database_issue` strings in production responses. | Medium | Fixed | Added `publicRead` sliding-window rate limiting to `/api/health` and suppressed raw `database_issue` diagnostics in production while keeping structured server-side logging intact. |
| Unused Public Screenshot with Personal Name | `public/assets/aistudio/Mafia-Themed_Alias___Portrait_Settings_a1cb8b18.png` | — | Unused reference UI screenshot inside `public/` (copied into production `dist/` builds) contained a personal full name in the mockup input field. | Medium | Fixed | Deleted the unused reference image and removed the empty `public/assets/aistudio/` folder; only the 12 cropped character portraits remain in `public/assets/avatars/`. |
| Temporary Browser Verification Artifacts | `.playwright-cli/*` | — | Temporary screenshots and logs from local browser verification remained in the workspace. | Medium | Fixed | Removed `.playwright-cli/` and added `.playwright-cli/` to `.gitignore`. |
| Runtime Test Data Store | `data/mafia-store.json` | — | Local runtime fallback store containing smoke-test user records (`render-smoke-user-1`, `tsx-render-test-user`) was present in the repository tree. | Medium | Fixed | Deleted `data/mafia-store.json` (auto-recreated cleanly on demand by `src/server/store.ts`) and excluded it in `.gitignore`. |
| Obsolete Internal Planning Docs | `docs/BLUEPRINT.md`, `night_phase_implementation_plan.md`, `role_reveal_implementation_plan.md`, `voice_chat_implementation_plan.md` | — | Obsolete hand-off blueprint and internal planning docs were sitting in the public repository root. | Low | Fixed | Removed all four unnecessary internal planning documents while preserving required config, rules, SQL migrations, and tests. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Backend Secrets Isolation | `src/server/supabaseDb.ts`, `src/server/voiceConfig.ts`, `src/server/firebaseAdmin.ts` | Supabase secret key (`SUPABASE_SECRET_KEY`), LiveKit API credentials (`LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `LIVEKIT_ROOM_HMAC_SECRET`), and Firebase Admin service account credentials are read exclusively from server-side `process.env` and never enter the frontend bundle (`dist/` verified clean). |
| Frontend Environment Variables | `src/services/api.ts`, `.env.example` | Only `VITE_API_BASE_URL` (the public Render API URL) is exposed to the client. `.env.example` contains empty placeholders for all privileged credentials. |
| Authentication & WebSocket Isolation | `src/server/authMiddleware.ts`, `src/server/appFactory.ts` | Protected HTTP routes require verified Firebase ID tokens via `Authorization: Bearer`; WebSocket upgrades validate `Origin`, IP/UID rate limits, and Firebase ID tokens via subprotocol/header before upgrading. |
| Secret Game State Isolation | `src/server/gameEngine.ts` | `getClientSnapshot` filters roles, Mafia teammates, Mafia night targets, Mafia chat, Dead chat, and Detective results strictly per verified player UID. |
| Firestore Rules & PII Isolation | `firestore.rules` | Default-deny catch-all; private `email` lives exclusively under `/users/{userId}` with owner-only `get` and `list: false`; `/leaderboard/{userId}` is strictly PII-free with bounded monotonic stat checks; ESLint security-rules audit passes with zero errors. |
| Supabase Row Level Security | `supabase/migrations/001_init_mafia_schema.sql` | `FORCE ROW LEVEL SECURITY` enabled on `users`, `matches`, and `match_players`; all privileges revoked from `PUBLIC`, `anon`, and `authenticated`; leaderboard queries exclude the `email` column. |
| Dependency Security | `bun.lock`, `package.json` | `bun audit` checked 575 packages with zero known vulnerabilities. |

## PoC Verification

### Public Health Endpoint Database Probe Throttling & Redaction

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unthrottled Database Probe & Internal Error Detail Exposure |
| Impact | Medium |
| Affected File | `src/server/appFactory.ts:635-652` |
| Test Scenario | Repeated unauthenticated `GET /api/health?check_db=1` requests against a production server where the database probe returns an internal PostgreSQL error string. |

#### How It Was Fixed
Attached `rateLimiter.middleware('publicRead')` to `GET /api/health` and gated `database_issue` behind `!isProduction` so raw database diagnostic strings remain server-side in production.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Unauthenticated `GET /api/health?check_db=1` arrives at `src/server/appFactory.ts:635`. | Passes through `rateLimiter.middleware('publicRead')`. |
| 2 | Requests exceeding the per-IP sliding-window threshold are intercepted by `src/server/rateLimiter.ts`. | Blocked with `429 RATE_LIMITED` and `Retry-After` header before touching Supabase. |
| 3 | Within rate limit in production (`isProduction === true`), `refreshDbHealth(true)` logs internal details server-side, and the JSON response omits `database_issue` at `src/server/appFactory.ts:648`. | **Handled Safely** — monitoring booleans (`ok`, `database_configured`, `database_connected`, `database_schema_ready`) work without leaking raw database error text. |

#### Conclusion
**Fix Verified** — Public health monitoring stays functional while blocking unthrottled live DB probing and preventing raw database error strings from leaking in production responses.
