// The public API's access to the real store (keys in live mode). Products and stock come from the server's
// copy in memory (no database reads); orders, customers and shops are read from the database within a daily
// allowance. Changes go through the same functions as the admin console and Seller Center, so stock, the
// tracking page, e-mails, wallets and listing rules work the same way.
import type { ApiKey } from './apiKeys';
import type { ApiStore } from './apiStore';
import type { CatalogStore } from './catalogStore';
import { ApiError, notFound, orderMoveProblem, packCursor, readCursor, stockUpdate, type ApiSource, type OrderMove, type PageOf } from './apiSource';
import { typeInfo } from '../src/services/productTypes';

type Doc = Record<string, any>;
type Answer = { http: number; body: any };

/** Orders, customers and shops an API may read in one day (the free database gives 50,000 reads to everything) */
export const READS_PER_DAY = 8_000;
export const READS_PER_KEY_PER_DAY = 4_000;
const DB_TIMEOUT_MS = 10_000;

export interface LiveDeps {
  adminDb: FirebaseFirestore.Firestore;
  store: ApiStore;
  catalog: CatalogStore;
  isQuotaHit: () => boolean;
  setOrderStatusAsStore: (input: Doc, allowed?: (current: any) => boolean) => Promise<Answer>;
  setOrderStatusAsSeller: (uid: string, shopName: string, input: Doc, allowed?: (current: any) => boolean) => Promise<Answer>;
  applyProductPatches: (uid: string, patches: Array<Doc & { id: string }>) => Promise<{ updated: number; skipped: { reason: string }[] }>;
  ordersOfSeller: (uid: string) => Promise<Doc[]>;
  forgetOrders: (sellerId: string) => void;
  audit: (key: ApiKey, action: string, resource: string, details: string) => void;
}

const DATABASE_BUSY = () => new ApiError(503, 'DATABASE_UNAVAILABLE', 'The store database does not answer just now. Please try again later.', undefined, 300);

