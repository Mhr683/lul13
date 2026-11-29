import { normalizeSource } from '../src/services/productSource';

// Seller AI → "Supplier prices": finds each of a seller's products in the price lists (CSV) of the
// apps they buy from (HHC, Oshi, YourMart...) and works out supplier price + profit %.
//
// How a product is found, strongest first:
//   1. the supplier's product link saved with it (product_private.supplierProductUrl)
//   2. the SKU (saved supplier SKU, or the shop's own SKU)
//   3. the same picture: the supplier picture saved with it, or one of its pictures
//   4. the same name
//   5. a clearly most similar name (80%+ alike and ahead of the next row); 60-80% = "not sure", unchanged
// Descriptions are never used, and a product found once gets the supplier's link / SKU / picture saved
// (CostItem), so later files still find it after its name, description or photos were changed.
// Pure functions (no database): the route in server/sellerAi.ts and scripts/supplier-price-test.ts use it.

export type SupRow = { name: string; sku: string; link: string; images: string[]; cost: number; source: string; rawLink: string; rawSku: string; rawImage: string };
export type CostItem = { id: string; cost: number; supplierName?: string; supplierProductUrl?: string; supplierSku?: string; supplierImageUrl?: string };
export type PriceChange = { id: string; name: string; old: number; cost: number; price: number; how: string; big: boolean };

