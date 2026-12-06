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

## Round 3 — complete admin API matrix, deny by default, database rules (2026-12-05)

### Changes since round 2

- **Deny by default:** a staff route with no section (`API_AREAS` in `src/services/adminRoles.ts`) is now
  open only to full-access roles (owner / admin); before, limited roles could use any unclassified route
  (`server.ts` requireAdmin: `area ? roleCanUseTab(role, area) : hasFullAdminAccess(role)`).
- **New sections mapped:** couriers → Orders; catalog save / batch / delete → Catalog; helpline tickets →
  Notifications; AI keys → Settings; AI product tools → Catalog; AI command → AI command center;
  media download → Catalog; media upload → Settings (FIA-12).
- **No role cache:** the role is read from the database on every staff request; a failed read answers 503
  (never "allowed"). Session / account checks are not cached either (FIA-14).
- **Database rules follow the same sections** (FIA-15): see the table below.
- **CI check:** `scripts/check-admin-routes.mjs` fails the build when an `/api/admin` route has no staff
  guard or a route names an unknown section. It printed the table below (85 staff routes).
- **Frontend matches the backend:** the Admin tabs come from the same `ROLE_TABS`; the support-ticket
  poll in `AdminDashboardView` now runs only for roles with the Notifications section (before it called
  the tickets API for every role and got 403s).

### Roles and their sections (`ROLE_TABS`)

| Role | Sections |
|---|---|
| SUPER_ADMIN (owner) | all + team, owner transfer, payment secrets, login security (needs the login check) |
| ADMIN | all sections (incl. Sellers, wallet, payouts, settings, AI keys) |
| MANAGER | Dashboard, Catalog, Orders, Returns, Questions, Reviews, Notifications, Coupons, Growth, AI command center |
| PRODUCT_MANAGER | Dashboard, Catalog, Questions, Reviews, AI command center |
| ORDER_MANAGER | Dashboard, Orders, Returns, Notifications, AI command center |

### Every staff API route (generated from the code)

