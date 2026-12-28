# Security Specification — My Second Brain

## 1. Data Invariants

1. **Strict Single-Owner Isolation**: Every document lives under `/users/{userId}/...` where `userId == request.auth.uid` and `data.ownerId == request.auth.uid`. Cross-user reads, lists, creates, updates, and deletes are rejected.
2. **Email Verification on Reads & Writes**: Every `get`, `list`, `create`, `update`, and `delete` requires `request.auth.token.email_verified == true` and `resource == null || resource.data.ownerId == request.auth.uid` on single-document `get`.
3. **Closed Schema & No Shadow Fields**: Every `create` enforces `keys().hasAll(...) && keys().hasOnly(...)`. Every `update` invokes its `isValid[Entity](incoming())` helper and restricts changed keys via `incoming().diff(existing()).affectedKeys().hasOnly(...)`.
4. **Immutable Ownership & Timestamps**: `ownerId`, `sourceReviewId`, and `createdAt` cannot change after creation. `createdAt == request.time` on create; `updatedAt == request.time` on update.
5. **Path & Value Hardening**: All document IDs match `^[a-zA-Z0-9_\-]+$` with length `<= 128`. Date-keyed paths (`dailyLogs/{dateId}`, `reviews/{weekId}`) must match `^\d{4}-\d{2}-\d{2}$` and agree with the payload date field. `reviews.weekStart <= reviews.weekEnd`. Reference IDs (`sourceReviewId`, `decisionTaskId`, `savedToJournalNoteId`) must be empty or valid IDs/date keys. `settings/{docId}` only permits `docId == 'preferences'`.
6. **Atomic Link Guarantee**: When a review creates or updates `decisionTaskId` or `savedToJournalNoteId` to a non-empty value, `existsAfter(...)` verifies the referenced task or Journal note exists in the same atomic batch.
7. **Bounded Arrays & Preference Formats**: `notes.tags` max 8 items with string guard on first element; `settings.aiAllowedFolders` max 5 items allowlisted to the 5 folders; `settings.completedMilestones` max 8 items allowlisted to the 4 rollout milestones; `settings.dailyRoutineTasks` max 12 items with string guard on first element; `settings.displayName` max 80 chars; `settings.dailyReminderTime` matches `HH:MM` (24-hour).
8. **Secure List Queries**: Every `allow list` verifies `isVerifiedOwner(userId)` AND `resource.data.ownerId == request.auth.uid` directly in the rule (no client-side query delegation).
9. **Global Safety Net**: Root catch-all denies all unmatched paths (`match /{document=**} { allow read, write: if false; }`).

## 2. The "Dirty Dozen" Attack Payloads

1. **Cross-user task read**: User B attempts `get` on `/users/userA/tasks/task1` -> DENIED.
2. **Owner spoofing on create**: User A creates `/users/userA/tasks/task1` with `ownerId: "userB"` -> DENIED.
3. **Unverified email write**: Token with `email_verified: false` writes `/users/userA/notes/note1` -> DENIED.
4. **Shadow / ghost field injection**: User A creates a note including `isAdmin: true` or `extraField: "x"` -> DENIED by `hasOnly(...)`.
5. **ID poisoning**: User A creates `/users/userA/tasks/<150-char-invalid-id>` -> DENIED by `isValidId(taskId)`.
6. **Invalid task status**: User A updates task `status` to `"deleted_by_ai"` instead of `'open' | 'done' | 'not_done'` -> DENIED by `isValidTask`.
7. **Value poisoning on sleepHours**: User A sets `dailyLogs/2026-12-27` `sleepHours: 99` or `"seven"` -> DENIED.
8. **Client timestamp forgery**: User A creates task with `createdAt: Timestamp(2020-01-01)` instead of `request.time` -> DENIED.
9. **Immutable field mutation**: User A updates `notes/note1` changing `ownerId` or `createdAt` -> DENIED.
10. **Unbounded array / invalid folder allowlist**: User A sets `settings/preferences.aiAllowedFolders` to `['passwords']` or 10 items -> DENIED by `hasOnly` and `size() <= 5`.
11. **Oversized note body (Denial of Wallet)**: User A writes `notes/note1.content` with 25,000 characters (> 20,000 max) -> DENIED.
12. **Blanket list query / mismatched date key**: User A writes `dailyLogs/2026-12-27` with `date: "2025-01-01"`, or User B queries `/users/userA/notes` -> DENIED.
