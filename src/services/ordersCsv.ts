import type { Order } from '../types/store';

// A seller's orders as rows for a CSV file (Seller Center → Orders). Money and parcel only: the customer's name, phone,
// e-mail and address stay out, as a file is easily passed on.

type SellerOrderRow = Order & {
  commissionAmount?: number;
  commissionPercent?: number;
  sellerEarning?: number;
  supplierCost?: number;
  cashWithSeller?: boolean;
  storeDue?: number;
};

const HEADER = [
  'Order number',
  'Date',
  'Status',
  'Payment',
  'Payment status',
  'Items',
  'Pieces',
  'Subtotal',
  'Discount',
  'Delivery fee',
  'Customer pays',
  'Commission %',
  'Commission',
  'Your earning',
  'Cost of goods',
  'City',
  'Courier',
  'Tracking number',
];

/** Date and time in Pakistan, e.g. 2026-12-21 14:05 (sorts correctly in a spreadsheet) */
const pkTime = (iso: string | undefined) => {
  const t = Date.parse(String(iso || ''));
  return Number.isFinite(t) ? new Date(t + 5 * 3600_000).toISOString().slice(0, 16).replace('T', ' ') : '';
};
const num = (v: unknown) => Math.round((Number(v) || 0) * 100) / 100;

export function ordersCsvRows(orders: SellerOrderRow[]): (string | number)[][] {
  return [
    HEADER,
    ...orders.map((o) => {
      const items = o.items || [];
      return [
        o.orderNumber,
        pkTime(o.createdAt),
        o.status,
        o.paymentMethod,
        o.paymentStatus,
        items.map((it) => `${it.quantity} x ${it.name}${it.variant ? ` (${it.variant})` : ''}`).join('; '),
        items.reduce((s, it) => s + (Number(it.quantity) || 0), 0),
        num(o.subtotal),
        num(o.discount),
        num(o.shippingFee),
        num(o.total),
        num(o.commissionPercent),
        num(o.commissionAmount),
        // Own-courier COD: the cash the seller collected minus the store's share
        num(o.cashWithSeller ? Number(o.total) - (Number(o.storeDue) || 0) + (Number(o.sellerEarning) || 0) : o.sellerEarning),
        num(o.supplierCost),
        o.shippingAddress?.city || '',
        o.courierName || o.courierBooking?.courier || '',
        o.trackingNumber || o.courierBooking?.trackingNumber || '',
      ];
    }),
  ];
}
