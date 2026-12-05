# Database Integrity Report — 2026-12-05

Database: Firestore (main). No records were deleted. No prices, commissions or balances were
changed. No dummy data was added to production.

## Checks run

| Check | Method | Result |
|---|---|---|
| Public catalog has no private fields | Read `/api/catalog/products` (761 products); look for supplier, cost and download-link fields | None present |
| Product ↔ category links | Every active product's category exists; 16 categories in use, 10 saved categories, all category pages 200 | Pass |
| Product prices shown = catalog price | Product page price compared with catalog price for all 761 products | All match |
| Unique product titles | 761/761 unique | Pass |
| Product pictures | First picture of every product fetched | 752 OK, **9 return 404** (REMAINING_ISSUES.md R-1) |
| Private collections closed | orders, users, order_private, seller_private, sellers, payouts, product_private, settings_private, audit_logs, admin_config read without sign-in | All 403 |
| Writes without sign-in | Write to products without sign-in | 403 |
| Order totals | `orders/create` prices from the catalog, ignores browser prices (code review + guest test order on 2026-12-04: 135 + 250 = 385) | Pass |
| Duplicate orders | Same cart within 30 s → 409 | Pass (code review) |

## Data changes made in this round

| Record | Field | Before | After | Why |
|---|---|---|---|---|
| `products/prod-1792036180192-z4yp` (Blackhead Suction Remover) | `videoUrl` | `/media/af132c9a8a59802813fe8f9a.mp4` | `''` | Video showed a different product (ANK-023) |
| `products/prod-1792036180195-ljz4` (Mesh Nebulizer) | `videoUrl`, `videoAi` | none | `/media/af132c9a8a59802813fe8f9a.mp4`, `false` | The video belongs to this product (owner's request) |

## Not checked

- Wallet, payout and commission ledgers against orders (needs Admin sign-in; Firestore rules
  correctly block reading them without it).
- Backup and restore drill (no staging database).
