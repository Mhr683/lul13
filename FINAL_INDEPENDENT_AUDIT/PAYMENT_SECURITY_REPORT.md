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
