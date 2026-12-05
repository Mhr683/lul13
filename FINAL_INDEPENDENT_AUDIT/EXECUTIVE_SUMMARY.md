# Executive Summary — Final Independent Security & Technical Verification

Project: Anokha Shopping Hub (store, Seller Center, Admin, AI Marketing) · Date: 2026-12-05
Code: `1f47c34` → fixes in `2d2c483` (`main`) · Live front end: `main-B1E0ufNB.js`

## Final verdict: **BLOCKED**

| Rule | Status |
|---|---|
| Mandatory checks failed | None left. The one failure (FIA-05: 9 products with a dead supplier picture) was resolved on the owner's instruction by taking those products off the listing (status DRAFT, nothing deleted); the picture check then passed 726 / 726 |
| Required verification could not be completed | 9 groups blocked (signed-in role tests, sandbox payments, concurrency, ZAP, Semgrep/Gitleaks, isolated restore, digital purchase, courier / notifications, revoked session) because no staging environment, sandbox keys or test accounts exist, and the audit rules forbid creating them on production |

Unconditional release approval is therefore **not** given. Nothing found blocks the store from running as
it does today: no security vulnerability above Low was found.

## Acceptance targets

| Target | Required | Actual |
|---|---|---|
| Unresolved Critical / High / Medium vulnerabilities | 0 | **0** |
| Unresolved Low vulnerabilities | 0 | **2 hardening notes** (SEC-12 app-level encryption of seller private data; SEC-13 Firebase MFA off) + 1 info (FIA-08) |
| Unresolved technical bugs | 0 | **0** (FIA-05 resolved by hiding the 9 products; they return when the seller adds pictures) |
| Exposed credentials | 0 | **0** (308 commits scanned) |
| Confirmed unauthorized-access vulnerabilities | 0 | **0** found (signed-in tests blocked) |
| Unexpected browser console errors | 0 | **0** |
| Unexpected failed API requests | 0 | **0** |
| Production build errors | 0 | **0** |
| Regression failures | 0 | **0** in suites run after fixes (92 / 92 live, 101 / 101 security, 61 unit, 10 / 10 marketing) |
| Acceptance pass rate | 100 % | **96.8 %** (307 / 317 with blocked groups counted as not passed); 99.7 % of executed tests (307 / 308, 1 accepted note) |
| Database integrity | verified | **verified** on a fresh backup (one historical note) |
| Financial calculations | verified | **partly**: stored order totals and server-side pricing verified; commissions / payouts not exercised (no delivered orders) |
| Customer & seller data isolation | verified | **guest / forged-token level verified**; signed-in cross-account tests blocked |
| Backup restoration | verified | **rebuild verified** (3,236 / 3,236); isolated restore blocked |
| Latest production deployment | verified | **verified** |
| Existing functionality | preserved | **preserved** (no feature, price, commission or design change) |

## Issues found and fixed in this audit

| ID | Severity | Issue | Fix |
|---|---|---|---|
| FIA-01 | Low | "Men's Winter Beanie" still listed under Women's Accessories (previously reported, still reproducible) | Category set to Men's Clothing / Men's Fashion (after a verified backup) |
| FIA-02 | Low | Home slider showed "Cash on Delivery" on the digital crochet pattern | Chips follow the product type ("Instant download" for downloads) |
| FIA-03 | Low | Unknown `/api/...` addresses (including `/api/health`) returned the store page with 200 | Real `/api/health` + JSON 404 |
| FIA-04 | Low | Marketing site without HSTS / CSP | Headers added |
| FIA-05 | Low (data) | 9 active products whose only picture (supplier link) is gone showed an empty picture box | On the owner's instruction ("listing se remove kr do") set to DRAFT: off the store and sitemap, not deleted; the seller can add pictures and publish again |

## Previously reported issues re-checked

Beanie category (fixed now), delivery policy (banner OK, slider fixed now), physical Buy Now (OK),
digital Buy Now (correctly disabled until the seller adds the file), Crochet "See all" (OK), www /
non-www (OK), robots.txt (OK), sitemap.xml (OK, 781 URLs), SSL (OK, TLS 1.2+ only, 53 days left),
old vs new content (live = latest build).

## What the owner can do next

1. Ask the seller (Attractive Shopping Mall) to add real pictures to the 9 hidden products (Seller Center → Products, drafts) and publish them again.
2. To finish the blocked checks: a staging copy (second Firebase project) with sandbox payment keys, or the owner signing in once as customer / seller / admin while the auditor watches (no passwords typed by the auditor).
3. TrendAura adds the crochet PDF so the digital purchase path can be tested.

Package contents: 13 reports in this folder, `evidence/` (logs, screenshots, route map), zipped as
`FINAL_INDEPENDENT_AUDIT.zip`. No passwords, keys, tokens or customer details are included.
