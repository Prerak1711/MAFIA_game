MAFIA — Android Multiplayer Game: Implementation Blueprint
Hand-off document for Codex. Decisions are made; nothing is left open unless marked Later.
How Codex must use this document
• Save it in the repo as docs/BLUEPRINT.md. Give Codex one step of §15 at a time: "Read docs/BLUEPRINT.md and implement ONLY Step N. Stop when its gate passes."
• Verification gate: never start the next step until every check for the current step passes: flutter analyze, flutter test, supabase test db (pgTAP), plus that step's completion criteria.
• SQL and Dart use the exact JSON keys in §6.4. A new key is added to §6.4 first, then to both sides.
• Game rules live only in SQL. If a rule is unclear, Codex asks instead of inventing one.
1. Game Overview
MAFIA is a private-room online social deduction game for 5–15 friends. A host creates a room, friends join with a 6-character code, the server secretly assigns roles, and the group cycles through Night → Morning → Discussion → Voting → Elimination until either the Town or the Mafia wins.
Design pillars: (1) the server is the only source of truth, (2) a player's secret never reaches another player's device, (3) premium cinematic feel (dark charcoal, crimson, gold), (4) a full game works end-to-end before any extra feature is added.
2. Recommended Technology Stack
2.1 Client framework
Criterion
Native Kotlin
Flutter
Unity
Animation/UI polish
Good (Compose)
Excellent, easy custom animation
Overkill for a UI game
Dev speed for a beginner + Codex
Medium
High (hot reload, one language)
Low
App size / performance
Best
Good (~20 MB)
Heavy (~60 MB+)
Realtime SDK support
Good
Good (supabase_flutter)
Weak
iOS later
No
Yes, free
Yes
Decision: Flutter (Dart), Android first. Mafia is a UI/animation game with no 3D or physics, so Unity adds weight for no gain; Flutter beats Kotlin on speed and a free iOS path.
2.2 Backend
Criterion
Firebase
Supabase
Custom WebSocket server
Data model
Firestore (document, weak for relational game state)
Postgres (relational, transactions)
Anything
Secret data protection
Security rules (hard to express per-row secrets)
Row Level Security, expressive and testable
Hand-built
Server-authoritative logic
Cloud Functions
Edge Functions + SQL functions (RPC)
Full control
Realtime
Good
Good (Postgres Changes, Broadcast, Presence)
Best latency, most work
Cost at small scale
Free tier, pay per read (chatty realtime gets costly)
Free tier, flat Pro plan ($25/mo)
VPS ~$5–10/mo plus ops time
Ops burden
None
None
High (scaling, reconnection, deploys)
Decision: Supabase. Mafia turns are slow (seconds, not milliseconds), so Supabase Realtime latency is more than enough. Postgres plus RLS fits the public/secret split perfectly. Game rules run in Postgres RPC functions (atomic, transactional), and timed phase advancement runs on pg_cron. A custom WebSocket server is rejected: it costs weeks of reconnection and scaling work that Supabase gives for free.
2.3 Final stack
• Client: Flutter 3.x, Dart, Riverpod (state), go_router (navigation), freezed + json_serializable (models), flutter_animate + Rive/Lottie (animation), google_fonts.
• Backend: Supabase (Postgres 15, Auth, Realtime, Edge Functions in TypeScript, pg_cron).
• Auth: Supabase Anonymous Sign-In (zero-friction first launch) with an optional upgrade to Google Sign-In to keep stats across devices.
• Notifications: Firebase Cloud Messaging (invites, "your turn"), post-MVP.
• Hosting: Supabase cloud (free tier for development, Pro for launch). CI: GitHub Actions.
• Crash/analytics: Firebase Crashlytics + Analytics (free).
3. Architecture Diagram
┌───────────────────────── Flutter Client (Android) ─────────────────────────┐
│ Screens → Riverpod Controllers → Repositories → Services                 │
│                       ▲ (read-only game state stream)                      │
└────────────┬──────────┴───────────────┬─────────────────────────────────────┘
             │ RPC calls (actions)      │ Realtime subscriptions
             ▼                          ▼
