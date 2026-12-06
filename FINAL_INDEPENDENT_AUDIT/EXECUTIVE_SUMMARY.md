# Executive Summary — Final Independent Security & Technical Verification

Project: Anokha Shopping Hub (store, Seller Center, Admin, AI Marketing) · Date: 2026-12-05/06
Round 3 code `63d172e` **deployed to production** (owner-authorized) on 2026-12-06 01:51–01:56 UTC from `4b89835`.

## Final verdict: **BLOCKED**

| Rule | Status |
|---|---|
| Mandatory tests failed | **0** |
| Mandatory tests blocked | **5**: S2-S03 + S3-F11 refresh-token revocation (need a separate test Firebase project), S2-N04 real courier booking (owner's separate OK), S2-N05 real e-mail delivery (owner's OK for one test e-mail), T4-ADMIN-LOGIN (owner signs in once) |
| Pass rate (mandatory applicable tests, blocked included) | **617 / 622 = 99.20 %** (626 entries − 1 note − 3 N/A) |
| Live store | **round-3 fixes live**: FIA-12, FIA-13, FIA-14, FIA-15, SG-01; live rules = tested rules |
| Unresolved Critical / High / Medium | **0 / 0 / 0** |

Not PASS: 5 mandatory tests cannot run without the owner. Not FAIL: no test fails.

## Round 4 (deployment) in short

1. Deploy: backup → build → server restart → rules publish → marketing restart; rollback files ready.
2. Production after deploy: live suite 92/92, security probes 101/101, earlier fixes 9/9, catalog 15/15
   (752 active, 9 hidden, 833/833 pictures), search, Store / Seller / Admin pages, no console errors.
3. CI: all 5 jobs passed on the deployed code; npm peer conflict fixed at the root (esbuild ^0.28,
   strict install passes).
4. CSP (ZAP-01): a report-only policy was built and passed staging (0 reports, suites 89/0 and 147/0), but
   the Semgrep CI job failed on that commit and the finding could not be identified in time, so the change was
   **reverted and not deployed**. ZAP-01 stays open (Low).
5. FIA-17: the old Firebase key is in no shipped build (only the current key); deleting it needs the owner's
   OK in Google Cloud Console → APIs & Services → Credentials (check the key's usage under Metrics first,
   then "Restrict key" to no APIs for a week, then delete).
## What round 3 did

1. **Admin permission matrix** for all 85 staff routes; unclassified routes now **deny by default**;
   a CI script fails the build if a route is left without a section (FIA-12, Medium).
2. **Role and session changes apply on the next request** on every server, read from the database; if
   the check cannot run the request is refused (503), never allowed (FIA-14, Low).
3. **One courier booking per order**, guaranteed by a database claim across servers and restarts; a
   timeout marks the booking "unclear" and blocks retries until staff check the courier portal
   (FIA-13, Medium; 3 parcels → 1 and 4 parcels → 1 in tests).
4. **Database rules follow the same role sections**, so a team member cannot bypass the server from the
   browser (FIA-15, Medium, found in round 3).
5. **Security tools run for real:** gitleaks (0 real secrets in the full history), Semgrep (1 real
   finding fixed), OWASP ZAP against staging only (0 high, 0 confirmed vulnerabilities).
6. **CI** for every push / pull request: typecheck, route check, builds, dependency audit, rules tests,
   gitleaks, Semgrep. GitHub Actions run #3 (`8081a13`): **all 5 jobs passed** (the first two runs
   exposed an npm peer conflict and a missing emulator config; both fixed in `1fb075d` / `8081a13`).
7. **Admin "?" help guide** updated (team roles, immediate role / account changes, courier "unclear").

## Acceptance targets

| Target | Required | Actual |
|---|---|---|
| Unresolved Critical / High | 0 | **0** |
| Unresolved Medium | 0 | **0 in code; 3 live until the deploy** (FIA-12, FIA-13, FIA-15) |
| Unresolved Low | 0 | FIA-17 (old Firebase key: owner deletes), ZAP-01 (CSP hardening), SEC-12, SEC-13 |
| Exposed credentials | 0 | **0** (staging test password reset; never in production) |
| Failed tests | 0 | **0** |
| Blocked tests | 0 | **5** |
| N/A (justified, not passed) | — | 3 (WhatsApp order messages: no such feature; Tazapay / Verifone sandbox: gateways off) |
| Acceptance pass rate | 100 % | **98.5 %** (611 / 620; accepted note FIA-07 and N/A not counted as passed) |
| Regression on the final code (staging) | 0 failures | **0** (round-3 89 / 0, round-2 147 / 0, rules 18 / 18 + 22 / 22, tsc, builds, audit) |
| Production deployment of round 3 | verified | **BLOCKED** (needs the owner's OK) |
| Existing functionality | preserved | preserved: no design, price, commission or feature change; no product drafted or deleted; no real payment, courier booking or customer message |

## Issues found and fixed (all rounds)

| ID | Severity | Issue | Status |
|---|---|---|---|
| FIA-01 – 05 | Low | Category, slider chip, API 404, marketing headers, 9 dead pictures | live |
| FIA-09 | Medium | Product / Order Manager over-reach (round 2) | live |
| FIA-10, FIA-11 | Low | Revoked sessions; parallel cancels | live |
| FIA-12 | Medium | Remaining staff over-reach; unclassified routes open | `63d172e`, deploy pending |
| FIA-13 | Medium | Duplicate courier bookings | `63d172e`, deploy pending |
| FIA-14 | Low | Cached roles / fail-open session check | `63d172e`, deploy pending |
| FIA-15 | Medium | Database rules not role-limited | `63d172e`, publish pending |
| SG-01 | Low | GCM tag length | `63d172e` (marketing app) |

## What the owner needs to do

1. **Authorize the deploy** ("deploy karo"): publish the new database rules and restart the store server;
   then the auditor verifies production and the verdict can be re-evaluated.
2. Sign in to Admin once after the deploy to confirm the login works.
3. Optional, to clear the other blocked tests: a test Firebase project (F11), one Trax test booking
   ("haan test karo"), one test e-mail to your own address.
4. Delete the old unused Firebase browser key in Google Cloud Console (FIA-17).

Package: 17 required reports plus the earlier round reports, `evidence/` (rounds 1–3), zipped as
`FINAL_INDEPENDENT_AUDIT.zip`. No passwords, keys, tokens or customer details are included.
