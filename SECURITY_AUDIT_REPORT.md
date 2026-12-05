# Security Audit Report — 2026-12-04, updated 2026-12-05

## Update 2026-12-05 (final round)

| Item | Result |
|---|---|
| `@grpc/grpc-js` high advisories (4) | **Fixed**: `package.json` override to `^1.13.6` (1.14.7 installed) without downgrading firebase (commit `ffe08ee`). `npm audit`: 0 critical, 0 high |
| Live security checks, round 6 | Headers 6/6, Exposure 8/8, Access 6/6, Database rules 11/11, XSS 4/4, Orders 15/15, rate limit 1/1 — all pass |
| Server log review | Errors only from test probes and internet scanners; `/%2e%2e/etc/passwd` returns the store page, no file content |
| Sign-in protection | Step-up and Turnstile unchanged |

The "Dependency advisories left open" table below is now down to the 4 moderate build-tool items.

---

Scope: the store server (`server.ts`, `server/*.ts`), Firestore rules, the public site and its
subdomains. No secrets, keys or customer data are included in this report. The checks read
keys on the server and printed only true/false.

## Result

| Item | Result |
|---|---|
| Critical vulnerabilities found | 0 |
| Security issues found and fixed | 6 (table below) |
| Remaining code vulnerabilities | 0 known |
| Remaining dependency advisories | 4 high (Firebase SDK → `@grpc/grpc-js`), 4 moderate (build tools only) |
| Manual configuration left | Limit the Google Maps browser key to the store's domains |

## Issues fixed

| Issue | Risk | Fix | Evidence |
|---|---|---|---|
| http:// served without moving to https; no HSTS | Traffic could be read or changed on the first visit | 301 to https, HSTS 1 year | `http://…/p/abc` → 301 https; HSTS max-age=31536000 |
| No clickjacking protection | Store could be shown inside another site to trick clicks | X-Frame-Options SAMEORIGIN, CSP frame-ancestors 'self' | Header checks pass |
| Uploaded SVG/HTML in /media could run scripts | Stored XSS | Sandbox CSP on svg/html/xml in /media (uploads are also checked by their first bytes) | Header check |
| Demo calculators trusted a browser-sent price and fake coupons | Misleading totals; abuse surface | Retired: 410 GONE. Totals are made only by `orders/create` from catalog prices | Both answer 410 |
| Hidden/source paths answered 200 | Looked exposed to scanners (no file content was served) | 404 | 8 exposure checks pass |
| Vulnerable packages (sharp/libvips/libheif, body-parser, cross-spawn, fast-xml-parser, glob, minimatch) | Known advisories | Updated | npm audit (before/after in commit `2546a48`) |

## Verified controls (live, 2026-12-04)

| Control | Evidence |
|---|---|
| Order prices are set by the server | `orders/create` reads prices from the catalog and ignores prices sent by the browser (code review); the guest test order was priced from the catalog |
| Order input checks | 13 bad orders refused (quantity, item count, unknown product, NoSQL object, e-mail, phone, address, payment method, country, forged token) |
| Duplicate orders | The same cart within 30 s gives 409 DUPLICATE_ORDER (code review) |
| Order privacy | Order lookup needs the order's token; NoSQL objects are ignored; cancelling someone else's order → 403 |
| API sign-in | 233 routes tried without sign-in: only 25 public routes answer; forged admin/seller tokens → 401 |
| Firestore rules | orders, users, order_private, seller_private, sellers, payouts, product_private, settings_private, audit_logs, admin_config: 403 without sign-in; writing products without sign-in: 403 |
| Public catalog | No supplier, cost or download-link fields |
| Rate limits | orders/create 10/min, orders/track and orders/updates 20/min (429 seen in tests) |
| XSS | Script tags in /p, /c, /s and search are not echoed |
| Files not served | /.env, /.git/config, server.ts, firebase-applet-config.json, package.json, /.private/, backup.zip → 404; path traversal in /media → 403 |
| Headers | nosniff, Referrer-Policy strict-origin-when-cross-origin, no X-Powered-By |
| Store sign-in protection | Step-up and Turnstile left unchanged |

## Dependency advisories left open

| Package | Advisory | Why it is left | Practical risk |
|---|---|---|---|
| `@grpc/grpc-js` ≤1.13.5 (inside `firebase` 13) | GHSA-m9gg-hp2v-232j (getAuthContext and certificates), GHSA-f596-whhp-79r4 (server error messages) | npm's only "fix" is downgrading firebase to 9.14.0 (breaking) | Low: the store does not run a gRPC server or use getAuthContext; the browser SDK does not use grpc-js |
| `vite-plugin-pwa`, `workbox-build`, `glob`, `minimatch` (4 moderate) | minimatch ReDoS / escape | The fix is a breaking downgrade of vite-plugin-pwa | Build time only; not shipped to visitors |

## Not tested

Sign-in, sign-up, OTP and Google sign-in flows (need a password/OTP), signed-in Seller and
Admin screens, and real payment gateways. These need the owner.
