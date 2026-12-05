# Regression Test Report — 2026-12-05

Run after the last fix (commit `ffe08ee`) and again after deploy.

## Automated regression tests (repository)

| Test file | What it protects | Result |
|---|---|---|
| `scripts/csv-image-link-test.ts` (new) | Whole picture links in CSV imports (ANK-024) | 11/11 pass |
| `scripts/seller-signup-test.ts` | Seller sign-up tax/IBAN/SWIFT checks (ANK-026) | 8/8 pass |
| `scripts/imported-pictures-test.ts` | Copying imported product pictures | 5/5 pass |
| `scripts/shopify-import-test.ts` | Shopify CSV import | 11/11 pass |
| **Total** | | **35/35 pass** |

Run each with `node --import tsx scripts/<file>`.

## Live regression (verification script, round 6)

92/92 checks pass against https://anokhashopinghub.shop. Every bug fixed on 2026-12-04 has a
check in this script and stayed fixed:

| Earlier fix | Check | Result |
|---|---|---|
| www → main domain, http → https | [Domain] | pass |
| HSTS, clickjacking headers | [Headers] | pass |
| Service worker not cached by Cloudflare | [Cache] | pass |
| Hidden paths 404 | [Exposure] 8 | pass |
| Digital: no COD, no file-less orders | [Digital] 6 | pass |
| Retired demo calculators answer 410 | [Orders] | pass |
| Unique product titles | [SEO] 761/761 | pass |
| No broken links | [Links] 786 pages | pass |
| Home page intro still served to Google, hidden while the app starts (ANK-022) | [Home] 2 | pass |

## Build and type checks

| Check | Result |
|---|---|
| `tsc --noEmit -p tsconfig.json` | 0 errors |
| `vite build` | OK; live bundle `main-CkeoEbbY.js` = local build |
| `npm audit` | 0 critical, 0 high (was 4 high) |

## Browser regression (Chromium)

Home, catalog, a category, product pages, bag, wishlist and order tracking at 375 px mobile: no
sideways scrolling, all network requests 200, no console errors except 502s seen only while the
server was restarting. Home page reloaded 3 times: no flash of plain text.
