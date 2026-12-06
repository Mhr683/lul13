# Security Audit Report — Final Independent Verification (2026-12-05)

Scope: store, Seller Center, Admin, AI Marketing app, store server and APIs, Firestore, deployment.
Method: earlier results were not trusted; every control below was tested again on production with
non-destructive requests, or reviewed in code where live testing was not allowed. No passwords,
tokens or customer data were used or recorded.

## OWASP Top 10 (2021) / ASVS / API Security

| Area | How it was checked | Result |
|---|---|---|
| A01 Broken access control / API1 BOLA / API5 BFLA | 28 forged-token requests, 19 unauthenticated sensitive POSTs, other customer's order (lookup, details, cancel, picture upload), route crawl of all API routes, Firestore REST without sign-in (10 collections + write), static guard map of 235 route handlers | No unauthorized access found. Signed-in cross-account tests BLOCKED (B1) |
| A02 Cryptographic failures | TLS probe, certificates, HSTS, secrets in code/history | TLS 1.2/1.3 only, valid certificate, HSTS 1 year on store; **marketing lacked HSTS → fixed (FIA-04)**; tokens made with `crypto` (32 uses); `Math.random` only for record ids |
| A03 Injection (NoSQL, command, XSS) | NoSQL operator objects in order lookup and search, quote/regex payloads, script echo on pages, `dangerouslySetInnerHTML` review, `child_process` review | Refused / no data / no echo. The only HTML injection points escape everything except `**bold**`. `spawn` runs a fixed browser with fixed arguments (no shell) |
| A04 Insecure design | Order creation reads stock and writes in one transaction; prices from the server's product record; COD refused for downloads | OK by code review; concurrency not tested live (B3) |
| A05 Security misconfiguration | Headers on all hosts, CORS with a foreign Origin, file exposure (`.env`, `.git`, `server.ts`, traversal variants), malformed JSON | Headers present; no foreign origin allowed; nothing exposed; malformed input → 400. **Unknown `/api/...` answered the store page with 200 → fixed to a JSON 404 (FIA-03)** |
| A06 Vulnerable components | `npm audit` | 0 known vulnerabilities in 845 packages |
| A07 Identification & authentication | Forged JWTs (alg none, HS256, expired, garbage), OTP / step-up endpoints without a session, attempt limits in code | All refused; 5 code tries, 5 sends, 5 starts per 15 min, Turnstile captcha on start; password policy min 8 (Firebase). MFA off (SEC-13); team roles skip the extra check (FIA-08, no team accounts exist) |
| A08 Software & data integrity | Payment webhooks with no / wrong signature; marketing feed HMAC | Refused; HMAC with `timingSafeEqual` |
| A09 Logging & monitoring | Server log, audit log collection (1,241 entries), new `/api/health` | Present |
| A10 SSRF | Unit test of the SSRF guard (26 checks: private ranges, IPv6, mapped, redirects); download-by-URL endpoints need admin/seller sign-in (refused without) | OK |
| CSRF | APIs use `Authorization: Bearer` tokens, not cookies; the one form post (email-link confirm) carries a one-time secret | Not exploitable as classic CSRF |
| Brute force / abuse | Rate limits found on order lookup (20/min, live 429 shown), order create (10), cancel, quotes, uploads, support chat (10/min), contact form (5/min) | OK |
| File uploads | Return pictures: type checked by magic bytes, 8 MB limit, buyer check; KYC / wallet / media uploads need sign-in | OK |
| Mass assignment | Role change via profile with forged token refused; server derives actor from the verified token, never from the body (respond-quote code) | OK |
| Sensitive data exposure | Public catalog has no supplier / cost / download fields; private collections closed | OK |
| Exposed credentials | 308 commits scanned | 0 real secrets. Only public browser keys (Firebase web config, the old template Maps key removed in `1f47c34`) |

## Findings of this audit

