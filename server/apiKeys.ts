// API keys of the public API (server/apiHub.ts): their format, scopes and checks.
//
//   ahk_live_<12 hex id>_<43 characters>   works on the real store
//   ahk_test_<12 hex id>_<43 characters>   works on sandbox data only, never on the store
//
// Firestore api_keys/{id} keeps the SHA-256 of the secret part, never the secret (256 random bits, so a
// plain hash is enough). The secret is shown once, when the key is made. Browsers cannot read or write
// the collection (firestore.rules: denied by default).
import crypto from 'crypto';
import net from 'net';

export type ApiMode = 'live' | 'test';
export type ApiOwner = 'STORE' | 'SELLER';

/** What a key may do. `seller`: may be given to a key that belongs to one shop. `sensitive`: warn before giving it */
export const SCOPES = {
  'products:read': { label: 'Read products and categories', seller: true },
  'products:write': { label: 'Change products (name, price, texts, hide / show)', seller: true, sellerOnly: true, sensitive: true },
  'inventory:read': { label: 'Read stock', seller: true },
  'inventory:write': { label: 'Change stock', seller: true, sensitive: true },
  'orders:read': { label: 'Read orders (contact details masked)', seller: true },
  'orders:write': { label: 'Move orders forward (confirm, ship, deliver, cancel)', seller: true, sensitive: true },
  'customers:read': { label: 'Read customer accounts (contact details masked)' },
  'customers:contact': { label: 'See full customer e-mail, phone and address', sensitive: true },
  'sellers:read': { label: 'Read the list of shops (no bank, ID or contact details)' },
  'webhooks:manage': { label: 'Add and remove its own webhooks', seller: true },
} as const satisfies Record<string, { label: string; seller?: boolean; sellerOnly?: boolean; sensitive?: boolean }>;
export type Scope = keyof typeof SCOPES;
export const isScope = (s: unknown): s is Scope => typeof s === 'string' && Object.prototype.hasOwnProperty.call(SCOPES, s);

export interface ApiKey {
  id: string;
  name: string;
  mode: ApiMode;
  owner: ApiOwner;
  sellerId: string;
  sellerName: string;
  scopes: Scope[];
  hash: string;
  last4: string;
  ratePerMinute: number;
  ipAllow: string[];
  status: 'ACTIVE' | 'REVOKED';
  createdAt: string;
  createdBy: string;
  expiresAt: string;
  revokedAt?: string;
  /** 0 = no incoming webhook address; raised for a new secret (the secret itself is never stored) */
  incomingVersion: number;
  /** The program it was made for (src/data/integrationCatalog.ts); '' on older keys */
  platform?: string;
  /** Switched off in Admin → Integrations: refused until it is switched on again */
  paused?: boolean;
}

export const sha256 = (s: string) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');
const KEY_RE = /^ahk_(live|test)_([a-f0-9]{12})_([A-Za-z0-9_-]{43})$/;
const TOKEN_RE = /^ahk_at_([A-Za-z0-9_-]{43})$/;

export function newKeySecret(mode: ApiMode) {
  const id = crypto.randomBytes(6).toString('hex');
  const secret = crypto.randomBytes(32).toString('base64url');
  return { id, full: `ahk_${mode}_${id}_${secret}`, hash: sha256(secret), last4: secret.slice(-4) };
}
export function newAccessToken() {
  const raw = crypto.randomBytes(32).toString('base64url');
  return { full: `ahk_at_${raw}`, hash: sha256(raw) };
}
export function parseCredential(raw: string): { kind: 'KEY'; mode: ApiMode; id: string; hash: string } | { kind: 'TOKEN'; hash: string } | null {
  const k = KEY_RE.exec(raw);
  if (k) return { kind: 'KEY', mode: k[1] as ApiMode, id: k[2], hash: sha256(k[3]) };
  const t = TOKEN_RE.exec(raw);
  return t ? { kind: 'TOKEN', hash: sha256(t[1]) } : null;
}

