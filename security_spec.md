# Spend Mate Security Specification

## 1. Data Invariants

1. **Identity & PII Isolation**: A `UserProfile` at `/users/{userId}` stores the owner's `email`. Only the authenticated, email-verified user whose `request.auth.uid == userId` may `get`, `create`, or `update` their own profile. Blanket `list` on `/users` is denied.
2. **Master Gate Ownership**: A `SpendEntry` at `/users/{userId}/spends/{spendId}` belongs strictly to the parent `/users/{userId}` document. On `create`, the parent `/users/{userId}` document MUST exist (`exists(...)`), `userId` in the payload MUST equal `request.auth.uid`, and `id` in the payload MUST equal `{spendId}`.
3. **Immutability & Temporal Integrity**: `uid`/`userId` and `createdAt` are immutable after creation. Both `createdAt` and `updatedAt` must strictly equal `request.time`.
4. **Strict Key & Value Bounds**: Every write validates exact key sets (`hasAll` + `hasOnly` on create; `affectedKeys().hasOnly(...)` on update), strict types, valid `entryType` (`expense`, `refund`, or `income`), positive finite amounts (`amount > 0`, `amountInBase > 0`), 3-letter uppercase currency codes (`^[A-Z]{3}$`), valid ISO dates (`^\\d{4}-\\d{2}-\\d{2}$`), and bounded string lengths matching `firebase-blueprint.json`.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Unauthenticated Write**: Create `/users/u1/spends/s1` with `request.auth == null` -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: Create `/users/u1/spends/s1` with `email_verified: false` -> `PERMISSION_DENIED`.
3. **Cross-User Read (PII Leak)**: User `u2` calls `get` on `/users/u1` -> `PERMISSION_DENIED`.
4. **Cross-User List**: User `u2` calls `list` on `/users/u1/spends` -> `PERMISSION_DENIED`.
5. **Identity Spoofing on Create**: User `u1` creates `/users/u1/spends/s1` with `userId: "u2"` -> `PERMISSION_DENIED`.
6. **Orphaned Subcollection Write**: User `u1` creates `/users/u1/spends/s1` when `/users/u1` does not exist -> `PERMISSION_DENIED`.
7. **Shadow / Ghost Field Injection**: User `u1` creates `/users/u1` with extra field `isAdmin: true` -> `PERMISSION_DENIED`.
8. **ID Poisoning**: User `u1` writes to `/users/u1/spends/bad$id/with/chars` or >128 char ID -> `PERMISSION_DENIED`.
9. **Client Timestamp Forgery**: User `u1` creates `/users/u1/spends/s1` with backdated `createdAt` instead of `request.time` -> `PERMISSION_DENIED`.
10. **Negative / Zero Spend Amount**: User `u1` writes `amount: -50` or `amount: 0` -> `PERMISSION_DENIED`.
11. **Invalid Category Enum**: User `u1` writes `category: "ArbitraryCategory"` -> `PERMISSION_DENIED`.
12. **Immutable Field Tampering on Update**: User `u1` updates `/users/u1/spends/s1` trying to alter `userId` or `createdAt` -> `PERMISSION_DENIED`.