| ID | Severity | File / line | Reproduction | Root cause | Fix | Verification |
|---|---|---|---|---|---|---|
| FIA-03 | Low | `server.ts:8106–8115` | `GET https://anokhashopinghub.shop/api/health` or any unknown `/api/x` → 200 with the store's HTML | The SPA fallback `app.get('*')` also caught `/api/*`; no health route existed, so earlier "health 200" checks were really the app shell | Real `/api/health` (JSON, no data) and a JSON 404 for any other unknown `/api` address, registered just before the fallback | `/api/health` → `{"ok":true}`; 3 unknown API paths → 404 JSON; live suite 92/92 |
| FIA-04 | Low | `ai-marketing/server/index.ts:22–23` | Response headers of `https://marketing.anokhashopinghub.shop/` had no HSTS and no CSP | Header middleware set only nosniff / referrer / frame / COOP | Added HSTS (1 year) and `frame-ancestors 'none'; object-src 'none'; base-uri 'self'` | Headers present after restart; marketing self-test 10/10 |

Business findings FIA-01 and FIA-02 are in TECHNICAL_AUDIT_REPORT.md.

## Status

Known unresolved Critical / High / Medium vulnerabilities: 0. Low hardening notes: SEC-12, SEC-13.
Info: FIA-08. Signed-in authorization tests, sandbox payments, concurrency and an active ZAP scan are
BLOCKED (no staging). The platform is **not** declared "completely secure"; see REMAINING_VULNERABILITIES.md.

## Round 2 summary (blocked-test resolution)

Isolated staging (Firebase emulators, `demo-` project, synthetic accounts, no personal data) executed the
round-1 blocked groups: 150 tests, 147 pass, 0 fail, 3 blocked; isolated restore exact; live catalog
reconciliation 15 / 15. Found and fixed FIA-09 (Medium: staff roles beyond their sections), FIA-10 (Low:
disabled / revoked sessions), FIA-11 (Low: parallel cancels / approvals). Still blocked: 8 tests (Semgrep,
Gitleaks, OWASP ZAP, card-gateway sandboxes, real courier booking, real e-mail / WhatsApp, refresh-token
revocation). Details: BLOCKED_TEST_RESOLUTION.md. Open: SEC-12, SEC-13 (hardening), FIA-08 / 06 / 07 (info).
## Round 3 — security findings and fixes

| ID | Severity | Finding | Status |
|---|---|---|---|
| FIA-12 | Medium | Limited staff roles reached other sections (courier keys / booking / labels with customer address and support tickets for Product Manager; product and category edits and bulk import for Order Manager; AI keys for both); unclassified routes open to all staff | Fixed (deny by default), staging-verified, **deploy pending** |
| FIA-13 | Medium | Duplicate courier bookings (3 parcels from parallel clicks, 4 across instances, retry after timeout) | Fixed (database claim + reconcile), staging-verified, **deploy pending** |
| FIA-14 | Low | Role cached 5 min; account check cached 60 s and fail-open | Fixed (fresh, fail closed), staging-verified, **deploy pending** |
| FIA-15 | Medium | Firestore rules let every staff role write catalog / orders / coupons / reviews / supplier data / e-mail log / tickets and read seller private data directly from the browser | Fixed in `firestore.rules`, emulator-verified, **publish pending** |
| FIA-16 | Info | All staff read orders (customer contact) for the Dashboard; Order roles read per-order supplier cost | Open, owner decision |
| FIA-17 | Low | Old, unused Firebase web key still accepted by Firebase Auth | Open, owner deletes it (credential change) |
| ZAP-01 | Low (hardening) | Store / admin CSP has no `script-src` / `default-src` / `form-action` | Open, plan in OWASP_ZAP_REPORT.md |
| SG-01 | Low | GCM tag length not enforced in the marketing vault | Fixed |

Tool results: gitleaks 0 real secrets (history and tree); Semgrep 1 real finding fixed, 47 reviewed;
ZAP 0 high, 0 confirmed vulnerabilities. Details in the three tool reports.
