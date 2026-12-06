import type express from 'express';
import crypto from 'crypto';

// E-mail check at checkout: the signed-in customer gets a 6-digit code at the e-mail written in the
// delivery address and types it back. A proved e-mail is remembered for that account, so the next
// order with the same e-mail needs no code. The account's own e-mail counts as proved when the sign-in
// provider (e.g. Google) already proved it.
//
//   checkout_email_codes/{uid}   { email, hash, expiresAt, tries, sentAt, sentTimes[] }  (server only)
//   verified_emails/{uid}        { emails: string[], updatedAt }                          (server only)

type Handler = (req: express.Request, res: express.Response, next: express.NextFunction) => any;

export interface CheckoutEmailDeps {
  adminDb: FirebaseFirestore.Firestore;
  requireAuth: Handler;
  limitPerIp: (name: string, max: number, windowMs?: number) => Handler;
  sendCode: (to: string, code: string) => Promise<{ success: boolean; error?: string }>;
}

const CODE_TTL_MS = 10 * 60_000;
const RESEND_GAP_MS = 60_000;
const MAX_SENDS_PER_HOUR = 5;
const MAX_TRIES = 5;
const MAX_REMEMBERED = 10;

export const normEmail = (v: unknown) => String(v ?? '').trim().toLowerCase().slice(0, 120);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const hashOf = (uid: string, email: string, code: string) => crypto.createHash('sha256').update(`${uid}|${email}|${code}`).digest('hex');

/** Is this e-mail proved for this account (the sign-in provider proved it, or a checkout code did)? */
export async function isEmailVerifiedFor(
  db: FirebaseFirestore.Firestore,
  user: { uid: string; email?: string; emailVerified?: boolean },
  email: string
): Promise<boolean> {
  const e = normEmail(email);
  if (!e) return false;
  if (user.emailVerified && normEmail(user.email) === e) return true;
  const d = (await db.collection('verified_emails').doc(user.uid).get()).data();
  return Array.isArray(d?.emails) && d!.emails.includes(e);
}

export function registerCheckoutEmailRoutes(app: express.Express, d: CheckoutEmailDeps) {
  const { adminDb } = d;
  const userOf = (req: express.Request) => (req as any).user as { uid: string; email?: string; emailVerified?: boolean };

  // E-mails already proved for this account (checkout shows them as verified at once)
  app.get('/api/checkout/verified-emails', d.requireAuth, async (req, res) => {
    const u = userOf(req);
    try {
      const doc = (await adminDb.collection('verified_emails').doc(u.uid).get()).data();
      const list = new Set<string>(Array.isArray(doc?.emails) ? doc!.emails : []);
      if (u.emailVerified && u.email) list.add(normEmail(u.email));
      res.setHeader('Cache-Control', 'no-store');
      res.json({ success: true, emails: [...list] });
    } catch (err) {
      console.error('[checkout/verified-emails] failed:', err);
      res.json({ success: true, emails: u.emailVerified && u.email ? [normEmail(u.email)] : [] });
    }
  });

  app.post('/api/checkout/email-code', d.limitPerIp('checkout-email-code', 10, 60 * 60_000), d.requireAuth, async (req, res) => {
    const u = userOf(req);
    const email = normEmail(req.body?.email);
    if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Enter a correct e-mail address first.' });
    try {
      if (await isEmailVerifiedFor(adminDb, u, email)) return res.json({ success: true, verified: true });
      const ref = adminDb.collection('checkout_email_codes').doc(u.uid);
      const cur: any = (await ref.get()).data() || {};
      const now = Date.now();
      const sentAt = Date.parse(cur.sentAt || '');
      if (!isNaN(sentAt) && now - sentAt < RESEND_GAP_MS) {
        const wait = Math.ceil((RESEND_GAP_MS - (now - sentAt)) / 1000);
        return res.status(429).json({ error: `A code was just sent. You can ask again in ${wait} seconds.`, retryAfter: wait });
      }
      const recent = (Array.isArray(cur.sentTimes) ? cur.sentTimes : []).filter((t: string) => now - Date.parse(t) < 60 * 60_000);
      if (recent.length >= MAX_SENDS_PER_HOUR) return res.status(429).json({ error: 'Too many codes asked. Please try again in an hour.' });
      const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
      const nowIso = new Date(now).toISOString();
      await ref.set({ email, hash: hashOf(u.uid, email, code), expiresAt: new Date(now + CODE_TTL_MS).toISOString(), tries: 0, sentAt: nowIso, sentTimes: [...recent, nowIso] });
      const sent = await d.sendCode(email, code);
      if (!sent.success) {
        await ref.update({ sentAt: '' }).catch(() => {});
        console.warn('[checkout/email-code] send failed:', sent.error);
        return res.status(503).json({ error: 'Could not send the code. Check the e-mail address and try again.' });
      }
      res.json({ success: true, sent: true });
    } catch (err) {
      console.error('[checkout/email-code] failed:', err);
      res.status(503).json({ error: 'Could not send the code. Please try again.' });
    }
  });

  app.post('/api/checkout/email-verify', d.limitPerIp('checkout-email-verify', 30, 60 * 60_000), d.requireAuth, async (req, res) => {
    const u = userOf(req);
    const email = normEmail(req.body?.email);
    const code = String(req.body?.code ?? '').replace(/\D/g, '').slice(0, 6);
    if (!email || code.length !== 6) return res.status(400).json({ error: 'Enter the 6-digit code from the e-mail.' });
    const ref = adminDb.collection('checkout_email_codes').doc(u.uid);
    try {
      const result = await adminDb.runTransaction(async (tx) => {
        const cur: any = (await tx.get(ref)).data();
        if (!cur || cur.email !== email) return { status: 400, error: 'Ask for a code for this e-mail first.' };
        if (Date.now() > Date.parse(cur.expiresAt)) return { status: 400, error: 'This code has expired. Ask for a new one.' };
        if ((Number(cur.tries) || 0) >= MAX_TRIES) return { status: 429, error: 'Too many wrong tries. Ask for a new code.' };
        if (cur.hash !== hashOf(u.uid, email, code)) {
          tx.update(ref, { tries: (Number(cur.tries) || 0) + 1 });
          const left = MAX_TRIES - (Number(cur.tries) || 0) - 1;
          return { status: 400, error: left > 0 ? `Wrong code. ${left} tries left.` : 'Wrong code. Ask for a new code.' };
        }
        const vRef = adminDb.collection('verified_emails').doc(u.uid);
        const v: any = (await tx.get(vRef)).data() || {};
        const emails = [email, ...(Array.isArray(v.emails) ? v.emails.filter((e: string) => e !== email) : [])].slice(0, MAX_REMEMBERED);
        tx.set(vRef, { emails, updatedAt: new Date().toISOString() });
        tx.delete(ref);
        return { status: 200 };
      });
      if (result.status !== 200) return res.status(result.status).json({ error: result.error });
      res.json({ success: true, verified: true });
    } catch (err) {
      console.error('[checkout/email-verify] failed:', err);
      res.status(503).json({ error: 'Could not check the code. Please try again.' });
    }
  });
}
