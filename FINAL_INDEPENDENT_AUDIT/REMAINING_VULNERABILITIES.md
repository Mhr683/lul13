# Remaining Vulnerabilities, Open Issues and Testing Limits — 2026-12-05 (after round 3)

Severity scale: Critical / High / Medium / Low / Info. "Open" means known and not fixed.

## IMPORTANT: round-3 fixes are not live yet

The round-3 fixes (FIA-12 … FIA-15) are committed (`63d172e`) and pass every staging test, but the
production deploy (server restart + publishing the new database rules) is **waiting for the owner's
authorization**. Until then the live store still has these issues. They matter only once team members
(Admin / Manager / Product Manager / Order Manager accounts) exist. At the round-1 data check the live
store had **one** staff account (the owner, SUPER_ADMIN) and no team accounts; FIA-13 (double courier
booking) can affect the owner too.

| ID | Severity | Issue (live until deployed) | Fixed in code |
|---|---|---|---|
| FIA-12 | Medium | Product Manager could change courier keys, book parcels, download labels (customer address), read / close support tickets; Order Manager could edit / delete products and categories and import in bulk; both could manage AI keys; unclassified staff routes were open to every staff role | `63d172e` (deny by default + new sections) |
| FIA-13 | Medium | One order could be booked several times with the courier (parallel clicks, two servers, retry after a timeout) | `63d172e` (database claim + UNCLEAR reconcile) |
| FIA-14 | Low | Role changes took up to 5 min to apply; the account check was cached 60 s and let requests through when Firebase could not be reached | `63d172e` (fresh reads, fail closed) |
| FIA-15 | Medium | Database rules let every staff role write products, categories, orders, coupons, reviews, supplier data, the e-mail log and support tickets directly from the browser, and read seller private (KYC / bank) data, bypassing the server's role sections | `63d172e` `firestore.rules` (publish pending) |

## Open issues (not fixed)

| ID | Severity | Type | Where | Issue | What is needed |
|---|---|---|---|---|---|
| FIA-17 | Low | Credentials | Google Cloud project | An old Firebase web key (key#2), removed from the code, is still accepted by Firebase Auth (Gemini / Maps refused). Same abilities as the public current key, but unused | Owner deletes the old browser key in Google Cloud Console → Credentials (production credential change: owner's OK required) |
| FIA-16 | Info | Data minimisation | `orders`, `order_private` | All staff roles can read order documents (customer name / phone / address) for the Dashboard; Order roles can read per-order supplier cost | Owner decision; needs a data-layout split |
| SEC-12 | Low (hardening) | Data protection | `seller_private` | Seller CNIC / bank details protected by closed rules and server-only access, not encrypted again by the app | Optional app-level encryption |
| SEC-13 | Low (hardening) | Authentication | Firebase Auth | Firebase multi-factor sign-in off; super admin and sellers already need the store's own second step | Owner decision |
| FIA-08 | Info | Authentication | `requireAdmin` | Extra login check for SUPER_ADMIN only | Require it for ADMIN when team members are added |
| FIA-06 | Info | SEO | SPA fallback | Unknown page addresses show the app's "not found" view with 200 | Optional |
| FIA-07 | Info | Data history | `orders` | One cancelled test order keeps a copy of a removed product (accepted note) | None |
| ZAP-01 | Low (hardening) | Browser protection | `server.ts` security headers | The store / admin Content-Security-Policy sets only `frame-ancestors`, `object-src`, `base-uri`; no `script-src` / `default-src` / `form-action` (ZAP Medium; no XSS found anywhere) | Report-only CSP first, then enforce, as its own tested release (OWASP_ZAP_REPORT.md) |

Known unresolved Critical / High vulnerabilities: **0**. Medium: **0 in code**, **3 live until the
deploy** (FIA-12, FIA-13, FIA-15). Exposed credentials: **0** (key#2 is a public-type key, not leaked
secret material).

## Resolved

| ID | Severity | Resolution |
|---|---|---|
| FIA-01 – FIA-04 | Low | Fixed in `2d2c483` (round 1), live |
| FIA-05 | Low (data) | 9 products hidden (DRAFT) on the owner's instruction, live |
| FIA-09, FIA-10, FIA-11 | Medium / Low / Low | Fixed in `8790fcc` (round 2), live |
| FIA-12 – FIA-15 | Medium / Medium / Low / Medium | Fixed in `63d172e` (round 3), staging-verified, **deploy pending** |
| Semgrep `gcm-no-tag-length` | Low | `ai-marketing/server/vault.ts` requires a 16-byte tag (`63d172e`) |
| Staging password in tool output | — | Reset; never in production |

## Verification still blocked or out of scope

| Test | Status | Requirement |
|---|---|---|
| S2-S03 / S3-F11 refresh-token revocation | BLOCKED | A separate test Firebase project (FIREBASE_AUTH_SECURITY_REPORT.md) |
| S2-N04 real courier booking | BLOCKED | Owner's "haan test karo" for one Trax booking, cancelled right after |
| S2-N05 real e-mail / WhatsApp delivery | BLOCKED | Owner allows one test e-mail to their own address, or a Resend test key |
| Tazapay / Verifone sandbox | N/A (gateways off; mandatory before switching on) | Owner's sandbox accounts |
| S3-E15 WhatsApp order messages | N/A (feature not in this release) | — |
| Production verification of round 3 | BLOCKED | Owner authorizes the deploy |
