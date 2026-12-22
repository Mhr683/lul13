import crypto from 'crypto';

// One checkout becomes one order, and never at a higher total than the customer saw.
//
// The checkout page sends a key with every order (the same key when the same cart is sent again). The order's id and number
// come from that key, and the order is written with "create": when the first try was saved but its answer got lost, the
// second try finds the order instead of making another one. That costs no extra read for ordinary orders.

const hash = (text: string) => crypto.createHash('sha256').update(text).digest('hex');

const KEY_CHARS = new Set('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-');
const isKey = (v: unknown): v is string => typeof v === 'string' && v.length >= 16 && v.length <= 64 && [...v].every((c) => KEY_CHARS.has(c));

/** The key of the page, else the key of the waiting order, else a new one (pages opened before this existed) */
export const checkoutKeyOf = (fromPage: unknown, fromQueue?: string) =>
  isKey(fromPage) ? fromPage : fromQueue || crypto.randomBytes(16).toString('hex');

/** Always the same names for the same customer, key and shop; another customer's key leads to other names */
export const orderNames = (who: string, key: string, sellerId: string) => {
  const h = hash(`${who}|${key}|${sellerId}`);
  return { id: `ord-${h.slice(0, 24)}`, number: `ORD-${100000 + (parseInt(h.slice(24, 36), 16) % 900000)}` };
};

/** A total the page sent; undefined when it is missing or no number */
export const totalOf = (v: unknown): number | undefined => {
  const n = typeof v === 'number' ? v : NaN;
  return Number.isFinite(n) && n >= 0 && n < 1e9 ? Math.round(n * 100) / 100 : undefined;
};

/** Higher than agreed? Prices are shown in whole rupees, so less than half a rupee is no difference */
export const isHigher = (total: number, agreed: number) => total > agreed + 0.5;

export const rupees = (n: number) => `PKR ${Math.round(n).toLocaleString('en-US')}`;
export const PRICE_CHANGED = 'A price or the delivery charge changed after you ordered.';
