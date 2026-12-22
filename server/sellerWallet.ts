import type express from 'express';
import crypto from 'crypto';
import { jobsMustWait } from './dbBudget';

// Seller commission balance (wallet).
//
// When a seller (or their dropshipping supplier) sends a Cash on Delivery parcel with their own
// courier, the customer's cash reaches the seller, not the store. The store's share of that order
// (commission, tax, anything above the seller's earning) is then written here as money the seller
// owes the store. Sellers keep an advance by depositing money (bank transfer + screenshot, approved
// by an admin); dues and penalties are taken from it.
//
//   - balance below −limit (default Rs 1,000): the seller's shop takes no new orders until paid
//   - balance negative for more than penaltyDays (default 5): a penalty (default Rs 50), again every
//     further penaltyDays while it stays negative
//   - a seller's own-courier COD parcel still "shipped" after autoDeliverDays (default 10) without a
//     return is counted as delivered (so the store's share cannot be dodged by never pressing Delivered)
//   - a negative balance is taken off the seller's next payout
//
// Data:
//   seller_wallet/{sellerId}   balance, negativeSince, lastPenaltyAt, paused
//   seller_wallet_tx/{id}      every entry (signed amount, type, order, balanceAfter)
//   seller_deposits/{id}       deposit requests (amount, TID, private screenshot, status)
//   settings/seller_wallet     limit, penalty, penaltyDays, autoDeliverDays
// Every write goes through the server.

type Handler = (req: express.Request, res: express.Response, next: express.NextFunction) => any;

export interface WalletDeps {
  adminDb: FirebaseFirestore.Firestore;
  requireSeller: Handler;
  requireAdmin: Handler;
  HOUSE_SELLER_ID: string;
  postNotice: (sellerId: string, sellerName: string, title: string, body: string, level: 'INFO' | 'WARNING' | 'URGENT', source?: 'CUSTOMER' | 'ADMIN' | 'STORE' | 'COACH') => Promise<void>;
  storePrivateFile: (rel: string, buffer: Buffer) => Promise<void>;
  readPrivateFile: (rel: string) => Promise<Buffer | null>;
  /** The store's settings (bank / Raast / NayaPay details shown to sellers who deposit) */
  storeSettings: () => any;
  /** Tells the store owner (e-mail) that a deposit is waiting */
  alertOwner: (subject: string, lines: string[]) => Promise<void>;
  applyOrderStatusWithStock: (ref: FirebaseFirestore.DocumentReference, updates: Record<string, any> & { status: string }) => Promise<any>;
  forgetSeller: (uid: string) => void;
  forgetOrders: (uid: string) => void;
}

export type WalletRules = { limit: number; penalty: number; penaltyDays: number; autoDeliverDays: number };
const DEFAULT_RULES: WalletRules = { limit: 1000, penalty: 50, penaltyDays: 5, autoDeliverDays: 10 };
const DAY = 86_400_000;

const money = (v: unknown) => Math.round((Number(v) || 0) * 100) / 100;
const str = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);

type EntryType = 'COMMISSION' | 'REVERSAL' | 'DEPOSIT' | 'PENALTY' | 'PAYOUT' | 'ADJUST' | 'COURIER_WEIGHT';
type Entry = { type: EntryType; amount: number; note: string; orderId?: string; orderNumber?: string; depositId?: string; by?: string };

