// Outgoing webhooks of the public API: signing, safe sending, retries and switching off dead receivers.
//
//   POST <receiver's https address>
//   X-Anokha-Event: order.created            X-Anokha-Event-Id: evt_...  (the same on every retry)
//   X-Anokha-Signature: t=<unix seconds>,v1=<HMAC-SHA256 of "<t>.<raw body>" with the webhook's secret>
//
// - A receiver must answer 2xx within 10 seconds. Otherwise the event is sent again after 1 and 5 minutes,
//   30 minutes, 2, 6, 12 and 24 hours; then it is kept as FAILED and can be sent again by hand.
// - "410 Gone" removes the webhook (the way Zapier unsubscribes). A webhook whose event failed for good and
//   that received nothing in the last 24 hours is switched off and the owner gets an e-mail.
// - Only public https addresses: the address is checked at the moment of connecting (the checked address is
//   the one connected to, so a name that changes its address meanwhile cannot reach the store's network),
//   and redirects are not followed.
// - The signing secret is never stored: it is worked out from this server's own key file
//   (.private/api-hub.key) and the webhook's id and version.
import crypto from 'crypto';
import dns from 'dns';
import fs from 'fs';
import http from 'http';
import https from 'https';
import net from 'net';
import path from 'path';
import { isPrivateAddress } from './safeFetch';
import type { ApiStore } from './apiStore';

export const RETRY_AFTER_MS = [60_000, 5 * 60_000, 30 * 60_000, 2 * 3_600_000, 6 * 3_600_000, 12 * 3_600_000, 24 * 3_600_000];
const TIMEOUT_MS = 10_000;
const PARALLEL = 4;

export interface Webhook {
  id: string;
  keyId: string;
  mode: 'live' | 'test';
  sellerId: string;
  url: string;
  events: string[];
  /** Raised when the secret is changed; the earlier secret also signs for 24 hours */
  version: number;
  rotatedAt: string;
  status: 'ACTIVE' | 'DISABLED';
  disabledReason: string;
  createdAt: string;
}

// Local receivers are possible only on staging (database emulator), never on the live store
const isLocalTest = (u: URL) => Boolean(process.env.FIRESTORE_EMULATOR_HOST) && process.env.API_HUB_TEST_ALLOW_LOCAL === '1' && u.protocol === 'http:' && u.hostname === '127.0.0.1';

export function loadMasterKey(dir: string): Buffer {
  const file = path.join(dir, 'api-hub.key');
  try {
    const k = Buffer.from(fs.readFileSync(file, 'utf8').trim(), 'hex');
    if (k.length === 32) return k;
  } catch (err: any) {
    if (err?.code !== 'ENOENT') throw err;
  }
  const k = crypto.randomBytes(32);
  fs.mkdirSync(dir, { recursive: true });
  // 'wx': never overwrites a key file that is already there (every webhook secret depends on it)
  fs.writeFileSync(file, k.toString('hex'), { flag: 'wx', mode: 0o600 });
  return k;
}

export const secretFor = (master: Buffer, kind: 'webhook' | 'incoming', id: string, version: number) =>
  `whsec_${crypto.createHmac('sha256', master).update(`${kind}:${id}:${version}`).digest('base64url')}`;

export const signBody = (secret: string, t: number, body: string | Buffer) => crypto.createHmac('sha256', secret).update(`${t}.`).update(body).digest('hex');

/** Checks "t=...,v1=..." of an incoming call against the raw body; the time may differ by 5 minutes */
export function checkSignature(header: string, body: Buffer, secrets: string[], now = Date.now()): '' | 'MISSING' | 'TOO_OLD' | 'WRONG' {
  const parts = header.split(',').map((p) => p.trim().split('='));
  const t = Number(parts.find(([k]) => k === 't')?.[1]);
  const given = parts.filter(([k, v]) => k === 'v1' && /^[a-f0-9]{64}$/.test(v || '')).map(([, v]) => Buffer.from(v, 'hex'));
  if (!Number.isFinite(t) || !given.length) return 'MISSING';
  if (Math.abs(now / 1000 - t) > 300) return 'TOO_OLD';
  const good = secrets.map((s) => Buffer.from(signBody(s, t, body), 'hex'));
  return given.some((g) => good.some((x) => crypto.timingSafeEqual(g, x))) ? '' : 'WRONG';
}

/** A webhook address as saved: https, no user name, no private or local address. Throws a message for the caller */
export async function cleanWebhookUrl(raw: unknown): Promise<string> {
  let u: URL;
  try {
    u = new URL(String(raw || '').trim().slice(0, 600));
  } catch {
    throw new Error('The url is not a valid address.');
  }
  if (isLocalTest(u)) return u.toString();
  if (u.protocol !== 'https:') throw new Error('The url must start with https://');
  if (u.username || u.password) throw new Error('The url must not contain a user name or password.');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const addrs = net.isIP(host) ? [{ address: host }] : await dns.promises.lookup(host, { all: true, verbatim: true }).catch(() => []);
  if (!addrs.length) throw new Error('The address of the url was not found (DNS).');
  if (addrs.some((a) => isPrivateAddress(a.address))) throw new Error('The url must be a public internet address.');
  u.hash = '';
  return u.toString();
}

