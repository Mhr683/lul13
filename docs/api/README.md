# Connecting other systems to the store

The full reference (every address, field, permission and error) is made by the server itself, so it always
matches the running version:

- People: `https://anokhashopinghub.shop/api/v1/docs`
- Programs: `https://anokhashopinghub.shop/api/v1/openapi.json` (OpenAPI 3.0.3)

This file explains how to connect the usual tools. "Tested" below means tested from end to end on the
staging copy of the store with a program that speaks the same protocol. It does not mean that the
product named was opened and tried: that needs an account with each service.

## 1. Get a key

Admin → Integrations → **API & webhooks** → **New key**. Only the owner can do this.

0. Choose the program under "For which program". Its ON / OFF switch in "All platforms" then works for this key.
1. Begin with "Test data only (sandbox)". Such a key (`ahk_test_…`) sees made-up products and orders.
2. Choose only the permissions that the job needs.
3. Copy the key at once; it is never shown again. Keep it in the other system's credential store, not in a
   web page, app, sheet or chat.
4. When the test works, make a live key (`ahk_live_…`) for the same job and revoke the test key.

```
curl https://anokhashopinghub.shop/api/v1/me -H "Authorization: Bearer YOUR_KEY"
```

OAuth 2.0 (client credentials) is there for tools that ask for it:

| Field | Value |
|---|---|
| Token address | `https://anokhashopinghub.shop/api/v1/oauth/token` |
| Client id | the 12 letters and numbers after `ahk_live_` or `ahk_test_` |
| Client secret | the whole key |
| Scope | permissions with a space between them, e.g. `orders:read inventory:write` |

A token works for one hour and stops at once when its key is revoked. There is no "log in with Anokha"
for other people's accounts (authorization code flow).

## 2. Rules every connection should follow

- **Changes:** send an `Idempotency-Key` header with a new text for each change. After a timeout, repeat the
  request with the **same** text; it is then done only once. Stock changes are refused without it.
- **`RESULT_UNKNOWN`:** read the present state first. Use a new text only if the change is missing.
- **429 / 503:** wait the seconds in `Retry-After`.
- **403 `KEY_PAUSED`:** the owner switched this program off for now in Admin → Integrations. Do not ask for a new
  key: the same key and the same webhooks work again when it is switched on.
- **Reading orders:** do not read all orders again and again (there is a daily limit). Use a webhook, or
  `GET /events?cursor=…`, or `GET /orders?updated_since=…`.
- **Webhooks:** check the signature, answer 2xx within 10 seconds, and skip event ids you have seen.
- **Events while a program is switched off** are not sent by themselves later. The owner can send those of the last
  30 days with "Send missed events"; each event is sent once, with its first id.

## 3. Zapier

There is no Anokha app in Zapier's directory. Two ways:

**A. Your own private Zapier app** (building one is free; only people you invite see it). The code is in
[zapier-app](zapier-app): triggers New Order, Order Status Changed, Stock Changed; actions Change Order Status
and Set Stock. It checks the signature of every event by itself. On a computer with Node.js 22 or newer:

```
cd docs/api/zapier-app
npm install
npx zapier-platform-cli login
npx zapier-platform-cli register "Anokha Shopping Hub"
npx zapier-platform-cli push
```

`login` is done by the owner of the Zapier account. Afterwards the app is in the Zap editor, and asks for a key of
the store. State: the code was tested in Zapier's own test runner against the live API with a test key; it has not
been uploaded to a Zapier account yet.

**B. "Webhooks by Zapier"** (a paid Zapier feature):

- **Trigger:** "Catch Raw Hook" gives an address. Add it to the store with
  `POST /api/v1/webhooks` and `{"url": "…", "events": ["order.created"]}`, then
  `POST /api/v1/webhooks/{webhook_id}/test` sends an example for Zapier to learn the fields.
- **Action:** "Custom Request" with the method, the address and the header `Authorization: Bearer YOUR_KEY`.

## 4. Make

