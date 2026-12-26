import type express from 'express';
import fs from 'fs';
import path from 'path';
import { FieldValue } from 'firebase-admin/firestore';
import { breakState, checkBreak, dayText, pkDay, type ShopBreak } from '../src/services/shopBreak';

// Shops on a break (Seller Center → Account settings → Holiday).
//
//   sellers/{uid}.shopBreak = { from, backOn, note, setAt }     days in Pakistan
//
// While a break runs, the products stay on the website but customers see them without stock (asSeen), so the pages, the
// Google list, the videos and the posts all follow by themselves; an order for them is refused. Orders placed before go on.
// The breaks are read once after a start and then known here (a copy on the disk covers a start without the database);
// the look every minute needs no read.

type Handler = (req: express.Request, res: express.Response, next: express.NextFunction) => any;
type Doc = Record<string, any>;

const planned = new Map<string, ShopBreak>();

/** The break of a shop that runs now */
export const breakOf = (sellerId: unknown): ShopBreak | null => {
  const b = planned.get(String(sellerId || ''));
  return b && breakState(b) === 'NOW' ? b : null;
};

/** The product as customers see it: nothing can be bought from a shop on a break */
export const asSeen = <T extends Doc>(p: T): T => {
  const b = p ? breakOf(p.sellerId) : null;
  if (!b) return p;
  return {
    ...p,
    stock: 0,
    shopBackOn: b.backOn,
    ...(Array.isArray(p.variants) ? { variants: p.variants.map((v: Doc) => ({ ...v, stock: 0 })) } : {}),
  };
};

/** What a customer reads who tries to order from it */
export const onBreakText = (productName: string, b: ShopBreak) =>
  `"${productName}" cannot be ordered now: its shop is on a break and opens again on ${dayText(b.backOn)}. Please remove it from your bag, or order it then.`;

export interface ShopBreakDeps {
  adminDb: FirebaseFirestore.Firestore;
  dir: string;
  requireSeller: Handler;
  /** The seller record was changed */
  forgetSeller: (uid: string) => void;
  /** A break began or ended: what customers see has to be made again */
  onChange: () => void;
  /** A shop is open again */
  onOpen: (sellerId: string) => void;
  notice: (sellerId: string, shopName: string, title: string, body: string) => Promise<unknown>;
  audit: (uid: string, name: string, action: string, details: string) => void;
  /** Why a text may not stand on the website (phone numbers, links), or nothing */
  contactReason: (text: string) => string | null;
  mustWait: () => boolean;
}

export function createShopBreaks(d: ShopBreakDeps) {
  const col = () => d.adminDb.collection('sellers');
  const file = path.join(d.dir, 'shop-breaks.json');
  const names = new Map<string, string>();
  let running = new Set<string>();
  let loaded = false;

  const keep = () => {
    try {
      fs.mkdirSync(d.dir, { recursive: true });
      fs.writeFileSync(file, JSON.stringify([...planned].map(([uid, b]) => ({ uid, name: names.get(uid) || '', ...b }))));
    } catch (err: any) {
      console.warn('[shop-break] not kept on the disk:', err?.message);
    }
  };
  const put = (uid: string, name: string, b: ShopBreak | null) => {
    if (b) planned.set(uid, { from: b.from, backOn: b.backOn, note: b.note || '', setAt: b.setAt || '' });
    else planned.delete(uid);
    names.set(uid, name);
  };

  try {
    for (const x of JSON.parse(fs.readFileSync(file, 'utf8'))) if (x?.uid) put(String(x.uid), String(x.name || ''), x);
  } catch {
    // no copy yet
  }

  const load = async () => {
    if (loaded || d.mustWait()) return;
    const snap = await col().where('shopBreak.backOn', '>', '').select('shopName', 'shopBreak').limit(1000).get();
    planned.clear();
    for (const x of snap.docs) put(x.id, String(x.data().shopName || ''), x.data().shopBreak);
    loaded = true;
    keep();
  };

  /** Begins and ends the breaks whose day has come */
  const look = async () => {
    await load().catch((err) => console.warn('[shop-break] not loaded:', err?.message));
    const now = new Set([...planned.keys()].filter((uid) => breakOf(uid)));
    const begun = [...now].filter((uid) => !running.has(uid));
    const ended = [...running].filter((uid) => !now.has(uid));
    running = now;
    if (begun.length || ended.length) d.onChange();
    if (!loaded || d.mustWait()) return;
    for (const [uid, b] of [...planned]) {
      // (planned.get(uid) !== b: the seller saved a new break while this ran)
      if (breakState(b) !== 'NONE' || planned.get(uid) !== b) continue;
      const name = names.get(uid) || 'Your shop';
      try {
        await col().doc(uid).update({ shopBreak: FieldValue.delete() });
        // Changed in the meantime by the seller: the new break stays
        if (planned.get(uid) === b) planned.delete(uid);
        d.forgetSeller(uid);
        keep();
        d.onOpen(uid);
        await d.notice(uid, name, 'Your shop is open again', 'Your break is over. Customers can order from your shop again. Please look at your stock and prices.');
      } catch (err: any) {
        console.warn('[shop-break] end not saved, tried again in a minute:', err?.message);
      }
    }
  };

  const register = (app: express.Express) => {
    app.post('/api/seller/break', d.requireSeller, async (req, res) => {
      const uid = String((req as any).user.uid);
      const seller = (req as any).seller || {};
      const read = checkBreak(req.body);
      if ('error' in read) return res.status(400).json({ error: read.error });
      if (read.value.note && d.contactReason(read.value.note)) return res.status(400).json({ error: 'Please write no phone numbers, links or e-mail addresses in the line for customers.' });
      const b: ShopBreak = { ...read.value, setAt: new Date().toISOString() };
      try {
        await load();
        await col().doc(uid).update({ shopBreak: b });
        put(uid, String(seller.shopName || ''), b);
        d.forgetSeller(uid);
        keep();
        d.audit(uid, String(seller.shopName || 'Seller'), 'SHOP_BREAK_SET', `Break from ${b.from}, open again on ${b.backOn}`);
        await look();
        res.json({ success: true, shopBreak: b });
      } catch (err) {
        console.error('[seller/break] not saved:', err);
        res.status(503).json({ error: 'Could not save the break. Please try again.' });
      }
    });

    app.post('/api/seller/break/end', d.requireSeller, async (req, res) => {
      const uid = String((req as any).user.uid);
      const seller = (req as any).seller || {};
      try {
        await load();
        const was = planned.get(uid);
        await col().doc(uid).update({ shopBreak: FieldValue.delete() });
        const ran = Boolean(was && breakState(was) === 'NOW');
        put(uid, String(seller.shopName || ''), null);
        d.forgetSeller(uid);
        keep();
        d.audit(uid, String(seller.shopName || 'Seller'), 'SHOP_BREAK_ENDED', ran ? 'The shop is open again' : 'The planned break was cancelled');
        await look();
        if (ran) d.onOpen(uid);
        res.json({ success: true });
      } catch (err) {
        console.error('[seller/break/end] not saved:', err);
        res.status(503).json({ error: 'Could not open the shop. Please try again.' });
      }
    });
  };

  const start = () => {
    void look();
    setInterval(() => void look(), 60_000).unref?.();
  };

  return { register, start, look };
}