┌──────────────────────────── Supabase ───────────────────────────────────────┐
│ Auth (anon/Google)                                                       │
│ PostgREST RPC  ──►  SQL game functions (validate + mutate, SECURITY DEFINER)│
│ Postgres tables + RLS (public tables vs secret tables)                   │
│ Realtime: Postgres Changes (public state), Broadcast (cosmetic only), Presence     │
│ pg_cron (every 10 s) ──► advance_due_phases()  (timer authority)          │
│ Edge Functions: invite push, cleanup, leaderboard refresh                 │
└─────────────────────────────────────────────────────────────────────────────┘
Golden rule: clients never write to game tables. Every action is an RPC that checks who the caller is, the current phase, role, alive status, and duplicates, then writes. Clients only read what RLS allows.
4. Feature List
MVP (must ship in v1.0)
• Anonymous login, username + avatar selection (12 preset avatars)
• Create room, join by code, share invite link/code via Android share sheet
• Lobby: player list, ready toggles, host kick, host start (5–15 players, all non-host ready)
• Roles: Mafia, Godfather, Detective, Doctor, Civilian
• Full phase loop with server timers, private night actions, day text chat, voting, elimination, win check
• Reconnection, disconnect handling, host migration
• Results screen, game history, basic stats
• Dark premium UI with role reveal and day/night transition animations
• Settings (sound, haptics, language-ready strings)
Post-MVP (v1.1+)
• Bodyguard, Jester, Serial Killer (backend logic designed now, UI later)
• Leaderboard (global and friends), Google Sign-In upgrade
• Push-notification invites, deep links
• Voice chat (e.g. LiveKit), monetization (cosmetic avatars/themes only), custom role presets, spectator mode
5. Game Logic Specification
5.1 Role distribution
Mafia-team size = floor(players / 3). Detective = 1, Doctor = 1 for every game. The Godfather takes one Mafia-team slot only when the team has 2 or more members (6+ players). At 5 players the single Mafia member is a plain Mafia, because a lone Godfather would read as "Not Mafia" to the Detective and make the Detective useless. Remaining players are Civilians.
Players
Mafia team
Of which Godfather
Detective
Doctor
Civilians
5
1
0
1
1
2
6
2
1
1
1
2
7
2
1
1
1
3
8
2
1
1
1
4
9
3
1
1
1
4
10
3
1
1
1
5
11
3
1
1
1
6
12
4
1
1
1
6
13
4
1
1
1
7
14
4
1
1
1
8
15
5
1
1
1
9
Later: advanced roles replace Civilians when the host enables them: Bodyguard (8+ players), Jester (10+), Serial Killer (12+). Max one of each.
Assignment algorithm (server only): inside start_game(), build the role list from the table, shuffle with Postgres random() (seeded by gen_random_uuid() ordering), zip to the players, insert into player_roles. Roles are never sent in any public payload.
5.2 Phases and state machine
lobby → role_reveal (8 s) → night (45 s) → morning (8 s) → discussion (120 s) → voting (45 s) → elimination (8 s) → [win check] → night | game_over
• Durations are defaults, stored per room (host may choose Fast/Normal/Slow presets).
• Each phase has phase_ends_at. Timer authority is the server: pg_cron runs advance_due_phases() every 10 s, and any client may also call advance_phase(room) when its local countdown hits zero. The function is idempotent: it checks now() >= phase_ends_at and the expected current phase, so double calls do nothing.
• Night and voting can end early when all eligible alive players have submitted.
• Phase transitions are the only place state changes; invalid transitions are impossible by construction.
5.3 Night rules
1.  Mafia selection: every alive Mafia-team member submits a target via submit_night_action(kill, target). They chat in a private Mafia channel. Resolution: the target with the most votes wins; ties are broken by the Godfather's choice if he voted, else random among tied targets. No votes means no kill. Mafia may not target Mafia-team members.
2.  Detective investigation: one target per night (not self). Result delivered privately: "Mafia" for plain Mafia, "Not Mafia" for everyone else including the Godfather (Godfather appears innocent).
3.  Doctor protection: one target per night. The Doctor may protect himself once per game, and may not protect the same player on two consecutive nights.
4.  Resolution order (at night end): (a) compute Mafia target, (b) if target equals Doctor's protected player, no one dies, (c) else target dies, (d) detective result is stored for the detective only. Players with a role but no action (or a timeout) simply do nothing.
5.  Dead players cannot act. Everyone's screen shows the same night UI (non-actors see a fake "waiting" interaction) so timing cannot reveal roles.
5.4 Morning, discussion, voting
• Morning: public announcement: who died (and role is revealed on death: configurable, default ON) or "No one died". The announcement never says whether a Doctor save occurred.
• Discussion: all alive players chat (text). Dead players see everything in a separate dead channel but cannot post in the living chat.
• Voting: each alive player casts exactly one vote (a player or "Abstain/Skip"). Votes may be changed until the phase ends, but the row is unique per (game, day, voter) so duplicates are impossible. Votes are hidden until resolution, then the tally is published.
• Elimination: the player with the strict plurality is eliminated. Tie for top (including skip winning or tied) → nobody is eliminated (simple, fast, avoids extra tie rounds). Eliminated player's role is revealed.
5.5 Win conditions (checked after every night resolution and every elimination)
• Town wins when all Mafia-team members are dead.
• Mafia wins when alive Mafia-team count ≥ alive non-Mafia count.
• Later: Jester wins instantly if voted out; Serial Killer wins as last player standing or when only he and one other remain.
5.6 Disconnect, timeout, host rules
• Presence: Supabase Presence plus a last_seen heartbeat (every 10 s via RPC). A player is disconnected after 20 s without heartbeat.
• Disconnected during night/vote: no action is recorded (missing action = no action, missing vote = abstain). The game never waits indefinitely: timers run regardless.
• Reconnect: on app start the client calls get_my_active_game(), resubscribes, and fetches current state plus the player's own secrets, and is dropped back into the right screen.
• AFK: 2 consecutive phases with no action marks a player afk (shown with a badge); 3 phases → auto-forfeited (counted as dead, role revealed). Prevents the game from stalling.
• Host disconnect: after 30 s the oldest connected player becomes host (host_user_id changes; a public event is broadcast). During a game the host only has pause-less controls (kick is disabled mid-game).
• Game abort: if fewer than 3 connected players remain for 120 s, the game ends as abandoned and is not counted in stats.
• Lobby cleanup: rooms idle >30 min in lobby, or finished >1 h, are deleted by a scheduled job.
5.7 Anti-cheat
• Every RPC verifies auth.uid(), room membership, current phase, and alive status; wrong-phase calls return a typed error.
• Secret tables have RLS with no direct writes; reads are limited as in §6.
• Public tables never contain role information until a role is revealed by death or game end.
• Rate limit: max 10 RPC calls/10 s per user (enforced in RPC with a small counter table).
• Room code is 6 chars from an unambiguous alphabet (no 0/O/1/I), 10 failed join attempts per minute per user triggers a temporary block.
6. Database Schema (Postgres)
6.1 PUBLIC tables (readable by room members through RLS)
Table
Key columns
profiles
id (= auth user id), username, avatar_id, created_at
rooms
id, code (unique), host_user_id, status (lobby/playing/finished), settings (jsonb: min/max, durations, roleReveal, enabled advanced roles), created_at
room_members
room_id, user_id, is_ready, is_connected, last_seen, joined_at (PK room_id+user_id)
games
id, room_id, phase, phase_ends_at, day_number, status, winner (town/mafia/null), started_at, ended_at
game_players
game_id, user_id, seat, is_alive, afk_count, revealed_role (null until death/end), died_on_day
game_events
id, game_id, day, type (night_result, elimination, vote_tally, host_change, etc.), payload (jsonb, public-safe), created_at
chat_messages
id, game_id, channel (day/mafia/dead), sender_id, body, created_at — RLS: day = alive members, mafia = alive Mafia-team members, dead = dead members; everything readable after game end
6.2 SECRET tables (no client write; limited read)
Table
Key columns
Who can SELECT
player_roles
game_id, user_id, role, team
Own row only; Mafia-team members can also read other Mafia-team rows; everyone after games.status='finished'
night_actions
game_id, day, actor_id, action (kill/investigate/protect), target_id, created_at
Nobody (server functions only). Unique per (game, day, actor)
votes
game_id, day, voter_id, target_id (null = abstain)
Nobody until resolved; tally goes to game_events
private_results
game_id, day, user_id, kind (investigation), payload
Own rows only
doctor_state
game_id, doctor_id, self_protect_used, last_protected_id
Nobody
6.3 Meta / history tables
Table
Columns
game_history
game_id, user_id, role, survived, won, days_played (written at game end; readable by owner)
player_stats
user_id, games_played, wins, wins_as_mafia, wins_as_town, kills, correct_votes
leaderboard (materialized view)
user_id, username, wins, win_rate, rank — refreshed every 10 min
All tables have RLS enabled. Default policy is deny; each policy is documented in the migration file and covered by an automated RLS test.
6.4 JSON contracts (exact keys)
All keys are snake_case in SQL and Dart (json_serializable with fieldRename: snake). RPCs reject unknown keys. Enums: roles mafia, godfather, detective, doctor, civilian (later bodyguard, jester, serial_killer); phases lobby, role_reveal, night, morning, discussion, voting, elimination, game_over. Durations are in seconds.
rooms.settings
{
  "timer_preset": "normal",
  "durations": {"role_reveal": 8, "night": 45, "morning": 8, "discussion": 120, "voting": 45, "elimination": 8},
  "reveal_role_on_death": true,
  "enabled_roles": {"bodyguard": false, "jester": false, "serial_killer": false}
}
Presets: fast (night 30, discussion 75, voting 30), normal (as above), slow (night 60, discussion 180, voting 60). The preset fills durations; the host cannot set arbitrary values.
game_events.payload by type (public-safe only):
// night_result
{"died_user_id": "<uuid>|null", "revealed_role": "<role>|null"}
// vote_tally
{"tally": [{"target_user_id": "<uuid>|null", "count": 3}], "outcome": "eliminated|tie|skipped"}
// elimination
{"eliminated_user_id": "<uuid>|null", "revealed_role": "<role>|null", "reason": "vote|afk_forfeit|none"}
// host_change
{"old_host_id": "<uuid>", "new_host_id": "<uuid>"}
// player_afk
{"user_id": "<uuid>", "afk_count": 2}
// game_over
{"winner": "town|mafia", "roles": [{"user_id": "<uuid>", "role": "<role>"}]}
In vote_tally, target_user_id: null means Skip.
private_results.payload (kind = investigation):
{"target_user_id": "<uuid>", "result": "mafia|not_mafia"}
7. API and Real-Time Event Specification
7.1 RPC functions (client → server, all idempotent where possible)
RPC
Purpose
Key validations
create_room(settings)
New room + code, caller becomes host
user not in an active room
join_room(code)
Join lobby
room in lobby, not full (<15), not already in
leave_room(room_id)
Leave; triggers host migration if host

