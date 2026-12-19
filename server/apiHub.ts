// Public API of the store: /api/v1 (documentation at /api/v1/docs, OpenAPI at /api/v1/openapi.json).
//
// - The operations are listed in server/apiSpec.ts; this file answers them.
// - Keys are made by the owner in Admin → Integrations → API (server/apiHubAdmin.ts). A live key works on the
//   store (server/apiLive.ts), a test key only on made-up data (the sandbox in server/apiSource.ts).
// - Every answer names the fields it gives (apiSource.ts views): nothing else of a document can leave, and
//   contact details only with the permission customers:contact.
// - No CORS headers: a key belongs on a server, so web pages of others cannot call the API.
// - Events (new orders, status changes, products, stock) are kept for 30 days and sent to webhooks
//   (server/apiWebhooks.ts).
import crypto from 'crypto';
import express from 'express';
import { isScope, keyProblem, maskIp, newAccessToken, parseCredential, sameHash, sha256, type ApiKey, type Scope } from './apiKeys';
import { openApiStore, type StoredEvent } from './apiStore';
import { API_VERSION, buildDocsPage, buildOpenApi, EVENT_TYPES, INCOMING_TYPES, OPERATIONS, readQuery, schemaErrors, type EventType, type Operation } from './apiSpec';
import {
  ApiError, checkPriceChange, createSandbox, customerView, notFound, orderEventData, orderMoveProblem, orderView, packCursor, productView, readCursor, sampleData,
  sellerView, stockView, type ApiSource, type OrderMove,
} from './apiSource';
import { createLiveSource, type LiveDeps } from './apiLive';
import { answerMcp, shortAnswer, splitArguments, toolsFor } from './apiMcp';
import { checkSignature, cleanWebhookUrl, createWebhookSender, loadMasterKey, secretFor, type Webhook } from './apiWebhooks';

type Doc = Record<string, any>;
type Req = express.Request & { rawBody?: Buffer };

export interface ApiHubDeps extends Omit<LiveDeps, 'store'> {
  /** Folder for the API's own database and key file (never served) */
  dir: string;
  origin: string;
  priceOf: (p: Doc) => number;
  alertOwner: (subject: string, lines: string[]) => Promise<void>;
}
interface Ctx {
  key: ApiKey;
  scopes: Scope[];
  source: ApiSource;
  params: Record<string, string>;
  query: Doc;
  body: Doc;
}
type Handler = (c: Ctx) => Promise<Doc> | Doc;

const WEBHOOKS_PER_KEY = 10;
const TOKEN_SECONDS = 3600;
const RETRY_LISTENER_MS = 5 * 60_000;
/** Why a webhook is off when the owner switched it off: only such a webhook comes back with its platform */
export const OFF_BY_STORE = 'Switched off by the store';
const DROPPED = 'The webhook was switched off';
const MISSED_MAX = 500;