| Method | Route | Guard | Section | Owner | Admin | Mgr | Prod Mgr | Order Mgr |
|---|---|---|---|---|---|---|---|---|
| POST | `/api/admin/ads/refresh` | staff | TRAFFIC | yes | yes | no | no | no |
| GET | `/api/admin/ads` | staff | TRAFFIC | yes | yes | no | no | no |
| POST | `/api/admin/ai-keys/check-projects` | staff | SETTINGS | yes | yes | no | no | no |
| POST | `/api/admin/ai-keys/remove` | staff | SETTINGS | yes | yes | no | no | no |
| GET | `/api/admin/ai-keys` | staff | SETTINGS | yes | yes | no | no | no |
| POST | `/api/admin/ai-keys` | staff | SETTINGS | yes | yes | no | no | no |
| GET | `/api/admin/analytics` | staff | TRAFFIC | yes | yes | no | no | no |
| POST | `/api/admin/carts/:id/reminded` | staff | GROWTH | yes | yes | yes | no | no |
| GET | `/api/admin/carts` | staff | GROWTH | yes | yes | yes | no | no |
| POST | `/api/admin/daily-video/make` | staff | GROWTH | yes | yes | yes | no | no |
| GET | `/api/admin/daily-video` | staff | GROWTH | yes | yes | yes | no | no |
| POST | `/api/admin/feedback/:id` | staff | REVIEWS | yes | yes | yes | yes | no |
| POST | `/api/admin/flash-deal` | staff | GROWTH | yes | yes | yes | no | no |
| GET | `/api/admin/order-chat/:orderId` | staff | ORDERS | yes | yes | yes | no | yes |
| POST | `/api/admin/order-queue/dismiss` | staff | ORDERS | yes | yes | yes | no | yes |
| POST | `/api/admin/order-queue/retry` | staff | ORDERS | yes | yes | yes | no | yes |
| GET | `/api/admin/order-queue` | staff | ORDERS | yes | yes | yes | no | yes |
| GET | `/api/admin/payment-secrets` | staff | SETTINGS | yes | yes | no | no | no |
| POST | `/api/admin/payment-secrets` | staff | SETTINGS | yes | yes | no | no | no |
| GET | `/api/admin/payouts` | staff | SELLERS | yes | yes | no | no | no |
| POST | `/api/admin/payouts` | owner + admin | SELLERS | yes | yes | no | no | no |
| POST | `/api/admin/products/:id/moderate` | staff | CATALOG | yes | yes | yes | yes | no |
| POST | `/api/admin/questions/:id` | staff | QUESTIONS | yes | yes | yes | yes | no |
| GET | `/api/admin/questions` | staff | QUESTIONS | yes | yes | yes | yes | no |
| POST | `/api/admin/returns/:id/decide` | staff | RETURNS | yes | yes | yes | no | yes |
| GET | `/api/admin/returns` | staff | RETURNS | yes | yes | yes | no | yes |
| POST | `/api/admin/security/telegram/check` | owner only | - | yes | no | no | no | no |
| POST | `/api/admin/security/telegram/link` | owner only | - | yes | no | no | no | no |
| POST | `/api/admin/security/telegram/unlink` | owner only | - | yes | no | no | no | no |
| GET | `/api/admin/security` | owner only | - | yes | no | no | no | no |
| GET | `/api/admin/seller-list` | staff | SELLERS | yes | yes | no | no | no |
| DELETE | `/api/admin/seller-notices/:id` | staff | SELLER_INBOX | yes | yes | no | no | no |
| GET | `/api/admin/seller-notices` | staff | SELLER_INBOX | yes | yes | no | no | no |
| POST | `/api/admin/seller-notices` | staff | SELLER_INBOX | yes | yes | no | no | no |
| POST | `/api/admin/seller-threads/:id/reply` | staff | SELLER_INBOX | yes | yes | no | no | no |
| POST | `/api/admin/seller-threads/:id/status` | staff | SELLER_INBOX | yes | yes | no | no | no |
| GET | `/api/admin/seller-threads/:id` | staff | SELLER_INBOX | yes | yes | no | no | no |
| GET | `/api/admin/seller-threads/unread-count` | staff | SELLER_INBOX | yes | yes | no | no | no |
| GET | `/api/admin/seller-threads` | staff | SELLER_INBOX | yes | yes | no | no | no |
| POST | `/api/admin/seller-threads` | staff | SELLER_INBOX | yes | yes | no | no | no |
| GET | `/api/admin/sellers/:id/feedback` | staff | SELLERS | yes | yes | no | no | no |
| GET | `/api/admin/sellers/:id/kyc/:kind` | staff | SELLERS | yes | yes | no | no | no |
| POST | `/api/admin/sellers/:id/reinstate` | owner + admin | SELLERS | yes | yes | no | no | no |
| GET | `/api/admin/sellers/:id/report` | staff | SELLERS | yes | yes | no | no | no |
| POST | `/api/admin/sellers/:id` | owner + admin | SELLERS | yes | yes | no | no | no |
| GET | `/api/admin/sellers` | staff | SELLERS | yes | yes | no | no | no |
| POST | `/api/admin/team/invite` | owner only | - | yes | no | no | no | no |
| POST | `/api/admin/team/remove` | owner only | - | yes | no | no | no | no |
| POST | `/api/admin/team/transfer-owner` | owner only | - | yes | no | no | no | no |
| GET | `/api/admin/team` | owner only | - | yes | no | no | no | no |
| POST | `/api/admin/verify-payment` | staff | ORDERS | yes | yes | yes | no | yes |
| POST | `/api/admin/wallet/adjust` | owner + admin | SELLERS | yes | yes | no | no | no |
| GET | `/api/admin/wallet/deposits/:id/screenshot` | staff | SELLERS | yes | yes | no | no | no |
| POST | `/api/admin/wallet/deposits/:id` | owner + admin | SELLERS | yes | yes | no | no | no |
| POST | `/api/admin/wallet/rules` | owner + admin | SELLERS | yes | yes | no | no | no |
| GET | `/api/admin/wallet/sellers/:id` | staff | SELLERS | yes | yes | no | no | no |
| GET | `/api/admin/wallet` | staff | SELLERS | yes | yes | no | no | no |
| POST | `/api/ai/command` | staff | AI_COMMAND_CENTER | yes | yes | yes | yes | yes |
| POST | `/api/ai/enrich-csv-rows` | staff or seller | CATALOG | yes | yes | yes | yes | no |
| POST | `/api/ai/generate-product-content` | staff or seller | CATALOG | yes | yes | yes | yes | no |
| POST | `/api/ai/generate-product-images` | staff | CATALOG | yes | yes | yes | yes | no |
| POST | `/api/catalog/categories/save` | staff | CATALOG | yes | yes | yes | yes | no |
| DELETE | `/api/catalog/products/:id` | staff | CATALOG | yes | yes | yes | yes | no |
| POST | `/api/catalog/products/batch` | staff | CATALOG | yes | yes | yes | yes | no |
| POST | `/api/catalog/products/save` | staff | CATALOG | yes | yes | yes | yes | no |
| POST | `/api/couriers/book` | staff | ORDERS | yes | yes | yes | no | yes |
| GET | `/api/couriers/label` | staff | ORDERS | yes | yes | yes | no | yes |
| GET | `/api/couriers/settings` | staff | ORDERS | yes | yes | yes | no | yes |
| POST | `/api/couriers/settings` | staff | ORDERS | yes | yes | yes | no | yes |
| POST | `/api/couriers/sync` | staff | ORDERS | yes | yes | yes | no | yes |
| POST | `/api/couriers/test` | staff | ORDERS | yes | yes | yes | no | yes |
| GET | `/api/email/receipt/:orderNumber` | staff | ORDERS | yes | yes | yes | no | yes |
| POST | `/api/email/resend-receipt` | staff | ORDERS | yes | yes | yes | no | yes |
| POST | `/api/email/send-payment-receipt` | staff | ORDERS | yes | yes | yes | no | yes |
| POST | `/api/helpline/tickets/:id/merchant-reply` | staff | NOTIFICATIONS | yes | yes | yes | no | yes |
| PATCH | `/api/helpline/tickets/:id` | staff | NOTIFICATIONS | yes | yes | yes | no | yes |
| GET | `/api/helpline/tickets` | staff | NOTIFICATIONS | yes | yes | yes | no | yes |
| POST | `/api/media/batch-download` | staff | CATALOG | yes | yes | yes | yes | no |
| POST | `/api/media/download-and-store` | staff | CATALOG | yes | yes | yes | yes | no |
| POST | `/api/media/upload` | staff | SETTINGS | yes | yes | no | no | no |
| POST | `/api/orders/cancel-fake` | staff | ORDERS | yes | yes | yes | no | yes |
| POST | `/api/orders/confirm` | staff | ORDERS | yes | yes | yes | no | yes |
| POST | `/api/orders/shipments` | staff | ORDERS | yes | yes | yes | no | yes |
| POST | `/api/orders/tracking-event` | staff | ORDERS | yes | yes | yes | no | yes |
| POST | `/api/orders/update-status` | staff | ORDERS | yes | yes | yes | no | yes |

