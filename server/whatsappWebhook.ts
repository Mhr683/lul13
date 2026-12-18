// WhatsApp Cloud API webhook: Meta tells the store whether its messages arrived (sent, delivered, read,
// failed) and that a customer wrote. Off until the owner sets both values in .env:
//   WA_VERIFY_TOKEN   any long text, typed the same into Meta → WhatsApp → Configuration → Webhook
//   META_APP_SECRET   App secret of the Meta app (signs every call)
// Address for Meta: https://<store>/api/webhooks/whatsapp
//
// Nothing is answered or sent from here. Only counts and the last error code are kept
// (integration_status/whatsapp_webhook); message texts and phone numbers are not stored or logged.
import crypto from 'crypto';
import type express from 'express';

const env = (k: string) => String(process.env[k] || '').trim();
export const whatsappWebhookReady = () => env('WA_VERIFY_TOKEN').length >= 16 && env('META_APP_SECRET').length >= 16;

const equal = (a: string, b: string) => {
  const x = crypto.createHash('sha256').update(a).digest();
  const y = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(x, y);
};

/** The path needs the raw body: server.ts puts express.raw in front of it */
export function registerWhatsappWebhook(app: express.Express, d: { adminDb: FirebaseFirestore.Firestore; limitPerIp: (name: string, max: number) => express.RequestHandler }) {
  const counts: Record<string, number> = {};
  let lastError = '';
  let savedAt = 0;
  let timer: NodeJS.Timeout | null = null;
  // Meta repeats a call it got no answer for: each message id + status is counted once
  const seen = new Set<string>();

  const save = async () => {
    timer = null;
    savedAt = Date.now();
    await d.adminDb
      .collection('integration_status')
      .doc('whatsapp_webhook')
      .set({ lastAt: new Date().toISOString(), counts: { ...counts }, lastError }, { merge: true })
      .catch((err) => console.warn('[whatsapp] status not saved:', err?.message));
  };
  // At most one database write a minute
  const saveSoon = () => {
    if (!timer) (timer = setTimeout(() => void save(), Math.max(1000, 60_000 - (Date.now() - savedAt)))).unref?.();
  };
  const note = (kind: string, id: string) => {
    const key = `${kind}:${id}`;
    if (seen.has(key)) return;
    if (seen.size > 5000) seen.clear();
    seen.add(key);
    counts[kind] = (counts[kind] || 0) + 1;
  };

  app.get('/api/webhooks/whatsapp', d.limitPerIp('wa-hook-check', 20), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const { 'hub.mode': mode, 'hub.verify_token': token, 'hub.challenge': challenge } = req.query as Record<string, unknown>;
    if (!whatsappWebhookReady() || mode !== 'subscribe' || typeof token !== 'string' || !equal(token, env('WA_VERIFY_TOKEN'))) return res.status(403).json({ error: 'Not allowed' });
    // Meta sends digits; anything else is not sent back
    if (typeof challenge !== 'string' || !/^\d{1,40}$/.test(challenge)) return res.status(400).json({ error: 'Bad challenge' });
    res.type('text/plain').send(challenge);
  });

  app.post('/api/webhooks/whatsapp', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!whatsappWebhookReady()) return res.status(404).json({ error: 'Not found' });
    const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const given = /^sha256=([a-f0-9]{64})$/.exec(String(req.headers['x-hub-signature-256'] || ''))?.[1] || '';
    const want = crypto.createHmac('sha256', env('META_APP_SECRET')).update(raw).digest('hex');
    if (!given || !equal(given, want)) return res.status(401).json({ error: 'Wrong signature' });
    try {
      const body = JSON.parse(raw.toString('utf8'));
      for (const entry of Array.isArray(body?.entry) ? body.entry : []) {
        for (const change of Array.isArray(entry?.changes) ? entry.changes : []) {
          const v = change?.value || {};
          for (const s of Array.isArray(v.statuses) ? v.statuses : []) {
            if (!['sent', 'delivered', 'read', 'failed'].includes(s?.status)) continue;
            note(s.status, String(s.id || ''));
            if (s.status === 'failed') lastError = `Code ${String(s.errors?.[0]?.code || '?').replace(/\D/g, '').slice(0, 8)}`;
          }
          for (const m of Array.isArray(v.messages) ? v.messages : []) note('received', String(m?.id || ''));
        }
      }
      saveSoon();
    } catch {
      return res.status(400).json({ error: 'Bad JSON' });
    }
    res.json({ received: true });
  });
}
