// Admin → SEO: Google Search Console and Merchant Center data, read with the store's own service account
// (read-only access: "Restricted" user in Search Console, "Read-only" user in Merchant Center). Nothing
// is ever written to Google from here. Answers are cached in Firestore (seo_google/*) so the Google
// quotas are hardly touched: Search Console at most every 6 hours (or a manual refresh, once per 10
// minutes), Merchant Center every 6 hours (or a manual refresh). When Google refuses (no access, API off,
// project not registered) the exact reason is shown as NOT CONNECTED; numbers are never estimated.
// The service account key stays on the server; only the numbers go to the admin page.

import type express from 'express';
import crypto from 'node:crypto';
import { isOn } from './integrationSwitches';

type Deps = {
  adminDb: FirebaseFirestore.Firestore;
  requireAdmin: express.RequestHandler;
  credentials: { client_email?: string; private_key?: string } | null;
  storeHost: string;
  merchantId: string;
  liveProducts: () => any[];
  priceOf: (p: any) => number;
  feedExcluded: (p: any, forMeta: boolean) => string;
};

const GSC_SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly';
const MC_SCOPE = 'https://www.googleapis.com/auth/content';
const HOUR = 3600_000;

// ------------------------------------------------------------------ access token (service account JWT)

const b64url = (b: Buffer | string) => Buffer.from(b).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const tokens = new Map<string, { token: string; exp: number }>();
async function accessToken(creds: Deps['credentials'], scope: string): Promise<string> {
  if (!creds?.client_email || !creds.private_key) throw new GoogleError(0, 'No service account on the server (FIREBASE_SERVICE_ACCOUNT).');
  const hit = tokens.get(scope);
  if (hit && hit.exp > Date.now() + 60_000) return hit.token;
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(JSON.stringify({ iss: creds.client_email, scope, aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  const sig = b64url(crypto.createSign('RSA-SHA256').update(`${head}.${claims}`).sign(creds.private_key));
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${claims}.${sig}` }),
    signal: AbortSignal.timeout(20_000),
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) throw new GoogleError(res.status, `Google sign-in failed: ${String(data.error_description || data.error || res.status).slice(0, 160)}`);
  tokens.set(scope, { token: data.access_token, exp: Date.now() + Number(data.expires_in || 3600) * 1000 });
  return data.access_token;
}

class GoogleError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function call(creds: Deps['credentials'], scope: string, url: string, body?: unknown): Promise<any> {
  const token = await accessToken(creds, scope);
  const res = await fetch(url, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new GoogleError(res.status, String(data?.error?.message || `Google answered ${res.status}`).slice(0, 300));
  return data;
}

// what the admin should do for a refusal (shown next to NOT CONNECTED)
const fixFor = (err: any, kind: 'gsc' | 'mc') => {
  const m = String(err?.message || '');
  if (/not registered with the merchant account/i.test(m)) return 'The Google Cloud project is not registered with Merchant Center yet (one-time step by the account owner, see the help guide).';
  if (/has not been used|is disabled|API has not been/i.test(m)) return `Turn on the ${kind === 'gsc' ? 'Google Search Console API' : 'Merchant API'} in the Google Cloud project.`;
  if (/does not have access|permission|forbidden|sufficient/i.test(m) || err?.status === 403) return kind === 'gsc' ? 'Add the server service account as a Restricted user in Search Console.' : 'Add the server service account as a Read-only user in Merchant Center.';
  if (/quota|rate/i.test(m) || err?.status === 429) return 'Google quota reached for now; the last saved data is shown and it tries again later.';
  return '';
};

// ------------------------------------------------------------------ routes

export function registerGoogleDataRoutes(app: express.Express, d: Deps) {
  const { adminDb, requireAdmin } = d;
  const doc = (id: string) => adminDb.collection('seo_google').doc(id);
  const site = `sc-domain:${(d.storeHost || '').replace(/^www\./, '')}`;
  const day = (t: number) => new Date(t).toISOString().slice(0, 10);

  // ---------------------------------------------------------------- Search Console
  // Switched off in Admin → Integrations: Google is not asked, the saved numbers stay
  const savedOnly = async (id: string): Promise<any> => ({ connected: false, ...((await doc(id).get().catch(() => null))?.data() || {}), note: 'Switched off in Admin → Integrations; showing saved data.' });
  let gscRunning: Promise<any> | null = null;
  const fetchGsc = () =>
    !isOn('google_search_console') ? savedOnly('gsc') : (gscRunning ||= (async () => {
      const base = `https://searchconsole.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site)}`;
      // Search Console data is about 2-3 days behind; ask up to yesterday
      const end = day(Date.now() - 86400_000);
      const from = (n: number) => day(Date.now() - (n + 1) * 86400_000);
      const q = (body: any) => call(d.credentials, GSC_SCOPE, `${base}/searchAnalytics/query`, { dataState: 'final', ...body });
      try {
        const [total, prev, history, queries, pages, sitemaps] = await Promise.all([
          q({ startDate: from(28), endDate: end }),
          q({ startDate: from(56), endDate: from(29) }),
          q({ startDate: from(90), endDate: end, dimensions: ['date'], rowLimit: 100 }),
          q({ startDate: from(28), endDate: end, dimensions: ['query'], rowLimit: 25 }),
          q({ startDate: from(28), endDate: end, dimensions: ['page'], rowLimit: 25 }),
          call(d.credentials, GSC_SCOPE, `${base}/sitemaps`),
        ]);
        const sum = (r: any) => {
          const x = (r.rows || [])[0];
          return x ? { clicks: x.clicks || 0, impressions: x.impressions || 0, ctr: x.ctr || 0, position: x.position || 0 } : { clicks: 0, impressions: 0, ctr: 0, position: 0 };
        };
        const row = (x: any) => ({ key: String(x.keys?.[0] || ''), clicks: x.clicks || 0, impressions: x.impressions || 0, ctr: x.ctr || 0, position: x.position || 0 });
        const out = {
          connected: true,
          site,
          fetchedAt: new Date().toISOString(),
          range: { from: from(28), to: end },
          totals: sum(total),
          previous: sum(prev),
          history: (history.rows || []).map(row).map((r: any) => ({ date: r.key, clicks: r.clicks, impressions: r.impressions, ctr: r.ctr, position: r.position })),
          topQueries: (queries.rows || []).map(row),
          topPages: (pages.rows || []).map(row),
          sitemaps: (sitemaps.sitemap || []).map((s: any) => ({
            path: String(s.path || ''),
            lastSubmitted: String(s.lastSubmitted || ''),
            lastDownloaded: String(s.lastDownloaded || ''),
            pending: !!s.isPending,
            errors: Number(s.errors || 0),
            warnings: Number(s.warnings || 0),
            submitted: (s.contents || []).reduce((t: number, c: any) => t + Number(c.submitted || 0), 0),
          })),
          error: '',
        };
        await doc('gsc').set(out);
        return out;
      } catch (err: any) {
        const old = (await doc('gsc').get().catch(() => null))?.data() || null;
        const fail = { error: String(err?.message || err).slice(0, 300), fix: fixFor(err, 'gsc'), failedAt: new Date().toISOString() };
        await doc('gsc').set({ ...(old || { connected: false, site }), ...fail }, { merge: false }).catch(() => {});
        return { ...(old || { connected: false, site }), ...fail };
      }
    })().finally(() => (gscRunning = null)));

  app.get('/api/admin/seo/gsc', requireAdmin, async (_req, res) => {
    let x: any = (await doc('gsc').get().catch(() => null))?.data() || null;
    // stale (or never read): read again, at most every 6 hours
    if (!x || Date.now() - Date.parse(x.fetchedAt || x.failedAt || 0) > 6 * HOUR) x = await fetchGsc();
    res.json({ success: true, ...x });
  });
  app.post('/api/admin/seo/gsc/refresh', requireAdmin, async (_req, res) => {
    const x: any = (await doc('gsc').get().catch(() => null))?.data() || null;
    const last = Date.parse(x?.fetchedAt || x?.failedAt || 0) || 0;
    if (Date.now() - last < 10 * 60_000) return res.json({ success: true, ...x, note: 'Read less than 10 minutes ago; showing saved data.' });
    res.json({ success: true, ...(await fetchGsc()) });
  });

  // URL inspection (Google allows 2,000 a day; the store allows 30 a day)
  app.post('/api/admin/seo/gsc/inspect', requireAdmin, async (req, res) => {
    const raw = String(req.body?.url || '').trim().slice(0, 500);
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      return res.status(400).json({ error: 'Enter a full page address (https://…).' });
    }
    const host = (d.storeHost || '').replace(/^www\./, '');
    if (url.protocol !== 'https:' || url.hostname.replace(/^www\./, '') !== host) return res.status(400).json({ error: `Only pages of ${host} can be checked.` });
    const quotaRef = doc(`inspect-${day(Date.now())}`);
    const used = Number((await quotaRef.get().catch(() => null))?.data()?.count || 0);
    if (used >= 30) return res.status(429).json({ error: 'Daily limit of 30 page checks reached; try tomorrow.' });
    try {
      const r = await call(d.credentials, GSC_SCOPE, 'https://searchconsole.googleapis.com/v1/urlInspection/index:inspect', { inspectionUrl: url.toString(), siteUrl: site });
      await quotaRef.set({ count: used + 1 }, { merge: true });
      const i = r.inspectionResult?.indexStatusResult || {};
      res.json({
        success: true,
        url: url.toString(),
        verdict: String(i.verdict || 'UNKNOWN'),
        coverage: String(i.coverageState || ''),
        indexing: String(i.indexingState || ''),
        lastCrawl: String(i.lastCrawlTime || ''),
        crawledAs: String(i.crawledAs || ''),
        googleCanonical: String(i.googleCanonical || ''),
        userCanonical: String(i.userCanonical || ''),
        robots: String(i.robotsTxtState || ''),
        fetch: String(i.pageFetchState || ''),
        richResults: (r.inspectionResult?.richResultsResult?.detectedItems || []).map((x: any) => String(x.richResultType || '')),
        link: String(r.inspectionResult?.inspectionResultLink || ''),
        checksLeftToday: 30 - used - 1,
      });
    } catch (err: any) {
      res.status(502).json({ error: String(err?.message || err).slice(0, 300), fix: fixFor(err, 'gsc') });
    }
  });

  // ---------------------------------------------------------------- Merchant Center
  const mcBase = `https://merchantapi.googleapis.com`;
  const acct = `accounts/${d.merchantId}`;
  let mcRunning: Promise<any> | null = null;
  const fetchMerchant = (by: string) =>
    !isOn('google_merchant_center') ? savedOnly('merchant') : (mcRunning ||= (async () => {
      try {
        if (!d.merchantId) throw new GoogleError(0, 'MERCHANT_CENTER_ID is not set in the server settings.');
        const products: any[] = [];
        let page = '';
        // 250 per page; stops at 20 pages (5,000 products) so one run stays small
        for (let i = 0; i < 20; i++) {
          const r = await call(d.credentials, MC_SCOPE, `${mcBase}/products/v1/${acct}/products?pageSize=250${page ? `&pageToken=${encodeURIComponent(page)}` : ''}`);
          products.push(...(r.products || []));
          page = r.nextPageToken || '';
          if (!page) break;
        }
        const [sources, acctIssues] = await Promise.all([
          call(d.credentials, MC_SCOPE, `${mcBase}/datasources/v1/${acct}/dataSources`).catch((e) => ({ _error: e.message })),
          call(d.credentials, MC_SCOPE, `${mcBase}/accounts/v1/${acct}/issues?pageSize=50`).catch((e) => ({ _error: e.message })),
        ]);
        const uploads = await Promise.all(
          (sources.dataSources || []).slice(0, 5).map(async (s: any) => {
            const up = await call(d.credentials, MC_SCOPE, `${mcBase}/datasources/v1/${s.name}/fileUploads/latest`).catch(() => null);
            return {
              name: String(s.displayName || s.name || ''),
              input: String(s.input || ''),
              fetchUrl: String(s.fileInput?.fetchSettings?.fetchUri || ''),
              state: String(up?.processingState || 'UNKNOWN'),
              lastUpload: String(up?.uploadTime || ''),
              items: Number(up?.itemsTotal || 0),
              created: Number(up?.itemsCreated || 0),
              updated: Number(up?.itemsUpdated || 0),
              issues: (up?.issues || []).slice(0, 10).map((x: any) => ({ title: String(x.title || x.code || ''), count: Number(x.count || 0), severity: String(x.severity || '') })),
            };
          })
        );

        // status per product (Free listings = reporting context FREE_LISTINGS, Shopping ads = SHOPPING_ADS)
        const live = new Map(d.liveProducts().map((p) => [String(p.id), p]));
        const count = { approved: 0, disapproved: 0, pending: 0, total: products.length };
        const issues = new Map<string, { code: string; description: string; severity: string; attribute: string; count: number; examples: string[] }>();
        const mismatches: { id: string; name: string; field: string; google: string; store: string }[] = [];
        const notApproved: { id: string; name: string; reasons: string[] }[] = [];
        const notInStore: string[] = [];
        for (const g of products) {
          const st = g.productStatus || {};
          const dest = (st.destinationStatuses || []).filter((x: any) => /FREE_LISTINGS|SHOPPING_ADS/.test(String(x.reportingContext || '')));
          const any = (k: string) => dest.some((x: any) => (x[k] || []).length);
          const state = any('disapprovedCountries') ? 'disapproved' : any('pendingCountries') ? 'pending' : any('approvedCountries') ? 'approved' : 'pending';
          count[state as 'approved' | 'disapproved' | 'pending']++;
          const id = String(g.offerId || '');
          const reasons: string[] = [];
          for (const i of st.itemLevelIssues || []) {
            const key = `${i.code}|${i.attribute || ''}`;
            const it = issues.get(key) || { code: String(i.code || ''), description: String(i.description || i.code || ''), severity: String(i.severity || ''), attribute: String(i.attribute || ''), count: 0, examples: [] };
            it.count++;
            if (it.examples.length < 5) it.examples.push(id);
            issues.set(key, it);
            if (/DISAPPROVED/i.test(String(i.severity || ''))) reasons.push(String(i.description || i.code));
          }
          const a = g.productAttributes || g.attributes || {};
          if (state === 'disapproved') notApproved.push({ id, name: String(a.title || ''), reasons: [...new Set(reasons)] });
          // Google's copy vs the store now (the feed is fetched once a day, so a small lag is normal)
          const p = live.get(id);
          if (!p) {
            notInStore.push(id);
            continue;
          }
          const money = (x: any) => (x?.amountMicros ? Number(x.amountMicros) / 1e6 : 0);
          const gPrice = money(a.salePrice) || money(a.price);
          const sPrice = d.priceOf(p);
          if (gPrice && sPrice && Math.abs(gPrice - sPrice) >= 1) mismatches.push({ id, name: String(p.name || '').slice(0, 90), field: 'price', google: `PKR ${gPrice}`, store: `PKR ${Math.round(sPrice)}` });
          const gStock = /IN_STOCK|in stock/i.test(String(a.availability || ''));
          const sStock = Number(p.stock) > 0 || (Array.isArray(p.variants) && p.variants.some((v: any) => Number(v?.stock) > 0));
          if (a.availability && gStock !== sStock) mismatches.push({ id, name: String(p.name || '').slice(0, 90), field: 'availability', google: String(a.availability), store: sStock ? 'in stock' : 'out of stock' });
        }
        const inFeed = d.liveProducts().filter((p) => !d.feedExcluded(p, false)).length;
        const out = {
          connected: true,
          fetchedAt: new Date().toISOString(),
          by,
          counts: count,
          storeProductsInFeed: inFeed,
          issues: [...issues.values()].sort((a, b) => b.count - a.count).slice(0, 40),
          notApproved: notApproved.slice(0, 100),
          mismatches: mismatches.slice(0, 100),
          mismatchCount: mismatches.length,
          notInStore: notInStore.slice(0, 50),
          dataSources: uploads,
          dataSourcesError: String((sources as any)._error || ''),
          accountIssues: (acctIssues.accountIssues || []).map((x: any) => ({ title: String(x.title || ''), severity: String(x.severity || ''), detail: String(x.detail || '').slice(0, 300) })),
          accountIssuesError: String((acctIssues as any)._error || ''),
          error: '',
        };
        await doc('merchant').set(out);
        return out;
      } catch (err: any) {
        const old = (await doc('merchant').get().catch(() => null))?.data() || null;
        const fail = { error: String(err?.message || err).slice(0, 300), fix: fixFor(err, 'mc'), failedAt: new Date().toISOString() };
        await doc('merchant').set({ ...(old || { connected: false }), ...fail }).catch(() => {});
        return { ...(old || { connected: false }), ...fail };
      }
    })().finally(() => (mcRunning = null)));

  app.get('/api/admin/seo/merchant-api', requireAdmin, async (_req, res) => {
    let x: any = (await doc('merchant').get().catch(() => null))?.data() || null;
    if (!x) x = await fetchMerchant('first open');
    res.json({ success: true, merchantId: d.merchantId, ...x });
  });
  app.post('/api/admin/seo/merchant-api/refresh', requireAdmin, async (_req, res) => {
    const x: any = (await doc('merchant').get().catch(() => null))?.data() || null;
    if (Date.now() - (Date.parse(x?.fetchedAt || x?.failedAt || 0) || 0) < 5 * 60_000) return res.json({ success: true, merchantId: d.merchantId, ...x, note: 'Read less than 5 minutes ago; showing saved data.' });
    res.json({ success: true, merchantId: d.merchantId, ...(await fetchMerchant('manual refresh')) });
  });

  // light automatic sync: Merchant Center every 6 hours, Search Console once a day (first run 15 minutes
  // after start, so a restart does not hit Google at once)
  const tick = async () => {
    const mc: any = (await doc('merchant').get().catch(() => null))?.data() || null;
    if (!mc || Date.now() - (Date.parse(mc.fetchedAt || mc.failedAt || 0) || 0) > 6 * HOUR) await fetchMerchant('automatic');
    const g: any = (await doc('gsc').get().catch(() => null))?.data() || null;
    if (!g || Date.now() - (Date.parse(g.fetchedAt || g.failedAt || 0) || 0) > 24 * HOUR) await fetchGsc();
  };
  setTimeout(() => tick().catch(() => {}), 15 * 60_000).unref?.();
  setInterval(() => tick().catch(() => {}), HOUR).unref?.();

  return {
    status: async () => {
      const [g, m] = await Promise.all([doc('gsc').get().catch(() => null), doc('merchant').get().catch(() => null)]);
      return { gsc: g?.data() || null, merchant: m?.data() || null };
    },
  };
}
