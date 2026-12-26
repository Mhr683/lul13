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
