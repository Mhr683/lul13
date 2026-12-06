# Deployment Verification — 2026-12-05

Evidence captured with fresh requests (`Cache-Control: no-cache`) on 2026-12-05 around 19:20–19:45 UTC.
Raw output: `evidence/http-dns-tls.log`, `evidence/live-verify-final.log`, `evidence/fixes-verification.log`.

| Item | Value | How checked |
|---|---|---|
| Source commit (fixes) | `2d2c483` on `main` (parent `1f47c34`); this report folder is added in the next commit | `git log` |
| Deployed code | The store server runs the repository working tree directly (no separate build server): restarted 2026-12-05 19:23:37 UTC (marketing 19:23:34 UTC) after the code change; the new routes answering proves the running process uses the changed code | process restart; new routes answer (`/api/health` JSON, unknown API → 404) |
| Front-end build | `dist/assets/main-B1E0ufNB.js`, built 2026-12-05 19:15 UTC; live `/` references the same file | live suite [Deploy] + HTML check |
| Service worker | live index revision = local build revision | live suite [Deploy] |
| Backend version | `server.ts` at `2d2c483` | live behaviour of the new routes |
| Build status | `tsc` 0 errors; `vite build` OK | `evidence/tsc.log`, `evidence/build.log` |
| DNS | apex, www, seller, admin, marketing → Cloudflare `104.21.30.81`, `172.67.172.130` | `dns.resolve4` |
| SSL | Let's Encrypt, CN `anokhashopinghub.shop`, valid to 2027-01-28 (53 days), trusted on all 5 hosts | TLS handshake |
| TLS versions | 1.0 / 1.1 refused; 1.2 / 1.3 accepted | TLS probe |
| HTTP codes | `/` 200; `www/...` 301 → apex (path + query kept); `http://` 301 → https; seller 302 → `/seller`; admin 302 → `/admin`; marketing 200; `/api/health` 200 JSON; unknown `/api/*` 404 | fresh requests |
| Security headers (store) | HSTS 1 year, CSP `frame-ancestors 'self'; object-src 'none'; base-uri 'self'`, X-Frame-Options SAMEORIGIN, nosniff, Referrer-Policy, Permissions-Policy, no X-Powered-By | fresh requests |
| Security headers (marketing) | now HSTS 1 year + CSP `frame-ancestors 'none'…`, X-Frame-Options DENY, nosniff, Referrer-Policy, COOP | fresh requests |
| CDN cache | Cloudflare: HTML / API `DYNAMIC`, `sw.js` `BYPASS`, `robots.txt` `HIT` (4 h) | `cf-cache-status` |
| robots.txt | 200 text/plain; allows the store, blocks `/seller`, `/admin`, `/api/`; names the sitemap | body |
| sitemap.xml | 200 `application/xml`, 781 `<loc>` entries, all https apex | body |
| Production API | catalog 200 (761 active products, 30 s cache), health 200 | fresh requests |
| Server log | Store server started cleanly after restart (health answered within 21 s) | restart check |

Not confused with crawler caches: every check above is a direct request to the live site, not a search
engine or third-party cache.

The audit report folder and `FINAL_INDEPENDENT_AUDIT.zip` are committed after `2d2c483` and pushed to
`origin/main` together with it.

## Round 2 deployment (2026-12-05)

| Check | Result |
|---|---|
| Commit deployed | `8790fcc` (on `main`, pushed); server files unchanged after the commit (`git status` clean for them) |
| Store server | Restarted: process started 20:26:43 UTC, after the last change to `server.ts` (20:20:12 UTC); `/api/health` 200 |
| Front end | Built from `8790fcc`; live `index.html` → `main-TIrYjDJZ.js` = local `dist/index.html`; live service worker revision = local (live suite [Deploy]) |
| Live product count | Catalog API: 752 products, all ACTIVE; 9 hidden products absent (catalog, bootstrap, sitemap, shop page, product pages) |
| Regression on live | 92 / 92 live suite, 101 / 101 security probes, 9 / 9 round-1 fixes, 15 / 15 catalog reconciliation (`evidence/round2/`) |
| AI Marketing app | Not changed in round 2 (process untouched) |
| Staging | Separate process on 127.0.0.1:3100 with emulators; never connected to the live database |
## Round 3 — deployment status: **BLOCKED (waiting for the owner's authorization)**

| Step | Status |
|---|---|
| Code committed | `63d172e` on `main` |
| Full regression before deploy (staging) | PASS: round-3 suite 89 / 0 fail / 1 blocked / 1 N/A; round-2 suite 147 / 0 fail / 3 blocked; database rules 18 / 18 and 22 / 22; admin route check; tsc 0 errors; both builds OK; npm audit 0 |
| Production Firestore rules publish | **Not done**: the auditor's attempt was stopped by the permission control; publishing production rules needs the owner's explicit OK. Live rules backed up first (`backups\rules\live-rules-2026-12-06T00-24-06-694Z.rules`) |
| Store server restart on `63d172e` | **Not done**, same reason. The live server (started 2026-12-05 12:26) still runs round-2 code `8790fcc` |
| Frontend bundle | The regression build (`vite build`) writes the `dist/` folder the live server serves, so the **round-3 browser code is already live**: help-guide text, the "booking unclear" screen state (shown only when the server answers `BOOKING_UNCLEAR`, which the old server never does) and the support-ticket poll limited to roles that have the Notifications section. All three work with the round-2 server; nothing breaks, but the help guide describes behaviour (instant role changes, single booking) that becomes true only after the server restart |

### Production check made now (read-only, 2026-12-05 16:40)

| Check | Result |
|---|---|
| `https://anokhashopinghub.shop/api/health` | 200 |
| Store home / robots.txt / sitemap.xml | 200 / 200 / 200 |
| Seller and Admin sites | 302 to their sign-in pages (as before) |
| Active products (public catalog API) | **752** (the 9 hidden products stay hidden) |

### To finish the deploy (owner says "deploy karo")

1. Publish `firestore.rules` (script compiles the rules with Firebase's test endpoint first, publishes, then
   reads the live rules back and compares with the repository).
2. Restart the store server (stop the `node` process with `--dns-result-order`; the watchdog restarts it in
   about 20 s on `63d172e`).
3. Verify: health, 752 products, drafts hidden, sitemap / robots / headers, Store / Seller / Admin
   reachable, owner signs in to Admin once, live rules = repository rules.
