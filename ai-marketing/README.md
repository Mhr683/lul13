# Anokha AI Marketing (the 4th application)

An independent marketing application beside the Store, Seller Center and Admin apps. It has its own
web server, dashboard, database, background worker and settings. It reads products from the store
through a signed, read-only internal API and never writes to the store.

## 1. What I found in the existing three apps (inspection, 2026-11-28)

| | Finding | What it means for app 4 |
|---|---|---|
| Code | One Node/TypeScript codebase: `server.ts` (Express, ~7,400 lines) plus React 19, Vite 8 and Tailwind 4 | App 4 uses the same stack (no new language or framework to learn), in its own folder and process |
| The three apps | One server and one build. The app is chosen by hostname (`seller.`, `admin.`, root) in `server.ts` and `src/portalBranding.ts` | App 4 is **not** added to this server. It runs as its own process on port 3003 |
| Sign-in | Firebase Auth (Google / e-mail). The server checks Firebase ID tokens (`requireAuth`, `requireAdmin`) and admin roles (`src/services/adminRoles.ts`) | Single sign-on: app 4 uses the same Firebase project, so the same account works. Roles are kept in app 4's own database |
| Data | Firestore (Firebase Admin), with a catalog copy in memory (`server/catalogStore.ts`) and JSON files in `.cache/` | Marketing data is kept **out** of Firestore, in app 4's own database |
| Hosting | The owner's Windows laptop runs `server.ts`. A Cloudflare Tunnel serves `anokhashopinghub.shop`, `seller.` and `admin.` (`%USERPROFILE%\.cloudflared\config.yml`) | Until a cloud server exists, app 4 also runs on the laptop (`deploy/run-local.ps1`). A Docker setup is ready for the cloud |
| Existing marketing | `server/socialManager.ts` (Admin → AI Social Manager), `server/dailyVideo.ts` and the canvas video renderer `src/services/videoRender.ts` | Kept unchanged. App 4 replaces them step by step (roadmap phase 2) |

## 2. Architecture

```
Store server (:3000)                     AI Marketing (separate process)
  server/marketingInternal.ts  ◄─HMAC──  ai-marketing/server/store.ts
  read-only product feed                  index.ts   API + dashboard (:3003)
                                          worker.ts  background worker(s)
Firebase Auth (same project) ◄─ID token─ auth.ts    single sign-on, workspace roles
                                          db.ts      own SQLite database (WAL), multi-tenant
                                          queue.ts   persistent job queue (leases, retries, pause)
                                          vault.ts   AES-256-GCM for social tokens
                                          publishers.ts  official APIs + assisted mode
```

**Isolation.** Social tokens, posts, jobs and logs live only in the marketing database
(`MARKETING_DATA_DIR`, currently `%USERPROFILE%\anokha-runtime\ai-marketing-data`). The store
gives out only what the feed returns, and only to calls signed with `MARKETING_INTERNAL_KEY`.

**SaaS-ready.** Every business row carries `workspace_id`. The database also holds:
- plans (internal, starter, growth, agency) with limits on accounts, posts, AI uses and people;
- monthly usage counters;
- roles: OWNER, ADMIN, EDITOR, VIEWER;
- invitations, clients (for agencies), subscriptions (table ready, payments pending) and white-label branding;
- Super Admins (`MARKETING_SUPER_ADMINS`).

The SQL is portable to PostgreSQL for a multi-server setup.

**Jobs survive restarts.** A worker takes a job with a 5-minute lease. If the worker or the server
stops, the lease runs out and another worker takes the job again. Retries wait 1, 4, 9 and 16 minutes.

A publish that was cut off half-way is **not** sent again automatically, because it could post twice. The
owner is asked to check the account first. Jobs that need a person (login expired, assisted platform,
verification) are **PAUSED**, the target shows "Needs you", and the owner gets an in-app notification and an e-mail.