export function createApiHub(router: express.Router, d: ApiHubDeps) {
  const { adminDb } = d;
  const store = openApiStore(d.dir);
  const master = loadMasterKey(d.dir);
  const keys = new Map<string, ApiKey>();
  const webhooks = new Map<string, Webhook>();
  let keysReady = false;
  let hooksReady = false;

  // ---------------------------------------------------------------- keys and webhooks, kept in memory
  const listen = <T>(col: string, target: Map<string, T>, read: (id: string, x: Doc) => T, ready: () => void) => {
    const start = () => {
      const stop = adminDb.collection(col).onSnapshot(
        (snap) => {
          for (const ch of snap.docChanges()) {
            if (ch.type === 'removed') target.delete(ch.doc.id);
            else target.set(ch.doc.id, read(ch.doc.id, ch.doc.data()));
          }
          ready();
        },
        (err: any) => {
          // The last known list stays in use; nothing is opened or closed by a database problem
          console.warn(`[api] ${col} listener stopped (${err?.code || ''}), trying again in 5 minutes`);
          stop();
          setTimeout(start, RETRY_LISTENER_MS).unref?.();
        }
      );
    };
    start();
  };
  const readKey = (id: string, x: Doc): ApiKey => ({
    id,
    name: String(x.name || ''),
    mode: x.mode === 'live' ? 'live' : 'test',
    owner: x.owner === 'STORE' ? 'STORE' : 'SELLER',
    sellerId: String(x.sellerId || ''),
    sellerName: String(x.sellerName || ''),
    scopes: (Array.isArray(x.scopes) ? x.scopes : []).filter(isScope),
    hash: String(x.hash || ''),
    last4: String(x.last4 || ''),
    ratePerMinute: Math.max(1, Math.min(600, Number(x.ratePerMinute) || 60)),
    ipAllow: (Array.isArray(x.ipAllow) ? x.ipAllow : []).map(String),
    status: x.status === 'ACTIVE' ? 'ACTIVE' : 'REVOKED',
    createdAt: String(x.createdAt || ''),
    createdBy: String(x.createdBy || ''),
    expiresAt: String(x.expiresAt || ''),
    revokedAt: x.revokedAt ? String(x.revokedAt) : undefined,
    incomingVersion: Math.max(0, Math.floor(Number(x.incomingVersion) || 0)),
    platform: String(x.platform || ''),
    paused: x.paused === true,
  });
  const readHook = (id: string, x: Doc): Webhook => ({
    id,
    keyId: String(x.keyId || ''),
    mode: x.mode === 'live' ? 'live' : 'test',
    sellerId: String(x.sellerId || ''),
    url: String(x.url || ''),
    events: (Array.isArray(x.events) ? x.events : []).map(String),
    version: Math.max(1, Math.floor(Number(x.version) || 1)),
    rotatedAt: String(x.rotatedAt || ''),
    status: x.status === 'ACTIVE' ? 'ACTIVE' : 'DISABLED',
    disabledReason: String(x.disabledReason || ''),
    createdAt: String(x.createdAt || ''),
  });
  listen('api_keys', keys, readKey, () => (keysReady = true));
  listen('api_webhooks', webhooks, readHook, () => (hooksReady = true));

  const keyCol = () => adminDb.collection('api_keys');
  const hookCol = () => adminDb.collection('api_webhooks');
  /** Saves and uses the change at once (the listener brings the same a moment later) */
  const saveKey = async (k: ApiKey) => {
    const { id, ...fields } = k;
    await keyCol().doc(id).set(JSON.parse(JSON.stringify(fields)));
    keys.set(id, k);
  };
  const saveHook = async (h: Webhook) => {
    const { id, ...fields } = h;
    await hookCol().doc(id).set(fields);
    webhooks.set(id, h);
  };

  // ---------------------------------------------------------------- events
  const sender = createWebhookSender({
    store,
    master,
    hook: (id) => webhooks.get(id) || null,
    disable: async (h, reason, tellOwner) => {
      const k = keys.get(h.keyId);
      await saveHook({ ...h, status: 'DISABLED', disabledReason: reason });
      store.dropPending(h.id, DROPPED);
      if (tellOwner && h.mode === 'live') {
        const host = new URL(h.url).hostname;
        await d
          .alertOwner(`Webhook switched off: ${host}`, [`The webhook of the API key "${k?.name || h.keyId}" to ${host} was switched off. ${reason}.`, 'Check the receiver, then switch it on again in Admin → Integrations → API.'])
          .catch((err) => console.warn('[webhooks] alert failed:', err?.message));
      }
    },
  });
  const eventBody = (e: Pick<StoredEvent, 'id' | 'type' | 'mode' | 'at' | 'data'>) => ({ id: e.id, type: e.type, api_version: 'v1', mode: e.mode, created_at: new Date(e.at).toISOString(), data: e.data });
  const keyWorks = (k: ApiKey | undefined): k is ApiKey => Boolean(k && !keyProblem({ ...k, ipAllow: [] }, ''));
  /** The events this webhook asked for and its key may see, whether or not it is switched on */
  const isFor = (h: Webhook, k: ApiKey, type: EventType, mode: string, keyId: string, sellerId: string) =>
    h.mode === mode && h.events.includes(type) && k.scopes.includes(EVENT_TYPES[type].scope) && (mode === 'live' || k.id === keyId) && (k.owner === 'STORE' || k.sellerId === sellerId);
  const mayReceive = (h: Webhook, type: EventType, mode: string, keyId: string, sellerId: string) => {
    const k = keys.get(h.keyId);
    return h.status === 'ACTIVE' && keyWorks(k) && isFor(h, k, type, mode, keyId, sellerId);
  };
  /** What happened while the webhook was off (the API keeps events for 30 days) */
  const missedOf = (h: Webhook) => {
    const k = keys.get(h.keyId);
    if (!k) return { events: [], dropped: [] };
    const events = store
      .eventsWithoutDelivery(h.id, h.mode, h.events.filter((t) => Object.prototype.hasOwnProperty.call(EVENT_TYPES, t)), Date.parse(h.createdAt) || Date.now(), MISSED_MAX)
      .filter((e) => isFor(h, k, e.type as EventType, e.mode, e.keyId, e.sellerId));
    return { events, dropped: store.droppedDeliveries(h.id, DROPPED, MISSED_MAX) };
  };
  const newDelivery = () => `dlv_${crypto.randomBytes(9).toString('hex')}`;
  const sendSample = (h: Webhook) => {
    const type = h.events[0] as EventType;
    const ev = sample(type, h.mode);
    const id = newDelivery();
    store.addDelivery(id, h.id, ev.id, type, JSON.stringify(ev));
    void sender.run();
    return id;
  };
  const emit = (mode: 'live' | 'test', keyId: string, type: EventType, e: { sellerId: string; unique: string; data: Doc }) => {
    try {
      // The same change always gets the same id: reported twice, it is kept and sent once
      const ev = { id: `evt_${sha256(`${mode}:${keyId}:${type}:${e.unique}`).slice(0, 24)}`, type, mode, at: Date.now(), data: e.data };
      if (!store.addEvent({ ...ev, sellerId: e.sellerId, keyId })) return;
      const body = JSON.stringify(eventBody(ev));
      let added = 0;
      for (const h of webhooks.values()) {
        if (mayReceive(h, type, mode, keyId, e.sellerId) && store.addDelivery(newDelivery(), h.id, ev.id, type, body)) added++;
      }
      if (added) void sender.run();
    } catch (err: any) {
      // Placing an order or saving a product never fails because of an event
      console.error('[api] event not recorded:', type, err?.message);
    }
  };
  const live = (type: EventType, e: { sellerId: string; unique: string; data: Doc }) => emit('live', '', type, e);

  const unpaidCard = (o: Doc) => o.paymentMethod === 'CARD' && o.paymentStatus !== 'PAID';
  const orderCreated = (o: Doc) => {
    // A card order becomes an order when it is paid (orderChanged below)
    if (o?.id && !unpaidCard(o)) live('order.created', { sellerId: String(o.sellerId || 'house'), unique: String(o.id), data: orderEventData(o) });
  };
  const orderChanged = (before: Doc, after: Doc) => {
    if (unpaidCard(after)) return;
    if (unpaidCard(before)) return orderCreated(after);
    if (before.status === after.status) return;
    live('order.status_changed', { sellerId: String(after.sellerId || 'house'), unique: `${after.id}:${before.status}:${after.status}:${after.updatedAt}`, data: orderEventData(after, String(before.status)) });
  };
  const WATCHED: Record<string, string> = { name: 'name', price: 'price', compareAtPrice: 'compare_at_price', status: 'status', shortDescription: 'short_description', description: 'description', category: 'category', brand: 'brand', sku: 'sku', primaryImage: 'images', images: 'images', flashPrice: 'current_price', flashStartsAt: 'current_price', flashEndsAt: 'current_price' };
  const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const prices = (p: Doc) => (p.variants || []).map((v: Doc) => [v.name, v.price ?? null]);
  const pieces = (p: Doc) => (p.variants || []).map((v: Doc) => [v.name, Number(v.stock) || 0]);
  const productChanged = (before: Doc | null, after: Doc | null) => {
    const p = after || before;
    if (!p?.id) return;
    const sellerId = String(p.sellerId || 'house');
    const data = (changed: string[]) => ({ id: p.id, sku: String(p.sku || ''), name: String(p.name || ''), status: String(p.status || ''), price: Number(p.price) || 0, changed });
    if (!after) return live('product.deleted', { sellerId, unique: `${p.id}:${p.updatedAt || p.createdAt || ''}`, data: data([]) });
    if (!before) return live('product.created', { sellerId, unique: String(p.id), data: data([]) });
    const changed = [...new Set(Object.keys(WATCHED).filter((f) => !same(before[f], after[f])).map((f) => WATCHED[f]))];
    if (!same(prices(before), prices(after))) changed.push('variants');
    if (changed.length) live('product.updated', { sellerId, unique: `${p.id}:${p.updatedAt}:${changed.join()}`, data: data(changed) });
    if ((Number(before.stock) || 0) !== (Number(after.stock) || 0) || !same(pieces(before), pieces(after))) {
      live('inventory.changed', { sellerId, unique: `${p.id}:${p.updatedAt}:${sha256(JSON.stringify([after.stock, pieces(after)])).slice(0, 12)}`, data: { ...stockView(after), previous_stock: Number(before.stock) || 0 } });
    }
  };

  // ---------------------------------------------------------------- answers
  const liveSource = createLiveSource({ ...d, store });
  const sandbox = createSandbox(store, (keyId) => (type, e) => emit('test', keyId, type, e));
  const view = { origin: d.origin, priceOf: d.priceOf };
  const contact = (c: Ctx) => c.scopes.includes('customers:contact');
  const pageOf = <T>(r: { rows: Doc[]; next: string | null }, f: (x: Doc) => T) => ({ data: r.rows.map(f), has_more: r.next !== null, next_cursor: r.next });
  /** One page of a list kept in memory, sorted by the last change (updated_since) or by id */
  const memoryPage = (rows: Doc[], q: Doc) => {
    const at = (p: Doc) => (q.updated_since ? String(p.updatedAt || p.createdAt || '') : '');
    const since = q.updated_since ? new Date(q.updated_since).toISOString() : '';
    const c = readCursor(q.cursor, 2);
    const rest = rows
      .filter((p) => !since || at(p) > since)
      .sort((a, b) => at(a).localeCompare(at(b)) || (a.id < b.id ? -1 : 1))
      .filter((p) => !c || at(p) > c[0] || (at(p) === c[0] && p.id > c[1]));
    const take = rest.slice(0, q.limit);
    const last = take[take.length - 1];
    return { rows: take, next: rest.length > take.length ? packCursor(at(last), last.id) : null };
  };
  const productOf = (c: Ctx) => {
    const p = c.source.product(c.key, c.params.product_id);
    if (!p) throw notFound('Product');
    return p;
  };
  const orderOf = async (c: Ctx) => {
    const o = await c.source.order(c.key, c.params.order_id);
    if (!o) throw notFound('Order');
    return o;
  };
  const hookView = (h: Webhook) => ({ id: h.id, url: h.url, events: h.events, status: h.status, disabled_reason: h.disabledReason, created_at: h.createdAt });
  const hookOf = (c: Ctx) => {
    const h = webhooks.get(c.params.webhook_id);
    if (!h || h.keyId !== c.key.id) throw notFound('Webhook');
    return h;
  };
  const eventTypesFor = (c: Ctx, type?: EventType) => {
    if (type && !c.scopes.includes(EVENT_TYPES[type].scope)) throw new ApiError(403, 'SCOPE_MISSING', `"${type}" needs the permission ${EVENT_TYPES[type].scope}.`);
    return (type ? [type] : (Object.keys(EVENT_TYPES) as EventType[])).filter((t) => c.scopes.includes(EVENT_TYPES[t].scope));
  };
  const sample = (type: EventType, mode: 'live' | 'test') => eventBody({ id: `evt_sample_${crypto.randomBytes(8).toString('hex')}`, type, mode, at: Date.now(), data: sampleData(type) });
  const testOnly = (c: Ctx) => {
    if (c.key.mode !== 'test') throw new ApiError(403, 'TEST_KEY_ONLY', 'This works with a test key only.');
  };
  const iso = (ms: number) => new Date(ms).toISOString();

  const handlers: Record<string, Handler> = {
    getMe: ({ key: k, scopes }) => ({
      data: {
        name: k.name, mode: k.mode, owner: k.owner, seller: k.owner === 'SELLER' ? { id: k.sellerId, name: k.sellerName } : null,
        scopes, rate_limit_per_minute: k.ratePerMinute, expires_at: k.expiresAt,
      },
    }),

    listProducts: (c) => {
      const q = c.query;
      const words = String(q.q || '').toLowerCase().split(/\s+/).filter(Boolean);
      const rows = c.source.products(c.key).filter((p) => {
        if (q.status !== 'ANY' && p.status !== q.status) return false;
        if (q.sku && String(p.sku || '') !== q.sku) return false;
        const text = `${p.name} ${p.sku}`.toLowerCase();
        return words.every((w) => text.includes(w));
      });
      return pageOf(memoryPage(rows, q), (p) => productView(p, view));
    },
    getProduct: (c) => ({ data: productView(productOf(c), view) }),
    updateProduct: async (c) => {
      const p = productOf(c);
      const { confirm_large_price_change: sure, name, price, compare_at_price, short_description, description, status } = c.body;
      const patch = Object.fromEntries(
        Object.entries({ name: name?.trim(), price, compareAtPrice: compare_at_price, shortDescription: short_description, description, status }).filter(([, v]) => v !== undefined)
      );
      if (!Object.keys(patch).length) throw new ApiError(400, 'INVALID_REQUEST', 'Send at least one field to change.');
      checkPriceChange(p, patch, sure === true);
      return { data: productView(await c.source.patchProduct(c.key, p.id, patch), view) };
    },
    listCategories: (c) => {
      const count = new Map<string, number>();
      for (const p of c.source.products(c.key)) if (p.status === 'ACTIVE' && p.category) count.set(p.category, (count.get(p.category) || 0) + 1);
      return { data: [...count].sort(([a], [b]) => a.localeCompare(b)).map(([name, active_products]) => ({ name, active_products })) };
    },

    listInventory: (c) => {
      const rows = c.source.products(c.key).filter((p) => p.status !== 'ARCHIVED' && (c.query.low_stock === undefined || stockView(p).low_stock === c.query.low_stock));
      return pageOf(memoryPage(rows, c.query), stockView);
    },
    getInventory: (c) => ({ data: stockView(productOf(c)) }),
    setInventory: async (c) => {
      const { product, before } = await c.source.setStock(c.key, c.params.product_id, c.body);
      return { data: stockView(product), previous_stock: before };
    },

    listOrders: async (c) => {
      const q = c.query;
      const r = await c.source.orders(c.key, { status: q.status, updatedSince: q.updated_since && new Date(q.updated_since).toISOString(), limit: q.limit, cursor: q.cursor });
      return pageOf(r, (o) => orderView(o, contact(c)));
    },
    getOrder: async (c) => ({ data: orderView(await orderOf(c), contact(c)) }),
    setOrderStatus: async (c) => {
      const o = await orderOf(c);
      const m: OrderMove = { status: c.body.status, tracking_number: c.body.tracking_number?.trim(), courier: c.body.courier?.trim(), reason: c.body.reason?.trim() };
      // Asked again for what is already so: nothing is done (no second e-mail to the customer)
      if (o.status === m.status && (!m.tracking_number || m.tracking_number === o.trackingNumber)) return { data: orderView(o, contact(c)) };
      const problem = orderMoveProblem(o, m);
      if (problem) throw new ApiError(409, 'NOT_POSSIBLE', problem);
      return { data: orderView(await c.source.moveOrder(c.key, o, m), contact(c)) };
    },

    listCustomers: async (c) => pageOf(await c.source.customers(c.key, c.query as any), (u) => customerView(u, contact(c))),
    getCustomer: async (c) => {
      const u = await c.source.customer(c.key, c.params.customer_id);
      if (!u) throw notFound('Customer');
      return { data: customerView(u, contact(c)) };
    },
    listSellers: async (c) => {
      const count = new Map<string, number>();
      for (const p of c.source.products(c.key)) if (p.status === 'ACTIVE') count.set(p.sellerId, (count.get(p.sellerId) || 0) + 1);
      return pageOf(await c.source.sellers(c.key, c.query as any), (x) => sellerView(x, count.get(x.id) || 0));
    },
    getSeller: async (c) => {
      const x = await c.source.seller(c.key, c.params.seller_id);
      if (!x) throw notFound('Shop');
      return { data: sellerView(x, c.source.products(c.key).filter((p) => p.sellerId === x.id && p.status === 'ACTIVE').length) };
    },

    listEvents: (c) => {
      const types = eventTypesFor(c, c.query.type);
      if (!types.length) throw new ApiError(403, 'SCOPE_MISSING', 'This key may not read any kind of event.');
      const after = Number(readCursor(c.query.cursor, 1)?.[0] || 0) || 0;
      const rows = store.listEvents({
        mode: c.key.mode, types, after, limit: c.query.limit + 1,
        ...(c.key.mode === 'test' ? { keyId: c.key.id } : {}),
        ...(c.key.owner === 'SELLER' ? { sellerId: c.key.sellerId } : {}),
      });
      const take = rows.slice(0, c.query.limit);
      const last = take[take.length - 1];
      // Always a cursor: it is kept for the next question, also when there is nothing new now
      return { data: take.map(eventBody), has_more: rows.length > take.length, next_cursor: last ? packCursor(String(last.seq)) : c.query.cursor || null };
    },
    listEventSamples: (c) => ({ data: eventTypesFor(c, c.query.type).map((t) => sample(t, c.key.mode)) }),

    listWebhooks: (c) => ({ data: [...webhooks.values()].filter((h) => h.keyId === c.key.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map(hookView) }),
    createWebhook: async (c) => {
      const events = [...new Set(c.body.events as EventType[])].sort();
      for (const t of events) eventTypesFor(c, t);
      const url = await cleanWebhookUrl(c.body.url).catch((err) => {
        throw new ApiError(400, 'BAD_URL', String(err?.message || 'The url cannot be used.'));
      });
      const own = [...webhooks.values()].filter((h) => h.keyId === c.key.id);
      const there = own.find((h) => h.status === 'ACTIVE' && h.url === url && [...h.events].sort().join() === events.join());
      if (there) return { data: hookView(there), secret: secretFor(master, 'webhook', there.id, there.version) };
      if (own.length >= WEBHOOKS_PER_KEY) throw new ApiError(409, 'TOO_MANY_WEBHOOKS', `A key can have ${WEBHOOKS_PER_KEY} webhooks. Remove one first.`);
      const h: Webhook = {
        id: `wh_${crypto.randomBytes(8).toString('hex')}`, keyId: c.key.id, mode: c.key.mode, sellerId: c.key.sellerId, url, events,
        version: 1, rotatedAt: '', status: 'ACTIVE', disabledReason: '', createdAt: new Date().toISOString(),
      };
      await saveHook(h);
      return { data: hookView(h), secret: secretFor(master, 'webhook', h.id, 1) };
    },
    deleteWebhook: async (c) => {
      const h = hookOf(c);
      await hookCol().doc(h.id).delete();
      webhooks.delete(h.id);
      store.dropPending(h.id, 'The webhook was removed');
      return { deleted: true };
    },
    testWebhook: (c) => {
      const h = hookOf(c);
      if (h.status !== 'ACTIVE') throw new ApiError(409, 'WEBHOOK_OFF', 'The webhook is switched off.');
      return { delivery_id: sendSample(h) };
    },
    rotateWebhookSecret: async (c) => {
      const h = hookOf(c);
      const next = { ...h, version: h.version + 1, rotatedAt: new Date().toISOString() };
      await saveHook(next);
      return { secret: secretFor(master, 'webhook', h.id, next.version) };
    },
    listDeliveries: (c) => ({
      data: store.deliveriesOf(hookOf(c).id, c.query.limit).map((x) => ({
        id: x.id, event_id: x.event_id, event_type: x.event_type, state: x.state, attempts: x.attempts, http_status: x.last_status, error: x.last_error,
        next_attempt_at: x.state === 'PENDING' ? iso(x.next_at) : null, created_at: iso(x.created_at),
      })),
    }),

    resetSandbox: (c) => {
      testOnly(c);
      sandbox.reset(c.key.id);
      return { reset: true };
    },
    sandboxOrder: (c) => {
      testOnly(c);
      return { data: orderView(sandbox.newOrder(c.key), contact(c)) };
    },
  };

  // ---------------------------------------------------------------- one request
  const windows = new Map<string, { n: number; until: number }>();
  /** Counts in windows of `ms`; returns how many are left (negative = over) and when it starts again */
  const count = (name: string, max: number, ms = 60_000) => {
    const now = Date.now();
    let w = windows.get(name);
    if (!w || now >= w.until) {
      if (windows.size > 20_000) for (const [k, x] of windows) if (now >= x.until) windows.delete(k);
      windows.set(name, (w = { n: 0, until: now + ms }));
    }
    w.n++;
    return { left: max - w.n, seconds: Math.max(1, Math.ceil((w.until - now) / 1000)) };
  };
  const ipOf = (req: express.Request) => String(req.ip || '');
  /** The scheme the caller used, as Cloudflare reports it: {"scheme":"https"}. '' when it says nothing */
  const callerScheme = (req: express.Request): string => {
    try {
      return String(JSON.parse(String(req.headers['cf-visitor'] || '{}'))?.scheme || '').toLowerCase();
    } catch {
      return '';
    }
  };
  /** The text after "Basic " in the Authorization header ('' = none, or too long to be one of ours) */
  const basicOf = (req: express.Request): string => {
    const h = String(req.headers.authorization || '');
    return h.length <= 406 && h.slice(0, 6).toLowerCase() === 'basic ' ? h.slice(6).trim() : '';
  };
  const slowDown = (seconds: number) => new ApiError(429, 'RATE_LIMITED', `Too many requests. Wait ${seconds} seconds.`, undefined, seconds);
  // A wrong key is answered normally at first; many from one address only get "too many" (a right key always works)
  const wrongKey = (req: express.Request, code: string, message: string) => {
    const r = count(`bad:${ipOf(req)}`, 30, 600_000);
    return r.left < 0 ? slowDown(r.seconds) : new ApiError(401, code, message);
  };

  const authenticate = (req: express.Request): { key: ApiKey; scopes: Scope[] } => {
    if (!keysReady) throw new ApiError(503, 'STARTING', 'The store is starting. Please try again in a minute.', undefined, 60);
    const raw = /^Bearer ([^\s]{10,200})$/.exec(String(req.headers.authorization || ''))?.[1];
    if (!raw) throw wrongKey(req, 'KEY_MISSING', 'Send your key in the header "Authorization: Bearer ahk_...".');
    const cred = parseCredential(raw);
    const token = cred?.kind === 'TOKEN' ? store.token(cred.hash) : null;
    const key = cred?.kind === 'KEY' ? keys.get(cred.id) : token ? keys.get(token.keyId) : undefined;
    if (!cred || !key || (cred.kind === 'KEY' && (key.mode !== cred.mode || !sameHash(key.hash, cred.hash)))) throw wrongKey(req, 'KEY_WRONG', 'This key or token is not valid.');
    const problem = keyProblem(key, ipOf(req));
    if (problem === 'IP_NOT_ALLOWED') throw new ApiError(403, problem, 'This key may not be used from this internet address.');
    // 403, not 401: the key is right and works again later, so a program must not throw it away
    if (problem === 'PAUSED') throw new ApiError(403, 'KEY_PAUSED', 'The store switched this connection off for now. The same key works again when it is switched on.');
    if (problem) throw new ApiError(401, `KEY_${problem}`, problem === 'EXPIRED' ? 'This key has expired.' : 'This key was revoked.');
    // A token never keeps a permission that its key lost meanwhile
    return { key, scopes: token ? key.scopes.filter((s) => token.scopes.includes(s)) : key.scopes };
  };

  const baseHeaders = (req: express.Request, res: express.Response, id: string) => {
    res.setHeader('X-Request-Id', id);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('X-Robots-Tag', 'noindex');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
    if (req.headers['cf-visitor']) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  };
  // Sent as text so the store's own res.json changes (its "daily limit" texts) do not apply here
  const send = (res: express.Response, status: number, body: string) => res.status(status).type('application/json').send(body);

  interface Log { id: string; at: number; key?: ApiKey; op: string; target: string; code: string }
  const fail = (res: express.Response, err: any, log: Log) => {
    const e = err instanceof ApiError ? err : new ApiError(500, 'INTERNAL', 'Something went wrong here. Please try again later.');
    if (!(err instanceof ApiError)) console.error(`[api] ${log.op} ${log.id} failed:`, err?.message || err);
    log.code = e.code;
    if (e.retryAfter) res.setHeader('Retry-After', String(e.retryAfter));
    if (e.status === 401) res.setHeader('WWW-Authenticate', 'Bearer realm="Anokha Shopping Hub API"');
    send(res, e.status, JSON.stringify({ error: { code: e.code, message: e.message, request_id: log.id, details: e.details || [] } }));
  };
  const done = (req: express.Request, res: express.Response, log: Log) => {
    // Endless wrong keys from one address are not all written down
    if (!log.key && res.statusCode === 429) return;
    try {
      store.logRequest({ id: log.id, keyId: log.key?.id || '', mode: log.key?.mode || '', op: log.op, method: req.method, target: log.target, status: res.statusCode, code: log.code, ms: Date.now() - log.at, ip: maskIp(ipOf(req)) });
    } catch (err: any) {
      console.warn('[api] request not logged:', err?.message);
    }
  };
  const limitKey = (res: express.Response, key: ApiKey) => {
    const r = count(`key:${key.id}`, key.ratePerMinute);
    res.setHeader('RateLimit-Limit', String(key.ratePerMinute));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, r.left)));
    res.setHeader('RateLimit-Reset', String(r.seconds));
    if (r.left < 0) throw slowDown(r.seconds);
  };

  /** Runs something at most once per key and name; a repeat gets the first answer again */
  const once = async (key: ApiKey, name: string, fingerprint: string, go: () => Promise<{ status: number; body: string }>): Promise<{ status: number; body: string; repeated: boolean }> => {
    const known = store.idemStart(key.id, name, fingerprint);
    if (known !== 'NEW') {
      if (known.fingerprint !== fingerprint) throw new ApiError(409, 'IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key (or event id) was already used for a different request.');
      if (!known.status) throw new ApiError(409, 'IN_PROGRESS', 'The first request with this key has not finished. Ask for the present state, and use a new key if the change is missing.', undefined, 30);
      return { status: known.status, body: known.body, repeated: true };
    }
    try {
      const r = await go();
      // Contact details are not kept, not even for a day
      store.idemDone(key.id, name, r.status, JSON.stringify(JSON.parse(r.body), (k, v) => (k === 'contact' ? null : v)));
      return { ...r, repeated: false };
    } catch (err) {
      const temporary = err instanceof ApiError && (err.status >= 500 || err.status === 429) && err.code !== 'RESULT_UNKNOWN';
      if (temporary) store.idemDrop(key.id, name);
      else {
        const e = err instanceof ApiError ? err : new ApiError(500, 'RESULT_UNKNOWN', 'It is not known whether this change was made. Ask for the present state, and use a new key if it is missing.');
        store.idemDone(key.id, name, e.status, JSON.stringify({ error: { code: e.code, message: e.message, details: e.details || [] } }));
      }
      throw err;
    }
  };

  const context = (key: ApiKey, scopes: Scope[], params: Doc, query: Doc, body: Doc): Ctx => ({ key, scopes, params, query, body, source: key.mode === 'live' ? liveSource : sandbox.source });
  const needScope = (scopes: Scope[], scope: Scope | null) => {
    if (scope && !scopes.includes(scope)) throw new ApiError(403, 'SCOPE_MISSING', `This key does not have the permission ${scope}.`);
  };

  /** One operation, done at most once per Idempotency-Key (the addresses and the MCP tools both end here) */
  const perform = (o: Operation, c: Ctx, idem: string, name: string, fingerprint: () => string) => {
    if (o.needsIdempotencyKey && !idem) throw new ApiError(400, 'IDEMPOTENCY_KEY_MISSING', 'Send the header "Idempotency-Key" with a new text for every change.');
    if (idem && !/^[\x21-\x7e]{1,100}$/.test(idem)) throw new ApiError(400, 'INVALID_REQUEST', 'Idempotency-Key: 1 to 100 letters, numbers or signs without spaces.');
    const go = async () => ({ status: o.status || 200, body: JSON.stringify(await handlers[o.id](c)) });
    if (!idem || o.method === 'get' || o.method === 'delete' || o.secretAnswer) return go().then((r) => ({ ...r, repeated: false }));
    return once(c.key, name, fingerprint(), go);
  };

  const route = (o: Operation) => async (req: Req, res: express.Response) => {
    const log: Log = { id: res.locals.requestId, at: res.locals.startedAt, op: o.id, target: Object.values(req.params).join('/'), code: '' };
    try {
      const { key, scopes } = authenticate(req);
      log.key = key;
      limitKey(res, key);
      needScope(scopes, o.scope as Scope | null);
      const q = readQuery(o.query, req.query as Doc);
      if ('errors' in q) throw new ApiError(400, 'INVALID_REQUEST', 'The address parameters are not right.', q.errors);
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      if (o.body) {
        if (!req.is('application/json')) throw new ApiError(400, 'INVALID_REQUEST', 'Send the body as JSON with the header "Content-Type: application/json".');
        const errors = schemaErrors(o.body, body);
        if (errors.length) throw new ApiError(400, 'INVALID_REQUEST', 'The body is not right.', errors);
      }
      const idem = String(req.headers['idempotency-key'] || '');
      const r = await perform(o, context(key, scopes, req.params, q.values, body), idem, `req:${idem}`, () => sha256(`${req.method} ${req.path}\n${req.rawBody || ''}`));
      if (r.repeated) res.setHeader('Idempotent-Replay', 'true');
      send(res, r.status, r.body);
    } catch (err) {
      fail(res, err, log);
    } finally {
      done(req, res, log);
    }
  };

  // ---------------------------------------------------------------- routes
  router.use((req, res, next) => {
    res.locals.requestId = `req_${crypto.randomBytes(8).toString('hex')}`;
    res.locals.startedAt = Date.now();
    baseHeaders(req, res, res.locals.requestId);
    // A key must not travel unencrypted (Cloudflare says which scheme the caller used)
    if (callerScheme(req) === 'http') {
      return void send(res, 403, JSON.stringify({ error: { code: 'HTTPS_REQUIRED', message: 'Use https://', request_id: res.locals.requestId, details: [] } }));
    }
    next();
  });
  const keepRaw = (req: express.Request, _res: unknown, buf: Buffer) => {
    (req as Req).rawBody = buf;
  };
  router.use('/incoming', express.raw({ type: () => true, limit: '256kb' }));
  router.use('/oauth/token', express.urlencoded({ extended: false, limit: '8kb' }));
  router.use(express.json({ limit: '256kb', verify: keepRaw }));

  // Public pages: written once, no visitor data in them
  const publicPage = (type: string, text: string) => (req: express.Request, res: express.Response) => {
    if (count(`page:${ipOf(req)}`, 60).left < 0) return void fail(res, slowDown(60), { id: res.locals.requestId, at: 0, op: 'page', target: '', code: '' });
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.type(type).send(text);
  };
  router.get('/openapi.json', publicPage('application/json', JSON.stringify(buildOpenApi(d.origin))));
  router.get('/docs', publicPage('html', buildDocsPage(d.origin)));
  router.get('/', (_req, res) => res.redirect(302, '/api/v1/docs'));
  router.get('/status', (req, res) => {
    if (count(`page:${ipOf(req)}`, 60).left < 0) return void fail(res, slowDown(60), { id: res.locals.requestId, at: 0, op: 'getStatus', target: '', code: '' });
    send(res, 200, JSON.stringify({ status: 'ok', version: API_VERSION, time: new Date().toISOString() }));
  });

  // OAuth 2.0 client credentials (RFC 6749 4.4): errors in the form OAuth tools expect
  router.post('/oauth/token', (req, res) => {
    const log: Log = { id: res.locals.requestId, at: res.locals.startedAt, op: 'getToken', target: '', code: '' };
    const no = (status: number, error: string, description: string) => {
      log.code = error;
      if (status === 401) res.setHeader('WWW-Authenticate', 'Basic realm="Anokha Shopping Hub API"');
      send(res, status, JSON.stringify({ error, error_description: description }));
    };
    try {
      if (!keysReady) return no(503, 'temporarily_unavailable', 'The store is starting. Try again in a minute.');
      const b: Doc = req.body && typeof req.body === 'object' ? req.body : {};
      const basic = basicOf(req);
      const [user, ...rest] = basic ? Buffer.from(basic, 'base64').toString('utf8').split(':') : [];
      const secret = String(basic ? decodeURIComponent(rest.join(':')) : b.client_secret || '');
      const clientId = String(basic ? user : b.client_id || '');
      if (b.grant_type !== 'client_credentials') return no(400, 'unsupported_grant_type', 'grant_type must be client_credentials.');
      const cred = parseCredential(secret);
      const key = cred?.kind === 'KEY' ? keys.get(cred.id) : undefined;
      if (!cred || cred.kind !== 'KEY' || !key || key.mode !== cred.mode || !sameHash(key.hash, cred.hash) || (clientId && clientId !== key.id)) {
        const r = count(`bad:${ipOf(req)}`, 30, 600_000);
        return r.left < 0 ? no(429, 'slow_down', 'Too many wrong attempts. Try again later.') : no(401, 'invalid_client', 'client_id or client_secret is wrong.');
      }
      log.key = key;
      if (keyProblem(key, ipOf(req)) === 'PAUSED') return no(403, 'access_denied', 'The store switched this connection off for now.');
      if (keyProblem(key, ipOf(req))) return no(401, 'invalid_client', 'This key is revoked, expired or not allowed from this internet address.');
      if (count(`token:${key.id}`, 30).left < 0) return no(429, 'slow_down', 'Too many tokens. One token works for an hour: use it again.');
      const asked = String(b.scope || '').split(/\s+/).filter(Boolean);
      if (asked.some((s) => !(key.scopes as string[]).includes(s))) return no(400, 'invalid_scope', 'The key does not have one of these permissions.');
      const scopes = asked.length ? asked : key.scopes;
      const t = newAccessToken();
      store.addToken(t.hash, key.id, scopes, Date.now() + TOKEN_SECONDS * 1000);
      send(res, 200, JSON.stringify({ access_token: t.full, token_type: 'Bearer', expires_in: TOKEN_SECONDS, scope: scopes.join(' ') }));
    } catch {
      no(400, 'invalid_request', 'The request is not right.');
    } finally {
      done(req, res, log);
    }
  });

  // Incoming webhooks: another system tells the store something, signed with the secret of the address
  router.post('/incoming/:id', async (req: Req, res) => {
    const log: Log = { id: res.locals.requestId, at: res.locals.startedAt, op: 'incoming', target: '', code: '' };
    try {
      if (!keysReady) throw new ApiError(503, 'STARTING', 'The store is starting. Please try again in a minute.', undefined, 60);
      const key = keys.get(req.params.id);
      const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const secrets = key?.incomingVersion ? [secretFor(master, 'incoming', key.id, key.incomingVersion)] : [];
      const bad = checkSignature(String(req.headers['x-anokha-signature'] || ''), raw, secrets);
      if (!key || bad) throw wrongKey(req, bad === 'TOO_OLD' ? 'SIGNATURE_TOO_OLD' : 'BAD_SIGNATURE', bad === 'TOO_OLD' ? 'The time of the signature is more than 5 minutes off.' : 'The address or the signature is not right.');
      log.key = key;
      const problem = keyProblem(key, ipOf(req));
      if (problem) throw new ApiError(403, `KEY_${problem}`, 'The key of this address is revoked, expired, switched off or not allowed from this internet address.');
      limitKey(res, key);
      let event: any;
      try {
        event = JSON.parse(raw.toString('utf8'));
      } catch {
        throw new ApiError(400, 'INVALID_JSON', 'The body is not valid JSON.');
      }
      const type = event?.type as keyof typeof INCOMING_TYPES;
      if (typeof event?.id !== 'string' || !/^[\x21-\x7e]{1,100}$/.test(event.id)) throw new ApiError(400, 'INVALID_REQUEST', '"id" is needed: your own id of this event (up to 100 characters).');
      if (typeof type !== 'string' || !Object.prototype.hasOwnProperty.call(INCOMING_TYPES, type)) throw new ApiError(400, 'INVALID_REQUEST', `"type" must be one of: ${Object.keys(INCOMING_TYPES).join(', ')}.`);
      const def = INCOMING_TYPES[type];
      log.op = `incoming:${type}`;
      if (!def) return void send(res, 200, JSON.stringify({ received: true, duplicate: false }));
      needScope(key.scopes, def.scope);
      const { [def.param]: target, ...fields } = event.data && typeof event.data === 'object' && !Array.isArray(event.data) ? event.data : ({} as Doc);
      const op = OPERATIONS.find((o) => o.id === def.op)!;
      const errors = [...(typeof target === 'string' && target ? [] : [`data.${def.param} is required`]), ...schemaErrors(op.body!, fields, 'data')];
      if (errors.length) throw new ApiError(400, 'INVALID_REQUEST', 'The data of the event is not right.', errors);
      log.target = target;
      const r = await once(key, `in:${event.id}`, sha256(raw.toString('utf8')), async () => {
        await handlers[op.id](context(key, key.scopes, { [def.param]: target }, {}, fields));
        return { status: 200, body: JSON.stringify({ received: true }) };
      });
      if (r.status >= 400) return void send(res, r.status, r.body);
      send(res, 200, JSON.stringify({ received: true, duplicate: r.repeated }));
    } catch (err) {
      fail(res, err, log);
    } finally {
      done(req, res, log);
    }
  });

  // AI agents (MCP): the same operations as tools, with the same keys, permissions, limits and log (server/apiMcp.ts)
  router.post('/mcp', async (req: Req, res) => {
    const log: Log = { id: res.locals.requestId, at: res.locals.startedAt, op: 'mcp', target: '', code: '' };
    try {
      // A web page of somebody else must not use a visitor's connection to talk to this address
      const from = String(req.headers.origin || '');
      if (from && from !== d.origin) throw new ApiError(403, 'ORIGIN_NOT_ALLOWED', 'This address is for programs, not for web pages.');
      const { key, scopes } = authenticate(req);
      log.key = key;
      limitKey(res, key);
      if (!req.is('application/json')) throw new ApiError(400, 'INVALID_REQUEST', 'Send the body as JSON with the header "Content-Type: application/json".');
      const header = (name: string) => String(req.headers[name] || '');
      const r = await answerMcp(
        req.body,
        { version: header('mcp-protocol-version'), method: header('mcp-method'), name: header('mcp-name') },
        toolsFor(scopes, key.mode),
        async (tool, args) => {
          const wrong = schemaErrors(tool.input, args, 'arguments');
          if (wrong.length) return { ok: false, code: 'INVALID_REQUEST', message: 'The arguments are not right.', details: wrong };
          const { params, query, body, idem } = splitArguments(tool, args);
          log.target = Object.values(params).join('/');
          try {
            needScope(scopes, tool.op.scope as Scope | null);
            const x = await perform(tool.op, context(key, scopes, params, query, body), idem, `mcp:${idem}`, () => sha256(JSON.stringify([tool.name, params, body])));
            const answer = JSON.parse(x.body);
            if (x.status >= 400) return { ok: false, code: answer.error.code, message: answer.error.message, details: answer.error.details || [] };
            return { ok: true, answer: shortAnswer(tool, answer) };
          } catch (err: any) {
            if (err instanceof ApiError) return { ok: false, code: err.code, message: err.message, details: err.details || [] };
            console.error(`[api] mcp ${tool.name} ${log.id} failed:`, err?.message || err);
            return { ok: false, code: 'INTERNAL', message: 'Something went wrong here. Please try again later.', details: [] };
          }
        }
      );
      log.op = r.op;
      log.code = r.code;
      if (r.body) send(res, r.status, JSON.stringify(r.body));
      else res.status(r.status).end();
    } catch (err) {
      fail(res, err, log);
    } finally {
      done(req, res, log);
    }
  });

  for (const o of OPERATIONS) {
    if (o.scope === 'public') continue;
    if (!handlers[o.id]) {
      console.error(`[api] operation without a handler: ${o.id}`);
      continue;
    }
    router[o.method](o.path.replace(/\{(\w+)\}/g, ':$1'), route(o));
  }
  const byPath = new Map<string, string[]>([['/mcp', ['POST']]]);
  for (const o of OPERATIONS) byPath.set(o.path, [...(byPath.get(o.path) || []), o.method.toUpperCase()]);
  /** /products/abc (or /products/abc/) is an address of /products/{product_id} */
  const isAddressOf = (pattern: string, path: string): boolean => {
    const want = pattern.split('/');
    const have = path.split('/');
    if (have.length === want.length + 1 && !have[have.length - 1]) have.pop();
    return have.length === want.length && want.every((x, i) => (x.startsWith('{') ? have[i] !== '' : x === have[i]));
  };
  router.use((req, res) => {
    const there = [...byPath].find(([p]) => isAddressOf(p, req.path));
    if (there) res.setHeader('Allow', there[1].join(', '));
    const e = there ? new ApiError(405, 'METHOD_NOT_ALLOWED', `Use ${there[1].join(' or ')} here.`) : new ApiError(404, 'NOT_FOUND', 'This address does not exist. See /api/v1/docs.');
    fail(res, e, { id: res.locals.requestId, at: 0, op: 'unknown', target: '', code: '' });
  });
  // Bodies that could not be read
  router.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const e = err?.type === 'entity.too.large' ? new ApiError(413, 'TOO_LARGE', 'The body is larger than 256 KB.') : err?.status === 400 || err instanceof SyntaxError ? new ApiError(400, 'INVALID_JSON', 'The body is not valid JSON.') : err;
    fail(res, e, { id: res.locals.requestId || '', at: 0, op: 'body', target: '', code: '' });
  });

  // ---------------------------------------------------------------- for the admin console and the checks
  /** Uses the change at once, even when the database is slow or away, and saves it again until it is kept */
  const stopNow = async (list: ApiKey[], hooks: Webhook[], why: string) => {
    for (const k of list) keys.set(k.id, k);
    for (const h of hooks) {
      webhooks.set(h.id, h);
      store.dropPending(h.id, why);
    }
    const save = () => Promise.all([...list.map(saveKey), ...hooks.map(saveHook)]);
    const again = (left: number): unknown => left > 0 && setTimeout(() => save().catch(() => again(left - 1)), 30_000).unref();
    try {
      await save();
    } catch (err) {
      again(100);
      throw err;
    }
  };
  return {
    orderCreated,
    orderChanged,
    productChanged,
    store,
    keys,
    webhooks,
    saveKey,
    saveHook,
    ready: () => keysReady && hooksReady,
    sendNow: () => void sender.run(),
    dropKey: async (k: ApiKey) => {
      const hooks = [...webhooks.values()].filter((h) => h.keyId === k.id).map((h): Webhook => ({ ...h, status: 'DISABLED', disabledReason: 'The key was revoked' }));
      store.dropTokens(k.id);
      await stopNow([{ ...k, status: 'REVOKED', revokedAt: new Date().toISOString() }], hooks, 'The key was revoked');
    },
    /** Admin → Integrations: off = these keys are refused and their webhooks stop; nothing is deleted */
    pauseKeys: async (list: ApiKey[]) => {
      const hooks = [...webhooks.values()].filter((h) => h.status === 'ACTIVE' && list.some((k) => k.id === h.keyId)).map((h): Webhook => ({ ...h, status: 'DISABLED', disabledReason: OFF_BY_STORE }));
      await stopNow(list.map((k) => ({ ...k, paused: true })), hooks, DROPPED);
    },
    /** On again: the same keys and the webhooks the store itself switched off */
    resumeKeys: async (list: ApiKey[]) => {
      for (const k of list) await saveKey({ ...k, paused: false });
      for (const h of [...webhooks.values()]) {
        if (h.status === 'DISABLED' && h.disabledReason === OFF_BY_STORE && list.some((k) => k.id === h.keyId)) await saveHook({ ...h, status: 'ACTIVE', disabledReason: '' });
      }
    },
    /** A made-up event to one webhook; answers what the receiver said (or that it is still being tried) */
    testHook: async (h: Webhook, waitMs = 12_000) => {
      const id = sendSample(h);
      const end = Date.now() + waitMs;
      for (;;) {
        const x = store.delivery(id);
        if (x?.state === 'DELIVERED') return { ok: true, status: x.last_status, error: '' };
        if (x && x.attempts > 0 && x.state !== 'SENDING') return { ok: false, status: x.last_status, error: x.last_error || 'No answer' };
        if (Date.now() > end) return { ok: false, status: 0, error: 'No answer yet; it is tried again by itself' };
        await new Promise((r) => setTimeout(r, 150));
      }
    },
    missedCount: (h: Webhook) => {
      const m = missedOf(h);
      return m.events.length + m.dropped.length;
    },
    /** Sends what this webhook missed, oldest first, each event once */
    sendMissed: (h: Webhook) => {
      const m = missedOf(h);
      let n = 0;
      for (const e of m.events) if (store.addDelivery(newDelivery(), h.id, e.id, e.type, JSON.stringify(eventBody(e)))) n++;
      for (const id of m.dropped) if (store.retryDelivery(id)) n++;
      if (n) void sender.run();
      return n;
    },
    newIncomingSecret: async (k: ApiKey) => {
      const next = { ...k, incomingVersion: k.incomingVersion + 1 };
      await saveKey(next);
      return secretFor(master, 'incoming', k.id, next.incomingVersion);
    },
  };
}
export type ApiHub = ReturnType<typeof createApiHub>;
