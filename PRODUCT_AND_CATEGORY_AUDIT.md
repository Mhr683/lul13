# Product and Category Audit — 2026-12-05

Every active product in the live catalog was checked automatically.

## Totals

| Item | Count |
|---|---|
| Active products | 761 |
| Digital products | 1 |
| Categories in use | 16 |
| Saved categories | 10 |
| Sitemap URLs | 782 |

## Checks per product

| Check | Result |
|---|---|
| Product page `/p/<id>` answers 200 | 761/761 |
| Page title present and unique | 761/761 |
| Price on the page = catalog price | 761/761 |
| Availability shown matches stock | 761/761 |
| Category page exists and lists the product | 761/761 |
| Visitors are sent to the product inside the store | pass (sampled) |
| Video belongs to the product | 1 wrong video found and fixed (ANK-023) |
| Picture loads | **752/761 — 9 fail (404)** |

## Products with a missing picture

Cause: the CSV import cut the picture link at a comma or space (ANK-024, fixed for future imports).
The real picture file was never saved, so it cannot be repaired from our side. The seller must
upload the pictures again.

Seller: Attractive Shopping Mall (AV-PK-00001)

| # | Product ID |
|---|---|
| 1 | prod-1792036180194-3ste |
| 2 | prod-1792036180194-kiu2 |
| 3 | prod-1792036180196-jnjs |
| 4 | prod-1792036180199-h53w |
| 5 | prod-1792036180201-c9eo |
| 6 | prod-1792036180201-db9o |
| 7 | prod-1792036180201-k0oy |
| 8 | prod-1792036180201-om6g |
| 9 | prod-1792036180201-pg2v |

## Categories

All 16 category pages `/c/<slug>` answer 200 and list their products. The catalog filter
lists all categories (commit `3f50c96`). Category and shop pages of download-only items say
"Instant download after payment", not Cash on Delivery.
