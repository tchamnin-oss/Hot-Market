# Security Specification — ครัวร้อน (Team Collaboration)

## 1. Data Invariants
1. **Master Gate Membership**: All team subcollections (`members`, `categories`, `items`, `cartLines`, `orders`, `orders/{orderId}/lines`) require the caller to exist as a verified member in `/teams/{teamId}/members/{request.auth.uid}`.
2. **Email Verification**: All mutations (`create`, `update`, `delete`) across all collections require `request.auth.token.email_verified == true`.
3. **Secret Invite Code Gate**: Listing `/teams` and `/teamInvites` is strictly disabled (`allow list: if false`). Joining `/teams/{teamId}/members/{uid}` as `'member'` requires `incoming().joinedViaCode` to match the target team's secret `inviteCode`.
4. **No PII in Shared Documents**: No email addresses, phone numbers, or street addresses are stored in Firestore (`userMeta`, `teams`, `members`, `cartLines`, `orders`). Only non-PII display names (`displayName` / `updatedByName`) and UIDs are persisted.
5. **Identity Integrity**: Author/updater UID fields (`ownerId`, `userId`, `createdBy`, `updatedBy`) must match `request.auth.uid` on create, and `updatedBy` must match `request.auth.uid` on update while `createdBy`/`ownerId`/`userId` remain immutable.
6. **Referential Integrity**: Creating an `Item` requires the target `categoryId` to exist (or be created atomically in the same batch) under `/teams/{teamId}/categories/{categoryId}`.
7. **Terminal State Locking**: Once an `Order` reaches `status == 'completed'`, further updates to its header or lines are rejected.
8. **Strict Server Timestamps & Unspecified Qty**: `createdAt == request.time` on create; `updatedAt == request.time` on create and update; `createdAt` is immutable on update. `CartLine.qty` and `OrderLine.qty` allow `0` (meaning unspecified quantity) up to `10000`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated read/write**: Reading `/teams/team_1/categories/cat_1` with `auth == null`.
2. **Unverified email write**: Creating a team or cart line with `email_verified: false`.
3. **Unauthorized team join without invite code**: User B creates `/teams/team_1/members/user_b` with a guessed `joinedViaCode: "WRONG1"`.
4. **Self-assigned owner privilege escalation**: User B joins `/teams/team_1/members/user_b` with `role: "owner"`.
5. **Blanket team/invite enumeration**: Calling `list` on `/teams` or `/teamInvites` to scrape all teams or invite codes.
6. **Cross-team read/write**: Non-member User C reads or writes `/teams/team_1/cartLines/item_1`.
7. **Shadow/ghost field injection**: Creating `/teams/team_1/items/item_x` with extra field `isAdmin: true`.
8. **ID poisoning**: Creating a document with a 200-char or special-character document ID (`../evil`).
9. **Orphaned item creation**: Creating `/teams/team_1/items/item_x` referencing a nonexistent `categoryId`.
10. **Base64 blob / XSS URL in imageUrl**: Creating a category with `imageUrl: "data:image/png;base64,..."` or `javascript:alert(1)`.
11. **Immutable field tampering**: Updating `createdAt` or `createdBy` on an existing `/teams/team_1/orders/ord_1`.
12. **Terminal state bypass**: Updating `title`, `note`, `status`, or line `checked` on an order whose existing `status` is `'completed'`.
