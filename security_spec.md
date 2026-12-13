# Security Specification — PKP 2026 Puskesmas Kebonagung

## 1. Data Invariants
1. **User Profile Isolation (PII Protection)**: A `/users/{userId}` document contains PII (`email`, `displayName`). Only the owning verified user (`request.auth.uid == userId`) or a verified admin may read or write it. Users cannot self-assign elevated roles (`role` must remain `'staff'`).
2. **Workspace Ownership**: A `/workspaces/{workspaceId}` document must always belong to an authenticated, email-verified user (`ownerId == request.auth.uid`), with immutable `id`, `ownerId`, and `createdAt`, and server-enforced timestamps (`request.time`).
3. **Master Gate on Sections**: A `/workspaces/{workspaceId}/sections/{sectionId}` document can only exist and be read/written when its parent `/workspaces/{workspaceId}` exists and is owned by `request.auth.uid` (or accessed by a verified admin).
4. **Bounded Indicator Lists & Strict Schema Keys**: Every document enforces strict `hasAll` and `hasOnly` key allowlists on create, strict `affectedKeys().hasOnly(...)` on update, string length bounds, ID regex guards (`^[a-zA-Z0-9_\-]+$`), and bounded array lengths (`indicators.size() <= 30`).

## 2. The "Dirty Dozen" Adversarial Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Read**: `get /workspaces/ws1` with `auth == null`.
2. **Unverified Email Write**: `create /workspaces/ws1` with `auth.token.email_verified == false`.
3. **Identity Spoofing on Create**: `create /workspaces/ws1` with `ownerId: "victim-uid"` while `auth.uid == "attacker-uid"`.
4. **Role Self-Elevation**: `create /users/attacker` with `role: "admin"`.
5. **PII Blanket Read**: `get /users/victim-uid` or `list /users` as `attacker-uid`.
6. **Shadow Ghost Field Injection**: `create /workspaces/ws1` including extra field `isVerified: true`.
7. **ID Poisoning**: `create /workspaces/aa..bb..1500chars` violating `isValidId()`.
8. **Client Timestamp Forgery**: `create /workspaces/ws1` with `createdAt: Timestamp(2020-01-01)` instead of `request.time`.
9. **Immutable Field Tampering**: `update /workspaces/ws1` modifying `ownerId` or `createdAt`.
10. **Orphaned Subcollection Write**: `create /workspaces/nonexistent/sections/sec_1_1` without parent workspace.
11. **Cross-Tenant Section Read/Write**: `update /workspaces/victim-ws/sections/sec_1_1` as `attacker-uid`.
12. **Unbounded Array Exhaustion**: `update /workspaces/ws1/sections/sec_1_1` with `indicators` array of length 35 (`> 30`) or invalid element type (`indicators: ["invalid"]`).
