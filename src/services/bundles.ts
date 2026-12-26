import type { ProductVariant } from '../types/store';
import { productTypeOf } from './productTypes';
import { findVariant, hasVariants, variantPrice } from './productVariants';
import { effectivePrice, type FlashFields } from './promotions';

// Bundles: a shop sells some of its own products together at one price (Seller Center → Bundles).
//
// The cart keeps ordinary lines, so stock, delivery and returns work as for any order. When every part of a bundle is
// in the cart, the lines cost the bundle's price together. The cart and the server (server.ts, /api/orders/create)
// use the same function below, so a customer never sees a total the order does not have. The shop pays for it.

export interface BundlePart {
  productId: string;
  qty: number;
  /** One option of the product ("Red / Large"); empty = the customer chooses (all options cost the same) */
  variant?: string;
}

export interface Bundle {
  id: string;
  sellerId: string;
  name: string;
  parts: BundlePart[];
  /** Whole rupees for all parts together */
  price: number;
  active?: boolean;
  shopName?: string;
  createdAt?: string;
  usedCount?: number;
  stoppedByStore?: boolean;
}

export interface BundleLine {
  productId: string;
  sellerId: string;
  variant?: string;
  quantity: number;
  /** One piece, as the cart shows it (a running flash deal is already in it) */
  price: number;
  productType?: string;
}

export interface BundleUse {
  id: string;
  name: string;
  sellerId: string;
  /** How many times the bundle is in the cart */
  times: number;
  /** Rupees off */
  off: number;
}

export const MAX_BUNDLE_PARTS = 5;
export const MAX_BUNDLE_QTY = 10;
/** A bundle never takes off more than half: a typing mistake must not give products away */
export const MAX_BUNDLE_OFF = 0.5;

const paisa = (n: unknown) => Math.round((Number(n) || 0) * 100);
const rupees = (n: number) => `PKR ${Math.round(n).toLocaleString('en-US')}`;
const whole = (n: unknown) => Math.max(0, Math.floor(Number(n) || 0));

/** What the bundles take off this cart: rupees off each line (same order as `lines`), and which bundles count */
export function bundleSavings(lines: BundleLine[], bundles: Bundle[]): { offs: number[]; names: string[][]; uses: BundleUse[]; total: number } {
  const left = lines.map((l) => whole(l.quantity));
  const offs = lines.map(() => 0);
  const names: string[][] = lines.map(() => []);
  const uses: BundleUse[] = [];
  const inCart = new Set(lines.map((l) => l.productId));
  let open = bundles.filter((b) => b.active !== false && !b.stoppedByStore && b.price > 0 && b.parts?.length > 0 && b.parts.every((p) => inCart.has(p.productId)));

  // How often this bundle fits into what is left, and what it saves
  const fit = (b: Bundle) => {
    const rows = b.parts.map((part) => ({
      part,
      at: lines
        .map((_, i) => i)
        .filter((i) => {
          const l = lines[i];
          return (
            left[i] > 0 &&
            l.productId === part.productId &&
            l.sellerId === b.sellerId &&
            productTypeOf(l) === 'PHYSICAL' &&
            (!part.variant || String(l.variant || '').trim().toLowerCase() === part.variant.toLowerCase())
          );
        })
        .sort((x, y) => lines[x].price - lines[y].price || x - y),
    }));
    const times = Math.min(...rows.map((r) => (whole(r.part.qty) ? Math.floor(r.at.reduce((s, i) => s + left[i], 0) / whole(r.part.qty)) : 0)));
    if (!(times > 0)) return null;
    const take = new Map<number, number>();
    for (const r of rows) {
      let need = times * whole(r.part.qty);
      for (const i of r.at) {
        const n = Math.min(need, left[i]);
        if (n > 0) take.set(i, (take.get(i) || 0) + n);
        need -= n;
      }
    }
    const separately = [...take].reduce((s, [i, n]) => s + paisa(lines[i].price) * n, 0);
    const together = paisa(b.price) * times;
    const off = separately - together;
    if (!(off > 0) || off > separately * MAX_BUNDLE_OFF) return null;
    return { b, times, take, separately, off };
  };

  // The best bundle first; what it used cannot count for another one
  while (open.length) {
    const found = open.map(fit).filter((x): x is NonNullable<typeof x> => Boolean(x));
    if (!found.length) break;
    const best = found.sort((x, y) => y.off - x.off || (x.b.id < y.b.id ? -1 : 1))[0];
    let sum = 0;
    let given = 0;
    for (const [i, n] of best.take) {
      sum += paisa(lines[i].price) * n;
      const upTo = Math.round((best.off * sum) / best.separately);
      offs[i] += upTo - given;
      given = upTo;
      left[i] -= n;
      if (!names[i].includes(best.b.name)) names[i].push(best.b.name);
    }
    uses.push({ id: best.b.id, name: best.b.name, sellerId: best.b.sellerId, times: best.times, off: best.off / 100 });
    open = open.filter((b) => b.id !== best.b.id);
  }
  const total = offs.reduce((s, n) => s + n, 0) / 100;
  return { offs: offs.map((n) => n / 100), names, uses, total };
}

export type BundleProduct = FlashFields & {
  id: string;
  name: string;
  status?: string;
  stock?: number;
  sellerId?: string;
  productType?: string;
  variants?: ProductVariant[];
  /** its shop is on a break until this day */
  shopBackOn?: string;
};

