# MAFIA Firestore Security Specification (Phase 0)

## 1. Data Invariants & Relationship Mapping
1. **Master Source of Truth**: `/users/{userId}` is the root identity document for every authenticated player. PII (`email`) exists exclusively inside `/users/{userId}` and is strictly owner-only (`request.auth.uid == userId`).
2. **Public/Private Split (PII Isolation)**: `/leaderboard/{userId}` stores only public, PII-free career statistics (`username`, `avatarId`, `gamesPlayed`, `wins`, etc.) with `isPublic == true`. It can only be created atomically alongside or after `/users/{userId}` exists (`existsAfter`).
3. **Subcollection Master Gate**: `/users/{userId}/matchHistory/{matchId}` requires the parent `/users/{userId}` document to exist and belong to `request.auth.uid`.
4. **Terminal State Locking**: Completed match records (`status == 'completed'`) are immutable; updates and deletes are strictly forbidden.
5. **Verified Users & Server Timestamps**: Every write requires `request.auth != null && request.auth.token.email_verified == true`, exact key allowlists (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly()` on action-based updates), `isValidId()` on single-doc path params, and `request.time` for `createdAt` / `updatedAt`.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return PERMISSION_DENIED)

1. **Identity Spoofing on User Create**: Authenticated user `alice` tries to create `/users/bob` with `uid: "bob"`.
2. **Email Spoofing / Unverified Token**: User with `email_verified: false` tries to create `/users/alice` or update `/leaderboard/alice`.
3. **PII Blanket Read Attack**: Authenticated user `bob` attempts `get` on `/users/alice` (contains `email`).
4. **User Collection Enumeration (`list`)**: Authenticated user `bob` attempts `list` on `/users`.
5. **Shadow / Ghost Field Injection**: User `alice` sends extra ghost field `isAdmin: true` on `/users/alice` create or update.
6. **Immutable Timestamp Tampering**: User `alice` attempts to modify `createdAt` or `uid` when updating `/users/alice`.
7. **Client-Spoofed Server Timestamp**: User `alice` sends a backdated timestamp instead of `request.time` for `updatedAt`.
8. **Path ID Poisoning**: User `alice` tries to create `/users/alice/matchHistory/<200-char-invalid-id!@#>` to abuse storage/IDs.
9. **Value Poisoning on Whitelisted Key**: User `alice` updates `username` on `/leaderboard/alice` with a 500-character string or integer instead of a 2–20 char string.
10. **Orphaned Leaderboard Write**: User `alice` attempts to create `/leaderboard/alice` when `/users/alice` does not exist in the database or batch.
11. **Terminal State Violation (Match History Tampering)**: User `alice` attempts to update `won: false -> true` on an existing `/users/alice/matchHistory/{matchId}` document.
12. **Unscoped List Query Scraping**: User `bob` attempts to `list` `/leaderboard` without filtering `isPublic == true`, or attempts to `list` `/users/alice/matchHistory` as `bob`.
