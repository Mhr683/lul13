# Role & Permission Matrix — 2026-12-05

## How roles are enforced (server code)

| Guard | Code | Rule |
|---|---|---|
| `requireAuth` | `server.ts` | Valid Firebase ID token (signature, expiry, project) |
| `requireAdmin(area)` | `server.ts:360` | Token + role in `SUPER_ADMIN, ADMIN, MANAGER, PRODUCT_MANAGER, ORDER_MANAGER`; team roles limited to their own admin areas (`roleCanUseTab`); SUPER_ADMIN must also have a live login check (`hasLiveStepUp`, `server.ts:413`) |
| `requireFullAdmin` | `server/marketplace.ts:112`, `server/sellerWallet.ts:356` | `requireAdmin` + role `SUPER_ADMIN` or `ADMIN` only (payouts, wallet adjust, seller approval) |
| `requireSuperAdmin` | `server.ts:457` | Role `SUPER_ADMIN` only (team invite/remove, owner transfer, payment secrets) |
| `requireSeller` | `server/marketplace.ts:121` | Token + own seller shop with status `APPROVED`; the shop is taken from the token's uid, never from the request |
| `sellerGuard` | `server/stepUp.ts:496` | All `/api/seller/*`: live seller login check when seller checks are on |
| Order / link token | e.g. `server/policy.ts:114`, `server.ts` respond-quote | Guest actions need the order's secret access token or the signed-in owner |
| HMAC key | `server/marketingInternal.ts:24–30` | Marketing feed: HMAC-SHA256 of time + method + path, `timingSafeEqual` |
| Webhook signature | `server/cardPayments.ts` | Exact raw bytes checked against the provider signature |
| Firestore rules | `firestore.rules` | Default deny; private collections closed to browsers |

Live data: `users` has 1 SUPER_ADMIN and 11 CUSTOMER accounts; no team (ADMIN / MANAGER) accounts exist today.

## Matrix (expected access)

