import { typeInfo, type ProductType } from '../src/services/productTypes';

// Which products of a shop are running out, and which of them the seller was not told about yet
// (server/sellerEngagement.ts sends the message, at most once a day). Works on products in memory: no reads.

export const LOW_STOCK_AT = 5;
const MAX_WATCHED = 1000;

export type LowProduct = { id: string; name: string; stock: number };

/** Live products with 5 or fewer pieces, sold out first. Downloads and services have no stock to run out. */
export function lowStockOf(products: any[]): LowProduct[] {
  return products
    .filter((p) => p.status === 'ACTIVE' && !p.adminHidden && typeInfo((p.productType || 'PHYSICAL') as ProductType).countsStock)
    .map((p) => ({ id: String(p.id), name: String(p.name || 'Product').slice(0, 80), stock: Math.max(0, Number(p.stock) || 0) }))
    .filter((p) => p.stock <= LOW_STOCK_AT)
    .sort((a, b) => a.stock - b.stock || a.id.localeCompare(b.id))
    .slice(0, MAX_WATCHED);
}

const mark = (p: LowProduct) => `${p.id}:${p.stock > 0 ? 'low' : 'out'}`;

/**
 * told: the marks saved after the last message. News is a product that ran low, or one that is now sold out.
 * A product that has enough stock again loses its mark, so the next time it runs low is news again.
 */
export function lowStockNews(products: any[], told: string[]): { low: LowProduct[]; news: LowProduct[]; tellAll: string[]; stillTold: string[] } {
  const low = lowStockOf(products);
  const known = new Set(told);
  const news = low.filter((p) => !known.has(mark(p)) && !(p.stock > 0 && known.has(`${p.id}:out`)));
  const lowIds = new Set(low.map((p) => p.id));
  return {
    low,
    news,
    // after a message: every product in it is known
    tellAll: low.map(mark),
    // without a message: only forget the ones with enough stock again
    stillTold: told.filter((m) => lowIds.has(m.slice(0, m.lastIndexOf(':')))),
  };
}
