# Test Results — updated 2026-12-05

## Technical & security audit (2026-12-05, after the security fixes, server restarted)

| Suite | Executed | Passed | Failed | Notes |
|---|---|---|---|---|
| Live verification script, round 7 | 92 | 92 | 0 | 150 s, after restart |
| `scripts/safe-fetch-test.ts` (new) | 26 | 26 | 0 | SSRF guard |
| `scripts/csv-image-link-test.ts` | 11 | 11 | 0 | |
| `scripts/seller-signup-test.ts` | 8 | 8 | 0 | |
| `scripts/imported-pictures-test.ts` | 5 | 5 | 0 | |
| `scripts/shopify-import-test.ts` | 11 | 11 | 0 | |
| `ai-marketing/scripts/selftest.ts` | 10 | 10 | 0 | Final run. In 5 runs, 2 runs each had 1 different failure from a live network call: "Store feed … aborted due to timeout" and "Autopilot …". Re-timing the feed gave 22–82 ms; not reproduced, so recorded as an intermittent network failure, not fixed |
| New live probes | 7 | 6 | **1** | cancel → 429 after 20 ✔; respond-quote → 429 after 20 ✔; password policy min 8 ENFORCE ✔; CSP object-src/base-uri ✔; policy page renders, 0 console errors ✔; Seller and Admin pages 0 console errors ✔; **TLS 1.0/1.1 refused ✘ (still accepted, SEC-10)** |
| **Total** | **170** | **169** | **1** | |
| Blocked | 9 groups | — | — | REMAINING_VULNERABILITIES.md |

Other checks: `tsc --noEmit` 0 errors; `vite build` OK; `npm audit` 0 vulnerabilities; server log
after restart shows only the verification probes' expected entries.

Pass rate of executed tests: 169/170 = 99.4%. Counting the 9 blocked groups as not passed:
169/179 = 94.4%. The target of 100% is **not met** until SEC-10 is fixed and the blocked tests are run.

The earlier 2026-12-05 round follows.

---

## Final round (2026-12-05, commit `ffe08ee`)

| Suite | Executed | Passed | Failed | Skipped | Blocked |
|---|---|---|---|---|---|
| Live verification script, round 6 | 92 | 92 | 0 | 0 | 0 |
| Regression tests (csv-image-link 11, seller-signup 8, imported-pictures 5, shopify-import 11) | 35 | 35 | 0 | 0 | 0 |
| `scripts/supplier-price-test.ts` (manual tool) | 0 | 0 | 0 | 1 | 0 |
| Flows needing sign-in, real money or other devices | 0 | 0 | 0 | 0 | 8 |
| **Total** | **127** | **127** | **0** | **1** | **8** |

Pass rate of executed tests: 127/127 = 100%. Counting skipped and blocked: 127/136 = 93.4%.

Round 6 groups: Domain 7, SSL 2, DNS 4, robots/sitemap 5, Headers 6, Cache 4, Deploy 2,
Exposure 8, Catalog data 4, Product pages 2, Digital 6, Orders 15, Access 6, Database rules 11,
XSS 4, Links 1 (786 pages, 0 broken), SEO 1 (761 unique titles), Images 1 (60 load), Home
intro 2, Abuse 1 — all pass.

Also: tsc 0 errors; build OK; npm audit 0 high; product audit 761 products (9 missing pictures,
see PRODUCT_AND_CATEGORY_AUDIT.md); browser at 375 px with no sideways scrolling.

The 2026-12-04 results follow.

---

