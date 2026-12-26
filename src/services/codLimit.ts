// Cash on Delivery only for some amounts (Admin → Settings → "Minimum / Maximum COD Order"). One rule for the
// checkout page, the server, the product pages and every text that promises Cash on Delivery.
// The amount is what the products cost after all discounts, without the delivery charge. 0 or empty = no limit.
import { typeInfo } from './productTypes';

export type CodSettings = { codEnabled?: boolean; codMinOrder?: number; codMaxOrder?: number } | null | undefined;

const amountOf = (v: unknown) => (Number(v) > 0 && Number.isFinite(Number(v)) ? Number(v) : 0);
export const codMaxOf = (s: CodSettings) => amountOf(s?.codMaxOrder);
export const codMinOf = (s: CodSettings) => amountOf(s?.codMinOrder);
export const codRs = (n: number) => `Rs ${Math.round(n).toLocaleString('en-US')}`;
/** More than Cash on Delivery takes (exactly the limit is still allowed) */
export const codOver = (amount: number, s: CodSettings) => codMaxOf(s) > 0 && amount > codMaxOf(s) + 0.005;

/** Why products of this amount cannot be paid on delivery ('' = they can) */
export function codProblem(amount: number, s: CodSettings): string {
  if (s?.codEnabled === false) return 'Cash on Delivery is switched off at the moment.';
  if (codOver(amount, s)) return `Cash on Delivery is for products up to ${codRs(codMaxOf(s))}. A bigger order is paid in advance.`;
  if (codMinOf(s) > 0 && amount < codMinOf(s) - 0.005) return `Cash on Delivery is for products from ${codRs(codMinOf(s))}. A smaller order is paid in advance.`;
  return '';
}

/** One product bought alone: does it go by Cash on Delivery? (its kind allows it and its price is within the limit) */
export const codForProduct = (p: { productType?: string } | null | undefined, price: number, s: CodSettings) =>
  typeInfo(p?.productType).cod && s?.codEnabled !== false && !codOver(price, s);

// ---------------------------------------------------------------- saved texts
// Hundreds of saved texts end with the same sentence about Cash on Delivery. They stay as they are; where customers and
// Google read them, the sentence says what is true at this moment for this price and the amount set in Admin.

const swap = (text: string, from: string, to: string) => (text.includes(from) ? text.split(from).join(to) : text);
const COD_LINE = 'Order online in Pakistan with Cash on Delivery';
const ADVANCE_LINE = 'Order online in Pakistan and pay in advance';

/** A product as customers read it: its description promises Cash on Delivery only when this product has it */
export function codTextsOf<T extends Record<string, any>>(p: T, ok: boolean): T {
  const out: Record<string, any> = {};
  for (const k of ['description', 'shortDescription'] as const) {
    const was = p[k];
    if (typeof was !== 'string') continue;
    const now = ok ? swap(was, ADVANCE_LINE, COD_LINE) : swap(was, COD_LINE, ADVANCE_LINE);
    if (now !== was) out[k] = now;
  }
  if (!ok && typeof p.seoDescription === 'string') {
    const now = swap(p.seoDescription, 'Cash on Delivery, 7-day returns', 'Delivery across Pakistan, 7-day returns');
    if (now !== p.seoDescription) out.seoDescription = now;
  }
  return Object.keys(out).length ? { ...p, ...out } : p;
}

/** "Cash on Delivery up to Rs 5,000", or without the amount when there is no limit */
export const codName = (s: CodSettings, name = 'Cash on Delivery') => (codMaxOf(s) ? `${name} up to ${codRs(codMaxOf(s))}` : name);

/** The store's own sentences (category pages, terms) with the amount set in Admin */
export function codStoreText(text: string, s: CodSettings): string {
  const off = s?.codEnabled === false;
  const max = codMaxOf(s) ? codRs(codMaxOf(s)) : '';
  if (!off && !max) return text;
  let t = swap(text, 'Pay with Cash on Delivery or online', off ? 'Pay online' : `Pay with Cash on Delivery (products up to ${max}) or online`);
  t = swap(
    t,
    'Yes. Physical products can be paid in cash when the courier delivers them anywhere in Pakistan.',
    off ? 'Not at the moment. Orders are paid in advance by bank transfer, Raast or NayaPay.' : `Yes, physical products up to ${max} can be paid in cash when the courier delivers them anywhere in Pakistan. A bigger order is paid in advance.`
  );
  return off ? t : swap(t, 'We accept Cash on Delivery (COD),', `We accept Cash on Delivery (COD) for products up to ${max},`);
}
