# API Security Report — 2026-12-05

## Inventory

235 Express API route handlers in `server.ts` and `server/*.ts` (full list with the guard found for each:
`evidence/route-guards.md`). Guard keywords found: ADMIN 68+, SELLER 60+, SUPER_ADMIN 8, signed-in 12+,
order/link token 13, HMAC key 6, webhook/signature checks, step-up token 6. 20 handlers (19 addresses; order create is registered twice) are public by
design (catalog categories, product reviews / questions / bought-together, shop pages, social proof,
store / payment / shipping capabilities, seller onboarding info, client error report, order create,
quote reply (needs order token or owner inside the handler), email-link confirm page, `/api/health`).
14 more are public but rate limited (carts, courier rates, exchange rates, maps, track events, questions, reactions…).

## Live tests (production, non-destructive)

| Check | Count | Result |
|---|---|---|
| Every API route called without sign-in (live suite route crawl) | all routes | only public ones answer |
| Forged / expired / garbage bearer tokens on protected routes | 28 | 28 refused |
| Sensitive POSTs without sign-in (wallet, payouts, team, secrets, products, media, KYC, orders, courier) | 19 | 19 refused |
| Return picture upload for someone else's order | 1 | 403 |
| CORS: foreign Origin, simple + preflight, 4 routes | 8 | no foreign origin allowed |
| Injection-style query input (NoSQL operators, quotes, huge numbers, template strings) | 7 | no 500, no data |
| Malformed JSON bodies | 8 | 400, never 500 |
| Webhooks without / with wrong signature (Tazapay ×2, Verifone) | 3 | not accepted |
| Order lookup rate limit | 1 | 429 after 20/min |
| Unknown API address | 3 | JSON 404 (after FIA-03) |
| Retired demo calculators | — | 410 (live suite) |

## Code review notes

- Seller identity always comes from the verified token (`requireSeller`), not the request body.
- Admin roles are read from the server's own record; team roles are limited to their admin areas.
- Guest order actions compare the order's secret token (rate limited). The comparison is a plain `===`; with the rate limits and 128-bit tokens this is not practically exploitable (note only).
- Marketing feed requests are signed (HMAC-SHA256 over time + method + path) and compared in constant time.
- Download-by-URL features go through the SSRF guard (`server/safeFetch.ts`).

## Fixed in this audit

FIA-03: unknown `/api/...` addresses returned the store page with 200 (now a JSON 404) and a real
`/api/health` was added. Details in SECURITY_AUDIT_REPORT.md.

## Not covered

Signed-in API behaviour per role (B1) and concurrent requests (B3): need a staging environment and
test accounts.
