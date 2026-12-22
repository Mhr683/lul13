import crypto from 'crypto';
import type express from 'express';
import { HELPER_INVITE_DAYS, MAX_HELPERS, cleanAreas, type HelperArea, type ShopHelper } from '../src/services/shopHelpers';

// Helpers of a shop: people who work in Seller Center with their own login, for the areas the owner gave them.
//
//   shop_helpers/{shop}_{hash of the e-mail}  shopId, email, areas, state INVITED / ACTIVE, helperUid once accepted
//   shop_helper_log/{shop}_{time, newest first}_{random}   one step of a helper: at, who, email, uid, what. Written once,
//                                             never changed; read by the id, so only this shop's newest ones are read
//
// Browsers cannot read either of them (firestore.rules refuses everything that is not listed).
//
// Every seller route goes through requireSeller (server/marketplace.ts). For a helper it asks helperMay() with the
// route's own pattern. A route that is not in the list below is refused, so a new seller route is closed to helpers
// until somebody adds it here on purpose.

type Handler = (req: express.Request, res: express.Response, next: express.NextFunction) => any;

/** What the step is called in the owner's list; no text = not written down (nothing was changed) */
type Rule = { area: HelperArea | 'ANY'; step?: (req: express.Request) => string };

const text = (v: unknown, max = 60) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

const ROUTES: Record<string, Rule> = {
  // The bell: how many orders and chats are waiting
  'GET /api/seller/alerts': { area: 'ANY' },

  'GET /api/seller/orders': { area: 'ORDERS' },
  'GET /api/seller/orders/:id/customer-record': { area: 'ORDERS' },
  'POST /api/seller/orders/status': { area: 'ORDERS', step: (r) => `Order status: ${text(r.body?.status, 30).toLowerCase().replace(/_/g, ' ')}` },
  'POST /api/seller/orders/step': { area: 'ORDERS', step: () => 'Packing step' },
  'POST /api/seller/orders/delivery': { area: 'ORDERS', step: () => 'Delivery or way back' },
  'POST /api/seller/orders/cancel-request/decline': { area: 'ORDERS', step: () => 'Kept an order the customer wanted to cancel' },
  'POST /api/seller/orders/event': { area: 'ORDERS', step: () => 'Tracking note' },
  'GET /api/seller/couriers': { area: 'ORDERS' },
  'POST /api/seller/couriers/book': { area: 'ORDERS', step: () => 'Booked a courier' },
  'GET /api/seller/couriers/label': { area: 'ORDERS' },
  'GET /api/seller/returns': { area: 'ORDERS' },
  'POST /api/seller/returns/:id/respond': { area: 'ORDERS', step: () => 'Answered a return request' },
  'GET /api/seller/order-chats/unread': { area: 'ORDERS' },
  'GET /api/seller/order-chat/:orderId': { area: 'ORDERS' },
  'POST /api/seller/order-chat/:orderId': { area: 'ORDERS', step: () => 'Wrote to the customer' },

  'GET /api/seller/products': { area: 'PRODUCTS' },
  'GET /api/seller/products/:id': { area: 'PRODUCTS' },
  'POST /api/seller/products': { area: 'PRODUCTS', step: (r) => `${r.body?.id ? 'Changed' : 'Added'} "${text(r.body?.name)}": PKR ${text(r.body?.price, 12)}, stock ${text(r.body?.stock, 8)}` },
  'POST /api/seller/media/upload': { area: 'PRODUCTS' },

  'GET /api/seller/questions/waiting': { area: 'CUSTOMERS' },
  'GET /api/seller/questions': { area: 'CUSTOMERS' },
  'POST /api/seller/questions/:id/answer': { area: 'CUSTOMERS', step: () => 'Answered a question' },
  'GET /api/seller/feedback': { area: 'CUSTOMERS' },
  'POST /api/seller/feedback/:id/reply': { area: 'CUSTOMERS', step: () => 'Answered a review' },
  'GET /api/seller/activity': { area: 'CUSTOMERS' },
  'POST /api/seller/activity/read': { area: 'CUSTOMERS' },
};
export const HELPER_ROUTES = Object.fromEntries(Object.entries(ROUTES).map(([k, r]) => [k, r.area]));

export interface HelperAccess {
  id: string;
  uid: string;
  shopId: string;
  who: string;
  /** The address the owner invited: it stays the same, the name is the helper's own to change */
  email: string;
  areas: HelperArea[];
}

