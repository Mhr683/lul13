import type express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import dns from 'dns/promises';
import { ADAPTERS } from './couriers';
import { whatsappWebhookReady } from './whatsappWebhook';
import type { ApiHub } from './apiHub';
import { databaseUseLine, dbBudget, jobsMustWait, RIGHT_NEEDED } from './dbBudget';
import { apiPlatformStates, keysOfPlatform } from './apiHubAdmin';
import { keyLives } from './apiKeys';
import { EDITABLE_IDS, isOn, publicId, switchSettings, useSwitchSettings, validId } from './integrationSwitches';
import { PLATFORMS, platformById, type Platform, type PlatformStatus } from '../src/data/integrationCatalog';
import { MAILS_A_DAY, MAILS_A_MONTH, mailBudget } from '../src/services/mailBudget';
import type { CourierId } from '../src/services/courierCatalog';

// Admin → Integrations: one place for every outside service (the list is src/data/integrationCatalog.ts):
// what is really working, with which account, on / off, and what can be done with it.
//   GET  /api/admin/integrations              every platform with its state, settings and history (owner/admins)
//   POST /api/admin/integrations/check        check everything again now (once per 2 minutes)
//   POST /api/admin/integrations/test         {id} test one connection now
//   POST /api/admin/integrations/pause        {id, paused} pause / resume e-mail alerts of one platform
//   POST /api/admin/integrations/run          {id} "report changes now", "send me a test e-mail"
// Only the owner (super admin); every one is written to the audit log:
//   POST /api/admin/integrations/switch       {id, on, confirm?} the service really stops / starts
//   POST /api/admin/integrations/connect      {id, value} enter a public id (Google Analytics, Clarity, TikTok Pixel)
//   POST /api/admin/integrations/disconnect   {id, confirm: 'DISCONNECT'} revoke its keys / forget its id or saved key
//   POST /api/admin/integrations/missed       {id} send the events it missed while it was off
//   POST /api/admin/integrations/note         {id, note} the owner's own note: which login is used
// The checks are read-only: GET requests to the platform with the store's own keys, reading the store's own
// sync records and DNS. Nothing is booked, charged or posted. Keys stay on the server: the answers carry
// names, public ids, counts, dates and short messages only.
// A check also runs by itself every 6 hours. When something that was working stops working, the owner gets
// one e-mail (at most one per platform per day). While this server is offline nothing is checked.

type Handler = (req: express.Request, res: express.Response, next: express.NextFunction) => any;
/** What a check found out about one platform */
interface Found {
  id: string;
  status: PlatformStatus;
  detail: string;
  lastSync?: string;
  count?: number;
  ownerAction?: string;
  /** Which account, by its public name or id */
  account?: string;
  usage?: string;
  /** The platform itself answered that this works (a set id alone is no proof) */
  proof?: boolean;
}
export interface IntegrationResult extends Omit<Found, 'proof'> {
  name: string;
  group: string;
  checkedAt?: string;
  okAt?: string;
  paused?: boolean;
}
interface Settings {
  paused?: Record<string, boolean>;
  alertedAt?: Record<string, string>;
  off?: string[];
  ids?: Record<string, string>;
  notes?: Record<string, string>;
  changed?: Record<string, { at: string; on: boolean }>;
}
interface CourierControl {
  state: (id: CourierId) => Promise<{ saved: boolean; enabled: boolean; onTheWay: number; others: number }>;
  setEnabled: (id: CourierId, on: boolean) => Promise<void>;
  disconnect: (id: CourierId) => Promise<void>;
}

export interface IntegrationDeps {
  adminDb: FirebaseFirestore.Firestore;
  requireAdmin: Handler;
  requireSuperAdmin: Handler;
  port: number;
  storeHost: string;
  distDir: string;
  liveCount: () => number;
  indexNow: () => { lastAt: string; lastCount: number; lastStatus: string };
  /** Reports changed products to Bing now; null = not possible now */
  reportToIndexNow: () => Promise<number | null>;
  settings: () => any;
  alertOwner: (subject: string, lines: string[]) => Promise<void>;
  /** One test e-mail to the owner; false = it was not sent */
  testEmail: () => Promise<boolean>;
  /** State of the store's own public API and its webhooks (server/apiHubAdmin.ts) */
  apiHub: () => { ok: boolean; used: boolean; api: string; lastSync: string; hookCount: number; hooksOk: boolean; hooks: string };
  hub: () => ApiHub | null;
  couriers: () => CourierControl;
  /** The store's Gemini keys, masked (server/aiFallback.ts) */
  ai: () => { resting: boolean; lastOkAt: string | null; lastError: string }[];
  database: () => { project: string; full: boolean };
  audit: (who: { uid: string; name: string }, action: string, details: string) => void;
}

const env = (k: string) => String(process.env[k] || '').trim();

const GRAPH = 'https://graph.facebook.com/v21.0';
const HOUR = 3600_000;
const AUTO_EVERY_MS = 6 * HOUR;
const MIN_GAP_MS = 2 * 60_000;
/** Something that worked and fails now is looked at once more after this long, before it counts as an error */
const RECHECK_AUTO_MS = 30_000;
/** ... and when someone pressed "check": the page waits for the answer, and Cloudflare gives up after 100 s */
const RECHECK_ASKED_MS = 5_000;
const HISTORY_MAX = 150;

async function getJson(url: string, headers: Record<string, string> = {}) {
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(12_000) });
  let json: any = null;
  try {
    json = await r.json();
  } catch {}
  return { ok: r.ok, status: r.status, json };
}
const graph = (pathAndQuery: string, token: string) => getJson(`${GRAPH}/${pathAndQuery}`, { Authorization: `Bearer ${token}` });
const graphError = (j: any, status: number) => String(j?.error?.message || `HTTP ${status}`).slice(0, 160);
const ageHours = (iso?: string) => (iso ? (Date.now() - new Date(iso).getTime()) / HOUR : Infinity);
const short = (s: unknown, n = 200) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const gb = (bytes: number) => `${(bytes / 1024 ** 3).toFixed(1)} GB`;

