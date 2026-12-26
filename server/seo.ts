// Admin → SEO: product / category SEO, keyword map, technical checks, Merchant feed status, reports
// and the daily SEO automation. Everything here is worked out from the store's own live data;
// a source the store is not connected to (Search Console, GA4 reports, Merchant Center API) is
// shown as NOT CONNECTED, never estimated.
//
// SEO text is kept in separate fields (seoTitle / seoDescription / seoKeywords on a product;
// seoTitle / seoDescription / seoIntro / seoFaq on a category): product names, descriptions,
// prices, pictures and stock are never changed here. A product's saved SEO text is used on its
// Google page only after it was saved from this dashboard (seoManual), so old seller/AI texts with
// long titles or old prices do not come back. Each SEO write also sets updatedAt: the store's catalog
// copy picks up changed products by updatedAt (and IndexNow reports the changed page to Bing).

import type express from 'express';
import crypto from 'node:crypto';
import http from 'node:http';
import { codForProduct } from '../src/services/codLimit';

type Deps = {
  // saved Search Console / Merchant Center reads (server/googleData.ts)
  googleStatus?: () => Promise<{ gsc: any; merchant: any }>;
  adminDb: FirebaseFirestore.Firestore;
  requireAdmin: express.RequestHandler;
  liveProducts: () => any[];
  categories: () => any[];
  settings: () => any;
  storeHost: string;
  port: number;
  catSlug: (s: unknown) => string;
  priceOf: (p: any) => number;
  seoTitleName: (p: any) => string;
  productSeoTitle: (p: any, store: string) => string;
  productSeoDescription: (p: any) => string;
  fitText: (s: string, max: number) => string;
  feedExcluded: (p: any, forMeta: boolean) => string;
  ga4Id: () => string;
  metaPixelId: () => string;
  indexNow: () => { lastAt: string; lastCount: number; lastStatus: string; key: string };
};

const PK_MS = 5 * 3600_000;
const pkDay = (t = Date.now()) => new Date(t + PK_MS).toISOString().slice(0, 10);
const clean = (s: unknown, max: number) =>
  String(s ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim()
    .slice(0, max);

// ---------------------------------------------------------------- product checks

/** Amounts named in a text ("PKR 2,430", "Rs 999") */
const amountsIn = (s: string) => [...s.matchAll(/(?:PKR|Rs\.?)\s*([\d,]+)/gi)].map((m) => Number(m[1].replace(/,/g, '')));

/** Feed title without words Google counts as promotion ("Top Quality", "Best Price", "Free Delivery").
 *  Only the feed copy changes; the product name stays as the seller wrote it. */
// A plain list (no pattern): a name part that is exactly one of these phrases is left out
const PROMO_PARTS = new Set([
  ...['top', 'premium', 'high', 'best', 'super', 'superior', 'excellent', 'good', 'a', 'a+', '1st', 'first', 'export'].map((w) => `${w} quality`),
  ...['price', 'seller', 'deal', 'offer'].map((w) => `best ${w}`),
  'sale', 'hot sale', 'mega sale', 'big sale',
  'free delivery', 'free shipping',
  'limited offer', 'limited stock', 'limited time',
  '100% original', '100% genuine',
  'cash on delivery', 'cod',
]);
const isPromoPart = (s: string) => PROMO_PARTS.has(s.toLowerCase().replace(/\s+/g, ' ').replace(/ ?% ?/g, '% ').trim());
export const feedTitle = (name: unknown): string => {
  const whole = String(name || '').replace(/\s+/g, ' ').trim();
  const kept = whole
    .split('|')
    .map((s) => s.trim())
    .filter((s, i) => s && (i === 0 || !isPromoPart(s)));
  const out = kept
    .join(' | ')
    .replace(/\b(?:top|premium|best|super)\s+quality\s*/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s|,-]+|[\s|,-]+$/g, '')
    .trim();
  return out || whole;
};

/** Feed title within Google's 150 characters, cut after a whole word (never in the middle of one) */
export const feedTitleShort = (name: unknown, max = 150): string => {
  const t = feedTitle(name);
  if (t.length <= max) return t;
  const cut = t.slice(0, max + 1);
  const at = cut.lastIndexOf(' ');
  const short = (at > max * 0.6 ? cut.slice(0, at) : t.slice(0, max)).replace(/[\s|,;:/&+-]+$/g, '').trim();
  return short || t.slice(0, max);
};

/** true when the product's "brand" field holds a seller's shop name or the store's name (not a brand) */
export const brandIsShop = (p: any, storeName = ''): boolean => {
  const norm = (s: unknown) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const b = norm(p?.brand);
  if (!b) return false;
  const shops = [p?.sellerName, p?.shopName, storeName, 'Anokha Shopping Hub'].map(norm).filter(Boolean);
  return shops.some((s) => s === b || s.startsWith(`${b} `) || b.startsWith(`${s} `));
};

