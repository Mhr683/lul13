# Deployment Verification — updated 2026-12-05

## Security audit deploy (2026-12-05, later)

| Item | Value | How checked |
|---|---|---|
| Code | Security audit commit on `main` (on top of `f978e58`), pushed | `git log` / `origin/main` |
| Server | Restarted 01:14 (laptop clock) with the new `server.ts`, `server/stepUp.ts`, `server/safeFetch.ts`, `server/sellerAi.ts` | New process start time; new CSP header live |
| Front end | Live `/assets/main-D4v7bZy9.js` = local build | [Deploy] check in round 7 |
| Headers | `Content-Security-Policy: frame-ancestors 'self'; object-src 'none'; base-uri 'self'` | Fresh request |
| Firebase Auth | Password policy ENFORCE, min 8; stale trycloudflare domain removed | Admin API read-back; public policy endpoint |
| Live checks | 92/92 + 7/7 new probes | TEST_RESULTS.md |
| Browser | Store, policy page, Seller Center, Admin: 0 console errors | Built-in browser |
| Cloudflare | Minimum TLS 1.2 (changed after the owner signed in); TLS 1.0/1.1 refused | TLS probe after the change |
| Logs | Only the verification probes' expected entries since restart | `server.log` |

Cached copies: the home page is `no-cache` and the service worker `no-store`, so the fresh
requests above came from the live server, not an old cached page.


## Final round (2026-12-05)

| Item | Value | How checked |
|---|---|---|
| Code commit | `ffe08ee` on `main`, pushed | `git log` / `origin/main` |
| Front end | Live `/assets/main-CkeoEbbY.js` = local build | [Deploy] check |
| Service worker | Live index.html revision `096aa8c1549facbae27ead35aff254a9` = local | Compared live `sw.js` with local |
| Server | Restarted after `server.ts` and dependency changes; `/api/health` 200 | HTTP check |
| SSL | Let's Encrypt, 54 days left | [SSL] check |
| Live checks | 92/92 | TEST_RESULTS.md |
| Data | Video moved from Blackhead listing to Mesh Nebulizer; visible live | Product page |

The 2026-12-04 deployment record follows.

---

## What is live

| Item | Value | How it was checked |
|---|---|---|
| Code commit | `7d2652f` "Retire demo calculators, unique product titles, digital shop/category text" | `git rev-parse HEAD origin/main`: both `7d2652fe808a822e501729f0740d9bdde38ccea7` |
| Server | Store server restarted after the last server change; `/api/health` → 200 | HTTP check |
| Front end | Live `/assets/main-BlBUTVux.js` = local `dist` build | Verification script [Deploy] check |
| Service worker | Sent with `no-store`, so visitors get a new deploy on their next page load | [Cache] check |
| Hosting | Cloudflare tunnel to the store server; DNS on Cloudflare | DNS check: 2 Cloudflare addresses each for the main domain, www, seller and admin |
| SSL | Let's Encrypt, valid until 2027-01-28 | TLS check |

## Live checks after deploy (round 3)

| Site | Result |
|---|---|
| https://anokhashopinghub.shop/ | 200; 761 active products; 786 pages crawled with 0 broken links |
| https://www.anokhashopinghub.shop/ | 301 → main domain (path and query kept) |
| http://anokhashopinghub.shop/ | 301 → https |
| https://seller.anokhashopinghub.shop/ | 302 → /seller; sign-in page loads with 0 console errors |
| https://admin.anokhashopinghub.shop/ | 302 → /admin; sign-in page loads with 0 console errors |
| https://marketing.anokhashopinghub.shop/ | 200 |
| /robots.txt, /sitemap.xml | 200; sitemap has 782 https URLs |

Verification script: 89/89 passed in 122 s (details in TEST_RESULTS.md).

## Build

| Step | Result |
|---|---|
| `tsc --noEmit` | 0 errors |
| `vite build` | OK, 1943 modules, 4.21 s |

## Database

Firestore is the main database. The rules are deployed and closed: 10 private collections
answer 403 without sign-in, and writing products without sign-in answers 403. No data was
deleted. Product prices were not changed. The only data written in testing was one guest COD
order, made and cancelled on 2026-12-04 with the owner's OK.

## Owner actions

1. TrendAura must add the PDF link to its crochet pattern. Until then the store does not sell it (on purpose).
2. Limit the Google Maps browser key to the store's domains in Google Cloud Console.
3. Test sign-in, OTP and a real online payment yourself once (the auditor does not type passwords or OTPs).
