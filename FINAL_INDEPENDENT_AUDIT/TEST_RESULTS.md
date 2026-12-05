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

## Totals

| Count | Number |
|---|---|
| Tests passed | **307** (1 + 1 + 1 + 61 + 92 + 101 + 9 + 10 + 14 + 4 + 1 + 9 + 1 + 1 + 1) |
| Tests failed | **0** (the picture check failed first and passed after the owner had the 9 products hidden) |
| Accepted notes | 1 (FIA-07) |
| Skipped | 0 |
| Blocked / not executed | **9 groups** (B1–B9 in REMAINING_VULNERABILITIES.md: signed-in role tests, sandbox payments, concurrency, ZAP, Semgrep/Gitleaks, isolated restore, digital purchase, courier/notifications, revoked session) |

Pass rate of executed tests: 307 / 308 = **99.7 %** (the 1 not counted as passed is the accepted note FIA-07).
Acceptance pass rate counting the 9 blocked groups as not passed: 307 / 317 = **96.8 %** (target 100 %: **not met**).

Code coverage: not measured. The project has no coverage-instrumented test runner, so no line or branch
percentage can be given honestly. Functional coverage: every API route was exercised without sign-in;
signed-in functionality was not exercised (B1).

## Other observations

- `POST /api/track/events` shows `net::ERR_ABORTED` in the browser on page changes: the server answered 204; the browser cancels the beacon when the page changes. Not an error.
- One `502` for a product picture seen in the browser log was from an earlier page load; re-requested it answered 200 (supplier host slow on the first, uncached fetch). Not reproducible.
