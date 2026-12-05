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
