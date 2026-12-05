# Payment & Financial Security Report — 2026-12-05

No real or sandbox payment was made. No order, refund, payout or wallet change was created.

## What was verified

| Area | Method | Result |
|---|---|---|
| Product prices in the catalog vs product pages | Live suite: sampled product pages match the catalog price | OK |
| Client-side price manipulation | Code review: order creation re-reads each product inside a transaction and prices lines with `linePrice(p, variantPrice(p.price, v), qty, …)` (`server.ts:3677`); the client's price is not used | OK (code) |
| Cart / order totals | All 10 stored orders: total = items + delivery − discount | OK |
| Overselling | Stock read and decremented in the same transaction (`server.ts:3764`) | OK (code); live race test BLOCKED (B3) |
| COD rules | COD order for a download refused (400); file-less download cannot be bought (400) | OK (live) |
| Payment webhooks | Tazapay without signature / wrong signature and Verifone IPN with wrong hash are not accepted | OK (live, 3/3) |
| Webhook integrity | Raw request bytes kept for the signature check (`server.ts:532–534`) | OK (code) |
| Duplicate payments / credits | Payment confirmations and wallet changes run in transactions (`server/cardPayments.ts` 2, `server/sellerWallet.ts` 3) | code review only |
| Payouts / wallet adjust / deposit approval | `requireFullAdmin` (SUPER_ADMIN or ADMIN); refused without sign-in (live) | OK |
| Payouts only after escrow | `escrowReleased(o)` and open returns excluded before a payout (`server/marketplace.ts` payouts) | OK (code) |
| Commission and seller earnings | Stored per order (`sellerEarning`); commission rules unchanged by this audit | not recalculated live (no delivered orders exist: all 10 are cancelled tests) |
| Refunds / returns | Admin decision route needs admin; return pictures need the buyer's order token | OK (access) |
| Digital download authorization | No digital product has a file yet, so no download could be tested (B7) | BLOCKED |
| Payment secrets | Stored in a private record; read/write only by SUPER_ADMIN | OK (access) |

## Blocked

Sandbox card / Tazapay / Verifone flows (B2), concurrent double-submit tests (B3), digital download
(B7). These need sandbox keys, a staging copy and a digital product with a file.

## Changes

None. Prices, commissions and business rules were not changed.

## Round 2 — payments in staging (no real money)

| Check | Result | Test |
|---|---|---|
| COD order: total = items + delivery − discount, price from the database, stock reduced | Pass | C01–C05, C13 |
| Commission = seller rate × (items − coupon); seller earning = base − commission + delivery | Pass (Rs 100 on Rs 2,000 at 5 %) | C06 |
| NayaPay without transaction ID refused; with ID waits for verification (not PAID) | Pass | C20, C21 |
| Only staff with the Orders section approve; no self-approval; second approval 409; two staff at once → one | Pass (C26b after FIA-11) | C22–C26b |
| A rejected-after-approval payment cancels the order and returns stock | By design (correction for a bounced transfer) | code review |
| Card payment refused while gateways are off; webhooks without a valid signature change nothing | Pass | C18, C27–C29 |
| COD abroad refused; downloads cannot be COD; a download without a file cannot be bought | Pass | C19, D01, D02 |
| Own-courier COD delivered → commission charged to the seller wallet once | Pass | W08b, W08c |
| Wallet deposits: duplicate TID 409, foreign screenshot refused, minimum Rs 100, parallel approvals credit once, ledger = balance | Pass | W02–W07, K05–K06 |
| Payout after the return window = gross − return charges − wallet debt; recorded once under parallel requests; order marked paid | Pass | W09–W14 |
| **Tazapay / Verifone sandbox end to end** | **Blocked**: gateways are off on the live store; needs the owner's sandbox accounts | — |