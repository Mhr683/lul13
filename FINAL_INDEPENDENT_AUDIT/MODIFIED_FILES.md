# Modified Files — Final Independent Audit (2026-12-05)

Starting point: commit `1f47c34` (`main`, equal to `origin/main` at the start of this audit).

## Code

| File | Line(s) | Change | Why (finding) |
|---|---|---|---|
| `src/components/HeroSlider.tsx` | 7, 169–174 | Delivery chips on home-page slides follow the product type: physical = "Cash on Delivery", digital/software = "Instant download", other prepaid kinds = "Pay in advance"; "Free delivery" only for shipped products | FIA-02 |
| `server.ts` | 8105–8115 (health at 8106, API 404 at 8112) | New `GET /api/health` (JSON `{ok:true}`, no data, no database reads); any other unknown `/api/...` address now answers a JSON 404 instead of the store page with 200 | FIA-03 |
| `ai-marketing/server/index.ts` | 22–23 | Adds `Strict-Transport-Security: max-age=31536000` and `Content-Security-Policy: frame-ancestors 'none'; object-src 'none'; base-uri 'self'` | FIA-04 |

No help guide (`helpGuides*.ts`) change was needed: none of the changes is in the Admin or Seller apps.

## Data (production Firestore)

| Record | Field | Before | After | Finding |
|---|---|---|---|---|
| `products/prod-1793850448413-d6d3` ("Men's Winter Beanie Cap…") | `category` / `subcategory` | `Women's Accessories` / `Women's Fashion` | `Men's Clothing` / `Men's Fashion` | FIA-01 |
| same | `updatedAt` | previous ISO time | time of the fix (ISO string, same type) | FIA-01 |
| 9 products: `prod-1792036180194-3ste`, `prod-1792036180194-kiu2`, `prod-1792036180196-jnjs`, `prod-1792036180199-h53w`, `prod-1792036180201-c9eo`, `prod-1792036180201-db9o`, `prod-1792036180201-k0oy`, `prod-1792036180201-om6g`, `prod-1792036180201-pg2v` | `status` (+ `updatedAt`) | `ACTIVE` | `DRAFT` (owner: "listing se remove kr do"; done only after re-checking that each picture still failed) | FIA-05 |

A full Firestore backup was taken and verified **before** the change:
`%USERPROFILE%\anokha-runtime\backups\firestore\firestore-2026-12-05T19-11-58-184Z.json.gz` (kept outside the repository: it holds private data).

## Temporary files

`scripts/tmp-audit-read.ts` (read-only) and `scripts/tmp-audit-fix.ts` (the category change above) were created for this audit and deleted after use. Test scripts used for evidence are in the auditor's scratch folder, not in the repository.

## Not changed

Prices, commissions, business rules, design, features, security controls, user accounts and orders were not changed. No record was deleted.
