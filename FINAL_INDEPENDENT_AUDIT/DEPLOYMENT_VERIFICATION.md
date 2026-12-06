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
## Round 3 — production deployment (authorized by the owner, 2026-12-05 17:51–17:56 laptop clock (UTC−8) = 2026-12-06 01:51–01:56 UTC)

### Before the deploy

| Check | Result |
|---|---|
| Code to deploy | `4b89835` on `main` = round-3 code `63d172e` + CI-only changes (`.github/workflows/security.yml`, emulator section of `firebase.json`) + reports. `git diff 63d172e 4b89835` outside the report folder touches no application file |
| GitHub CI on that code | Run #3 (`8081a13`) and run #4 (`4b89835`): **all 5 jobs passed** (typecheck + route check + builds, dependency audit, rules tests, gitleaks, Semgrep) |
| Untested changes | none: working tree clean for tracked files; untracked `.claude/`, `package-lock.json`, `voice-samples/` are not used by the server |
| Live versions before | Store server PID 2464 started 2026-12-05 12:26 (round-2 code `8790fcc`); live rules ruleset `f43f90f8…` (last changed 2026-10-31) = old rules without the role sections |
| Backups | Live rules source → `anokha-runtime\backups\rules\live-rules-2026-12-06T01-51-53-221Z.rules`; front-end build, `firebase.json`, `firestore.rules`, version note → `anokha-runtime\backups\deploy-r3-2026-12-05T17-51-53\` (45 files). Database backup of 2026-12-05 19:11 UTC (verified) unchanged — the deploy writes no data |
| Compatibility | The store server uses the Admin SDK (not limited by rules). The browser writes that the new rules narrow are staff writes only; the live store has one staff account (SUPER_ADMIN), which every new rule allows. The new rules also accept `WALLET_QR` orders, which the app already offers and the old live rules refused. `email_logs` is written only by the server (`serverEmailService.ts`) |
| Order of steps (no gap) | 1 front-end build (works with old and new server) → 2 server restart (Admin SDK, unaffected by rules) → 3 rules publish (only narrows staff browser writes) → 4 marketing app restart |

### Deploy

| Step | Result |
|---|---|
| 1 Front-end build | `vite build` from `4b89835` OK; bundle `main-B9XD7qnw.js` (same as the regression build) |
| 2 Store server | PID 2464 stopped → watchdog started PID 9364 at 17:53:32; `/api/health` 200 after 49 s |
| 3 Firestore rules | Production project / named database from `firebase-applet-config.json`; new ruleset `5f02c18b…` released; read back: **live rules = repository `firestore.rules`** (`evidence/round4/rules-release.txt`) |
| 4 AI Marketing | server + worker restarted (17:55), 200 — GCM 16-byte tag check (SG-01) live |

### After the deploy (production, read-only checks)

| Check | Result |
|---|---|
| `/api/health` | 200 `{"ok":true}` |
| Live suite | **92 / 92** (domains, DNS, TLS, headers, robots.txt, sitemap 772 URLs, catalog 752 active, unknown payment method refused, forged admin / seller tokens 401, closed rules for `seller_private`, `sellers`, `admin_config`) |
| Security probes | **101 / 101** |
| Earlier fixes (round 1) | **9 / 9** |
| Catalog reconciliation | **15 / 15**: 752 ACTIVE; the 9 hidden products absent from catalog, bootstrap, sitemap, product pages, shop page; **833 / 833 pictures load**; 0 products without a picture |
| Browser | Store home, search ("watch" → 26 results), Seller Center and Admin sign-in pages open with **no console errors** |
| Server log since restart | only the 400 / 404 answers caused on purpose by the probes (bad JSON, `..` path); no other error |
| Payment methods | unchanged code paths; unknown method refused (live suite); disabled Tazapay / Verifone refused (staging S3-G01…G15) |
| Admin sign-in by the owner | **waiting for the owner** (the auditor does not enter passwords or solve the robot check) |

### Rollback (prepared, not needed)

| Part | How | Proven |
|---|---|---|
| Rules | publish the saved file `live-rules-2026-12-06T01-51-53-221Z.rules` with the same release script, or Firebase Console → Rules → History → `f43f90f8…` → Restore | same script just published and read back |
| Server | `git revert 63d172e` (new commit) → restart (watchdog, ~50 s) | restart done in this deploy |
| Front end | copy `backups\deploy-r3-…\dist` back over `dist\` | files present (45) |
