# Database Security & Integrity Report — 2026-12-05

Database: Cloud Firestore (one named database in the store's Firebase project). No SQL database.

## Access control

| Check | Result | Evidence |
|---|---|---|
| Rules default-deny; private collections closed to browsers | 10 private collections answer 403 without sign-in; product write without sign-in 403 | `evidence/live-verify-final.log` [Database rules] |
| Server access | Only the store server (service account) reads private data; browsers get public data through the API | code review |
| Private data split | Orders carry the delivery address and phone on the order itself, readable only by the order's owner and admins (database rules; round-2 test C07: owner 200, another customer 403); commission, seller earning, supplier cost and download links are in `order_private` (closed to browsers, R23); products keep supplier cost in `product_private`; sellers keep CNIC / bank in `seller_private` (another seller 403, R25). *Corrected in round 2: round 1 wrongly said the address is in `order_private`.* | integrity checks below, `evidence/round2/staging-tests-final.log` |
| Public catalog leaks | No supplier / cost / download fields in the public catalog | live suite [Data] |

## Backup (taken and checked during this audit, before any data change)

| Check | Result |
|---|---|
| Backup | `firestore-2026-12-05T19-11-58-184Z.json.gz`, 3,236 documents in 28 collections, 1.0 MB gzip, 214 s, stored outside the repository |
| Checksum (sha256) | OK |
| Restore rebuild | 3,236 / 3,236 documents rebuild exactly as they would be written back |
| Collection counts vs live | 28 / 28 match (`analytics_daily` live had 1 more: a new day started after the copy) |
| Live sample | 200 / 200 documents identical |

Round 2: restored into an isolated, empty emulator database with the real tool (`scripts/firestore-backup.ts restore`), then backed up again and compared: **1,696 / 1,696 documents identical** in 9 non-personal collections (products, product_private, categories, counters, currency, settings, _cache, growth, analytics_daily) — `evidence/round2/restore-test.log`. Personal-data collections were deliberately not restored anywhere; they use the same restore code, and all 3,236 documents passed the round-trip rebuild check.

## Integrity (run on the backup, no extra live reads)

| Check | Result |
|---|---|
| Product prices positive numbers | 819 / 819 |
| Compare-at price empty or above price | OK |
| Stock whole number ≥ 0 | OK |
| Reserved stock between 0 and stock | OK |
| SKUs unique | OK |
| Every product has a private record, no orphan private records | OK |
| Products point to existing sellers | OK |
| Active products have a category and a picture field | OK (9 pointed to dead supplier pictures — FIA-05; now DRAFT, off the store) |
| Men's products in women's categories | 1 found (the beanie) → fixed (FIA-01), live check now 0 |
| Every order has a private record | 10 / 10 |
| Order totals = items + delivery − discount | 10 / 10 |
| Order items point to existing products | 9 / 10 — one cancelled test order from 2026-10-15 refers to a removed product; it keeps its own name / price copy (FIA-07, info) |
| Order statuses | all 10 `CANCELLED` (test orders) |
| Each seller has a private record | 5 / 5 |
| User roles | 1 SUPER_ADMIN, 11 CUSTOMER |

## Transactions and concurrency

35 Firestore transactions in the server code cover stock and order creation (`server.ts:3764`), order
status / cancel, payments (`server/cardPayments.ts`), wallet (`server/sellerWallet.ts`), payouts and
marketplace actions. Round 2 ran them in staging: 6 parallel orders for the last piece → exactly 1 succeeds, stock 0 (K01–K02); parallel cancels → one succeeds, stock back once (K03–K04, after fix FIA-11); parallel deposit approvals → credited once (K05–K06); parallel payouts → recorded once (W10); parallel payment approvals → one (C26b).

## Data changed by this audit

Only `products/prod-1793850448413-d6d3` `category` / `subcategory` (FIA-01) and the status of the 9 hidden products (FIA-05, DRAFT), after the backup above. Round 2 changed no production data.
Nothing was deleted.
