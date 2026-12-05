# Blocked Test Resolution — Round 2 (2026-12-05)

This round re-ran the 9 blocked groups (B1–B9) from round 1 in an isolated staging environment, fixed
the bugs it found, ran regression, and recounted the pass rate test by test.

Verdict after this round: **BLOCKED** (0 failed, but 8 mandatory tests could not be executed; their
exact requirements are listed at the end).

## 1. The 9 blocked groups

| ID | Test group | Test IDs (round 2) | Environment used | Round-1 reason | Round-2 result |
|---|---|---|---|---|---|
| B1 | Signed-in role / IDOR tests | R01–R29, P01–P12 | Staging (emulators) | No test accounts allowed on production | **41 / 41 pass** after fix FIA-09 (11 failed before the fix) |
| B2 | Payments, checkout, wallets, commissions, payouts | C01–C29, C26b, W01–W14, W08b, W08c | Staging | No sandbox, no delivered orders | **46 / 46 pass** (manual transfers, COD, webhooks refused). Card gateway sandboxes (Tazapay / Verifone) **blocked** (2 tests) |
| B3 | Concurrency | K00–K06 | Staging | Intrusive, staging only | **7 / 7 pass** after fix FIA-11 (K03 failed before) |
| B4 | ZAP active scan | Z01–Z22 | Staging | Staging only; ZAP not installed | **22 / 22 ZAP-style probes pass**. ZAP itself **blocked** (download not approved) |
| B5 | Semgrep / Gitleaks | — | — | Not installed | **Blocked** (2 tests): download not approved. Round-1 equivalent scans still stand |
| B6 | Restore into an isolated database | restore-test | Staging (separate empty emulator database) | No second database | **Pass**: 1,696 / 1,696 documents identical after restore (9 non-personal collections) |
| B7 | Digital purchase and download authorisation | D01–D12 | Staging (synthetic digital product with a test file link) | The only digital product has no file | **12 / 12 pass** after fix FIA-09 (D10 failed before) |
| B8 | Courier and notifications | N01–N05 | Staging (keys blank) | Real side effects | **3 / 3 pass**; real courier booking and real e-mail / WhatsApp delivery **blocked** (2 tests) |
| B9 | Revoked / ended sessions | S01–S07, S02a, U01–U04 | Staging + unit tests | Needs a real session | **11 / 12 pass** after fix FIA-10; refresh-token revocation **blocked** (emulator limitation, 1 test) |

## 2. Staging environment (isolation)

| Item | How |
|---|---|
| Location | `%USERPROFILE%\anokha-runtime\staging` (outside the repository); app copied from commit `63ae675` with `git archive`, then the round-2 fixes |
| Database and sign-in | Firebase **Firestore + Auth emulators** (firebase-tools 15.38.1, Microsoft JDK 21) on 127.0.0.1:8181 / 9199, project id `demo-anokha-staging` (a `demo-` project can never reach a real Firebase project) |
| Server | Same server code on port 3100 (`STAGING_PORT`, staging copy only), `NODE_ENV=production`, no service account, e-mail / WhatsApp / Meta / Gemini / Maps keys blank, Turnstile = Cloudflare's published always-pass test keys, its own marketing key |
| Data | Copied from the verified backup: products, product_private, categories, counters, currency, store settings (contact fields replaced). Sellers with synthetic owner names / e-mails / phones. The 9 hidden products set to DRAFT as on production (752 real active products, as live). **No users, orders, tickets, logs, carts, seller private records, courier / AI / payment secrets were copied** |
| Accounts | Synthetic, created only in the Auth emulator: customer A, customer B, seller A, seller B, Admin, Order Manager, Product Manager, Super Admin (`*@staging.test`, random passwords kept only in the staging folder, not in this package) |
| Payments | Only manual methods (COD, NayaPay / Raast transaction IDs) and refused webhooks; no real money and no gateway call |
| Production | Not touched by any staging test. Production was changed only by the deployment of the fixes below |
| Scripts | `evidence/round2/staging-scripts/` (seed, prep, test suite, start scripts) |

Super-admin login check: the e-mail link cannot be sent in staging (no e-mail key), and R17 shows the
server then grants nothing. Completing the check was simulated exactly as the server does it (claim
`stepUp = [auth_time]`). The seller login check ran through the real code path with the Turnstile test key.

## 3. Bugs found and fixed

| ID | Severity | Found by | Problem | Fix (commit `8790fcc`) |
|---|---|---|---|---|
| FIA-09 | **Medium** (staff privilege) | P01–P09, D10 failed on the original code | A **Product Manager** could read and cancel any customer's order (incl. a paid download link) through `/api/orders/track` and `/api/orders/cancel`, read the order queue and order chats, add shipments / tracking events, and read sellers' wallets. An **Order Manager** could read sellers' wallets and supplier costs in the catalog. Cause: these routes checked "any admin role" instead of the role's own sections, and some admin paths had no section | `staffCanUse(decoded, area)` on the shared routes (track, cancel, quote, full catalog); `API_AREAS` now maps `/api/admin/wallet` → Sellers, `/api/admin/order-queue`, `/api/admin/order-chat`, `/api/orders/shipments`, `/api/orders/tracking-event` → Orders. The super admin also needs the finished login check on the shared routes |
| FIA-10 | Low | Code review (the emulator always checks revocation, so staging could not show it) | A disabled staff account or revoked sessions kept admin / seller API access until the ID token expired (up to 1 hour): `verifyIdToken` was called without a revocation check | `hasLiveSession()` in `server/stepUp.ts` (account disabled or sessions revoked after this sign-in → 401; cached 60 s; Firebase unreachable → as before). Used in `requireAdmin` and the seller guard. Unit tests U01–U04 |
| FIA-11 | Low | K03 failed on the original code; the same pattern found in payment approval | 3 parallel cancels of one order all answered 200 (stock was right, but each could send an e-mail / count a strike); 2 parallel payment approvals both went through | `applyOrderStatusWithStock(..., allowed)` re-checks the order inside the transaction; one cancel at a time per order. K03 and C26b pass |

