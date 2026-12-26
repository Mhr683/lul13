import type express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { newPushKeys, readPushAddress, sendPush, type PushAddress, type PushKeys, type PushResult } from './webPush';
import { fnOn, offText } from './functionSwitches';

// Messages on the phone or computer while the store is closed: a customer hears about an own order, a seller about a
// new order, a customer's message and a question about a product. Only for people who pressed the button themselves, never
// advertising. A lock screen can be read by anybody, so there is no name, address, phone number, price of an order or
// text of a chat message or question in them.
//
//   push_subscriptions/{hash of the address}   { uid, kind, endpoint, p256dh, auth, createdAt }   (server only)
//
// The addresses of an account are read once and then known here: every change goes through this file.
// The key pair is the store's name at the push services. A new pair ends every subscription until the browser is
// opened again, so it is kept in .private (part of every backup).

type Handler = (req: express.Request, res: express.Response, next: express.NextFunction) => any;
export type PushKind = 'CUSTOMER' | 'SELLER';
interface Device extends PushAddress {
  id: string;
  uid: string;
  kind: PushKind;
  createdAt: string;
}
interface Message {
  title: string;
  body: string;
  /** A newer message with the same tag takes the place of the older one on the screen */
  tag: string;
  /** Where a tap leads (a path of the same site) */
  url: string;
  /** Seller Center: the tab to open */
  tab?: string;
}

interface Deps {
  adminDb: FirebaseFirestore.Firestore;
  requireAuth: Handler;
  limitPerIp: (name: string, max: number, windowMs?: number) => Handler;
  /** The store's own goods have no seller to tell */
  houseSellerId: () => string;
  /** The account has its own shop (a helper has none) */
  hasOwnShop: (uid: string) => Promise<boolean>;
  /** The store's own address, told to the push services (https://...) */
  siteUrl: () => string;
  keyFile: string;
  /** The database has no room today: nothing is read for a message */
  mustWait: () => boolean;
}

const MAX_DEVICES = 5;
/** For one account; chat messages and questions have their own count, so nobody can write a shop's order news away */
const MAX_AN_HOUR = 30;
const DAY_S = 86_400;

/** What a customer is told; the steps in the shop (being packed, packed) are only shown in the store's bell */
export const CUSTOMER_TEXTS: Record<string, string> = {
  CONFIRMED: 'Your order was accepted. The seller will pack it soon.',
  SHIPPED: 'Your parcel was handed to the courier.',
  OUT_FOR_DELIVERY: 'Your parcel is out for delivery today.',
  DELIVERED: 'Your parcel was delivered. Thank you!',
  CANCELLED: 'Your order was cancelled.',
  RETURNED: 'Your parcel came back to the seller.',
  REFUNDED: 'Your refund was sent.',
  QUOTE_READY: 'The delivery price for your order is ready.',
};

const idOf = (endpoint: string) => crypto.createHash('sha256').update(endpoint).digest('hex').slice(0, 40);
const topicOf = (tag: string) => crypto.createHash('sha256').update(tag).digest('base64url').slice(0, 32);
const number = (order: any) => String(order?.orderNumber || '').replace(/[^\w-]/g, '').slice(0, 30);

/** From the file; made once when there is none. Null when neither works: then there are no messages, everything else goes on */
export function loadPushKeys(file: string): PushKeys | null {
  try {
    const k = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (Buffer.from(String(k.publicKey), 'base64url').length === 65 && Buffer.from(String(k.privateKey), 'base64url').length === 32) return { publicKey: k.publicKey, privateKey: k.privateKey };
    console.error('[push] the key file is damaged: messages are off (the last backup has a good copy)');
    return null;
  } catch (err: any) {
    if (err?.code !== 'ENOENT') {
      console.error('[push] the key file cannot be read: messages are off:', err?.message);
      return null;
    }
  }
  try {
    const keys = newPushKeys();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(keys), { flag: 'wx', mode: 0o600 });
    return keys;
  } catch (err: any) {
    console.error('[push] no key could be saved: messages are off:', err?.message);
    return null;
  }
}

