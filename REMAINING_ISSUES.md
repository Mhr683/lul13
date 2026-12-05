# Remaining Issues — 2026-12-05

## Open items

| ID | Severity | Item | Why it is open | Who |
|---|---|---|---|---|
| R-1 | Medium | 9 products of "Attractive Shopping Mall" (AV-PK-00001) have no working picture (IDs in PRODUCT_AND_CATEGORY_AUDIT.md) | The original picture files were never saved; only the seller has them | Seller re-uploads pictures |
| R-2 | Low | TrendAura's crochet pattern has no download file | The store will not sell it until the file is added (by design) | Seller |
| R-3 | Low | Google Maps browser key should be limited to the store's domains | Done in Google Cloud Console | Owner |
| R-4 | Low | 4 moderate advisories in build tools (vite-plugin-pwa → workbox-build → glob/minimatch) | The fix is a breaking downgrade; build-time only, not sent to visitors | Wait for an update |
| R-5 | Info | Full product list is about 1.9 MB before compression | Works; could be paged for slow mobile data | Suggestion |

## Blocked tests (not run)

| Test | Why blocked |
|---|---|
| Sign-in, sign-up, OTP, password reset, Google sign-in | Need a password or OTP; the auditor does not type them |
| Seller Center and Admin screens after sign-in | Need the owner's or a seller's sign-in; no test accounts on production |
| Real online payments (cards, wallets) | Real money |
| Courier booking (Trax) | Creates a real shipment; needs the owner's OK |
| Wallet, payouts, withdrawals, commission ledger | Need Admin sign-in and real money movement |
| Safari, iOS, Firefox | Only Chromium available |
| Load test | No staging server; would affect live customers |
| Backup/restore drill | No staging database |

Because of the blocked tests, this audit does **not** claim the system is fully
production-verified. What was tested passes; the items above need the owner.
