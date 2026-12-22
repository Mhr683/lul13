import type express from 'express';
import { cleanCode, codeEnded, readSellerCode, SELLER_CODE_SHAPE, type DiscountCode } from '../src/services/discountCodes';

// A seller's own discount codes (Seller Center → Discount codes). The seller pays for them: the discount comes off
// that seller's products only, before commission (server.ts, /api/orders/create).
//
//   seller_codes/{CODE}   one document per code; the code is the id, so no two shops can have the same one
//
// Browsers cannot read this collection (firestore.rules refuses everything that is not listed). They are not in the
// public list of store codes either: a customer gets a code from the seller and types it in the cart.

type Handler = (req: express.Request, res: express.Response, next: express.NextFunction) => any;

interface Deps {
  adminDb: FirebaseFirestore.Firestore;
  requireSeller: Handler;
  requireAdmin: Handler;
  limitPerIp: (name: string, max: number, windowMs?: number) => Handler;
  /** The store's own codes and the welcome offer keep their names */
  isStoreCode: (code: string) => boolean;
}

const MAX_WORKING_CODES = 10;
const MAX_CODES = 60;

export function registerSellerCodeRoutes(app: express.Express, d: Deps) {
  const col = () => d.adminDb.collection('seller_codes');
  const newestFirst = (a: any, b: any) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''));

  // What customers typed in the last minute, found or not: the same code is not read again and again
  const looked = new Map<string, { at: number; data: any | null }>();
  const lookUp = async (code: string) => {
    const hit = looked.get(code);
    if (hit && Date.now() - hit.at < 60_000) return hit.data;
    const snap = await col().doc(code).get();
    if (looked.size > 500) looked.clear();
    looked.set(code, { at: Date.now(), data: snap.exists ? snap.data() : null });
    return snap.exists ? snap.data() : null;
  };

  // The cart asks for a code it does not know. Only the code's rules go out, nothing about sales
  app.post('/api/codes/check', d.limitPerIp('code-check', 15), async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const code = cleanCode(req.body?.code);
    try {
      const c = SELLER_CODE_SHAPE.test(code) ? ((await lookUp(code)) as DiscountCode | null) : null;
      if (!c) return res.status(404).json({ error: 'Invalid or expired promotional code.' });
      const ended = codeEnded(c);
      if (ended) return res.status(404).json({ error: ended });
      const { type, value, minCartAmount, maxDiscount, expiresAt, sellerId, shopName } = c;
      res.json({ success: true, code: { code, type, value, minCartAmount, maxDiscount, expiresAt, sellerId, shopName, active: true } });
    } catch (err) {
      console.error('[codes/check] failed:', err);
      res.status(503).json({ error: 'Codes cannot be checked right now. Please try again in a few minutes.' });
    }
  });

  app.get('/api/seller/codes', d.requireSeller, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const snap = await col().where('sellerId', '==', (req as any).user.uid).limit(MAX_CODES).get();
      res.json({ success: true, codes: snap.docs.map((x) => x.data()).sort(newestFirst) });
    } catch (err) {
      console.error('[seller/codes] list failed:', err);
      res.status(503).json({ error: 'Could not load your codes. Please try again.' });
    }
  });

  app.post('/api/seller/codes', d.requireSeller, d.limitPerIp('seller-codes', 20), async (req, res) => {
    const uid = (req as any).user.uid as string;
    const read = readSellerCode(req.body);
    if ('error' in read) return res.status(400).json({ error: read.error });
    const taken = 'This code is already in use. Please choose another one.';
    if (d.isStoreCode(read.code.code)) return res.status(409).json({ error: taken });
    try {
      const saved = { ...read.code, sellerId: uid, shopName: String((req as any).seller?.shopName || 'Seller').slice(0, 120), createdAt: new Date().toISOString() };
      const refused = await d.adminDb.runTransaction(async (tx) => {
        const ref = col().doc(saved.code);
        const [same, mine] = await Promise.all([tx.get(ref), tx.get(col().where('sellerId', '==', uid).limit(MAX_CODES))]);
        if (same.exists) return taken;
        if (mine.size >= MAX_CODES) return `A shop can make ${MAX_CODES} codes. Please write to the store if you need more.`;
        if (mine.docs.filter((x) => !codeEnded(x.data() as DiscountCode)).length >= MAX_WORKING_CODES) return `You already have ${MAX_WORKING_CODES} working codes. Please switch one off first.`;
        tx.create(ref, saved);
        return '';
      });
      if (refused) return res.status(409).json({ error: refused });
      looked.delete(saved.code);
      res.status(201).json({ success: true, code: saved });
    } catch (err) {
      console.error('[seller/codes] not saved:', err);
      res.status(503).json({ error: 'Could not save the code. Please try again.' });
    }
  });

  // On / off. A code the store has stopped stays off
  const change = async (code: string, allowed: (c: any) => string, updates: Record<string, any>) => {
    if (!SELLER_CODE_SHAPE.test(code)) return { status: 404, error: 'Code not found.' };
    const out = await d.adminDb.runTransaction(async (tx) => {
      const ref = col().doc(code);
      const snap = await tx.get(ref);
      if (!snap.exists) return { status: 404, error: 'Code not found.' };
      const no = allowed(snap.data());
      if (no) return no === 'NOT_YOURS' ? { status: 404, error: 'Code not found.' } : { status: 409, error: no };
      tx.update(ref, { ...updates, updatedAt: new Date().toISOString() });
      return { status: 200, code: { ...snap.data(), ...updates } };
    });
    looked.delete(code);
    return out;
  };

  app.post('/api/seller/codes/:code/active', d.requireSeller, async (req, res) => {
    const uid = (req as any).user.uid as string;
    const on = req.body?.on;
    if (typeof on !== 'boolean') return res.status(400).json({ error: 'Choose on or off.' });
    try {
      const out = await change(
        cleanCode(req.params.code),
        (c) => {
          if (c.sellerId !== uid) return 'NOT_YOURS';
          if (!on) return '';
          if (c.stoppedByStore) return 'The store has stopped this code. Please write to the store.';
          return codeEnded({ ...c, active: true }) ? 'This code has ended. Please make a new one.' : '';
        },
        { active: on }
      );
      res.status(out.status).json('error' in out ? { error: out.error } : { success: true, code: out.code });
    } catch (err) {
      console.error('[seller/codes] switch failed:', err);
      res.status(503).json({ error: 'Could not save. Please try again.' });
    }
  });

  // Store team: see the sellers' codes and stop one
  app.get('/api/admin/seller-codes', d.requireAdmin, async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const snap = await col().orderBy('createdAt', 'desc').limit(100).get();
      res.json({ success: true, codes: snap.docs.map((x) => x.data()) });
    } catch (err) {
      console.error('[admin/seller-codes] failed:', err);
      res.status(503).json({ error: 'Could not load the sellers’ codes. Please try again.' });
    }
  });

  app.post('/api/admin/seller-codes/:code/stop', d.requireAdmin, async (req, res) => {
    try {
      const out = await change(cleanCode(req.params.code), () => '', { active: false, stoppedByStore: true });
      res.status(out.status).json('error' in out ? { error: out.error } : { success: true, code: out.code });
    } catch (err) {
      console.error('[admin/seller-codes] stop failed:', err);
      res.status(503).json({ error: 'Could not stop the code. Please try again.' });
    }
  });
}