set_ready(room_id, bool)
Ready toggle
in lobby
kick_member(room_id, user_id)
Host only
lobby only
update_room_settings(room_id, settings)
Host only
lobby only
start_game(room_id)
Assign roles, create game
host, 5–15 players, all ready
heartbeat(room_id)
Presence

submit_night_action(game_id, action, target_id)
Mafia/Detective/Doctor
phase=night, alive, role matches, target rules
cast_vote(game_id, target_id | null)
Daytime vote
phase=voting, alive, target alive
send_message(game_id, channel, body)
Chat
channel eligibility, 300 char max, rate limited
advance_phase(game_id)
Timer fallback
deadline passed, idempotent
get_my_active_game()
Reconnection bootstrap

get_my_role(game_id)
Own role + teammates

7.2 Realtime subscriptions (server → client)
• Postgres Changes on rooms, room_members, games, game_players, game_events, private_results (own rows), and chat_messages (RLS limits each player to the channels they may read), filtered by room_id/game_id.
• Broadcast channel room:{id} for cosmetic public events only (typing, emoji reactions). Chat never uses Broadcast, because Broadcast has no per-row security and would leak Mafia and dead-channel messages.
• Presence channel room:{id} for online/offline dots.
• Client reacts to the games.phase change as the single trigger for navigation (Role reveal, Night, etc.).
7.3 Typed error codes
NOT_IN_ROOM, WRONG_PHASE, NOT_ALIVE, INVALID_TARGET, ALREADY_SUBMITTED, ROOM_FULL, ROOM_NOT_FOUND, NOT_HOST, RATE_LIMITED. The client maps each to a localized message.
8. UI Design System and Screen Specification
8.1 Design system
Token
Value
Background
#0E0E11 (near-black), surface #17171C, elevated #1F1F26
Primary (crimson)
#B3122B, bright #E0243F, dark #7A0C1E
Accent (gold)
#D4AF37, soft gold #F1D98C
Text
primary #F2F2F2, secondary #A0A0AB, disabled #5A5A66
Status
alive #3FB950, dead #6B6B75, warning #E3A008, error #F85149
Night / Day themes
Night: deep navy-black overlay with moon glow; Day: warm amber-tinted charcoal with sun glow
Typography: headings Cinzel (elegant serif), body/UI Inter, numbers (timers) Oswald. Scale: 32/24/20/16/14/12.
Components:
• Buttons: Primary (crimson fill, gold 1 px border, 14 px radius, press scale 0.97 + haptic), Secondary (outlined gold), Danger, Ghost. 52 dp minimum height.
• Cards: surface color, 16 px radius, subtle inner border, soft crimson glow on selected state.
• Player avatar: circular, 12 preset illustrated avatars, gold ring for host, grey desaturation + diagonal slash for dead, green dot for online.
• Animations: role reveal (card flip with smoke + gold shimmer, 2.5 s), day/night transition (sky gradient crossfade + moon/sun slide, 1.5 s), death (avatar shatter to ash), vote (selected card pulses; vote tally bars fill in sequentially), phase timer ring.
• Navigation: bottom nav on Home (Home, Leaderboard, Profile, Settings); in-game full-screen routes driven by game phase (no back button).
• Loading states: crimson shimmer skeletons, "Shuffling the deck…" themed splash for starting a game.
• Error states: inline toast for recoverable errors, full-screen retry card for connection loss with auto-reconnect indicator.
8.2 Screens
#
Screen
Content and behavior
1
Splash
Logo reveal, session restore, routes to Onboarding/Home or into an active game
2
Onboarding
3 swipe cards (rules summary), name + avatar picker
3
Home
Create Room, Join Room, quick rules, recent game
4
Create Room
Settings: timers preset, role reveal on death toggle; creates room
5
Join Room
6-box code input, paste support, error states
6
Lobby
Room code (tap to copy/share), player grid with ready ticks, host crown, kick, Start button with count rule text
7
Role Reveal
Dark screen, tap-and-hold to reveal role card; shows teammates for Mafia; role description
8
Night
Moon theme; role-specific action grid; Mafia chat panel; timer ring; non-actors see calm waiting UI
9
Morning/Discussion
Announcement banner, alive list, day chat, timer, quick-accusation emojis
10
Voting
Grid of alive players, one-tap vote + confirm, Skip option, live "X of Y voted" count (no names)
11
Elimination
Dramatic vote tally, eliminated avatar ash animation, role reveal
12
Results
Winner banner, all roles revealed, timeline of events, stats, Play Again (returns to same lobby)
13
Profile
Username/avatar edit, stats, history list
14
Leaderboard
Top 50 + own rank (post-MVP data, MVP screen stub)
15
Settings
Sound, music, haptics, notifications, account, about
9. Folder Structure
mafia_app/
├─ lib/
│  ├─ main.dart, app.dart               # bootstrap, theme, router
│  ├─ core/
│  │  ├─ theme/        (colors.dart, typography.dart, app_theme.dart)
│  │  ├─ constants/    (game_constants.dart, durations.dart)
│  │  ├─ utils/        (code_formatter.dart, haptics.dart)
│  │  └─ errors/       (app_error.dart, error_mapper.dart)
│  ├─ models/          (profile, room, room_member, game, game_player, role, game_event, chat_message)
│  ├─ services/
│  │  ├─ supabase_client.dart
│  │  ├─ auth_service.dart
│  │  ├─ realtime_service.dart
│  │  ├─ audio_service.dart
│  │  └─ notification_service.dart
│  ├─ repositories/    (auth_repo, profile_repo, room_repo, game_repo, chat_repo, stats_repo)
│  ├─ state/           (Riverpod providers: session, room, game, my_role, chat, settings)
│  ├─ game_engine/     # CLIENT-SIDE ONLY: phase→screen mapping, countdown, UI helpers (NO rules)
│  ├─ features/
│  │  ├─ splash/ onboarding/ home/ room/ lobby/ role_reveal/ night/ discussion/
│  │  ├─ voting/ elimination/ results/ profile/ leaderboard/ settings/
│  │  └─ (each: screen files + feature widgets)
│  ├─ components/      (primary_button, player_avatar, player_card, timer_ring, role_card, chat_panel, error_view)
│  └─ animations/      (role_flip, day_night_transition, ash_dissolve, vote_bars)
├─ assets/             (images/avatars, rive/, lottie/, audio/, fonts/)
├─ test/               (unit/, widget/, golden/)
├─ integration_test/   (multiplayer flows)
├─ supabase/
│  ├─ migrations/      (0001_schema.sql, 0002_rls.sql, 0003_game_functions.sql, 0004_cron.sql ...)
│  ├─ functions/       (send-invite-push/, cleanup/, refresh-leaderboard/)
│  ├─ tests/           (pgTAP: rls_test.sql, role_assignment_test.sql, night_resolution_test.sql, win_conditions_test.sql)
│  └─ seed.sql
├─ scripts/            (bot_simulator.ts — fake players for load/integration tests)
├─ .github/workflows/  (ci.yml: analyze, test, build apk)
└─ docs/               (this blueprint, game_rules.md)
Rule: game_engine/ on the client must never decide outcomes; all rules live in supabase/migrations/*_game_functions.sql.
10. Development Roadmap
Each phase lists: objective, features, dependencies, modules, tasks, tests, completion criteria. Phases are strictly sequential.
Phase 1 — Project setup and UI foundation (3–4 days)
• Objective: runnable app shell with the full design system.
• Dependencies: none. Modules: core/theme, components, router, 15 screen stubs.
• Tasks: create Flutter project, add packages, set up Supabase project (dev), env config, GitHub repo + CI, implement theme, buttons, cards, avatars, bottom nav, and empty screens with mock data.
• Tests: golden tests for components. Done when: app navigates through all stub screens on a real phone.
Phase 2 — Authentication and profiles (2–3 days)
• Features: anonymous sign-in, profile creation (username/avatar), session restore.
• Modules: auth_service, auth_repo, profile_repo, profiles table + RLS.
• Tests: profile RLS (can't edit others), username validation. Done when: kill/reopen app keeps identity; two phones have distinct profiles.
Phase 3 — Room creation and joining (3–4 days)
• Features: create_room, join_room, leave_room, set_ready, kick_member, lobby UI, share sheet.
• Modules: rooms, room_members, room_repo, lobby feature.
• Tests: pgTAP for full room, duplicate join, wrong code, rate limit. Done when: 3 devices can join one room and see each other.
Phase 4 — Multiplayer synchronization (3–4 days)
• Features: Realtime subscriptions, presence, heartbeat, reconnection bootstrap, host migration.
• Modules: realtime_service, providers, get_my_active_game.
• Tests: kill app mid-lobby and rejoin; airplane mode toggle; host leaves. Done when: lobby survives disconnects and host handoff works.
Phase 5 — Role assignment (3 days)
• Features: start_game, role table, secret player_roles + RLS, role reveal screen.
• Tests: distribution for every N from 5 to 15; RLS proves a player cannot read others' roles; Mafia see teammates only. Done when: 5 bot/real players each see only their own role.
Phase 6 — Night and day mechanics (5–6 days)
• Features: phase state machine, advance_due_phases cron, night actions, resolution order, morning announcement, day chat, Mafia chat, dead channel.
• Tests: every resolution case (save, no-save, tie, no-vote, detective vs Godfather, doctor restrictions). Done when: a full night→morning→discussion cycle runs by timers alone.
Phase 7 — Voting and win conditions (3–4 days)
• Features: cast_vote, tally, tie rule, elimination, win checks, results screen, game_history and stats writes.
• Tests: tie/skip cases, win-check boundary (mafia = town), duplicate vote prevention. Done when: a complete game from lobby to results works with 5 and 10 bots + real devices.
Phase 8 — Animations and UI polish (5–7 days)
• Features: role flip, day/night transition, ash dissolve, vote bars, sounds, haptics, empty/error/loading states.
• Tests: performance profile on a low-end device (60 fps target). Done when: all transitions are in place and feel cinematic.
Phase 9 — Testing and security (5 days)
• Full RLS audit, RPC fuzzing, rate limits, cheat attempts via REST with a stolen JWT, network failure matrix, device matrix. Done when: every test in §11 passes and no secret leaks in any API response.
Phase 10 — Android APK generation (2 days)
• Release build config, app signing, ProGuard/R8, app icon/splash, flutter build apk --release and appbundle. Done when: signed release AAB installs and plays a full game.
Phase 11 — Google Play release preparation (4–5 days)
• Play Console account, store listing, screenshots, feature graphic, privacy policy, data-safety form, content rating, closed testing (12 testers for 14 days if a new personal account), staged production rollout.
11. Testing Strategy
• Unit tests (Dart): models, error mapper, countdown logic, phase-to-route mapping.
• Game logic tests (pgTAP/SQL): role distribution 5–15, night resolution matrix (kill/save/tie/no-vote/self-protect rules), detective results, voting ties, win conditions, AFK rules. Aim for 100% of rule branches.
• Multiplayer integration tests: scripts/bot_simulator.ts spawns up to 15 authenticated bot players through the real API and plays complete scripted games; assert final winner and event log.
• Network failure tests: airplane mode mid-night, drop during vote, app killed and reopened, slow 3G throttling, host disconnect, simultaneous reconnect of many players.
• Security tests: try reading player_roles, night_actions, votes as another user; call RPCs in wrong phase; vote twice; vote as dead player; target dead/self; spam RPCs; guess room codes; modify rooms directly. All must fail.
• Android device testing: Android 8–15, small (5") and large screens, low-end device (3 GB RAM), notches, dark/light system setting, background/foreground cycles.
• Performance: cold start <2.5 s, 60 fps animations, memory <300 MB, Realtime payloads <2 KB, battery check on a 30-minute game.
12. Deployment Plan
1.  Environments: dev and prod Supabase projects; migrations applied by supabase db push in CI.
2.  CI/CD: GitHub Actions: flutter analyze, tests, pgTAP, build debug APK per PR; tag builds produce signed AAB.
3.  Release path: internal testing → closed testing → production staged rollout (10% → 50% → 100%).
4.  Monitoring: Crashlytics, Supabase logs, a simple admin SQL dashboard (active rooms, game completion rate).
5.  Backups: Supabase daily backups (Pro).
13. Estimated Development Complexity
Area
Complexity
Notes
UI + design system
Medium
Lots of screens, standard Flutter
Game rules in SQL
Medium-High
Core challenge; heavy testing needed
Realtime/reconnection
Medium-High
Most bug-prone part
Animations
Medium
Time sink, but isolated
Security/RLS
Medium
Must be tested, not assumed
Release
Low-Medium
Mostly paperwork
Total: ~40–50 working days for one developer with Codex (MVP); roughly 8–10 weeks part-time.
14. Risks and Mitigation
Risk
Mitigation
Secret role leakage through RLS mistake
pgTAP RLS tests per table; CI fails on any exposure; no role data in public tables
Timers drift/desync
Server phase_ends_at is the only clock; clients show countdown from server time offset
Game stalls on AFK/disconnects
Timers never wait; AFK escalation; abandoned-game cleanup
Realtime messages missed on reconnect
On every reconnect refetch full snapshot, don't rely on missed events
Cron granularity delays phase change
10 s cron plus client-triggered advance_phase fallback
Race conditions on simultaneous actions
Transactional RPCs with FOR UPDATE row locks on the game row
Supabase free-tier limits
Upgrade to Pro before launch; keep payloads small
Scope creep (voice, roles, monetization)
Hard MVP boundary in §4; extras only after v1.0 playtests
Play Store rejection (new account testing rule)
Start closed testing early, complete data-safety/privacy forms
Chat abuse/toxicity
Message length/rate limits, report button, profanity filter (post-MVP: moderation)
15. Exact Implementation Order
Codex should follow this order and not skip ahead; each step ends with something runnable.
1.  Create Flutter project, folder skeleton from §9, add dependencies, git + CI.
2.  Implement theme tokens, fonts, buttons, cards, avatar, timer ring components.
3.  Add go_router with all 15 stub screens and a debug launcher.
4.  Create Supabase dev project, supabase init, write migration 0001_schema.sql (all tables from §6) and 0002_rls.sql.
5.  Add pgTAP RLS tests; get them passing before any client code touches the DB.
6.  Implement anonymous auth + profile creation + session restore (Phase 2).
7.  Write create_room, join_room, leave_room, set_ready, kick_member; build Home, Create, Join, Lobby screens (Phase 3).
8.  Add Realtime, Presence, heartbeat, host migration, get_my_active_game (Phase 4).
9.  Write start_game with role assignment + tests for N = 5…15; build Role Reveal screen (Phase 5).
10.  Write phase state machine + advance_due_phases + pg_cron; build Night screen with the three action types and Mafia chat (Phase 6).
11.  Night resolution, Morning announcement, Discussion screen with chat and dead channel.
12.  cast_vote, tally, tie logic, elimination, win checks; Voting, Elimination, Results screens (Phase 7).
13.  History/stats writes; Profile screen.
14.  Bot simulator; run full games with 5, 8, 12, 15 bots; fix everything it finds.
15.  Animations, sound, haptics, empty/error states (Phase 8).
16.  Full security + network-failure + device testing (Phase 9).
17.  Release build, signing, internal test track (Phase 10).
18.  Store listing, privacy policy, closed test, production rollout (Phase 11).
19.  Post-MVP: leaderboard, Google Sign-In, push invites, Bodyguard/Jester/Serial Killer, voice chat, cosmetic monetization.