/** The public file a browser would load for this id: does the platform know the id? null = no answer now */
async function idKnown(url: string, knows: (status: number, body: string) => boolean): Promise<boolean | null> {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(12_000) });
    return r.status >= 500 ? null : knows(r.status, await r.text());
  } catch {
    return null;
  }
}
const KNOWN: Record<string, (id: string) => Promise<boolean | null>> = {
  ga4: (id) => idKnown(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`, (s, b) => s === 200 && b.includes(`"vtp_instanceDestinationId":"${id}"`)),
  clarity: (id) => idKnown(`https://www.clarity.ms/tag/${encodeURIComponent(id)}`, (s) => s === 200),
  meta_pixel: (id) => idKnown(`https://connect.facebook.net/signals/config/${encodeURIComponent(id)}?v=2.9.200&r=stable`, (s, b) => s === 200 && b.includes(`instance.optIn("${id}"`)),
};

/** Text that looks like a key, token or password never goes into a note */
const SECRET = /ahk_|\bEAA|\bAIza|\bsk[-_]|\bre_[A-Za-z0-9]|\bgh[pousr]_|-----BEGIN|password|passwort|\bpin\b|\botp\b|[A-Za-z0-9+/_-]{28,}/i;

export function registerIntegrations(app: express.Express, d: IntegrationDeps) {
  const doc = (id: string) => d.adminDb.collection('integration_status').doc(id);
  const who = (req: express.Request) => ({ uid: String((req as any).user?.uid || ''), name: String((req as any).user?.email || 'Admin') });
  const isOwner = (req: express.Request) => (req as any).user?.role === 'SUPER_ADMIN';
  let running: Promise<IntegrationResult[]> | null = null;
  let lastRunAt = 0;

  // What was switched off before the last start (the copy on the disk already works; this is the newer one)
  doc('settings')
    .get()
    .then((s) => s.exists && useSwitchSettings(s.data()))
    .catch((err) => console.warn('[integrations] switches not read, the copy on the disk stays in use:', err?.message));

  const indexHtml = () => {
    try {
      return fs.readFileSync(path.join(d.distDir, 'index.html'), 'utf-8');
    } catch {
      return '';
    }
  };

  // ------------------------------------------------------------------ individual checks
  const tag = async (id: string, works: string): Promise<Found> => {
    const value = publicId(id);
    if (!value) return { id, status: 'OFF', detail: 'Not connected: no ID is entered.', ownerAction: 'Press "Connect" and enter the ID of your account.' };
    const known = await KNOWN[id](value);
    if (known === false) return { id, status: 'ERROR', account: value, detail: `${platformById(id)!.name} does not know this ID.`, ownerAction: 'Look up the right ID on the platform and press "Change ID".' };
    return { id, status: 'CONNECTED', account: value, proof: known === true, detail: `${known ? 'The platform confirms this ID.' : 'The ID is set; the platform did not answer the check just now.'} ${works}` };
  };
  const checks: { ids: string[]; run: () => Promise<Found | Found[]> }[] = [
    // Google
    {
      ids: ['google_search_console'],
      run: async () => {
        const g = (await d.adminDb.collection('seo_google').doc('gsc').get()).data() as any;
        const ok = g?.connected && ageHours(g?.fetchedAt) < 48 && !g?.error;
        return {
          id: 'google_search_console',
          status: ok ? 'LIVE' : g?.connected ? 'ERROR' : 'OFF',
          detail: g?.connected ? `Last 28 days: ${g?.totals?.clicks ?? 0} clicks, ${g?.totals?.impressions ?? 0} impressions${g?.error ? `. Last try: ${short(g.error, 120)}` : ''}` : short(g?.error || 'Not connected'),
          account: short(g?.site, 80),
          lastSync: g?.fetchedAt,
          ownerAction: ok ? undefined : short(g?.fix, 300) || undefined,
        };
      },
    },
    {
      ids: ['google_merchant_center'],
      run: async () => {
        const m = (await d.adminDb.collection('seo_google').doc('merchant').get()).data() as any;
        const c = m?.counts || {};
        const fresh = m?.connected && ageHours(m?.fetchedAt) < 48 && !m?.error;
        const pendingReview = fresh && !c.approved && c.pending > 0;
        return {
          id: 'google_merchant_center',
          status: !m?.connected ? 'OFF' : !fresh ? 'ERROR' : pendingReview ? 'PENDING_APPROVAL' : 'LIVE',
          detail: m?.connected ? `${c.total ?? 0} products at Google: ${c.approved ?? 0} approved, ${c.pending ?? 0} pending, ${c.disapproved ?? 0} not approved` : short(m?.error || 'Not connected'),
          account: env('MERCHANT_CENTER_ID') ? `Merchant ID ${short(env('MERCHANT_CENTER_ID'), 20)}` : '',
          proof: fresh,
          lastSync: m?.fetchedAt,
          count: c.total,
          ownerAction: pendingReview ? "Wait for Google's first review; replace main photos that have promotional text (Admin → SEO & Google → Merchant Center)." : fresh ? undefined : short(m?.fix, 300) || undefined,
        };
      },
    },
    { ids: ['ga4'], run: () => tag('ga4', "It loads after the shopper's consent; events: view, cart, checkout, purchase.") },
    {
      ids: ['google_ads'],
      run: async () => ({
        id: 'google_ads',
        status: env('GOOGLE_ADS_CUSTOMER_ID') && env('GOOGLE_ADS_DEVELOPER_TOKEN') ? 'CONNECTED' : 'OFF',
        detail: env('GOOGLE_ADS_CUSTOMER_ID') ? 'Campaign statistics are read every 6 hours (no campaign is created here)' : 'No Google Ads account yet',
        account: env('GOOGLE_ADS_CUSTOMER_ID') ? `Customer ${short(env('GOOGLE_ADS_CUSTOMER_ID'), 20)}` : '',
        ownerAction: env('GOOGLE_ADS_CUSTOMER_ID') ? undefined : 'Only if you want Google ads: create the account yourself (Google asks for a payment card).',
      }),
    },
    {
      ids: ['google_maps'],
      run: async () => {
        const key = Boolean(env('VITE_GOOGLE_MAPS_API_KEY') || env('GOOGLE_MAPS_API_KEY') || d.settings()?.googleMapsApiKey);
        return { id: 'google_maps', status: key ? 'CONNECTED' : 'OFF', detail: key ? 'A Google key is saved and used for the address lookup' : 'Not needed: the free OpenStreetMap lookup is used' };
      },
    },
    // SEO
    {
      ids: ['sitemap'],
      run: async () => {
        const res = await fetch(`http://127.0.0.1:${d.port}/sitemap.xml`, { signal: AbortSignal.timeout(15_000) });
        const urls = ((await res.text()).match(/<loc>/g) || []).length;
        return { id: 'sitemap', status: res.ok && urls > 0 ? 'LIVE' : 'ERROR', detail: res.ok ? `${urls} page addresses` : `HTTP ${res.status}`, count: urls, account: d.storeHost ? `${d.storeHost}/sitemap.xml` : '' };
      },
    },
    {
      ids: ['indexnow'],
      run: async () => {
        const s = d.indexNow();
        return {
          id: 'indexnow',
          status: !s.lastAt ? 'CONNECTED' : /^HTTP 20[02]$/.test(s.lastStatus) ? 'LIVE' : 'ERROR',
          detail: s.lastAt ? `Last report: ${s.lastCount} page(s), ${s.lastStatus}` : 'No product change reported since the server started',
          account: d.storeHost,
          lastSync: s.lastAt || undefined,
        };
      },
    },
    { ids: ['clarity'], run: () => tag('clarity', "It loads after the shopper's consent.") },
    // Meta and social
    {
      ids: ['facebook_page'],
      run: async () => {
        const token = env('META_PAGE_TOKEN');
        const id = env('META_PAGE_ID');
        if (!token || !id) return { id: 'facebook_page', status: 'OFF', detail: 'META_PAGE_ID / META_PAGE_TOKEN not set' };
        const r = await graph(`${encodeURIComponent(id)}?fields=name,fan_count,instagram_business_account{username}`, token);
        if (!r.ok) return { id: 'facebook_page', status: 'ERROR', detail: graphError(r.json, r.status), account: `Page ${short(id, 30)}` };
        const ig = r.json?.instagram_business_account?.username;
        return {
          id: 'facebook_page',
          status: 'LIVE',
          detail: `Facebook answers; ${r.json?.fan_count ?? 0} followers`,
          account: `Page "${short(r.json?.name, 60)}" (${short(id, 30)}); Instagram ${ig ? `@${short(ig, 40)}` : 'not linked'}`,
          ownerAction: ig ? undefined : 'Link Instagram to the Page in Facebook → Page settings → Linked accounts.',
        };
      },
    },
    {
      ids: ['meta_pixel'],
      run: async () => {
        const pixel = publicId('meta_pixel');
        const token = env('META_CAPI_TOKEN') || env('META_ACCESS_TOKEN');
        if (!pixel) return { id: 'meta_pixel', status: 'OFF', detail: 'META_PIXEL_ID not set' };
        const [known, me] = await Promise.all([KNOWN.meta_pixel(pixel), token ? graph('me?fields=id', token) : null]);
        const account = `Pixel ${pixel}`;
        if (known === false) return { id: 'meta_pixel', status: 'ERROR', account, detail: 'Meta does not know this Pixel.' };
        if (me && !me.ok) return { id: 'meta_pixel', status: 'ERROR', account, detail: `Conversions API token: ${graphError(me.json, me.status)}` };
        return {
          id: 'meta_pixel',
          status: 'CONNECTED',
          account,
          proof: known === true,
          detail: `${known ? 'Meta confirms the Pixel. ' : ''}${me ? 'Pixel after consent; purchases also from the server with the same event id (counted once)' : 'Browser Pixel only (no Conversions API token)'}`,
        };
      },
    },
    {
      ids: ['meta_domain', 'pinterest_domain'],
      run: async () => {
        const html = indexHtml();
        const fb = /name="facebook-domain-verification"/.test(html);
        const pin = /name="p:domain_verify"/.test(html);
        return [
          { id: 'meta_domain', status: fb ? 'LIVE' : 'OFF', detail: fb ? 'Tag is on the home page' : 'Tag missing', account: d.storeHost },
          { id: 'pinterest_domain', status: pin ? 'CONNECTED' : 'OFF', detail: pin ? 'Tag is on the home page' : 'Tag missing', account: d.storeHost, proof: pin },
        ];
      },
    },
    {
      ids: ['tiktok_pixel'],
      run: async () => {
        const id = publicId('tiktok_pixel');
        return {
          id: 'tiktok_pixel',
          status: id ? 'CONNECTED' : 'OFF',
          account: id,
          detail: id ? "It loads after the shopper's consent. TikTok gives no way to confirm the ID from here: look at Events Manager." : 'Not connected: no ID is entered.',
          ownerAction: id ? undefined : 'Press "Connect" and enter the Pixel ID from TikTok Events Manager.',
        };
      },
    },
    {
      ids: ['ai_marketing'],
      run: async () => {
        if (!d.storeHost) return { id: 'ai_marketing', status: 'OFF', detail: 'No public address is set on this server' };
        const r = await fetch(`https://marketing.${d.storeHost}/api/health`, { signal: AbortSignal.timeout(10_000), redirect: 'manual' });
        return { id: 'ai_marketing', status: r.status < 400 ? 'LIVE' : 'ERROR', detail: `The app answers HTTP ${r.status}`, account: `marketing.${d.storeHost}` };
      },
    },
    // Customer communication
    {
      ids: ['whatsapp'],
      run: async () => {
        const token = env('WA_TOKEN');
        const id = env('WA_PHONE_ID');
        if (!token || !id) return { id: 'whatsapp', status: 'OFF', detail: 'WA_PHONE_ID / WA_TOKEN not set' };
        const r = await graph(`${encodeURIComponent(id)}?fields=verified_name,display_phone_number,quality_rating,code_verification_status`, token);
        if (!r.ok) return { id: 'whatsapp', status: 'ERROR', detail: graphError(r.json, r.status), account: `Phone number ID ${short(id, 30)}` };
        const test = /test number/i.test(String(r.json?.verified_name || '')) || /^\+1 555/.test(String(r.json?.display_phone_number || ''));
        return {
          id: 'whatsapp',
          status: test ? 'SANDBOX' : 'LIVE',
          proof: true,
          detail: `${test ? "Meta's test number works; customers cannot be reached with it" : 'The number works'}. Quality: ${short(r.json?.quality_rating, 20) || '-'}`,
          account: `${short(r.json?.verified_name, 60)} ${short(r.json?.display_phone_number, 30)} (ID ${short(id, 30)})`,
          ownerAction: test ? "Add the store's own WhatsApp number in WhatsApp Manager (it must not be in use in a WhatsApp app)." : undefined,
        };
      },
    },
    {
      ids: ['whatsapp_webhook'],
      run: async () => {
        const ready = whatsappWebhookReady();
        const w = ready ? ((await doc('whatsapp_webhook').get()).data() as any) : null;
        const c = w?.counts || {};
        return {
          id: 'whatsapp_webhook',
          status: !ready ? 'OFF' : w?.lastAt ? 'LIVE' : 'CONNECTED',
          detail: !ready ? 'Ready in the store, but WA_VERIFY_TOKEN and META_APP_SECRET are not set' : w?.lastAt ? `Since the last start: ${c.delivered || 0} delivered, ${c.read || 0} read, ${c.failed || 0} failed, ${c.received || 0} received` : 'Keys are set; Meta has not sent anything yet',
          lastSync: w?.lastAt,
          ownerAction: ready ? undefined : 'After the store has its own WhatsApp number: two values go into the server settings and the address /api/webhooks/whatsapp into the Meta app.',
        };
      },
    },
    {
      ids: ['resend'],
      run: async () => {
        if (!env('RESEND_API_KEY')) return { id: 'resend', status: 'OFF', detail: 'RESEND_API_KEY not set' };
        const from = env('EMAIL_FROM');
        const domain = (from.match(/@([a-z0-9.-]+)/i) || [])[1] || d.storeHost;
        const has = async (name: string, start: string) => (await dns.resolveTxt(name).catch(() => [] as string[][])).some((r) => r.join('').startsWith(start));
        const [dkim, spf] = await Promise.all([has(`resend._domainkey.${domain}`, 'p='), has(`send.${domain}`, 'v=spf1')]);
        const m = mailBudget.state();
        return {
          id: 'resend',
          status: dkim && spf ? 'LIVE' : 'ERROR',
          detail: `DKIM ${dkim ? 'found' : 'missing'}, SPF ${spf ? 'found' : 'missing'} (the key can only send, by design)`,
          account: `Sends from ${short(from.match(/<([^>]+)>/)?.[1] || from, 80)}`,
          usage: `Today ${m.used}${m.paid ? '' : ` of ${MAILS_A_DAY}`} e-mails${m.month ? `, this month ${m.month}${m.paid ? '' : ` of ${MAILS_A_MONTH}`}` : ''}; held back for sign-in codes: ${m.skipped}, failed: ${m.failed}`,
        };
      },
    },
    // Couriers
    {
      ids: ['courier_postex', 'courier_leopards', 'courier_trax'],
      run: async () => {
        const cfg = (await d.adminDb.collection('courier_private').doc('config').get()).data() as any;
        return Promise.all(
          (Object.keys(ADAPTERS) as CourierId[]).map(async (cid): Promise<Found> => {
            const id = `courier_${cid.toLowerCase()}`;
            const acc = cfg?.accounts?.[cid];
            const saved = acc?.secrets && Object.values(acc.secrets).some(Boolean);
            if (!saved) return { id, status: 'OFF', detail: 'Not connected: no API key is saved', ownerAction: 'Only if you have an account there: enter its API key in Orders → Couriers.' };
            const pickup = short(acc.options?.pickupAddressCode, 20);
            const account = `API key saved${pickup ? `; pickup address ${pickup}` : ''}${cfg.defaultCourier === cid ? '; default courier' : ''}`;
            if (!acc.enabled) return { id, status: 'SWITCHED_OFF', detail: 'Switched off: no booking and no tracking. The API key is kept.', account };
            try {
              const t = await ADAPTERS[cid].test(acc);
              return { id, status: 'LIVE', account, detail: `${short(t.message, 140)} Last tracking: ${short(cfg?.lastSyncNote, 80) || 'not yet'}`, lastSync: cfg?.lastSyncAt };
            } catch (e: any) {
              return { id, status: 'ERROR', account, detail: short(e?.message), lastSync: cfg?.lastSyncAt };
            }
          })
        );
      },
    },
    // The store's own public API and webhooks
    {
      ids: ['public_api', 'public_api_webhooks'],
      run: async () => {
        const a = d.apiHub();
        return [
          { id: 'public_api', status: !a.ok ? 'ERROR' : a.used ? 'LIVE' : 'CONNECTED', detail: a.api, lastSync: a.lastSync || undefined, account: d.storeHost ? `${d.storeHost}/api/v1` : '' },
          { id: 'public_api_webhooks', status: !a.hooksOk ? 'ERROR' : a.hookCount ? 'LIVE' : 'CONNECTED', detail: a.hooks || 'No webhook yet' },
        ];
      },
    },
    // Payments (what the checkout offers)
    {
      ids: ['payments_local', 'payments_gateway'],
      run: async () => {
        const s = d.settings() || {};
        const on = [s.codEnabled && 'Cash on delivery', s.bankAccountEnabled && 'Bank / Raast transfer', s.nayapayEnabled && 'NayaPay', s.sadapayEnabled && 'SadaPay', s.easypaisaEnabled && 'Easypaisa', s.jazzcashEnabled && 'JazzCash'].filter(Boolean);
        const cards = [env('TAZAPAY_API_KEY') && 'Tazapay', env('VERIFONE_MERCHANT_CODE') && 'Verifone', env('PAYONEER_MERCHANT_CODE') && 'Payoneer'].filter(Boolean);
        return [
          { id: 'payments_local', status: on.length ? 'LIVE' : 'ERROR', detail: on.length ? `${on.join(', ')} (you confirm each payment)` : 'No method switched on: nobody can order' },
          {
            id: 'payments_gateway',
            status: cards.length ? 'CONNECTED' : 'OFF',
            detail: cards.length ? `${cards.join(', ')} keys set` : 'No gateway keys; the JazzCash and Easypaisa merchant API is off',
            ownerAction: cards.length ? undefined : 'Only if you want card payments: it needs a merchant account in your name (agreement and fees with the provider).',
          },
        ];
      },
    },
    // AI
    {
      ids: ['gemini'],
      run: async () => {
        const keys = d.ai();
        const resting = keys.filter((k) => k.resting).length;
        const okAt = keys.map((k) => k.lastOkAt || '').sort().pop() || '';
        const error = keys.find((k) => k.lastError && !k.lastOkAt)?.lastError || '';
        return {
          id: 'gemini',
          status: !keys.length ? 'OFF' : resting === keys.length ? 'ERROR' : okAt ? 'LIVE' : error ? 'ERROR' : 'CONNECTED',
          detail: !keys.length ? 'No key is saved' : resting === keys.length ? "All keys are resting: today's free limit is used up" : okAt ? 'The AI answered since the last start' : short(error, 140) || 'Keys are saved; the AI has not been used since the last start',
          account: keys.length ? `${keys.length} key(s), ${resting} resting` : '',
          lastSync: okAt || undefined,
          ownerAction: keys.length ? undefined : 'Make a free key in Google AI Studio and paste it in Settings → AI keys.',
        };
      },
    },
    // Hosting
    {
      ids: ['hosting'],
      run: async () => {
        let disk = 0;
        try {
          const s = fs.statfsSync(process.cwd());
          disk = s.bavail * s.bsize;
        } catch {
          /* not known on this system */
        }
        const low = [os.freemem() < 0.3 * 1024 ** 3 && 'memory', disk > 0 && disk < 3 * 1024 ** 3 && 'disk space'].filter(Boolean);
        return {
          id: 'hosting',
          status: 'LIVE',
          detail: `Running since ${new Date(Date.now() - process.uptime() * 1000).toLocaleString('en-PK', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Karachi' })}. Free: ${gb(os.freemem())} of ${gb(os.totalmem())} memory${disk ? `, ${gb(disk)} disk` : ''}`,
          account: `Node.js ${process.version}`,
          ownerAction: low.length ? `Very little ${low.join(' and ')} left: close other programs or make room.` : undefined,
        };
      },
    },
    {
      ids: ['cloudflare'],
      run: async () => {
        if (!d.storeHost) return { id: 'cloudflare', status: 'OFF', detail: 'No public address is set on this server' };
        const r = await fetch(`https://${d.storeHost}/api/health`, { signal: AbortSignal.timeout(12_000) });
        const cf = Boolean(r.headers.get('cf-ray'));
        return { id: 'cloudflare', status: r.ok && cf ? 'LIVE' : 'ERROR', detail: r.ok ? `The website opens from outside${cf ? ' through Cloudflare' : ', but not through Cloudflare'}` : `From outside the website answers HTTP ${r.status}`, account: d.storeHost };
      },
    },
    {
      ids: ['turnstile'],
      run: async () => {
        const site = env('TURNSTILE_SITE_KEY');
        const secret = env('TURNSTILE_SECRET_KEY');
        if (!site || !secret) return { id: 'turnstile', status: 'OFF', detail: 'Keys not set' };
        // A made-up answer: Cloudflare refuses the answer, but says so when the secret itself is wrong
        const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: new URLSearchParams({ secret, response: 'connection-test' }), signal: AbortSignal.timeout(12_000) });
        const codes: string[] = ((await r.json().catch(() => null)) as any)?.['error-codes'] || [];
        const bad = codes.some((c) => /secret/.test(c));
        return { id: 'turnstile', status: bad ? 'ERROR' : 'LIVE', detail: bad ? 'The secret is refused by Cloudflare' : 'Cloudflare accepts the key of the store', account: `Site key ${site.slice(0, 8)}…` };
      },
    },
    {
      ids: ['firebase'],
      run: async () => {
        await doc('settings').get();
        const x = d.database();
        const use = dbBudget.state();
        const answers = `The database answers${use.at ? `; ${Math.round(use.share * 100)} % of today's free limit is used` : ''}`;
        return {
          id: 'firebase',
          status: x.full ? 'ERROR' : 'LIVE',
          detail: x.full
            ? 'Daily free limit reached: the store works from its own copy until it starts again'
            : dbBudget.saving()
              ? `${answers}. Jobs that can wait are resting; sign-in, checkout and orders go on`
              : answers,
          account: x.project ? `Project ${x.project}` : '',
          usage: databaseUseLine() || undefined,
          ownerAction: use.noRight ? RIGHT_NEEDED : undefined,
        };
      },
    },
    {
      ids: ['github'],
      run: async () => {
        const repo = env('GITHUB_REPO');
        if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) return { id: 'github', status: 'OFF', detail: 'GITHUB_REPO is not set on this server' };
        const r = await fetch(`https://github.com/${repo}/actions/workflows/security.yml/badge.svg?branch=main`, { signal: AbortSignal.timeout(12_000) });
        const text = r.ok ? await r.text() : '';
        const good = /passing/i.test(text);
        return { id: 'github', status: good ? 'LIVE' : /failing/i.test(text) ? 'ERROR' : 'CONNECTED', detail: good ? 'The security checks of the newest version passed' : /failing/i.test(text) ? 'A check fails for the newest version' : 'No result of the checks right now', account: repo };
      },
    },
  ];
  const safely = async (c: (typeof checks)[number]): Promise<Found[]> => {
    try {
      const r = await c.run();
      return Array.isArray(r) ? r : [r];
    } catch (e: any) {
      return c.ids.map((id) => ({ id, status: 'ERROR', detail: /timeout|aborted/i.test(String(e?.name + e?.message)) ? 'No answer within 12 seconds' : short(e?.message) }));
    }
  };

  // ------------------------------------------------------------------ saving
  const LABEL: Record<string, string> = { LIVE: 'live', CONNECTED: 'connected', SANDBOX: 'sandbox', SWITCHED_OFF: 'switched off', PENDING_APPROVAL: 'waiting for approval', OFF: 'not connected', OWNER_ACTION: 'not connected', ERROR: 'ERROR', NOT_ELIGIBLE: 'not offered' };
  type Line = { at: string; by: string; text: string; id?: string };
  let queue: Promise<unknown> = Promise.resolve();
  /** One after the other, so that two changes at the same moment do not lose a line */
  const addHistory = (lines: Line[]) =>
    (queue = queue
      .then(async () => {
        const old = ((await doc('history').get()).data() as any)?.events || [];
        await doc('history').set({ events: [...lines, ...old].slice(0, HISTORY_MAX) });
      })
      .catch((e) => console.warn('[integrations] history:', e?.message)));
  const readSettings = async () => ((await doc('settings').get()).data() || {}) as Settings;
  /** Replaces only the named parts (an entry that was removed is really gone) */
  const saveSettings = (part: Partial<Settings>) => doc('settings').set(part, { mergeFields: Object.keys(part) });

  /** A found state with its name, the last time it was proven, and "switched off" over everything else */
  const finish = (r: Found, before: IntegrationResult | undefined, at: string, paused: boolean): IntegrationResult => {
    const p = platformById(r.id);
    const { proof, ...rest } = r;
    const off = p?.switch === 'store' && !isOn(r.id) && r.status !== 'OFF';
    const row: IntegrationResult = {
      ...rest,
      ...(off ? { status: 'SWITCHED_OFF' as const, detail: `Switched off by the owner. ${p!.switchNote}`, ownerAction: undefined } : {}),
      name: p?.name || r.id,
      group: p?.group || 'Other',
      checkedAt: at,
      okAt: !off && (r.status === 'LIVE' || proof) ? at : before?.okAt,
      paused: paused || undefined,
    };
    // Firestore refuses undefined fields
    for (const k of Object.keys(row) as (keyof IntegrationResult)[]) if (row[k] === undefined || row[k] === '') delete row[k];
    return row;
  };
  const changeLines = (rows: IntegrationResult[], prev: Record<string, IntegrationResult>, at: string, by: string): Line[] =>
    rows
      .filter((r) => prev[r.id] && LABEL[prev[r.id].status] !== LABEL[r.status])
      .map((r) => ({ at, by, id: r.id, text: `${r.name}: ${LABEL[prev[r.id].status] || prev[r.id].status} → ${LABEL[r.status]}${r.status === 'ERROR' ? ` (${short(r.detail, 120)})` : ''}` }));

  const runAll = async (by: string): Promise<IntegrationResult[]> => {
    const settings = await readSettings();
    const before = (await doc('latest').get()).data() as any;
    const prev: Record<string, IntegrationResult> = Object.fromEntries(((before?.results || []) as IntegrationResult[]).map((r) => [r.id, r]));
    const rounds = await Promise.all(checks.map(safely));
    // A platform that did not answer for a moment is not broken: what newly fails is checked once more a little
    // later, and only counts (with its e-mail) when it fails again
    const isNew = (r: Found) => r.status === 'ERROR' && Boolean(prev[r.id]) && prev[r.id].status !== 'ERROR';
    const again = rounds.map((found, i) => (found.some(isNew) ? i : -1)).filter((i) => i >= 0);
    const recovered: Found[] = [];
    const waitMs = by === 'automatic' ? RECHECK_AUTO_MS : RECHECK_ASKED_MS;
    if (again.length) {
      await new Promise((r) => setTimeout(r, waitMs));
      const second = await Promise.all(again.map((i) => safely(checks[i])));
      again.forEach((i, k) => {
        for (const r of rounds[i]) if (isNew(r) && second[k].find((s) => s.id === r.id)?.status !== 'ERROR') recovered.push(r);
        rounds[i] = second[k];
      });
    }
    const found = rounds.flat();
    const checkedAt = new Date().toISOString();
    const results = found.map((r) => finish(r, prev[r.id], checkedAt, Boolean(settings.paused?.[r.id])));
    const newlyBroken = results.filter((r) => !r.paused && r.status === 'ERROR' && prev[r.id] && prev[r.id].status !== 'ERROR');
    await doc('latest').set({ checkedAt, by, results });
    const lookedAgain: Line[] = recovered.map((r) => ({
      at: checkedAt,
      by,
      id: r.id,
      text: `${platformById(r.id)?.name || r.id}: no answer at first (${short(r.detail, 100)}), fine when checked again ${waitMs / 1000} s later`,
    }));
    await addHistory([{ at: checkedAt, by, text: `Checked ${results.length}: ${results.filter((r) => r.status === 'ERROR').length} error(s)` }, ...lookedAgain, ...changeLines(results, prev, checkedAt, by)]);

    // one e-mail per integration per day when something that worked stops working
    const sent: Record<string, string> = settings.alertedAt || {};
    const due = newlyBroken.filter((r) => ageHours(sent[r.id]) >= 24);
    if (due.length) {
      await d
        .alertOwner(`Integration problem: ${due.map((r) => r.name).join(', ')}`.slice(0, 150), [...due.map((r) => `${r.name}: ${r.detail}`), 'Open Admin → Integrations to check again.'])
        .catch((e) => console.warn('[integrations] alert:', e?.message));
      for (const r of due) sent[r.id] = checkedAt;
      await saveSettings({ alertedAt: sent });
    }
    lastRunAt = Date.now();
    return results;
  };
  const runOnce = (by: string) => {
    if (!running) running = runAll(by).finally(() => (running = null));
    return running;
  };
  /** Checks one platform now (and those that are read together with it) */
  const checkOne = async (id: string, by: string) => {
    const c = checks.find((x) => x.ids.includes(id));
    if (!c) return null;
    if (running) return (await running).find((r) => r.id === id) || null;
    const [settings, found] = await Promise.all([readSettings(), safely(c)]);
    const at = new Date().toISOString();
    const rows = await d.adminDb.runTransaction(async (tx) => {
      const latest = (await tx.get(doc('latest'))).data() as any;
      const old = (latest?.results || []) as IntegrationResult[];
      const prev: Record<string, IntegrationResult> = Object.fromEntries(old.map((r) => [r.id, r]));
      const next = found.map((r) => finish(r, prev[r.id], at, Boolean(settings.paused?.[r.id])));
      tx.set(doc('latest'), { checkedAt: latest?.checkedAt || at, by: latest?.by || by, results: [...old.filter((r) => !next.some((n) => n.id === r.id)), ...next] });
      return { next, lines: changeLines(next, prev, at, by) };
    });
    if (rows.lines.length) await addHistory(rows.lines);
    return rows.next.find((r) => r.id === id) || null;
  };

  // ------------------------------------------------------------------ what the page shows
  app.get('/api/admin/integrations', d.requireAdmin, async (req, res) => {
    try {
      const [latestDoc, historyDoc, settings] = await Promise.all([doc('latest').get(), doc('history').get(), readSettings()]);
      const latest = latestDoc.data() as any;
      const events: Line[] = (historyDoc.data() as any)?.events || [];
      const saved: Record<string, IntegrationResult> = Object.fromEntries(((latest?.results || []) as IntegrationResult[]).map((r) => [r.id, r]));
      const hub = d.hub();
      const api = hub?.ready() ? apiPlatformStates(hub) : null;
      const rows = PLATFORMS.map((p) => {
        const a = p.switch === 'api' ? api?.[p.id] : undefined;
        const s = saved[p.id];
        const off = p.switch === 'store' && !isOn(p.id);
        const base = a
          ? { status: a.status, detail: a.detail, account: a.account, okAt: a.okAt, lastSync: a.lastSync, usage: a.usage, ownerAction: a.ownerAction }
          : p.fixed
            ? { status: p.fixed.status, detail: p.fixed.detail, ownerAction: p.fixed.action, okAt: p.fixed.okAt }
            : p.switch === 'api'
              ? { status: 'ERROR' as const, detail: 'The store API has not started yet. Look again in a minute.' }
              : s
                ? { status: (s.status as string) === 'OWNER_ACTION' ? ('OFF' as const) : s.status, detail: s.detail, account: s.account, okAt: s.okAt, lastSync: s.lastSync, usage: s.usage, ownerAction: s.ownerAction }
                : { status: 'OFF' as const, detail: 'Not checked yet. Press "Test connection".' };
        const status: PlatformStatus = off && base.status !== 'OFF' ? 'SWITCHED_OFF' : base.status;
        const connected = p.switch === 'api' ? Boolean(a?.canSwitch) : off || !['OFF', 'NOT_ELIGIBLE'].includes(status);
        return {
          ...base,
          id: p.id,
          status,
          detail: off && base.status !== 'SWITCHED_OFF' ? `Switched off by the owner. ${p.switchNote}` : base.detail,
          checkedAt: a || p.fixed ? undefined : s?.checkedAt,
          connected,
          on: p.switch === 'api' ? Boolean(a?.on) : p.switch === 'courier' ? connected && status !== 'SWITCHED_OFF' : !off,
          canTest: Boolean(a ? a.canSwitch : checks.some((c) => c.ids.includes(p.id))),
          hadKey: a?.hadKey || false,
          missed: a?.missed || 0,
          hooks: a?.hooks || 0,
          alertsPaused: Boolean(settings.paused?.[p.id]),
          changedAt: settings.changed?.[p.id]?.at,
          note: settings.notes?.[p.id] || '',
          log: [...(a?.log || []), ...events.filter((e) => e.id === p.id).map((e) => ({ at: e.at, text: e.text }))].sort((x, y) => y.at.localeCompare(x.at)).slice(0, 8),
        };
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json({ checkedAt: latest?.checkedAt || '', by: latest?.by || '', rows, history: events.slice(0, 60), autoEveryHours: AUTO_EVERY_MS / HOUR, liveProducts: d.liveCount(), canChange: isOwner(req) });
    } catch (e: any) {
      console.warn('[integrations] page:', e?.message);
      res.status(500).json({ error: 'Could not read the integration status.' });
    }
  });

  app.post('/api/admin/integrations/check', d.requireAdmin, async (_req, res) => {
    if (Date.now() - lastRunAt < MIN_GAP_MS && !running) return res.status(429).json({ error: 'Checked less than 2 minutes ago. Please wait a moment.' });
    try {
      const results = await runOnce('admin');
      res.json({ ok: true, checkedAt: new Date().toISOString(), results });
    } catch (e: any) {
      console.warn('[integrations] check failed:', e?.message);
      res.status(500).json({ error: 'The check could not finish. Try again in a few minutes.' });
    }
  });

  // ------------------------------------------------------------------ actions
  let turn: Promise<unknown> = Promise.resolve();
  /** Changes run one after the other: two at the same moment would read the same settings and lose one of them */
  const inOrder = (job: () => Promise<unknown>) => {
    const mine = turn.then(job);
    turn = mine.catch(() => {});
    return mine;
  };
  /** The platform asked for, or an answer that says why not; a thrown error becomes a plain message */
  const action = (name: string, go: (p: Platform, req: express.Request, res: express.Response) => Promise<unknown>) => async (req: express.Request, res: express.Response) => {
    const p = platformById(String(req.body?.id || ''));
    if (!p) return res.status(400).json({ error: 'Unknown integration.' });
    try {
      await (name === 'test' || name === 'run' ? go(p, req, res) : inOrder(() => go(p, req, res)));
    } catch (e: any) {
      console.warn(`[integrations] ${name} ${p.id}:`, e?.message);
      if (!res.headersSent) res.status(503).json({ error: e?.name === 'CourierError' ? e.message : 'It was not saved because the database did not answer. Please try again.' });
    }
  };
  const changed = async (req: express.Request, p: Platform, act: string, text: string, part: Partial<Settings> = {}) => {
    if (Object.keys(part).length) await saveSettings(part);
    d.audit(who(req), act, `${p.name}: ${text}`);
    await addHistory([{ at: new Date().toISOString(), by: 'owner', id: p.id, text: `${p.name}: ${text}` }]);
  };
  const courierOf = (p: Platform) => p.id.replace('courier_', '').toUpperCase() as CourierId;
  const tooSoon = new Map<string, number>();
  /** Seconds still to wait; 0 = may go on (and the clock starts again) */
  const wait = (key: string, seconds: number) => {
    const left = Math.ceil(((tooSoon.get(key) || 0) + seconds * 1000 - Date.now()) / 1000);
    if (left > 0) return left;
    tooSoon.set(key, Date.now());
    return 0;
  };

  app.post('/api/admin/integrations/pause', d.requireAdmin, action('pause', async (p, req, res) => {
    const pause = req.body?.paused === true;
    const paused = { ...((await readSettings()).paused || {}) };
    if (pause) paused[p.id] = true;
    else delete paused[p.id];
    await saveSettings({ paused });
    await addHistory([{ at: new Date().toISOString(), by: isOwner(req) ? 'owner' : 'admin', id: p.id, text: `${p.name}: alerts ${pause ? 'paused' : 'resumed'}` }]);
    res.json({ ok: true, paused });
  }));

  app.post('/api/admin/integrations/test', d.requireAdmin, action('test', async (p, req, res) => {
    const left = wait(`test:${p.id}`, 10);
    if (left) return res.status(429).json({ error: `Tested a moment ago. Please wait ${left} seconds.` });
    if (p.switch === 'api') {
      // A test event reaches the other program, so only the owner sends it
      if (!isOwner(req)) return res.status(403).json({ error: 'Only the store owner can send a test event.' });
      const hub = d.hub();
      const keys = hub ? keysOfPlatform(hub, p.id).filter(keyLives) : [];
      if (!hub || !keys.length) return res.status(409).json({ error: 'It is not connected: there is no working key.' });
      const hooks = [...hub.webhooks.values()].filter((h) => h.status === 'ACTIVE' && keys.some((k) => k.id === h.keyId && !k.paused));
      const state = apiPlatformStates(hub)[p.id];
      if (!state.on) return res.status(409).json({ error: 'It is switched off. Switch it on first.' });
      if (!hooks.length) return res.json({ ok: Boolean(state.okAt), message: state.okAt ? `Its key was used without an error, last on ${new Date(state.okAt).toLocaleString('en-PK', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Karachi' })}. It asks the store by itself; there is no webhook to send a test event to.` : 'The key is ready, but the other program has not used it yet. Start it there once, then test again.' });
      const results = await Promise.all(hooks.map((h) => hub.testHook(h)));
      const bad = results.find((r) => !r.ok);
      d.audit(who(req), 'INTEGRATION_TEST', `${p.name}: test event to ${hooks.length} webhook(s), ${bad ? 'not taken' : 'taken'}`);
      return res.json({ ok: !bad, message: bad ? `The test event was not taken: ${bad.error}` : `The test event arrived (HTTP ${results[0].status}). Look for it in ${p.name}.` });
    }
    const row = await checkOne(p.id, isOwner(req) ? 'owner' : 'admin');
    if (!row) return res.status(409).json({ error: p.fixed?.detail || 'There is nothing to test here.' });
    res.json({ ok: !['ERROR', 'OFF'].includes(row.status), message: row.detail });
  }));

  app.post('/api/admin/integrations/run', d.requireAdmin, action('run', async (p, req, res) => {
    if (!['indexnow', 'resend'].includes(p.id)) return res.status(400).json({ error: 'There is nothing to run here.' });
    if (p.id === 'indexnow' && !isOn('indexnow')) return res.status(409).json({ error: 'It is switched off. Switch it on first.' });
    const left = wait(`run:${p.id}`, p.id === 'resend' ? 600 : 120);
    if (left) return res.status(429).json({ error: `Done a moment ago. Please wait ${left > 90 ? `${Math.ceil(left / 60)} minutes` : `${left} seconds`}.` });
    if (p.id === 'resend') {
      const ok = await d.testEmail();
      d.audit(who(req), 'INTEGRATION_RUN', `${p.name}: test e-mail to the owner ${ok ? 'sent' : 'NOT sent'}`);
      return res.status(ok ? 200 : 502).json(ok ? { ok, message: 'Sent to the owner. Look in the inbox (and in Spam).' } : { error: 'The e-mail was not sent. Press "Test connection" and look at the result.' });
    }
    const n = await d.reportToIndexNow();
    if (n === null) return res.status(409).json({ error: 'The products are still loading. Try again in a minute.' });
    const s = d.indexNow();
    await checkOne(p.id, 'admin');
    res.json({ ok: true, message: n ? `${n} page(s) reported to Bing: ${s.lastStatus}.` : 'Nothing has changed since the last report.' });
  }));

  app.post('/api/admin/integrations/note', d.requireSuperAdmin, action('note', async (p, req, res) => {
    const note = short(req.body?.note, 120);
    if (SECRET.test(note)) return res.status(400).json({ error: 'This looks like a key or a password. Write only which login is used, for example "Google login of the store".' });
    const notes = { ...((await readSettings()).notes || {}) };
    if (note) notes[p.id] = note;
    else delete notes[p.id];
    await changed(req, p, 'INTEGRATION_NOTE', note ? 'account note changed' : 'account note removed', { notes });
    res.json({ ok: true });
  }));

  app.post('/api/admin/integrations/switch', d.requireSuperAdmin, action('switch', async (p, req, res) => {
    const on = req.body?.on === true;
    if (p.switch === 'none') return res.status(400).json({ error: p.switchNote });
    const typed = String(req.body?.confirm || '').trim() === 'OFF';
    const hub = d.hub();
    let extra = '';
    if (p.switch === 'courier') {
      const s = await d.couriers().state(courierOf(p));
      if (!s.saved) return res.status(409).json({ error: 'It is not connected: save its API key in Orders → Couriers first.' });
      if (s.onTheWay) extra += ` ${s.onTheWay} parcel(s) are on the way and would not be followed any more.`;
      if (!s.others) extra += ' It is the only courier that is switched on.';
    }
    if (!on && p.careful && !typed) return res.status(409).json({ needsConfirm: true, error: `${p.switchNote}${extra} Type OFF to switch it off.` });

    if (p.switch === 'store') {
      const now = switchSettings();
      const off = on ? now.off.filter((x) => x !== p.id) : [...new Set([...now.off, p.id])];
      const settings = { off, changed: { ...((await readSettings()).changed || {}), [p.id]: { at: new Date().toISOString(), on } } };
      await changed(req, p, on ? 'INTEGRATION_ON' : 'INTEGRATION_OFF', on ? 'switched on' : 'switched off', settings);
      useSwitchSettings({ ...now, off });
      if (on) await checkOne(p.id, 'owner').catch(() => null);
    } else if (p.switch === 'courier') {
      await d.couriers().setEnabled(courierOf(p), on);
      await changed(req, p, on ? 'INTEGRATION_ON' : 'INTEGRATION_OFF', on ? 'switched on' : 'switched off');
      await checkOne(p.id, 'owner');
    } else {
      const keys = hub ? keysOfPlatform(hub, p.id).filter(keyLives) : [];
      if (!hub || !keys.length) return res.status(409).json({ error: 'It is not connected: press "Connect" to make a key first.' });
      await (on ? hub.resumeKeys(keys) : hub.pauseKeys(keys));
      await changed(req, p, on ? 'INTEGRATION_ON' : 'INTEGRATION_OFF', `switched ${on ? 'on' : 'off'} (${keys.length} key(s))`);
    }
    res.json({ ok: true, on });
  }));

  app.post('/api/admin/integrations/connect', d.requireSuperAdmin, action('connect', async (p, req, res) => {
    if (!p.idField || !EDITABLE_IDS.includes(p.id)) return res.status(400).json({ error: p.manage || 'This one is not connected with an ID.' });
    const value = validId(p.id, req.body?.value);
    if (!value) return res.status(400).json({ error: `This is not a ${p.idField.label}. It looks like ${p.idField.example}.` });
    if (KNOWN[p.id] && (await KNOWN[p.id](value)) === false) return res.status(400).json({ error: `${p.name} does not know the ID ${value}. Copy it again from the platform.` });
    const now = switchSettings();
    const ids = { ...now.ids, [p.id]: value };
    await changed(req, p, 'INTEGRATION_CONNECTED', `connected with ${value}`, { ids });
    useSwitchSettings({ ...now, ids });
    await checkOne(p.id, 'owner');
    res.json({ ok: true, message: `Connected with ${value}.` });
  }));

  app.post('/api/admin/integrations/disconnect', d.requireSuperAdmin, action('disconnect', async (p, req, res) => {
    const hub = d.hub();
    const keys = p.switch === 'api' && hub ? keysOfPlatform(hub, p.id).filter(keyLives) : [];
    if (p.switch !== 'api' && p.switch !== 'courier' && !p.idField) return res.status(400).json({ error: p.manage || p.switchNote });
    if (p.switch === 'courier') {
      const s = await d.couriers().state(courierOf(p));
      if (!s.saved) return res.status(409).json({ error: 'It is not connected.' });
      if (s.onTheWay) return res.status(409).json({ error: `${s.onTheWay} parcel(s) of this courier are still on the way. Wait until they have arrived, then disconnect.` });
    }
    if (p.switch === 'api' && !keys.length) return res.status(409).json({ error: 'It is not connected.' });
    if (String(req.body?.confirm || '').trim() !== 'DISCONNECT') {
      const what = p.switch === 'api' ? `${keys.length} key(s) stop for good; connecting again needs a new key.` : p.switch === 'courier' ? 'The saved API key is deleted; connecting again needs a key from the courier.' : 'The ID is removed and the store stops loading it.';
      return res.status(409).json({ needsConfirm: true, error: `${what} Type DISCONNECT to go on.` });
    }
    if (p.switch === 'api') {
      for (const k of keys) await hub!.dropKey(k);
      await changed(req, p, 'INTEGRATION_DISCONNECTED', `disconnected, ${keys.length} key(s) revoked`);
    } else if (p.switch === 'courier') {
      await d.couriers().disconnect(courierOf(p));
      await changed(req, p, 'INTEGRATION_DISCONNECTED', 'disconnected, the saved API key was deleted');
      await checkOne(p.id, 'owner');
    } else {
      const now = switchSettings();
      const ids = { ...now.ids, [p.id]: '' };
      await changed(req, p, 'INTEGRATION_DISCONNECTED', `disconnected (was ${publicId(p.id) || 'empty'})`, { ids });
      useSwitchSettings({ ...now, ids });
      await checkOne(p.id, 'owner');
    }
    res.json({ ok: true });
  }));

  app.post('/api/admin/integrations/missed', d.requireSuperAdmin, action('missed', async (p, req, res) => {
    const hub = d.hub();
    const keys = p.switch === 'api' && hub ? keysOfPlatform(hub, p.id).filter((k) => keyLives(k) && !k.paused) : [];
    const hooks = hub ? [...hub.webhooks.values()].filter((h) => h.status === 'ACTIVE' && keys.some((k) => k.id === h.keyId)) : [];
    if (!hub || !hooks.length) return res.status(409).json({ error: 'Switch it on first; then the missed events can be sent.' });
    const n = hooks.reduce((s, h) => s + hub.sendMissed(h), 0);
    if (n) await changed(req, p, 'INTEGRATION_MISSED_SENT', `${n} missed event(s) sent`);
    res.json({ ok: true, message: n ? `${n} missed event(s) are being sent now.` : 'Nothing was missed.' });
  }));

  // first check a few minutes after start (the catalog and the Google caches load first), then every 6 hours
  const first = setTimeout(() => runOnce('automatic').catch((e) => console.warn('[integrations]', e?.message)), 5 * 60_000);
  first.unref?.();
  const every = setInterval(() => !jobsMustWait() && runOnce('automatic').catch((e) => console.warn('[integrations]', e?.message)), AUTO_EVERY_MS);
  every.unref?.();
}
