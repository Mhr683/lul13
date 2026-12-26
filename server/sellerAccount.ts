import type express from 'express';
import crypto from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { TAX_ID_PROBLEM, checkPayout, cleanIdNumber, cleanTaxId, idNumberProblem, legacyBankOf, maskedPayout, taxIdOk, type SellerType } from '../src/services/vendorRules';
import { KYC_LABELS, idDocTypeFor, requiredKyc, type KycKind } from '../src/services/sellerOnboarding';

// Seller Center → Account settings: the parts that touch money, identity and the login.
//
//   Payout account    the new account is checked, a 6-digit code goes to the login e-mail, and only with it the account
//                     changes; the seller is told by e-mail and message. `payout` (what the store pays from) and the three
//                     older fields always change together.
//   Business details  the tax number changes at once. Name, ID number and business were checked by the store when the shop
//                     was approved: the new values wait (seller_private.changeRequest) until the store has looked at them.
//   Login             how the seller signs in, which sign-ins are open, and ending all of them.
//   Closing the shop  asks the store, which settles orders and payouts first.
//
// Codes live in this server's memory for 10 minutes; after a restart a new one is asked.

type Handler = (req: express.Request, res: express.Response, next: express.NextFunction) => any;
type MailResult = { success: boolean; error?: string; limitReached?: boolean };
export type SellerAccountMail = { kind: 'PAYOUT_CODE'; code: string; account: string } | { kind: 'PAYOUT_CHANGED'; account: string };

export interface SellerAccountDeps {
  adminDb: FirebaseFirestore.Firestore;
  adminAuth: any;
  requireSeller: Handler;
  requireFullAdmin: Handler;
  limitPerIp: (name: string, max: number, windowMs?: number) => Handler;
  forgetSeller: (uid: string) => void;
  idHashOf: (countryCode: string, idNumber: string) => string;
  readPrivateFile: (rel: string) => Promise<Buffer | null>;
  sendMail: (to: string, shopName: string, mail: SellerAccountMail) => Promise<MailResult>;
  notice: (sellerId: string, shopName: string, title: string, body: string, level: 'INFO' | 'WARNING' | 'URGENT') => Promise<unknown>;
  /** Starts a conversation with the store team (Admin → Seller Messages) */
  askStore: (sellerId: string, shopName: string, subject: string, text: string) => Promise<unknown>;
  codeAtLogin: () => boolean;
  /** Phone and computer messages of the account end */
  removePush: (uid: string) => Promise<void>;
  audit: (uid: string, name: string, action: string, details: string) => void;
}

const MIN = 60_000;
const CODE_TTL_MS = 10 * MIN;
const RESEND_GAP_MS = MIN;
const MAX_CODES_A_DAY = 6;
const MAX_TRIES = 5;

const clean = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const sha = (v: string) => crypto.createHash('sha256').update(v).digest('hex');
const sameText = (a: string, b: string) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

