// "Shop window": a small Cloudflare Worker (free plan) in front of the store's own domain.
//
// The store's server runs on one computer. While it answers, every request goes to it unchanged. While it does
// not, this Worker shows the last saved copy of the PUBLIC pages, so the shop does not vanish. Nothing can be
// bought from a copy: orders are made only by the server, which checks price and stock itself.
//
// Saved: the home page, product / category / shop / policy / guide pages, the public product list, the store's
// own scripts, its logo and one picture per product. Never saved and never answered from here: admin, Seller Center,
// accounts, orders, anything that is not a plain GET, any answer with a cookie or marked private / no-store.
//
// Copies are made by the cron trigger (every 5 minutes, a few files each time), never by a visitor's request,
// and always without cookies or sign-in. Tests: see README.md.

const MAX_COPY_AGE_MS = 7 * 24 * 3600_000; // older prices are not shown any more
const REMEMBER_CLOSED_MS = 15_000; // then the server is asked again: back to normal by itself
const FIRST_ANSWER_MS = 8_000;
const HEALTH_MS = 4_000;
const BUCKETS = 96; // saved files the pages are spread over: about 8 pages each now; use more above 2,000 products
const PAGES_PER_RUN = 24; // a run may make 50 requests in all, KV included
const PICTURES_PER_RUN = 15;
const WRITES_PER_DAY = 900; // KV free plan: 1,000
const LAST_WRITE = 990; // the time of each look (288 a day) also stops here, before Cloudflare refuses
const KEEP_FOR_CORE = 350; // writes that pictures may not use up (state, product list, pages)
const PICTURE_WIDTH = 480;
const LARGEST_ORIGINAL = 300_000; // bytes; the store makes no small copies of .avif pictures, so the original is kept

// The same rules as server.ts (SEARCH_BOT, PREVIEW_OR_CRAWLER): crawlers get the plain page they get from the store
const SEARCH_BOT = /googlebot|google-inspectiontool|bingbot|yandex|duckduckbot|baiduspider|applebot|slurp/i;
const PREVIEW_OR_CRAWLER =
  /bot\b|bot\/|crawl|spider|slurp|facebookexternalhit|facebookcatalog|meta-external|whatsapp|telegram|slack|discord|pinterest|skype|embedly|vkshare|quora link preview|linkedin|redditbot|applebot|google-inspectiontool|bingpreview/i;
const isCrawler = (ua) => {
  const s = String(ua || '').slice(0, 1000);
  const lower = s.toLowerCase();
  return SEARCH_BOT.test(s) || (lower.includes('headlesschrome/') && !lower.includes('lighthouse')) || PREVIEW_OR_CRAWLER.test(s);
};

const API_COPIES = ['/api/catalog/list', '/api/catalog/bootstrap', '/api/catalog/texts'];
const TEXT_COPIES = ['/robots.txt', '/sitemap.xml'];
/** Where the shop receives money (account numbers, names, instructions) is in the public settings for the checkout. The
 *  checkout is shut while the store is closed, so it is never saved; the app asks the store again when it opens. */
const MONEY_SETTING = /^(?:bank|raast|nayapay|sadapay|easypaisa|jazzcash|card)|iban|account/i;
const withoutMoney = (text) => {
  const all = JSON.parse(text);
  const settings = Object.entries(all.settings || {}).filter(([name]) => !MONEY_SETTING.test(name) || name.endsWith('Enabled'));
  return JSON.stringify({ ...all, settings: Object.fromEntries(settings) });
};
/** Raised when copies are made in another way than before: the ones concerned are made again */
const COPY_SHAPE = 2;
/** Public pages that may be kept. Everything else is never saved. */
const PAGE = /^\/(?:(?:p|c|s|blog)\/[\w.%~-]{1,200}|blog|sell|privacy-policy|terms|refund-policy|shipping-policy|contact)$/;
/** Pages that are the same plain page for people and crawlers */
const PLAIN_PAGE = /^\/(?:sell|blog(?:\/[^/]+)?)$/;
const PRIVATE_APP = /^\/(?:admin|seller|vendor)(?:\/|$)/i;
const FILE = /^\/(?:assets\/[\w.-]+|[\w.-]+\.(?:svg|png|ico|jpg|webmanifest))$/;
const PICTURE = /^\/img\/w\d+\/([\w-]{4,400})\.webp$/;
const ORIGINAL_PICTURE = /^\/media\/[\w.-]+\.(?:jpe?g|png|webp|avif)$/i;
/** The admin panel's and Seller Center's own files (public code, but nothing to do in a shop window) */
const NOT_FOR_SHOPPERS = /^(?:admin|seller)-|^assets\/(?:Admin|SellerCenter|SellerCodes)|^index\.html$|^sw-/;

