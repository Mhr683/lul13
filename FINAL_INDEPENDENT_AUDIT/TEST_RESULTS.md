# Test Results — Final Independent Audit (2026-12-05)

All numbers below come from runs made during this audit; logs are in `evidence/`. Nothing was copied
from earlier reports.

## Tools and versions

| Tool | Version | Command |
|---|---|---|
| Node.js | v24.22.0 | `%USERPROFILE%\anokha-runtime\node\node.exe` |
| TypeScript | 7.0.2 | `node node_modules\typescript\bin\tsc --noEmit -p tsconfig.json` |
| Vite (Rolldown) | 8.3.4 | `node node_modules\vite\bin\vite.js build` |
| npm | 11.19.1 | `npm audit --json` |
| tsx | project version | `node --import tsx scripts/<name>-test.ts` |
| Live verification suite | auditor script (`verify.mjs`, 92 checks) | `node verify.mjs <repo>` |
| Independent security probes | auditor script (`indep-probes.mjs`, 101 checks) | `node indep-probes.mjs` |
| Secret scanner | auditor script, gitleaks-style rules (`secret-scan.mjs`) | `node secret-scan.mjs <git> <repo>` |
| Static analysis | pattern scan (exec, eval, innerHTML, sendFile, TLS off, weak random tokens…) | PowerShell `Select-String` |
| Route / guard map | auditor script (`route-guards.mjs`) | `node route-guards.mjs <repo>` |
| Database integrity | auditor script on the verified backup (`db-integrity.mjs`) | `node db-integrity.mjs <backup>` |
| Browser | Claude built-in browser (Chromium), desktop and 375×812 mobile | manual + scripted checks |
| Playwright, OWASP ZAP, Semgrep, Gitleaks | **not installed** — see limits | — |
| Firebase emulators (round 2) | firebase-tools 15.38.1, Microsoft JDK 21.0.13 | `firebase emulators:start --only auth,firestore --project demo-anokha-staging` |

## Results by suite

