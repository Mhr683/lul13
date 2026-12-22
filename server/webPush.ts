import crypto from 'crypto';

// Sends one message to one browser through its maker's push service (Web Push: RFC 8030, 8188, 8291, 8292).
// No account and no paid service is needed: the store proves itself with its own key pair, and only the browser
// that gave the address can read the text. The address comes from a browser, so the server never calls anything
// but the push services of the browser makers listed here.

export interface PushKeys {
  /** Both base64url: the public point (65 bytes) and the private number (32 bytes) */
  publicKey: string;
  privateKey: string;
}
export interface PushAddress {
  endpoint: string;
  p256dh: string;
  auth: string;
}
/** GONE = the browser no longer wants messages, forget the address */
export type PushResult = 'SENT' | 'GONE' | 'FAILED';

const PUSH_HOSTS = ['fcm.googleapis.com', 'push.services.mozilla.com', 'push.apple.com', 'notify.windows.com'];
const b64 = (b: Buffer) => b.toString('base64url');
const bytes = (s: unknown) => Buffer.from(String(s ?? ''), 'base64url');
const hkdf = (salt: Buffer, secret: Buffer, info: Buffer, length: number) => Buffer.from(crypto.hkdfSync('sha256', secret, salt, info, length));

export function newPushKeys(): PushKeys {
  const e = crypto.createECDH('prime256v1');
  const publicKey = b64(e.generateKeys());
  // The private number can have leading zeros, which getPrivateKey leaves out
  const d = e.getPrivateKey();
  return { publicKey, privateKey: b64(Buffer.concat([Buffer.alloc(32 - d.length), d])) };
}

/** The address a browser gave us, checked; null when it is not one of a known push service or cannot be used */
export function readPushAddress(raw: any): PushAddress | null {
  const endpoint = String(raw?.endpoint ?? '');
  const p256dh = String(raw?.keys?.p256dh ?? '');
  const auth = String(raw?.keys?.auth ?? '');
  if (!endpoint || endpoint.length > 1000 || p256dh.length > 120 || auth.length > 40) return null;
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.port || url.username || url.password) return null;
  if (!PUSH_HOSTS.some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`))) return null;
  const point = bytes(p256dh);
  if (point.length !== 65 || point[0] !== 4 || bytes(auth).length !== 16) return null;
  try {
    const e = crypto.createECDH('prime256v1');
    e.generateKeys();
    e.computeSecret(point); // refuses a point that is not on the curve
  } catch {
    return null;
  }
  return { endpoint: url.href, p256dh, auth };
}

/** The text, readable only by the browser that made the address (aes128gcm). `fixed` is for the test with the standard's example */
export function encryptPush(to: Pick<PushAddress, 'p256dh' | 'auth'>, text: string, fixed?: { salt: Buffer; privateKey: Buffer }): Buffer {
  const theirs = bytes(to.p256dh);
  const e = crypto.createECDH('prime256v1');
  if (fixed) e.setPrivateKey(fixed.privateKey);
  else e.generateKeys();
  const ours = e.getPublicKey();
  const salt = fixed?.salt || crypto.randomBytes(16);
  const secret = hkdf(bytes(to.auth), e.computeSecret(theirs), Buffer.concat([Buffer.from('WebPush: info\0'), theirs, ours]), 32);
  const key = hkdf(salt, secret, Buffer.from('Content-Encoding: aes128gcm\0'), 16);
  const nonce = hkdf(salt, secret, Buffer.from('Content-Encoding: nonce\0'), 12);
  const c = crypto.createCipheriv('aes-128-gcm', key, nonce);
  const body = Buffer.concat([c.update(Buffer.from(text, 'utf8')), c.update(Buffer.from([2])), c.final(), c.getAuthTag()]);
  const head = Buffer.alloc(21);
  salt.copy(head, 0);
  head.writeUInt32BE(4096, 16);
  head[20] = ours.length;
  return Buffer.concat([head, ours, body]);
}

/** The store's proof for one push service, valid for 12 hours */
export function pushProof(endpoint: string, keys: PushKeys, contact: string, now = Date.now()): string {
  const point = bytes(keys.publicKey);
  const key = crypto.createPrivateKey({
    format: 'jwk',
    key: { kty: 'EC', crv: 'P-256', d: keys.privateKey, x: b64(point.subarray(1, 33)), y: b64(point.subarray(33, 65)) },
  });
  const part = (o: object) => b64(Buffer.from(JSON.stringify(o)));
  const data = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: contact })}`;
  const sign = crypto.sign('sha256', Buffer.from(data), { key, dsaEncoding: 'ieee-p1363' });
  return `vapid t=${data}.${b64(sign)}, k=${keys.publicKey}`;
}

export async function sendPush(to: PushAddress, text: string, o: { keys: PushKeys; contact: string; ttlSeconds: number; topic?: string }): Promise<PushResult> {
  // Checked again: the address may have been stored by an older version
  if (!readPushAddress({ endpoint: to.endpoint, keys: to })) return 'GONE';
  for (let go = 1; go <= 2; go++) {
    let why = '';
    try {
      const res = await fetch(to.endpoint, {
        method: 'POST',
        redirect: 'error',
        headers: {
          Authorization: pushProof(to.endpoint, o.keys, o.contact),
          'Content-Encoding': 'aes128gcm',
          'Content-Type': 'application/octet-stream',
          TTL: String(o.ttlSeconds),
          Urgency: 'high',
          // A newer message about the same thing takes the place of one that was not delivered yet
          ...(o.topic ? { Topic: o.topic } : {}),
        },
        body: new Uint8Array(encryptPush(to, text)),
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) return 'SENT';
      if (res.status === 404 || res.status === 410) return 'GONE';
      why = `HTTP ${res.status}`;
      if (res.status < 500 && res.status !== 429) go = 2; // asking again would not help
    } catch (err: any) {
      why = err?.cause?.code || err?.name || 'no answer';
    }
    if (go >= 2) console.warn(`[push] not delivered to ${new URL(to.endpoint).hostname}: ${why}`);
    else await new Promise((r) => setTimeout(r, 3000));
  }
  return 'FAILED';
}