// Used by the connection itself: the address that is checked here is the address that is connected to
const publicLookup: net.LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { ...options, all: true, verbatim: true }, (err, found) => {
    const list = (found || []) as dns.LookupAddress[];
    if (err || !list.length) return callback(err || Object.assign(new Error('Address not found'), { code: 'ENOTFOUND' }), '', 4);
    if (list.some((a) => isPrivateAddress(a.address))) return callback(Object.assign(new Error('Private address'), { code: 'EPRIVATE' }), '', 4);
    if ((options as dns.LookupOptions)?.all) return (callback as any)(null, list);
    callback(null, list[0].address, list[0].family);
  });
};

function post(url: string, headers: Record<string, string>, body: string): Promise<{ status: number; error: string }> {
  return new Promise((resolve) => {
    let u: URL;
    try {
      u = new URL(url);
    } catch {
      return resolve({ status: 0, error: 'Bad address' });
    }
    const local = isLocalTest(u);
    const host = u.hostname.replace(/^\[|\]$/g, '');
    // Names go through publicLookup; a plain IP address is never looked up, so it is checked here
    if (!local && (u.protocol !== 'https:' || (net.isIP(host) && isPrivateAddress(host)))) return resolve({ status: 0, error: 'Address not allowed' });
    let done = false;
    const finish = (status: number, error: string) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ status, error });
    };
    const options: https.RequestOptions = { method: 'POST', headers: { ...headers, 'Content-Length': String(Buffer.byteLength(body)) }, agent: false };
    const onAnswer = (res: http.IncomingMessage) => {
      const status = res.statusCode || 0;
      // The answer's text is not read or kept
      res.destroy();
      finish(status, status >= 200 && status < 300 ? '' : `HTTP ${status}`);
    };
    const req = local ? http.request(u, options, onAnswer) : https.request(u, { ...options, lookup: publicLookup }, onAnswer);
    const timer = setTimeout(() => {
      finish(0, 'No answer within 10 seconds');
      req.destroy();
    }, TIMEOUT_MS);
    req.on('error', (err: any) => finish(0, String(err?.code || 'Connection failed').slice(0, 60)));
    req.end(body);
  });
}

export function createWebhookSender(d: {
  store: ApiStore;
  master: Buffer;
  hook: (id: string) => Webhook | null;
  /** Switches the webhook off (the receiver is gone or keeps failing) */
  disable: (hook: Webhook, reason: string, tellOwner: boolean) => Promise<void>;
}) {
  const secretsOf = (h: Webhook) => {
    const list = [secretFor(d.master, 'webhook', h.id, h.version)];
    if (h.version > 1 && Date.now() - Date.parse(h.rotatedAt) < 24 * 3_600_000) list.push(secretFor(d.master, 'webhook', h.id, h.version - 1));
    return list;
  };

  const sendOne = async (id: string) => {
    if (!d.store.claimDelivery(id)) return;
    const row = d.store.delivery(id);
    if (!row) return;
    const hook = d.hook(row.webhook_id);
    if (!hook || hook.status !== 'ACTIVE') return void d.store.finishDelivery(id, { state: 'FAILED', status: 0, error: 'The webhook is off or removed' });
    const t = Math.floor(Date.now() / 1000);
    const r = await post(
      hook.url,
      {
        'Content-Type': 'application/json',
        'User-Agent': 'AnokhaWebhooks/1.0',
        'X-Anokha-Event': row.event_type,
        'X-Anokha-Event-Id': row.event_id,
        'X-Anokha-Delivery': row.id,
        'X-Anokha-Signature': [`t=${t}`, ...secretsOf(hook).map((s) => `v1=${signBody(s, t, row.body)}`)].join(','),
      },
      row.body
    );
    if (!r.error) return void d.store.finishDelivery(id, { state: 'DELIVERED', status: r.status, error: '' });
    if (r.status === 410) {
      d.store.finishDelivery(id, { state: 'FAILED', status: 410, error: 'HTTP 410 (receiver unsubscribed)' });
      return d.disable(hook, 'The receiver answered "410 Gone"', false);
    }
    const wait = RETRY_AFTER_MS[row.attempts - 1];
    if (wait !== undefined) return void d.store.finishDelivery(id, { state: 'PENDING', nextAt: Date.now() + wait, status: r.status, error: r.error });
    d.store.finishDelivery(id, { state: 'FAILED', status: r.status, error: r.error });
    if (Date.now() - d.store.lastDelivered(hook.id) > 24 * 3_600_000) await d.disable(hook, `Nothing was delivered for a day (${r.error})`, true);
  };

  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      for (;;) {
        const due = d.store.dueDeliveries(PARALLEL);
        if (!due.length) break;
        await Promise.all(due.map((x) => sendOne(x.id).catch((err) => console.error('[webhooks] sending failed:', err?.message))));
      }
    } catch (err: any) {
      console.error('[webhooks] failed:', err?.message);
    } finally {
      running = false;
    }
  };
  setInterval(() => void run(), 5_000).unref?.();
  return { run, secretsOf };
}