**Platform policy.** Automatic publishing uses official APIs only. Passwords and website sessions of
social networks are **never stored on the server**, and the app never automates their websites. Their
terms forbid it, and it is exactly the security those platforms ask us not to bypass.

Where no official API is connected yet, an account is **Assisted**:
1. At publish time the job pauses.
2. The owner gets the ready post (media to download, caption to copy, button to open the platform).
3. He posts it himself, or with Claude in his own Chrome while he is present.
4. He presses "Posted".

## 3. Status (honest)

Legend: ✅ implemented and tested · 🟡 implemented, not yet tested end to end · ⏳ pending (planned phase) · ⛔ externally blocked

| Feature | Status | Notes |
|---|---|---|
| Separate app: own server, dashboard, database, worker | ✅ | Live at https://marketing.anokhashopinghub.shop (laptop, Cloudflare tunnel); started at sign-in by the "Anokha Store" task (`run-marketing.ps1`) |
| Signed read-only product feed from the store | ✅ | Self-test: wrong key refused; 715 postable products, prices, discounts, pictures (bytes), links, description |
| Single sign-on (same Firebase account) | 🟡 | Sign-in page works; `marketing.anokhashopinghub.shop` added to Firebase authorized domains. Owner must sign in once to confirm |
| Workspaces, roles, invitations, Super Admin, plans, usage limits | ✅ / 🟡 | Limits tested by the self-test; screens not yet used by a person |
| Token encryption (AES-256-GCM) | ✅ | Self-test: round trip and tamper detection |
| Persistent queue, retries, pause, crash recovery | ✅ | Self-test: lease, retry wait, pause, lease expiry recovery |
| Background worker as a separate process | ✅ | Self-test runs a real second worker process |
| Assisted publishing (TikTok, YouTube, Threads, X, Pinterest, LinkedIn, Snapchat, WhatsApp Channel) | ✅ | Self-test: TikTok job paused, target "Needs you", notification made |
| Facebook Page connection (official API) | ✅ | Read-only check passed: Page "Anokha Shopping Hub" connected in the marketing DB |
| Facebook publishing (text, photos, video) | 🟡 | Permission verified without a public post (`scripts/fbcheck.ts`: unpublished photo uploaded, read, deleted). **Not claimed working until a real post is made** |
| Autopilot (daily store video + 1-4 product posts a day, approval or fully automatic) | ✅ / 🟡 | Self-test: approval-mode draft with store pictures, AI text and product link, never made twice. Real daily run: from the next day after the owner switches it on |
| Daily video hand-off from the store (`DAILY_VIDEO_HANDOFF=marketing`) | 🟡 | Store feed tested (0 videos so far); first handed-off video at the next 3 pm run |
| Admin's old AI Social Manager | ✅ removed | Admin now shows an "AI Marketing app" link; old drafts in `.cache/social-manager.json` are no longer used |
| "?" help guides on every page | ✅ | Roman Urdu, 15 guides (`web/src/help.tsx`) |
| End-to-end API test on the live domain | ✅ | `scripts/apitest.ts`: 16/16 (sign-in, roles, products, media, upload, AI text, drafts, validation, all lists, Super Admin); publishes nothing |
| Instagram publishing (picture, carousel, Reel) | ⛔ | Instagram is not linked to the Facebook Page (checked). Owner must link it |
| AI captions (Gemini) | 🟡 | Same model the store already uses; first real use will confirm |
| AI pictures (Gemini image model) | 🟡 | Code done; not run yet (it costs money per picture) |
| Scheduling, calendar, posts list, analytics, activity log, notifications (in-app + e-mail) | 🟡 | Built; first real use after sign-in |
| Statistics refresh (FB / IG likes, comments, shares) | 🟡 | Runs 1 h and 24 h after publishing |
| Account health checks every 6 h | 🟡 | Notifies when a token expires |
| AI video generation in this app | ⏳ Phase 2 | Move the store's canvas video renderer (headless Chrome) into the worker |
| TikTok, YouTube, Instagram, Threads, X, LinkedIn through Upload-Post (approved posting service) | 🟡 | `server/uploadpost.ts`, Accounts → Upload-Post card (API key encrypted, accounts linked on Upload-Post's page with each platform's own OAuth login). Tested against a stand-in server (`scripts/uploadpost-test.ts`, 7/7: sends once, never twice on retry, expired login → Needs you, wrong key, YouTube needs video); the real API answered a wrong key with "Invalid API key". **No real post yet**: needs the owner's Upload-Post account (TikTok only on paid plans) |
| YouTube own Google OAuth upload | ⏳ | Not needed while Upload-Post is used. Unverified apps upload as **private** until Google's audit |
| TikTok own developer app | ⛔ | Not needed while Upload-Post is used; needs TikTok's audit |
| Facebook Login button (instead of pasting a token) | ⛔ | Needs a Meta app (App ID / secret) with App Review for `pages_manage_posts`, `instagram_content_publish` |
| Threads, Pinterest official APIs | ⏳ Phase 3 | App approvals needed |
| X, LinkedIn pages | ⛔ | Paid X API plan / LinkedIn partner approval |
| Subscription payments (billing) | ⏳ Phase 4 | Tables ready. Needs a payment provider account (e.g. card gateway) |
| Cloud server (runs with laptop off) | ⛔ | Docker files ready (`deploy/`), **not tested** (no Docker here). Needs a cloud server bought by the owner |
| `marketing.anokhashopinghub.shop` | ✅ | Tunnel route + DNS added; https health check answers |

