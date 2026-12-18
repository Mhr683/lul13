// Where the public API's data comes from. The live store (server/apiLive.ts) and the sandbox of a test key
// (below) offer the same functions and follow the same rules, and both answer through the same views, so
// something that works in the sandbox works the same way on the store.
import type { ApiKey } from './apiKeys';
import { maskEmail, maskPhone } from './apiKeys';
import type { ApiStore } from './apiStore';
import type { EventType } from './apiSpec';

type Doc = Record<string, any>;

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: string[],
    public retryAfter?: number
  ) {
    super(message);
  }
}
export const notFound = (what: string) => new ApiError(404, 'NOT_FOUND', `${what} not found.`);

export interface StockChange {
  stock?: number;
  adjust?: number;
  variant?: string;
}
export interface OrderMove {
  status: string;
  tracking_number?: string;
  courier?: string;
  reason?: string;
}
export interface PageOf<T> {
  rows: T[];
  next: string | null;
}
export interface ApiSource {
  products: (k: ApiKey) => Doc[];
  product: (k: ApiKey, id: string) => Doc | null;
  patchProduct: (k: ApiKey, id: string, patch: Doc) => Promise<Doc>;
  setStock: (k: ApiKey, id: string, change: StockChange) => Promise<{ product: Doc; before: number }>;
  orders: (k: ApiKey, f: { status?: string; updatedSince?: string; limit: number; cursor?: string }) => Promise<PageOf<Doc>>;
  order: (k: ApiKey, idOrNumber: string) => Promise<Doc | null>;
  moveOrder: (k: ApiKey, order: Doc, move: OrderMove) => Promise<Doc>;
  customers: (k: ApiKey, f: { limit: number; cursor?: string }) => Promise<PageOf<Doc>>;
  customer: (k: ApiKey, id: string) => Promise<Doc | null>;
  sellers: (k: ApiKey, f: { limit: number; cursor?: string }) => Promise<PageOf<Doc>>;
  seller: (k: ApiKey, id: string) => Promise<Doc | null>;
}

// ---------------------------------------------------------------- cursors

/** Where a page ended, as one opaque word */
export const packCursor = (...parts: string[]) => Buffer.from(JSON.stringify(parts), 'utf8').toString('base64url');
export function readCursor(cursor: string | undefined, parts: number): string[] | null {
  if (!cursor) return null;
  try {
    const v = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (Array.isArray(v) && v.length === parts && v.every((x) => typeof x === 'string' && x.length <= 200)) return v;
  } catch {
    /* refused below */
  }
  throw new ApiError(400, 'BAD_CURSOR', 'The cursor is not valid. Use next_cursor exactly as it was given.');
}

// ---------------------------------------------------------------- rules shared by the store and the sandbox

const RANK: Record<string, number> = { PENDING_CONFIRMATION: 0, PENDING: 0, CONFIRMED: 1, PROCESSING: 2, PACKED: 3, SHIPPED: 4, OUT_FOR_DELIVERY: 5, DELIVERED: 6 };

/** '' = this order may move to that status through the API; otherwise why not */
export function orderMoveProblem(o: Doc, m: OrderMove): string {
  const from = RANK[o.status];
  if (from === undefined) return `An order with the status ${o.status} can only be changed in the admin console.`;
  if (o.paymentMethod === 'CARD' && o.paymentStatus !== 'PAID') return 'The order is waiting for the customer’s card payment. It is confirmed by itself once it is paid.';
  if (m.status === 'CANCELLED') return from >= RANK.SHIPPED ? 'A shipped order cannot be cancelled. The store handles it as a return.' : '';
  if (RANK[m.status] < from) return `The order is already ${o.status}. An order only moves forward through the API.`;
  if (o.delivery?.returnStartedAt) return 'This parcel is coming back to the seller.';
  if (RANK[m.status] >= RANK.SHIPPED && !String(m.tracking_number || o.trackingNumber || '').trim()) return 'Send the courier tracking number (tracking_number) with this status.';
  if (o.courierBooking?.active && o.courierBooking?.trackingNumber) {
    if (RANK[m.status] > RANK.SHIPPED) return 'This parcel is booked with a connected courier, which reports its delivery by itself.';
    if (m.tracking_number && m.tracking_number !== o.courierBooking.trackingNumber) return 'This order is booked with a connected courier: its tracking number cannot be changed.';
  }
  return '';
}

