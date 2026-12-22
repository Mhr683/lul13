// A seller's profit over a period, worked out from what is already recorded (orders, order_private, seller_charges,
// seller_wallet_tx). It only reads: no order, payout or balance is changed here.
//
// Counted in paisa (whole numbers), so the parts always add up to the total:
//   sales − commission + delivery fee kept (± other corrections) = earning
//   earning = paid out + ready for payout + on hold + cash the seller collected
//   profit  = earning − cost of goods − return charges − other store charges
// A cost that is not known is named, never guessed.

import type { ProfitProduct, ProfitReport } from '../src/types/profitReport';

/** amount: positive = the seller pays it, negative = given back to the seller */
export type ProfitCharge = { amount: number; createdAt: string };

const paisa = (v: unknown) => Math.round((Number(v) || 0) * 100);
const rupees = (p: number) => Math.round(p) / 100;
const PK_MS = 5 * 3600_000;
/** The day in Pakistan, e.g. 2026-12-21 */
export const pkDayOf = (iso: unknown) => {
  const t = Date.parse(String(iso || ''));
  return Number.isFinite(t) ? new Date(t + PK_MS).toISOString().slice(0, 10) : '';
};

/** Splits a total over the lines by weight; the parts add up to the total exactly */
export function splitPaisa(total: number, weights: number[]): number[] {
  const all = weights.reduce((s, w) => s + w, 0);
  if (!(all > 0)) return weights.map((_, i) => (i === 0 ? total : 0));
  let used = 0;
  let sum = 0;
  return weights.map((w) => {
    sum += w;
    const upTo = Math.round((total * sum) / all);
    const part = upTo - used;
    used = upTo;
    return part;
  });
}

/** What one order gives the seller, however the money is collected (also when the cash is already with them) */
export function orderMoney(o: any) {
  const earning = o.cashWithSeller
    ? paisa(o.total) - paisa(o.storeDue) + paisa(o.sellerEarning)
    : paisa(o.sellerEarning);
  // Discounts the store pays for (welcome offer, referral credit) do not lower the seller's sales
  const sales = Math.max(0, paisa(o.subtotal) - Math.max(0, paisa(o.discount) - paisa(o.promoDiscount)));
  const commission = paisa(o.commissionAmount);
  const deliveryKept = Math.max(0, paisa(o.shippingFee) - paisa(o.shippingToStore));
  return { earning, sales, commission, deliveryKept, other: earning - (sales - commission + deliveryKept) };
}

