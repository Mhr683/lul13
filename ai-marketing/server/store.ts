// Client for the store's signed, read-only product feed (server/marketingInternal.ts in the store).
// Only the workspace that is linked to the store (Anokha) may use it.
import crypto from 'crypto';
import { env } from './env';

export type StoreProduct = {
  id: string;
  name: string;
  category: string;
  brand: string;
  price: number;
  compareAtPrice: number | null;
  discountPercent: number;
  currency: string;
  inStock: boolean;
  /** false: paid in advance, so a post must not promise Cash on Delivery */
  cod?: boolean;
  imageCount: number;
  images: (string | null)[];
  videoUrl: string | null;
  url: string;
  shortDescription: string;
  description?: string;
  sellerName: string | null;
  postable: boolean;
  notPostableReason: string;
};

async function call(pathname: string): Promise<Response> {
  const ts = Date.now();
  const sig = crypto.createHmac('sha256', env.storeKey).update(`${ts}\nGET\n${pathname}`).digest('hex');
  const r = await fetch(`${env.storeUrl}${pathname}`, {
    headers: { 'x-marketing-ts': String(ts), 'x-marketing-sig': sig },
    signal: AbortSignal.timeout(20_000),
  });
  if (r.status === 401) throw new Error('The store refused the marketing key (MARKETING_INTERNAL_KEY differs).');
  return r;
}

export const store = {
  /** Functions of this app that the owner switched off (Admin → Control in the store) */
  async switchedOff(): Promise<unknown[]> {
    const r = await call('/api/internal/marketing/control');
    if (!r.ok) throw new Error(`Store switches: HTTP ${r.status}`);
    const { off } = await r.json();
    if (!Array.isArray(off)) throw new Error('Store switches: no list');
    return off;
  },
  async info(): Promise<{ name: string; url: string }> {
    return (await call('/api/internal/marketing/store')).json();
  },
  async products(o: { q?: string; limit?: number; offset?: number; postable?: boolean } = {}): Promise<{ total: number; products: StoreProduct[] }> {
    const p = new URLSearchParams();
    if (o.q) p.set('q', o.q);
    p.set('limit', String(o.limit ?? 30));
    p.set('offset', String(o.offset ?? 0));
    if (o.postable) p.set('postable', '1');
    const r = await call(`/api/internal/marketing/products?${p}`);
    if (!r.ok) throw new Error(`Store products: HTTP ${r.status}`);
    return r.json();
  },
  async product(id: string): Promise<StoreProduct | null> {
    const r = await call(`/api/internal/marketing/products/${encodeURIComponent(id)}`);
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`Store product: HTTP ${r.status}`);
    return (await r.json()).product;
  },
  /** The store's daily AI product videos handed to this app (last 3 days) */
  async dailyVideos(): Promise<{ id: string; day: string; productId: string; productName: string; videoUrl: string; caption: string; createdAt: string }[]> {
    const r = await call('/api/internal/marketing/daily-videos');
    if (!r.ok) throw new Error(`Store daily videos: HTTP ${r.status}`);
    return (await r.json()).videos || [];
  },
  async image(id: string, n: number): Promise<{ buf: Buffer; type: string } | null> {
    const r = await call(`/api/internal/marketing/products/${encodeURIComponent(id)}/images/${n}`);
    if (!r.ok) return null;
    return { buf: Buffer.from(await r.arrayBuffer()), type: (r.headers.get('content-type') || 'image/jpeg').split(';')[0] };
  },
};