const str = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);
export const urlKey = (u: unknown) => {
  try {
    const x = new URL(String(u || '').trim());
    return `${x.hostname.replace(/^www\./, '')}${decodeURIComponent(x.pathname).replace(/\/+$/, '')}`.toLowerCase();
  } catch {
    return '';
  }
};
// "8.5-Inch" stays "8p5" (not "8" and "5"), so 6.5 and 8.5 inch are different words
const nameKey = (s: unknown) =>
  String(s ?? '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/(\d)\.(\d)/g, '$1p$2')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
const STOP = new Set(['and', 'with', 'for', 'the', 'of', 'in', 'on', 'to', 'a', 'an', 'new', 'best', 'quality', 'high', 'premium', 'original', 'pakistan', 'imported']);
const tokensOf = (s: unknown) => [...new Set(nameKey(s).split(' ').filter((w) => (w.length > 1 || /\d/.test(w)) && !STOP.has(w)))];
const likeness = (a: string[], b: string[]) => {
  const s = new Set(b);
  return a.length + b.length ? (2 * a.filter((w) => s.has(w)).length) / (a.length + b.length) : 0;
};
const hasDigit = (w: string) => /\d/.test(w);
// How alike a shop product's name and a supplier's name are (0-1). Numbers, sizes and model codes
// (8p5, 500ml, ym505, 3in1...) must agree: a number in both names that differs means another product.
// A short supplier name whose every word is in the shop's (longer, edited) name counts as alike.
const nameScore = (mine: string[], theirs: string[]) => {
  const a = new Set(mine);
  const b = new Set(theirs);
  const numsA = mine.filter(hasDigit);
  const numsB = theirs.filter(hasDigit);
  if (numsA.length && numsB.length && (!numsB.every((w) => a.has(w)) && !numsA.every((w) => b.has(w)))) return 0;
  const shared = theirs.filter((w) => a.has(w)).length;
  const dice = likeness(mine, theirs);
  const contained = theirs.length >= 4 ? (shared / theirs.length) * 0.9 : 0;
  return Math.max(dice, contained);
};

/** One row from the browser (already read from the CSV) → a checked supplier row, or null */
export function cleanSupplierRow(r: any): SupRow | null {
  const cost = Math.round(Number(r?.cost) * 100) / 100;
  const name = str(r?.name, 200);
  if (!(cost > 0) || cost > 10_000_000 || (!name && !r?.sku && !r?.link)) return null;
  const https = (u: unknown) => {
    const s = str(u, 980).replace(/^http:\/\//i, 'https://');
    return /^https:\/\//i.test(s) ? s : '';
  };
  const images = Array.isArray(r?.images) ? r.images.slice(0, 3) : [];
  return {
    name,
    sku: str(r?.sku, 80).toLowerCase(),
    link: urlKey(r?.link),
    images: images.map(urlKey).filter(Boolean),
    cost,
    source: str(r?.source, 40),
    rawLink: https(r?.link),
    rawSku: str(r?.sku, 80),
    rawImage: https(images[0]),
  };
}

export function matchSupplierPrices(rows: SupRow[], products: any[], supplierOf: (id: string) => any, profitPercent: number) {
  const byLink = new Map<string, SupRow[]>();
  const bySku = new Map<string, SupRow[]>();
  const byImage = new Map<string, SupRow[]>();
  const byName = new Map<string, SupRow[]>();
  const byToken = new Map<string, number[]>();
  const rowTokens: string[][] = [];
  const push = <T>(m: Map<string, T[]>, k: string, v: T) => {
    if (k) m.set(k, [...(m.get(k) || []), v]);
  };
  rows.forEach((r, i) => {
    push(byLink, r.link, r);
    push(bySku, r.sku, r);
    new Set(r.images).forEach((im) => push(byImage, im, r));
    push(byName, nameKey(r.name), r);
    const t = tokensOf(r.name);
    rowTokens.push(t);
    t.forEach((w) => push(byToken, w, i));
  });

  // 1st pass: sure matches (link, SKU, picture, same name)
  type Hit = { p: any; sup: any; row: SupRow | null; how: string };
  const hits: Hit[] = [];
  const takenRows = new Set<SupRow>();
  for (const p of products) {
    const sup = supplierOf(p.id) || {};
    const supplierName = String(sup.supplierName || '');
    const mine = tokensOf(p.name);
    // several rows for one key (colours sharing a picture, the same item in two files): rows from the
    // supplier the product is saved under first, then the row whose name is most like the product's
    const pick = (list: SupRow[] | undefined) => {
      if (!list?.length) return null;
      if (list.length === 1) return list[0];
      const same = list.filter((r) => supplierName && r.source && normalizeSource(r.source) === normalizeSource(supplierName));
      const pool = same.length ? same : list;
      return pool.reduce((best, r) => (nameScore(mine, tokensOf(r.name)) > nameScore(mine, tokensOf(best.name)) ? r : best), pool[0]);
    };
    const sku = String(p.sku || '').toLowerCase();
    const tries: [string, () => SupRow | null][] = [
      ['source link', () => pick(byLink.get(urlKey(sup.supplierProductUrl)))],
      ['SKU', () => pick(bySku.get(String(sup.supplierSku || '').toLowerCase()) || bySku.get(sku))],
      [
        'same picture',
        () => {
          for (const im of [sup.supplierImageUrl, p.primaryImage, ...(Array.isArray(p.images) ? p.images : [])].map(urlKey).filter(Boolean)) {
            const r = pick(byImage.get(im));
            if (r) return r;
          }
          return null;
        },
      ],
      ['same name', () => pick(byName.get(nameKey(p.name)))],
    ];
    let row: SupRow | null = null;
    let how = '';
    for (const [label, f] of tries) {
      row = f();
      if (row) {
        how = label;
        break;
      }
    }
    if (row) takenRows.add(row);
    hits.push({ p, sup, row, how });
  }

  // 2nd pass: the most alike name, only when clearly ahead of the next row and not a row another
  // product was surely found with
  const unsure: { name: string; maybe: string; score: number }[] = [];
  for (const h of hits) {
    if (h.row) continue;
    const mine = tokensOf(h.p.name);
    if (!mine.length) continue;
    const candidates = new Set<number>();
    for (const w of mine) {
      const list = byToken.get(w);
      if (list && list.length <= 800) list.forEach((i) => candidates.add(i)); // words in almost every row say nothing
    }
    let best = -1;
    let bestScore = 0;
    let second = 0;
    for (const i of candidates) {
      const s = nameScore(mine, rowTokens[i]);
      if (s > bestScore) {
        second = bestScore;
        bestScore = s;
        best = i;
      } else if (s > second) second = s;
    }
    if (best >= 0 && bestScore >= 0.8 && bestScore - second >= 0.06 && !takenRows.has(rows[best])) {
      h.row = rows[best];
      h.how = `similar name (${Math.round(bestScore * 100)}%)`;
    } else if (best >= 0 && bestScore >= 0.6) {
      unsure.push({ name: String(h.p.name).slice(0, 90), maybe: rows[best].name.slice(0, 90), score: Math.round(bestScore * 100) });
      h.how = 'unsure';
    }
  }

  const changes: PriceChange[] = [];
  const costs: CostItem[] = [];
  const notFound: string[] = [];
  const withVariants: string[] = [];
  const found: Record<string, number> = {};
  let unchanged = 0;
  for (const { p, sup, row, how } of hits) {
    if (!row) {
      if (how !== 'unsure') notFound.push(String(p.name).slice(0, 90));
      continue;
    }
    const kind = how.replace(/ \(.*/, '');
    found[kind] = (found[kind] || 0) + 1;
    // the supplier's price, and what finds this product next time (only what is new)
    const item: CostItem = { id: p.id, cost: row.cost };
    if (row.source && normalizeSource(row.source) !== normalizeSource(sup.supplierName)) item.supplierName = row.source;
    if (row.rawLink && !sup.supplierProductUrl) item.supplierProductUrl = row.rawLink;
    if (row.rawSku && !sup.supplierSku) item.supplierSku = row.rawSku;
    if (row.rawImage && !sup.supplierImageUrl) item.supplierImageUrl = row.rawImage;
    if (Number(row.cost) !== Number(sup.supplierCostPrice) || Object.keys(item).length > 2) costs.push(item);
    if (Array.isArray(p.variants) && p.variants.some((v: any) => Number(v?.price) > 0)) {
      withVariants.push(String(p.name).slice(0, 90));
      continue;
    }
    const price = Math.round(row.cost * (1 + profitPercent / 100));
    const old = Number(p.price) || 0;
    if (price === old) {
      unchanged++;
      continue;
    }
    changes.push({ id: p.id, name: String(p.name).slice(0, 90), old, cost: row.cost, price, how, big: old > 0 && Math.abs(price - old) / old > 0.5 });
  }
  return { changes, costs, unsure, notFound, withVariants, unchanged, found };
}
