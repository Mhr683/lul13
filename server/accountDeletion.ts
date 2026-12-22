import type express from 'express';
import crypto from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { DELETE_WAIT_DAYS, DELETE_WORD } from '../src/data/accountDeletion';
import { POLICY, deliveredAtOf } from './policyRules';
import { emailKey, phoneKey } from './growth';

// A customer deletes the own account (page /delete-account).
//
//   ask      signed in + nothing open + 6-digit code sent to the account's own e-mail + the word DELETE typed
//   wait     7 days; "Keep my account" stops it at any time; an e-mail tells the date
//   close    the login is switched off and every session ended
//   delete   a little over an hour later (a page that was still open can do nothing any more): open orders and money are
//            looked at once more, then the personal data goes, the login last
//
// Orders, payments, returns, order chats and the cash-on-delivery record stay (business records). What is deleted and
// what stays is told to the customer in src/data/accountDeletion.ts: change both together.
//
//   account_deletions/{uid}   { state, email, code?, askedAt, dueAt, closedAt }   (server only; after the deletion no e-mail)
//
// The requests that wait are read once after a start and then known here, so the look every half hour needs no read.

type Handler = (req: express.Request, res: express.Response, next: express.NextFunction) => any;
type MailResult = { success: boolean; error?: string; limitReached?: boolean };
export type DeletionMail =
  | { kind: 'CODE'; code: string }
  | { kind: 'WAITING'; dueAt: string }
  | { kind: 'KEPT' }
  | { kind: 'STOPPED'; reasons: string[] }
  | { kind: 'DELETED' };

export interface AccountDeletionDeps {
  adminDb: FirebaseFirestore.Firestore;
  adminAuth: any;
  requireAuth: Handler;
  limitPerIp: (name: string, max: number, windowMs?: number) => Handler;
  isOwnerEmail: (email: string) => Promise<boolean>;
  /** How many products this account sells */
  productsOf: (uid: string) => number;
  /** Order numbers of this account that still wait on this computer for the database */
  waitingOrdersOf: (uid: string) => string[];
  /** Referral credit in PKR that would be lost */
  creditOf: (uid: string) => Promise<number>;
  /** Deletes a folder of private files (ID documents of a shop application) */
  deletePrivateDir: (rel: string) => Promise<void>;
  forgetSeller: (uid: string) => void;
  forgetShop: (sellerId: string) => void;
  forgetHelpers: () => void;
  forgetPush: (uid: string) => void;
  forgetTicket: (id: string) => void;
  sendMail: (to: string, mail: DeletionMail) => Promise<MailResult>;
  audit: (uid: string, action: string, details: string) => void;
  mustWait: () => boolean;
  now?: () => number;
}

const MIN = 60_000;
const DAY = 86_400_000;
const CODE_TTL_MS = 10 * MIN;
const RESEND_GAP_MS = MIN;
const MAX_CODES_A_DAY = 5;
const MAX_TRIES = 5;
/** Sign-in tokens live one hour: after this nobody can use the account any more */
const TOKENS_GONE_MS = 65 * MIN;
const LOOK_EVERY_MS = 30 * MIN;
/** A return the store never marked as refunded or replaced stops the deletion this long; the order record stays anyway */
const RETURN_MONEY_DAYS = 60;

const normEmail = (v: unknown) => String(v ?? '').trim().toLowerCase().slice(0, 254);
const hashOf = (uid: string, email: string, code: string) => crypto.createHash('sha256').update(`delete|${uid}|${email}|${code}`).digest('hex');
const userGone = (err: any) => /user-not-found|no user record/i.test(String(err?.code || err?.message || ''));

export type Blocker = { kind: 'ORDER' | 'PAYMENT' | 'REFUND' | 'RETURN' | 'SHOP' | 'TEAM'; text: string; orderNumber?: string };

const FINISHED = new Set(['DELIVERED', 'CANCELLED', 'RETURNED', 'REFUNDED', 'QUOTE_REJECTED', 'QUOTE_EXPIRED']);