/** The new stock fields of a product, or an ApiError */
export function stockUpdate(p: Doc, c: StockChange, countsStock: boolean): { stock: number; variants?: Doc[] } {
  if ((c.stock === undefined) === (c.adjust === undefined)) throw new ApiError(400, 'INVALID_REQUEST', 'Send either "stock" or "adjust".');
  if (p.status === 'ARCHIVED') throw new ApiError(409, 'PRODUCT_ARCHIVED', 'This product is archived.');
  if (!countsStock) throw new ApiError(409, 'NO_STOCK_COUNT', 'Products of this kind are not counted in pieces.');
  const next = (old: unknown) => Math.max(0, Math.min(1_000_000, c.stock !== undefined ? c.stock : (Math.floor(Number(old)) || 0) + (c.adjust as number)));
  const variants: Doc[] = Array.isArray(p.variants) ? p.variants : [];
  if (!variants.length) {
    if (c.variant !== undefined) throw new ApiError(400, 'INVALID_REQUEST', 'This product has no choices: leave "variant" out.');
    return { stock: next(p.stock) };
  }
  const i = variants.findIndex((v) => String(v.name).toLowerCase() === String(c.variant || '').trim().toLowerCase());
  if (i < 0) throw new ApiError(400, 'VARIANT_REQUIRED', `Send "variant": one of ${variants.map((v) => v.name).join(', ')}.`.slice(0, 300));
  const list = variants.map((v, n) => (n === i ? { ...v, stock: next(v.stock) } : v));
  return { stock: list.reduce((s, v) => s + (Number(v.stock) || 0), 0), variants: list };
}

/** A typing mistake in an automation must not sell a product for next to nothing */
export function checkPriceChange(p: Doc, patch: Doc, confirmed: boolean) {
  const old = Number(p.price) || 0;
  if (patch.price !== undefined && old > 0 && !confirmed && (patch.price < old * 0.3 || patch.price > old * 5)) {
    throw new ApiError(409, 'LARGE_PRICE_CHANGE', `The price would change from ${old} to ${patch.price}. Send confirm_large_price_change: true if this is right.`);
  }
  const price = patch.price ?? old;
  const compare = patch.compareAtPrice;
  if (compare !== undefined && compare !== 0 && compare <= price) throw new ApiError(400, 'INVALID_REQUEST', 'compare_at_price must be higher than the price (or 0 for none).');
}

// ---------------------------------------------------------------- views: only the named fields ever leave

