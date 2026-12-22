// The rules of a discount code, in one place: the cart shows the price with them and the server makes the order
// with them, so a customer never sees a total the order does not have.
//
// A store code (Admin → Promotions & Coupons) counts for the whole cart. A seller's own code (`sellerId`, made in
// Seller Center → Discount codes) counts only for that seller's products, and that seller pays for it.

export interface DiscountCode {
  code: string;
  type: string;
  value: number;
  minCartAmount?: number;
  /** Older store codes */
  minOrderAmount?: number;
  maxDiscount?: number;
  usageLimit?: number;
  usedCount?: number;
  active?: boolean;
  expiresAt?: string;
  sellerId?: string;
  shopName?: string;
}

/** One line of the cart: whose product it is and what it costs (price × quantity) */
export interface CodeLine {
  sellerId: string;
  amount: number;
}

/** A seller's code never takes off more than half: a typing mistake must not give products away */
export const SELLER_CODE_MAX_PERCENT = 50;
/** Letters and numbers only, so it can be read out, typed on a phone and used as a document id */
export const SELLER_CODE_SHAPE = /^[A-Z0-9]{4,20}$/;

export const cleanCode = (v: unknown) => String(v ?? '').slice(0, 200).trim().toUpperCase().slice(0, 40);
/** Whether this can be the name of a seller's code (a short text and a pattern without repeats inside repeats) */
export const isSellerCode = (code: string) => code.length <= 20 && SELLER_CODE_SHAPE.test(code);

const rupees = (n: number) => `PKR ${Math.round(n).toLocaleString('en-US')}`;
const paisa = (n: number) => Math.round(n * 100) / 100;

/** What the code is worked out on: the whole cart, or the seller's own products in it */
export const codeBase = (c: DiscountCode, lines: CodeLine[]) =>
  paisa(lines.reduce((sum, l) => sum + (!c.sellerId || l.sellerId === c.sellerId ? Number(l.amount) || 0 : 0), 0));

/** Why the code cannot be used by anybody right now ('' = it can) */
export function codeEnded(c: DiscountCode, now = Date.now()): string {
  if (c.active === false) return `The code ${c.code} is switched off.`;
  if (c.expiresAt && !(new Date(c.expiresAt).getTime() > now)) return `The code ${c.code} has expired.`;
  if (Number(c.usageLimit) > 0 && Number(c.usedCount || 0) >= Number(c.usageLimit)) return `The code ${c.code} has been used up.`;
  return '';
}

/** Why the code gives nothing for this cart ('' = it does) */
export function codeProblem(c: DiscountCode, lines: CodeLine[], now = Date.now()): string {
  const ended = codeEnded(c, now);
  if (ended) return ended;
  const base = codeBase(c, lines);
  const from = c.shopName ? ` from "${c.shopName}"` : '';
  if (c.sellerId && !(base > 0)) return `The code ${c.code} is only for products${from || ' of one shop'}.`;
  const min = Number(c.minCartAmount ?? c.minOrderAmount ?? 0) || 0;
  if (min > 0 && base < min) return `The code ${c.code} needs products${c.sellerId ? from : ''} for at least ${rupees(min)}.`;
  return '';
}

/** The money the code takes off this cart (a free-delivery code takes nothing off the products) */
export function codeDiscount(c: DiscountCode, lines: CodeLine[], now = Date.now()): number {
  if (codeProblem(c, lines, now)) return 0;
  const base = codeBase(c, lines);
  const value = Math.max(0, Number(c.value) || 0);
  let off = 0;
  if (c.type === 'PERCENTAGE') {
    off = (base * value) / 100;
    if (Number(c.maxDiscount) > 0) off = Math.min(off, Number(c.maxDiscount));
  } else if (c.type === 'FIXED') off = value;
  return paisa(Math.min(off, base));
}

/** "10% off (at most PKR 500)" or "PKR 200 off", for lists and messages */
export const codeWords = (c: DiscountCode) =>
  c.type === 'PERCENTAGE' ? `${c.value}% off${Number(c.maxDiscount) > 0 ? ` (at most ${rupees(Number(c.maxDiscount))})` : ''}` : c.type === 'FIXED' ? `${rupees(c.value)} off` : 'Free delivery';

/** Reads the form of a seller's code. The last day counts until midnight in Pakistan. */
export function readSellerCode(body: any, now = Date.now()): { error: string } | { code: Omit<DiscountCode, 'sellerId' | 'shopName'> & { expiresAt: string } } {
  const code = cleanCode(body?.code);
  if (!isSellerCode(code)) return { error: 'The code needs 4 to 20 letters or numbers, without spaces (for example EID10).' };
  if (/\d{7,}/.test(code)) return { error: 'A code cannot contain a phone number.' };
  const whole = (v: unknown) => (v === undefined || v === null || v === '' ? 0 : Number(v));
  const value = whole(body?.value);
  const min = whole(body?.minCartAmount);
  const max = whole(body?.maxDiscount);
  const limit = whole(body?.usageLimit);
  const days = whole(body?.days);
  if ([value, min, max, limit, days].some((n) => !Number.isInteger(n) || n < 0 || n > 10_000_000)) return { error: 'Please write whole numbers only.' };
  if (days < 1 || days > 90) return { error: 'Choose for how many days the code works (1 to 90).' };
  const base = { code, value, usedCount: 0, active: true, ...(min ? { minCartAmount: min } : {}), ...(limit ? { usageLimit: limit } : {}) };
  const pkDay = new Date(now + 5 * 3600_000 + (days - 1) * 86_400_000).toISOString().slice(0, 10);
  const expiresAt = new Date(`${pkDay}T23:59:59.000+05:00`).toISOString();
  if (body?.type === 'PERCENTAGE') {
    if (value < 1 || value > SELLER_CODE_MAX_PERCENT) return { error: `The discount can be 1 to ${SELLER_CODE_MAX_PERCENT} percent.` };
    return { code: { ...base, type: 'PERCENTAGE', ...(max ? { maxDiscount: max } : {}), expiresAt } };
  }
  if (body?.type === 'FIXED') {
    if (value < 10) return { error: 'The discount must be at least PKR 10.' };
    if (min < value * 2) return { error: `For PKR ${value} off, the smallest order must be at least PKR ${value * 2}.` };
    return { code: { ...base, type: 'FIXED', expiresAt } };
  }
  return { error: 'Choose percent or rupees.' };
}