export function registerSellerWallet(app: express.Express, d: WalletDeps) {
  const { adminDb } = d;
  const walletRef = (sid: string) => adminDb.collection('seller_wallet').doc(sid);
  const txCol = () => adminDb.collection('seller_wallet_tx');
  const depCol = () => adminDb.collection('seller_deposits');
  const rulesRef = () => adminDb.collection('settings').doc('seller_wallet');

  let rulesCache: { at: number; rules: WalletRules } | null = null;
  const rules = async (): Promise<WalletRules> => {
    if (rulesCache && Date.now() - rulesCache.at < 60_000) return rulesCache.rules;
    let r = DEFAULT_RULES;
    try {
      const v = ((await rulesRef().get()).data() || {}) as any;
      r = {
        limit: Number.isFinite(v.limit) ? v.limit : DEFAULT_RULES.limit,
        penalty: Number.isFinite(v.penalty) ? v.penalty : DEFAULT_RULES.penalty,
        penaltyDays: Number.isFinite(v.penaltyDays) ? v.penaltyDays : DEFAULT_RULES.penaltyDays,
        autoDeliverDays: Number.isFinite(v.autoDeliverDays) ? v.autoDeliverDays : DEFAULT_RULES.autoDeliverDays,
      };
    } catch {}
    rulesCache = { at: Date.now(), rules: r };
    return r;
  };

  /**
   * Writes one entry inside a transaction (the wallet snapshot must have been read in it).
   * Returns whether the shop's orders are paused before / after.
   */
  const writeEntry = (t: FirebaseFirestore.Transaction, sid: string, wSnap: FirebaseFirestore.DocumentSnapshot, e: Entry, r: WalletRules, txId?: string) => {
    const w = (wSnap.data() || {}) as any;
    const before = money(w.balance);
    const after = money(before + e.amount);
    const now = new Date().toISOString();
    const paused = after <= -r.limit;
    t.set(
      walletRef(sid),
      {
        sellerId: sid,
        balance: after,
        negativeSince: after < 0 ? (before < 0 && w.negativeSince ? w.negativeSince : now) : null,
        lastPenaltyAt: after < 0 ? (e.type === 'PENALTY' ? now : w.lastPenaltyAt || null) : null,
        paused,
        updatedAt: now,
      },
      { merge: true }
    );
    t.set(txId ? txCol().doc(txId) : txCol().doc(), { sellerId: sid, ...e, amount: money(e.amount), balanceAfter: after, createdAt: now });
    return { wasPaused: Boolean(w.paused), paused, before, after };
  };

  /** Keeps the shop record in step (checkout refuses orders of a paused shop) and tells the seller */
  const afterChange = async (sid: string, ch: { wasPaused: boolean; paused: boolean; after: number }, r: WalletRules) => {
    d.forgetOrders(sid);
    if (ch.wasPaused === ch.paused) return;
    try {
      const sRef = adminDb.collection('sellers').doc(sid);
      await sRef.set({ walletPaused: ch.paused, walletPausedAt: ch.paused ? new Date().toISOString() : null }, { merge: true });
      d.forgetSeller(sid);
      const name = String((await sRef.get()).data()?.shopName || 'Seller');
      await d.postNotice(
        sid,
        name,
        ch.paused ? 'New orders stopped: commission balance' : 'Your shop takes orders again',
        ch.paused
          ? `Your commission balance is Rs ${Math.abs(ch.after)} owed (the limit is Rs ${r.limit}). Customers cannot order from your shop until you deposit. Open Earnings → Commission balance → Deposit.`
          : `Thank you! Your commission balance is Rs ${ch.after}. Customers can order from your shop again.`,
        ch.paused ? 'URGENT' : 'INFO',
        'STORE'
      );
    } catch (err: any) {
      console.error('[wallet] pause update failed:', err?.message || err);
    }
  };

  /** Adds one entry (idempotent when txId is given) */
  const post = async (sid: string, e: Entry, txId?: string) => {
    const r = await rules();
    const ch = await adminDb.runTransaction(async (t) => {
      const [wSnap, txSnap] = await Promise.all([t.get(walletRef(sid)), txId ? t.get(txCol().doc(txId)) : Promise.resolve(null)]);
      if (txSnap?.exists) return null;
      return writeEntry(t, sid, wSnap, e, r, txId);
    });
    if (ch) await afterChange(sid, ch, r);
    return ch;
  };

  const isSellerOrder = (o: any) => o && o.sellerId && o.sellerId !== d.HOUSE_SELLER_ID;
  /** COD parcel that did not go through the store's courier account: the cash reached the seller */
  const cashWithSeller = (o: any) => isSellerOrder(o) && o.paymentMethod === 'COD' && !o.courierBooking?.trackingNumber;

  /** Order delivered: if the seller holds the cash, the store's share becomes a due */
  const onDelivered = async (orderId: string) => {
    const oRef = adminDb.collection('orders').doc(orderId);
    const pRef = adminDb.collection('order_private').doc(orderId);
    const r = await rules();
    let sid = '';
    const ch = await adminDb.runTransaction(async (t) => {
      const [oSnap, pSnap] = await Promise.all([t.get(oRef), t.get(pRef)]);
      const o = oSnap.data() as any;
      const p = (pSnap.data() || {}) as any;
      if (!o || o.status !== 'DELIVERED' || !cashWithSeller(o) || !pSnap.exists || p.cashWithSeller || p.payoutId) return null;
      sid = String(o.sellerId);
      const wSnap = await t.get(walletRef(sid));
      const earning = money(p.sellerEarning);
      const due = money(Number(o.total) - earning);
      t.update(pRef, {
        cashWithSeller: true,
        cashCollected: money(o.total),
        sellerEarningGross: earning,
        // The seller already has the cash: the store pays nothing more (unless the store owes the seller, e.g. a store coupon)
        sellerEarning: due < 0 ? -due : 0,
        storeDue: Math.max(0, due),
        updatedAt: new Date().toISOString(),
      });
      if (due <= 0) return null;
      return writeEntry(
        t,
        sid,
        wSnap,
        { type: 'COMMISSION', amount: -due, orderId, orderNumber: String(o.orderNumber || ''), note: `Order ${o.orderNumber}: store's share (you collected Rs ${money(o.total)} cash)` },
        r,
        `com-${orderId}`
      );
    });
    if (sid) d.forgetOrders(sid);
    if (ch && sid) await afterChange(sid, ch, r);
  };

  /** Delivered order came back (return approved): its due is given back */
  const onReturned = async (orderId: string) => {
    const p = ((await adminDb.collection('order_private').doc(orderId).get()).data() || {}) as any;
    if (!p.cashWithSeller || !(Number(p.storeDue) > 0) || !p.sellerId) return;
    const o = ((await adminDb.collection('orders').doc(orderId).get()).data() || {}) as any;
    await post(String(p.sellerId), { type: 'REVERSAL', amount: Number(p.storeDue), orderId, orderNumber: String(o.orderNumber || ''), note: `Order ${o.orderNumber || ''} returned: store's share given back` }, `rev-${orderId}`);
  };

  /** What a seller owes now (0 when the balance is not negative) */
  const debtOf = async (sid: string) => Math.max(0, -money(((await walletRef(sid).get()).data() || {}).balance));

  // ---------------------------------------------------------------- automatic: penalties and stuck parcels

  const daily = async () => {
    if (jobsMustWait()) return; // (again in six hours)
    const r = await rules();
    const now = Date.now();
    try {
      const snap = await adminDb.collection('seller_wallet').where('balance', '<', 0).limit(500).get();
      for (const doc of snap.docs) {
        const w = doc.data() as any;
        const since = Date.parse(w.negativeSince || '');
        const last = Date.parse(w.lastPenaltyAt || '');
        if (!(r.penalty > 0) || isNaN(since) || now - since < r.penaltyDays * DAY) continue;
        if (!isNaN(last) && now - last < r.penaltyDays * DAY) continue;
        const day = new Date().toISOString().slice(0, 10);
        await post(doc.id, { type: 'PENALTY', amount: -r.penalty, note: `Late payment: balance negative for more than ${r.penaltyDays} days` }, `pen-${doc.id}-${day}`);
        const s = ((await adminDb.collection('sellers').doc(doc.id).get()).data() || {}) as any;
        await d
          .postNotice(doc.id, String(s.shopName || 'Seller'), `Penalty Rs ${r.penalty}: commission balance unpaid`, `Your commission balance has been negative for more than ${r.penaltyDays} days, so Rs ${r.penalty} was added. Deposit in Earnings → Commission balance to stop further penalties.`, 'WARNING', 'STORE')
          .catch(() => {});
      }
    } catch (err: any) {
      console.error('[wallet] penalties failed:', err?.message || err);
    }
    // Own-courier COD parcels never marked delivered (and not reported coming back) count as delivered
    try {
      if (r.autoDeliverDays > 0) {
        const snap = await adminDb.collection('orders').where('status', 'in', ['SHIPPED', 'OUT_FOR_DELIVERY']).limit(500).get();
        for (const doc of snap.docs) {
          const o = doc.data() as any;
          if (!cashWithSeller(o) || o.delivery?.returnStartedAt) continue;
          const events: any[] = Array.isArray(o.trackingEvents) ? o.trackingEvents : [];
          const shippedAt = Date.parse(events.find((e) => e?.status === 'SHIPPED')?.at || o.updatedAt || '');
          if (isNaN(shippedAt) || now - shippedAt < r.autoDeliverDays * DAY) continue;
          // (the status change itself writes the store's share: onDelivered, from server.ts)
          await d.applyOrderStatusWithStock(doc.ref, { status: 'DELIVERED', paymentStatus: 'PAID', updatedAt: new Date().toISOString(), autoDelivered: true });
          await d
            .postNotice(String(o.sellerId), 'Seller', `Order ${o.orderNumber} counted as delivered`, `It was shipped with your own courier ${r.autoDeliverDays} days ago and was not marked delivered or returning, so it now counts as delivered. If the parcel is coming back, tell the store in Messages.`, 'WARNING', 'STORE')
            .catch(() => {});
        }
      }
    } catch (err: any) {
      console.error('[wallet] auto-deliver failed:', err?.message || err);
    }
  };
  setTimeout(() => void daily(), 5 * 60_000).unref?.();
  setInterval(() => void daily(), 6 * 60 * 60_000).unref?.();

  // ---------------------------------------------------------------- seller

  const bankDetails = () => {
    const s = d.storeSettings() || {};
    const out: { label: string; lines: string[] }[] = [];
    if (s.bankName && (s.bankAccountNumber || s.bankIban)) {
      out.push({ label: `Bank: ${s.bankName}`, lines: [`Title: ${s.bankAccountTitle || s.storeName || ''}`, s.bankAccountNumber ? `Account: ${s.bankAccountNumber}` : '', s.bankIban ? `IBAN: ${s.bankIban}` : ''].filter(Boolean) });
    }
    if (s.raastIban) out.push({ label: 'Raast', lines: [`Raast ID / IBAN: ${s.raastIban}`, `Title: ${s.raastAccountTitle || s.storeName || ''}`] });
    if (s.nayapayNumber) out.push({ label: 'NayaPay', lines: [`NayaPay: ${s.nayapayNumber}`, `Title: ${s.nayapayAccountTitle || s.storeName || ''}`] });
    return out;
  };

  const summary = async (sid: string) => {
    const [w, r, txs, deps] = await Promise.all([
      walletRef(sid).get(),
      rules(),
      txCol().where('sellerId', '==', sid).limit(300).get(),
      depCol().where('sellerId', '==', sid).limit(100).get(),
    ]);
    const wd = (w.data() || {}) as any;
    const balance = money(wd.balance);
    return {
      balance,
      rules: r,
      paused: balance <= -r.limit,
      negativeSince: wd.negativeSince || null,
      // How much more can be owed before new orders stop
      roomLeft: money(balance + r.limit),
      entries: txs.docs.map((x) => ({ id: x.id, ...(x.data() as any) })).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 60),
      deposits: deps.docs
        .map((x) => {
          const { screenshotRef, ...rest } = x.data() as any;
          return { id: x.id, ...rest, hasScreenshot: Boolean(screenshotRef) };
        })
        .sort((a: any, b: any) => String(b.createdAt).localeCompare(String(a.createdAt)))
        .slice(0, 30),
    };
  };

  app.get('/api/seller/wallet', d.requireSeller, async (req, res) => {
    try {
      const uid = (req as any).user.uid as string;
      res.setHeader('Cache-Control', 'no-store');
      res.json({ success: true, ...(await summary(uid)), payTo: bankDetails() });
    } catch (err) {
      console.error('[seller/wallet] failed:', err);
      res.status(503).json({ error: 'Could not load your balance. Please try again.' });
    }
  });

  const sniff = (b: Buffer): { ext: string } | null => {
    if (b.length < 12) return null;
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: 'jpg' };
    if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { ext: 'png' };
    if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return { ext: 'webp' };
    if (b.toString('ascii', 0, 5) === '%PDF-') return { ext: 'pdf' };
    return null;
  };
  const TYPES: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', pdf: 'application/pdf' };

  // The transfer screenshot is kept privately (wallet/<uid>/...); only admins open it
  app.post('/api/seller/wallet/upload', d.requireSeller, async (req, res) => {
    const uid = (req as any).user.uid as string;
    const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (!body.length) return res.status(400).json({ error: 'Choose the screenshot.' });
    if (body.length > 8 * 1024 * 1024) return res.status(413).json({ error: 'The picture is too large (8 MB at most).' });
    const t = sniff(body);
    if (!t) return res.status(400).json({ error: 'Upload a picture (JPG, PNG, WEBP) or a PDF.' });
    try {
      const ref = `wallet/${uid}/${crypto.createHash('sha256').update(body).digest('hex').slice(0, 20)}.${t.ext}`;
      await d.storePrivateFile(ref, body);
      res.json({ success: true, ref });
    } catch (err) {
      console.error('[seller/wallet/upload] failed:', err);
      res.status(503).json({ error: 'Could not save the screenshot. Please try again.' });
    }
  });

  app.post('/api/seller/wallet/deposits', d.requireSeller, async (req, res) => {
    const uid = (req as any).user.uid as string;
    const seller = (req as any).seller || {};
    const amount = money(req.body?.amount);
    const reference = str(req.body?.reference, 80);
    const method = str(req.body?.method, 40);
    const note = str(req.body?.note, 300);
    const screenshotRef = str(req.body?.screenshotRef, 200);
    if (!(amount >= 100) || amount > 1_000_000) return res.status(400).json({ error: 'Enter the amount you sent (at least Rs 100).' });
    if (reference.length < 4) return res.status(400).json({ error: 'Enter the transaction ID (TID) of your transfer.' });
    if (!screenshotRef.startsWith(`wallet/${uid}/`)) return res.status(400).json({ error: 'Attach the screenshot of your transfer.' });
    try {
      const mine = await depCol().where('sellerId', '==', uid).limit(100).get();
      const list = mine.docs.map((x) => x.data() as any);
      if (list.filter((x) => x.status === 'PENDING').length >= 5) return res.status(429).json({ error: 'You already have 5 deposits waiting. Please wait for the store to check them.' });
      if (list.some((x) => x.status !== 'REJECTED' && String(x.reference).toLowerCase() === reference.toLowerCase())) {
        return res.status(409).json({ error: 'This transaction ID was already sent.' });
      }
      const ref = depCol().doc();
      const now = new Date().toISOString();
      await ref.set({ id: ref.id, sellerId: uid, sellerName: String(seller.shopName || ''), amount, reference, method, note, screenshotRef, status: 'PENDING', createdAt: now });
      d.alertOwner(`💰 Deposit to check: ${seller.shopName || 'a seller'} – Rs ${amount}`, [
        `${seller.shopName || 'A seller'} says they sent Rs ${amount} for their commission balance.`,
        `Method: ${method || '-'} · TID: ${reference}`,
        note ? `Note: ${note}` : '',
        'Check your bank, then open Admin → Sellers & Payouts → Commission balances to approve or reject it (the screenshot is there).',
      ].filter(Boolean)).catch((err) => console.warn('[wallet] owner alert failed:', err?.message));
      res.json({ success: true, id: ref.id });
    } catch (err) {
      console.error('[seller/wallet/deposits] failed:', err);
      res.status(503).json({ error: 'Could not send the deposit. Please try again.' });
    }
  });

  // ---------------------------------------------------------------- admin

  const requireFullAdmin: Handler = (req, res, next) =>
    d.requireAdmin(req, res, () => {
      if (!['SUPER_ADMIN', 'ADMIN'].includes(String((req as any).user?.role || ''))) {
        return res.status(403).json({ error: 'Only the store owner or an admin can do this.' });
      }
      next();
    });

  app.get('/api/admin/wallet', d.requireAdmin, async (_req, res) => {
    try {
      const [pending, wallets, r] = await Promise.all([depCol().where('status', '==', 'PENDING').limit(200).get(), adminDb.collection('seller_wallet').limit(1000).get(), rules()]);
      const ids = wallets.docs.map((x) => x.id);
      const sellers = ids.length ? await adminDb.getAll(...ids.map((id) => adminDb.collection('sellers').doc(id))) : [];
      const names = new Map(sellers.map((s) => [s.id, String((s.data() as any)?.shopName || s.id)]));
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        success: true,
        rules: r,
        pending: pending.docs.map((x) => {
          const { screenshotRef, ...rest } = x.data() as any;
          return { id: x.id, ...rest, hasScreenshot: Boolean(screenshotRef) };
        }).sort((a: any, b: any) => String(a.createdAt).localeCompare(String(b.createdAt))),
        wallets: wallets.docs
          .map((x) => {
            const w = x.data() as any;
            return { sellerId: x.id, shopName: names.get(x.id) || x.id, balance: money(w.balance), paused: Boolean(w.paused), negativeSince: w.negativeSince || null, updatedAt: w.updatedAt || null };
          })
          .sort((a, b) => a.balance - b.balance),
      });
    } catch (err) {
      console.error('[admin/wallet] failed:', err);
      res.status(503).json({ error: 'Could not load the balances.' });
    }
  });

  app.get('/api/admin/wallet/sellers/:id', d.requireAdmin, async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      res.json({ success: true, ...(await summary(String(req.params.id))) });
    } catch (err) {
      console.error('[admin/wallet seller] failed:', err);
      res.status(503).json({ error: 'Could not load this balance.' });
    }
  });

  app.get('/api/admin/wallet/deposits/:id/screenshot', d.requireAdmin, async (req, res) => {
    try {
      const dep = ((await depCol().doc(String(req.params.id)).get()).data() || {}) as any;
      const ref = String(dep.screenshotRef || '');
      if (!ref.startsWith(`wallet/${dep.sellerId}/`)) return res.status(404).json({ error: 'No screenshot.' });
      const file = await d.readPrivateFile(ref);
      if (!file) return res.status(404).json({ error: 'The screenshot file is missing.' });
      res.setHeader('Content-Type', TYPES[ref.split('.').pop() || ''] || 'application/octet-stream');
      res.setHeader('Cache-Control', 'private, no-store');
      res.send(file);
    } catch (err) {
      console.error('[admin/wallet screenshot] failed:', err);
      res.status(503).json({ error: 'Could not open the screenshot.' });
    }
  });

  app.post('/api/admin/wallet/deposits/:id', requireFullAdmin, async (req, res) => {
    const decision = String(req.body?.decision || '');
    const note = str(req.body?.note, 300);
    const by = String((req as any).user?.email || 'admin');
    if (!['APPROVE', 'REJECT'].includes(decision)) return res.status(400).json({ error: 'Choose approve or reject.' });
    if (decision === 'REJECT' && note.length < 3) return res.status(400).json({ error: 'Write why it is rejected (the seller sees it).' });
    try {
      const depRef = depCol().doc(String(req.params.id));
      const r = await rules();
      let sid = '';
      let name = '';
      let amount = 0;
      const ch = await adminDb.runTransaction(async (t) => {
        const dSnap = await t.get(depRef);
        const dep = dSnap.data() as any;
        if (!dep) throw new Error('NOT_FOUND');
        if (dep.status !== 'PENDING') throw new Error('DONE');
        sid = String(dep.sellerId);
        name = String(dep.sellerName || '');
        // The admin may correct the amount to what actually arrived
        amount = req.body?.amount !== undefined ? money(req.body.amount) : money(dep.amount);
        const now = new Date().toISOString();
        if (decision === 'REJECT') {
          t.update(depRef, { status: 'REJECTED', decisionNote: note, decidedAt: now, decidedBy: by });
          return null;
        }
        if (!(amount > 0)) throw new Error('AMOUNT');
        const wSnap = await t.get(walletRef(sid));
        t.update(depRef, { status: 'APPROVED', approvedAmount: amount, decisionNote: note, decidedAt: now, decidedBy: by });
        return writeEntry(t, sid, wSnap, { type: 'DEPOSIT', amount, depositId: depRef.id, note: `Deposit received (TID ${dep.reference})`, by }, r, `dep-${depRef.id}`);
      });
      if (ch) await afterChange(sid, ch, r);
      await d
        .postNotice(
          sid,
          name || 'Seller',
          decision === 'APPROVE' ? `Deposit approved: Rs ${amount}` : 'Deposit not approved',
          decision === 'APPROVE'
            ? `Rs ${amount} was added to your commission balance. New balance: Rs ${ch?.after ?? ''}.${note ? ` Note: ${note}` : ''}`
            : `Your deposit was not approved: ${note}. If you did send the money, write to the store in Messages with the transaction ID.`,
          decision === 'APPROVE' ? 'INFO' : 'WARNING',
          'STORE'
        )
        .catch(() => {});
      res.json({ success: true, balance: ch?.after ?? null });
    } catch (err: any) {
      if (err?.message === 'NOT_FOUND') return res.status(404).json({ error: 'Deposit not found.' });
      if (err?.message === 'DONE') return res.status(409).json({ error: 'This deposit was already decided. Refresh the page.' });
      if (err?.message === 'AMOUNT') return res.status(400).json({ error: 'Enter the amount that arrived.' });
      console.error('[admin/wallet decide] failed:', err);
      res.status(503).json({ error: 'Could not save the decision. Please try again.' });
    }
  });

  // A correction by the owner (plus = money given to the seller's balance, minus = charged)
  app.post('/api/admin/wallet/adjust', requireFullAdmin, async (req, res) => {
    const sid = str(req.body?.sellerId, 128);
    const amount = money(req.body?.amount);
    const note = str(req.body?.note, 200);
    if (!sid || sid === d.HOUSE_SELLER_ID) return res.status(400).json({ error: 'Choose a seller.' });
    if (!amount || Math.abs(amount) > 1_000_000) return res.status(400).json({ error: 'Enter an amount (minus to charge).' });
    if (note.length < 3) return res.status(400).json({ error: 'Write the reason (the seller sees it).' });
    try {
      const ch = await post(sid, { type: 'ADJUST', amount, note, by: String((req as any).user?.email || 'admin') });
      res.json({ success: true, balance: ch?.after ?? null });
    } catch (err) {
      console.error('[admin/wallet adjust] failed:', err);
      res.status(503).json({ error: 'Could not save the change.' });
    }
  });

  app.post('/api/admin/wallet/rules', requireFullAdmin, async (req, res) => {
    const n = (v: unknown, lo: number, hi: number) => {
      const x = Math.round(Number(v));
      return Number.isFinite(x) && x >= lo && x <= hi ? x : null;
    };
    const next = {
      limit: n(req.body?.limit, 0, 1_000_000),
      penalty: n(req.body?.penalty, 0, 100_000),
      penaltyDays: n(req.body?.penaltyDays, 1, 365),
      autoDeliverDays: n(req.body?.autoDeliverDays, 0, 90),
    };
    if (Object.values(next).some((v) => v === null)) return res.status(400).json({ error: 'Check the numbers (limit, penalty, days).' });
    try {
      await rulesRef().set({ ...next, updatedAt: new Date().toISOString() }, { merge: true });
      rulesCache = null;
      res.json({ success: true, rules: await rules() });
    } catch (err) {
      console.error('[admin/wallet rules] failed:', err);
      res.status(503).json({ error: 'Could not save the rules.' });
    }
  });

  return {
    onDelivered,
    onReturned,
    debtOf,
    /**
     * The courier charged more because the parcel weighed more than the seller declared: the extra is
     * charged to the seller's balance (once per order) and taken from the next payout if not deposited.
     * Returns null when this order was already charged.
     */
    chargeCourierWeight: async (sid: string, amount: number, orderId: string, orderNumber: string, note: string, by: string) => {
      const ch = await post(sid, { type: 'COURIER_WEIGHT', amount: -money(amount), orderId, orderNumber, note, by }, `cw-${orderId}`);
      if (ch) {
        const s = ((await adminDb.collection('sellers').doc(sid).get()).data() || {}) as any;
        await d
          .postNotice(sid, String(s.shopName || 'Seller'), `Courier extra charge Rs ${money(amount)}: order ${orderNumber}`, `${note} It was taken from your commission balance (new balance Rs ${ch.after}). Write the real weight on your products so this does not happen again.`, 'WARNING', 'STORE')
          .catch(() => {});
      }
      return ch;
    },
    /** A payout took the seller's debt: it is credited back to the balance */
    creditFromPayout: (sid: string, amount: number, payoutId: string) =>
      post(sid, { type: 'PAYOUT', amount: money(amount), note: `Taken from payout ${payoutId}` }, `pay-${payoutId}`),
  };
}