export function productSeoCheck(p: any, d: Pick<Deps, 'priceOf' | 'productSeoTitle' | 'productSeoDescription' | 'feedExcluded'>, store: string) {
  const issues: string[] = [];
  let score = 0;
  const price = Math.round(d.priceOf(p));
  const title = d.productSeoTitle(p, store);
  const desc = d.productSeoDescription(p);
  const seoT = String(p.seoTitle || '');
  const seoD = String(p.seoDescription || '');
  const stale = amountsIn(seoD).some((a) => a && a !== price && a !== Math.round(Number(p.compareAtPrice) || 0));
  if (title.length <= 65) score += 15;
  else issues.push(`Google title ${title.length} characters (over 65)`);
  if (desc.length >= 70 && desc.length <= 160) score += 15;
  else issues.push(`Google description ${desc.length} characters`);
  if (stale) issues.push('Saved SEO description names an old price');
  if (String(p.seoKeywords || '').trim()) score += 5;
  else issues.push('No SEO keywords');
  const textLen = clean(p.description || p.shortDescription, 20000).length;
  if (textLen >= 300) score += 15;
  else issues.push(`Description short (${textLen} characters)`);
  const images = new Set([p.primaryImage, ...(Array.isArray(p.images) ? p.images : [])].filter(Boolean)).size;
  if (images >= 3) score += 15;
  else if (images === 2) (score += 8), issues.push('Only 2 pictures (3+ recommended)');
  else issues.push(images ? 'Only 1 picture' : 'No picture');
  // same rule as the product feed (server.ts realBrand): a shop or store name is not a brand
  const brand = String(p.brand || '').trim();
  const isShop = brandIsShop(p, store);
  if (brand && !isShop) score += 10;
  else issues.push(brand ? 'Brand is the shop name (Google gets no brand; add the real brand only if the product has one)' : 'No brand (fine for unbranded items)');
  if (p.category) score += 5;
  else issues.push('No category');
  if (p.videoUrl) score += 5;
  const excluded = d.feedExcluded(p, false);
  if (!excluded) score += 10;
  else issues.push(`Not in Google feed: ${excluded}`);
  const img = String(p.primaryImage || '');
  if (img && !/^https?:\/\//i.test(img)) score += 5;
  else if (img) {
    try {
      const h = new URL(img).hostname;
      if (/firebasestorage|googleapis|anokhashopinghub/i.test(h)) score += 5;
      else issues.push(`Picture hot-linked from ${h}`);
    } catch {}
  }
  if (seoT && seoT.length > 70 && p.seoManual) issues.push('Saved SEO title over 70 characters');
  return { score: Math.min(100, score), issues, title, description: desc, staleSeo: stale };
}

/** Rule-based suggestion (no AI cost): short name + price + delivery terms */
export const suggestProductSeo = (p: any, d: Pick<Deps, 'seoTitleName' | 'priceOf' | 'fitText' | 'settings'>) => {
  const short = d.seoTitleName(p);
  const price = Math.round(d.priceOf(p));
  const summary = clean(p.shortDescription || p.description, 400);
  const words = [
    `${short} price in Pakistan`,
    `buy ${short} online`,
    p.category ? `${String(p.category).toLowerCase()} online Pakistan` : '',
    p.brand && !brandIsShop(p) ? `${p.brand} ${String(p.category || '').toLowerCase()}`.trim() : '',
  ].filter(Boolean);
  // the name is shortened at a word so " Price in Pakistan" always fits in 65 characters
  // (the part after the last " - " tells look-alike products apart, so the start is cut, not that part)
  const room = 65 - ' Price in Pakistan'.length;
  const cutWords = (s: string, n: number) => (s.length <= n ? s : s.slice(0, n + 1).replace(/\s+\S*$/, '').replace(/[\s,.\-–|&(]+$/, ''));
  const dash = short.lastIndexOf(' - ');
  const tail = dash > 0 ? short.slice(dash + 3) : '';
  const head = short.length <= room ? short : tail && tail.length < room - 12 ? `${cutWords(short.slice(0, dash), room - tail.length - 3)} - ${tail}` : cutWords(short, room);
  return {
    seoTitle: `${head} Price in Pakistan`,
    seoDescription: d.fitText(`${short} price in Pakistan: PKR ${price.toLocaleString('en-PK')}. ${codForProduct(p, price, d.settings()) ? 'Cash on Delivery' : 'Delivery across Pakistan'}, 7-day returns. ${summary}`, 158),
    seoKeywords: words.join(', ').toLowerCase().slice(0, 390),
  };
};

// ---------------------------------------------------------------- categories

const catDraft = (name: string, items: any[], d: Pick<Deps, 'priceOf'>) => {
  const prices = items.map(d.priceOf).filter((n) => n > 0).sort((a, b) => a - b);
  const pk = (n: number) => `PKR ${Math.round(n).toLocaleString('en-PK')}`;
  const min = prices[0] || 0, max = prices[prices.length - 1] || 0, med = prices[Math.floor(prices.length / 2)] || 0;
  const lower = name.toLowerCase();
  return {
    seoTitle: `${name} Price in Pakistan – ${items.length} products from ${pk(min)}`,
    seoDescription: `Shop ${items.length} ${lower} in Pakistan from ${pk(min)} to ${pk(max)}. Cash on Delivery, 7-day returns, delivery across Pakistan.`,
    seoIntro: `Anokha Shopping Hub has ${items.length} ${lower} products from trusted Pakistani sellers, priced from ${pk(min)} to ${pk(max)} (most around ${pk(med)}). Pay with Cash on Delivery or online, get delivery anywhere in Pakistan and return within 7 days if the item is not as described.`,
    seoFaq: [
      { q: `What is the price of ${lower} in Pakistan?`, a: `On Anokha Shopping Hub, ${lower} start at ${pk(min)}; most cost around ${pk(med)} and the highest price is ${pk(max)}. Each product page shows its live price.` },
      { q: `Can I pay cash on delivery for ${lower}?`, a: 'Yes. Physical products can be paid in cash when the courier delivers them anywhere in Pakistan.' },
      { q: `Can I return ${lower} I bought online?`, a: 'Yes, within 7 days if the item is damaged, wrong or not as described. See the Refund Policy page for the steps.' },
    ],
    min,
    max,
  };
};

// ---------------------------------------------------------------- technical audit

const selfGet = (port: number, host: string, path: string) =>
  new Promise<{ status: number; body: string; headers: http.IncomingHttpHeaders }>((resolve) => {
    const req = http.request(
      { host: '127.0.0.1', port, path, method: 'GET', headers: { Host: host, 'User-Agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)', 'X-Forwarded-Proto': 'https' } },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (c) => body.length < 2e6 && (body += c));
        res.on('end', () => resolve({ status: res.statusCode || 0, body, headers: res.headers }));
      }
    );
    req.on('error', () => resolve({ status: 0, body: '', headers: {} }));
    req.setTimeout(20000, () => req.destroy());
    req.end();
  });

