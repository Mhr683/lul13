# Remaining Vulnerabilities, Open Issues and Testing Limits — 2026-12-05

Severity scale: Critical / High / Medium / Low / Info. "Open" means known and not fixed.

## Open issues

| ID | Severity | Type | Where | Issue | Why not fixed | What is needed |
|---|---|---|---|---|---|---|
| FIA-05 — **resolved** (products hidden on the owner's instruction, status DRAFT, nothing deleted; catalog 752 active, none of the 9 listed, not in the sitemap — `evidence/product-images-after-hiding.log`). Kept here for the seller's follow-up | Low (data / visible defect) | Technical bug | Firestore `products` (seller "Attractive Shopping Mall"): `prod-1792036180194-3ste`, `prod-1792036180194-kiu2`, `prod-1792036180196-jnjs`, `prod-1792036180199-h53w`, `prod-1792036180201-c9eo`, `prod-1792036180201-db9o`, `prod-1792036180201-k0oy`, `prod-1792036180201-om6g`, `prod-1792036180201-pg2v` | These 9 active products have only one picture, a supplier link (`admin.yourmart.pk`) that now answers 404. The product page shows an empty picture box. 6 of them also share the same supplier picture of a different item (a cleanser) | No correct picture exists in the store's data or on the supplier's public site; inventing or guessing pictures would be wrong, and hiding the products changes the seller's listings without the owner's decision | The seller uploads real pictures (Seller Center → Products → edit), **or** the owner says to hide these 9 until then |
| SEC-12 | Low (hardening) | Data protection | `seller_private` | Seller CNIC / bank details are protected by closed database rules and server-only access, but are not encrypted again by the app | Carried over; needs a key-management decision | Optional: app-level encryption with a key kept outside Firestore |
| SEC-13 | Low (hardening) | Authentication | Firebase Auth | Firebase multi-factor sign-in is off. Admin and seller logins already need the store's own second step (email link / Telegram code) | Turning it on changes how the owner signs in | Owner decision |
| FIA-08 | Info | Authentication | `server/stepUp.ts:274–285`, `server.ts:413` | The extra login check applies to SUPER_ADMIN only; invited team roles (ADMIN, MANAGER…) would sign in without it | No team accounts exist today (1 SUPER_ADMIN, 11 customers); changing team sign-in is an owner decision | Require the check for ADMIN when the owner adds team members |
| FIA-06 | Info | SEO | SPA fallback | Unknown non-API page addresses (e.g. `/does-not-exist`) return the app with 200 and the app shows its own "not found" view ("soft 404") | Changing this needs a server-side list of every valid page route; risk of breaking real pages | Optional |
| FIA-07 | Info | Data history | `orders` | One cancelled test order (2026-10-15) refers to a product that was later removed. The order keeps its own copy of name, price and quantity, so nothing breaks | Historical record; deleting or editing orders is not allowed | None |

Known unresolved Critical / High / Medium security vulnerabilities: **0**. Confirmed unauthorized-access vulnerabilities: **0**. Exposed credentials: **0**.
Known unresolved technical bugs: **0** (FIA-05 resolved by hiding; the seller still needs to add pictures to bring the 9 products back).

## Verification that could not be completed (BLOCKED)

| # | Required verification | Why blocked | What was done instead |
|---|---|---|---|
| B1 | Signed-in role tests (customer A vs B, seller A vs B, admin, manager roles, super-admin) with real tokens | No staging environment; the audit rules forbid test accounts and passwords on production. The owner must sign in | Guests, forged tokens (alg none, HS256, expired, garbage) on 7 protected routes = 28/28 refused; 19 sensitive POST routes without sign-in refused; static map of all 235 route handlers to their guards (ROLE_PERMISSION_MATRIX.md) |
| B2 | Sandbox online payment end to end (card / Tazapay / Verifone) | No sandbox keys or staging configured | Webhooks with missing / wrong signatures refused (3/3); code review of server-side pricing and transactions |
| B3 | Concurrency tests (double order, overselling, double refund, double wallet credit) | Intrusive; only allowed in staging, which does not exist | Code review: order creation reads stock and writes in one Firestore transaction (`server.ts:3764`); 35 transactions across money / stock / status code |
| B4 | OWASP ZAP active scan | Allowed only in staging; ZAP not installed | 101 targeted non-destructive probes (CORS, auth, traversal, injection, malformed input, webhooks, headers, OTP) |
| B5 | Semgrep / Gitleaks | Not installed; downloads not done | Equivalent scripts: gitleaks-style rules over all 308 commits; pattern static analysis of sinks (exec, eval, innerHTML, sendFile, TLS off, Math.random tokens) |
| B6 | Restore into an isolated database | No second Firebase project or emulator (Java / firebase-tools not installed) | Restore rebuild of all 3,236 documents in memory, compared exactly; counts and a 200-document live sample compared |
| B7 | Digital product purchase and download | The only digital product has no file yet (seller TrendAura must add it), so the store correctly blocks buying it | Buy button disabled (checked in the browser); server refuses COD and file-less digital orders (live checks) |
| B8 | Courier booking, notifications (email / Telegram), real COD order | Real side effects; need the owner's explicit OK | Courier rate endpoint answers; no booking made |
| B9 | Revoked real session | Needs a real signed-in session | Code review of `hasLiveStepUp` (checks the user's live claims, 60 s cache) |

Because of the blocked items above, **unconditional release approval is not given** (see EXECUTIVE_SUMMARY.md).
