# Database Security & Integrity Report — 2026-12-05

Database: Firebase Firestore (main), project database `ai-studio-…`. Scripts read field names,
counts and ids only; no values were printed. No record was deleted, merged or overwritten.

## Access (who can read / write)

| Check | Method | Result |
|---|---|---|
| Default rule | `firestore.rules` | Everything denied unless a rule allows it |
| Anonymous list/read | Firestore REST without sign-in | products (761 ACTIVE, no supplier/cost/download fields), categories (10), approved reviews and active coupons (0 each) only. `settings` list → 403 |
| `settings/store_config` (public by id) | Field names | Store's own bank/Raast/NayaPay details for customer payments, contact numbers, Maps browser key, commission %. **No payment secrets** (those are in `settings_private`, closed) |
| Private collections | Live requests without sign-in | orders, users, order_private, seller_private, sellers, payouts, product_private, settings_private, audit_logs, admin_config → 403 |
| Role escalation | Rules review | A user can create only a CUSTOMER profile and edit only name/phone; role changes need the super admin with a checked sign-in |
| Orders | Rules review | Customers cannot create or edit orders directly; stock-related status changes only by the server |
| Audit log | Rules review | Cannot be edited or deleted |
| Server access | firebase-admin with a service-account file outside the repository (never committed) | Least privilege for browsers is enforced by the rules; the server account is the only full-access key |

## Integrity (read-only audit of the live data)

| Check | Result |
|---|---|
| Collections | 28 top-level, 3,236 documents, no sub-collections |
| Products | 819 (761 ACTIVE); 0 negative stock; 0 zero/invalid price; 0 without a seller; 0 duplicate SKUs per seller; 16 category values |
| Private product rows without a product | 0 of 819 |
| Orders | 10, all CANCELLED (tests); 0 subtotal mismatches; 0 negative totals; 1 old cancelled order lists a product that was later removed (history only) |
| Private order rows without an order | 0 of 10 |
| Sellers | 5 sellers, 5 private rows (bank, CNIC; readable only by that seller and admins) |
| Wallet / payouts | No wallet or payout records yet (no real orders have completed) |

## Backup and restore (SEC-09, fixed today)

Before today there was **no backup of Firestore**. New tool: `scripts/firestore-backup.ts`.

| Step | Result |
|---|---|
| Backup | 3,236 documents, 1,048 KB gzip, 230 s → `%USERPROFILE%\anokha-runtime\backups\firestore\firestore-2026-12-05T09-41-55-309Z.json.gz` (private folder outside the repository; last 7 kept) |
| Checksum | SHA-256 of the contents matches |
| Restore rebuild | 3,236 / 3,236 documents turn back into Firestore values and match exactly (dates, map points and references included) |
| Compared with live | Every collection: backup count = live count (28/28) |
| Live sample | 200 documents read live: 200 identical |
| Daily | `deploy/oracle/backup.sh` runs backup + verify every night on the Oracle server |
| Restore of one collection | `restore <file> <collection> --yes` (not run: it would overwrite live data) |

Not done: a restore into an empty database, because there is no staging Firestore.
The laptop has no daily schedule yet; run `node --import tsx scripts/firestore-backup.ts backup`
by hand until the Oracle move.

## Hardening notes

- SEC-12: CNIC and bank numbers in `seller_private` are protected by the rules and Google's disk
  encryption, not by app-level encryption.
- Indexes: queries in use run without index errors in the server log.
