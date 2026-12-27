# Audiory Firestore Security Specification

## 1. Data Invariants

1. **Private Library Isolation**: Every `books`, `chapters`, `bookmarks`, and `audioJobs` document has an immutable `ownerId` matching `request.auth.uid`. No user may read, list, create, update, or delete another user's records.
2. **Master Gate Sync**: Subcollections `/books/{bookId}/chapters/{chapterId}` and `/books/{bookId}/bookmarks/{bookmarkId}` check parent document ownership via `get(/databases/$(database)/documents/books/$(bookId)).data.ownerId == request.auth.uid`.
3. **PII Isolation**: `/users/{userId}` stores account email and preferences and is strictly readable only by `isOwner(userId)` or `isAdmin()`.
4. **Role Protection**: `/admins/{adminUid}` cannot be written by any client SDK. The runtime owner email (`samuel.abiodun@chrischarisconcept.org`) is recognized as admin only when `request.auth.token.email_verified == true`.
5. **Strict Schema & Keys**: Every create enforces exact `hasAll` and `hasOnly` keys; every update runs the entity validation helper first and limits changes with `affectedKeys().hasOnly(...)`.
6. **Temporal & ID Integrity**: Every document ID path parameter matches `^[a-zA-Z0-9_\-]+$` (<= 128 chars). `createdAt` equals `request.time` on create and never changes on update; `updatedAt` equals `request.time` on create and update.
7. **Admin Platform Settings**: `/platformSettings/{settingId}` is readable by verified signed-in users and writable solely by `isAdmin()`.

## 2. Dirty Dozen Adversarial Payloads

1. **Identity Spoofing on Book Create**: Authenticated user `alice` creates `/books/b1` with `ownerId: "bob"`. -> `PERMISSION_DENIED`
2. **Shadow Field Injection on User Profile**: `alice` creates `/users/alice` with extra field `isAdmin: true`. -> `PERMISSION_DENIED`
3. **Cross-User PII Read**: `alice` calls `get('/users/bob')`. -> `PERMISSION_DENIED`
4. **Blanket Book List Scraping**: `alice` runs `collection('books')` query without `where('ownerId', '==', 'alice')`. -> `PERMISSION_DENIED`
5. **Email Spoofing Admin Bypass**: Attacker with `email: "samuel.abiodun@chrischarisconcept.org"` and `email_verified: false` calls `get('/users/bob')`. -> `PERMISSION_DENIED`
6. **Orphan Chapter Creation**: `alice` creates `/books/nonexistent/chapters/c1` referencing a book she does not own. -> `PERMISSION_DENIED`
7. **Path ID Poisoning**: `alice` writes `/books/` with a 500-char ID containing spaces/symbols. -> `PERMISSION_DENIED`
8. **Immortal Field Tampering**: `alice` updates `/books/b1` attempting to mutate `ownerId` or `createdAt`. -> `PERMISSION_DENIED`
9. **Value Poisoning on Update**: `alice` updates `/books/b1` with `progressPercent: 999` or `title` as a number. -> `PERMISSION_DENIED`
10. **Forged Timestamp**: `alice` creates `/books/b1` with client-forged `createdAt` in the past instead of `serverTimestamp()`. -> `PERMISSION_DENIED`
11. **Unauthorized Admin Write**: Non-admin `alice` attempts to write `/admins/alice` or `/platformSettings/global`. -> `PERMISSION_DENIED`
12. **Terminal Job Regression**: Non-admin `alice` attempts to reopen a `completed` `/audioJobs/j1` document without creating a new job. -> `PERMISSION_DENIED`
