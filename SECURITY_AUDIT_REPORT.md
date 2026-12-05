# Security Audit Report — updated 2026-12-05

Scope: store, Seller Center, Admin and AI Marketing (`server.ts`, `server/*.ts`, `src/`), Firestore
rules and data, Firebase Auth settings, Cloudflare edge, dependencies and git history. No secrets,
keys or customer data are in this report; scripts printed field names, counts and true/false only.

## Summary

| Item | Result |
|---|---|
| Critical vulnerabilities found | 0 |
| High | 0 open (4 dependency highs fixed earlier today) |
| Medium | 4 found today, 4 fixed (SSRF, password rule, no database backup, TLS 1.0/1.1 at Cloudflare) |
| Low | 7 found today, 7 fixed |
| Exposed credentials | 0 (git history: 304 commits scanned) |
| Dependency advisories | 0 (`npm audit`) |

## Findings of 2026-12-05

| ID | Severity | App | File:line / place | Root cause | Impact | Fix | Evidence | Status |
|---|---|---|---|---|---|---|---|---|
| SEC-01 | Medium | Server | `server.ts:1386`, `server.ts:5087`, `server/sellerAi.ts:1309` | Seller picture links fetched with no address check (SSRF) | Internal services / cloud credentials reachable | `server/safeFetch.ts` | safe-fetch-test 26/26 | Fixed |
| SEC-02 | Low | Admin, Seller | `server.ts:413`, `server/stepUp.ts:72, 502` | Logout removed the login check from the account, but an old token kept it for up to 1 h | A stolen admin token stayed useful after logout | The server also asks the account itself (60 s cache, cleared on logout) | tsc 0; code review. Live test needs the owner's sign-in | Fixed, live test blocked |
| SEC-03 | Medium | Auth | Firebase Auth project settings | No server-side password rule: the app asks for 8 characters, but Firebase's API accepted 6 | Weak passwords through direct API calls | Firebase password policy ENFORCE, minimum 8 (existing users unchanged) | Public policy endpoint: `minPasswordLength 8, ENFORCE` | Fixed |
| SEC-04 | Low | Auth | Firebase authorized domains | An old `*.trycloudflare.com` test address was still allowed for sign-in | Someone given that address later could host a sign-in page for this project | Removed; store domains, Firebase and AI Studio domains kept | Domain list re-read after the change | Fixed |
| SEC-05 | Low | Store | `src/components/StorePolicyPages.tsx:192` | Saved policy text was shown as HTML | A full admin's text could run script for customers | HTML is escaped; only `**bold**` is kept | Policy page renders, 0 console errors | Fixed |
| SEC-06 | Low | API | `server.ts:816` | No limit on cancel / respond-quote | Scripted load | 20/min | Live 429 after 20 | Fixed |
| SEC-07 | Low | All | `server.ts:605` | CSP had only `frame-ancestors` | Plugin objects / `<base>` injection not blocked | Added `object-src 'none'; base-uri 'self'` (scripts not limited, so payments and Maps keep working) | Live header; store, seller, admin load with 0 console errors | Fixed |
| SEC-08 | Low | Build | `package.json` | 4 moderate advisories (glob/minimatch) | Build machine only | `glob` override 15.0.0 | `npm audit` 0 | Fixed |
| SEC-09 | Medium | Database | — | Firestore (orders, sellers, wallet) was never backed up | Data loss on a mistake or account problem | `scripts/firestore-backup.ts` (backup, verify, restore); daily on the Oracle server (`deploy/oracle/backup.sh`) | See DATABASE_SECURITY_REPORT.md | Fixed |
| SEC-10 | Medium | Edge | Cloudflare | TLS 1.0 and 1.1 accepted | Old weak encryption allowed | Cloudflare Minimum TLS Version set to TLS 1.2 (owner signed in) | Probe after the change: TLS 1.0 and 1.1 refused, 1.2 and 1.3 accepted (main domain and seller.) | Fixed |
| SEC-11 | Low | Store | Google Cloud | Maps browser key not domain-limited | Key could be used on other sites (billing) | Looked for it in the owner's Google Cloud projects (Default Gemini Project, Anokha Hub Server): it is not there, so it belongs to another Google account. That project has no billing, so the key cannot run up charges; Google answers REQUEST_DENIED | Console credentials lists; live geocode call. With the owner's OK the key was removed from the code (`src/components/GoogleMapsAddressDetector.tsx`) and from `settings/store_config`; without a key checkout shows the free OpenStreetMap map at once and loads no Google script | Live checkout: map tiles from tile.openstreetmap.org, address fields present, 0 new console errors | Fixed (key removed) |

## Checks that passed

| Area | Evidence |
|---|---|
| Domain / HTTPS | www → 301 main; http → 301 https; HSTS 1 year; Let's Encrypt chain trusted, 54 days left; no redirect loop; 0 `http://` links on the home page |
| Headers | X-Frame-Options SAMEORIGIN, CSP frame-ancestors/object-src/base-uri, nosniff, Referrer-Policy, Permissions-Policy, no X-Powered-By, `no-store` on the service worker |
| Exposed files | `/.env`, `/.git/config`, `server.ts`, config, `package.json`, `/.private/`, backup zip → 404; `/media/..%2f.env` → 403 |
| Secrets in git history | 304 commits searched for private keys, Stripe/AWS/GitHub/Slack/Resend/Meta token shapes: none. Found only the Firebase web key and the Maps browser key, which are public by design. Never committed: `.env`, service-account files |
| Secrets in the built site | `dist/assets` searched: no server keys |
| Firestore rules | Default deny; role changes only by the super admin; customers cannot create orders directly; payouts, seller_private, order_private, settings_private closed (403 live) |
| Anonymous reads | products (761 active): no supplier, cost or download fields; settings/store_config: no payment secrets |
| Account enumeration | Firebase email-enumeration protection is on |
| Brute force | Firebase sign-in limits; step-up 5 starts per 15 min, limited code tries, captcha |
| Uploads | Type checked by first bytes, size limits, server-chosen names; SVG/HTML in /media sandboxed; ID documents in `.private` (never served) |
| Command / code injection | No `eval`/`new Function`; the only `spawn` (daily video) uses fixed arguments |
| XSS | `<script>` in /p, /c, /s and search not echoed |
| Logging | Errors logged without tokens; admin actions in `audit_logs` (cannot be edited or deleted under the rules) |

## Not tested

See REMAINING_VULNERABILITIES.md (sign-in flows, signed-in roles, real payments, ZAP/load tests).
