# API Security Report — 2026-12-05

Scope: every `/api/*` route in `server.ts` and `server/*.ts` (store, Seller Center, Admin, payments).

## How it was checked

| Check | Method | Result |
|---|---|---|
| Sign-in required | 233 API routes called without a token (verification script [Access]) | Only the 25 public routes answer; the rest 401 |
| Forged tokens | Fake admin and seller tokens | 401 |
| Role checks | Code review of `requireAuth`, `requireAdmin`, `requireSeller`, `requireFullAdmin`, `requireSuperAdmin` | Roles come from the server's database, never from the browser. Team roles are limited to their own admin areas (`adminAreaOfPath`) |
| Order IDOR | Order lookup, details and cancel with another order's number | Need that order's secret token; wrong token → 403 |
| Input checks | 15 bad order bodies (quantity, item count, unknown product, NoSQL object, e-mail, phone, address, payment method, country, forged token) | All refused (400/401) |
| Mass assignment | Code review of seller product save, order create, user sync | Fields are picked one by one; price, role, status, commission and payout fields are never taken from the body |
| Rate limits | Live probes | orders/create 10/min, track/updates 20/min, **cancel and respond-quote 20/min (added today)**, support chat 10/min, tickets 5/min, step-up 5 starts/15 min |
| CORS | Code review | No `Access-Control-Allow-Origin` header is sent, so other websites cannot read API answers |
| Webhooks | Code review of `server/cardPayments.ts` | Tazapay and Verifone are HMAC-checked with a constant-time compare; Payoneer is unsigned, so its notice only makes the server ask Payoneer's API |
| Body size | `express.json` 10 MB; uploads have their own limits (9–60 MB) | Present |
| Redirects | All `res.redirect` calls | Fixed hosts or pictures already in the catalog; no open redirect |
| Error leakage | Error answers | No stack traces; the token error repeats Firebase's short reason ("expired") only |

## Issues found and fixed today

| ID | Severity | File:line | Endpoint | Root cause | Business impact | Fix | Evidence | Status |
|---|---|---|---|---|---|---|---|---|
| SEC-01 | Medium | `server.ts:1386` (`downloadAndStoreImage`), `server.ts:5087` (`makeSmallImage`), `server/sellerAi.ts:1309` (`fetchPicture`) | `/img/w*/…`, `/api/seller/media/archive`, `/api/media/*`, seller AI video | A seller can set any picture link. The server fetched it without checking the address, so a link (or a redirect) to `169.254.169.254` or `127.0.0.1` would make the server call its own private services. On the Oracle server, that address gives out the server's credentials | Server credentials or internal services could be reached | New `server/safeFetch.ts`: only public internet addresses, checked again on every redirect (max 4); used at all three places | `scripts/safe-fetch-test.ts` 26/26 (metadata, localhost, 10.x, 172.16–31, 192.168, IPv6 loopback/ULA/link-local, `file:`, `user:pass@` refused; public allowed) | Fixed |
| SEC-06 | Low | `server.ts:816` | `/api/orders/cancel`, `/api/orders/respond-quote` | No request limit; both need a long secret token, so guessing was already impractical | Extra load from scripted calls | 20 per minute per visitor | Live: requests 1–20 → 400, 21–22 → 429 on both | Fixed |

## Not tested

Signed-in Seller and Admin APIs with a real session (needs the owner's sign-in; no test accounts on
production). Seller-only routes were checked by code review and by the 401/403 answers without a session.