const normEmail = (v: unknown) => String(v ?? '').trim().toLowerCase();
/** Newest first when sorted by id */
const logId = (shopId: string, at: number) => `${shopId}_${String(9_999_999_999_999 - at).padStart(13, '0')}_${crypto.randomBytes(4).toString('hex')}`;
const isEmail = (v: string) => v.length <= 160 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

export function createShopHelpers(adminDb: FirebaseFirestore.Firestore) {
  const col = () => adminDb.collection('shop_helpers');
  const log = () => adminDb.collection('shop_helper_log');

  // Who helps which shop, and the open invitations; emptied on every change, so removing a helper works at once
  const KEPT_MS = 10 * 60_000;
  const cache = new Map<string, { at: number; access: HelperAccess | null }>();
  const inviteCache = new Map<string, { at: number; list: any[] }>();
  let changes = 0;
  const forget = () => {
    changes++;
    cache.clear();
    inviteCache.clear();
  };

  const helperOf = async (uid: string): Promise<HelperAccess | null> => {
    const hit = cache.get(uid);
    if (hit && Date.now() - hit.at < KEPT_MS) return hit.access;
    const before = changes;
    const snap = await col().where('helperUid', '==', uid).limit(5).get();
    const h = snap.docs.map((x) => ({ ...(x.data() as any), id: x.id })).find((x) => x.state === 'ACTIVE');
    const access = h ? { id: h.id, uid, shopId: String(h.shopId), who: text(h.name || h.email, 80), email: normEmail(h.email), areas: cleanAreas(h.areas) } : null;
    if (cache.size > 2000) cache.clear();
    // Changed while it was being read: this answer may be the old one, so it is not kept
    if (changes === before) cache.set(uid, { at: Date.now(), access });
    return access;
  };

  /** Whether this helper may use the route the request matched (its own pattern, not the typed address) */
  const helperMay = (helper: HelperAccess, req: express.Request): boolean => {
    const area = HELPER_ROUTES[`${req.method} ${(req as any).route?.path}`];
    return area === 'ANY' || (Boolean(area) && helper.areas.includes(area as HelperArea));
  };

  const writeDown = async (h: { shopId: string; uid: string; who: string; email: string }, what: string) => {
    try {
      const now = Date.now();
      await log().doc(logId(h.shopId, now)).create({ shopId: h.shopId, at: new Date(now).toISOString(), who: h.who, email: h.email, uid: h.uid, what });
    } catch (err) {
      console.error('[shop helpers] step not written down:', err);
    }
  };

  /** After a step that worked: one line for the owner, with the order number where there is one */
  const noteStep = (helper: HelperAccess, req: express.Request, res: express.Response) => {
    const step = ROUTES[`${req.method} ${(req as any).route?.path}`]?.step;
    if (!step) return;
    const what = step(req);
    const orderId = text(req.body?.orderId || req.params?.orderId, 128);
    res.on('finish', async () => {
      if (res.statusCode >= 400) return;
      let number = '';
      if (orderId && !orderId.includes('/')) {
        const o = await adminDb.collection('orders').doc(orderId).get().catch(() => null);
        if (o?.data()?.sellerId === helper.shopId) number = text(o.data()?.orderNumber, 30);
      }
      await writeDown(helper, number ? `${what} (${number})` : what);
    });
  };

  /** Open invitations for this e-mail address (the caller has proved the address) */
  const invitesFor = async (email: string) => {
    const e = normEmail(email);
    if (!isEmail(e)) return [];
    let hit = inviteCache.get(e);
    if (!hit || Date.now() - hit.at > KEPT_MS) {
      const before = changes;
      const snap = await col().where('email', '==', e).limit(10).get();
      hit = { at: Date.now(), list: snap.docs.map((x) => ({ ...(x.data() as any), id: x.id })) };
      if (inviteCache.size > 2000) inviteCache.clear();
      if (changes === before) inviteCache.set(e, hit);
    }
    return hit.list
      .filter((x) => x.state === 'INVITED' && Date.parse(x.expiresAt) > Date.now())
      .map((x) => ({ id: x.id as string, shopName: text(x.shopName, 120), areas: cleanAreas(x.areas) }));
  };

  // ------------------------------------------------------------------ routes

  const registerRoutes = (
    app: express.Express,
    d: { requireAuth: Handler; requireSeller: Handler; limitPerIp: (name: string, max: number, windowMs?: number) => Handler }
  ) => {
    const failed = (res: express.Response, err: unknown, where: string) => {
      console.error(`[shop helpers] ${where} failed:`, err);
      res.status(503).json({ error: 'Could not save. Please try again.' });
    };
    const view = (x: any): ShopHelper => ({
      id: x.id,
      email: x.email,
      name: x.name || '',
      areas: cleanAreas(x.areas),
      state: x.state === 'ACTIVE' ? 'ACTIVE' : Date.parse(x.expiresAt) > Date.now() ? 'INVITED' : 'ENDED',
      invitedAt: x.invitedAt,
      expiresAt: x.expiresAt,
      acceptedAt: x.acceptedAt || '',
    });
    // Only the owner gets here: these routes are not in ROUTES, so requireSeller refuses a helper
    const ownHelper = async (shopId: string, id: unknown) => {
      const key = text(id, 200);
      if (!key || key.includes('/')) return null;
      const snap = await col().doc(key).get();
      return snap.exists && snap.data()?.shopId === shopId ? snap : null;
    };

    app.get('/api/seller/helpers', d.requireSeller, async (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      try {
        const shopId = (req as any).user.uid as string;
        const [list, steps] = await Promise.all([
          col().where('shopId', '==', shopId).limit(30).get(),
          log().orderBy('__name__').startAt(log().doc(`${shopId}_0`)).endAt(log().doc(`${shopId}_9\uf8ff`)).limit(50).get(),
        ]);
        const helpers = list.docs.map((x) => view({ ...x.data(), id: x.id })).sort((a, b) => b.invitedAt.localeCompare(a.invitedAt));
        const shown = steps.docs.map((x) => x.data() as any).filter((x) => x.shopId === shopId);
        res.json({ success: true, helpers, steps: shown.map((x) => ({ at: x.at, who: x.who, email: x.email, what: x.what })) });
      } catch (err) {
        console.error('[shop helpers] list failed:', err);
        res.status(503).json({ error: 'Could not load your helpers. Please try again.' });
      }
    });

    app.post('/api/seller/helpers', d.requireSeller, d.limitPerIp('shop-helpers', 20), async (req, res) => {
      const shopId = (req as any).user.uid as string;
      const email = normEmail(req.body?.email);
      const areas = cleanAreas(req.body?.areas);
      if (!isEmail(email)) return res.status(400).json({ error: 'Write the e-mail address your helper signs in with.' });
      if (!areas.length) return res.status(400).json({ error: 'Choose at least one thing this helper may do.' });
      if (email === normEmail((req as any).user.email)) return res.status(400).json({ error: 'This is your own e-mail address.' });
      try {
        const list = await col().where('shopId', '==', shopId).limit(30).get();
        if (list.docs.some((x) => x.data().email === email)) return res.status(409).json({ error: 'This person is already in your list.' });
        if (list.size >= MAX_HELPERS) return res.status(409).json({ error: `A shop can have ${MAX_HELPERS} helpers. Remove one first.` });
        const id = `${shopId}_${crypto.createHash('sha256').update(email).digest('hex').slice(0, 24)}`;
        const now = Date.now();
        const saved = {
          shopId,
          shopName: text((req as any).seller?.shopName, 120),
          email,
          areas,
          state: 'INVITED',
          invitedAt: new Date(now).toISOString(),
          expiresAt: new Date(now + HELPER_INVITE_DAYS * 86_400_000).toISOString(),
        };
        await col().doc(id).create(saved);
        forget();
        // The same answer whether this e-mail address has an account here or not
        res.status(201).json({ success: true, helper: view({ ...saved, id }) });
      } catch (err: any) {
        if (err?.code === 6) return res.status(409).json({ error: 'This person is already in your list.' });
        failed(res, err, 'invite');
      }
    });

    app.post('/api/seller/helpers/:id/areas', d.requireSeller, async (req, res) => {
      const areas = cleanAreas(req.body?.areas);
      if (!areas.length) return res.status(400).json({ error: 'Leave at least one, or remove this helper.' });
      try {
        const snap = await ownHelper((req as any).user.uid, req.params.id);
        if (!snap) return res.status(404).json({ error: 'This helper is not in your list.' });
        await snap.ref.update({ areas });
        forget();
        res.json({ success: true, areas });
      } catch (err) {
        failed(res, err, 'areas');
      }
    });

    app.post('/api/seller/helpers/:id/remove', d.requireSeller, async (req, res) => {
      try {
        const shopId = (req as any).user.uid as string;
        const snap = await ownHelper(shopId, req.params.id);
        if (!snap) return res.status(404).json({ error: 'This helper is not in your list.' });
        await snap.ref.delete();
        forget();
        res.json({ success: true });
        const h = snap.data() as any;
        if (h.state === 'ACTIVE') await writeDown({ shopId, uid: String(h.helperUid || ''), who: text(h.name || h.email, 80), email: normEmail(h.email) }, 'Removed by the owner');
      } catch (err) {
        if (res.headersSent) return console.error('[shop helpers] remove:', err);
        failed(res, err, 'remove');
      }
    });

    // The invited person's answer. It needs an account with the invited, proved e-mail address
    app.post('/api/seller/helper-invites/:id', d.requireAuth, d.limitPerIp('helper-invite', 20), async (req, res) => {
      const user = (req as any).user;
      const id = text(req.params.id, 200);
      if (!user.emailVerified || !id || id.includes('/')) return res.status(404).json({ error: 'This invitation is not open any more.' });
      try {
        const answer = await adminDb.runTransaction(async (tx) => {
          const ref = col().doc(id);
          const inv = (await tx.get(ref)).data() as any;
          if (!inv || inv.state !== 'INVITED' || inv.email !== normEmail(user.email) || Date.parse(inv.expiresAt) <= Date.now()) return { http: 404, error: 'This invitation is not open any more.' };
          if (req.body?.accept !== true) {
            tx.delete(ref);
            return { http: 200, accepted: false };
          }
          const own = (await tx.get(adminDb.collection('sellers').doc(user.uid))).data() as any;
          if (own && own.status !== 'REJECTED') return { http: 409, error: 'This account has its own shop. Ask for an invitation to another e-mail address.' };
          const others = await tx.get(col().where('helperUid', '==', user.uid).limit(5));
          if (others.docs.some((x) => x.data().state === 'ACTIVE')) return { http: 409, error: 'You already help another shop. Leave that shop first.' };
          tx.update(ref, { state: 'ACTIVE', helperUid: user.uid, name: text(user.name, 80), acceptedAt: new Date().toISOString() });
          return { http: 200, accepted: true, by: { shopId: String(inv.shopId), uid: String(user.uid), who: text(user.name || user.email, 80), email: normEmail(inv.email) } };
        });
        forget();
        if ('error' in answer) return res.status(answer.http!).json({ error: answer.error });
        res.json({ success: true, accepted: answer.accepted });
        if (answer.by) await writeDown(answer.by, 'Accepted the invitation');
      } catch (err) {
        if (res.headersSent) return console.error('[shop helpers] answer:', err);
        failed(res, err, 'answer');
      }
    });

    app.post('/api/seller/helper-leave', d.requireAuth, async (req, res) => {
      try {
        const helper = await helperOf((req as any).user.uid);
        if (!helper) return res.status(404).json({ error: 'You do not help a shop.' });
        await col().doc(helper.id).delete();
        forget();
        res.json({ success: true });
        await writeDown(helper, 'Left the shop');
      } catch (err) {
        if (res.headersSent) return console.error('[shop helpers] leave:', err);
        failed(res, err, 'leave');
      }
    });
  };

  return { helperOf, helperMay, noteStep, invitesFor, registerRoutes, forget };
}
export type ShopHelpers = ReturnType<typeof createShopHelpers>;

// ------------------------------------------------------------------ what a helper does not see

/** An order without the owner's money: commission, earning, payout, cost of goods */
export const orderForHelper = (o: any) => {
  const { commissionPercent, commissionAmount, sellerEarning, payoutId, cashWithSeller, storeDue, shippingToStore, supplierCost, ...rest } = o;
  return { ...rest, supplierItems: (o.supplierItems || []).map(({ supplierCostPrice, ...s }: any) => s) };
};

/** The shop as a helper's page needs it: no reasons, contact details, settings or numbers of the owner */
export const shopForHelper = (s: any) =>
  Object.fromEntries(
    ['id', 'shopName', 'status', 'logoUrl', 'vendorId', 'city', 'conductVersion', 'shipsFromCountry', 'warehouseCountry', 'countryCode', 'followers']
      .filter((k) => s?.[k] !== undefined)
      .map((k) => [k, s[k]])
  );

/** Download links and licence keys belong to the owner */
export const ownerOnlyProduct = (type: unknown) => type === 'DIGITAL' || type === 'SOFTWARE';
