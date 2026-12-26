// Read-only product feed for the separate AI Marketing app (ai-marketing/). Each call is signed with
// the shared key MARKETING_INTERNAL_KEY (HMAC-SHA256 of time, method and path); unsigned or old
// calls are refused. The marketing app gets product names, pictures, videos, descriptions, prices,
// discounts and links, and whether a product may be advertised. Nothing here can change the store.
import crypto from 'crypto';
import type express from 'express';
import { famousBrandIn } from '../src/services/brandRules';
import { BLOCKED, LOCAL_BRANDS, loadPicture } from './socialShared';

type Deps = {
  /** functions of the marketing app the owner switched off (Admin → Control) */
  switchedOff: () => { id: string; name: string }[];
  liveProducts: () => any[];
  product: (id: string) => any | null;
  priceOf: (p: any) => number;
  /** paid on delivery? (not above the amount set in Admin) */
  codFor: (p: any) => boolean;
  picturesOf: (p: any) => string[];
  publicOrigin: () => string;
  mediaDir: string;
  localOrigin: string;
  storeName: () => string;
  /** the store's daily product videos handed to the marketing app (server/dailyVideo.ts) */
  dailyVideos: () => { id: string; day: string; productId: string; productName: string; videoUrl: string; caption: string; createdAt: string }[];
};

function signedByMarketing(req: express.Request): boolean {
  const key = String(process.env.MARKETING_INTERNAL_KEY || '').trim();
  if (key.length < 32) return false;
  const ts = Number(req.headers['x-marketing-ts']);
  const sig = String(req.headers['x-marketing-sig'] || '');
  if (!ts || Math.abs(Date.now() - ts) > 5 * 60_000 || !/^[0-9a-f]{64}$/.test(sig)) return false;
  const want = crypto.createHmac('sha256', key).update(`${ts}\n${req.method}\n${req.originalUrl}`).digest();
  return crypto.timingSafeEqual(want, Buffer.from(sig, 'hex'));
}

export function registerMarketingInternal(app: express.Express, d: Deps) {
  const guard: express.RequestHandler = (req, res, next) => (signedByMarketing(req) ? next() : res.status(401).json({ error: 'Not signed.' }));

  /** Why a product may not be advertised on social media ('' = it may) */
  const blockedReason = (p: any) => {
    const text = `${p.name} ${p.category} ${p.subcategory || ''} ${p.shortDescription || ''}`;
    if (BLOCKED.test(text)) return 'Platform ad rules (medicine, adult, weapons, tobacco or copies)';
    if (famousBrandIn(`${p.name} ${p.shortDescription || ''}`) || LOCAL_BRANDS.test(`${p.name} ${p.shortDescription || ''}`)) return 'Shows another brand name';
    return '';
  };
  // the same pictures the product page shows: the main picture first, then the others (no repeats)
  const allPictures = (p: any): string[] =>
    [...new Set([p.primaryImage, ...(Array.isArray(p.images) ? p.images : []), ...d.picturesOf(p)].filter((u: unknown): u is string => typeof u === 'string' && !!u))].slice(0, 10);
  const view = (p: any, full: boolean) => {
    const price = d.priceOf(p);
    const was = Math.max(Number(p.compareAtPrice) || 0, Number(p.price) || 0);
    const pics = allPictures(p);
    const origin = d.publicOrigin();
    const stock = Number(p.stock) - Number(p.reservedStock || 0);
    const why = blockedReason(p);
    return {
      id: String(p.id),
      name: String(p.name || ''),
      category: String(p.category || ''),
      brand: String(p.brand || ''),
      price,
      compareAtPrice: was > price ? was : null,
      discountPercent: was > price ? Math.round((1 - price / was) * 100) : 0,
      currency: 'PKR',
      inStock: stock > 0,
      cod: d.codFor(p),
      imageCount: pics.length,
      // public picture addresses where they exist; every picture can also be fetched through /images/:n
      images: pics.map((u) => (u.startsWith('/') ? `${origin}${u}` : /^https?:\/\//.test(u) ? u : null)),
      videoUrl: p.videoUrl ? (String(p.videoUrl).startsWith('/') ? `${origin}${p.videoUrl}` : String(p.videoUrl)) : null,
      url: `${origin}/p/${encodeURIComponent(p.id)}`,
      shortDescription: String(p.shortDescription || '').slice(0, 500),
      ...(full ? { description: String(p.description || '').slice(0, 4000) } : {}),
      sellerName: p.sellerName ? String(p.sellerName) : null,
      updatedAt: p.updatedAt || null,
      postable: !why && stock > 0 && price > 0 && pics.length > 0,
      notPostableReason: why || (stock <= 0 ? 'Out of stock' : price <= 0 ? 'No price' : pics.length ? '' : 'No picture'),
    };
  };

  app.get('/api/internal/marketing/store', guard, (_req, res) => {
    res.json({ name: d.storeName(), url: d.publicOrigin(), currency: 'PKR' });
  });
  // What the marketing app may not do now (it asks about every 30 seconds)
  app.get('/api/internal/marketing/control', guard, (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ off: d.switchedOff() });
  });
  // The store's daily AI videos (made at 3 pm) for the marketing app to post
  app.get('/api/internal/marketing/daily-videos', guard, (_req, res) => {
    const origin = d.publicOrigin();
    res.json({ videos: d.dailyVideos().map((v) => ({ ...v, videoUrl: v.videoUrl.startsWith('/') ? `${origin}${v.videoUrl}` : v.videoUrl })) });
  });
  app.get('/api/internal/marketing/products', guard, (req, res) => {
    const words = String(req.query.q || '').toLowerCase().slice(0, 80).split(/\s+/).filter(Boolean);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));
    const offset = Math.max(0, Number(req.query.offset) || 0);
    const onlyPostable = req.query.postable === '1';
    const list = d
      .liveProducts()
      .filter((p) => words.every((w) => `${p.name} ${p.category} ${p.sku || ''} ${p.brand || ''}`.toLowerCase().includes(w)))
      .map((p) => view(p, false))
      .filter((p) => !onlyPostable || p.postable);
    res.json({ total: list.length, products: list.slice(offset, offset + limit) });
  });
  app.get('/api/internal/marketing/products/:id', guard, (req, res) => {
    const p = d.product(String(req.params.id).slice(0, 128));
    if (!p || p.status !== 'ACTIVE') return res.status(404).json({ error: 'Not found.' });
    res.json({ product: view(p, true) });
  });
  // A product picture's bytes (also pictures kept inside the product itself)
  app.get('/api/internal/marketing/products/:id/images/:n', guard, async (req, res) => {
    const p = d.product(String(req.params.id).slice(0, 128));
    const u = p && p.status === 'ACTIVE' ? allPictures(p)[Number(req.params.n) || 0] : '';
    if (!u) return res.status(404).end();
    if (u.startsWith('data:')) {
      const m = /^data:(image\/[a-z+]+);base64,(.*)$/s.exec(u);
      if (!m) return res.status(404).end();
      return res.type(m[1]).send(Buffer.from(m[2], 'base64'));
    }
    const pic = await loadPicture(u, d.mediaDir, d.localOrigin);
    if (!pic) return res.status(404).end();
    res.type(pic.type).send(pic.buf);
  });
}
