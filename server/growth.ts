import type express from 'express';
import crypto from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { MAX_FLASH_DAYS, referralOf } from '../src/services/promotions';
import { nextMailDay } from '../src/services/mailBudget';
import { sendAbandonedCartEmail } from '../src/services/serverEmailService';

// Growth features:
//   GET  /api/social-proof            real recent purchases ("Ayesha from Lahore just bought ...")
//   POST /api/carts/save               a checkout the customer started (only with their consent)
//   GET  /api/admin/carts              abandoned checkouts for WhatsApp reminders (admin)
//   GET  /api/referral/me              the signed-in customer's referral code, link and credit
//   POST /api/admin/flash-deal         flash deal on any product (admin)
//   POST /api/seller/products/:id/flash  flash deal on the seller's own product
//
//   referral_codes/{code}  -> { uid }     users/{uid}.referralCode, referralCreditUsed
//   abandoned_carts/{phoneHash}           removed when that phone places an order

type Handler = (req: express.Request, res: express.Response, next: express.NextFunction) => any;

export interface GrowthDeps {
  adminDb: FirebaseFirestore.Firestore;
  requireAuth: Handler;
  requireAdmin: Handler;
  requireSeller: Handler;
  limitPerIp: (name: string, max: number, windowMs?: number) => Handler;
  getSettings: () => any;
  productById: (id: string) => any | null;
  isQuotaHit: () => boolean;
}

const str = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);
export const phoneKey = (phone: string) => crypto.createHash('sha256').update(String(phone).replace(/\D/g, '').slice(-10)).digest('hex').slice(0, 32);
export const emailKey = (email: string) => `e${crypto.createHash('sha256').update(String(email).trim().toLowerCase()).digest('hex').slice(0, 31)}`;
const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
/** Minutes after the last checkout activity before the one reminder e-mail (Admin → Growth) */
export const cartEmailDelayMin = (s: any) => Math.min(24 * 60, Math.max(30, Math.round(Number(s?.abandonedCartEmailDelayMin) || 60)));
const firstName = (n: string) => String(n || '').trim().split(/\s+/)[0]?.slice(0, 14) || 'Someone';

/** Referral credit of a customer: reward × their friends' delivered first orders − credit already used */
export async function referralCreditOf(adminDb: FirebaseFirestore.Firestore, uid: string, settings: any) {
  const r = referralOf(settings);
  const [countSnap, userSnap] = await Promise.all([
    adminDb.collection('orders').where('referredBy', '==', uid).where('status', '==', 'DELIVERED').count().get(),
    adminDb.collection('users').doc(uid).get(),
  ]);
  const friends = countSnap.data().count;
  const earned = friends * r.rewardPkr;
  const used = Number(userSnap.data()?.referralCreditUsed) || 0;
  return { friends, earned, used, available: Math.max(0, earned - used) };
}

