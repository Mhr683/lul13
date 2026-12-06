# Executive Summary — Final Independent Security & Technical Verification

Project: Anokha Shopping Hub (store, Seller Center, Admin, AI Marketing) · Date: 2026-12-05
Round 1: `1f47c34` → `2d2c483`, `63ae675` · Round 2: `8790fcc` (live) · **Round 3: `63d172e`
(committed, staging-verified, deploy waiting for the owner's authorization)**

## Final verdict: **BLOCKED**

| Rule | Status |
|---|---|
| Mandatory tests failed | **0** |
| Mandatory tests blocked | **5**: refresh-token revocation (S2-S03 / S3-F11, needs a test Firebase project), real courier booking (S2-N04), real e-mail delivery (S2-N05), **production verification of round 3** (deploy not yet authorized) |
| Live store | still on round-2 code: **3 Medium issues fixed in code are not live yet** (FIA-12, FIA-13, FIA-15) |

The verdict is not PASS because the round-3 fixes are not deployed and verified in production, and
because 4 other mandatory tests cannot run without the owner's accounts / approvals. It is not FAIL
because no test fails on the final code.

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