| Resource / action | Guest | Customer | Seller (own) | Seller (other's) | Team role (MANAGER / PRODUCT / ORDER) | ADMIN | SUPER_ADMIN |
|---|---|---|---|---|---|---|---|
| Browse catalog, product, shop pages | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| Place order | ✔ (rate limited) | ✔ | ✔ | — | ✔ | ✔ | ✔ |
| Track / cancel / quote reply on an order | own order token only | own orders | — | ✘ | area-limited | ✔ | ✔ |
| Profile, addresses | ✘ | own only | own only | ✘ | own only | own only | own only |
| Seller products, orders, wallet, earnings | ✘ | ✘ | ✔ own | ✘ | ✘ | via admin APIs | via admin APIs |
| Admin sections (orders, products, sellers…) | ✘ | ✘ | ✘ | ✘ | own area only | ✔ | ✔ |
| Payouts, wallet adjust, approve / suspend seller | ✘ | ✘ | ✘ | ✘ | ✘ | ✔ | ✔ |
| Team invite / remove, owner transfer, payment secrets | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ | ✔ (+ login check) |
| Marketing internal feed | HMAC key only | — | — | — | — | — | — |
| Payment webhooks | provider signature only | — | — | — | — | — | — |

## What was actually tested

| Test | Result | Evidence |
|---|---|---|
| Guest on every API route found by the live suite's route crawl | Only public routes answer | `evidence/live-verify-final.log` [Access] |
| Forged tokens (alg `none`, self-signed HS256, expired RS256 shape, garbage) × 7 protected routes (admin team, payment secrets, admin wallet, seller me, seller wallet, my profile, helpline tickets) | 28/28 refused (401/403) | `evidence/security-probes-final.log` [Auth] |
| 19 sensitive POST routes (wallet adjust, payouts, team invite, owner transfer, payment secrets, product save/batch, media upload / download-by-URL, KYC upload, order status, courier booking…) without sign-in | 19/19 refused | [Access] |
| Role change through `PUT /api/me/profile` with a forged token (mass assignment) | Refused | [Access] |
| Another customer's order: lookup with NoSQL operators, details without token, cancel | Refused / no data | live suite [Access] |
| Return-picture upload for an order that is not yours | 403 | [Access] |
| Firestore direct access without sign-in: 10 private collections read, product write | 403 for all | live suite [Database rules] |
| Static map of all 235 API route handlers to their guard | 20 public by design (19 addresses: catalog, reviews, shop pages, capabilities, order create, quote reply with token check inside, health) | `evidence/route-guards.md` |

## Not tested (BLOCKED — see REMAINING_VULNERABILITIES.md B1, B9)

Real signed-in tokens for customer A vs B, seller A vs B, each team role, ADMIN vs SUPER_ADMIN, and a
revoked session. The audit rules forbid creating test accounts or typing passwords on production, and no
staging environment exists. These rows of the matrix are verified **by code review only**.

## Note

FIA-08 (Info): the extra login check (email link / Telegram code) is required for SUPER_ADMIN only.
Team roles, once invited, sign in with Google/email alone. No team account exists today; if the owner
adds team members, consider requiring the same check for ADMIN.

## Round 2 — tested with real sign-ins (staging, after fix FIA-09)

Allowed = 200, refused = 401 / 403 / 404. Test IDs from `evidence/round2/staging-tests-final.log`.

| Action | Guest | Customer | Other customer | Seller (own) | Other seller | Product Mgr | Order Mgr | Admin | Super admin (no login check) | Super admin (checked) |
|---|---|---|---|---|---|---|---|---|---|---|
| Admin sellers list | 401 (R01) | 403 (R02) | — | — | — | — | 403 (R12) | 200 (R10) | 403 (R16) | 200 |
| Admin team | — | — | — | — | — | — | — | 403 (R11) | 403 | 200 (R19) |
| Payment secrets | — | — | — | — | — | — | 403 (R13) | — | — | — |
| Approve a transfer | — | 403 (C23) | — | — | — | 403 (C22) | 200 (C25); own order 403 (C24) | 200 | — | — |
| Change order status | — | — | — | — | — | 403 (R15) | — | 200 (W08) | — | — |
| Track / read an order | token 200, wrong token 403 (C10–C11) | owner 200 (C08) | 403 (C09) | — | 403 (D11) | 403 (P02, D10) | 200 (P12) | — | — | — |
| Cancel an order | — | owner (policy) | 403 (C12) | — | — | 403 (P01) | 200 (P11) | 200 | 403 (P10) | 200 |
| Order queue / chats / shipments / tracking events | — | — | — | — | — | 403 (P03–P06) | allowed | allowed | — | — |
| Seller products | — | 403 (R03) | — | 200, only own (R07); without login check 403 (R04) | open / archive B's product 404 / 403 (R08–R09) | — | — | — | — | — |
| Seller wallet | — | — | — | own 200 (W01) | other's screenshot refused (W03) | — | — | — | — | — |
| Admin wallet view | — | 403 (R27) | — | — | — | 403 (P07) | 403 (P08) | 200 (R29) | — | — |
| Wallet correction / deposit decision / payout | — | — | — | own approval 403 (W05) | — | — | 403 (R28, W09) | 200 (W06, K05, W10) | — | — |
| Full catalog with supplier cost | — | public only | — | — | — | allowed (Catalog) | public only (P09) | allowed (X05) | — | — |
| Raise own role (profile / sync / direct database write) | — | refused (R21, R22, R24) | — | — | — | — | — | — | — | — |
| Database rules (direct browser access) | — | `order_private` 403 (R23); another customer's order 403 (C07) | — | product price write 403 (R26) | `seller_private` 403 (R25) | — | — | — | — | — |

Sessions: seller log-out and super-admin log-out end access at once (S01, S02); a removed team member is
refused at once (S07); disabled / revoked accounts refused (S04, S05 in staging; U01–U04 for the
production code path, FIA-10).