export function buildProfitReport(input: {
  orders: any[];
  returnCharges: ProfitCharge[];
  storeCharges: ProfitCharge[];
  from: string;
  to: string;
  closedStatuses: string[];
  escrowReleased: (o: any) => boolean;
  /** Cost price on the product today; null = not entered, 0 = nothing to buy (downloads, services) */
  costToday: (productId: string) => number | null;
}): ProfitReport {
  const within = (iso: unknown) => {
    const day = pkDayOf(iso);
    return Boolean(day) && day >= input.from && day <= input.to;
  };
  const orders = { delivered: 0, onTheWay: 0, cameBack: 0, cancelled: 0 };
  const money = { paidOut: 0, ready: 0, onHold: 0, cashWithSeller: 0 };
  const sum = { pieces: 0, sales: 0, commission: 0, deliveryKept: 0, other: 0, earning: 0, goodsCost: 0, expected: 0 };
  const byProduct = new Map<string, { productId: string; name: string; pieces: number; sales: number; commission: number; cost: number; missing: number }>();
  let costFromTodayPieces = 0;

  for (const o of input.orders) {
    if (!within(o.createdAt)) continue;
    const delivered = o.status === 'DELIVERED';
    if (['RETURNED', 'REFUNDED'].includes(o.status) || (o.delivery?.returnStartedAt && !delivered)) {
      orders.cameBack++;
      continue;
    }
    if (input.closedStatuses.includes(o.status)) {
      orders.cancelled++;
      continue;
    }
    const m = orderMoney(o);
    if (!delivered) {
      orders.onTheWay++;
      sum.expected += m.earning;
      continue;
    }
    orders.delivered++;
    sum.sales += m.sales;
    sum.commission += m.commission;
    sum.deliveryKept += m.deliveryKept;
    sum.other += m.other;
    sum.earning += m.earning;
    // Own-courier COD: the seller holds the cash; what is still to come is in sellerEarning
    const toCome = paisa(o.sellerEarning);
    if (o.cashWithSeller) money.cashWithSeller += m.earning - toCome;
    if (o.payoutId) money.paidOut += toCome;
    else if (input.escrowReleased(o)) money.ready += toCome;
    else money.onHold += toCome;

    const items = (Array.isArray(o.items) ? o.items : []).filter((it: any) => it);
    // (a product sold in a bundle brought in what the bundle left of its price)
    const weights = items.map((it: any) => Math.max(0, paisa(it.price) * (Number(it.quantity) || 0) - paisa(it.bundleOff)));
    const salesOf = splitPaisa(m.sales, weights);
    const commissionOf = splitPaisa(m.commission, weights);
    const costs = Array.isArray(o.supplierItems) ? o.supplierItems : [];
    items.forEach((it: any, i: number) => {
      const productId = String(it.productId || '');
      const pieces = Number(it.quantity) || 0;
      const row = byProduct.get(productId) || { productId, name: String(it.name || 'Product'), pieces: 0, sales: 0, commission: 0, cost: 0, missing: 0 };
      const recorded = Number(costs.find((s: any) => s?.productId === it.productId)?.supplierCostPrice) || 0;
      const cost = recorded > 0 ? recorded : input.costToday(productId);
      row.pieces += pieces;
      row.sales += salesOf[i];
      row.commission += commissionOf[i];
      if (cost === null) {
        row.missing += pieces;
      } else {
        row.cost += paisa(cost) * pieces;
        if (cost > 0 && !(recorded > 0)) costFromTodayPieces += pieces;
      }
      byProduct.set(productId, row);
      sum.pieces += pieces;
    });
  }

  const rows = [...byProduct.values()].sort((a, b) => b.sales - a.sales);
  sum.goodsCost = rows.reduce((s, r) => s + r.cost, 0);
  const chargesIn = (list: ProfitCharge[]) => list.filter((c) => within(c.createdAt)).reduce((s, c) => s + paisa(c.amount), 0);
  const returnCharges = chargesIn(input.returnCharges);
  const storeCharges = chargesIn(input.storeCharges);

  return {
    from: input.from,
    to: input.to,
    orders,
    pieces: sum.pieces,
    sales: rupees(sum.sales),
    commission: rupees(sum.commission),
    deliveryKept: rupees(sum.deliveryKept),
    otherCorrections: rupees(sum.other),
    earning: rupees(sum.earning),
    goodsCost: rupees(sum.goodsCost),
    returnCharges: rupees(returnCharges),
    storeCharges: rupees(storeCharges),
    profit: rupees(sum.earning - sum.goodsCost - returnCharges - storeCharges),
    money: {
      paidOut: rupees(money.paidOut),
      ready: rupees(money.ready),
      onHold: rupees(money.onHold),
      cashWithSeller: rupees(money.cashWithSeller),
    },
    expected: rupees(sum.expected),
    products: rows.map((r) => ({
      productId: r.productId,
      name: r.name,
      pieces: r.pieces,
      sales: rupees(r.sales),
      commission: rupees(r.commission),
      goodsCost: r.missing ? null : rupees(r.cost),
      profit: r.missing ? null : rupees(r.sales - r.commission - r.cost),
      missingPieces: r.missing,
    })),
    missingCost: rows.filter((r) => r.missing).map((r) => ({ productId: r.productId, name: r.name, pieces: r.missing })),
    costFromTodayPieces,
  };
}