/** What stands in the way of deleting the account, and what the customer should know, from their orders */
export function lookAtOrders(orders: any[], now: number): { blockers: Blocker[]; warnings: string[] } {
  const blockers: Blocker[] = [];
  const warnings: string[] = [];
  for (const o of orders) {
    const no = String(o.orderNumber || '');
    const add = (kind: Blocker['kind'], text: string) => blockers.push({ kind, text, orderNumber: no });
    const pay = String(o.paymentStatus || '');
    const changedAt = Date.parse(o.updatedAt || o.createdAt || '') || now;
    if (!FINISHED.has(String(o.status))) add('ORDER', `Order ${no} is not finished yet.`);
    else if (o.returnRequestStatus === 'OPEN') add('RETURN', `The return of order ${no} is not decided yet.`);
    else if (pay === 'REFUND_PENDING') add('REFUND', `The refund of order ${no} is not paid yet.`);
    else if (pay === 'PENDING_VERIFICATION') add('PAYMENT', `The payment of order ${no} is still being checked.`);
    else if (o.status === 'CANCELLED' && pay === 'PAID') add('REFUND', `Order ${no} was paid and cancelled: the refund is not finished yet.`);
    else if (o.status === 'RETURNED' && pay === 'PAID') {
      if (now - changedAt < RETURN_MONEY_DAYS * DAY) add('REFUND', `Order ${no} came back: the refund or the new item is not finished yet.`);
      else warnings.push(`Order ${no} came back and was not marked as refunded. If money is still owed to you, contact us first.`);
    } else if (o.status === 'DELIVERED') {
      const at = deliveredAtOf(o);
      const until = at ? at + POLICY.RETURN_WINDOW_DAYS * DAY : 0;
      if (until > now) warnings.push(`You can still return order ${no} for a few days. Ask for the return before the account is deleted.`);
    }
  }
  return { blockers, warnings };
}

type Waiting = { dueAt: string; state: 'WAITING' | 'CLOSED' | 'DELETING' };