## 4. Roadmap

- **Phase 0. Inspection and design (done).**
- **Phase 1. Foundation (done, this commit):**
  - app, database, sign-on, roles and plans;
  - store feed, queue and worker;
  - Facebook / Instagram API publishers, assisted mode;
  - AI captions and pictures;
  - dashboard: overview, create post, calendar, posts, accounts, products, media, analytics, automation, activity, notifications, settings and team, Super Admin;
  - self-test.
- **Phase 2. Content and Google:**
  - AI video in the worker (9-picture slides, voice), daily auto-drafts (moving the Admin's AI Social Manager here);
  - YouTube OAuth upload;
  - "Open AI Marketing" button in the Admin with one-click sign-on;
  - `marketing.` subdomain.
- **Phase 3. More platforms:**
  - Meta app with Facebook Login (OAuth) and App Review;
  - Threads and Pinterest APIs;
  - TikTok developer app and audit.
- **Phase 4. SaaS:**
  - payments and plan changes, invoices;
  - sign-up page for other businesses, per-workspace custom domain (white-label);
  - PostgreSQL and object storage for many servers.
- **Phase 5. Cloud:**
  - move app 4 (and optionally the store) to a cloud server with Docker;
  - monitoring and alerts, daily database backups.

## 5. Run

```powershell
npm run marketing:build                 # dashboard -> ai-marketing/dist
npm run marketing:server                # API + dashboard on :3003
npm run marketing:worker                # background worker (separate process)
node --import tsx ai-marketing/scripts/selftest.ts         # tests (uses a throw-away database)
node --import tsx ai-marketing/scripts/import-store-meta.ts # one-time: connect the store's Facebook Page
node --import tsx ai-marketing/scripts/apitest.ts https://marketing.anokhashopinghub.shop  # live API test (no publishing)
node --import tsx ai-marketing/scripts/fbcheck.ts           # Facebook permission check (unpublished photo, deleted)
node --import tsx ai-marketing/scripts/uploadpost-test.ts   # Upload-Post publishing against a local stand-in (posts nothing)
node --import tsx ai-marketing/scripts/post-once-test.ts    # the same post never twice, no false "connect it again" (local stand-in, posts nothing)
```

On this laptop, `deploy/run-local.ps1` keeps both running. Settings are in `ai-marketing/.env`
(never in git): `MARKETING_INTERNAL_KEY` must equal the store's `.env` value.
