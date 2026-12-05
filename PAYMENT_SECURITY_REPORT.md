# Payment, Wallet & Financial Security Report — 2026-12-05

No real payment, refund, payout or wallet change was made. Everything below comes from code review
of `server.ts` (orders), `server/cardPayments.ts`, `server/sellerWallet.ts`, `server/marketplace.ts`
(payouts) and `server/policy.ts` (returns), plus the live order tests.

## Controls verified

| Risk | Control | Where | Evidence |
|---|---|---|---|
| Customer changes the price | Prices, delivery and totals come from the catalog on the server; prices sent by the browser are ignored | `/api/orders/create` | Code review; guest test order priced by the server (2026-12-04: 135 + 250 = 385); old demo calculators answer 410 |
| Duplicate order (double tap) | Same cart within 30 s → 409 DUPLICATE_ORDER; button lock | `server.ts` order create | Code review |
| Overselling | Stock is taken in the same Firestore transaction as the order; `InsufficientStockError` refuses it | `applyOrderStatusWithStock` | Code review; 0 products with negative stock in the database |
| Fake "paid" notice | Tazapay: HMAC signature; Verifone IPN: HMAC; Payoneer (unsigned): only triggers a check with Payoneer's API. An order is marked paid only when the gateway's API confirms amount, currency and reference | `cardPayments.ts:191, 308, 385, 599–660` | Code review |
| Paid twice / processed twice | `settle()` changes a checkout once inside a transaction; late "paid" after expiry goes to REVIEW, never cancelled | `cardPayments.ts:499–560` | Code review |
| Amount differs | MISMATCH → order sent to the store for a manual check | `cardPayments.ts:551` | Code review |
| Payout paid twice | Payout re-checks every order and return charge inside the transaction (`ALREADY_PAID`) | `marketplace.ts:2103–2111` | Code review |
| Who can pay out / change wallets | Payouts, deposit approval, wallet adjust and rules: owner or ADMIN only (`requireFullAdmin`); manager roles cannot | `marketplace.ts:112`, `sellerWallet.ts:417–488` | Code review; 401 without sign-in |
| Wallet credited twice | Deposit approval checks `status === 'PENDING'` inside the transaction; ledger entries use fixed ids (`dep-<id>`, `pen-<seller>-<day>`) | `sellerWallet.ts:429–446, 208` | Code review |
| Escrow | Seller money is released only after the return window, and not while a return is open | `marketplace.ts:2092` | Code review |
| Payment secrets | JazzCash / Easypaisa secrets live in `settings_private/payment`, closed to browsers; the admin page only sees "set / not set" | `src/services/paymentSecrets.ts`, rules | Anonymous read of `settings/store_config`: no secret fields; `settings_private` → 403 |
| Seller sees others' money | `payouts` readable only by that seller or admins; `seller_private` only by that seller or admins | `firestore.rules:524–534` | Live 403 without sign-in |

## Public by design

`settings/store_config` shows the store's own bank / Raast / NayaPay account title and number,
because customers pay into them by bank transfer. It also shows the marketplace commission
percent. This is store information, not customer or seller data.

## Issues

No payment manipulation, double-processing or unauthorized wallet change was found in the code.
No issue in this area was changed today.

## Not tested (blocked)

| Test | Why |
|---|---|
| Real card / wallet payment and gateway webhooks end to end | Real money; gateway sandboxes need the owner's merchant sign-in |
| Payout, deposit approval, refund | Need Admin sign-in and would move real balances |
| Race test with parallel payments | Needs a staging database |
