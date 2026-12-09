# Security Specification — ครัวร้อน (No-Login Firebase Workspace)

## 1. Architecture Note
Per explicit user requirement (`ไม่ต้องใส่ระบบล็อคอิน`), this application operates without user sign-in against a dedicated kitchen workspace (`workspaceId = "krua_main"`). Because authentication is omitted, access control relies on strict schema validation, server-side timestamps, bounded payloads, referential integrity, terminal state locking, and zero PII storage.

## 2. Data Invariants
1. **Workspace Scoping**: Every document in `workspaceMeta`, `categories`, `items`, `orders`, `cartLines`, and `lines` must belong to the fixed workspace `"krua_main"`, and `workspaceId` is immutable after creation.
2. **Master Gate Subcollections**:
   - `workspaceMeta/{workspaceId}/cartLines/{itemId}` cannot be created, updated, or deleted unless the parent `workspaceMeta/{workspaceId}` exists (or is created in the same batch via `existsAfter`).
   - `orders/{orderId}/lines/{lineId}` cannot be created unless the parent `orders/{orderId}` exists (or is created in the same batch via `existsAfter`) and is not `completed`.
3. **Referential Integrity**: Every item in `items/{itemId}` must reference an existing category in `categories/{categoryId}` (`categoryExistsAfter` on create, `categoryExists` on reassignment).
4. **No PII**: Zero personal identifiers (`email`, `phone`, `address`, `uid`) are stored in any collection.
5. **Terminal State Locking**: Once an order reaches `status == "completed"`, neither the order nor its `lines` can be modified.
6. **Temporal Integrity & Immutability**: `createdAt` and `updatedAt` must match `request.time` on creation; `createdAt` and `workspaceId` are immutable on update; `updatedAt` must match `request.time` on update.
7. **Strict Validation & Size Bounds**:
   - All document IDs match `^[a-zA-Z0-9_-]+$` (`<= 128` chars).
   - `cartLines.qty` and `orders/.../lines.qty` allow `0..10000` (`0` = ไม่ระบุจำนวน).
   - Every string field has explicit min/max length; keys are enforced via `keys().hasAll(...)` + `keys().hasOnly(...)` + `affectedKeys().hasOnly(...)`.

## 3. Dirty Dozen Adversarial Payloads (All Must Fail Validation / Rules)
1. **Ghost Field Injection**: `{ workspaceId: "krua_main", name: "หมูสับ", ..., isAdmin: true }` -> Rejected by `keys().hasOnly(...)`.
2. **Cross-Workspace Spoof**: `{ workspaceId: "other_kitchen", ... }` -> Rejected by `workspaceId == "krua_main"`.
3. **ID Poisoning**: Document ID `cat_../../admin` or >128 chars -> Rejected by `isValidId(...)`.
4. **Oversized Note (DoW)**: `note` with 2,000 chars -> Rejected by `size() <= 160 / 300`.
5. **Orphan Item Create**: Creating `items/{id}` with nonexistent `categoryId: "cat_ghost"` -> Rejected by `categoryExistsAfter(...)`.
6. **Client-Forged Timestamp**: `createdAt: Timestamp(2020-01-01)` -> Rejected by `incoming().createdAt == request.time`.
7. **Immortal Field Tampering**: Updating `orders/{id}` to alter `createdAt` or `workspaceId` -> Rejected by immutability checks.
8. **Terminal State Bypass**: Updating `orders/{id}` or `lines/{id}` after `status == "completed"` -> Rejected by `existing().status != 'completed'`.
9. **Invalid Status Creation**: Creating an order directly with `status: "completed"` -> Rejected by `incoming().status in ['draft', 'ordered']`.
10. **Negative / Huge Qty**: `qty: -5` or `qty: 999999` -> Rejected by `qty >= 0 && qty <= 10000`.
11. **XSS / Arbitrary URL**: `imageUrl: "javascript:alert(1)"` -> Rejected by `isValidImageUrl(...)` regex.
12. **Unfiltered List Query**: `collection(db, "orders")` without `where("workspaceId", "==", "krua_main")` -> Rejected by `allow list` checking `existing().workspaceId == 'krua_main'`.
