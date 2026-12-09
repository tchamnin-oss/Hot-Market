# Security Specification — สั่งตลาดครัว

## 1. Data Invariants
1. **Strict Ownership**: Every document in `userMeta`, `categories`, `items`, `orders`, and `orders/{orderId}/lines` carries an immutable `ownerId` matching `request.auth.uid`.
2. **Email Verification**: All mutations require `request.auth.token.email_verified == true`.
3. **Referential Integrity**: Creating or moving an `Item` requires the target `categoryId` document to exist and belong to `request.auth.uid`.
4. **Master Gate Subcollections**: Accessing or mutating `orders/{orderId}/lines/{lineId}` checks parent `orders/{orderId}` ownership via `get()`.
5. **No Unbounded Arrays or PII**: Order line items live in a subcollection (`orders/{orderId}/lines`), never as an inline array. No emails, phone numbers, or addresses are stored in Firestore.
6. **Terminal State Locking**: Once an `Order` reaches `status == 'completed'`, further updates to its header or lines are rejected.
7. **Strict Server Timestamps**: `createdAt == request.time` on create; `updatedAt == request.time` on create and update; `createdAt` is immutable on update.
8. **Strict Image URL Guard**: `Category.imageUrl` permits only empty string, bundled `/src/assets/images/*.(jpg|jpeg|png|webp)`, or `https://` URLs up to 500 chars (rejects `javascript:`, `data:` base64 blobs, and oversized strings).

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated read/write**: Reading `/categories/cat_1` with `auth == null`.
2. **Unverified email write**: Creating a category with `email_verified: false`.
3. **Identity spoofing on create**: User A creates `/categories/cat_x` with `ownerId: "user_b"`.
4. **Cross-user read**: User A calls `get` on User B's `/orders/ord_b`.
5. **Blanket list scraping**: User A lists `/items` without filtering `ownerId == user_a`.
6. **Shadow/ghost field injection**: Creating `/categories/cat_x` with extra field `isAdmin: true`.
7. **ID poisoning**: Creating `/categories/` with a 200-char or special-character document ID (`../evil`).
8. **Orphaned item creation**: Creating `/items/item_x` referencing a nonexistent or User B's `categoryId`.
9. **Base64 blob / XSS URL in imageUrl**: Creating a category with `imageUrl: "data:image/png;base64,..."` or `javascript:alert(1)`.
10. **Immutable field tampering**: Updating `createdAt` or `ownerId` on an existing `/items/item_1`.
11. **Client-forged timestamp**: Creating `/orders/ord_1` with a past client timestamp instead of `serverTimestamp()`.
12. **Terminal state bypass**: Updating `title`, `note`, or `status` on an `/orders/ord_1` whose existing `status` is `'completed'`.