export function registerSellerAccount(app: express.Express, d: SellerAccountDeps) {
  const sellers = () => d.adminDb.collection('sellers');
  const privates = () => d.adminDb.collection('seller_private');
  const uidOf = (req: express.Request) => String((req as any).user.uid);
  const shopOf = (req: express.Request) => (req as any).seller || {};
  const nameOf = (req: express.Request) => String(shopOf(req).shopName || 'Your shop');
  const failed = (res: express.Response, err: unknown, where: string) => {
    console.error(`[seller account] ${where} failed:`, err);
    if (!res.headersSent) res.status(503).json({ error: 'This did not work and nothing was changed. Please try again.' });
  };

  // ------------------------------------------------------------------ login

  app.get('/api/seller/security', d.requireSeller, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const [user, token] = await Promise.all([d.adminAuth.getUser(uidOf(req)), d.adminAuth.verifyIdToken(String(req.headers.authorization || '').slice(7).trim())]);
      const checked: number[] = Array.isArray(user.customClaims?.stepUp) ? user.customClaims.stepUp.map(Number).filter(Number.isFinite) : [];
      const methods: string[] = (user.providerData || []).map((p: any) => String(p.providerId));
      res.json({
        success: true,
        email: String(user.email || ''),
        password: methods.includes('password'),
        google: methods.includes('google.com'),
        createdAt: user.metadata?.creationTime ? new Date(user.metadata.creationTime).toISOString() : '',
        codeAtLogin: d.codeAtLogin(),
        signIns: checked.sort((a, b) => b - a).map((t) => ({ at: new Date(t * 1000).toISOString(), here: t === Number(token.auth_time) })),
      });
    } catch (err) {
      failed(res, err, 'login details');
    }
  });

  // Every device, this one too: also the customer website and other pages of the same login
  app.post('/api/seller/security/sign-out-all', d.requireSeller, async (req, res) => {
    const uid = uidOf(req);
    try {
      const user = await d.adminAuth.getUser(uid);
      const { stepUp: _checked, ...claims } = user.customClaims || {};
      await d.adminAuth.setCustomUserClaims(uid, claims);
      await d.adminAuth.revokeRefreshTokens(uid);
      await d.removePush(uid).catch((err) => console.warn('[seller account] push messages not ended:', err?.message));
      d.audit(uid, nameOf(req), 'SELLER_SIGNED_OUT_ALL', 'The seller ended every sign-in of the account');
      res.json({ success: true });
    } catch (err) {
      failed(res, err, 'sign out everywhere');
    }
  });

  // ------------------------------------------------------------------ payout account

  const waiting = new Map<string, { hash: string; account: string; expiresAt: number; tries: number }>();
  const sentTimes = new Map<string, number[]>();

  const readPayout = async (req: express.Request) => {
    const seller = shopOf(req);
    const had = (await privates().doc(uidOf(req)).get()).data() || {};
    const { payout, problems } = checkPayout(req.body?.payout, String(seller.countryCode || 'PK') === 'PK', String(seller.ownerName || ''));
    for (const k of Object.keys(payout) as (keyof typeof payout)[]) if (!payout[k]) delete payout[k];
    const now = legacyBankOf(payout);
    const same = Boolean(had.payout?.method || had.accountNumber) && (['bankName', 'accountTitle', 'accountNumber'] as const).every((k) => String(had[k] || '').toUpperCase() === String(now[k]).toUpperCase()) && (!had.payout?.method || (had.payout.method === payout.method && String(had.payout.swift || '') === String(payout.swift || '') && String(had.payout.routingNumber || '') === String(payout.routingNumber || '')));
    const m = maskedPayout(payout)!;
    return { payout, problems, same, had, masked: m && `${m.bank} · ${m.holder} · ${m.number}`, account: sha(JSON.stringify(payout)) };
  };

  app.post('/api/seller/payout-account/code', d.limitPerIp('payout-code', 12, 60 * MIN), d.requireSeller, async (req, res) => {
    const uid = uidOf(req);
    try {
      const x = await readPayout(req);
      if (x.problems.length) return res.status(400).json({ error: `Please check: ${x.problems.join(', ')}.`, problems: x.problems });
      if (x.same) return res.status(409).json({ error: 'This is already your payout account.', code: 'SAME' });
      const email = String((await d.adminAuth.getUser(uid)).email || '').toLowerCase();
      if (!email) return res.status(409).json({ error: 'Your login has no e-mail address, so no code can be sent. Please contact the store.' });
      const t = Date.now();
      const sent = (sentTimes.get(uid) || []).filter((at) => t - at < 24 * 60 * MIN);
      const wait = sent.length ? Math.ceil((RESEND_GAP_MS - (t - sent[sent.length - 1])) / 1000) : 0;
      if (wait > 0) return res.status(429).json({ error: `A code was just sent. You can ask again in ${wait} seconds.`, retryAfter: wait });
      if (sent.length >= MAX_CODES_A_DAY) return res.status(429).json({ error: 'Too many codes asked today. Please try again tomorrow.' });
      sentTimes.set(uid, [...sent, t]);
      const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
      waiting.set(uid, { hash: sha(`${uid}|${code}`), account: x.account, expiresAt: t + CODE_TTL_MS, tries: 0 });
      const mail = await d.sendMail(email, nameOf(req), { kind: 'PAYOUT_CODE', code, account: x.masked });
      if (!mail.success) {
        waiting.delete(uid);
        return res.status(503).json({ error: mail.limitReached ? 'We cannot send more e-mails today. Please try again tomorrow.' : 'Could not send the code. Please try again in a minute.' });
      }
      const [local, domain] = email.split('@');
      res.json({ success: true, sentTo: `${local.slice(0, 3)}•••@${domain}`, account: x.masked });
    } catch (err) {
      failed(res, err, 'payout code');
    }
  });

  app.post('/api/seller/payout-account', d.limitPerIp('payout-change', 30, 60 * MIN), d.requireSeller, async (req, res) => {
    const uid = uidOf(req);
    const code = String(req.body?.code ?? '').replace(/\D/g, '').slice(0, 6);
    if (code.length !== 6) return res.status(400).json({ error: 'Enter the 6-digit code from the e-mail.', field: 'code' });
    try {
      const x = await readPayout(req);
      if (x.problems.length) return res.status(400).json({ error: `Please check: ${x.problems.join(', ')}.`, problems: x.problems });
      const w = waiting.get(uid);
      if (!w || Date.now() > w.expiresAt) {
        waiting.delete(uid);
        return res.status(400).json({ error: 'This code has expired. Ask for a new one.', field: 'code', code: 'CODE_EXPIRED' });
      }
      // The code belongs to the account named in the e-mail, not to another one typed afterwards
      if (w.account !== x.account) return res.status(400).json({ error: 'The account was changed after the code was sent. Ask for a new code.', code: 'CODE_EXPIRED' });
      if (!sameText(w.hash, sha(`${uid}|${code}`))) {
        w.tries += 1;
        if (w.tries >= MAX_TRIES) waiting.delete(uid);
        const left = MAX_TRIES - w.tries;
        return res.status(400).json({ error: left > 0 ? `Wrong code. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'Wrong code. Ask for a new code.', field: 'code', ...(left > 0 ? {} : { code: 'CODE_EXPIRED' }) });
      }
      const at = new Date().toISOString();
      const before = maskedPayout(x.had.payout, x.had as any);
      const batch = d.adminDb.batch();
      batch.set(
        privates().doc(uid),
        {
          payout: x.payout,
          ...legacyBankOf(x.payout),
          payoutChangedAt: at,
          payoutHistory: [...(Array.isArray(x.had.payoutHistory) ? x.had.payoutHistory : []), { until: at, account: before ? `${before.bank} · ${before.holder} · ${before.number}` : 'none' }].slice(-10),
          updatedAt: at,
        },
        // `payout` as a whole: nothing of the old account may stay in it
        { mergeFields: ['payout', 'bankName', 'accountTitle', 'accountNumber', 'payoutChangedAt', 'payoutHistory', 'updatedAt'] }
      );
      batch.set(sellers().doc(uid), { payoutChangedAt: at, updatedAt: at }, { merge: true });
      await batch.commit();
      waiting.delete(uid);
      d.forgetSeller(uid);
      d.audit(uid, nameOf(req), 'PAYOUT_ACCOUNT_CHANGED', `New payout account: ${x.masked}`);
      res.json({ success: true, account: x.masked });
      // Told after the answer: a slow e-mail does not hold up the page
      const email = String((req as any).user.email || '');
      await Promise.allSettled([
        d.sendMail(email, nameOf(req), { kind: 'PAYOUT_CHANGED', account: x.masked }),
        d.notice(uid, nameOf(req), 'Your payout account was changed', `Your earnings are now sent to: ${x.masked}. If this was not you, press "Sign out on all devices" under Account settings → Login & security and contact the store at once.`, 'WARNING'),
      ]);
    } catch (err) {
      failed(res, err, 'payout change');
    }
  });

  // ------------------------------------------------------------------ business details

  app.post('/api/seller/business', d.limitPerIp('seller-business', 20, 60 * MIN), d.requireSeller, async (req, res) => {
    const uid = uidOf(req);
    const b = req.body || {};
    const seller = shopOf(req);
    const country = String(seller.countryCode || 'PK');
    const isPk = country === 'PK';
    try {
      const had = (await privates().doc(uid).get()).data() || {};
      const sellerType: SellerType = b.sellerType === 'BUSINESS' ? 'BUSINESS' : b.sellerType === 'INDIVIDUAL' ? 'INDIVIDUAL' : seller.sellerType === 'BUSINESS' ? 'BUSINESS' : 'INDIVIDUAL';
      const want = {
        sellerType,
        ownerName: b.ownerName === undefined ? String(seller.ownerName || '') : clean(b.ownerName, 80),
        businessName: sellerType === 'BUSINESS' ? (b.businessName === undefined ? String(seller.businessName || '') : clean(b.businessName, 120)) : '',
        idNumber: b.idNumber === undefined || !String(b.idNumber).trim() ? String(had.idNumber || had.cnic || '') : cleanIdNumber(b.idNumber, isPk),
        taxId: b.taxId === undefined ? String(had.taxId || '') : cleanTaxId(b.taxId),
      };
      const plainId = (v: unknown) => String(v || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
      const changed = {
        sellerType: want.sellerType !== (seller.sellerType === 'BUSINESS' ? 'BUSINESS' : 'INDIVIDUAL'),
        ownerName: want.ownerName !== String(seller.ownerName || ''),
        businessName: want.businessName !== String(seller.businessName || '') && want.sellerType === 'BUSINESS',
        idNumber: plainId(want.idNumber) !== plainId(had.idNumber || had.cnic),
        taxId: want.taxId !== String(had.taxId || ''),
      };
      const problems: string[] = [];
      if (changed.ownerName && want.ownerName.length < 3) problems.push('Your full name');
      if (want.sellerType === 'BUSINESS' && (changed.sellerType || changed.businessName) && want.businessName.length < 3) problems.push('Registered business name');
      if (changed.idNumber && idNumberProblem(want.idNumber, isPk)) problems.push(idNumberProblem(want.idNumber, isPk));
      if (want.taxId && changed.taxId && !taxIdOk(want.taxId)) problems.push(TAX_ID_PROBLEM);
      if (want.sellerType === 'BUSINESS' && !want.taxId && (changed.sellerType || changed.taxId)) problems.push('Tax ID / VAT number (required for businesses)');
      if (problems.length) return res.status(400).json({ error: `Please check: ${problems.join(', ')}.`, problems });
      if (!Object.values(changed).some(Boolean)) return res.status(400).json({ error: 'Nothing was changed.' });

      const at = new Date().toISOString();
      const needsStore = changed.sellerType || changed.ownerName || changed.businessName || changed.idNumber;
      if (!needsStore) {
        await privates().doc(uid).set({ taxId: want.taxId, updatedAt: at }, { merge: true });
        d.forgetSeller(uid);
        d.audit(uid, nameOf(req), 'SELLER_TAX_NUMBER_CHANGED', want.taxId ? 'The seller saved a tax number' : 'The seller removed the tax number');
        return res.json({ success: true, saved: true });
      }

      // What the store has to see again: the ID for another person or number, the registration for the business
      const idDocType = idDocTypeFor(country, b.idDocType || had.idDocType);
      const needed: KycKind[] = requiredKyc(country, want.sellerType, idDocType).filter((k) => (k === 'BUSINESS_DOC' ? changed.sellerType || changed.businessName : changed.ownerName || changed.idNumber));
      const kycDocs: Partial<Record<KycKind, string>> = {};
      for (const kind of needed) {
        const ref = String(b.kycDocs?.[kind] || '');
        if (!ref.startsWith(`kyc/${uid}/${kind}-`) || !(await d.readPrivateFile(ref))) return res.status(400).json({ error: `Please upload: ${KYC_LABELS[kind]}.`, code: 'KYC_MISSING' });
        kycDocs[kind] = ref;
      }
      if (changed.idNumber) {
        const clash = await privates().where('idHash', '==', d.idHashOf(country, want.idNumber)).limit(2).get();
        if (clash.docs.some((x) => x.id !== uid)) return res.status(409).json({ error: 'This ID number is already registered with another seller account. Please contact the store.', code: 'DUPLICATE_ID' });
      }
      const fields = Object.fromEntries(Object.entries(want).filter(([k]) => (changed as any)[k] || (k === 'businessName' && changed.sellerType)));
      const batch = d.adminDb.batch();
      batch.set(privates().doc(uid), { changeRequest: { fields, kycDocs, idDocType, askedAt: at }, updatedAt: at }, { mergeFields: ['changeRequest', 'updatedAt'] });
      batch.set(sellers().doc(uid), { changeAskedAt: at, updatedAt: at }, { merge: true });
      await batch.commit();
      d.forgetSeller(uid);
      const words = { sellerType: 'type of seller', ownerName: 'owner name', businessName: 'business name', idNumber: 'ID number', taxId: 'tax number' } as Record<string, string>;
      const list = Object.keys(fields).map((k) => words[k]).join(', ');
      d.audit(uid, nameOf(req), 'SELLER_CHANGE_ASKED', `The seller asked to change: ${list}`);
      res.json({ success: true, asked: true });
      await d.askStore(uid, nameOf(req), 'Change of my business details', `I asked to change my business details (${list}). The new details and documents are in Admin → Sellers & Payouts, on the page of my shop.`).catch((err) => console.warn('[seller account] the store was not told:', err?.message));
    } catch (err) {
      failed(res, err, 'business details');
    }
  });

  app.post('/api/seller/business/cancel', d.requireSeller, async (req, res) => {
    const uid = uidOf(req);
    try {
      const batch = d.adminDb.batch();
      batch.set(privates().doc(uid), { changeRequest: FieldValue.delete() }, { merge: true });
      batch.set(sellers().doc(uid), { changeAskedAt: FieldValue.delete() }, { merge: true });
      await batch.commit();
      d.forgetSeller(uid);
      res.json({ success: true });
    } catch (err) {
      failed(res, err, 'taking the request back');
    }
  });

  app.post('/api/admin/sellers/:id/business-change', d.requireFullAdmin, async (req, res) => {
    const id = String(req.params.id).slice(0, 128);
    const approve = req.body?.approve === true;
    const reason = clean(req.body?.reason, 300);
    if (!approve && reason.length < 3) return res.status(400).json({ error: 'Write the reason: the seller reads it.' });
    try {
      const [s, p] = await Promise.all([sellers().doc(id).get(), privates().doc(id).get()]);
      const seller: any = s.data();
      const had: any = p.data() || {};
      const asked = had.changeRequest;
      if (!seller || !asked?.fields) return res.status(404).json({ error: 'This seller has no open request.' });
      if (req.body?.askedAt && req.body.askedAt !== asked.askedAt) return res.status(409).json({ error: 'The seller has changed the request in the meantime. Please open the page again.' });
      const at = new Date().toISOString();
      const pub: Record<string, any> = { changeAskedAt: FieldValue.delete(), updatedAt: at };
      const priv: Record<string, any> = { changeRequest: FieldValue.delete(), updatedAt: at };
      if (approve) {
        const f = asked.fields;
        const country = String(seller.countryCode || 'PK');
        if (f.ownerName) pub.ownerName = f.ownerName;
        if (f.sellerType) pub.sellerType = f.sellerType;
        if (f.businessName !== undefined) pub.businessName = f.businessName || FieldValue.delete();
        if (f.taxId !== undefined) priv.taxId = f.taxId;
        if (f.idNumber) Object.assign(priv, { idNumber: f.idNumber, cnic: country === 'PK' ? f.idNumber : '', idHash: d.idHashOf(country, f.idNumber), idDocType: asked.idDocType });
        if (Object.keys(asked.kycDocs || {}).length) {
          priv.kycDocs = asked.kycDocs;
          pub.kycSubmitted = [...new Set([...Object.keys(had.kycDocs || {}), ...Object.keys(asked.kycDocs)])];
        }
      }
      const batch = d.adminDb.batch();
      batch.set(privates().doc(id), priv, { merge: true });
      batch.set(sellers().doc(id), pub, { merge: true });
      await batch.commit();
      d.forgetSeller(id);
      const who = (req as any).user;
      d.audit(String(who?.uid || ''), String(who?.email || 'Admin'), approve ? 'SELLER_CHANGE_APPROVED' : 'SELLER_CHANGE_REFUSED', `${seller.shopName}: ${Object.keys(asked.fields).join(', ')}${approve ? '' : ` (${reason})`}`);
      res.json({ success: true });
      await d
        .notice(id, String(seller.shopName || ''), approve ? 'Your business details were changed' : 'Your business details were not changed', approve ? 'The store has checked your new details. They are saved now.' : `The store could not accept the change. Reason: ${reason}. You can correct it and ask again under Account settings → Business.`, approve ? 'INFO' : 'WARNING')
        .catch((err: any) => console.warn('[seller account] notice failed:', err?.message));
    } catch (err) {
      failed(res, err, 'admin decision');
    }
  });

  // ------------------------------------------------------------------ closing the shop

  app.post('/api/seller/close-request', d.limitPerIp('seller-close', 10, 60 * MIN), d.requireSeller, async (req, res) => {
    const uid = uidOf(req);
    const reason = clean(req.body?.reason, 600);
    if (req.body?.understood !== true) return res.status(400).json({ error: 'Please confirm that you have read what happens.' });
    if (shopOf(req).closeAskedAt) return res.status(409).json({ error: 'You have already asked the store to close this shop. The store answers in Messages.' });
    try {
      const at = new Date().toISOString();
      await d.askStore(uid, nameOf(req), 'Please close my shop', `I want to close my shop "${nameOf(req)}" for good. Please settle my open orders and payouts first.${reason ? ` Reason: ${reason}` : ''}`);
      await sellers().doc(uid).set({ closeAskedAt: at, updatedAt: at }, { merge: true });
      d.forgetSeller(uid);
      d.audit(uid, nameOf(req), 'SHOP_CLOSE_ASKED', 'The seller asked the store to close the shop');
      res.json({ success: true, closeAskedAt: at });
    } catch (err) {
      failed(res, err, 'close request');
    }
  });

  app.post('/api/seller/close-request/cancel', d.requireSeller, async (req, res) => {
    const uid = uidOf(req);
    if (!shopOf(req).closeAskedAt) return res.json({ success: true });
    try {
      await sellers().doc(uid).set({ closeAskedAt: FieldValue.delete() }, { merge: true });
      d.forgetSeller(uid);
      res.json({ success: true });
      await d.askStore(uid, nameOf(req), 'I keep my shop', 'I take my request back: please do not close my shop.').catch((err) => console.warn('[seller account] the store was not told:', err?.message));
    } catch (err) {
      failed(res, err, 'keeping the shop');
    }
  });
}