export function registerGrowthRoutes(app: express.Express, d: GrowthDeps) {
  const { adminDb } = d;

  // ---------------------------------------------------------------- social proof (real orders only)
  let proofCache: { at: number; list: any[] } | null = null;
  app.get('/api/social-proof', async (_req, res) => {
    try {
      if (d.getSettings()?.socialProofEnabled === false) return res.json({ success: true, purchases: [] });
      // 10 minutes; an empty list (e.g. while the catalog is still loading) is retried after 1 minute
      if (!proofCache || Date.now() - proofCache.at > (proofCache.list.length ? 10 : 1) * 60_000) {
        if (d.isQuotaHit()) return res.json({ success: true, purchases: proofCache?.list || [] });
        const snap = await adminDb.collection('orders').orderBy('createdAt', 'desc').limit(25).get();
        const weekAgo = Date.now() - 7 * 86400_000;
        const list = snap.docs
          .map((doc) => doc.data() as any)
          .filter((o) => Date.parse(o.createdAt) > weekAgo && !['CANCELLED', 'QUOTE_REJECTED', 'QUOTE_EXPIRED'].includes(o.status))
          .map((o) => {
            const it = (o.items || [])[0] || {};
            const product = d.productById(it.productId);
            if (!product || product.status !== 'ACTIVE') return null;
            return {
              // first name and city only
              name: firstName(o.customerName),
              city: String(o.district || o.city || '').slice(0, 30),
              productId: it.productId,
              productName: String(product.name).slice(0, 70),
              image: product.primaryImage || '',
              at: o.createdAt,
            };
          })
          .filter(Boolean);
        proofCache = { at: Date.now(), list };
      }
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json({ success: true, purchases: proofCache.list });
    } catch (err) {
      console.error('[social-proof] failed:', err);
      res.json({ success: true, purchases: proofCache?.list || [] });
    }
  });

  // ---------------------------------------------------------------- abandoned checkouts
  // Saved with the customer's consent (phone and / or e-mail). The admin can send a WhatsApp reminder by
  // hand; with an e-mail, ONE reminder e-mail goes out by itself after the delay set in Admin → Growth
  // (abandonedCartEmailEnabled / abandonedCartEmailDelayMin). The e-mail has a link that puts the same
  // items back in the cart (/?cart=<token>) and a link to stop cart e-mails for good.
  app.post('/api/carts/save', d.limitPerIp('carts', 20), async (req, res) => {
    const b = req.body || {};
    const phone = str(b.phone, 20).replace(/[^\d+]/g, '');
    const email = str(b.email, 254).toLowerCase();
    if (b.consent !== true) return res.json({ success: true, saved: false });
    const phoneOk = /^(\+?92|0)3\d{9}$/.test(phone);
    const emailOk = isEmail(email) && !/@example\.com$/.test(email);
    if (!phoneOk && !emailOk) return res.status(400).json({ error: 'Invalid phone or e-mail.' });
    const items = (Array.isArray(b.items) ? b.items : []).slice(0, 30).map((it: any) => ({
      productId: str(it.productId, 128),
      name: str(it.name, 120),
      quantity: Math.max(1, Math.min(99, Math.floor(Number(it.quantity) || 1))),
      price: Math.max(0, Number(it.price) || 0),
      ...(str(it.variantLabel, 60) ? { variantLabel: str(it.variantLabel, 60) } : {}),
    }));
    if (!items.length) return res.json({ success: true, saved: false });
    try {
      // One saved cart per phone (or per e-mail when there is no phone)
      const id = phoneOk ? phoneKey(phone) : emailKey(email);
      const s = d.getSettings() || {};
      const now = Date.now();
      await adminDb.collection('abandoned_carts').doc(id).set(
        {
          id,
          ...(phoneOk ? { phone } : {}),
          ...(emailOk ? { email, emailDueAt: new Date(now + cartEmailDelayMin(s) * 60_000).toISOString() } : {}),
          // the token of the "finish my order" / "stop e-mails" links (made once per cart)
          ...(typeof b.token === 'string' && /^[a-f0-9]{32}$/.test(b.token) ? { token: b.token } : {}),
          name: str(b.name, 60),
          items,
          total: Math.round(items.reduce((sum: number, it: any) => sum + it.price * it.quantity, 0)),
          consent: true,
          status: 'OPEN',
          updatedAt: new Date(now).toISOString(),
        },
        { merge: true }
      );
      res.json({ success: true, saved: true });
    } catch (err) {
      console.error('[carts/save] failed:', err);
      res.status(503).json({ error: 'Could not save.' });
    }
  });

  // "Finish my order" link of the e-mail: the items only (no name, phone or e-mail)
  app.get('/api/carts/restore/:token', d.limitPerIp('cart-restore', 30), async (req, res) => {
    const token = str(req.params.token, 40);
    if (!/^[a-f0-9]{32}$/.test(token)) return res.status(404).json({ error: 'Not found.' });
    try {
      const snap = await adminDb.collection('abandoned_carts').where('token', '==', token).limit(1).get();
      const cart = snap.docs[0]?.data();
      if (!cart) return res.status(404).json({ error: 'This cart is no longer saved.' });
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        success: true,
        items: (cart.items || []).map((it: any) => ({ productId: it.productId, quantity: it.quantity, variantLabel: it.variantLabel || '' })),
      });
    } catch (err) {
      console.error('[carts/restore] failed:', err);
      res.status(503).json({ error: 'Could not load the cart.' });
    }
  });

  // "Do not email me cart reminders": that e-mail never gets one again
  app.get('/api/carts/stop', d.limitPerIp('cart-stop', 20), async (req, res) => {
    const token = str(req.query.t, 40);
    const page = (msg: string) =>
      res
        .status(200)
        .type('html')
        .send(
          `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Cart reminders</title><body style="font-family:system-ui,sans-serif;max-width:480px;margin:60px auto;padding:0 16px;color:#12261c"><h1 style="font-size:20px">${msg}</h1><p><a href="/">Back to the store</a></p></body>`
        );
    if (!/^[a-f0-9]{32}$/.test(token)) return page('This link is not valid.');
    try {
      const snap = await adminDb.collection('abandoned_carts').where('token', '==', token).limit(1).get();
      const cart = snap.docs[0];
      const email = String(cart?.data()?.email || '');
      if (email) {
        await adminDb.collection('email_optouts').doc(emailKey(email)).set({ cartReminders: false, at: new Date().toISOString() }, { merge: true });
        await cart!.ref.set({ email: FieldValue.delete(), emailDueAt: FieldValue.delete() }, { merge: true });
      }
      page('Done. You will not get cart reminder e-mails any more.');
    } catch (err) {
      console.error('[carts/stop] failed:', err);
      page('Something went wrong. Please try again later.');
    }
  });

  // The reminder e-mails: every 10 minutes, the carts whose time has come (at most 20 a round)
  const storeUrl = () => String(process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, '');
  const absolute = (u: string) => (/^https:\/\//i.test(u) ? u : u.startsWith('/') && /^https:/i.test(storeUrl()) ? `${storeUrl()}${u}` : '');
  let emailing = false;
  const sendDueCartEmails = async () => {
    const s = d.getSettings() || {};
    if (emailing || s.abandonedCartEmailEnabled === false || d.isQuotaHit()) return;
    emailing = true;
    try {
      const nowIso = new Date().toISOString();
      const snap = await adminDb.collection('abandoned_carts').where('emailDueAt', '<=', nowIso).limit(20).get();
      for (const doc of snap.docs) {
        const c = doc.data() as any;
        const done = (fields: Record<string, any>) => doc.ref.set({ emailDueAt: FieldValue.delete(), ...fields }, { merge: true });
        // already e-mailed in the last 7 days, ordered, or no e-mail / link: nothing to send
        const recent = c.emailedAt && Date.now() - Date.parse(c.emailedAt) < 7 * 86400_000;
        if (recent || c.status === 'ORDERED' || !c.email || !c.token) {
          await done({});
          continue;
        }
        const optout = await adminDb.collection('email_optouts').doc(emailKey(c.email)).get();
        if (optout.data()?.cartReminders === false) {
          await done({});
          continue;
        }
        // Only products still on sale; prices as they are now
        const items = (c.items || [])
          .map((it: any) => {
            const p = d.productById(it.productId);
            if (!p || p.status !== 'ACTIVE' || !(Number(p.stock) > 0)) return null;
            return { name: String(p.name || it.name), quantity: it.quantity, price: Number(p.price) || it.price, image: absolute(String(p.primaryImage || '')), variant: it.variantLabel || '' };
          })
          .filter(Boolean);
        if (!items.length) {
          await done({});
          continue;
        }
        const r = await sendAbandonedCartEmail(adminDb, {
          to: c.email,
          customerName: c.name,
          items,
          total: items.reduce((sum: number, it: any) => sum + it.price * it.quantity, 0),
          resumeUrl: `${storeUrl()}/?cart=${c.token}`,
          stopUrl: `${storeUrl()}/api/carts/stop?t=${c.token}`,
          storeName: String(s.storeName || 'Store'),
          supportEmail: s.supportEmail || s.contactEmail || undefined,
        });
        if (r.limitReached) {
          // The rest of today's e-mails is kept for codes and orders: this cart gets its reminder tomorrow
          await doc.ref.set({ emailDueAt: nextMailDay() }, { merge: true });
          continue;
        }
        await done(r.success ? { emailedAt: new Date().toISOString() } : { emailError: String(r.error || 'failed').slice(0, 200) });
        cartsCache = null;
        // Resend's free plan allows about 2 e-mails a second
        await new Promise((ok) => setTimeout(ok, 600));
      }
    } catch (err: any) {
      console.warn('[cart e-mails] round failed:', err?.message);
    } finally {
      emailing = false;
    }
  };
  setTimeout(sendDueCartEmails, 90_000).unref?.();
  setInterval(sendDueCartEmails, 10 * 60_000).unref?.();

  let cartsCache: { at: number; list: any[] } | null = null;
  app.get('/api/admin/carts', d.requireAdmin, async (_req, res) => {
    try {
      if (!cartsCache || Date.now() - cartsCache.at > 60_000) {
        const snap = await adminDb.collection('abandoned_carts').orderBy('updatedAt', 'desc').limit(200).get();
        cartsCache = { at: Date.now(), list: snap.docs.map((doc) => doc.data()) };
      }
      // Waiting at least 30 minutes, still not ordered
      const cutoff = Date.now() - 30 * 60_000;
      res.setHeader('Cache-Control', 'no-store');
      res.json({ success: true, carts: cartsCache.list.filter((c: any) => c.status !== 'ORDERED' && Date.parse(c.updatedAt) < cutoff) });
    } catch (err) {
      console.error('[admin/carts] failed:', err);
      res.status(503).json({ error: 'Could not load abandoned carts.' });
    }
  });
  app.post('/api/admin/carts/:id/reminded', d.requireAdmin, async (req, res) => {
    try {
      const ref = adminDb.collection('abandoned_carts').doc(str(req.params.id, 40));
      const remove = req.body?.remove === true;
      if (remove) await ref.delete();
      else await ref.set({ status: 'REMINDED', remindedAt: new Date().toISOString() }, { merge: true });
      cartsCache = null;
      res.json({ success: true });
    } catch (err) {
      console.error('[admin/carts reminded] failed:', err);
      res.status(503).json({ error: 'Could not update.' });
    }
  });

  // ---------------------------------------------------------------- refer & earn
  const codeFor = (uid: string) => `AS${crypto.createHash('sha256').update(uid).digest('hex').slice(0, 6).toUpperCase()}`;
  app.get('/api/referral/me', d.requireAuth, async (req, res) => {
    const uid = (req as any).user.uid as string;
    const settings = d.getSettings();
    const r = referralOf(settings);
    try {
      const userRef = adminDb.collection('users').doc(uid);
      const user = (await userRef.get()).data() as any;
      let code = user?.referralCode as string | undefined;
      if (!code) {
        code = codeFor(uid);
        await Promise.all([
          adminDb.collection('referral_codes').doc(code).set({ uid, createdAt: new Date().toISOString() }),
          userRef.set({ referralCode: code }, { merge: true }),
        ]);
      }
      const credit = await referralCreditOf(adminDb, uid, settings);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ success: true, enabled: r.enabled, code, rewardPkr: r.rewardPkr, maxPercentOfOrder: r.maxPercentOfOrder, ...credit });
    } catch (err) {
      console.error('[referral/me] failed:', err);
      res.status(503).json({ error: 'Could not load your referral details.' });
    }
  });

  // ---------------------------------------------------------------- flash deals
  const readFlash = (b: any, price: number) => {
    if (b.clear === true) return { flashPrice: 0, flashStartsAt: '', flashEndsAt: '' };
    const fp = Math.round(Number(b.flashPrice));
    const start = b.startsAt ? Date.parse(b.startsAt) : Date.now();
    const end = Date.parse(b.endsAt);
    if (!(fp > 0) || fp >= price) return { error: 'The deal price must be lower than the normal price.' };
    if (isNaN(start) || isNaN(end) || end <= start || end <= Date.now()) return { error: 'Choose when the deal ends (after it starts).' };
    if (end - start > MAX_FLASH_DAYS * 86400_000) return { error: `A flash deal can run at most ${MAX_FLASH_DAYS} days.` };
    return { flashPrice: fp, flashStartsAt: new Date(start).toISOString(), flashEndsAt: new Date(end).toISOString() };
  };
  const saveFlash = async (productId: string, b: any, ownerUid: string | null, res: express.Response) => {
    const ref = adminDb.collection('products').doc(productId);
    const p = d.productById(productId) || ((await ref.get()).data() as any);
    if (!p || (ownerUid && p.sellerId !== ownerUid)) return res.status(404).json({ error: 'Product not found.' });
    const f = readFlash(b, Number(p.price) || 0);
    if ('error' in f) return res.status(400).json({ error: f.error });
    await ref.update({ ...f, updatedAt: new Date().toISOString() });
    res.json({ success: true, ...f });
  };
  app.post('/api/admin/flash-deal', d.requireAdmin, async (req, res) => {
    try {
      await saveFlash(str(req.body?.productId, 128), req.body || {}, null, res);
    } catch (err) {
      console.error('[admin/flash-deal] failed:', err);
      res.status(503).json({ error: 'Could not save the deal.' });
    }
  });
  app.post('/api/seller/products/:id/flash', d.requireSeller, async (req, res) => {
    try {
      await saveFlash(str(req.params.id, 128), req.body || {}, (req as any).user.uid, res);
    } catch (err) {
      console.error('[seller flash] failed:', err);
      res.status(503).json({ error: 'Could not save the deal.' });
    }
  });
}
