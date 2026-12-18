import type express from 'express';
import fs from 'fs';
import path from 'path';
import dns from 'dns/promises';
import { ADAPTERS } from './couriers';
import { whatsappWebhookReady } from './whatsappWebhook';

// Admin → Integrations: one place that shows whether each outside service the store uses is really
// working, when it last synced, how many products it carries and what still needs the owner.
//   GET  /api/admin/integrations          last check, monitoring settings and history (owner/admins)
//   POST /api/admin/integrations/check    check everything again now (once per 2 minutes)
//   POST /api/admin/integrations/pause    pause / resume monitoring and alerts for one integration
// Every check is read-only: GET requests to the platform with the store's own keys, reading the
// store's own sync records (Search Console, Merchant Center, couriers, IndexNow) and DNS. Nothing
// is posted, booked, charged or sent. Keys stay on the server: the answer carries names, counts,
// dates and short messages only (no token, key, phone of a customer or address).
// A check also runs by itself every 6 hours. When an integration that was working stops working,
// the owner gets one e-mail (at most one per integration per day). These checks run inside this
// server: while the server is offline nothing is checked and no alert is sent.

type Handler = (req: express.Request, res: express.Response, next: express.NextFunction) => any;
export type IntegrationStatus = 'LIVE' | 'CONNECTED' | 'PENDING_APPROVAL' | 'OWNER_ACTION' | 'OFF' | 'ERROR' | 'NOT_ELIGIBLE';
export interface IntegrationResult {
  id: string;
  name: string;
  group: string;
  status: IntegrationStatus;
  detail: string;
  lastSync?: string;
  count?: number;
  ownerAction?: string;
  paused?: boolean;
}

export interface IntegrationDeps {
  adminDb: FirebaseFirestore.Firestore;
  requireAdmin: Handler;
  port: number;
  storeHost: string;
  distDir: string;
  liveCount: () => number;
  indexNow: () => { lastAt: string; lastCount: number; lastStatus: string };
  settings: () => any;
  alertOwner: (subject: string, lines: string[]) => Promise<void>;
  /** State of the store's own public API and its webhooks (server/apiHubAdmin.ts) */
  apiHub: () => { ok: boolean; used: boolean; api: string; lastSync: string; hookCount: number; hooksOk: boolean; hooks: string };
}

const env = (k: string) => String(process.env[k] || '').trim();

/** Public ids that the customer store loads (they are not secrets) */
export const publicIds = {
  tiktokPixel: () => (/^[A-Z0-9]{10,30}$/i.test(env('TIKTOK_PIXEL_ID')) ? env('TIKTOK_PIXEL_ID').toUpperCase() : ''),
  clarity: () => (/^[a-z0-9]{6,20}$/i.test(env('CLARITY_PROJECT_ID')) ? env('CLARITY_PROJECT_ID') : ''),
};

const GRAPH = 'https://graph.facebook.com/v21.0';
const HOUR = 3600_000;
const AUTO_EVERY_MS = 6 * HOUR;
const MIN_GAP_MS = 2 * 60_000;
const HISTORY_MAX = 80;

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

