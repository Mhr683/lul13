import type express from 'express';
import crypto from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { normEmail } from './checkoutEmail';

// Customers sign in with their e-mail and a 6-digit code: no password and no sign-up form. The same
// code also proves the e-mail, so checkout does not ask for a second one (the owner's rule stays:
// only a signed-in customer with a proved e-mail can order).
//
//   signin_codes/{sha256(email)}   { hash, ticketHash, expiresAt, tries, sentAt, sentTimes[] }  (server only)
//   signin_code_days/{YYYY-MM-DD}  { sent }                                                    (server only)
//
// - Only for customers. The owner, the team, invited team members and sellers keep their password or
//   Google and the extra login checks (server/stepUp.ts): they get an e-mail saying so, and the answer
//   to the browser is the same for every address, so nobody can find out which addresses have accounts.
// - A code works once, for 10 minutes, for 5 tries, and only in the browser that asked for it (ticket).
// - Limits per IP address (15 an hour: many customers of one mobile network share an address), per e-mail
//   and per day for the whole store: these mails can never use up the store's daily e-mails, which the
//   order mails need.
//
// Switches in .env: EMAIL_CODE_SIGN_IN=off, EMAIL_CODE_DAILY_MAX (60).

type Handler = (req: express.Request, res: express.Response, next: express.NextFunction) => any;

export interface EmailSignInDeps {
  adminDb: FirebaseFirestore.Firestore;
  adminAuth: {
    getUserByEmail: (email: string) => Promise<any>;
    createUser: (props: { email: string; emailVerified: boolean }) => Promise<any>;
    updateUser: (uid: string, props: { emailVerified?: boolean; password?: string }) => Promise<any>;
    revokeRefreshTokens: (uid: string) => Promise<void>;
    createCustomToken: (uid: string) => Promise<string>;
  };
  limitPerIp: (name: string, max: number, windowMs?: number) => Handler;
  /** The owner, the team, an invited team member or a seller */
  isStaffOrSeller: (email: string, uid: string | null) => Promise<boolean>;
  /** Makes users/{uid} when it is missing; returns the role */
  ensureProfile: (uid: string, email: string) => Promise<string>;
  sendCode: (to: string, code: string) => Promise<{ success: boolean; error?: string }>;
  sendUsePassword: (to: string) => Promise<{ success: boolean; error?: string }>;
}

const CODE_TTL_MS = 10 * 60_000;
const RESEND_GAP_MS = 60_000;
const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
const MAX_PER_HOUR = 5;
const MAX_PER_DAY = 10;
const MAX_TRIES = 5;
const MAX_REMEMBERED = 10;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const env = (name: string) => (process.env[name] || '').trim();
const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
const codeHash = (id: string, ticket: string, code: string) => sha(`${id}|${ticket}|${code}`);
const same = (a: unknown, b: string) => typeof a === 'string' && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Off with the switch, and while e-mails cannot reach every address (the resend.dev test sender) */
export const emailCodeSignInOn = () =>
  !/^(off|false|0|no)$/i.test(env('EMAIL_CODE_SIGN_IN')) && Boolean(env('RESEND_API_KEY')) && Boolean(env('EMAIL_FROM')) && !/@resend\.dev\b/i.test(env('EMAIL_FROM'));

const dailyMax = () => {
  const n = Math.floor(Number(env('EMAIL_CODE_DAILY_MAX')));
  return Number.isFinite(n) && n > 0 ? n : 60;
};

