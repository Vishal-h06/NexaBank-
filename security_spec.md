# NexaBank Security Specification (Phase 0)

## 1. Data Invariants
1. **Verified Identity Required**: Every read/write across `/users`, `/accounts`, `/accountDirectory`, `/transactions`, `/beneficiaries`, `/notifications`, `/auditLogs`, `/supportTickets`, and `/systemSettings` requires `request.auth != null && request.auth.token.email_verified == true`.
2. **PII & Balance Isolation**: Non-admin users can only `get`/`list` their own `/users/{userId}` and `/accounts/{accountId}` documents. Internal peer-transfer lookups query `/accountDirectory/{accountNumber}` via single-document `get` only (no `list`, no email/phone/address/balance exposed).
3. **Privilege Escalation Guard**: Customers cannot create or update `/users/{userId}` with `role: 'admin'` or `status: 'suspended'`, and cannot write to `/admins/{uid}` or `/systemSettings/{settingId}`.
4. **Atomic Peer Credits**: A sender updating a recipient's `/accounts/{accountId}` can only increment `balance` (`> existing().balance`, `<= existing().balance + 1000000`) while atomically creating a matching `credit` document in `/transactions/{lastCreditTxId}` verified with `existsAfter()` and `getAfter()`.
5. **Immutable Audit & Ledger**: `/transactions/{txId}` (except admin compliance flag toggle) and `/auditLogs/{auditId}` cannot be updated or deleted by customers; timestamps (`createdAt`, `updatedAt`, `openedAt`, `addedAt`, `lastLoginAt`) must equal `request.time`.

## 2. Adversarial Test Vectors ("Dirty Dozen" Payloads)
1. **Unauthenticated Profile Read**: Unauthenticated client requests `GET /users/usr_1` -> `PERMISSION_DENIED`.
2. **Unverified Email Admin Spoof**: Signed-in user with `email: 'surajamrocksat@gmail.com'` and `email_verified: false` attempts `LIST /users` -> `PERMISSION_DENIED`.
3. **Self-Assigned Admin Escalation**: Customer sends `CREATE /users/{uid}` with `{ role: 'admin', status: 'active', ... }` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection on Profile Update**: Customer updates `/users/{uid}` with `{ fullName: 'Test', isVerified: true, updatedAt: request.time }` -> `PERMISSION_DENIED`.
5. **PII Blanket Scraping**: Customer attempts `LIST /users` or `LIST /accountDirectory` -> `PERMISSION_DENIED`.
6. **Cross-Account Balance Tampering**: Customer A sends `UPDATE /accounts/{accountB}` setting `balance: 0` (debiting victim) -> `PERMISSION_DENIED`.
7. **Unbacked Balance Inflation**: Customer A sends `UPDATE /accounts/{accountB}` increasing `balance` by 50000 without an atomic matching credit transaction (`existsAfter` / `getAfter`) -> `PERMISSION_DENIED`.
8. **Negative Balance / Overflow Deposit**: Customer updates own account with `balance: -100` -> `PERMISSION_DENIED`.
9. **Client Clock Forgery**: Customer creates `/transactions/{txId}` with backdated `createdAt` (`!= request.time`) -> `PERMISSION_DENIED`.
10. **Ledger Rewrite / Deletion**: Customer attempts `UPDATE` or `DELETE` on `/transactions/{txId}` or `/auditLogs/{auditId}` -> `PERMISSION_DENIED`.
11. **Notification Spam to Another User**: Customer A creates `/notifications/{id}` for Customer B without an atomic `money_received` transaction -> `PERMISSION_DENIED`.
12. **Resource / ID Poisoning**: Client writes to `/beneficiaries/<2000-char-id>` or injects `remarks` exceeding 240 chars -> `PERMISSION_DENIED`.
