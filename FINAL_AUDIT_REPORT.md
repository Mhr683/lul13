# Final Audit Report — Anokha Shopping Hub

Date: 2026-12-04 · Branch `main` · Final commit checked: `7d2652f` (the report files are committed on top of it)

Covers the store (anokhashopinghub.shop), Seller Center (seller.), Admin (admin.) and
AI Marketing (marketing.). Every result below comes from a command or browser check that was
run on 2026-12-04. Nothing is assumed. What could not be tested is listed under "Not verified".

## 1. How it was checked

| Round | What ran | Result |
|---|---|---|
| 1 — inspect and fix | Live verification script (88 checks), code review of the order, checkout, upload, auth and page code | 81/88. The 7 failures were looked into (section 3) |
| 2 — full regression | Same script, now 89 checks, after the fixes; TypeScript check; production build; 3 automated test suites; npm audit; browser checks (desktop and 375 px mobile) | 89/89, tsc 0 errors, build OK, 26/26 unit checks |
| 3 — final acceptance | Same 89 checks against the live site after deploy; live JS bundle compared with the local build | 89/89; live bundle `main-BlBUTVux.js` matches the local build |

## 2. Bugs found and fixed (today)

| # | Bug | Severity | Fix (commit) | Verified by |
|---|---|---|---|---|
| 1 | `www.` served a second copy of the site | Medium (SEO) | 301 to the main domain (`b415466`) | [Domain] www → 301 |
| 2 | Colour/size versions shared one page title | Low (SEO) | Title keeps the version part (`b415466`, `7d2652f`) | [SEO] 761/761 titles unique |
| 3 | "No brand" products showed the shop name as the brand | Low | Hidden on cards and pages (`b415466`) | Page check |
| 4 | /sell footer link opened a random category | Low | Opens the full catalog (`b415466`) | Link crawl |
| 5 | Digital product pages offered Cash on Delivery and shipping | Medium | Show "Instant download after payment", no shipping data (`d9a1f78`) | [Digital] /p check |
| 6 | http:// not sent to https://; no HSTS or clickjacking headers | Medium (security) | 301 to https, HSTS, X-Frame-Options, frame-ancestors (`2546a48`) | [Domain]/[Headers] checks |
| 7 | A double tap could make two orders | Medium | 30-second same-cart guard (server) and a button lock (client) (`2546a48`) | Code review |
| 8 | A digital product with no download link could be bought | High (customer loses money) | Refused with DOWNLOAD_NOT_READY; sellers cannot publish one (`2546a48`) | [Digital] order checks |
| 9 | Hidden/source paths (/.env, /.git/…) answered 200 with the store page | Low (no file was exposed, but it looked exposed) | 404 (`2546a48`) | [Exposure] 8 checks |
| 10 | Uploaded SVG/HTML files in /media could run as pages | Medium (security) | Sandbox CSP on those files (`2546a48`) | Header check |
| 11 | Rate-limit memory grew without limit | Low | Expired entries removed (`2546a48`) | Code review |
| 12 | Dependency advisories (sharp/libvips, body-parser, cross-spawn, fast-xml-parser) | High | Updated; `npm audit fix` (`2546a48`) | npm audit |
| 13 | Picture-copier test failed when the CDN served a different image type | Low (test) | Test accepts the served type (`2546a48`) | Test suite 5/5 |
| 14 | Digital product page said "Sold & shipped by" | Low | "Sold by" (`9e1530c`) | Page check |
| 15 | Digital products showed the parcel return text | Low | Working file or full refund text (`9e1530c`) | Page check |
| 16 | Customer policy did not cover digital products | Low | Point added to section 2 (`9e1530c`) | Page check |
| 17 | Cloudflare kept the old service worker for 4 hours after a deploy | Medium | `no-store` on the service worker (`efa3ab8`) | [Cache] check |
| 18 | Checkout asked for a street address for download-only carts | Medium | Address hidden for those carts; the server accepts them with a phone number (`e72cda0`) | Guest test order + browser |
| 19 | Unused demo calculators trusted a price sent by the browser and fake coupon codes | Medium (security) | Endpoints retired with 410 (`7d2652f`) | [Orders] 410 checks |
| 20 | 5 groups of products still had the same page title | Low (SEO) | Title picks a part only that product has (`7d2652f`) | [SEO] 761/761 unique |
| 21 | Category/shop pages of downloads said Cash on Delivery | Low | "Instant download after payment" (`7d2652f`) | [Digital] /c and /s checks |

Total: 21 found, 21 fixed and checked again. No critical vulnerability was found.

## 3. Round 1 failures and what they were

| Failure | Cause | Action |
|---|---|---|
| 5 × "429 Too many requests" on order tests | The test sent more than 10 orders a minute and the limit stopped it, which means the limit works | Test now waits 7 s between orders |
| "checkout total uses the catalog price" | `/api/checkout/calculate` was an unused demo endpoint | Retired (bug 19) |
| 5 duplicate titles | Look-alike products | Fixed (bug 20) |

## 4. Remaining items (not code bugs)

| Item | Why it is open | Who |
|---|---|---|
| TrendAura's crochet pattern has no download file yet | The seller must add the PDF link; until then the store will not sell it (by design) | Seller |
| Firebase SDK advisory (`@grpc/grpc-js`, 4 high in npm audit) | npm's only "fix" is downgrading firebase 13 to 9.14 (breaking); see SECURITY_AUDIT_REPORT.md | Wait for a Firebase update |
| Google Maps key should be limited to the store's domains | Done in Google Cloud Console, not in code | Owner |

## 5. Not verified (needs a person or a device)

- Sign-in, sign-up, OTP and Google sign-in (need a password or OTP; not typed by the auditor)
- Seller Center and Admin screens after sign-in (sign-in pages load; no console errors)
- Real online payments (card, wallets) and a real digital download (no digital product has a file yet)
- Safari, iOS and Firefox (tested in Chromium only, desktop and 375 px mobile)

A guest Cash on Delivery order was placed and cancelled on 2026-12-04 with the owner's OK
(total PKR 135 + 250 delivery = 385, priced by the server).

See TEST_RESULTS.md, SECURITY_AUDIT_REPORT.md and DEPLOYMENT_VERIFICATION.md.