export function createPushMessages(d: Deps) {
  const keys = loadPushKeys(d.keyFile);
  const col = () => d.adminDb.collection('push_subscriptions');
  const known = new Map<string, Device[]>();
  const sentTimes = new Map<string, number[]>();

  const devicesOf = async (uid: string): Promise<Device[]> => {
    const hit = known.get(uid);
    if (hit) return hit;
    if (d.mustWait()) return [];
    const snap = await col().where('uid', '==', uid).limit(20).get();
    const list = snap.docs.map((x) => ({ ...(x.data() as Device), id: x.id }));
    if (known.size > 5000) known.clear();
    // Something was changed while this was read: that one is newer
    if (!known.has(uid)) known.set(uid, list);
    return known.get(uid)!;
  };
  const without = (uid: string, id: string) => {
    const list = known.get(uid);
    if (list) known.set(uid, list.filter((x) => x.id !== id));
  };

  const deliver = async (x: Device, m: Message, ttlSeconds: number): Promise<PushResult> => {
    const r = await sendPush(x, JSON.stringify(m), { keys: keys!, contact: d.siteUrl(), ttlSeconds, topic: topicOf(m.tag) });
    if (r === 'GONE') {
      without(x.uid, x.id);
      await col().doc(x.id).delete().catch(() => {});
    }
    return r;
  };

  /** The owner can switch these messages off (Admin → Control) */
  const allowed = (kind: PushKind, uid: string) => (kind === 'SELLER' ? fnOn('seller.phoneAlerts', uid) : fnOn('store.phoneAlerts'));

  /** Never waited for and never fails: an order or a chat message does not depend on it */
  const tell = async (uid: string, kind: PushKind, m: Message, ttlSeconds = DAY_S): Promise<void> => {
    if (!keys || !uid || !allowed(kind, uid)) return;
    try {
      const devices = (await devicesOf(uid)).filter((x) => x.kind === kind);
      if (!devices.length) return;
      const now = Date.now();
      const count = `${uid} ${m.tag.startsWith('chat-') ? 'chat' : m.tag === 'question' ? 'question' : 'order'}`;
      const recent = (sentTimes.get(count) || []).filter((t) => now - t < 3_600_000);
      if (recent.length >= MAX_AN_HOUR) return;
      if (sentTimes.size > 5000) sentTimes.clear();
      sentTimes.set(count, [...recent, now]);
      await Promise.all(devices.map((x) => deliver(x, m, ttlSeconds)));
    } catch (err: any) {
      console.warn('[push] not sent:', err?.message);
    }
  };

  const orderPage = (order: any) => `/track?order=${encodeURIComponent(number(order))}`;

  /** An order got a new status */
  const orderStatus = (order: any, from: string, to: string) => {
    if (from === to || !order?.userId || !CUSTOMER_TEXTS[to]) return;
    void tell(String(order.userId), 'CUSTOMER', { title: `Order ${number(order)}`, body: CUSTOMER_TEXTS[to], tag: `order-${number(order)}`, url: orderPage(order) }, 3 * DAY_S);
  };
  /** A new order for the shop (a card order only after it is paid: same moment as the e-mail) */
  const newOrder = (order: any) => {
    const sellerId = String(order?.sellerId || '');
    if (!sellerId || sellerId === d.houseSellerId() || ['CANCELLED', 'QUOTE_REQUESTED'].includes(order.status)) return;
    if (order.paymentMethod === 'CARD' && order.paymentStatus !== 'PAID') return;
    void tell(sellerId, 'SELLER', { title: 'New order', body: `Order ${number(order)} is waiting for you.`, tag: `new-order-${number(order)}`, url: '/seller', tab: 'ORDERS' });
  };
  /** Somebody wrote in the chat of an order */
  const chatMessage = (order: any, from: 'CUSTOMER' | 'SELLER') => {
    if (from === 'SELLER') {
      void tell(String(order?.userId || ''), 'CUSTOMER', { title: `Order ${number(order)}`, body: 'The seller sent you a message.', tag: `chat-${number(order)}`, url: orderPage(order) });
    } else if (order?.sellerId && order.sellerId !== d.houseSellerId()) {
      void tell(String(order.sellerId), 'SELLER', { title: 'New message', body: `A customer wrote about order ${number(order)}.`, tag: `chat-${number(order)}`, url: '/seller', tab: 'ORDERS' });
    }
  };
  /** Somebody asked about a product (a newer one takes the place of the older one on the screen) */
  const newQuestion = (q: { sellerId?: string }) => {
    const sellerId = String(q?.sellerId || '');
    if (!sellerId || sellerId === d.houseSellerId()) return;
    void tell(sellerId, 'SELLER', { title: 'New question', body: 'A customer asked about one of your products.', tag: 'question', url: '/seller', tab: 'QUESTIONS' });
  };

  const register = (app: express.Express) => {
    app.get('/api/push/key', d.limitPerIp('push-key', 60), (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.json({ success: true, key: keys?.publicKey || '' });
    });

    // This browser wants messages for the account that is signed in
    app.post('/api/push/on', d.limitPerIp('push-on', 20, 10 * 60_000), d.requireAuth, async (req, res) => {
      const uid = String((req as any).user.uid);
      const kind: PushKind = req.body?.kind === 'SELLER' ? 'SELLER' : 'CUSTOMER';
      const address = readPushAddress(req.body?.subscription);
      if (!keys) return res.status(503).json({ error: 'Notifications are not available right now.' });
      if (!allowed(kind, uid)) return res.status(403).json({ error: offText('store.phoneAlerts'), code: 'SWITCHED_OFF' });
      if (!address) return res.status(400).json({ error: 'This browser cannot get notifications from us.' });
      if (d.mustWait()) return res.status(503).json({ error: 'Notifications can be switched on again tomorrow.' });
      try {
        if (kind === 'SELLER' && !(await d.hasOwnShop(uid))) return res.status(403).json({ error: 'Only the owner of the shop can switch this on.' });
        const id = idOf(address.endpoint);
        const before = (await col().doc(id).get()).data() as Device | undefined;
        const x: Device = { id, uid, kind, ...address, createdAt: new Date().toISOString() };
        const { id: _id, ...stored } = x;
        await col().doc(id).set(stored);
        // The same browser, now with another account: the first one gets nothing here any more
        if (before && before.uid !== uid) without(before.uid, id);
        const list = [...(await devicesOf(uid)).filter((o) => o.id !== id), x].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        const tooMany = list.slice(0, Math.max(0, list.length - MAX_DEVICES));
        known.set(uid, list.slice(-MAX_DEVICES));
        for (const old of tooMany) await col().doc(old.id).delete().catch(() => {});
        res.json({ success: true });
        // The proof that it works, only when it is new
        if (!before || before.uid !== uid) {
          void deliver(x, { title: 'Notifications are on', body: kind === 'SELLER' ? 'New orders and customer messages show here.' : 'News about your orders shows here.', tag: 'push-on', url: kind === 'SELLER' ? '/seller' : '/' }, 600).catch(() => {});
        }
      } catch (err) {
        console.error('[push] not switched on:', err);
        res.status(503).json({ error: 'Could not switch notifications on. Please try again.' });
      }
    });

    app.post('/api/push/off', d.limitPerIp('push-off', 30, 10 * 60_000), d.requireAuth, async (req, res) => {
      const uid = String((req as any).user.uid);
      const id = idOf(String(req.body?.endpoint ?? '').slice(0, 1000));
      try {
        const cur = (await col().doc(id).get()).data() as Device | undefined;
        if (cur && cur.uid === uid) {
          await col().doc(id).delete();
          without(uid, id);
        }
        res.json({ success: true });
      } catch (err) {
        console.error('[push] not switched off:', err);
        res.status(503).json({ error: 'Could not switch notifications off. Please try again.' });
      }
    });
  };

  /** The account signs out on all devices: none of them gets messages any more */
  const removeAll = async (uid: string) => {
    const snap = await col().where('uid', '==', uid).limit(100).get();
    await Promise.all(snap.docs.map((x) => x.ref.delete()));
    known.delete(uid);
  };

  return { register, orderStatus, newOrder, chatMessage, newQuestion, removeAll, forget: (uid: string) => void known.delete(uid) };
}