export function registerSeoRoutes(app: express.Express, d: Deps) {
  const { adminDb, requireAdmin } = d;
  const store = () => String(d.settings()?.storeName || 'Anokha Shopping Hub');
  const settingsRef = adminDb.collection('seo_settings').doc('main');
  const auditsCol = adminDb.collection('seo_audits');
  const audit = (req: any, action: string, details: string) => {
    const id = `log-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    adminDb
      .collection('audit_logs')
      .doc(id)
      .set({ id, actorUid: String(req.user?.uid || 'system'), actorName: String(req.user?.email || 'SEO automation').slice(0, 110), action, resource: 'SEO', details: details.slice(0, 480), createdAt: new Date().toISOString() })
      .catch(() => {});
  };
  const getSettings = async () => {
    const s = (await settingsRef.get().catch(() => null))?.data() || {};
    const out = {
      dailyAudit: s.dailyAudit !== false,
      autoFillNew: s.autoFillNew === true,
      customKeywords: Array.isArray(s.customKeywords) ? s.customKeywords : [],
      lastAutoRun: s.lastAutoRun || '',
      lastAutoError: s.lastAutoError || '',
      lastAutoFill: s.lastAutoFill || '',
      // when "fill new products" was switched on: products created since then are all filled, however long
      // the server was down (no fixed 3-day window)
      autoFillSince: String(s.autoFillSince || ''),
      // product id → failed tries; after 3 the product is skipped and shown as an error
      autoFillFailures: s.autoFillFailures && typeof s.autoFillFailures === 'object' ? (s.autoFillFailures as Record<string, number>) : {},
      waitingForFill: 0,
      gaveUp: 0,
    };
    // products still waiting for the fill, and those given up after 3 failed tries (shown in Admin)
    out.waitingForFill = out.autoFillNew ? fillQueue(out).length : 0;
    out.gaveUp = Object.values(out.autoFillFailures).filter((n) => n >= FILL_MAX_TRIES).length;
    return out;
  };

  const checks = () => d.liveProducts().map((p) => ({ p, c: productSeoCheck(p, d, store()) }));

  // Technical audit: own pages as Google reads them + the catalog checks. Saved per day.
  let running: Promise<any> | null = null;
  const runAudit = async (by: string) => {
    if (running) return running;
    running = (async () => {
      const host = d.storeHost || 'localhost';
      const started = Date.now();
      const robots = await selfGet(d.port, host, '/robots.txt');
      const sm = await selfGet(d.port, host, '/sitemap.xml');
      const locs = [...sm.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, '&'));
      // a sample of pages (home, every category, policies, up to 40 products) — light on the server
      const prodLocs = locs.filter((u) => /\/p\//.test(u));
      const sample = [...locs.filter((u) => !/\/p\//.test(u)), ...prodLocs.filter((_, i) => i % Math.max(1, Math.floor(prodLocs.length / 40)) === 0).slice(0, 40)];
      const pages: any[] = [];
      for (const u of sample) {
        let path = '/';
        try {
          const x = new URL(u);
          path = x.pathname + x.search;
        } catch {}
        const r = await selfGet(d.port, host, path);
        const b = r.body;
        const ld = [...b.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => {
          try {
            JSON.parse(m[1]);
            return true;
          } catch {
            return false;
          }
        });
        const canonical = (b.match(/<link rel="canonical" href="([^"]*)"/) || [])[1] || '';
        pages.push({
          path,
          status: r.status,
          title: ((b.match(/<title>([^<]*)<\/title>/) || [])[1] || '').slice(0, 160),
          hasDescription: /<meta\s+name="description"/.test(b),
          canonicalOk: !!canonical && canonical.replace(/&amp;/g, '&').replace(/\/$/, '').endsWith(path.replace(/\/$/, '')),
          noindex: /<meta name="robots" content="[^"]*noindex/i.test(b) || /noindex/i.test(String(r.headers['x-robots-tag'] || '')),
          ldValid: ld.every(Boolean),
          ldCount: ld.length,
        });
      }
      const all = checks();
      const titles = new Map<string, number>();
      for (const { c } of all) titles.set(c.title, (titles.get(c.title) || 0) + 1);
      const descs = new Map<string, number>();
      for (const { c } of all) descs.set(c.description, (descs.get(c.description) || 0) + 1);
      const summary = {
        day: pkDay(),
        at: new Date().toISOString(),
        by,
        ms: Date.now() - started,
        robotsOk: robots.status === 200 && /sitemap:/i.test(robots.body),
        sitemapStatus: sm.status,
        sitemapUrls: locs.length,
        liveProducts: all.length,
        sampled: pages.length,
        non200: pages.filter((p) => p.status !== 200).map((p) => `${p.path} (${p.status})`).slice(0, 30),
        noindex: pages.filter((p) => p.noindex).map((p) => p.path).slice(0, 30),
        canonicalProblems: pages.filter((p) => p.status === 200 && !p.canonicalOk).map((p) => p.path).slice(0, 30),
        missingDescription: pages.filter((p) => p.status === 200 && !p.hasDescription).map((p) => p.path).slice(0, 30),
        invalidStructuredData: pages.filter((p) => !p.ldValid).map((p) => p.path).slice(0, 30),
        productsNotInSitemap: all.filter(({ p }) => !locs.some((u) => u.endsWith(`/p/${encodeURIComponent(p.id)}`))).map(({ p }) => p.id).slice(0, 50),
        duplicateTitles: [...titles.entries()].filter(([, n]) => n > 1).map(([t, n]) => `${t} (${n})`).slice(0, 30),
        duplicateDescriptions: [...descs.entries()].filter(([, n]) => n > 1).map(([t, n]) => `${t.slice(0, 90)} (${n})`).slice(0, 30),
        avgScore: all.length ? Math.round(all.reduce((s, x) => s + x.c.score, 0) / all.length) : 0,
        productsUnder60: all.filter((x) => x.c.score < 60).length,
        staleSeoText: all.filter((x) => x.c.staleSeo).length,
        singleImage: all.filter((x) => x.c.issues.some((i) => /Only 1 picture|No picture/.test(i))).length,
        brandIsShop: all.filter((x) => x.c.issues.some((i) => /Brand is the shop name|No brand/.test(i))).length,
        notInGoogleFeed: all.filter((x) => x.c.issues.some((i) => /^Not in Google feed/.test(i))).length,
        hotlinkedPictures: all.filter((x) => x.c.issues.some((i) => /hot-linked/.test(i))).length,
        indexNow: d.indexNow(),
      };
      await auditsCol.doc(summary.day).set({ ...summary, pages: pages.slice(0, 80) }).catch(() => {});
      return summary;
    })().finally(() => (running = null));
    return running;
  };

  // New products: empty SEO fields can be filled with the rule-based text (only when the owner turned
  // it on; never overwrites text that is there)
  // Waiting products: created since the fill was switched on (at least the last 3 days), SEO text still
  // empty, not saved by an admin, not given up after 3 failed tries. Oldest first, so nothing is starved.
  const FILL_BATCH = 50;
  const FILL_MAX_TRIES = 3;
  const fillQueue = (s: { autoFillSince: string; autoFillFailures: Record<string, number> }) => {
    const since = Math.min(Date.parse(s.autoFillSince) || Infinity, Date.now() - 3 * 86400_000);
    return d
      .liveProducts()
      // a product whose SEO an admin saved (seoManual) is never touched
      .filter((p) => !p.seoManual && Date.parse(p.createdAt || '') > since && (!String(p.seoTitle || '').trim() || !String(p.seoDescription || '').trim()))
      .filter((p) => (s.autoFillFailures[String(p.id)] || 0) < FILL_MAX_TRIES)
      .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
  };
  const autoFill = async () => {
    const s = await getSettings();
    if (!s.autoFillNew) return 0;
    // first run after switching on: remember the moment, so later downtime cannot hide products
    if (!s.autoFillSince) await settingsRef.set({ autoFillSince: new Date(Date.now() - 3 * 86400_000).toISOString() }, { merge: true });
    const todo = fillQueue(s).slice(0, FILL_BATCH);
    const failures = { ...s.autoFillFailures };
    const done: string[] = [];
    const failed: string[] = [];
    for (const p of todo) {
      const id = String(p.id);
      try {
        const sug = suggestProductSeo(p, d);
        const patch: any = { seoUpdatedAt: new Date().toISOString(), updatedAt: new Date().toISOString(), seoUpdatedBy: 'automation' };
        if (!String(p.seoTitle || '').trim()) patch.seoTitle = sug.seoTitle;
        if (!String(p.seoDescription || '').trim()) patch.seoDescription = sug.seoDescription;
        if (!String(p.seoKeywords || '').trim()) patch.seoKeywords = sug.seoKeywords;
        await adminDb.collection('products').doc(id).set(patch, { merge: true });
        delete failures[id];
        done.push(id);
      } catch (err: any) {
        // one bad product does not stop the others; it is tried again next run (at most 3 times)
        failures[id] = (failures[id] || 0) + 1;
        failed.push(`${id}: ${String(err?.message || err).slice(0, 80)}`);
      }
    }
    // keep the failure list small: only products that are still waiting
    const live = new Set(d.liveProducts().map((p) => String(p.id)));
    for (const id of Object.keys(failures)) if (!live.has(id)) delete failures[id];
    const patch: any = { autoFillFailures: failures };
    if (done.length) patch.lastAutoFill = `${new Date().toISOString()} · ${done.length} product(s)`;
    if (failed.length) patch.lastAutoError = `${new Date().toISOString()} · fill failed for ${failed.length}: ${failed.slice(0, 3).join('; ')}`.slice(0, 300);
    // mergeFields: the failure map is replaced whole (plain merge would keep ids that were removed)
    await settingsRef.set(patch, { mergeFields: Object.keys(patch) });
    if (done.length) audit({}, 'SEO_AUTOFILL', `${done.length} new product(s): ${done.slice(0, 10).join(', ')}${done.length > 10 ? '…' : ''}`);
    if (failed.length) audit({}, 'SEO_AUTOFILL_FAILED', failed.slice(0, 5).join('; '));
    // more waiting than one batch: catch up in an hour instead of waiting a whole day
    if (fillQueue({ ...s, autoFillFailures: failures }).length > 0 && todo.length === FILL_BATCH) {
      setTimeout(() => autoFill().catch(() => {}), 60 * 60_000).unref?.();
    }
    return done.length;
  };

  // Daily at about 03:00 Pakistan time; one retry after 30 minutes when it fails
  const daily = async (attempt = 1) => {
    try {
      const s = await getSettings();
      // the fill runs on its own: a failed or paused audit does not stop new products being filled
      const filled = await autoFill().catch(async (err: any) => {
        await settingsRef.set({ lastAutoError: `${new Date().toISOString()} · fill: ${String(err?.message || err).slice(0, 200)}` }, { merge: true }).catch(() => {});
        return 0;
      });
      if (!s.dailyAudit) {
        await settingsRef.set({ lastAutoRun: new Date().toISOString(), lastAutoFilled: filled }, { merge: true });
        return;
      }
      const r = await runAudit('daily automation');
      await settingsRef.set({ lastAutoRun: r.at, lastAutoError: '', lastAutoFilled: filled }, { merge: true });
      console.log(`[seo] daily check: ${r.sampled} pages, average product score ${r.avgScore}, ${filled} new product(s) filled`);
    } catch (err: any) {
      console.warn('[seo] daily check failed, attempt', attempt, String(err?.message || err));
      await settingsRef.set({ lastAutoError: `${new Date().toISOString()} · ${String(err?.message || err).slice(0, 200)}` }, { merge: true }).catch(() => {});
      if (attempt < 2) setTimeout(() => daily(attempt + 1), 30 * 60_000).unref?.();
    }
  };
  {
    let lastDay = '';
    // Catch-up after a restart: when today's 03:00 run was missed (server down or restarted), it runs
    // a few minutes after start instead of waiting for tomorrow
    setTimeout(async () => {
      try {
        const s = await getSettings();
        const day = pkDay();
        const h = new Date(Date.now() + PK_MS).getUTCHours();
        const lastRunDay = s.lastAutoRun ? new Date(Date.parse(s.lastAutoRun) + PK_MS).toISOString().slice(0, 10) : '';
        if (h >= 3 && lastRunDay !== day && (s.dailyAudit || s.autoFillNew)) {
          lastDay = day;
          daily();
        }
      } catch {
        /* the hourly check below still runs */
      }
    }, 5 * 60_000).unref?.();
    setInterval(() => {
      const h = new Date(Date.now() + PK_MS).getUTCHours();
      const day = pkDay();
      if (h === 3 && day !== lastDay) {
        lastDay = day;
        daily();
      }
    }, 10 * 60_000).unref?.();
  }

  // ------------------------------------------------------------ routes (all admin only)

  app.get('/api/admin/seo/overview', requireAdmin, async (_req, res) => {
    const all = checks();
    const s = await getSettings();
    const last = (await auditsCol.orderBy('day', 'desc').limit(1).get().catch(() => null))?.docs[0]?.data() || null;
    const g = d.googleStatus ? await d.googleStatus().catch(() => ({ gsc: null, merchant: null })) : { gsc: null, merchant: null };
    // a Google source counts as connected only when its last read worked (no estimate otherwise)
    const link = (x: any, okText: string, offText: string) =>
      x?.connected && !x.error ? { status: 'CONNECTED', detail: `${okText} Last read ${String(x.fetchedAt || '').slice(0, 16).replace('T', ' ')} UTC.` } : { status: 'NOT CONNECTED', detail: x?.error ? `${x.error}${x.fix ? ` → ${x.fix}` : ''}` : offText };
    const buckets = { good: 0, fair: 0, poor: 0 };
    for (const x of all) x.c.score >= 80 ? buckets.good++ : x.c.score >= 60 ? buckets.fair++ : buckets.poor++;
    const ga = d.ga4Id();
    res.json({
      success: true,
      products: all.length,
      avgScore: all.length ? Math.round(all.reduce((t, x) => t + x.c.score, 0) / all.length) : 0,
      buckets,
      topIssues: Object.entries(
        all.flatMap((x) => x.c.issues.map((i) => i.replace(/\d+ characters?/g, 'N characters').replace(/hot-linked from .*/, 'hot-linked from another website').replace(/Not in Google feed: .*/, 'Not in Google feed')))
          .reduce((m: Record<string, number>, i) => ((m[i] = (m[i] || 0) + 1), m), {})
      )
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([issue, count]) => ({ issue, count })),
      categories: new Set(d.liveProducts().map((p) => p.category).filter(Boolean)).size,
      lastAudit: last && { ...last, pages: undefined },
      automation: s,
      connections: [
        { name: 'Sitemap', status: 'ACTIVE', detail: '/sitemap.xml (products, categories, shops, policy pages)' },
        { name: 'IndexNow (Bing, Yandex)', status: 'ACTIVE', detail: d.indexNow().lastAt ? `Last report ${d.indexNow().lastAt}: ${d.indexNow().lastCount} URL(s), ${d.indexNow().lastStatus}` : 'Reports changed products every 30 minutes (none since the last restart)' },
        { name: 'Google / Meta product feed', status: 'ACTIVE', detail: '/feeds/products.xml (Merchant Center fetches it daily)' },
        { name: 'Google Analytics 4', status: ga ? 'TAG ON' : 'NOT CONNECTED', detail: ga ? `${ga} on the customer store with cookie consent. Reports: open Google Analytics (not shown here).` : 'Add GA4_MEASUREMENT_ID to the server settings' },
        { name: 'Meta Pixel', status: d.metaPixelId() ? 'TAG ON' : 'NOT CONNECTED', detail: d.metaPixelId() ? 'Customer store only' : 'Add META_PIXEL_ID' },
        { name: 'Google Search Console', ...link(g.gsc, 'Clicks, impressions, queries, pages and sitemaps: Technical tab.', 'Not read yet: open the Technical tab.') },
        { name: 'Google Merchant Center API', ...link(g.merchant, 'Approved / not approved products and reasons: Product feed tab.', 'Not read yet: open the Product feed tab.') },
        { name: 'Bing Webmaster Tools', status: 'NOT CONNECTED', detail: 'Site added (imported from Search Console). Open Bing Webmaster to see data.' },
      ],
    });
  });

  app.get('/api/admin/seo/products', requireAdmin, (req, res) => {
    const q = clean(req.query.q, 80).toLowerCase();
    const filter = String(req.query.filter || 'all');
    const page = Math.max(0, Number(req.query.page) || 0);
    let rows = checks();
    if (q) rows = rows.filter(({ p }) => `${p.name} ${p.id} ${p.category} ${p.sellerName}`.toLowerCase().includes(q));
    if (filter === 'poor') rows = rows.filter((x) => x.c.score < 60);
    if (filter === 'fair') rows = rows.filter((x) => x.c.score >= 60 && x.c.score < 80);
    if (filter === 'good') rows = rows.filter((x) => x.c.score >= 80);
    if (filter === 'stale') rows = rows.filter((x) => x.c.staleSeo);
    if (filter === 'manual') rows = rows.filter((x) => x.p.seoManual);
    // filled by the automation and not yet reviewed (the Google page keeps the automatic text until then)
    if (filter === 'auto') rows = rows.filter((x) => !x.p.seoManual && x.p.seoUpdatedBy === 'automation');
    rows.sort((a, b) => a.c.score - b.c.score);
    const size = 25;
    res.json({
      success: true,
      total: rows.length,
      page,
      pages: Math.ceil(rows.length / size),
      rows: rows.slice(page * size, page * size + size).map(({ p, c }) => ({
        id: p.id,
        name: p.name,
        category: p.category || '',
        seller: p.sellerName || '',
        price: Math.round(d.priceOf(p)),
        image: p.primaryImage || '',
        score: c.score,
        issues: c.issues,
        googleTitle: c.title,
        googleDescription: c.description,
        seoTitle: p.seoTitle || '',
        seoDescription: p.seoDescription || '',
        seoKeywords: p.seoKeywords || '',
        seoManual: !!p.seoManual,
        seoUpdatedAt: p.seoUpdatedAt || '',
        seoUpdatedBy: p.seoUpdatedBy === 'automation' ? 'automation' : p.seoManual ? 'admin' : '',
        // the store uses the product name as the picture's ALT text everywhere (gallery, cards, guides)
        imageAlt: String(p.name || '').replace(/\s+/g, ' ').trim().slice(0, 125),
        suggestion: suggestProductSeo(p, d),
      })),
    });
  });

  // Save one product's SEO text (only the SEO fields; name, description, price... are not touched)
  app.post('/api/admin/seo/products/:id', requireAdmin, async (req, res) => {
    const id = String(req.params.id || '').slice(0, 120);
    const p = d.liveProducts().find((x) => String(x.id) === id);
    if (!p) return res.status(404).json({ error: 'Live product not found.' });
    const seoTitle = clean(req.body?.seoTitle, 70);
    const seoDescription = clean(req.body?.seoDescription, 170);
    const seoKeywords = clean(req.body?.seoKeywords, 390);
    if (seoTitle.length < 10 || seoDescription.length < 50) return res.status(400).json({ error: 'Title needs at least 10 characters and description at least 50.' });
    await adminDb
      .collection('products')
      .doc(id)
      .set({ seoTitle, seoDescription, seoKeywords, seoManual: true, seoUpdatedAt: new Date().toISOString(), updatedAt: new Date().toISOString(), seoUpdatedBy: String((req as any).user?.email || (req as any).user?.uid || '') }, { merge: true });
    audit(req, 'SEO_PRODUCT_UPDATED', `${id}: title "${seoTitle}"`);
    res.json({ success: true });
  });

  // Apply the suggested SEO text to the products the admin ticked (at most 50 at a time)
  app.post('/api/admin/seo/products-apply', requireAdmin, async (req, res) => {
    const ids: string[] = (Array.isArray(req.body?.ids) ? req.body.ids : []).map((x: unknown) => String(x).slice(0, 120)).slice(0, 50);
    const live = new Map(d.liveProducts().map((p) => [String(p.id), p]));
    let done = 0;
    const batch = adminDb.batch();
    for (const id of ids) {
      const p = live.get(id);
      if (!p) continue;
      batch.set(adminDb.collection('products').doc(id), { ...suggestProductSeo(p, d), seoManual: true, seoUpdatedAt: new Date().toISOString(), updatedAt: new Date().toISOString(), seoUpdatedBy: String((req as any).user?.email || '') }, { merge: true });
      done++;
    }
    if (done) await batch.commit();
    audit(req, 'SEO_PRODUCTS_SUGGESTION_APPLIED', `${done} product(s): ${ids.slice(0, 10).join(', ')}${ids.length > 10 ? '…' : ''}`);
    res.json({ success: true, updated: done });
  });

  // Back to the automatic Google text (the saved text stays, but is no longer used)
  app.post('/api/admin/seo/products/:id/reset', requireAdmin, async (req, res) => {
    const id = String(req.params.id || '').slice(0, 120);
    if (!d.liveProducts().some((x) => String(x.id) === id)) return res.status(404).json({ error: 'Live product not found.' });
    await adminDb.collection('products').doc(id).set({ seoManual: false, seoUpdatedAt: new Date().toISOString(), updatedAt: new Date().toISOString() }, { merge: true });
    audit(req, 'SEO_PRODUCT_RESET', id);
    res.json({ success: true });
  });

  app.get('/api/admin/seo/categories', requireAdmin, (_req, res) => {
    const groups = new Map<string, any[]>();
    for (const p of d.liveProducts()) if (p.category) groups.set(String(p.category), [...(groups.get(String(p.category)) || []), p]);
    const recs = d.categories() || [];
    res.json({
      success: true,
      rows: [...groups.entries()]
        .sort((a, b) => b[1].length - a[1].length)
        .map(([name, items]) => {
          const slug = d.catSlug(name);
          const rec: any = recs.find((c: any) => d.catSlug(c?.name) === slug) || null;
          const draft = catDraft(name, items, d);
          const saved = {
            seoTitle: rec?.seoTitle || '',
            seoDescription: rec?.seoDescription || '',
            seoIntro: rec?.seoIntro || '',
            seoFaq: Array.isArray(rec?.seoFaq) ? rec.seoFaq : [],
          };
          const score = (saved.seoTitle ? 25 : 0) + (saved.seoDescription ? 25 : 0) + (saved.seoIntro.length >= 150 ? 30 : 0) + (saved.seoFaq.length >= 2 ? 20 : 0);
          return { name, slug, url: `/c/${slug}`, products: items.length, recordId: rec?.id || '', saved, draft: { seoTitle: draft.seoTitle, seoDescription: draft.seoDescription, seoIntro: draft.seoIntro, seoFaq: draft.seoFaq }, score };
        }),
    });
  });

  app.post('/api/admin/seo/categories/:slug', requireAdmin, async (req, res) => {
    const slug = d.catSlug(req.params.slug).slice(0, 80);
    const items = d.liveProducts().filter((p) => d.catSlug(p.category) === slug);
    if (!items.length) return res.status(404).json({ error: 'No live products in this category.' });
    const name = String(items[0].category);
    const rec: any = (d.categories() || []).find((c: any) => d.catSlug(c?.name) === slug);
    const id = rec?.id || `cat-${slug}`.slice(0, 100);
    const faq = (Array.isArray(req.body?.seoFaq) ? req.body.seoFaq : [])
      .map((f: any) => ({ q: clean(f?.q, 200), a: clean(f?.a, 600) }))
      .filter((f: any) => f.q && f.a)
      .slice(0, 8);
    const patch: any = {
      id,
      name,
      seoTitle: clean(req.body?.seoTitle, 90),
      seoDescription: clean(req.body?.seoDescription, 170),
      seoIntro: String(req.body?.seoIntro || '').replace(/<[^>]*>/g, ' ').replace(/\r/g, '').trim().slice(0, 1200),
      seoFaq: faq,
      seoUpdatedAt: new Date().toISOString(),
    };
    if (!rec) patch.slug = slug;
    await adminDb.collection('categories').doc(id).set(patch, { merge: true });
    audit(req, 'SEO_CATEGORY_UPDATED', `${name}: title "${patch.seoTitle}", intro ${patch.seoIntro.length} chars, ${faq.length} FAQ`);
    res.json({ success: true });
  });

  app.get('/api/admin/seo/keywords', requireAdmin, async (_req, res) => {
    const s = await getSettings();
    const used = new Map<string, any>();
    const add = (k: string, url: string, type: string, note = '') => {
      const key = k.toLowerCase().replace(/\s+/g, ' ').trim();
      if (!key) return;
      if (used.has(key)) used.get(key).conflicts.push(url);
      else used.set(key, { keyword: key, url, type, note, conflicts: [] });
    };
    for (const k of s.customKeywords) add(String(k.keyword || ''), String(k.url || ''), 'own', String(k.note || ''));
    const groups = new Map<string, number>();
    for (const p of d.liveProducts()) if (p.category) groups.set(String(p.category), (groups.get(String(p.category)) || 0) + 1);
    for (const [c, n] of groups) {
      add(`${c} price in Pakistan`, `/c/${d.catSlug(c)}`, 'category', `${n} products`);
      add(`buy ${c} online in Pakistan`, `/c/${d.catSlug(c)}`, 'category');
    }
    for (const p of d.liveProducts()) add(`${d.seoTitleName(p)} price in Pakistan`, `/p/${p.id}`, 'product');
    res.json({
      success: true,
      searchVolume: 'NOT AVAILABLE (needs Google Ads Keyword Planner)',
      searchConsole: 'Real Google searches: Technical tab → Google Search Console → Top searches',
      rows: [...used.values()],
      conflicts: [...used.values()].filter((r) => r.conflicts.length),
    });
  });

  app.post('/api/admin/seo/keywords', requireAdmin, async (req, res) => {
    const list = (Array.isArray(req.body?.keywords) ? req.body.keywords : [])
      .map((k: any) => ({ keyword: clean(k?.keyword, 100).toLowerCase(), url: clean(k?.url, 200), note: clean(k?.note, 200) }))
      .filter((k: any) => k.keyword && /^\/[\w\-./%?=&]*$/.test(k.url))
      .slice(0, 300);
    await settingsRef.set({ customKeywords: list }, { merge: true });
    audit(req, 'SEO_KEYWORDS_UPDATED', `${list.length} own keyword(s)`);
    res.json({ success: true, count: list.length });
  });

  app.post('/api/admin/seo/audit/run', requireAdmin, async (req, res) => {
    try {
      const r = await runAudit(String((req as any).user?.email || 'admin'));
      audit(req, 'SEO_AUDIT_RUN', `${r.sampled} pages checked, average product score ${r.avgScore}`);
      res.json({ success: true, audit: r });
    } catch (err: any) {
      res.status(500).json({ error: String(err?.message || err).slice(0, 200) });
    }
  });

  app.get('/api/admin/seo/audits', requireAdmin, async (_req, res) => {
    const snap = await auditsCol.orderBy('day', 'desc').limit(30).get().catch(() => null);
    res.json({ success: true, audits: (snap?.docs || []).map((x) => ({ ...x.data(), pages: undefined })) });
  });

  app.post('/api/admin/seo/automation', requireAdmin, async (req, res) => {
    const patch: any = {};
    if (typeof req.body?.dailyAudit === 'boolean') patch.dailyAudit = req.body.dailyAudit;
    if (typeof req.body?.autoFillNew === 'boolean') patch.autoFillNew = req.body.autoFillNew;
    // switching the fill on: products from the last 3 days on are filled (kept across later downtime)
    if (patch.autoFillNew === true && !(await getSettings()).autoFillSince) patch.autoFillSince = new Date(Date.now() - 3 * 86400_000).toISOString();
    await settingsRef.set(patch, { merge: true });
    audit(req, 'SEO_AUTOMATION_CHANGED', JSON.stringify(patch));
    res.json({ success: true, automation: await getSettings() });
  });

  // SEO change history: the last SEO entries of the audit log (who changed what, when)
  app.get('/api/admin/seo/history', requireAdmin, async (_req, res) => {
    const snap = await adminDb.collection('audit_logs').orderBy('createdAt', 'desc').limit(400).get().catch(() => null);
    const rows = (snap?.docs || [])
      .map((x) => x.data() as any)
      .filter((a) => a.resource === 'SEO')
      .slice(0, 50)
      .map((a) => ({ at: String(a.createdAt || ''), by: String(a.actorName || ''), action: String(a.action || ''), details: String(a.details || '').slice(0, 300) }));
    res.json({ success: true, rows });
  });

  // Run the new-product fill now (only when it is switched on; same rules as the daily run)
  app.post('/api/admin/seo/autofill/run', requireAdmin, async (req, res) => {
    try {
      if (!(await getSettings()).autoFillNew) return res.status(400).json({ error: 'Switch on "Fill empty SEO text of new products" first.' });
      const filled = await autoFill();
      audit(req, 'SEO_AUTOFILL_RUN', `${filled} product(s) filled`);
      res.json({ success: true, filled, automation: await getSettings() });
    } catch (err: any) {
      await settingsRef.set({ lastAutoError: `${new Date().toISOString()} · ${String(err?.message || err).slice(0, 200)}` }, { merge: true }).catch(() => {});
      res.status(500).json({ error: String(err?.message || err).slice(0, 200) });
    }
  });

  app.get('/api/admin/seo/merchant', requireAdmin, (_req, res) => {
    const live = d.liveProducts();
    const google = live.map((p) => ({ p, why: d.feedExcluded(p, false) }));
    const meta = live.map((p) => ({ p, why: d.feedExcluded(p, true) }));
    const reasons = (list: { why: string }[]) =>
      Object.entries(list.filter((x) => x.why).reduce((m: Record<string, number>, x) => ((m[x.why] = (m[x.why] || 0) + 1), m), {})).map(([reason, count]) => ({ reason, count }));
    res.json({
      success: true,
      feedUrl: `https://${d.storeHost || 'localhost'}/feeds/products.xml`,
      metaFeedUrl: `https://${d.storeHost || 'localhost'}/feeds/products.xml?for=meta`,
      liveProducts: live.length,
      inGoogleFeed: google.filter((x) => !x.why).length,
      inMetaFeed: meta.filter((x) => !x.why).length,
      googleExcluded: reasons(google),
      metaExcluded: reasons(meta),
      excludedList: google.filter((x) => x.why).slice(0, 100).map((x) => ({ id: x.p.id, name: x.p.name, reason: x.why })),
      merchantCenterApi: 'Approvals are read from Merchant Center below (Google status)',
    });
  });

  // CSV downloads (opened in Excel); text cells starting with = + - @ are made safe
  app.get('/api/admin/seo/report.csv', requireAdmin, async (req, res) => {
    const type = String(req.query.type || 'products');
    const cell = (v: unknown) => {
      let s = String(v ?? '');
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    let rows: Record<string, unknown>[] = [];
    if (type === 'products')
      rows = checks().map(({ p, c }) => ({ id: p.id, name: p.name, category: p.category, seller: p.sellerName, price: Math.round(d.priceOf(p)), score: c.score, issues: c.issues.join(' | '), google_title: c.title, google_description: c.description, seo_manual: p.seoManual ? 'yes' : 'no' }));
    else if (type === 'audits') {
      const snap = await auditsCol.orderBy('day', 'desc').limit(90).get().catch(() => null);
      rows = (snap?.docs || []).map((x) => {
        const a: any = x.data();
        return { day: a.day, sitemap_urls: a.sitemapUrls, live_products: a.liveProducts, sampled: a.sampled, non200: (a.non200 || []).length, noindex: (a.noindex || []).length, canonical_problems: (a.canonicalProblems || []).length, invalid_structured_data: (a.invalidStructuredData || []).length, duplicate_titles: (a.duplicateTitles || []).length, avg_score: a.avgScore, products_under_60: a.productsUnder60, stale_seo_text: a.staleSeoText, single_image: a.singleImage, brand_is_shop: a.brandIsShop, not_in_google_feed: a.notInGoogleFeed };
      });
    }
    if (!rows.length) rows = [{ note: 'No data yet' }];
    const cols = Object.keys(rows[0]);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="seo-${type}-${pkDay()}.csv"`);
    res.send('﻿' + [cols.join(','), ...rows.map((r) => cols.map((k) => cell(r[k])).join(','))].join('\r\n'));
  });

  // ------------------------------------------------------------ blog (guides)
  // Articles live in blog_posts/{slug}: DRAFT (admin only), PUBLISHED (public at /blog/<slug> and in the
  // sitemap) or ARCHIVED (hidden). Published ones are kept in memory by a small listener.
  const blogCol = adminDb.collection('blog_posts');
  let published: BlogPost[] = [];
  const listenBlog = () => {
    blogCol.where('status', '==', 'PUBLISHED').onSnapshot(
      (snap) => {
        published = snap.docs.map((x) => ({ ...(x.data() as BlogPost), slug: x.id })).sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt)));
      },
      () => setTimeout(listenBlog, 60_000)
    );
  };
  listenBlog();

  const cleanPost = (b: any, slug: string, prev: any) => {
    const faq = (Array.isArray(b?.faq) ? b.faq : [])
      .map((f: any) => ({ q: clean(f?.q, 200), a: clean(f?.a, 800) }))
      .filter((f: any) => f.q && f.a)
      .slice(0, 8);
    const status = ['DRAFT', 'PUBLISHED', 'ARCHIVED'].includes(String(b?.status)) ? String(b.status) : 'DRAFT';
    const now = new Date().toISOString();
    return {
      slug,
      title: clean(b?.title, 110),
      metaDescription: clean(b?.metaDescription, 170),
      // plain text with "## heading", "- list item" and **bold** (no HTML: tags are removed)
      body: String(b?.body || '').replace(/<[^>]*>/g, ' ').replace(/\r/g, '').trim().slice(0, 20000),
      faq,
      category: clean(b?.category, 80),
      keywords: clean(b?.keywords, 300),
      productMatch: clean(b?.productMatch, 300),
      productSkip: clean(b?.productSkip, 300),
      status,
      createdAt: prev?.createdAt || now,
      updatedAt: now,
      publishedAt: status === 'PUBLISHED' ? prev?.publishedAt || now : prev?.publishedAt || '',
    };
  };
  const slugOf = (s: unknown) =>
    String(s || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80);

  app.get('/api/admin/seo/blog', requireAdmin, async (_req, res) => {
    const snap = await blogCol.limit(300).get();
    const live = d.liveProducts();
    res.json({
      success: true,
      posts: snap.docs
        .map((x) => {
          const p: any = { ...x.data(), slug: x.id };
          // how many live products the guide's words find now (the page shows up to 6)
          return { ...p, productCount: guideProducts(p, live, 1000).length };
        })
        .sort((a: any, b: any) => String(b.updatedAt).localeCompare(String(a.updatedAt))),
    });
  });

  app.post('/api/admin/seo/blog/:slug', requireAdmin, async (req, res) => {
    const slug = slugOf(req.params.slug);
    if (slug.length < 3) return res.status(400).json({ error: 'The address (slug) needs at least 3 letters.' });
    const ref = blogCol.doc(slug);
    const prev = (await ref.get()).data();
    const post = cleanPost(req.body, slug, prev);
    if (post.title.length < 10) return res.status(400).json({ error: 'Title needs at least 10 characters.' });
    if (post.status === 'PUBLISHED' && (post.body.length < 600 || post.metaDescription.length < 50))
      return res.status(400).json({ error: 'To publish, the article needs at least 600 characters and a description of 50+ characters.' });
    await ref.set(post);
    audit(req, prev ? 'SEO_BLOG_UPDATED' : 'SEO_BLOG_CREATED', `${slug} (${post.status})`);
    res.json({ success: true, post });
  });

  // Import drafts from a JSON file (list of articles). Always saved as DRAFT; existing addresses are skipped.
  app.post('/api/admin/seo/blog-import', requireAdmin, async (req, res) => {
    const list = (Array.isArray(req.body?.posts) ? req.body.posts : []).slice(0, 50);
    let added = 0;
    const skipped: string[] = [];
    for (const b of list) {
      const slug = slugOf(b?.slug || b?.title);
      if (slug.length < 3) continue;
      const ref = blogCol.doc(slug);
      if ((await ref.get()).exists) {
        skipped.push(slug);
        continue;
      }
      const post = cleanPost({ ...b, status: 'DRAFT' }, slug, null);
      if (post.title.length < 10) continue;
      await ref.set(post);
      added++;
    }
    audit(req, 'SEO_BLOG_IMPORTED', `${added} draft(s) added, ${skipped.length} skipped`);
    res.json({ success: true, added, skipped });
  });

  return { runAudit, publishedPosts: () => published };
}

export type BlogPost = {
  slug: string;
  title: string;
  metaDescription: string;
  body: string;
  faq: { q: string; a: string }[];
  category: string;
  keywords: string;
  /** words a product's name must contain to be shown under the guide (comma separated) */
  productMatch?: string;
  /** products whose name contains one of these words are never shown (comma separated) */
  productSkip?: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  publishedAt: string;
};

// One comma-separated word list → a pattern that matches whole words (and their plural), case ignored.
// "power bank" also matches "powerbank" / "power-bank"; "suit" does not match "tracksuit" or "suitable".
const wordsPattern = (list: unknown): RegExp | null => {
  const words = String(list || '')
    .split(',')
    .map((w) => w.trim().toLowerCase())
    .filter((w) => w.length >= 2)
    .slice(0, 30)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '[\\s-]*'));
  return words.length ? new RegExp(`(?:^|[^a-z0-9])(?:${words.join('|')})(?:s|es)?(?![a-z0-9])`, 'i') : null;
};

/** Products shown under a buying guide: only live products whose main name (the part before the first
 *  "|") contains one of the guide's words and none of its skip words. No words, or no match → none
 *  (the page then shows no product list rather than products that do not fit the guide). */
export function guideProducts(post: Pick<BlogPost, 'productMatch' | 'productSkip'>, products: any[], max = 6): any[] {
  const want = wordsPattern(post.productMatch);
  if (!want) return [];
  const skip = wordsPattern(post.productSkip);
  return products
    .filter((p) => {
      const name = String(p?.name || '');
      return want.test(name.split('|')[0]) && !(skip && skip.test(name));
    })
    .sort(
      (a, b) =>
        (Number(b.stock) > 0 ? 1 : 0) - (Number(a.stock) > 0 ? 1 : 0) ||
        (Number(b.reviewCount) || 0) - (Number(a.reviewCount) || 0) ||
        String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))
    )
    .slice(0, max);
}