export function registerEmailSignInRoutes(app: express.Express, d: EmailSignInDeps) {
  const { adminDb, adminAuth } = d;
  const codes = () => adminDb.collection('signin_codes');

  const accountOf = async (email: string): Promise<any | null> => {
    try {
      return await adminAuth.getUserByEmail(email);
    } catch (err: any) {
      if (/user-not-found|no user record/i.test(String(err?.code || err?.message || ''))) return null;
      throw err;
    }
  };
  /** A code may open this account: a new customer, or an existing customer that is not blocked */
  const codeAllowed = async (email: string, user: any | null) => !user?.disabled && !(await d.isStaffOrSeller(email, user?.uid || null));

  // Old records are removed once a day (they hold no address, only its hash)
  let cleanedAt = 0;
  const cleanUp = async () => {
    if (Date.now() - cleanedAt < DAY) return;
    cleanedAt = Date.now();
    const old = new Date(Date.now() - 2 * DAY).toISOString();
    const [a, b] = await Promise.all([
      codes().where('expiresAt', '<', old).limit(200).get(),
      adminDb.collection('signin_code_days').where('day', '<', old.slice(0, 10)).limit(50).get(),
    ]);
    if (a.empty && b.empty) return;
    const batch = adminDb.batch();
    for (const doc of [...a.docs, ...b.docs]) batch.delete(doc.ref);
    await batch.commit();
  };

  app.post('/api/auth/email-code', d.limitPerIp('signin-code', 15, HOUR), async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!emailCodeSignInOn()) return res.status(503).json({ error: 'Sign-in with a code is not available right now. Please use Google or your password.', code: 'CODE_SIGN_IN_OFF' });
    const email = normEmail(req.body?.email);
    if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Enter a correct e-mail address.' });
    try {
      const allowed = await codeAllowed(email, await accountOf(email));
      const id = sha(email);
      const now = Date.now();
      const nowIso = new Date(now).toISOString();
      const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
      const ticket = crypto.randomBytes(24).toString('hex');
      const ref = codes().doc(id);
      const dayRef = adminDb.collection('signin_code_days').doc(nowIso.slice(0, 10));
      const refused = await adminDb.runTransaction(async (tx) => {
        const [snap, daySnap] = await Promise.all([tx.get(ref), tx.get(dayRef)]);
        const cur: any = snap.data() || {};
        const gap = now - Date.parse(cur.sentAt || '');
        if (gap < RESEND_GAP_MS) {
          const wait = Math.ceil((RESEND_GAP_MS - gap) / 1000);
          return { status: 429, error: `A code was just sent. You can ask again in ${wait} seconds.`, retryAfter: wait };
        }
        const day = (Array.isArray(cur.sentTimes) ? cur.sentTimes : []).filter((t: string) => now - Date.parse(t) < DAY);
        if (day.length >= MAX_PER_DAY || day.filter((t: string) => now - Date.parse(t) < HOUR).length >= MAX_PER_HOUR) {
          return { status: 429, error: 'Too many codes asked for this e-mail. Please use Google or your password, or try again later.' };
        }
        if ((Number(daySnap.data()?.sent) || 0) >= dailyMax()) {
          return { status: 503, error: 'Sign-in with a code is very busy today. Please use Google or your password.', code: 'CODE_SIGN_IN_BUSY' };
        }
        // An account that must use its password gets the same record without a code: every try is wrong
        tx.set(ref, {
          hash: allowed ? codeHash(id, ticket, code) : '',
          ticketHash: sha(ticket),
          expiresAt: new Date(now + CODE_TTL_MS).toISOString(),
          tries: 0,
          sentAt: nowIso,
          sentTimes: [...day, nowIso],
        });
        tx.set(dayRef, { day: nowIso.slice(0, 10), sent: FieldValue.increment(1) }, { merge: true });
        return null;
      });
      if (refused) return res.status(refused.status).json(refused);
      const sent = allowed ? await d.sendCode(email, code) : await d.sendUsePassword(email);
      if (!sent.success) {
        // Nothing arrived: the person may ask again at once
        await ref.update({ sentAt: '', hash: '' }).catch(() => {});
        console.warn('[auth/email-code] send failed:', sent.error);
        return res.status(503).json({ error: 'Could not send the code. Check the e-mail address and try again.' });
      }
      res.json({ success: true, sent: true, ticket });
      cleanUp().catch((err) => console.warn('[auth/email-code] clean-up failed:', err?.message || err));
    } catch (err) {
      console.error('[auth/email-code] failed:', err);
      res.status(503).json({ error: 'Could not send the code. Please try again.' });
    }
  });

  app.post('/api/auth/email-code/verify', d.limitPerIp('signin-code-verify', 30, HOUR), async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!emailCodeSignInOn()) return res.status(503).json({ error: 'Sign-in with a code is not available right now. Please use Google or your password.', code: 'CODE_SIGN_IN_OFF' });
    const email = normEmail(req.body?.email);
    const code = String(req.body?.code ?? '').replace(/\D/g, '').slice(0, 6);
    const ticket = String(req.body?.ticket ?? '');
    if (!EMAIL_RE.test(email) || code.length !== 6) return res.status(400).json({ error: 'Enter the 6-digit code from the e-mail.' });
    if (!/^[a-f0-9]{48}$/.test(ticket)) return res.status(400).json({ error: 'Ask for a code first.' });
    const id = sha(email);
    const ref = codes().doc(id);
    try {
      const wrong = await adminDb.runTransaction(async (tx) => {
        const cur: any = (await tx.get(ref)).data();
        // Asked for in another browser, or already used: does not count as a try
        if (!cur || !same(cur.ticketHash, sha(ticket))) return { status: 400, error: 'This code no longer works. Ask for a new one.' };
        if (Date.now() > Date.parse(cur.expiresAt)) return { status: 400, error: 'This code has expired. Ask for a new one.' };
        const tries = Number(cur.tries) || 0;
        if (tries >= MAX_TRIES) return { status: 429, error: 'Too many wrong tries. Ask for a new code.' };
        if (!same(cur.hash, codeHash(id, ticket, code))) {
          tx.update(ref, { tries: tries + 1 });
          const left = MAX_TRIES - tries - 1;
          return { status: 400, error: left > 0 ? `Wrong code. ${left} tries left.` : 'Wrong code. Ask for a new code.' };
        }
        // Works once; the times it was asked for stay, so the limits hold
        tx.update(ref, { hash: '', ticketHash: '' });
        return null;
      });
      if (wrong) return res.status(wrong.status).json({ error: wrong.error });

      let user = await accountOf(email);
      if (!(await codeAllowed(email, user))) return res.status(403).json({ error: 'Please sign in with your password or Google.', code: 'USE_PASSWORD' });
      let isNew = false;
      let oldPasswordRemoved = false;
      if (!user) {
        try {
          user = await adminAuth.createUser({ email, emailVerified: true });
          isNew = true;
        } catch (err: any) {
          if (!/email-already-exists/i.test(String(err?.code || err?.message || ''))) throw err;
          user = await accountOf(email); // made a moment ago in another tab
          if (!user) throw err;
        }
      }
      if (!user.emailVerified) {
        // Someone made this account with a password but never proved the e-mail, so it may not have been
        // this person. The e-mail is proved now: the old password and old sign-ins stop working (Firebase
        // does the same when a Google sign-in meets an unproved password account).
        oldPasswordRemoved = (user.providerData || []).some((p: any) => p?.providerId === 'password');
        await adminAuth.updateUser(user.uid, { emailVerified: true, ...(oldPasswordRemoved ? { password: crypto.randomBytes(32).toString('base64url') } : {}) });
        if (oldPasswordRemoved) await adminAuth.revokeRefreshTokens(user.uid);
      }
      if ((await d.ensureProfile(user.uid, email)) !== 'CUSTOMER') {
        return res.status(403).json({ error: 'Please sign in with your password or Google.', code: 'USE_PASSWORD' });
      }
      // Proved for checkout too (server/checkoutEmail.ts)
      const vRef = adminDb.collection('verified_emails').doc(user.uid);
      const known = (await vRef.get()).data()?.emails;
      const emails = [email, ...(Array.isArray(known) ? known.filter((e: string) => e !== email) : [])].slice(0, MAX_REMEMBERED);
      await vRef.set({ emails, updatedAt: new Date().toISOString() });

      res.json({ success: true, token: await adminAuth.createCustomToken(user.uid), isNew, oldPasswordRemoved });
    } catch (err) {
      console.error('[auth/email-code/verify] failed:', err);
      res.status(503).json({ error: 'Could not sign you in right now. Please ask for a new code and try again.' });
    }
  });
}
