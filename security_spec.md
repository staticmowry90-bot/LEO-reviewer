# L.E.O reviewer Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict Tenant Ownership**: All synced collections live under `/users/{userId}/...`. A user may only read, list, create, update, or delete records where `userId == request.auth.uid` and `ownerId == request.auth.uid`.
2. **Email Verification Gate**: All writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **Path ID Hardening**: Every document ID path variable (`userId`, `deviceId`, `dossierId`, `incidentDocId`, `linkDocId`, `reportId`, `recordId`) on single-doc operations must match `^[a-zA-Z0-9_\-]+$` and be `<= 128` chars.
4. **HTTPS Citation Enforcement**: All dossier, incident, source-link, and ICE misconduct `sourceUrl`/`url` fields must match `^https://.+` and be `<= 1000` chars.
5. **Temporal Integrity**: `createdAt` must equal `request.time` on creation and remain immutable on update; `updatedAt` / `lastSyncedAt` must equal `request.time` on update.
6. **Zero Shadow Fields**: Every create enforces `keys().hasAll(...) && keys().hasOnly(...)`; every update enforces action-specific `incoming().diff(existing()).affectedKeys().hasOnly(...)` wrapped by the full `isValid[Entity](incoming())` blueprint helper.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Cross-Tenant Read**: User B attempts `get` on `/users/userA/dossiers/d1` or `/users/userA/iceMisconduct/m1`.
2. **Unverified Email Write**: Authenticated user with `email_verified: false` creates `/users/uid/devices/dev1`.
3. **Owner Spoofing**: User A creates `/users/userA/dossiers/d1` or `/users/userA/iceMisconduct/m1` with `ownerId: "userB"`.
4. **Shadow Ghost Field Injection**: User A creates dossier or ICE misconduct record with extra field `isAdmin: true`.
5. **Non-HTTPS Citation URL**: User A creates dossier or ICE misconduct record with `sourceUrl: "javascript:alert(1)"` or `"http://example.com"`.
6. **ID Poisoning Attack**: User A attempts create at `/users/userA/dossiers/${'a'.repeat(200)}`.
7. **Client Timestamp Forgery**: User A creates dossier or ICE misconduct record with backdated `createdAt` instead of `request.time`.
8. **Immutable Field Mutation**: User A updates dossier attempting to alter `ownerId` or `createdAt`.
9. **Value Poisoning on Update**: User A updates `destination` on dossier to invalid string `"published_global"`.
10. **String Oversize DoS**: User A submits `incidentSummary` or ICE misconduct `summary` of length `5000` (limit `2000`).
11. **Invalid Enum Injection**: User A creates ICE report with `type: "UnlistedEvent"` or ICE misconduct record with invalid `division`/`category`.
12. **Unscoped Collection Scraping**: User B attempts `list` on `/users/userA/iceReports` or `/users/userA/iceMisconduct`.