"staff or seller" = also open to approved sellers for their own shop (AI listing tools). Seller routes
(`/api/seller/*`) are guarded separately by `requireSeller` + `sellerGuard` and are not staff routes.

### Database rules (direct browser access, `firestore.rules`)

| Collection | Read | Write |
|---|---|---|
| products | active: everyone; drafts: all staff | Catalog roles (Admin, Manager, Product Mgr, owner) |
| categories | everyone | Catalog roles |
| product_private (supplier, cost) | Catalog roles | Catalog roles |
| orders | own customer; all staff (Dashboard figures) | Order roles (Admin, Manager, Order Mgr, owner); stock fields server only |
| order_private (per-order supplier data, commission) | Order roles | Order roles |
| coupons | active: everyone; all: staff | Admin, Manager, owner |
| reviews | approved: everyone; own; staff | moderation: Admin, Manager, Product Mgr, owner |
| email_logs | Order roles | nobody (server only) |
| support_tickets | Admin, Manager, Order Mgr, owner | same |
| sellers, seller_private, payouts | own seller; Admin and owner only | nobody (server only) |
| settings | everyone (public store settings) | Admin, owner |
| settings_private, admin_config, admin_invites | nobody / owner | nobody (server only) |

Tested: RL01–RL18 (staging data; 10 of the role checks failed on the old rules, all 18 pass on the new
rules) and CR-R01–R22 (`tests/firestore-rules.test.mjs`, synthetic data, runs in CI).

### Tested in round 3 (staging, real emulator sign-ins)

| Area | Tests | Before fix | After fix |
|---|---|---|---|
| Product Manager on courier / label / ticket routes | S3-A01–A07 | 7 FAIL | 7 PASS |
| Order Manager on product / category / bulk import routes | S3-A08–A11 | 4 FAIL | 4 PASS |
| AI keys, kept access, customer, guest | S3-A12–A17 | PASS | PASS |
| Role change / removal / direct DB edit / other instance / parallel requests | S3-F04–F07b, F12–F14 | F07b, F14 FAIL | PASS |
| Disabled / revoked / deleted accounts | S3-F08–F10 | PASS | PASS |
| Fail closed when Firebase is unreachable, no cached answer | S3-F15–F18 | FAIL | PASS |

### Open notes

- FIA-08 (Info, unchanged): the extra login check is required for SUPER_ADMIN only.
- FIA-16 (Info): staff with the Orders section (and every staff role, for the Dashboard) can read the
  `orders` documents, which hold the customer's name, phone and address; Order roles can also read the
  per-order supplier cost in `order_private` (needed for the supplier link when fulfilling). Splitting
  these needs a change of the data layout; owner decision.
- Courier keys: Order roles may change courier settings (the screen is in the Orders section). If the owner
  prefers keys to be owner / admin only, `/api/couriers/settings` POST can be moved to Settings.