| # | Suite | Passed | Failed | Notes | Log |
|---|---|---|---|---|---|
| 1 | Type check (`tsc --noEmit`) | 1 | 0 | 0 errors (run before and after fixes) | `tsc.log` |
| 2 | Production build (`vite build`) | 1 | 0 | 1,943 modules; warnings only (`__dirname` in vite.config, a Firebase library note) | `build.log` |
| 3 | Dependency audit | 1 | 0 | 0 vulnerabilities in 845 packages | `npm-audit.json` |
| 4 | Unit tests (6 suites) | 61 checks | 0 | CSV picture links, Shopify picture copier, SSRF guard (26), seller sign-up, Shopify import; supplier-price tool run on a sample CSV (exit 0) | `unit-tests.log` |
| 5 | Live verification suite (final run, after fixes) | 92 | 0 | domains, SSL, DNS, robots, sitemap, headers, cache, deploy match, data leaks, product pages, digital rules, order validation, access, database rules, XSS echo, 786 pages / links, 60 pictures, abuse limit. `/api/health` was added to its list of public routes because the route is new and public by design | `live-verify-final.log` |
| 6 | Independent security probes (final run) | 101 | 0 | CORS 8, forged/expired tokens 28, access 21, traversal 16, injection 7, malformed JSON 8, webhooks 3, headers 6, OTP 4 | `security-probes-final.log` |
| 7 | Fix verification (live) | 9 | 0 | FIA-01…FIA-04 | `fixes-verification.log` |
| 8 | AI Marketing self-test (after the header change) | 10 | 0 | signed feed, encryption, queue, worker, limits, autopilot, FB Page read | `marketing-selftest.log` |
| 9 | Database integrity (on the verified backup) | 14 | 0 | + 1 accepted note (FIA-07: old cancelled test order keeps a removed product's copy). The men's/women's check failed on the backup taken before FIA-01 and passes live after the fix | `db-integrity.log`, `fixes-verification.log` |
| 10 | Backup verification | 4 | 0 | checksum; 3,236/3,236 documents rebuild; 28/28 collection counts; 200/200 live sample identical | `backup-verify.log` |
| 11 | Every product picture through the image service | 1 | 0 | First run: 726 / 730 (4 dead supplier links on 9 active products, FIA-05). The owner had the 9 taken off the listing (DRAFT); re-run: 726 / 726 | `product-images.log`, `product-images-after-hiding.log` |
| 12 | Browser checks | 9 | 0 | store desktop + mobile (no sideways scroll), Seller and Admin sign-in pages 0 console errors, physical "Buy Now" → checkout with address + COD, digital "Buy Now" disabled while no file, Crochet category, "See all in Crochet", slider chip after fix | `screenshots/` |
| 13 | Secret scan (308 commits) | 1 | 0 | only public browser keys (Firebase web config; old template Maps key already removed) | `secret-scan.log` |
| 14 | Static analysis | 1 | 0 | no dangerous sink with request data | `static-analysis.log` |
| 15 | Route / guard map | 1 | 0 | 235 route handlers; 20 public by design (19 addresses) | `route-guards.md` |

## Previously reported issues (section 8)

| Issue | Result now | Evidence |
|---|---|---|
| Men's Winter Beanie under Women's Accessories | **Was still wrong → fixed** (FIA-01) | `fixes-verification.log` |
| Home page delivery policy, digital vs physical | Top banner correct; **slider showed "Cash on Delivery" on the digital crochet pattern → fixed** (FIA-02) | browser check, `fixes-verification.log` |
| Physical product Order / Buy Now | Goes to `#checkout` with address and Cash on Delivery | browser check |
| Digital product Order / Buy Now | Disabled with "Coming soon: download being added" because the seller has not attached the file; server refuses such orders. Purchase path BLOCKED until a file exists | browser check, live suite [Digital] |
| Crochet "See all" | "See all in Crochet" opens the Crochet collection with the pattern | browser check |
| www and non-www | www → 301 to the apex, path and query kept; http → 301 https | `http-dns-tls.log` |
| robots.txt | 200 text/plain, names the sitemap | `http-dns-tls.log` |
| sitemap.xml | 200 XML, 781 URLs, all https apex | `http-dns-tls.log` |
| SSL / HTTPS | Let's Encrypt, valid to 2027-01-28 (53 days); TLS 1.0/1.1 refused, 1.2/1.3 accepted; HSTS 1 year | `http-dns-tls.log` |
| Old vs new content | Live bundle `main-B1E0ufNB.js` = local build; service worker revision = local | live suite [Deploy] |

## Round 2 — blocked-test resolution (staging)

Tools added: Firebase emulators (firebase-tools 15.38.1, Microsoft JDK 21.0.13) and the auditor's staging
suite (`evidence/round2/staging-scripts/staging-tests.mjs`). Details: BLOCKED_TEST_RESOLUTION.md.

| # | Suite | Passed | Failed | Blocked | Log |
|---|---|---|---|---|---|
| 16 | Staging suite on the original code (evidence of the bugs) | — | 17 lines, of which 11 were the bugs FIA-09 / FIA-11; the rest test-script expectations corrected afterwards | — | `round2/staging-tests-before-fix.log` |
| 17 | Staging suite on the fixed code (final, clean database) | 147 | 0 | 3 | `round2/staging-tests-final.log`, `staging-results-final.json` |
| 18 | Restore into an isolated database | 1 | 0 | 0 | `round2/restore-test.log` |
| 19 | Live catalog reconciliation (hidden products, every picture, counts) | 15 | 0 | 0 | `round2/catalog-reconcile.log` |
| 20 | Not executable: Semgrep, Gitleaks, OWASP ZAP, Tazapay sandbox, Verifone sandbox | 0 | 0 | 5 | — |
| — | Regression after the round-2 fixes (re-runs of suites 1, 2, 4, 5, 6, 7) | tsc 0 errors, build OK, unit files OK, 92 / 92, 101 / 101, 9 / 9 | 0 | 0 | `round2/live-verify.log`, `security-probes.log`, `fixes-verification-round1.log`, `unit-tests.log`, `build.log` |

## Totals (exact test counts, both rounds)

| Count | Number |
|---|---|
| Round 1 tests executed | 308 (307 passed + accepted note FIA-07) |
| Round 2 new tests | 166 (163 passed, 3 blocked) |
| Mandatory tests not executable | 5 |
| **Total** | **479** |
| Passed | **470** |
| Failed | **0** |
| Blocked / not executed | **8** (S03, N04, N05, Semgrep, Gitleaks, ZAP, Tazapay sandbox, Verifone sandbox) |
| Accepted notes | 1 (FIA-07, not counted as passed) |
| Skipped | 0 |

Acceptance pass rate: 470 / 479 = **98.1 %** (target 100 %: **not met**).
Pass rate of executed tests: 470 / 471 = **99.8 %**.

Code coverage: not measured (no coverage-instrumented runner; no percentage is claimed). Functional
coverage: every API route was exercised without sign-in (round 1); signed-in customer, seller and staff
flows, checkout, payments by transfer, wallets, payouts, downloads and concurrency were exercised in
staging (round 2).

## Other observations

- `POST /api/track/events` shows `net::ERR_ABORTED` in the browser on page changes: the server answered 204; the browser cancels the beacon when the page changes. Not an error.
- One `502` for a product picture seen in the browser log was from an earlier page load; re-requested it answered 200 (supplier host slow on the first, uncached fetch). Not reproducible.

## Round 3 — final remediation (staging, tools, CI)

Tools added: gitleaks 8.30.1, Semgrep 1.188.0 (Python 3.12 venv), OWASP ZAP 2.17.1 (JDK 21), a local mock
of the courier / e-mail APIs, a second staging server instance (port 3101) on the same emulator data.
Full list with one line per test: COMPLETE_TEST_INVENTORY.md.

| # | Suite | Passed | Failed | Blocked | N/A | Before fix | Log |
|---|---|---|---|---|---|---|---|
| 21 | Round-3 suite (staff reach, courier, notifications, gateways off, Firebase sessions), 2 instances | 89 | 0 | 1 (F11) | 1 (E15) | 64 pass / 25 fail / 1 blocked / 1 N/A | `round3/round3-final.log`, `round3-before-fix.log` |
| 22 | Database rules per role (staging data) | 18 | 0 | 0 | 0 | 13 run: 3 pass / 10 fail | `round3/rules-after-fix.json`, `rules-before-fix.json` |
| 23 | Database rules test kept in the repo (synthetic data, CI) | 22 | 0 | 0 | 0 | — | `round3/ci-rules-test.log` |
| 24 | Round-2 suite re-run on the final code | 147 | 0 | 3 | 0 | — | `round3/staging-tests-final.log` |
| 25 | Admin route check (85 routes) | 1 | 0 | 0 | 0 | — | `scripts/check-admin-routes.mjs` |
| 26 | tsc / builds / npm audit (final code) | 3 | 0 | 0 | 0 | — | this report |
| 27 | Gitleaks history + tree, 3 key-restriction checks, staging password reset | 6 | 0 | 0 | 0 | — | GITLEAKS_SECURITY_REPORT.md |
| 28 | Semgrep (1 real finding fixed) | 1 | 0 | 0 | 0 | 48 findings | SEMGREP_SECURITY_REPORT.md |
| 29 | OWASP ZAP against staging (0 high, 0 confirmed) | 1 | 0 | 0 | 0 | — | OWASP_ZAP_REPORT.md |
| 30 | Production verification of round 3 | 0 | 0 | 1 | 0 | — | DEPLOYMENT_VERIFICATION.md |
| 31 | Tazapay / Verifone sandbox | 0 | 0 | 0 | 2 | — | PAYMENT_SECURITY_REPORT.md |

Before-fix runs used the old code (`38cb5da`) with the same tests: the 25 failures were the bugs FIA-12
(A01–A11), FIA-13 (T06–T06d, T12–T13b), FIA-14 (F07b, F14, F15–F18) and one test-script encoding fault
(T01). The before-fix logs still show that encoding fault in arrow characters; the final logs do not.

E05 / F09 (seller notification / revoked seller): the first round-3 run failed them because the test did
not enter the seller's emailed login code. The test setup was corrected (it reads the code from the mock
e-mail); no assertion was weakened and the login check stayed on. With the corrected setup they pass on
the old and the final code.

## Totals (all rounds, exact)

| Count | Number |
|---|---|
| Tests | **620** |
| Passed | **611** |
| Failed | **0** |
| Blocked | **5** (S2-S03, S3-F11 refresh-token revocation; S2-N04 real courier booking; S2-N05 real e-mail; T3-PROD-VERIFY) |
| N/A (justified, not passed) | **3** (S3-E15 WhatsApp order messages: not in this release; Tazapay and Verifone sandbox: gateways off) |
| Accepted note (not passed) | **1** (FIA-07) |
| Skipped | 0 |

Check: 611 + 0 + 5 + 3 + 1 = 620. Acceptance pass rate 611 / 620 = **98.5 %** (target 100 %: not met).
Pass rate of executed tests (passed + failed): 611 / 611 = 100 %.

Correction of the round-2 statistics: round 2 listed 479 tests, 470 passed, 8 blocked; 470 + 8 = 478.
The 479th was FIA-07, an accepted note, which is now shown in its own column and never counted as passed.
The 5 round-2 tool / sandbox tests that could not run then are replaced by their round-3 results.
