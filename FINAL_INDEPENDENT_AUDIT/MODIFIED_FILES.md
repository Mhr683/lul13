# Modified Files — Final Independent Audit (2026-12-05)

Starting point: commit `1f47c34` (`main`, equal to `origin/main` at the start of this audit).

## Code

| File | Line(s) | Change | Why (finding) |
|---|---|---|---|
| `src/components/HeroSlider.tsx` | 7, 169–174 | Delivery chips on home-page slides follow the product type: physical = "Cash on Delivery", digital/software = "Instant download", other prepaid kinds = "Pay in advance"; "Free delivery" only for shipped products | FIA-02 |
| `server.ts` | 8105–8115 (health at 8106, API 404 at 8112) | New `GET /api/health` (JSON `{ok:true}`, no data, no database reads); any other unknown `/api/...` address now answers a JSON 404 instead of the store page with 200 | FIA-03 |
| `ai-marketing/server/index.ts` | 22–23 | Adds `Strict-Transport-Security: max-age=31536000` and `Content-Security-Policy: frame-ancestors 'none'; object-src 'none'; base-uri 'self'` | FIA-04 |

No help guide (`helpGuides*.ts`) change was needed: none of the changes is in the Admin or Seller apps.

## Data (production Firestore)

| Record | Field | Before | After | Finding |
|---|---|---|---|---|
| `products/prod-1793850448413-d6d3` ("Men's Winter Beanie Cap…") | `category` / `subcategory` | `Women's Accessories` / `Women's Fashion` | `Men's Clothing` / `Men's Fashion` | FIA-01 |
| same | `updatedAt` | previous ISO time | time of the fix (ISO string, same type) | FIA-01 |
| 9 products: `prod-1792036180194-3ste`, `prod-1792036180194-kiu2`, `prod-1792036180196-jnjs`, `prod-1792036180199-h53w`, `prod-1792036180201-c9eo`, `prod-1792036180201-db9o`, `prod-1792036180201-k0oy`, `prod-1792036180201-om6g`, `prod-1792036180201-pg2v` | `status` (+ `updatedAt`) | `ACTIVE` | `DRAFT` (owner: "listing se remove kr do"; done only after re-checking that each picture still failed) | FIA-05 |

A full Firestore backup was taken and verified **before** the change:
`%USERPROFILE%\anokha-runtime\backups\firestore\firestore-2026-12-05T19-11-58-184Z.json.gz` (kept outside the repository: it holds private data).

## Temporary files

`scripts/tmp-audit-read.ts` (read-only) and `scripts/tmp-audit-fix.ts` (the category change above) were created for this audit and deleted after use. Test scripts used for evidence are in the auditor's scratch folder, not in the repository.

## Not changed

Prices, commissions, business rules, design, features, security controls, user accounts and orders were not changed. No record was deleted.

## Round 2 (blocked-test resolution) — commit `8790fcc`

| File | Line(s) | Change | Finding |
|---|---|---|---|
| `server.ts` | 38, 47 | imports (`AdminTab`, `hasLiveSession`) | — |
| `server.ts` | 416–419 | `requireAdmin`: refuses a disabled account or revoked sessions (401 `SESSION_ENDED`) | FIA-10 |
| `server.ts` | 446–459 | new `staffCanUse(decoded, area)`: admin role + the role's section + super-admin login check + live session | FIA-09 |
| `server.ts` | 1670 | full catalog (supplier data) only for roles with the Catalog section | FIA-09 |
| `server.ts` | 4489, 4682, 6116 | order tracking, cancel and quote answer: staff powers only with the Orders section | FIA-09 |
| `server.ts` | 4657–4672 | one cancel at a time per order (409 `CANCEL_IN_PROGRESS`) | FIA-11 |
| `server.ts` | 4785–4787, 3279–3282, 3350–3352 | cancel / payment approval re-checked inside the transaction (`OrderStateChangedError`) | FIA-11 |
| `server.ts` | 4845–4846, 4935–4947 | `applyOrderStatusWithStock(..., allowed)` optional precondition | FIA-11 |
| `server/stepUp.ts` | 90–110, 523 | new `hasLiveSession()` (60 s cache); used by the seller guard | FIA-10 |
| `src/services/adminRoles.ts` | 59–61 | `/api/admin/wallet` → Sellers; `/api/admin/order-queue`, `/api/admin/order-chat`, `/api/orders/shipments`, `/api/orders/tracking-event` → Orders | FIA-09 |
| `src/data/helpGuidesMore.ts` | 240–241 | help guide `admin.team`: what each role reaches; removal is immediate | help-guide rule |

No production data was changed in round 2. The staging environment (outside the repository) used its own
emulator data; its scripts are in `evidence/round2/staging-scripts/`.
## Round 3 — commit `63d172e` (not yet deployed; see DEPLOYMENT_VERIFICATION.md)

| File | Change |
|---|---|
| `src/services/adminRoles.ts` | New section entries (couriers, catalog saves, helpline tickets, AI keys, AI tools, AI command, media); `hasFullAdminAccess` |
| `server.ts` | Deny by default for staff routes without a section; role read fresh every request (role cache removed); 503 when the role / session check cannot run; session and login check before step-up in `staffCanUse` |
| `server/stepUp.ts` | `AccountCheckUnavailable`; `hasLiveSession` / `hasLiveStepUp` without caches, fail closed; seller guard always checks the live session |
| `server/couriers.ts` | Database booking claim in a transaction; UNCLEAR state for ambiguous outcomes; `confirmNotBooked` reconcile; stale-claim rule (3 min); in-memory double-click guard |
| `src/services/courierClient.ts` | Passes the server's error `code` to the screen |
| `src/components/CourierBookBox.tsx` | "Booking unclear" state and the "I checked the courier portal: it is NOT booked there, book now" button |
| `src/components/AdminDashboardView.tsx` | Support-ticket polling only for roles with the Notifications section |
| `firestore.rules` | Role-section helpers (`canCatalog`, `canOrders`, `canInbox`, `canReviews`, `canCoupons`); seller records owner / admin only; e-mail log server-write only |
| `ai-marketing/server/vault.ts` | GCM decryption requires the full 16-byte tag |
| `src/data/helpGuides.ts`, `src/data/helpGuidesMore.ts` | Admin "?" guides: team roles and sections, immediate role / account changes, courier "booking unclear" steps (Admin couriers + Seller book & ship) |
| `.github/workflows/security.yml` (new) | CI: typecheck, admin route check, builds, npm audit, Firestore rules tests, gitleaks, semgrep |
| `scripts/check-admin-routes.mjs` (new) | Admin route / section check and matrix printer |
| `tests/firestore-rules.test.mjs` (new) | Role-by-role database rules test (emulator only) |
| `.gitleaksignore`, `.semgrepignore` (new) | Reviewed gitleaks fingerprints (no values); semgrep exclusions for non-code folders |

No product, price, commission, order or customer record was changed in round 3. No design change.
