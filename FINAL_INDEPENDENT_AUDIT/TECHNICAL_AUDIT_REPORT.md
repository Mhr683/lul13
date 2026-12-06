# Technical Audit Report — Final Independent Verification (2026-12-05)

## Scope and method

Source at `1f47c34` (start) and `2d2c483` (fixes); deployed store, Seller Center, Admin and AI Marketing
app. Earlier audit results were not trusted: the build, tests, live checks and browser checks were all
run again. Fixes were made only for problems reproduced during this audit.

## Checks run

| Area | Result |
|---|---|
| TypeScript errors | 0 (`tsc --noEmit`, before and after fixes) |
| Production build | OK, 1,943 modules, about 4 s; warnings only |
| Browser console (store desktop + mobile, Seller, Admin sign-in pages) | 0 errors after fixes. One old `502` picture entry was from an earlier load and did not reproduce |
| Failed API requests in the browser | none; `track/events` beacons show "aborted" on page change after a 204 (normal) |
| HTTP 404 / 500 | 786 pages crawled, 0 broken links; malformed input never gives 500; unknown API addresses now 404 (FIA-03) |
| Routes and redirects | www → apex 301 (path + query kept), http → https 301, seller / admin subdomains → their apps, no redirect loops |
| Caching | home `no-cache`, service worker `no-store`, versioned assets 1 year immutable, catalog 30 s; live bundle = local build |
| Mobile | 375 px wide: no sideways scrolling; layout screenshot in `evidence/screenshots/` |
| Duplicate requests / loops | Catalog and bootstrap requested once per page load in the network log; no loading loops seen |
| Database connection | Server startup reads Firestore; all API reads answered |
| Product pictures | First 726 / 730 (4 dead supplier links on 9 products, FIA-05); after the owner had those 9 hidden: 726 / 726 |
| Marketing app | self-test 10 / 10 |
| Memory leaks / race conditions | Not measured with a profiler; race conditions reviewed in code only (35 transactions). Not claimed |

## Findings (this audit)

| ID | Severity | File / line | Reproduction | Root cause | Fix | Verification |
|---|---|---|---|---|---|---|
| FIA-01 | Low (catalog data) | Firestore `products/prod-1793850448413-d6d3` | Store → "Men's Winter Beanie Cap…" showed "← Back to Women's Accessories"; catalog API: category `Women's Accessories` | Wrong category saved when the product was listed | Category `Men's Clothing`, sub-category `Men's Fashion` (backup taken first) | Catalog API shows the new category; no men's item in a women's category; "Women's Accessories" no longer listed |
| FIA-02 | Low (wrong customer information) | `src/components/HeroSlider.tsx:169–174` | Home page slider, slide "Highland Cow and Baby Crochet Pattern" (digital) showed a "Cash on Delivery" chip | The chip list always added "Cash on Delivery" and checked "Free delivery" without looking at the product type | Chips use the product type (`typeInfo`): Cash on Delivery only where COD is allowed, "Instant download" for digital / software, "Pay in advance" otherwise; "Free delivery" only for shipped products | Browser: the slide now shows "Instant download"; physical slides still show "Cash on Delivery"; live bundle `main-B1E0ufNB.js` contains the change |
| FIA-03 | Low | `server.ts:8106–8115` | `GET /api/health` and any unknown `/api/x` returned the store HTML with 200 | SPA fallback caught `/api/*` | `/api/health` JSON + JSON 404 for other unknown API paths | 4 live checks; live suite 92 / 92 |
| FIA-04 | Low | `ai-marketing/server/index.ts:22–23` | No HSTS / CSP on the marketing site | Not set | Headers added | live headers; self-test 10 / 10 |
| FIA-05 | Low (data) — resolved by hiding | 9 products (REMAINING_VULNERABILITIES.md) | Product page shows an empty picture | Supplier removed the pictures; no other picture stored | On the owner's instruction: status ACTIVE → DRAFT (off the store and sitemap, not deleted); the seller adds pictures and publishes again | `evidence/product-images.log`, `evidence/product-images-after-hiding.log`, screenshot |

## Previously reported issues

Beanie category: reproduced → fixed (FIA-01). Delivery policy: banner correct, slider chip reproduced →
fixed (FIA-02). Physical Buy Now, Crochet "See all", www / non-www, robots.txt, sitemap.xml, SSL: all
correct now (details and evidence in TEST_RESULTS.md). Digital Buy Now: intentionally disabled until the
seller adds the file (purchase path BLOCKED, B7).

## Not verified

Playwright was not installed, so end-to-end flows were driven in the built-in browser and by HTTP
scripts instead. Signed-in flows (customer account, seller dashboard, admin dashboard), real orders,
courier booking, notifications and payments were not exercised (B1, B2, B7, B8). Memory-leak profiling
was not done.

## Round 2 (blocked-test resolution)

Isolated staging (Firebase emulators, `demo-` project, synthetic accounts, no personal data) executed the
round-1 blocked groups: 150 tests, 147 pass, 0 fail, 3 blocked; isolated restore exact; live catalog
reconciliation 15 / 15. Found and fixed FIA-09 (Medium: staff roles beyond their sections), FIA-10 (Low:
disabled / revoked sessions), FIA-11 (Low: parallel cancels / approvals). Still blocked: 8 tests (Semgrep,
Gitleaks, OWASP ZAP, card-gateway sandboxes, real courier booking, real e-mail / WhatsApp, refresh-token
revocation). Details: BLOCKED_TEST_RESOLUTION.md. Open: SEC-12, SEC-13 (hardening), FIA-08 / 06 / 07 (info).
Not verified (still): memory-leak profiling; Playwright end-to-end in a browser (the staging suite drives the same APIs the pages use).

## Round 3 — technical changes (commit `63d172e`)

| Area | Change | Verified by |
|---|---|---|
| Admin authorization | Deny by default: a staff route without a section is open only to owner / admin. Section map extended (couriers, catalog saves, tickets, AI keys, AI tools, media) | S3-A01–A17, `scripts/check-admin-routes.mjs` (CI) |
| Role / session source of truth | Role read from Firestore on every staff request; account check (disabled / deleted / revoked) on every request; both fail closed (503) | S3-F04–F18, S2-U04, 2 server instances |
| Courier booking | Firestore transaction claim per order (`courierAttempt`), UNCLEAR state after an ambiguous courier answer, reconcile button, stale-claim rule; in-memory double-click guard | S3-T01–T21 incl. T06 (parallel), T06b (2 instances), T06c (restart), T12–T13b (timeout) |
| Database rules | Role-section helpers mirror `ROLE_TABS`; seller records owner / admin only; e-mail log server-write only. Role lookup placed first to stay under Firestore's 1,000-expression limit for product writes (found in testing: the first version refused a Product Manager's product save) | RL01–RL18, CR-R01–R22 |
| Marketing vault | GCM tag length enforced | Semgrep re-scan |
| Admin UI | Ticket polling only for roles with Notifications; courier "booking unclear" state + reconcile button; help guides updated | tsc, build, help-guide review |
| CI | `.github/workflows/security.yml`: typecheck, route check, both builds, npm audit, rules tests on emulators, gitleaks (full history), semgrep (new findings fail) | workflow committed; runs on the next push |

Performance note: each staff request now does one extra small Firestore read (role) plus the Firebase Auth
account lookup that was cached before. Staff traffic is small; customer requests are unchanged.