/** Whether customers can buy the bundle now, in words for the shop; `separately` = the parts bought one by one */
export function bundleState(b: Bundle, productOf: (id: string) => BundleProduct | null | undefined): { ok: boolean; text: string; separately: number } {
  let separately = 0;
  let problem = '';
  for (const part of b.parts || []) {
    const p = productOf(part.productId);
    if (!p || p.status !== 'ACTIVE' || p.sellerId !== b.sellerId) {
      problem = problem || (p?.name ? `"${p.name}" is not on sale now` : 'A product is not in your shop any more');
      continue;
    }
    const base = effectivePrice(p);
    let price = base;
    let stock = Number(p.stock) || 0;
    if (productTypeOf(p) !== 'PHYSICAL') problem = problem || `"${p.name}" is not sent by courier, so it cannot be in a bundle`;
    if (hasVariants(p)) {
      if (part.variant) {
        const v = findVariant(p, part.variant);
        if (!v) problem = problem || `"${p.name}" has no option "${part.variant}" any more`;
        price = variantPrice(base, v);
        stock = v ? v.stock : 0;
      } else {
        const prices = p.variants!.map((v) => variantPrice(base, v));
        price = Math.min(...prices);
        if (prices.some((x) => x !== prices[0])) problem = problem || `The options of "${p.name}" have different prices, so one option must be chosen`;
        stock = Math.max(...p.variants!.map((v) => Number(v.stock) || 0));
      }
    } else if (part.variant) problem = problem || `"${p.name}" has no options any more`;
    if (p.shopBackOn) problem = problem || 'The shop is on a break';
    if (stock < part.qty) problem = problem || `"${p.name}" is out of stock`;
    separately += paisa(price) * whole(part.qty);
  }
  separately /= 100;
  if (b.stoppedByStore) return { ok: false, text: 'Stopped by the store', separately };
  if (b.active === false) return { ok: false, text: 'Off', separately };
  if (problem) return { ok: false, text: problem, separately };
  if (!(b.price < separately)) return { ok: false, text: 'The products cost no more than this one by one now', separately };
  if (b.price < separately * (1 - MAX_BUNDLE_OFF)) return { ok: false, text: 'The bundle would cost less than half of the products now', separately };
  return { ok: true, text: 'Working', separately };
}

/** Reads the form of a new bundle. The products and the price are checked against the shop's own list. */
export function readBundle(body: any, sellerId: string, productOf: (id: string) => BundleProduct | null | undefined): { error: string } | { bundle: Pick<Bundle, 'name' | 'parts' | 'price' | 'sellerId'> } {
  const name = String(body?.name ?? '').slice(0, 200).replace(/\s+/g, ' ').trim();
  if (name.length < 3 || name.length > 60) return { error: 'Give the bundle a name (3 to 60 letters), for example "Eid gift set".' };
  if (/[<>]|https?:|www\./i.test(name)) return { error: 'The name cannot have links or the signs < and >.' };
  if (/\d[\d\s-]{6,}/.test(name)) return { error: 'The name cannot contain a phone number.' };
  const raw = Array.isArray(body?.parts) ? body.parts : [];
  if (!raw.length) return { error: 'Choose the products of the bundle.' };
  if (raw.length > MAX_BUNDLE_PARTS) return { error: `A bundle can have at most ${MAX_BUNDLE_PARTS} different products.` };
  const parts: BundlePart[] = [];
  for (const r of raw) {
    const productId = String(r?.productId ?? '').slice(0, 128);
    const qty = Number(r?.qty);
    const p = productId ? productOf(productId) : null;
    if (!p || p.sellerId !== sellerId) return { error: 'One of the products is not in your shop. Please choose it again.' };
    if (parts.some((x) => x.productId === productId)) return { error: `"${p.name}" is chosen twice. Please raise its quantity instead.` };
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_BUNDLE_QTY) return { error: `The quantity of "${p.name}" can be 1 to ${MAX_BUNDLE_QTY}.` };
    const variant = String(r?.variant ?? '').slice(0, 60).trim();
    const v = variant ? findVariant(p, variant) : undefined;
    if (variant && !v) return { error: `"${p.name}" has no option "${variant}".` };
    parts.push({ productId, qty, ...(v ? { variant: v.name } : {}) });
  }
  if (parts.reduce((s, p) => s + p.qty, 0) < 2) return { error: 'A bundle needs at least 2 pieces: add another product or raise the quantity.' };
  const price = Number(body?.price);
  if (!Number.isInteger(price) || price < 1 || price > 10_000_000) return { error: 'Write the price of the bundle in whole rupees.' };
  const bundle = { name, parts, price, sellerId };
  const state = bundleState({ id: '', ...bundle }, productOf);
  if (state.ok) return { bundle };
  if (state.separately > 0 && !(price < state.separately)) return { error: `The products cost ${rupees(state.separately)} one by one. The bundle must cost less.` };
  if (state.separately > 0 && price < state.separately * (1 - MAX_BUNDLE_OFF)) return { error: `The bundle must cost at least ${rupees(Math.ceil(state.separately * (1 - MAX_BUNDLE_OFF)))} (half of the products one by one).` };
  return { error: `${state.text}.` };
}

type OrderLike = { items?: any[]; couponCode?: string };

/** What the bundles took off an order (kept on its items), and their names */
export function bundleOfOrder(o: OrderLike): { off: number; names: string[] } {
  const items = Array.isArray(o.items) ? o.items : [];
  return {
    off: items.reduce((s, it) => s + paisa(it?.bundleOff), 0) / 100,
    names: [...new Set(items.flatMap((it) => (Array.isArray(it?.bundles) ? it.bundles.map(String) : [])))],
  };
}

/** What a discount on an order is from: "Eid gift set, EID10" ('' = nothing known) */
export const discountFrom = (o: OrderLike) => [...bundleOfOrder(o).names, o.couponCode || ''].filter(Boolean).join(', ');