export function registerAccountDeletion(app: express.Express, d: AccountDeletionDeps) {
  const { adminDb, adminAuth } = d;
  const now = d.now || Date.now;
  const iso = (t: number) => new Date(t).toISOString();
  const col = () => adminDb.collection('account_deletions');
  const uidOf = (req: express.Request) => (req as any).user.uid as string;

  // ------------------------------------------------------------------ the requests that wait

  let waiting: Map<string, Waiting> | null = null;
  const known = async () => {
    if (waiting) return waiting;
    const snap = await col().where('dueAt', '>', '').limit(5000).get();
    waiting ||= new Map(snap.docs.map((x) => [x.id, { dueAt: String(x.data().dueAt), state: x.data().state }]));
    return waiting;
  };

  // ------------------------------------------------------------------ may it be deleted

  const openShop = (seller: any) => Boolean(seller) && (Boolean(seller.approvedAt) || !['PENDING', 'REJECTED'].includes(String(seller.status)));

  const look = async (uid: string, email: string) => {
    const [profile, seller, orders] = await Promise.all([
      adminDb.collection('users').doc(uid).get(),
      adminDb.collection('sellers').doc(uid).get(),
      adminDb
        .collection('orders')
        .where('userId', '==', uid)
        .select('orderNumber', 'status', 'paymentStatus', 'returnRequestStatus', 'trackingEvents', 'deliveredAt', 'updatedAt', 'createdAt')
        .get(),
    ]);
    const { blockers, warnings } = lookAtOrders(orders.docs.map((x) => x.data()), now());
    for (const no of d.waitingOrdersOf(uid)) blockers.push({ kind: 'ORDER', text: `Order ${no} is not finished yet.`, orderNumber: no });
    if (String(profile.data()?.role || 'CUSTOMER') !== 'CUSTOMER' || (await d.isOwnerEmail(email))) {
      blockers.unshift({ kind: 'TEAM', text: 'This account belongs to the store team. The store owner has to remove it from the team first.' });
    } else if (openShop(seller.data()) || d.productsOf(uid) > 0) {
      blockers.unshift({ kind: 'SHOP', text: 'This account has a shop. Its orders, payouts and balance have to be settled first. Please contact us.' });
    }
    else if (seller.exists) warnings.push('Your application to open a shop and the documents sent with it are deleted too.');
    return { blockers, warnings, orders: orders.size };
  };

  const accountOf = async (uid: string): Promise<{ email: string; disabled: boolean } | null> => {
    try {
      const u = await adminAuth.getUser(uid);
      return { email: normEmail(u.email), disabled: Boolean(u.disabled) };
    } catch (err) {
      if (userGone(err)) return null;
      throw err;
    }
  };

  const failed = (res: express.Response, err: unknown, where: string) => {
    console.error(`[account deletion] ${where} failed:`, err);
    if (!res.headersSent) res.status(503).json({ error: 'This did not work. Nothing was deleted. Please try again.' });
  };

  // ------------------------------------------------------------------ routes

  app.get('/api/account/deletion', d.requireAuth, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const w = (await known()).get(uidOf(req));
      res.json({ success: true, state: w ? w.state : 'NONE', dueAt: w && w.state === 'WAITING' ? w.dueAt : '' });
    } catch (err) {
      failed(res, err, 'status');
    }
  });

  // What stands in the way and what will be lost (read only when the customer opens the first step)
  app.get('/api/account/deletion/check', d.requireAuth, d.limitPerIp('delete-check', 20, 10 * MIN), async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const uid = uidOf(req);
    try {
      const account = await accountOf(uid);
      if (!account) return res.status(401).json({ error: 'Please sign in again.' });
      const [found, credit] = await Promise.all([look(uid, account.email), d.creditOf(uid).catch(() => 0)]);
      res.json({ success: true, ...found, credit, email: account.email });
    } catch (err) {
      failed(res, err, 'check');
    }
  });

  const refuse = (res: express.Response, blockers: Blocker[]) =>
    res.status(409).json({ error: 'The account cannot be deleted yet.', code: 'NOT_YET', blockers });

  app.post('/api/account/deletion/code', d.limitPerIp('delete-code', 10, 60 * MIN), d.requireAuth, async (req, res) => {
    const uid = uidOf(req);
    try {
      if ((await known()).has(uid)) return res.status(409).json({ error: 'The deletion is already planned.', code: 'ALREADY' });
      const account = await accountOf(uid);
      if (!account || account.disabled) return res.status(401).json({ error: 'Please sign in again.' });
      if (!account.email) return res.status(409).json({ error: 'This account has no e-mail address. Please contact us to delete it.', code: 'NO_EMAIL' });
      const { blockers } = await look(uid, account.email);
      if (blockers.length) return refuse(res, blockers);

      const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
      const t = now();
      const asked = await adminDb.runTransaction(async (tx) => {
        const cur: any = (await tx.get(col().doc(uid))).data() || {};
        if (['WAITING', 'CLOSED', 'DELETING'].includes(cur.state)) return { http: 409, error: 'The deletion is already planned.' };
        const sent = (Array.isArray(cur.sentTimes) ? cur.sentTimes : []).filter((x: string) => t - Date.parse(x) < DAY);
        const last = Date.parse(sent[sent.length - 1] || '');
        if (t - last < RESEND_GAP_MS) {
          const wait = Math.ceil((RESEND_GAP_MS - (t - last)) / 1000);
          return { http: 429, error: `A code was just sent. You can ask again in ${wait} seconds.`, retryAfter: wait };
        }
        if (sent.length >= MAX_CODES_A_DAY) return { http: 429, error: 'Too many codes asked today. Please try again tomorrow.' };
        tx.set(col().doc(uid), {
          state: 'CODE',
          code: { hash: hashOf(uid, account.email, code), expiresAt: iso(t + CODE_TTL_MS), tries: 0 },
          sentTimes: [...sent, iso(t)],
        });
        return { http: 200 };
      });
      if (asked.http !== 200) return res.status(asked.http).json({ error: asked.error, retryAfter: asked.retryAfter });
      const mail = await d.sendMail(account.email, { kind: 'CODE', code });
      if (!mail.success) {
        await col().doc(uid).update({ code: FieldValue.delete() }).catch(() => {});
        return res.status(503).json({ error: mail.limitReached ? 'We cannot send more e-mails today. Please try again tomorrow.' : 'Could not send the code. Please try again in a minute.' });
      }
      res.json({ success: true, sent: true });
    } catch (err) {
      failed(res, err, 'code');
    }
  });

  app.post('/api/account/deletion', d.limitPerIp('delete-confirm', 20, 60 * MIN), d.requireAuth, async (req, res) => {
    const uid = uidOf(req);
    const code = String(req.body?.code ?? '').replace(/\D/g, '').slice(0, 6);
    if (String(req.body?.word ?? '').trim().toUpperCase() !== DELETE_WORD) return res.status(400).json({ error: `Type the word ${DELETE_WORD} to confirm.`, field: 'word' });
    if (req.body?.understood !== true) return res.status(400).json({ error: 'Please confirm that you have read what will be deleted.', field: 'understood' });
    if (code.length !== 6) return res.status(400).json({ error: 'Enter the 6-digit code from the e-mail.', field: 'code' });
    try {
      const account = await accountOf(uid);
      if (!account || account.disabled) return res.status(401).json({ error: 'Please sign in again.' });
      const { blockers } = await look(uid, account.email);
      if (blockers.length) return refuse(res, blockers);
      const t = now();
      const dueAt = iso(t + DELETE_WAIT_DAYS * DAY);
      const done = await adminDb.runTransaction(async (tx) => {
        const ref = col().doc(uid);
        const cur: any = (await tx.get(ref)).data() || {};
        if (cur.state !== 'CODE' || !cur.code) return { http: 400, error: 'Ask for a code first.' };
        if (t > Date.parse(cur.code.expiresAt)) return { http: 400, error: 'This code has expired. Ask for a new one.' };
        const tries = Number(cur.code.tries) || 0;
        if (tries >= MAX_TRIES) return { http: 429, error: 'Too many wrong tries. Ask for a new code.' };
        if (cur.code.hash !== hashOf(uid, account.email, code)) {
          tx.update(ref, { 'code.tries': tries + 1 });
          const left = MAX_TRIES - tries - 1;
          return { http: 400, error: left > 0 ? `Wrong code. ${left} tries left.` : 'Wrong code. Ask for a new code.' };
        }
        tx.set(ref, { state: 'WAITING', email: account.email, askedAt: iso(t), dueAt, sentTimes: cur.sentTimes || [] });
        return { http: 200 };
      });
      if (done.http !== 200) return res.status(done.http).json({ error: done.error, field: 'code' });
      (await known()).set(uid, { dueAt, state: 'WAITING' });
      d.audit(uid, 'ACCOUNT_DELETION_ASKED', `The customer asked to delete the own account; planned for ${dueAt.slice(0, 10)}`);
      res.json({ success: true, state: 'WAITING', dueAt });
      await d.sendMail(account.email, { kind: 'WAITING', dueAt });
    } catch (err) {
      failed(res, err, 'confirm');
    }
  });

  app.post('/api/account/deletion/keep', d.requireAuth, d.limitPerIp('delete-keep', 20, 10 * MIN), async (req, res) => {
    const uid = uidOf(req);
    try {
      const email = await adminDb.runTransaction(async (tx) => {
        const ref = col().doc(uid);
        const cur: any = (await tx.get(ref)).data() || {};
        if (cur.state !== 'WAITING') return null;
        tx.set(ref, { state: 'KEPT', keptAt: iso(now()), sentTimes: cur.sentTimes || [] });
        return String(cur.email || '');
      });
      if (email === null) return res.status(409).json({ error: 'There is no planned deletion that can be stopped.' });
      (await known()).delete(uid);
      d.audit(uid, 'ACCOUNT_DELETION_STOPPED', 'The customer keeps the account');
      res.json({ success: true, state: 'NONE' });
      if (email) await d.sendMail(email, { kind: 'KEPT' });
    } catch (err) {
      failed(res, err, 'keep');
    }
  });

  // ------------------------------------------------------------------ the deletion itself

  /** Every document of a query, in steps, until none is left (each step has to take its documents out of the query) */
  const each = async (q: FirebaseFirestore.Query, change: (doc: FirebaseFirestore.QueryDocumentSnapshot, batch: FirebaseFirestore.WriteBatch) => void) => {
    let count = 0;
    for (;;) {
      const snap = await q.limit(200).get();
      if (snap.empty) return count;
      const batch = adminDb.batch();
      for (const doc of snap.docs) change(doc, batch);
      await batch.commit();
      count += snap.size;
      if (snap.size < 200) return count;
    }
  };
  const c = (name: string) => adminDb.collection(name);

  /** Safe to run again after it was interrupted: what is gone already is simply not found any more */
  const purge = async (uid: string, email: string) => {
    const [user, book, seller] = await Promise.all([c('users').doc(uid).get(), c('customer_profiles').doc(uid).get(), c('sellers').doc(uid).get()]);

    // Follows first: the number of followers of each shop goes down with them
    for (const q of [c('store_follows').where('userId', '==', uid), ...(email ? [c('store_follows').where('email', '==', email)] : [])]) {
      for (const f of (await q.limit(1000).get()).docs) {
        const shop = c('sellers').doc(String(f.data().sellerId));
        await adminDb.runTransaction(async (tx) => {
          const [again, s] = await Promise.all([tx.get(f.ref), tx.get(shop)]);
          if (!again.exists) return;
          tx.delete(f.ref);
          if (s.exists) tx.update(shop, { followers: Math.max(0, (Number(s.data()?.followers) || 0) - 1) });
        });
        d.forgetShop(shop.id);
      }
    }

    // Without a name: what others can read or what belongs to an order
    await each(c('reviews').where('userId', '==', uid), (x, b) => b.update(x.ref, { userId: 'deleted', authorName: 'Customer' }));
    await each(c('seller_feedback').where('userId', '==', uid), (x, b) => b.update(x.ref, { userId: '', customerName: 'Customer' }));
    const nameless = { userId: '', email: '', customerName: 'Customer' };
    await each(c('product_questions').where('userId', '==', uid), (x, b) => b.update(x.ref, nameless));
    if (email) await each(c('product_questions').where('email', '==', email), (x, b) => b.update(x.ref, nameless));
    await each(c('shop_helper_log').where('uid', '==', uid), (x, b) => b.update(x.ref, { uid: '', email: '', who: 'Former helper' }));
    if (email) {
      await each(c('support_tickets').where('email', '==', email), (x, b) => {
        if (x.data().orderNumber) b.update(x.ref, { name: 'Customer', email: '', phone: FieldValue.delete() });
        else b.delete(x.ref);
        d.forgetTicket(x.id);
      });
      await each(c('stock_alerts').where('emails', 'array-contains', email), (x, b) => b.update(x.ref, { emails: FieldValue.arrayRemove(email) }));
    }

    // Deleted
    const gone = (x: FirebaseFirestore.QueryDocumentSnapshot, b: FirebaseFirestore.WriteBatch) => void b.delete(x.ref);
    await each(c('notifications').where('userId', '==', uid), gone);
    await each(c('push_subscriptions').where('uid', '==', uid), gone);
    d.forgetPush(uid);
    await each(c('product_reactions').where('voter', '==', `u_${uid}`), gone);
    await each(c('referral_codes').where('uid', '==', uid), gone);
    await each(c('shop_helpers').where('helperUid', '==', uid), gone);
    if (email) await each(c('shop_helpers').where('email', '==', email), gone);
    d.forgetHelpers();
    const phones = [user.data()?.phone, user.data()?.defaultAddress?.phoneNumber, ...(book.data()?.addresses || []).map((a: any) => a?.phoneNumber)].map((p) => String(p || '')).filter((p) => p.replace(/\D/g, '').length >= 10);
    const last = adminDb.batch();
    for (const key of new Set([...phones.map(phoneKey), ...(email ? [emailKey(email)] : [])])) last.delete(c('abandoned_carts').doc(key));
    for (const name of ['customer_profiles', 'verified_emails', 'checkout_email_codes']) last.delete(c(name).doc(uid));
    // A shop application that was never approved: with its documents (a real shop does not get here)
    if (seller.exists) {
      await d.deletePrivateDir(`kyc/${uid}`);
      last.delete(c('seller_private').doc(uid));
      last.delete(seller.ref);
    }
    last.delete(c('users').doc(uid));
    await last.commit();
    d.forgetSeller(uid);
    d.forgetShop(uid);

    try {
      await adminAuth.deleteUser(uid);
    } catch (err) {
      if (!userGone(err)) throw err;
    }
  };

  /** Takes a request back because something is open. A login this job switched off works again (never one the store blocked) */
  const stop = async (uid: string, email: string, reasons: string[], closedByUs: boolean) => {
    if (closedByUs) await adminAuth.updateUser(uid, { disabled: false });
    await col().doc(uid).set({ state: 'STOPPED', stoppedAt: iso(now()) });
    waiting?.delete(uid);
    d.audit(uid, 'ACCOUNT_DELETION_STOPPED', reasons.join(' '));
    await d.sendMail(email, { kind: 'STOPPED', reasons });
  };

  const step = async (uid: string) => {
    const ref = col().doc(uid);
    const cur: any = (await ref.get()).data();
    if (!cur || !['WAITING', 'CLOSED', 'DELETING'].includes(cur.state)) return void waiting?.delete(uid);
    if (Date.parse(cur.dueAt) > now()) return void waiting?.set(uid, { dueAt: cur.dueAt, state: cur.state });
    const account = await accountOf(uid);
    const email = normEmail(account?.email || cur.email);

    if (cur.state !== 'DELETING' && account) {
      const { blockers } = await look(uid, email);
      const reasons = blockers.map((b) => b.text);
      if (cur.state === 'WAITING' && account.disabled) reasons.unshift('This account is blocked by the store. Please contact us.');
      if (reasons.length) return stop(uid, email, reasons, cur.state === 'CLOSED');
    }
    const to = cur.state === 'WAITING' && account ? 'CLOSED' : 'DELETING';
    const dueAt = to === 'CLOSED' ? iso(now() + TOKENS_GONE_MS) : cur.dueAt;
    const mine = await adminDb.runTransaction(async (tx) => {
      const again: any = (await tx.get(ref)).data();
      if (again?.state !== cur.state) return false; // "Keep my account" was faster
      tx.update(ref, { state: to, dueAt, ...(to === 'CLOSED' ? { closedAt: iso(now()) } : {}) });
      return true;
    });
    if (!mine) return;
    waiting?.set(uid, { dueAt, state: to });
    if (to === 'CLOSED') {
      await adminAuth.updateUser(uid, { disabled: true });
      await adminAuth.revokeRefreshTokens(uid);
      return;
    }
    // Closed a moment ago and the switch did not work (no connection): never delete while the login is still open
    if (account && !account.disabled) {
      await adminAuth.updateUser(uid, { disabled: true });
      await adminAuth.revokeRefreshTokens(uid);
      const later = iso(now() + TOKENS_GONE_MS);
      await ref.update({ state: 'CLOSED', dueAt: later });
      return void waiting?.set(uid, { dueAt: later, state: 'CLOSED' });
    }
    await purge(uid, email);
    await ref.set({ state: 'DELETED', askedAt: cur.askedAt || '', deletedAt: iso(now()) });
    waiting?.delete(uid);
    d.audit(uid, 'ACCOUNT_DELETED', 'The account was deleted as the customer asked; orders and payments stay');
    if (!email) return;
    await d.sendMail(email, { kind: 'DELETED' });
    // The list of sent e-mails: the ones about an order stay with it, the others hold nothing but this address
    const mails = await c('email_logs').where('recipient', '==', email).select('orderNumber').limit(1000).get();
    const batch = adminDb.batch();
    for (const x of mails.docs.filter((m) => !m.data().orderNumber).slice(0, 450)) batch.delete(x.ref);
    await batch.commit();
  };

  let looking = false;
  /** Takes the next step of every request that is due */
  const lookNow = async () => {
    if (looking || d.mustWait()) return;
    looking = true;
    try {
      for (const [uid, w] of [...(await known())]) {
        if (Date.parse(w.dueAt) > now()) continue;
        try {
          await step(uid);
        } catch (err) {
          console.error('[account deletion] a step failed, again in half an hour:', err);
        }
      }
    } catch (err: any) {
      console.warn('[account deletion] the requests could not be read:', err?.message);
    } finally {
      looking = false;
    }
  };
  setTimeout(lookNow, 4 * MIN).unref?.();
  setInterval(lookNow, LOOK_EVERY_MS).unref?.();

  return { lookNow };
}
