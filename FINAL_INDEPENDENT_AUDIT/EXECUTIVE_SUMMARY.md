# Executive Summary — Final Independent Security & Technical Verification

Project: Anokha Shopping Hub (store, Seller Center, Admin, AI Marketing) · Date: 2026-12-05
Round 1: `1f47c34` → fixes `2d2c483`, products hidden `63ae675` · Round 2 (blocked-test resolution):
fixes `8790fcc`, deployed and verified live.

## Final verdict: **BLOCKED**

| Rule | Status |
|---|---|
| Mandatory tests failed | **0** |
| Mandatory tests that could not be executed | **8**: refresh-token revocation (emulator limit), real courier booking, real e-mail / WhatsApp delivery, Semgrep, Gitleaks, OWASP ZAP, Tazapay sandbox, Verifone sandbox. Exact requirements: BLOCKED_TEST_RESOLUTION.md §8 |

Round 2 built an isolated staging environment (Firebase emulators, `demo-` project, synthetic accounts,
no personal data, no real payments) and executed the round-1 blocked groups there: 150 staging tests, an
isolated restore and a live catalog reconciliation. It found and fixed three issues (FIA-09 Medium,
FIA-10 Low, FIA-11 Low). Unconditional release approval is **not** given while 8 tests are blocked.

## Acceptance targets

| Target | Required | Actual |
|---|---|---|
| Unresolved Critical / High / Medium vulnerabilities | 0 | **0** (FIA-09 Medium found and fixed in round 2) |
| Unresolved Low vulnerabilities | 0 | **2 hardening notes** (SEC-12, SEC-13) + 1 info (FIA-08) |
| Unresolved technical bugs | 0 | **0** |
| Exposed credentials | 0 | **0** |
| Confirmed unauthorized-access vulnerabilities | 0 | **0 open** (FIA-09 confirmed with real staging sign-ins, fixed, re-tested) |
| Unexpected console errors / failed API requests / build errors | 0 | **0** |
| Regression failures | 0 | **0** (after round-2 fixes: 92 / 92 live, 101 / 101 probes, 9 / 9 fixes, 15 / 15 catalog, unit files OK) |
| Failed tests | 0 | **0** |
| Blocked tests | 0 | **8** |
| Skipped tests | 0 | **0** |
| Acceptance pass rate | 100 % | **98.1 %** (470 / 479 tests; 99.8 % of executed tests, 470 / 471) |
| Database integrity | verified | **verified** (backup + staging transactions) |
| Financial calculations | verified | **verified for manual payments**: totals, commission, seller earning, wallet, payouts, parallel safety. Card gateways untested (off on the live store; sandbox accounts needed) |
| Customer and seller data isolation | verified | **verified** with real staging sign-ins (customers, sellers, staff roles, database rules) |
| Backup restoration | verified | **verified**: restore into an isolated database, 1,696 / 1,696 documents identical |
| Latest production deployment | verified | **verified**: server restarted on `8790fcc`, live bundle = local build |
| Existing functionality | preserved | **preserved** (no design, price, commission or feature change) |

## Issues found and fixed

| ID | Severity | Issue | Fix |
|---|---|---|---|
| FIA-01 | Low | Men's beanie under Women's Accessories | Category corrected |
| FIA-02 | Low | Slider showed "Cash on Delivery" on a download | Chips follow the product type |
| FIA-03 | Low | Unknown `/api/...` returned the store page with 200 | `/api/health` + JSON 404 |
| FIA-04 | Low | Marketing site without HSTS / CSP | Headers added |
| FIA-05 | Low (data) | 9 products with a dead supplier picture | Hidden (DRAFT) on the owner's instruction; not deleted |
| FIA-09 | **Medium** | Product Manager could read / cancel customers' orders (incl. a paid download link), see the order queue, chats and sellers' wallets; Order Manager could see wallets and supplier costs | Staff routes now follow each role's sections |
| FIA-10 | Low | Disabled staff / revoked sessions kept access up to 1 hour | Live account check (60 s) for staff and sellers |
| FIA-11 | Low | Parallel cancels / payment approvals of one order all went through | Re-checked inside the transaction; one cancel at a time |

## Product counts

Live: **752** active products (the 9 hidden ones still exist as DRAFT and are absent from the catalog,
search, sitemap, shop page and product pages). Pictures: 833 distinct (main + gallery), all load; the
earlier figure of 726 counted distinct main pictures only.

## What the owner can do next

1. Open Admin once and confirm the sign-in works as usual (the login check is unchanged; staff checks were tightened).
2. To clear the 8 blocked tests, see BLOCKED_TEST_RESOLUTION.md §8 (sandbox accounts, download approvals, one courier test booking).
3. Ask the seller to add pictures to the 9 hidden products and publish them again.

Package: 14 reports in this folder, `evidence/` and `evidence/round2/`, zipped as
`FINAL_INDEPENDENT_AUDIT.zip`. No passwords, keys, tokens or customer details are included.
