# ClipPulse Security Specification (Payload-First TDD)

## 1. Data Invariants
- Every document under `/users/{userId}/projects/{projectId}`, `/users/{userId}/clips/{clipId}`, `/users/{userId}/publishQueue/{jobId}`, and `/users/{userId}/settings/{settingId}` belongs strictly to the authenticated, email-verified user whose `request.auth.uid == userId` and `data.ownerId == request.auth.uid`.
- No user can read, list, create, update, or delete another user's projects, clips, publish jobs, or automation settings.
- Document IDs must match `^[a-zA-Z0-9_\-]+$` with max length 128 on single-document operations (`get`, `create`, `update`, `delete`).
- All strings and arrays have strict upper size limits synchronized with `firebase-blueprint.json`.
- `createdAt` and `ownerId` are immutable once created; timestamps must match `request.time`.
- `PublishJob` documents cannot be mutated once `status == 'published'` (terminal state lock).

## 2. Adversarial Payloads Tested ("Dirty Dozen")
1. **Cross-tenant read**: Authenticated User B attempts `get` on `/users/userA/projects/proj_1` -> DENIED.
2. **Cross-tenant list**: Authenticated User B attempts `list` on `/users/userA/clips` -> DENIED.
3. **Unverified email write**: Authenticated user with `email_verified: false` creates a project -> DENIED.
4. **Identity spoofing**: User A creates `/users/userA/projects/proj_1` with `ownerId: "userB"` -> DENIED.
5. **Shadow field injection**: User A creates a project with extra field `isAdmin: true` -> DENIED (`hasOnly` rejects).
6. **ID poisoning**: User A creates `/users/userA/projects/invalid$id!with/spaces` -> DENIED (`isValidId` rejects).
7. **Payload bloat / DoW**: User A writes a 10KB string into `title` (max 240) -> DENIED.
8. **Unbounded array injection**: User A writes 50 hashtags into `ViralClip.hashtags` (max 20) -> DENIED.
9. **Immutable field tampering**: User A updates `ViralClip.ownerId` or `createdAt` -> DENIED.
10. **Client-spoofed timestamp**: User A sends a custom past date instead of `serverTimestamp()` for `updatedAt` -> DENIED (`request.time` check rejects).
11. **Terminal state bypass**: User A attempts to modify a `PublishJob` whose `existing().status == 'published'` -> DENIED.
12. **Type poisoning on whitelisted update key**: User A updates `ViralClip.viralScore` with `"999"` (string instead of number) -> DENIED (`isValidViralClip` rejects).
