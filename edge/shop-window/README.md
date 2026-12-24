# Shop window (Cloudflare Worker, free plan)

The store's server runs on one computer. While it answers, this Worker passes every request to it unchanged.
While it does not, the Worker shows the last saved copy of the **public** pages.

| | Store open | Store closed |
|---|---|---|
| Home, category, product, shop, policy, guide pages | from the server | saved copy with a notice, answered 200 |
| Search engines | from the server | the same plain page as saved, an address without a copy is 503 "come back later" |
| Checkout, orders, sign-in, every POST | from the server | 503 with a clear message; nothing is ordered |
| Admin, Seller Center, accounts | from the server | 503 "closed"; never saved, never shown |
| Back to normal | | by itself, within about 15 seconds of the server answering |

One lost request is not a closed store: before a copy is shown the server is asked for `/api/health`. If it answers,
a page is asked for once more; an order or any other change is never sent twice.

- `worker.js`: the whole Worker. No secret in it; it never uses a visitor's cookie or sign-in for a copy.
- The app side is `src/services/storeOpen.ts` and `src/components/StoreClosedNotice.tsx` (notice, checkout shut).
- Copies: made every 5 minutes, a few files at a time. The product list, prices and the home page are looked at
  on every run; crawler pages and descriptions take a few hours to go round. Copies older than 7 days are not shown.
- Free limits it stays under: 100,000 requests and 1,000 KV writes a day (copies stop at 900, the time of each look at 990), 50 requests per
  run. When the daily requests are used up, a route set to "fail open" goes straight to the store.
- Never saved: bank, IBAN and wallet details of the shop (they are in the public settings, for the checkout only).
- Pictures: the shop's logo and the others named in the saved home page first, then the first one of each product.
  A picture the store does not have is asked for once a day. `.avif` pictures are kept as they are (up to 300 KB): the
  store makes no small copies of them.
- Not saved: the second and later pictures of a product, reviews, questions and "bought together".

## Before it goes live

It is **not** deployed by CI or by the store's release. It needs the owner's own Cloudflare sign-in and approval:

1. Release the store version that contains the app side.
2. Create the KV namespace, put its id into `wrangler.toml`, deploy without a route, let the copies fill (one day).
3. Add the route `anokhashopinghub.shop/*` (only this host name) with "fail open".
   The server must keep unused connections longer than the tunnel does (`keepOpen` in `server.ts`), or single
   requests get lost while the store is open.
4. Look at the Worker's CPU time in the dashboard: the free plan allows 10 ms per request and per cron run.

Undo: delete the route. The store is then reached directly again, at once.