const hasCopy = (path) =>
  path === '/' || API_COPIES.includes(path) || TEXT_COPIES.includes(path) || PAGE.test(path) || FILE.test(path) || PICTURE.test(path) || ORIGINAL_PICTURE.test(path);

const CLOSED_TEXT = 'The store is closed for the moment, so this could not be done. Please try again when the store is open.';
const LOST_TEXT = 'The connection was lost for a moment, so we do not know if this was done. Please look before you try again.';
/** Used when no answer of the store has been seen yet; otherwise the store's own values are repeated */
const SAFE_HEADERS = {
  'content-security-policy': "frame-ancestors 'self'; object-src 'none'; base-uri 'self'",
  'x-frame-options': 'SAMEORIGIN',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(self), microphone=(self), geolocation=(self), payment=(self)',
  'cross-origin-opener-policy': 'same-origin-allow-popups',
  'strict-transport-security': 'max-age=31536000',
};

/** Not an answer of the store: Cloudflare's or the tunnel's own error page. The store puts its security
 *  headers on everything it sends, so its own 503 ("busy, try again") passes through untouched. */
const isClosed = (res) => (res.status === 502 || res.status === 503 || res.status === 504 || (res.status >= 520 && res.status <= 530)) && !res.headers.has('content-security-policy');

/** fetch that gives up when no answer starts within `ms` (a started answer is never cut off) */
async function fetchWithin(input, init, ms) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), ms);
  try {
    return await fetch(input, { ...init, signal: stop.signal });
  } finally {
    clearTimeout(timer);
  }
}
/** Asked a second time after an error answer, because this question can get lost too; not after no answer at all */
const isOpen = async (origin) => {
  for (let turn = 0; turn < 2; turn++) {
    try {
      const res = await fetchWithin(`${origin}/api/health`, {}, HEALTH_MS);
      if (res.ok) return true;
    } catch {
      return false;
    }
  }
  return false;
};

let closedUntil = 0;
let stateCopy = null;
let stateReadAt = 0;
async function readState(env) {
  if (!stateCopy || Date.now() - stateReadAt > 30_000) {
    stateCopy = await env.COPIES.get('state', 'json');
    stateReadAt = Date.now();
  }
  return stateCopy;
}

export default {
  async fetch(request, env, ctx) {
    ctx.passThroughOnException(); // a fault in here never stands between a customer and the store
    const url = new URL(request.url);
    const plainGet = request.method === 'GET' || request.method === 'HEAD';
    const wantsPage = plainGet && (request.headers.get('accept') || '').includes('text/html');
    // A single request can get lost between Cloudflare and the store while the store is open (a connection that is
    // closed at that very moment). The store is closed only when it does not answer the question for it either.
    // Orders, sign-in, admin and every other request: always to the store, never timed or held back
    if (!plainGet || !(hasCopy(url.pathname) || wantsPage)) {
      let res = null;
      try {
        res = await fetch(request);
      } catch {}
      if (res && !isClosed(res)) return res;
      if (!(await isOpen(url.origin))) return closedAnswer(request, url, env);
      // Reading is asked once more. An order or any other change is never sent twice: it may have arrived
      return plainGet ? fetch(request) : res || new Response(JSON.stringify({ error: LOST_TEXT }), { status: 502, headers: { ...SAFE_HEADERS, 'cache-control': 'no-store', 'content-type': 'application/json; charset=utf-8' } });
    }
    if (Date.now() < closedUntil) return closedAnswer(request, url, env);
    let res = null;
    try {
      res = await fetchWithin(request, {}, FIRST_ANSWER_MS);
    } catch {}
    if (res && !isClosed(res)) return res;
    // no answer yet, or a lost one: only slow, or gone? (a computer that went to sleep leaves requests hanging)
    if (await isOpen(url.origin)) return fetch(request);
    closedUntil = Date.now() + REMEMBER_CLOSED_MS;
    return closedAnswer(request, url, env);
  },

  async scheduled(_event, env, ctx) {
    ctx.waitUntil(refresh(env));
  },
};

// ---------------------------------------------------------------- the store is closed: answers from the copies

const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

