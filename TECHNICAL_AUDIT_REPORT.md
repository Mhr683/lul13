# Technical & Security Audit Report — 2026-12-05

Project: Anokha Shopping Hub (store, Seller Center, Admin, AI Marketing). Every result below was
produced by a command, script or browser check run on 2026-12-04/05. Unrun tests are listed as
blocked, never as passed.

## Five rounds

| Round | What ran | Result |
|---|---|---|
| 1 — Discovery | Code map (server.ts 7.7k lines + 33 server modules + rules), all `/api` routes, every outside fetch, uploads, redirects, HTML sinks; git-history secret scan; anonymous Firestore reads; read-only database audit; Firebase Auth settings; TLS probe; npm audit | Findings SEC-01 … SEC-11 |
| 2 — Security fixes | SSRF guard, live login-check on logout, password policy, stale sign-in domain, policy-page escaping, rate limits, CSP, dependency override | 9 fixed; 2 need the owner's sign-in |
| 3 — Technical | Firestore backup/verify/restore tool; Oracle daily backup; tsc; production build; server log review | tsc 0, build OK, no new server errors |
| 4 — Regression | 6 automated suites; full live verification script after restart | 61/61 unit checks + 10/10 marketing self-tests; 92/92 live |
| 5 — Final acceptance | Live headers, new rate limits, password policy, policy page, Seller and Admin pages in the browser; TLS probe; deploy check | All pass (TLS minimum fixed after the owner signed in to Cloudflare); open items listed below |

## Issues (this audit)

Full rows (file:line, root cause, impact, fix, evidence) are in SECURITY_AUDIT_REPORT.md and
API_SECURITY_REPORT.md.

| ID | Severity | Short | Status |
|---|---|---|---|
| SEC-01 | Medium | SSRF through seller picture links | Fixed (`server/safeFetch.ts`) |
| SEC-02 | Low | Old token kept the admin/seller login check after logout | Fixed (live test blocked: needs sign-in) |
| SEC-03 | Medium | No server-side password rule (6 characters accepted) | Fixed (Firebase policy, minimum 8) |
| SEC-04 | Low | Stale trycloudflare sign-in domain | Fixed (removed) |
| SEC-05 | Low | Policy text shown as HTML | Fixed (escaped) |
| SEC-06 | Low | No limit on cancel / respond-quote | Fixed (20/min) |
| SEC-07 | Low | Thin CSP | Fixed (object-src, base-uri) |
| SEC-08 | Low | 4 moderate build-tool advisories | Fixed (`glob` 15) |
| SEC-09 | Medium | No Firestore backup | Fixed (backup + verify + restore; daily on Oracle) |
| SEC-10 | Medium | TLS 1.0/1.1 accepted at Cloudflare | Fixed (minimum TLS 1.2; probe: 1.0/1.1 refused) |
| SEC-11 | Low | Maps key not domain-limited | **Open** — key is in another Google account (no billing, cannot cause charges) |

Earlier rounds (2026-12-04/05) fixed 27 more bugs: see FINAL_AUDIT_REPORT.md and BUG_FIX_REPORT.md.

## Technical error checks

| Check | Result |
|---|---|
| TypeScript (`tsc --noEmit`) | 0 errors |
| Production build (`vite build`) | OK; service worker generated |
| Server log after restart | Only expected entries from the verification probes (unknown product order, `/media` path-traversal 403) |
| Browser console (store, policy page, Seller, Admin) | 0 errors |
| Broken routes / links | 786 pages crawled, 0 broken |
| Failed network requests | none on the checked pages |

## Acceptance criteria

| Target | Result |
|---|---|
| Critical / high vulnerabilities | 0 / 0 |
| Medium vulnerabilities | 0 open |
| Low vulnerabilities | **1 open** (SEC-11) + 2 hardening notes (SEC-12, SEC-13) |
| Exposed credentials | 0 |
| Unauthorized access / payment manipulation / data leakage (found) | 0 |
| Production build errors | 0 |
| Required tests run | 170 run: 170 passed (TLS re-tested after the Cloudflare change) |
| Blocked tests | 9 groups (REMAINING_VULNERABILITIES.md) |
| SSL/HTTPS | Verified (minimum TLS 1.2) |
| Database integrity | Verified (DATABASE_SECURITY_REPORT.md) |
| Backup restoration | Backup read back and every document rebuilt; restore into an empty database not possible without staging |
| Payment security | Verified by code review; live payments blocked |
| Authentication / authorization | Verified by code review, settings and 401/403 tests; signed-in tests blocked |
| Latest deployment | Verified (DEPLOYMENT_VERIFICATION.md) |

**Production readiness is not declared unconditionally**: SEC-11 and the blocked tests remain.