/** Same length always (two SHA-256 in hex), compared in constant time */
export const sameHash = (a: string, b: string) => {
  const x = Buffer.from(a, 'hex');
  const y = Buffer.from(b, 'hex');
  return x.length === 32 && y.length === 32 && crypto.timingSafeEqual(x, y);
};

/** '' = the key may be used now; otherwise the reason it may not */
export function keyProblem(k: ApiKey, ip: string, now = Date.now()): '' | 'REVOKED' | 'EXPIRED' | 'PAUSED' | 'IP_NOT_ALLOWED' {
  if (k.status !== 'ACTIVE') return 'REVOKED';
  if (!(Date.parse(k.expiresAt) > now)) return 'EXPIRED';
  if (k.paused) return 'PAUSED';
  if (k.ipAllow.length && !ipAllowed(k.ipAllow, ip)) return 'IP_NOT_ALLOWED';
  return '';
}

/** Not revoked and not expired (a paused key counts: it can be switched on again) */
export const keyLives = (k: ApiKey) => ['', 'PAUSED'].includes(keyProblem({ ...k, ipAllow: [] }, ''));

const plainIp = (ip: string) => ip.replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/i, '');
/** "203.0.113.7" or "203.0.113.0/24" (IPv4 or IPv6); anything else is refused when the key is made */
export function cleanIpRule(v: unknown): string {
  const s = String(v ?? '').trim();
  const [ip, bits, extra] = s.split('/');
  const family = net.isIP(ip);
  if (!family || extra !== undefined) return '';
  if (bits === undefined) return ip;
  const n = Number(bits);
  // A range as wide as the whole internet is not a limit
  return /^\d{1,3}$/.test(bits) && n >= 8 && n <= (family === 4 ? 32 : 128) ? `${ip}/${n}` : '';
}
export function ipAllowed(rules: string[], ip: string): boolean {
  const list = new net.BlockList();
  for (const r of rules) {
    const [addr, bits] = r.split('/');
    const family = net.isIP(addr) === 6 ? 'ipv6' : 'ipv4';
    if (bits) list.addSubnet(addr, Number(bits), family);
    else list.addAddress(addr, family);
  }
  const who = plainIp(ip);
  const family = net.isIP(who);
  return family > 0 && list.check(who, family === 6 ? 'ipv6' : 'ipv4');
}
/** The visitor's address without its last part: enough to tell sources apart in the log */
export const maskIp = (ip: string) => {
  const s = plainIp(String(ip || ''));
  if (net.isIPv4(s)) return s.replace(/\.\d+$/, '.x');
  return net.isIPv6(s) ? `${s.split(':').slice(0, 3).join(':')}:x` : '';
};

/** Checks the scopes asked for a new key; returns the clean list or what is wrong */
export function checkScopes(list: unknown, owner: ApiOwner): { scopes: Scope[] } | { error: string } {
  const asked = [...new Set(Array.isArray(list) ? list : [])];
  if (!asked.length) return { error: 'Choose at least one permission.' };
  const scopes: Scope[] = [];
  for (const s of asked) {
    if (!isScope(s)) return { error: 'Unknown permission.' };
    const def = SCOPES[s];
    if (owner === 'SELLER' && !('seller' in def)) return { error: `A key of one shop cannot have "${s}".` };
    if (owner === 'STORE' && 'sellerOnly' in def) return { error: `"${s}" needs a key that belongs to one shop: every product belongs to its seller.` };
    scopes.push(s);
  }
  if (scopes.includes('customers:contact') && !scopes.includes('orders:read') && !scopes.includes('customers:read')) {
    return { error: '"customers:contact" only adds details to orders or customers: choose one of those too.' };
  }
  return { scopes };
}

// ---------------------------------------------------------------- contact details

export const maskEmail = (v: unknown) => {
  const [name, domain] = String(v || '').split('@');
  return name && domain ? `${name.slice(0, 1)}***@${domain}` : '';
};
export const maskPhone = (v: unknown) => {
  const digits = String(v || '').replace(/\D/g, '');
  return digits.length >= 7 ? `***${digits.slice(-3)}` : '';
};