- **Trigger:** "Webhooks → Custom webhook"; add its address to the store as above.
- **Action:** "HTTP → Make a request" with the header `Authorization: Bearer YOUR_KEY`. "HTTP → Make an OAuth
  2.0 request" works with the values in section 1 (flow type: client credentials).

## 5. n8n

- **Credential:** "Header Auth" with the name `Authorization` and the value `Bearer YOUR_KEY`.
- **Trigger:** the "Webhook" node; switch on "Raw body" to be able to check the signature.
- **Action:** the "HTTP Request" node ("Import cURL" accepts the examples of the reference).

Examples to import (they hold no key; choose your credentials after the import). All three ran in n8n 2.50.16
against the live API with a test key:

| File | What it does | Credentials |
|---|---|---|
| [n8n-new-orders.json](n8n-new-orders.json) | Asks for new orders every 15 minutes, each order once. Works behind a router too | Header Auth |
| [n8n-signed-events.json](n8n-signed-events.json) | Receives events at once, checks the signature, passes over repeats. n8n must have a public https address; add that address with `POST /webhooks` | Crypto: its "Hmac Secret" is the `whsec_…` of the webhook |
| [n8n-woocommerce-stock.json](n8n-woocommerce-stock.json) | A stock change in a WooCommerce shop is written to the product with the same SKU | Header Auth, WooCommerce API |

The WooCommerce example takes simple products with counted stock only (no variations), and one direction only:
an order placed at Anokha does not lower the stock in WooCommerce. With two directions the same piece can be
counted twice, so plan that with care. n8n must be reachable for the WooCommerce shop.

## 6. ERP, CRM, marketplaces

| Need | Use |
|---|---|
| The ERP takes stock and orders | `GET /inventory`, `GET /orders?updated_since=…`, or webhooks. Ask from a few minutes before your last sync and pass over the ids you have: the clocks of two systems are never the same |
| The ERP pushes stock or tracking numbers | an **incoming address** (Admin → API & webhooks → "Incoming address"): signed `inventory.set` and `order.status` events |
| A CRM needs customers | `GET /customers`; full contact details only with the permission `customers:contact` |
| A marketplace needs the catalog | `GET /products`; Google, Meta and Pinterest already use the store's product feeds, not this API |
| One shop connects its own system | a key that "belongs to" that shop: it sees only that shop's products, stock and orders |

## 7. AI agents

**MCP (Model Context Protocol):** `https://anokhashopinghub.shop/api/v1/mcp`, transport "Streamable HTTP", header
`Authorization: Bearer YOUR_KEY`.

```
claude mcp add --transport http anokha https://anokhashopinghub.shop/api/v1/mcp --header "Authorization: Bearer YOUR_KEY"
```

- The agent sees only the tools its key has the permission for (begin with a test key and read permissions).
  Give a write permission only when a person approves each change in the agent's program.
- Product names, reviews and order texts are written by sellers and customers. The server tells agents to
  treat them as data, but an agent can still be misled by a text: the key's permissions are the real limit.
- Webhooks are not among the tools, because their answers hold secrets. Lists give at most 25 entries.
- Versions of the protocol: 2026-07-28, 2025-11-25 and 2025-06-18. No sessions, no streams.
- There is no OAuth login page. Programs that can only connect that way cannot use this address.

**Without MCP:** give the agent `openapi.json` and a key.

Every request of a key is in Admin → Integrations → API & webhooks, and changes are in the audit log.

## 8. What the API does not do

- No refunds, returns, payments, payouts, courier bookings, coupons, or making and deleting products: these
  stay in the admin console and Seller Center.
- No bank details, ID cards, supplier names or cost prices, for any key.
- A change that an admin's browser writes straight to an order in the database sends no webhook; changes
  through the console's status buttons, Seller Center, couriers and the API do.
- The sandbox follows the rules for orders and stock, but does not check product texts (such as phone numbers
  in a description) as the real store does.
- A page of `GET /orders?status=…` can hold fewer orders than `limit` while there are more: go on until
  `has_more` is false.