Help guide `admin.team` updated in the same commit (what each role can reach; removal is immediate).

Test-script corrections during the round (not product bugs): rate limit of 10 orders / minute per visitor
(tests now use a different visitor address per request, as Cloudflare reports it; K00 checks the limit
itself), a wrong expectation on seller private-record reads (sellers may read their own), COD payout
expectation (own-courier COD money is with the seller, so the commission goes to the wallet — W08b), and
an emulator quirk with refreshed sign-in times (S02a).

Report correction: round 1 said order addresses are kept in `order_private`. They are on the order
itself; database rules let only the owner and admins read it (C07). DATABASE_SECURITY_REPORT.md corrected.

## 4. Results

`evidence/round2/staging-tests-before-fix.log` (original code), `staging-tests-final.log` (fixed code).

| Group | Tests | Passed | Failed | Blocked |
|---|---|---|---|---|
| B1 Roles / IDOR | 29 | 29 | 0 | 0 |
| B1 Team roles on shared routes | 12 | 12 | 0 | 0 |
| B2 Checkout and manual payments | 30 | 30 | 0 | 0 |
| B2 Wallets, commissions, payouts | 16 | 16 | 0 | 0 |
| B7 Digital download authorisation | 12 | 12 | 0 | 0 |
| Drafts excluded (staging catalog) | 5 | 5 | 0 | 0 |
| B3 Concurrency | 7 | 7 | 0 | 0 |
| B9 Revoked / ended sessions | 8 | 7 | 0 | 1 |
| B9 Session check unit tests | 4 | 4 | 0 | 0 |
| B4 ZAP-style probes | 22 | 22 | 0 | 0 |
| B8 Courier / notifications | 5 | 3 | 0 | 2 |
| **Staging suite** | **150** | **147** | **0** | **3** |
| B6 isolated restore | 1 | 1 | 0 | 0 |
| Live catalog reconciliation (items 7–9) | 15 | 15 | 0 | 0 |
| Not executable: Semgrep, Gitleaks, OWASP ZAP, Tazapay sandbox, Verifone sandbox | 5 | 0 | 0 | 5 |

Money checks that passed: order total = items + delivery − discount; prices from the database (a
browser price is ignored); commission = seller rate × (items − coupon); seller earning = base −
commission + delivery; own-courier COD delivery charges exactly the commission to the wallet, once;
deposit approval credits once under 3 parallel approvals; admin correction changes the balance exactly;
ledger adds up to the balance; payout = gross − return charges − wallet debt, recorded once under 2
parallel requests, and the order cannot be paid twice.

## 5. Hidden products and catalog (items 7–9)

| Check | Result |
|---|---|
| 9 hidden products deleted? | No: all 9 still exist as DRAFT (staging X01; production unchanged) |
| Public catalog / search / sitemap / seller shop / product page | None of the 9 (staging X02–X04; live `catalog-reconcile.log`) |
| Ordering a hidden product | Refused (C16) |
| Admin can still see them | Yes (X05) |
| Live active products | **752** (catalog API, all ACTIVE) |
| Pictures | 752 product pages read; **833** distinct pictures (main + gallery) all load; 0 products without a picture; 18 pictures shared |
| 752 vs 726 | 726 was the number of distinct **main** pictures (some products share one); counting galleries gives 833. Nothing is missing |

## 6. Regression after the fixes (live, commit `8790fcc` deployed)

| Suite | Result |
|---|---|
| TypeScript | 0 errors |
| Production build | OK |
| Unit test files (5) | all exit 0 |
| Live verification suite | 92 / 92 |
| Independent security probes | 101 / 101 |
| Round-1 fix verification | 9 / 9 |
| Catalog reconciliation | 15 / 15 |

## 7. Pass rate (exact test counts)

| Count | Number |
|---|---|
| Round 1 tests executed | 308 (307 passed, 1 accepted note FIA-07) |
| Round 2 new tests | 166 (163 passed, 3 blocked) |
| Mandatory tests not executable | 5 (blocked) |
| **Total tests** | **479** |
| Passed | **470** |
| Failed | **0** |
| Blocked / not executed | **8** |
| Accepted notes (not counted as passed) | 1 |
| Skipped | 0 |
| **Pass rate (all tests)** | **470 / 479 = 98.1 %** |
| Pass rate of executed tests | 470 / 471 = 99.8 % |

Target 100 %: **not met**, because of the 8 blocked tests.

## 8. What is needed to finish (exact requirements)

| Test | Requirement |
|---|---|
| S03 refresh-token revocation | A real (second, free) Firebase project for staging; the Auth emulator does not enforce it. This is Google's own check, not store code |
| N04 courier booking | The owner's "haan test karo" for one real Trax test booking (cancelled right after), or courier sandbox accounts |
| N05 e-mail / WhatsApp delivery | A staging Resend key (or the owner's OK to send one test e-mail to the owner's own address) and a WhatsApp test number |
| Semgrep, Gitleaks | Owner approval to download them (Gitleaks from GitHub releases, Semgrep via Python) into `anokha-runtime\staging` |
| OWASP ZAP | Owner approval to download ZAP and run it against staging only |
| Tazapay / Verifone sandbox | The owner's sandbox merchant accounts and keys (card payments are switched off on the live store today) |