export function registerIntegrations(app: express.Express, d: IntegrationDeps) {
  const doc = (id: string) => d.adminDb.collection('integration_status').doc(id);
  let running: Promise<IntegrationResult[]> | null = null;
  let lastRunAt = 0;

  const indexHtml = () => {
    try {
      return fs.readFileSync(path.join(d.distDir, 'index.html'), 'utf-8');
    } catch {
      return '';
    }
  };

  // ------------------------------------------------------------------ individual checks
  const checks: Array<() => Promise<IntegrationResult | IntegrationResult[]>> = [
    // Google
    async () => {
      const g = (await d.adminDb.collection('seo_google').doc('gsc').get()).data() as any;
      const ok = g?.connected && ageHours(g?.fetchedAt) < 48;
      return {
        id: 'google_search_console',
        name: 'Google Search Console (API)',
        group: 'Google',
        status: ok ? 'LIVE' : g?.connected ? 'ERROR' : 'OFF',
        detail: g?.connected ? `Last 28 days: ${g?.totals?.clicks ?? 0} clicks, ${g?.totals?.impressions ?? 0} impressions` : short(g?.error || 'Not connected'),
        lastSync: g?.fetchedAt,
      };
    },
    async () => {
      const m = (await d.adminDb.collection('seo_google').doc('merchant').get()).data() as any;
      const c = m?.counts || {};
      const fresh = m?.connected && ageHours(m?.fetchedAt) < 48;
      const pendingReview = fresh && !c.approved && c.pending > 0;
      return {
        id: 'google_merchant_center',
        name: 'Google Merchant Center (Merchant API, free listings)',
        group: 'Google',
        status: !m?.connected ? 'OFF' : !fresh ? 'ERROR' : pendingReview ? 'PENDING_APPROVAL' : 'LIVE',
        detail: m?.connected ? `${c.total ?? 0} products at Google: ${c.approved ?? 0} approved, ${c.pending ?? 0} pending, ${c.disapproved ?? 0} not approved` : short(m?.error || 'Not connected'),
        lastSync: m?.fetchedAt,
        count: c.total,
        ownerAction: pendingReview ? 'Wait for Google\'s first review; replace main photos that have promotional text (Admin → SEO & Google → Merchant Center).' : undefined,
      };
    },
    async () => {
      try {
        const res = await fetch(`http://127.0.0.1:${d.port}/sitemap.xml`, { signal: AbortSignal.timeout(15_000) });
        const urls = ((await res.text()).match(/<loc>/g) || []).length;
        return { id: 'sitemap', name: 'Sitemap (sitemap.xml)', group: 'Google', status: res.ok && urls > 0 ? 'LIVE' : 'ERROR', detail: res.ok ? `${urls} page addresses` : `HTTP ${res.status}`, count: urls };
      } catch (e: any) {
        return { id: 'sitemap', name: 'Sitemap (sitemap.xml)', group: 'Google', status: 'ERROR', detail: short(e?.message) };
      }
    },
    async () => ({
      id: 'ga4',
      name: 'Google Analytics 4 (e-commerce events)',
      group: 'Google',
      status: /^G-[A-Z0-9]{4,15}$/i.test(env('GA4_MEASUREMENT_ID')) ? 'CONNECTED' : 'OFF',
      detail: /^G-/i.test(env('GA4_MEASUREMENT_ID')) ? 'Loads after the shopper\'s analytics consent; events: view, cart, checkout, purchase' : 'GA4_MEASUREMENT_ID is not set',
    }),
    async () => ({
      id: 'google_ads',
      name: 'Google Ads',
      group: 'Google',
      status: env('GOOGLE_ADS_CUSTOMER_ID') && env('GOOGLE_ADS_DEVELOPER_TOKEN') ? 'CONNECTED' : 'OWNER_ACTION',
      detail: env('GOOGLE_ADS_CUSTOMER_ID') ? 'Campaign statistics are read every 6 hours (no campaign is created here)' : 'No Google Ads account yet',
      ownerAction: env('GOOGLE_ADS_CUSTOMER_ID') ? undefined : 'Create a Google Ads account yourself (it asks for billing) and link it to Merchant Center and GA4.',
    }),
    // Bing / IndexNow
    async () => {
      const s = d.indexNow();
      const ok = /^HTTP 20[02]$/.test(s.lastStatus);
      return {
        id: 'indexnow',
        name: 'IndexNow (Bing, Yandex) + Bing Webmaster Tools',
        group: 'Search',
        status: !s.lastAt ? 'CONNECTED' : ok ? 'LIVE' : 'ERROR',
        detail: s.lastAt ? `Last report: ${s.lastCount} page(s), ${s.lastStatus}` : 'No product change reported since the server started',
        lastSync: s.lastAt || undefined,
      };
    },
    // Meta
    async () => {
      const token = env('META_PAGE_TOKEN');
      const id = env('META_PAGE_ID');
      if (!token || !id) return { id: 'facebook_page', name: 'Facebook Page + Instagram', group: 'Meta', status: 'OFF', detail: 'META_PAGE_ID / META_PAGE_TOKEN not set' };
      const r = await graph(`${encodeURIComponent(id)}?fields=name,fan_count,instagram_business_account{username}`, token);
      if (!r.ok) return { id: 'facebook_page', name: 'Facebook Page + Instagram', group: 'Meta', status: 'ERROR', detail: graphError(r.json, r.status) };
      const ig = r.json?.instagram_business_account?.username;
      return {
        id: 'facebook_page',
        name: 'Facebook Page + Instagram',
        group: 'Meta',
        status: 'LIVE',
        detail: `Page "${short(r.json?.name, 60)}" (${r.json?.fan_count ?? 0} followers); Instagram ${ig ? '@' + short(ig, 40) : 'not linked'}`,
      };
    },
    async () => {
      const token = env('WA_TOKEN');
      const id = env('WA_PHONE_ID');
      if (!token || !id) return { id: 'whatsapp', name: 'WhatsApp Business (Cloud API)', group: 'Meta', status: 'OFF', detail: 'WA_PHONE_ID / WA_TOKEN not set' };
      const r = await graph(`${encodeURIComponent(id)}?fields=verified_name,display_phone_number,quality_rating,code_verification_status`, token);
      if (!r.ok) return { id: 'whatsapp', name: 'WhatsApp Business (Cloud API)', group: 'Meta', status: 'ERROR', detail: graphError(r.json, r.status) };
      const test = /test number/i.test(String(r.json?.verified_name || '')) || /^\+1 555/.test(String(r.json?.display_phone_number || ''));
      return {
        id: 'whatsapp',
        name: 'WhatsApp Business (Cloud API)',
        group: 'Meta',
        status: test ? 'OWNER_ACTION' : 'LIVE',
        detail: `${short(r.json?.verified_name, 60)} ${short(r.json?.display_phone_number, 30)}, quality ${short(r.json?.quality_rating, 20) || '-'}`,
        ownerAction: test ? 'The API still uses Meta\'s test number: add the store\'s own WhatsApp number in WhatsApp Manager (the number must not be in use on the WhatsApp app).' : undefined,
      };
    },
    async () => {
      const pixel = env('META_PIXEL_ID');
      const token = env('META_CAPI_TOKEN') || env('META_ACCESS_TOKEN');
      if (!pixel) return { id: 'meta_pixel', name: 'Meta Pixel + Conversions API', group: 'Meta', status: 'OFF', detail: 'META_PIXEL_ID not set' };
      if (!token) return { id: 'meta_pixel', name: 'Meta Pixel + Conversions API', group: 'Meta', status: 'CONNECTED', detail: 'Browser Pixel only (no Conversions API token)' };
      const r = await graph('me?fields=id', token);
      return {
        id: 'meta_pixel',
        name: 'Meta Pixel + Conversions API',
        group: 'Meta',
        status: r.ok ? 'CONNECTED' : 'ERROR',
        detail: r.ok ? 'Pixel after marketing consent; Purchase also from the server with the same event id (counted once)' : `Conversions API token: ${graphError(r.json, r.status)}`,
      };
    },
    async () => {
      const html = indexHtml();
      const fb = /name="facebook-domain-verification"/.test(html);
      const pin = /name="p:domain_verify"/.test(html);
      return [
        { id: 'meta_domain', name: 'Meta domain verification', group: 'Meta', status: fb ? 'LIVE' : 'OFF', detail: fb ? 'Tag is on the home page' : 'Tag missing' },
        {
          id: 'pinterest_domain',
          name: 'Pinterest website claim',
          group: 'Social',
          status: pin ? 'CONNECTED' : 'OFF',
          detail: pin ? 'Tag is on the home page' : 'Tag missing',
          ownerAction: pin ? 'If Pinterest still shows "claim", press "Claim your website" in Pinterest → Settings → Claimed accounts.' : undefined,
        },
      ] as IntegrationResult[];
    },
    async () => ({
      id: 'meta_catalog',
      name: 'Meta Commerce Manager catalog',
      group: 'Meta',
      status: 'OWNER_ACTION',
      detail: 'Facebook / Instagram Shops are not offered for businesses in Pakistan; a catalog for catalog ads can use the product feed /feeds/products.xml',
      ownerAction: 'Only if you want catalog ads: in Commerce Manager add a data feed with the address /feeds/products.xml (scheduled daily).',
    }),
    async () => ({
      id: 'tiktok_pixel',
      name: 'TikTok Pixel',
      group: 'Social',
      status: publicIds.tiktokPixel() ? 'CONNECTED' : 'OWNER_ACTION',
      detail: publicIds.tiktokPixel() ? 'Loads after the shopper\'s marketing consent; ViewContent, AddToCart, InitiateCheckout, CompletePayment' : 'TIKTOK_PIXEL_ID is not set',
      ownerAction: publicIds.tiktokPixel() ? undefined : 'Sign in to TikTok Ads Manager, create a web Pixel (Events Manager) and give its id.',
    }),
    async () => ({
      id: 'clarity',
      name: 'Microsoft Clarity',
      group: 'Search',
      status: publicIds.clarity() ? 'CONNECTED' : 'OWNER_ACTION',
      detail: publicIds.clarity() ? 'Loads after the shopper\'s analytics consent' : 'CLARITY_PROJECT_ID is not set',
      ownerAction: publicIds.clarity() ? undefined : 'Sign in to clarity.microsoft.com, create a project for the store and give its project id.',
    }),
    // Couriers
    async () => {
      const cfg = (await d.adminDb.collection('courier_private').doc('config').get()).data() as any;
      const accounts = cfg?.accounts || {};
      const out: IntegrationResult[] = [];
      for (const id of Object.keys(ADAPTERS) as Array<keyof typeof ADAPTERS>) {
        const acc = accounts[id];
        const name = `Courier: ${id === 'POSTEX' ? 'PostEx' : id === 'LEOPARDS' ? 'Leopards' : 'Trax'}`;
        if (!acc?.enabled) {
          out.push({ id: `courier_${id.toLowerCase()}`, name, group: 'Couriers', status: 'OFF', detail: 'Not connected (Admin → Orders → Couriers)' });
          continue;
        }
        try {
          const t = await ADAPTERS[id].test(acc);
          out.push({ id: `courier_${id.toLowerCase()}`, name, group: 'Couriers', status: 'LIVE', detail: `${short(t.message, 140)} Last tracking sync: ${short(cfg?.lastSyncNote, 80)}`, lastSync: cfg?.lastSyncAt });
        } catch (e: any) {
          out.push({ id: `courier_${id.toLowerCase()}`, name, group: 'Couriers', status: 'ERROR', detail: short(e?.message), lastSync: cfg?.lastSyncAt });
        }
      }
      for (const [id, label] of [['tcs', 'TCS'], ['mnp', 'M&P']]) {
        out.push({
          id: `courier_${id}`,
          name: `Courier: ${label}`,
          group: 'Couriers',
          status: 'OWNER_ACTION',
          detail: 'No booking API connected (manual booking with a tracking number works)',
          ownerAction: `Only if you have a ${label} business account: ask ${label} for API access and documentation.`,
        });
      }
      return out;
    },
    // The store's own public API and webhooks; WhatsApp delivery reports
    async () => {
      const a = d.apiHub();
      return [
        { id: 'public_api', name: 'Store API (/api/v1)', group: 'Operations', status: !a.ok ? 'ERROR' : a.used ? 'LIVE' : 'CONNECTED', detail: a.api, lastSync: a.lastSync || undefined },
        { id: 'public_api_webhooks', name: 'Store webhooks (events to other systems)', group: 'Operations', status: !a.hooksOk ? 'ERROR' : a.hookCount ? 'LIVE' : 'OFF', detail: a.hooks || 'No webhook yet' },
      ] as IntegrationResult[];
    },
    async () => {
      const ready = whatsappWebhookReady();
      const w = ready ? ((await d.adminDb.collection('integration_status').doc('whatsapp_webhook').get()).data() as any) : null;
      const c = w?.counts || {};
      return {
        id: 'whatsapp_webhook',
        name: 'WhatsApp delivery reports (webhook)',
        group: 'Meta',
        status: !ready ? 'OWNER_ACTION' : w?.lastAt ? 'LIVE' : 'CONNECTED',
        detail: !ready ? 'Ready in the store, but off: WA_VERIFY_TOKEN and META_APP_SECRET are not set' : w?.lastAt ? `Since the last start: ${c.delivered || 0} delivered, ${c.read || 0} read, ${c.failed || 0} failed, ${c.received || 0} received` : 'Keys are set; Meta has not sent anything yet',
        lastSync: w?.lastAt,
        ownerAction: ready ? undefined : 'After the store has its own WhatsApp number: put the two values in .env and enter the address /api/webhooks/whatsapp in the Meta app (WhatsApp → Configuration).',
      };
    },
    // E-mail
    async () => {
      if (!env('RESEND_API_KEY')) return { id: 'resend', name: 'Resend (transactional e-mail)', group: 'Operations', status: 'OFF', detail: 'RESEND_API_KEY not set' };
      const from = env('EMAIL_FROM');
      const domain = (from.match(/@([a-z0-9.-]+)/i) || [])[1] || d.storeHost;
      let dkim = false;
      let spf = false;
      try {
        dkim = (await dns.resolveTxt(`resend._domainkey.${domain}`)).some((r) => r.join('').startsWith('p='));
      } catch {}
      try {
        spf = (await dns.resolveTxt(`send.${domain}`)).some((r) => r.join('').startsWith('v=spf1'));
      } catch {}
      return {
        id: 'resend',
        name: 'Resend (transactional e-mail)',
        group: 'Operations',
        status: dkim && spf ? 'LIVE' : 'ERROR',
        detail: `Sending domain ${short(domain, 60)}: DKIM ${dkim ? 'found' : 'missing'}, SPF ${spf ? 'found' : 'missing'} (key can only send, by design)`,
      };
    },
    // Payments (what the checkout offers)
    async () => {
      const s = d.settings() || {};
      const on = [s.codEnabled && 'Cash on delivery', s.bankAccountEnabled && 'Bank / Raast transfer', s.nayapayEnabled && 'NayaPay', s.sadapayEnabled && 'SadaPay', s.easypaisaEnabled && 'Easypaisa', s.jazzcashEnabled && 'JazzCash'].filter(Boolean);
      const cards = [env('TAZAPAY_API_KEY') && 'Tazapay', env('VERIFONE_MERCHANT_CODE') && 'Verifone', env('PAYONEER_MERCHANT_CODE') && 'Payoneer'].filter(Boolean);
      return [
        { id: 'payments_local', name: 'Payments: local methods', group: 'Payments', status: on.length ? 'LIVE' : 'OFF', detail: on.length ? `${on.join(', ')} (manual confirmation)` : 'No method switched on' },
        {
          id: 'payments_gateway',
          name: 'Payments: online gateway (cards / wallets)',
          group: 'Payments',
          status: cards.length ? 'CONNECTED' : 'OWNER_ACTION',
          detail: cards.length ? `${cards.join(', ')} keys set` : 'No gateway keys; JazzCash / Easypaisa merchant APIs are off (sandbox only)',
          ownerAction: cards.length ? undefined : 'A gateway needs a merchant account in your name (agreement and fees with the provider).',
        },
      ] as IntegrationResult[];
    },
    async () => ({
      id: 'turnstile',
      name: 'Cloudflare Turnstile (bot check)',
      group: 'Operations',
      status: env('TURNSTILE_SITE_KEY') && env('TURNSTILE_SECRET_KEY') ? 'CONNECTED' : 'OFF',
      detail: env('TURNSTILE_SECRET_KEY') ? 'Keys set' : 'Not set',
    }),
    async () => {
      try {
        const r = await fetch(`https://marketing.${d.storeHost}/`, { signal: AbortSignal.timeout(10_000), redirect: 'manual' });
        return { id: 'ai_marketing', name: 'AI Marketing app (social posting)', group: 'Social', status: r.status < 500 ? 'LIVE' : 'ERROR', detail: `marketing.${d.storeHost} answers HTTP ${r.status}` };
      } catch (e: any) {
        return { id: 'ai_marketing', name: 'AI Marketing app (social posting)', group: 'Social', status: 'ERROR', detail: short(e?.message) };
      }
    },
    async () => [
      { id: 'meta_shops', name: 'Facebook / Instagram Shops (checkout)', group: 'Social', status: 'NOT_ELIGIBLE', detail: 'Meta does not offer Shops for businesses based in Pakistan' },
      { id: 'pinterest_ads', name: 'Pinterest catalog / shopping ads', group: 'Social', status: 'NOT_ELIGIBLE', detail: 'Pinterest ads and catalogs are not available for Pakistan accounts' },
      { id: 'daraz', name: 'Daraz marketplace', group: 'Marketplaces', status: 'OWNER_ACTION', detail: 'Not connected', ownerAction: 'Needs a Daraz seller account and an approved Daraz Open Platform app.' },
      { id: 'shopify_woo', name: 'Shopify / WooCommerce', group: 'Marketplaces', status: 'OFF', detail: 'No direct link. Sellers import products with the CSV import in Seller Center; n8n or another program can link a shop through the public API' },
    ] as IntegrationResult[],
  ];

  // ------------------------------------------------------------------ run, save, alert
  const runAll = async (by: string): Promise<IntegrationResult[]> => {
    const settings = (await doc('settings').get()).data() as any;
    const paused: Record<string, boolean> = settings?.paused || {};
    const results: IntegrationResult[] = [];
    await Promise.all(
      checks.map(async (c) => {
        try {
          const r = await c();
          results.push(...(Array.isArray(r) ? r : [r]));
        } catch (e: any) {
          results.push({ id: `check_${results.length}`, name: 'Check', group: 'Other', status: 'ERROR', detail: short(e?.message) });
        }
      }),
    );
    for (const r of results) {
      if (paused[r.id]) r.paused = true;
      // Firestore refuses undefined fields
      for (const k of Object.keys(r) as (keyof IntegrationResult)[]) if (r[k] === undefined) delete r[k];
    }
    const order = ['Google', 'Search', 'Meta', 'Social', 'Couriers', 'Payments', 'Operations', 'Marketplaces', 'Other'];
    results.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group) || a.name.localeCompare(b.name));

    const before = (await doc('latest').get()).data() as any;
    const prev: Record<string, IntegrationResult> = Object.fromEntries(((before?.results || []) as IntegrationResult[]).map((r) => [r.id, r]));
    const checkedAt = new Date().toISOString();
    const changes = results.filter((r) => prev[r.id] && prev[r.id].status !== r.status);
    const newlyBroken = results.filter((r) => !r.paused && r.status === 'ERROR' && prev[r.id] && prev[r.id].status !== 'ERROR');
    await doc('latest').set({ checkedAt, by, results });
    const hist = await doc('history').get();
    const events = [
      { at: checkedAt, by, text: `Checked ${results.length}: ${results.filter((r) => r.status === 'ERROR').length} error(s)` },
      ...changes.map((r) => ({ at: checkedAt, by, text: `${r.name}: ${prev[r.id].status} → ${r.status}` })),
      ...(((hist.data() as any)?.events || []) as any[]),
    ].slice(0, HISTORY_MAX);
    await doc('history').set({ events });

    // one e-mail per integration per day when something that worked stops working
    if (newlyBroken.length) {
      const sent: Record<string, string> = settings?.alertedAt || {};
      const due = newlyBroken.filter((r) => ageHours(sent[r.id]) >= 24);
      if (due.length) {
        await d
          .alertOwner(
            `Integration problem: ${due.map((r) => r.name).join(', ')}`.slice(0, 150),
            [...due.map((r) => `${r.name}: ${r.detail}`), 'Open Admin → Integrations to check again.'],
          )
          .catch((e) => console.warn('[integrations] alert:', e?.message));
        for (const r of due) sent[r.id] = checkedAt;
        await doc('settings').set({ alertedAt: sent }, { merge: true });
      }
    }
    lastRunAt = Date.now();
    return results;
  };

  const runOnce = (by: string) => {
    if (!running) running = runAll(by).finally(() => (running = null));
    return running;
  };

  app.get('/api/admin/integrations', d.requireAdmin, async (_req, res) => {
    try {
      const [latest, history, settings] = await Promise.all([doc('latest').get(), doc('history').get(), doc('settings').get()]);
      res.json({
        latest: latest.data() || null,
        history: ((history.data() as any)?.events || []).slice(0, 40),
        paused: (settings.data() as any)?.paused || {},
        autoEveryHours: AUTO_EVERY_MS / HOUR,
        liveProducts: d.liveCount(),
      });
    } catch (e: any) {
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

  app.post('/api/admin/integrations/pause', d.requireAdmin, async (req, res) => {
    const id = String(req.body?.id || '');
    if (!/^[a-z0-9_]{2,40}$/.test(id)) return res.status(400).json({ error: 'Unknown integration.' });
    const pause = req.body?.paused === true;
    try {
      const settings = (await doc('settings').get()).data() as any;
      const paused: Record<string, boolean> = { ...(settings?.paused || {}) };
      if (pause) paused[id] = true;
      else delete paused[id];
      await doc('settings').set({ paused, alertedAt: settings?.alertedAt || {} });
      const hist = await doc('history').get();
      await doc('history').set({ events: [{ at: new Date().toISOString(), by: 'admin', text: `${id}: monitoring ${pause ? 'paused' : 'resumed'}` }, ...(((hist.data() as any)?.events || []) as any[])].slice(0, HISTORY_MAX) });
      res.json({ ok: true, paused });
    } catch (e: any) {
      console.warn('[integrations] pause failed:', e?.message);
      res.status(500).json({ error: 'Could not save. Please try again.' });
    }
  });

  // first check a few minutes after start (the catalog and the Google caches load first), then every 6 hours
  const first = setTimeout(() => runOnce('automatic').catch((e) => console.warn('[integrations]', e?.message)), 5 * 60_000);
  first.unref?.();
  const every = setInterval(() => runOnce('automatic').catch((e) => console.warn('[integrations]', e?.message)), AUTO_EVERY_MS);
  every.unref?.();
}