All numbers come from runs on 2026-12-04 against the live site (https://anokhashopinghub.shop)
and this repository at commit `7d2652f`.

## Summary

| Suite | Executed | Passed | Failed | Skipped |
|---|---|---|---|---|
| Live verification script, round 3 (final) | 89 | 89 | 0 | 0 |
| `scripts/imported-pictures-test.ts` | 5 | 5 | 0 | 0 |
| `scripts/shopify-import-test.ts` | 11 | 11 | 0 | 0 |
| `ai-marketing/scripts/selftest.ts` | 10 | 10 | 0 | 0 |
| `scripts/supplier-price-test.ts` | 0 | 0 | 0 | 1 (a manual tool that needs a supplier CSV file and a seller name; not an automated test) |
| **Total** | **115** | **115** | **0** | **1** |

Pass rate of executed tests: 115/115 = 100%.

| Check | Command | Result |
|---|---|---|
| TypeScript | `tsc --noEmit -p tsconfig.json` | exit 0, no errors |
| Production build | `vite build` | exit 0, 1943 modules, built in 4.21 s |
| Dependency audit | `npm audit` | 0 critical, 4 high, 4 moderate (see SECURITY_AUDIT_REPORT.md) |

## Rounds of the live verification script

| Round | Result | Notes |
|---|---|---|
| 1 | 81/88 | 5 order tests hit the 10-orders-a-minute limit (the limit worked); a test of an unused demo calculator; 5 duplicate product titles |
| 2 | 87/89, then 89/89 | First run: one 429 (test pacing) and one duplicate title left. Fixed the title logic and the pacing, then 89/89 |
| 3 | 89/89 | Final run after deploy, 122 s |

## Round 3 checks (89)

| Area | Checks | Result |
|---|---|---|
| Domain | main domain 200; www → 301 to the main domain keeping path and query; http → 301 https; no redirect loop; seller/admin/marketing answer | 7/7 |
| SSL | Let's Encrypt, trusted, valid to 2027-01-28 (54 days), main domain and www | 2/2 |
| DNS | main domain, www, seller and admin resolve (Cloudflare) | 4/4 |
| robots / sitemap | robots.txt names the sitemap and does not block the store; sitemap has 782 https URLs; seller subdomain blocks crawling | 4/4 |
| Security headers | HSTS max-age=31536000, X-Frame-Options SAMEORIGIN, CSP frame-ancestors 'self', nosniff, Referrer-Policy, no X-Powered-By | 6/6 |
| Cache / deploy | home page no-cache; service worker no-store; /assets 1-year immutable; catalog API 30 s; live bundle matches the local build | 5/5 |
| Exposure | /.env, /.git/config, /server.ts, /firebase-applet-config.json, /package.json, /.private/, /backup.zip → 404; `/media/..%2f.env` → 403 | 8/8 |
| Catalog data | 761 active products; no supplier, cost or download fields in the public API; old brand/spelling fixes still in place | 4/4 |
| Product pages | 20 sampled pages match the catalog (price, canonical link, title); visitors are sent to the product in the store | 2/2 |
| Digital products | marked DIGITAL; product, category and shop pages say "Instant download", no Cash on Delivery; COD and file-less orders refused | 6/6 |
| Order validation | empty cart, quantity 0 / negative / 1.5, 51 lines, unknown product, NoSQL object, bad e-mail, bad phone, no address, unknown payment method, COD abroad, forged token: all rejected (400/401); both retired calculators answer 410 | 15/15 |
| Access control | NoSQL lookup ignored; order details need the right token; cancelling someone else's order → 403; 233 API routes tried without sign-in: only the 25 public ones answer; forged admin/seller token → 401 | 6/6 |
| Database rules | 10 private collections closed without sign-in (403); writing products without sign-in → 403 | 11/11 |
| XSS | `<script>` in /p, /c, /s and ?q= is not echoed back | 4/4 |
| Crawl | 786 pages, 0 broken internal links; 761/761 product titles unique; 60 product pictures load | 3/3 |
| Abuse | order lookup returns 429 after 20 a minute | 1/1 |

Note: "COD abroad" is refused because the Pakistani phone number does not match the UAE
country. That check runs before the COD-country check, so either rule stops the order.

## Browser checks (Chromium, built-in browser)

| Page | Desktop | Mobile 375×812 |
|---|---|---|
| Store home, product, catalog, order tracking | loads, 0 console errors | no sideways scrolling, 0 broken images, 0 console errors |
| Seller Center (sign-in page) | loads, 0 console errors | not checked |
| Admin (sign-in page) | loads, 0 console errors | not checked |
| marketing.anokhashopinghub.shop | HTTP 200 | not checked |

## Manual end-to-end tests (owner approved)

| Test | Result |
|---|---|
| Guest Cash on Delivery order, then cancelled with the reason "Ordered by mistake" | Order made; total PKR 385 (135 + 250 delivery) worked out by the server; cancel worked |
| Download-only checkout | Address fields hidden; name, e-mail, country and mobile asked; server refuses a download that has no file (DOWNLOAD_NOT_READY) |

## Not tested

Sign-in / sign-up / OTP / Google sign-in, signed-in Seller and Admin screens, real online
payments, a real digital download, Safari / iOS / Firefox.