const s = (v: unknown) => String(v ?? '');
const n = (v: unknown) => Number(v) || 0;
const absolute = (origin: string, u: unknown) => (/^https?:\/\//i.test(s(u)) ? s(u) : s(u).startsWith('/') ? `${origin}${s(u)}` : '');
const variantsOf = (p: Doc) => (Array.isArray(p.variants) ? p.variants : []).map((v: Doc) => ({ name: s(v.name), stock: n(v.stock), price: v.price ? n(v.price) : null }));

export const productView = (p: Doc, d: { origin: string; priceOf: (p: Doc) => number }) => ({
  id: s(p.id),
  sku: s(p.sku),
  name: s(p.name),
  url: `${d.origin}/p/${encodeURIComponent(s(p.id))}`,
  status: s(p.status),
  type: s(p.productType || 'PHYSICAL'),
  category: s(p.category),
  subcategory: s(p.subcategory),
  brand: s(p.brand),
  short_description: s(p.shortDescription),
  description: s(p.description),
  currency: 'PKR',
  price: n(p.price),
  current_price: d.priceOf(p),
  compare_at_price: n(p.compareAtPrice),
  stock: n(p.stock),
  variants: variantsOf(p),
  images: [...new Set([p.primaryImage, ...(Array.isArray(p.images) ? p.images : [])].map((u) => absolute(d.origin, u)).filter(Boolean))],
  weight_kg: n(p.weightKg),
  seller: { id: s(p.sellerId || 'house'), name: s(p.sellerName) },
  rating: n(p.rating),
  review_count: n(p.reviewCount),
  created_at: s(p.createdAt),
  updated_at: s(p.updatedAt || p.createdAt),
});
export const stockView = (p: Doc) => ({
  product_id: s(p.id),
  sku: s(p.sku),
  name: s(p.name),
  stock: n(p.stock),
  low_stock: n(p.stock) <= n(p.lowStockThreshold ?? 5),
  variants: variantsOf(p),
  updated_at: s(p.updatedAt || p.createdAt),
});
export const orderView = (o: Doc, contact: boolean) => ({
  id: s(o.id),
  number: s(o.orderNumber),
  status: s(o.status),
  payment_status: s(o.paymentStatus),
  payment_method: s(o.paymentMethod),
  currency: s(o.currency || 'PKR'),
  subtotal: n(o.subtotal),
  discount: n(o.discount),
  shipping_fee: n(o.shippingFee),
  tax: n(o.tax),
  total: n(o.total),
  items: (Array.isArray(o.items) ? o.items : []).map((i: Doc) => ({ product_id: s(i.productId), sku: s(i.sku), name: s(i.name), variant: s(i.variant), quantity: n(i.quantity), unit_price: n(i.price) })),
  seller: { id: s(o.sellerId || 'house'), name: s(o.sellerName) },
  customer: {
    account_id: s(o.userId),
    city: s(o.shippingAddress?.city || o.district),
    country: s(o.destCountryIso || 'PK'),
    email_masked: maskEmail(o.customerEmail),
    phone_masked: maskPhone(o.customerPhone),
    contact: contact ? { name: s(o.customerName), email: s(o.customerEmail), phone: s(o.customerPhone), address: s(o.shippingAddressSummary) } : null,
  },
  tracking: { number: s(o.trackingNumber), courier: s(o.courierName) },
  cancellation_reason: s(o.cancellationReason),
  created_at: s(o.createdAt),
  updated_at: s(o.updatedAt || o.createdAt),
});
export const customerView = (u: Doc, contact: boolean) => ({
  id: s(u.id),
  email_masked: maskEmail(u.email),
  phone_masked: maskPhone(u.phone || u.phoneNumber),
  contact: contact ? { name: s(u.name), email: s(u.email), phone: s(u.phone || u.phoneNumber) } : null,
  created_at: s(u.createdAt),
});
export const sellerView = (x: Doc, activeProducts: number) => ({
  id: s(x.id),
  vendor_id: s(x.vendorId),
  shop_name: s(x.shopName),
  status: s(x.status),
  country: s(x.countryCode || 'PK'),
  city: s(x.city),
  active_products: activeProducts,
  created_at: s(x.createdAt),
});
/** What an event says about an order: no customer name, e-mail, phone, account or address, not even masked */
export const orderEventData = (o: Doc, previousStatus = '') => {
  const { customer, cancellation_reason, ...v } = orderView(o, false);
  return { ...v, customer: { city: customer.city, country: customer.country }, ...(previousStatus ? { previous_status: previousStatus } : {}) };
};

// ---------------------------------------------------------------- sandbox

export type Emit = (type: EventType, e: { sellerId: string; unique: string; data: Doc }) => void;

const SHOPS = [
  { id: 'sandbox-shop-1', vendorId: 'AV-PK-90001', shopName: 'Sandbox Home Store', status: 'APPROVED', countryCode: 'PK', city: 'Lahore' },
  { id: 'sandbox-shop-2', vendorId: 'AV-PK-90002', shopName: 'Sandbox Fashion', status: 'APPROVED', countryCode: 'PK', city: 'Karachi' },
];
const PRODUCTS = [
  { id: 'sandbox-prod-1', sku: 'SBX-LAMP-01', name: 'Sandbox Desk Lamp', price: 1850, compareAtPrice: 2400, stock: 25, category: 'Home & Living', brand: 'Sandbox', shop: 0 },
  { id: 'sandbox-prod-2', sku: 'SBX-KETTLE-01', name: 'Sandbox Electric Kettle', price: 3200, compareAtPrice: 0, stock: 4, category: 'Kitchen', brand: 'Sandbox', shop: 0 },
  { id: 'sandbox-prod-3', sku: 'SBX-SHIRT-01', name: 'Sandbox Cotton Shirt', price: 1499, compareAtPrice: 1999, stock: 30, category: 'Fashion', brand: 'Sandbox', shop: 1, variants: [{ name: 'Small', stock: 10 }, { name: 'Medium', stock: 12 }, { name: 'Large', stock: 8 }] },
  { id: 'sandbox-prod-4', sku: 'SBX-WATCH-01', name: 'Sandbox Wrist Watch', price: 4750, compareAtPrice: 5500, stock: 0, category: 'Fashion', brand: 'Sandbox', shop: 1 },
  { id: 'sandbox-prod-5', sku: 'SBX-MUG-01', name: 'Sandbox Tea Mug (draft)', price: 650, compareAtPrice: 0, stock: 50, category: 'Kitchen', brand: 'Sandbox', shop: 0, status: 'DRAFT' },
];
const PEOPLE = [
  { id: 'sandbox-customer-1', name: 'Sandbox Customer One', email: 'customer.one@example.com', phone: '+920000000001', city: 'Lahore' },
  { id: 'sandbox-customer-2', name: 'Sandbox Customer Two', email: 'customer.two@example.com', phone: '+920000000002', city: 'Islamabad' },
];
const productDoc = (p: (typeof PRODUCTS)[number], at: string): Doc => ({
  id: p.id,
  sku: p.sku,
  name: p.name,
  price: p.price,
  compareAtPrice: p.compareAtPrice,
  stock: p.stock,
  lowStockThreshold: 5,
  category: p.category,
  subcategory: 'Sandbox',
  brand: p.brand,
  status: p.status || 'ACTIVE',
  shortDescription: `${p.name}: made-up product of the sandbox.`,
  description: 'This product exists only in the API sandbox. It cannot be bought.',
  weightKg: 0.5,
  images: [],
  ...(p.variants ? { variants: p.variants, variantTitle: 'Size' } : {}),
  sellerId: SHOPS[p.shop].id,
  sellerName: SHOPS[p.shop].shopName,
  createdAt: at,
  updatedAt: at,
});
function orderDoc(number: string, p: Doc, who: (typeof PEOPLE)[number], status: string, at: string, variant = ''): Doc {
  return {
    id: `sandbox-${number.toLowerCase()}`,
    orderNumber: number,
    userId: who.id,
    status,
    paymentStatus: status === 'DELIVERED' ? 'PAID' : 'PENDING',
    paymentMethod: 'COD',
    currency: 'PKR',
    subtotal: p.price,
    discount: 0,
    shippingFee: 250,
    tax: 0,
    total: p.price + 250,
    items: [{ productId: p.id, sku: p.sku, name: p.name, variant, quantity: 1, price: p.price }],
    sellerId: p.sellerId,
    sellerName: p.sellerName,
    customerName: who.name,
    customerEmail: who.email,
    customerPhone: who.phone,
    destCountryIso: 'PK',
    shippingAddress: { city: who.city },
    shippingAddressSummary: `House 0, Sandbox Street, ${who.city}`,
    ...(status === 'DELIVERED' ? { trackingNumber: 'SANDBOX0001', courierName: 'Sandbox Courier' } : {}),
    createdAt: at,
    updatedAt: at,
  };
}

/** Everything a test key reads or changes: its own copy of made-up data in the API's database */
export function createSandbox(store: ApiStore, emitFor: (keyId: string) => Emit) {
  const db = store.sandbox;
  const reset = (keyId: string) => {
    db.clear(keyId);
    const at = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString();
    for (const x of SHOPS) db.put(keyId, 'seller', x.id, { ...x, createdAt: at(60) });
    for (const x of PEOPLE) db.put(keyId, 'customer', x.id, { ...x, role: 'CUSTOMER', createdAt: at(30) });
    const products = PRODUCTS.map((p) => productDoc(p, at(20)));
    for (const p of products) db.put(keyId, 'product', p.id, p);
    for (const o of [
      orderDoc('SBX-100001', products[0], PEOPLE[0], 'DELIVERED', at(10)),
      orderDoc('SBX-100002', products[1], PEOPLE[1], 'CONFIRMED', at(2)),
      orderDoc('SBX-100003', products[2], PEOPLE[0], 'PENDING_CONFIRMATION', at(1), 'Medium'),
    ]) db.put(keyId, 'order', o.id, o);
  };
  const ready = (k: ApiKey) => {
    if (!db.count(k.id)) reset(k.id);
    return k.id;
  };
  const all = (k: ApiKey, kind: string): Doc[] => db.list(ready(k), kind);
  const get = (k: ApiKey, kind: string, id: string): Doc | null => db.get(ready(k), kind, id);
  const saveProduct = (k: ApiKey, before: Doc, changes: Doc) => {
    const p: Doc = { ...before, ...changes, updatedAt: new Date().toISOString() };
    db.put(k.id, 'product', p.id, p);
    if (p.stock !== before.stock) emitFor(k.id)('inventory.changed', { sellerId: p.sellerId, unique: `${p.id}:${p.updatedAt}:${p.stock}`, data: { ...stockView(p), previous_stock: n(before.stock) } });
    return p;
  };
  const simplePage = (rows: Doc[], limit: number, cursor?: string): PageOf<Doc> => {
    const after = readCursor(cursor, 1)?.[0] || '';
    const rest = rows.filter((r) => r.id > after);
    const take = rest.slice(0, limit);
    return { rows: take, next: rest.length > take.length ? packCursor(take[take.length - 1].id) : null };
  };
  const visible = (k: ApiKey, x: Doc | null) => (x && (k.owner === 'STORE' || x.sellerId === k.sellerId) ? x : null);

  const source: ApiSource = {
    products: (k) => all(k, 'product').filter((p) => visible(k, p)),
    product: (k, id) => visible(k, get(k, 'product', id)),
    patchProduct: async (k, id, patch) => {
      const p = visible(k, get(k, 'product', id));
      if (!p) throw notFound('Product');
      const next = saveProduct(k, p, patch);
      emitFor(k.id)('product.updated', { sellerId: next.sellerId, unique: `${next.id}:${next.updatedAt}`, data: { id: next.id, sku: next.sku, name: next.name, status: next.status, price: next.price, changed: Object.keys(patch) } });
      return next;
    },
    setStock: async (k, id, change) => {
      const p = visible(k, get(k, 'product', id));
      if (!p) throw notFound('Product');
      return { before: n(p.stock), product: saveProduct(k, p, stockUpdate(p, change, true)) };
    },
    orders: async (k, f) => {
      const key = f.updatedSince ? 'updatedAt' : 'createdAt';
      const dir = f.updatedSince ? 1 : -1;
      const sorted = all(k, 'order')
        .filter((o) => visible(k, o) && (!f.status || o.status === f.status) && (!f.updatedSince || o.updatedAt > f.updatedSince))
        .sort((a, b) => dir * (a[key].localeCompare(b[key]) || a.id.localeCompare(b.id)));
      const c = readCursor(f.cursor, 2);
      const rest = c ? sorted.filter((o) => dir * (o[key].localeCompare(c[0]) || o.id.localeCompare(c[1])) > 0) : sorted;
      const take = rest.slice(0, f.limit);
      const last = take[take.length - 1];
      return { rows: take, next: rest.length > take.length ? packCursor(last[key], last.id) : null };
    },
    order: async (k, x) => visible(k, get(k, 'order', x) || all(k, 'order').find((o) => o.orderNumber === x.toUpperCase()) || null),
    moveOrder: async (k, o, m) => {
      const now = new Date().toISOString();
      const next: Doc = {
        ...o,
        status: m.status,
        updatedAt: now,
        ...(m.tracking_number ? { trackingNumber: m.tracking_number } : {}),
        ...(m.courier ? { courierName: m.courier } : {}),
        ...(m.status === 'DELIVERED' ? { paymentStatus: 'PAID' } : {}),
        ...(m.status === 'CANCELLED' ? { cancellationReason: m.reason || 'Cancelled through the API', cancelledAt: now } : {}),
      };
      db.put(k.id, 'order', o.id, next);
      emitFor(k.id)('order.status_changed', { sellerId: o.sellerId, unique: `${o.id}:${now}:${m.status}`, data: orderEventData(next, o.status) });
      if (m.status === 'CANCELLED') {
        for (const i of o.items) {
          const p = get(k, 'product', i.productId);
          if (p) saveProduct(k, p, stockUpdate({ ...p, status: 'ACTIVE' }, { adjust: i.quantity, ...(i.variant ? { variant: i.variant } : {}) }, true));
        }
      }
      return next;
    },
    customers: async (k, f) => simplePage(all(k, 'customer'), f.limit, f.cursor),
    customer: async (k, id) => get(k, 'customer', id),
    sellers: async (k, f) => simplePage(all(k, 'seller'), f.limit, f.cursor),
    seller: async (k, id) => get(k, 'seller', id),
  };

  /** POST /sandbox/orders: a made-up order for the first product in stock */
  const newOrder = (k: ApiKey): Doc => {
    const p = source.products(k).find((x) => x.status === 'ACTIVE' && x.stock > 0);
    if (!p) throw new ApiError(409, 'OUT_OF_STOCK', 'No sandbox product has stock. Reset the sandbox first.');
    if (all(k, 'order').length >= 500) throw new ApiError(409, 'SANDBOX_FULL', 'The sandbox holds 500 orders at most. Reset it first.');
    const variant = p.variants?.find((v: Doc) => v.stock > 0)?.name || '';
    const now = new Date().toISOString();
    const o = { ...orderDoc(`SBX-${Date.now()}`, p, PEOPLE[0], 'PENDING_CONFIRMATION', now, variant) };
    db.put(k.id, 'order', o.id, o);
    emitFor(k.id)('order.created', { sellerId: o.sellerId, unique: o.id, data: orderEventData(o) });
    saveProduct(k, p, stockUpdate(p, { adjust: -1, ...(variant ? { variant } : {}) }, true));
    return o;
  };
  return { source, reset, newOrder, shops: SHOPS };
}

// ---------------------------------------------------------------- examples of events (GET /events/samples, webhook test)

export function sampleData(type: EventType): Doc {
  const at = '2026-01-15T10:00:00.000Z';
  const p = productDoc(PRODUCTS[0], at);
  const o = orderDoc('SBX-100001', p, PEOPLE[0], type === 'order.created' ? 'PENDING_CONFIRMATION' : 'CONFIRMED', at);
  switch (type) {
    case 'order.created':
      return { ...orderEventData(o), sample: true };
    case 'order.status_changed':
      return { ...orderEventData(o, 'PENDING_CONFIRMATION'), sample: true };
    case 'inventory.changed':
      return { ...stockView(p), previous_stock: 26, sample: true };
    case 'product.created':
    case 'product.deleted':
      return { id: p.id, sku: p.sku, name: p.name, status: p.status, price: p.price, changed: [], sample: true };
    default:
      return { id: p.id, sku: p.sku, name: p.name, status: p.status, price: p.price, changed: ['price'], sample: true };
  }
}