export function createLiveSource(d: LiveDeps): ApiSource {
  const { adminDb, store, catalog } = d;

  // ---------------------------------------------------------------- database reads: counted and limited
  const read = async <T>(k: ApiKey, count: (r: T) => number, go: () => Promise<T>): Promise<T> => {
    if (d.isQuotaHit()) throw DATABASE_BUSY();
    if (store.readsToday(k.id) >= READS_PER_KEY_PER_DAY || store.readsToday() >= READS_PER_DAY) {
      const midnight = new Date().setUTCHours(24, 0, 0, 0);
      throw new ApiError(429, 'DAILY_READ_LIMIT', 'The daily limit for reading orders, customers and shops is used up. Products, stock and webhooks still work.', undefined, Math.ceil((midnight - Date.now()) / 1000));
    }
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<never>((_, no) => {
      timer = setTimeout(() => no(DATABASE_BUSY()), DB_TIMEOUT_MS);
    });
    try {
      const r = await Promise.race([go(), late]);
      store.addReads(k.id, Math.max(1, count(r)));
      return r;
    } catch (err: any) {
      if (err instanceof ApiError) throw err;
      console.error('[api] database read failed:', err?.code || '', err?.message);
      throw DATABASE_BUSY();
    } finally {
      clearTimeout(timer);
    }
  };
  const readQuery = (k: ApiKey, q: FirebaseFirestore.Query) => read(k, (s: FirebaseFirestore.QuerySnapshot) => s.size, () => q.get());
  const readDoc = (k: ApiKey, ref: FirebaseFirestore.DocumentReference) => read(k, () => 1, () => ref.get());
  const docOf = (s: FirebaseFirestore.DocumentSnapshot): Doc => ({ ...(s.data() as Doc), id: s.id });
  const safeId = (id: string) => (id && id.length <= 200 && !id.includes('/') && !/^\.{1,2}$|^__.*__$/.test(id) ? id : '');

  // ---------------------------------------------------------------- who sees what
  const mine = (k: ApiKey, x: Doc | null): Doc | null => (x && (k.owner === 'STORE' || (k.sellerId && x.sellerId === k.sellerId)) ? x : null);
  const loaded = () => {
    if (!catalog.ready) throw new ApiError(503, 'STARTING', 'The store is starting. Please try again in a minute.', undefined, 60);
  };
  // An unpaid card order is not an order yet: shops do not see it, and neither does the API
  const waitsForCard = (o: Doc) => o.paymentMethod === 'CARD' && o.paymentStatus !== 'PAID' && o.status !== 'CANCELLED';

  const product = (k: ApiKey, id: string) => {
    loaded();
    return mine(k, catalog.product(id));
  };
  const order = async (k: ApiKey, idOrNumber: string): Promise<Doc | null> => {
    const id = safeId(idOrNumber);
    if (!id) return null;
    const byId = await readDoc(k, adminDb.collection('orders').doc(id));
    let o = byId.exists ? docOf(byId) : null;
    if (!o) {
      const byNumber = await readQuery(k, adminDb.collection('orders').where('orderNumber', '==', id.toUpperCase()).limit(1));
      o = byNumber.empty ? null : docOf(byNumber.docs[0]);
    }
    return o && !waitsForCard(o) ? mine(k, o) : null;
  };

  const answered = (r: Answer, what: string) => {
    if (r.http === 200) return;
    const message = String(r.body?.error || 'This change is not possible.').slice(0, 300);
    if (r.http === 404) throw notFound(what);
    if (r.http >= 500) throw DATABASE_BUSY();
    throw new ApiError(r.http, String(r.body?.code || 'NOT_POSSIBLE'), message);
  };

  return {
    products: (k) => {
      loaded();
      return k.owner === 'STORE' ? catalog.allProducts() : catalog.productsOfSeller(k.sellerId);
    },
    product,

    patchProduct: async (k, id, patch) => {
      const p = product(k, id);
      if (!p) throw notFound('Product');
      if (p.status === 'ARCHIVED') throw new ApiError(409, 'PRODUCT_ARCHIVED', 'This product is archived.');
      const r = await d.applyProductPatches(k.sellerId, [{ ...patch, id }]);
      if (r.skipped.length) throw new ApiError(409, 'PRODUCT_RULE', r.skipped[0].reason);
      d.audit(k, 'API_PRODUCT_UPDATED', `Product:${id}`, `Changed: ${Object.keys(patch).join(', ')}${patch.price !== undefined ? ` (price ${Number(p.price) || 0} to ${patch.price})` : ''}`);
      // The copy in memory follows the database a moment later
      return { ...p, ...patch, updatedAt: new Date().toISOString() };
    },

    setStock: async (k, id, change) => {
      const known = product(k, id);
      if (!known) throw notFound('Product');
      const ref = adminDb.collection('products').doc(id);
      // Read again inside the transaction: an order may take a piece at the same moment
      const write = adminDb.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const p = snap.exists ? mine(k, docOf(snap)) : null;
        if (!p) throw notFound('Product');
        const next = { ...stockUpdate(p, change, typeInfo(p.productType).countsStock), updatedAt: new Date().toISOString() };
        tx.update(ref, next);
        return { before: Number(p.stock) || 0, product: { ...p, ...next } };
      });
      return write.catch((err: any) => {
        if (err instanceof ApiError) throw err;
        console.error('[api] stock change failed:', err?.code || '', err?.message);
        // Safe to send again: the same number twice is the same stock, and a full or aborted database (8, 10) wrote
        // nothing. Any other failure of "adjust" may have been written, so a repeat could count it twice
        if (change.stock !== undefined || err?.code === 8 || err?.code === 10) throw DATABASE_BUSY();
        throw new ApiError(500, 'RESULT_UNKNOWN', 'It is not known whether this change was made. Ask for the present stock, and use a new Idempotency-Key if it is missing.');
      });
    },

    orders: async (k, f): Promise<PageOf<Doc>> => {
      const key = f.updatedSince ? 'updatedAt' : 'createdAt';
      const dir = f.updatedSince ? 1 : -1;
      const c = readCursor(f.cursor, 2);
      const wanted = (o: Doc) => !waitsForCard(o) && (!f.status || o.status === f.status);
      if (k.owner === 'SELLER') {
        if (d.isQuotaHit()) throw DATABASE_BUSY();
        const past = (o: Doc) => !c || dir * (String(o[key]).localeCompare(c[0]) || String(o.id).localeCompare(c[1])) > 0;
        const rows = (await d.ordersOfSeller(k.sellerId).catch(() => Promise.reject(DATABASE_BUSY())))
          .filter((o) => wanted(o) && past(o) && (!f.updatedSince || String(o.updatedAt) > f.updatedSince))
          .sort((a, b) => dir * (String(a[key]).localeCompare(String(b[key])) || String(a.id).localeCompare(String(b.id))));
        const take = rows.slice(0, f.limit);
        const last = take[take.length - 1];
        return { rows: take, next: rows.length > take.length ? packCursor(String(last[key]), String(last.id)) : null };
      }
      // One sorted field only (needs no extra database index); the status is checked here, so a page may
      // hold fewer orders than asked for while there are more
      let q: FirebaseFirestore.Query = adminDb.collection('orders').orderBy(key, dir > 0 ? 'asc' : 'desc').orderBy('__name__', dir > 0 ? 'asc' : 'desc');
      if (f.updatedSince) q = q.where('updatedAt', '>', f.updatedSince);
      if (c) q = q.startAfter(c[0], c[1]);
      const size = f.status ? 100 : f.limit + 1;
      const snap = await readQuery(k, q.limit(size));
      const all = snap.docs.map(docOf);
      const take: Doc[] = [];
      let seen = 0;
      for (const o of all) {
        if (take.length >= f.limit) break;
        seen++;
        if (wanted(o)) take.push(o);
      }
      const more = seen < all.length || all.length === size;
      const last = all[seen - 1];
      return { rows: take, next: more && last ? packCursor(String(last[key]), last.id) : null };
    },
    order,

    moveOrder: async (k, o, m: OrderMove) => {
      const input = { orderId: o.id, status: m.status, trackingNumber: m.tracking_number, courierName: m.courier, reason: m.reason };
      const allowed = (current: any) => !orderMoveProblem(current, m);
      answered(k.owner === 'SELLER' ? await d.setOrderStatusAsSeller(k.sellerId, k.sellerName, input, allowed) : await d.setOrderStatusAsStore(input, allowed), 'Order');
      if (o.sellerId) d.forgetOrders(o.sellerId);
      d.audit(k, 'API_ORDER_STATUS', `Order:${o.orderNumber || o.id}`, `${o.status} to ${m.status}`);
      return (await order(k, o.id)) || { ...o, status: m.status };
    },

    customers: async (k, f) => {
      const c = readCursor(f.cursor, 1);
      // Only customer accounts: staff and owner accounts never leave through the API
      let q: FirebaseFirestore.Query = adminDb.collection('users').where('role', '==', 'CUSTOMER').orderBy('__name__');
      if (c) q = q.startAfter(c[0]);
      const snap = await readQuery(k, q.limit(f.limit + 1));
      const rows = snap.docs.slice(0, f.limit).map(docOf);
      return { rows, next: snap.size > f.limit ? packCursor(rows[rows.length - 1].id) : null };
    },
    customer: async (k, id) => {
      if (!safeId(id)) return null;
      const s = await readDoc(k, adminDb.collection('users').doc(id));
      const u = s.exists ? docOf(s) : null;
      return u?.role === 'CUSTOMER' ? u : null;
    },
    sellers: async (k, f) => {
      const c = readCursor(f.cursor, 1);
      let q: FirebaseFirestore.Query = adminDb.collection('sellers').orderBy('__name__');
      if (c) q = q.startAfter(c[0]);
      const snap = await readQuery(k, q.limit(f.limit + 1));
      const rows = snap.docs.slice(0, f.limit).map(docOf);
      return { rows, next: snap.size > f.limit ? packCursor(rows[rows.length - 1].id) : null };
    },
    seller: async (k, id) => {
      if (!safeId(id)) return null;
      const s = await readDoc(k, adminDb.collection('sellers').doc(id));
      return s.exists ? docOf(s) : null;
    },
  };
}
