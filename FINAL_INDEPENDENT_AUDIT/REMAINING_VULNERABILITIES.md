# Remaining Vulnerabilities, Open Issues and Testing Limits — 2026-12-05 (after round 2)

Severity scale: Critical / High / Medium / Low / Info. "Open" means known and not fixed.

## Open issues

| ID | Severity | Type | Where | Issue | Why not fixed | What is needed |
|---|---|---|---|---|---|---|
| SEC-12 | Low (hardening) | Data protection | `seller_private` | Seller CNIC / bank details are protected by closed database rules and server-only access, but not encrypted again by the app | Needs a key-management decision | Optional: app-level encryption with a key outside Firestore |
| SEC-13 | Low (hardening) | Authentication | Firebase Auth | Firebase multi-factor sign-in is off. Super admin and sellers already need the store's own second step | Changes how the owner signs in | Owner decision |
| FIA-08 | Info | Authentication | `server/stepUp.ts`, `server.ts` requireAdmin | The extra login check applies to SUPER_ADMIN only; invited team roles sign in without it. Since round 2 their reach is limited to their sections and a disabled / removed account loses access at once | No team accounts exist today; owner decision | Require the check for ADMIN when the owner adds team members |
| FIA-06 | Info | SEO | SPA fallback | Unknown page addresses show the app's own "not found" view with 200 | Needs a server-side list of every page route | Optional |
| FIA-07 | Info | Data history | `orders` | One cancelled test order refers to a removed product; it keeps its own copy | Historical record | None |

## Resolved in this audit

| ID | Severity | Resolution |
|---|---|---|
| FIA-01 – FIA-04 | Low | Fixed in `2d2c483` (round 1) |
| FIA-05 | Low (data) | 9 products hidden (DRAFT, not deleted) on the owner's instruction; the seller still needs to add pictures |
| FIA-09 | Medium | Fixed in `8790fcc`: staff routes follow each role's sections (P01–P12, D10 pass) |
| FIA-10 | Low | Fixed in `8790fcc`: disabled / revoked staff and seller sessions refused (U01–U04, S04, S05) |
| FIA-11 | Low | Fixed in `8790fcc`: parallel cancels / approvals decided once (K03, C26b) |

Known unresolved Critical / High / Medium vulnerabilities: **0**. Exposed credentials: **0**.
Known unresolved technical bugs: **0**.

## Verification still blocked (8 tests)

| Test | Why blocked | Requirement |
|---|---|---|
| S03 refresh-token revocation | The Auth emulator does not enforce it (Google does, in production) | A real second Firebase project for staging |
| N04 real courier booking | Real side effect; needs the owner's "haan test karo" | Owner OK for one Trax test booking (cancelled after), or courier sandbox accounts |
| N05 real e-mail / WhatsApp delivery | Sends real messages; no staging keys | Staging Resend key / WhatsApp test number, or owner OK for one test e-mail to the owner |
| Semgrep | Not installed; download not approved | Owner approval to download |
| Gitleaks | Not installed; download not approved | Owner approval to download (round-1 gitleaks-style scan of 308 commits found 0 secrets) |
| OWASP ZAP | Not installed; download not approved | Owner approval to download and run against staging (22 ZAP-style staging probes passed) |
| Tazapay sandbox payment | Card gateways are off on the live store; no sandbox account | Owner's Tazapay sandbox merchant account and keys |
| Verifone sandbox payment | Same | Owner's Verifone sandbox account and keys |

Round-1 groups B1, B3, B6, B7, B9 (except S03) and most of B2, B4, B8 were executed in round 2 — see
BLOCKED_TEST_RESOLUTION.md. Because of the 8 blocked tests, **unconditional release approval is not given**.