async function closedAnswer(request, url, env) {
  const path = url.pathname;
  const state = await readState(env).catch(() => null);
  const seen = state && state.ready ? state.seen : 0;
  const head = { ...SAFE_HEADERS, ...(state?.headers || {}), 'cache-control': 'no-store', 'x-store-closed': seen ? new Date(seen).toISOString() : 'yes' };
  const send = (status, type, body, extra = {}) => new Response(request.method === 'HEAD' ? null : body, { status, headers: { ...head, ...(status === 503 ? { 'retry-after': '600' } : {}), 'content-type': type, ...extra } });
  const refuse = () =>
    path.startsWith('/api/') || (request.method !== 'GET' && request.method !== 'HEAD')
      ? send(503, 'application/json; charset=utf-8', JSON.stringify({ error: CLOSED_TEXT, code: 'STORE_CLOSED' }))
      : send(503, 'text/html; charset=utf-8', closedPage(PRIVATE_APP.test(path)));

  if (request.method !== 'GET' && request.method !== 'HEAD') return refuse();
  if (!seen || Date.now() - seen > MAX_COPY_AGE_MS || PRIVATE_APP.test(path)) return refuse();

  const saved = async (key, extra) => {
    const { value, metadata } = await env.COPIES.getWithMetadata(key, { type: 'stream', cacheTtl: 60 });
    return value ? send(200, metadata?.type || 'application/octet-stream', value, extra) : null;
  };
  if (API_COPIES.includes(path) || TEXT_COPIES.includes(path)) return (await saved(`doc:${path}`)) || refuse();
  if (path.startsWith('/api/')) return refuse();
  if (FILE.test(path)) {
    return (await saved(`file:${path}`, { 'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'public, max-age=600' })) || send(503, 'text/plain; charset=utf-8', 'Not available right now');
  }
  const picture = PICTURE.exec(path)?.[1] || (ORIGINAL_PICTURE.test(path) ? btoa(path).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : '');
  if (picture) return (await saved(`img:${picture}`, { 'cache-control': 'public, max-age=600' })) || send(503, 'text/plain; charset=utf-8', 'Not available right now');
  // a file, script or data address that is not kept
  if (/\.[a-z0-9]{2,12}$/i.test(path)) return send(503, 'text/plain; charset=utf-8', 'Not available right now');

  // Pages. Crawlers get the plain page the store gives them; people get the store itself with that page's title.
  if (path === '/') return (await saved('doc:/', { vary: 'User-Agent' })) || refuse();
  const html = 'text/html; charset=utf-8';
  const copy = PAGE.test(path) ? (await env.COPIES.get(`pages:${bucketOf(path)}`, { type: 'json', cacheTtl: 60 }))?.[path] : '';
  if (copy && (PLAIN_PAGE.test(path) || isCrawler(request.headers.get('user-agent')))) return send(200, html, copy, { vary: 'User-Agent' });
  if (isCrawler(request.headers.get('user-agent'))) return send(503, 'text/plain; charset=utf-8', 'Closed for the moment, please come back later');
  const shell = await env.COPIES.get('doc:/index.html', { type: 'text', cacheTtl: 60 });
  if (!shell) return refuse();
  // Checkout, account and every address without a copy: the store opens (and says that it is closed), but the
  // address is not presented to search engines as a page
  if (!copy) return send(503, html, shell.replace('<meta charset="UTF-8" />', '<meta charset="UTF-8" />\n    <meta name="robots" content="noindex">'), { vary: 'User-Agent' });
  let page = shell;
  for (const part of [/<title>[^<]*<\/title>/, /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/, /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/]) {
    const own = part.exec(copy)?.[0];
    if (own) page = page.replace(part, () => own);
  }
  return send(200, html, page.replace('<meta charset="UTF-8" />', () => `<meta charset="UTF-8" />\n    <meta name="anokha-head" content="${escapeHtml(path)}">`), { vary: 'User-Agent' });
}

const closedPage = (portal) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="60"><title>Closed for the moment</title></head>
<body style="font-family:system-ui,sans-serif;background:#FBFBF9;color:#141413;margin:0;min-height:100vh;display:grid;place-items:center"><main style="max-width:30rem;padding:24px;text-align:center"><h1 style="font-size:1.4rem">Closed for the moment</h1><p>${portal ? 'This panel needs the store server, which is off right now.' : 'The store is closed right now.'} This page tries again by itself every minute.</p></main></body></html>`;

// ---------------------------------------------------------------- the store is open: keep the copies fresh

/** FNV-1a: only to spread pages over the saved files and to notice a change, nothing secret */
function shortHash(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(36);
}
const bucketOf = (path) => parseInt(shortHash(path), 36) % BUCKETS;

/** One run of the cron trigger */
async function refresh(env) {
  const origin = env.ORIGIN;
  if (!(await isOpen(origin))) return { closed: true };
  const state = (await env.COPIES.get('state', 'json')) || { tags: {}, files: [], pictures: [], buckets: {}, turn: 0 };
  const today = new Date().toISOString().slice(0, 10);
  if (state.day !== today) Object.assign(state, { day: today, writes: 0, noPicture: [] });
  if (state.shape !== COPY_SHAPE) {
    delete state.tags['/api/catalog/bootstrap'];
    state.shape = COPY_SHAPE;
  }
  const did = [];
  const put = async (key, body, type, keepBack = 0) => {
    if (state.writes >= WRITES_PER_DAY - 1 - keepBack) return false;
    await env.COPIES.put(key, body, { metadata: { type } });
    state.writes++;
    did.push(key);
    return true;
  };
  /** A public answer of the store, or null. Never one that is meant for one person only. */
  const ask = async (path, headers = {}) => {
    try {
      const res = await fetchWithin(origin + path, { headers, redirect: 'manual' }, 15_000);
      if (res.status === 304) return res;
      const keep = res.status === 200 && !res.headers.has('set-cookie') && !(res.headers.get('cache-control') || '').toLowerCase().includes('private');
      if (keep) return res;
      await res.body?.cancel();
    } catch {}
    return null;
  };
  const typeOf = (res) => res.headers.get('content-type') || 'application/octet-stream';
  /** Saves `path` when it changed. True when the copy is up to date afterwards. */
  const keepDoc = async (path) => {
    const res = await ask(path, state.tags[path] ? { 'if-none-match': state.tags[path] } : {});
    if (!res) return false;
    if (res.status === 304) return true;
    const body = await res.arrayBuffer();
    const etag = res.headers.get('etag');
    const tag = etag || shortHash(new TextDecoder().decode(body));
    if (path === '/') state.headers = Object.fromEntries(Object.keys(SAFE_HEADERS).map((k) => [k, res.headers.get(k)]).filter(([, v]) => v));
    if (state.tags[path] === tag) return true;
    const copy = path === '/api/catalog/bootstrap' ? withoutMoney(new TextDecoder().decode(body)) : body;
    if (!(await put(`doc:${path}`, copy, typeOf(res)))) return false;
    state.tags[path] = tag;
    return true;
  };

  state.turn++;
  // 1. A new version of the store: its files first, then the pages that need them
  const sw = await ask('/sw.js');
  const wanted = sw ? [...new Set([...(await sw.text()).matchAll(/url:"([\w./-]+)"/g)].map((m) => m[1]))].filter((f) => !NOT_FOR_SHOPPERS.test(f) && FILE.test(`/${f}`)) : [];
  const missing = wanted.filter((f) => !state.files.includes(f));
  await inGroups(missing.slice(0, 12), async (f) => {
    const res = await ask(`/${f}`);
    if (res && !/text\/html/.test(typeOf(res)) && (await put(`file:/${f}`, await res.arrayBuffer(), typeOf(res)))) state.files.push(f);
  });
  const filesDone = wanted.length > 0 && wanted.every((f) => state.files.includes(f));
  let coreDone = false;
  if (filesDone) {
    coreDone = (await keepDoc('/index.html')) && (await keepDoc('/')) && (await keepDoc('/api/catalog/list')) && (await keepDoc('/api/catalog/bootstrap'));
    // files of an older version, once no saved page needs them any more
    if (coreDone && missing.length === 0) {
      for (const f of state.files.filter((x) => !wanted.includes(x)).slice(0, 3)) {
        await env.COPIES.delete(`file:/${f}`);
        state.files = state.files.filter((x) => x !== f);
      }
    }
  }
  if (coreDone) state.ready = true;

  // 2. One more thing per run, so that a run stays small: descriptions and sitemap, or a group of pages, or pictures
  if (coreDone && missing.length === 0) {
    if (state.turn % 6 === 1 || !state.tags['/sitemap.xml']) for (const path of ['/api/catalog/texts', ...TEXT_COPIES]) await keepDoc(path);
    else await keepPagesOrPictures(env, state, ask, put, typeOf);
  }

  // The time of this look at the store: "prices and stock from ..."
  if (state.ready && coreDone) state.seen = Date.now();
  if (state.writes < LAST_WRITE) {
    state.writes++;
    await env.COPIES.put('state', JSON.stringify(state));
  }
  return { did, ready: !!state.ready, missingFiles: missing.length, pictures: state.pictures.length, buckets: Object.keys(state.buckets).length, writes: state.writes };
}

async function keepPagesOrPictures(env, state, ask, put, typeOf) {
  const sitemap = (await env.COPIES.get('doc:/sitemap.xml', 'text')) || '';
  if (state.turn % 2) {
    const ids = [];
    const none = (state.noPicture ||= []); // the store has no such picture: not asked for again today
    const avif = new Map(); // these are asked for by their own address, and the store does not name their type
    const want = (id) => state.pictures.includes(shortHash(id)) || none.includes(shortHash(id)) || ids.includes(id) || ids.push(id);
    // part of the home page: the shop's logo and the large picture at the top
    const home = (await env.COPIES.get('doc:/', 'text')) || '';
    for (const m of home.matchAll(/\/img\/w\d+\/([\w-]{4,400})\.webp/g)) want(m[1]);
    const onHome = ids.length;
    // the first picture of each product, while today's writes allow it
    if (state.writes < WRITES_PER_DAY - 1 - KEEP_FOR_CORE) for (const m of sitemap.matchAll(/<loc>[^<]*\/p\/[^<]*<\/loc>[^\n]*?<image:loc>https?:\/\/[^/<]+(\/media\/[\w.-]+)<\/image:loc>/g)) {
      const id = btoa(m[1]).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      if (/\.avif$/i.test(m[1])) avif.set(id, m[1]);
      want(id);
    }
    if (ids.length) {
      const failed = [];
      await inGroups(ids.slice(0, PICTURES_PER_RUN), async (id) => {
        const res = await ask(avif.get(id) || `/img/w${PICTURE_WIDTH}/${id}.webp`);
        const type = res && (avif.has(id) ? 'image/avif' : typeOf(res));
        const body = res && /^image\//.test(type) ? await res.arrayBuffer() : null;
        if (!body || (avif.has(id) && body.byteLength > LARGEST_ORIGINAL)) failed.push(shortHash(id));
        else if (await put(`img:${id}`, body, type, ids.indexOf(id) < onHome ? 0 : KEEP_FOR_CORE)) state.pictures.push(shortHash(id));
      });
      // not when the store went off in the middle
      if (failed.length && (await isOpen(env.ORIGIN))) none.push(...failed);
      return;
    }
  }
  const groups = new Map();
  for (const m of sitemap.matchAll(/<loc>https?:\/\/[^/<]+(\/[^<]*)<\/loc>/g)) {
    if (!PAGE.test(m[1])) continue;
    const b = bucketOf(m[1]);
    if (groups.has(b)) groups.get(b).push(m[1]);
    else groups.set(b, [m[1]]);
  }
  for (let left = PAGES_PER_RUN, n = 0; n < 4; n++) {
    const next = ((state.bucket ?? -1) + 1) % BUCKETS;
    const paths = (groups.get(next) || []).slice(0, PAGES_PER_RUN);
    if (paths.length > left) return;
    left -= paths.length;
    const pages = {};
    let failed = false;
    await inGroups(paths, async (p) => {
      const res = await ask(p, { 'user-agent': 'AnokhaShopWindow/1.0 (bot)' });
      if (res && /text\/html/.test(typeOf(res))) pages[p] = await res.text();
      else failed = true;
    });
    // the store went off in the middle: the older copy is better than half a new one
    if (failed && !(await isOpen(env.ORIGIN))) return;
    const text = JSON.stringify(Object.fromEntries(paths.filter((p) => pages[p]).sort().map((p) => [p, pages[p]])));
    const fingerprint = shortHash(text); // of the public pages in this bundle: saved again only when they changed
    if (state.buckets[next] !== fingerprint) {
      if (!(await put(`pages:${next}`, text, 'application/json', 60))) return;
      state.buckets[next] = fingerprint;
    }
    state.bucket = next;
  }
}

/** At most 4 at the same time (Cloudflare allows 6 open connections) */
async function inGroups(list, work) {
  for (let i = 0; i < list.length; i += 4) await Promise.all(list.slice(i, i + 4).map(work));
}
