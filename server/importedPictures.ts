// Pictures of products moved from Shopify (Seller Center → CSV / Bulk listing with a Shopify export)
// first point at Shopify's CDN. If the seller closes their Shopify store those links stop working, so
// every few minutes a few of them are copied to this store's own storage (storeMedia: Firebase Storage
// or /media on this server) and the product is changed to the copies.
//
// Only pictures on Shopify's own CDN are fetched (a fixed list of hosts), so a seller cannot make the
// server download from any address. A picture that cannot be copied stays as it is and is tried again
// the next day.

type Doc = Record<string, any>;

export interface ImportedPicturesDeps {
  adminDb: FirebaseFirestore.Firestore;
  allProducts: () => Doc[];
  catalogReady: () => boolean;
  storeMedia: (buffer: Buffer, ext: string, contentType: string) => Promise<string>;
  isQuotaHit: () => boolean;
}

const PRODUCTS_PER_ROUND = 25;
const MAX_BYTES = 8 * 1024 * 1024;
const TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif' };

/** A picture on Shopify's CDN (the only pictures this job fetches) */
export function isShopifyPicture(u: unknown): boolean {
  try {
    const url = new URL(String(u || ''));
    return url.protocol === 'https:' && (url.hostname === 'cdn.shopify.com' || url.hostname === 'cdn.shopifycdn.net');
  } catch {
    return false;
  }
}

export function startImportedPictureCopier(d: ImportedPicturesDeps) {
  const failedAt = new Map<string, number>();
  let running = false;

  const copyOne = async (url: string): Promise<string | null> => {
    const last = failedAt.get(url);
    if (last && Date.now() - last < 24 * 3600_000) return null;
    try {
      const r = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(20_000) });
      const type = String(r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (!r.ok || !TYPES[type]) throw new Error(`HTTP ${r.status} ${type}`);
      if (Number(r.headers.get('content-length') || 0) > MAX_BYTES) throw new Error('too big');
      const buf = Buffer.from(await r.arrayBuffer());
      if (!buf.length || buf.length > MAX_BYTES) throw new Error('empty or too big');
      return await d.storeMedia(buf, TYPES[type], type);
    } catch (err: any) {
      failedAt.set(url, Date.now());
      console.warn(`[imported pictures] could not copy ${url}: ${err?.message}`);
      return null;
    }
  };

  const round = async () => {
    if (running || !d.catalogReady() || d.isQuotaHit()) return;
    running = true;
    try {
      // pictures that failed today wait, so they do not hold up the others
      const due = (u: unknown) => isShopifyPicture(u) && !(Date.now() - (failedAt.get(String(u)) || 0) < 24 * 3600_000);
      const todo = d
        .allProducts()
        .filter((p) => due(p?.primaryImage) || (Array.isArray(p?.images) && p.images.some(due)))
        .slice(0, PRODUCTS_PER_ROUND);
      let changed = 0;
      for (const p of todo) {
        const map = new Map<string, string>();
        const all = [p.primaryImage, ...(Array.isArray(p.images) ? p.images : [])].filter(isShopifyPicture) as string[];
        for (const u of new Set(all)) {
          const copy = await copyOne(u);
          if (copy) map.set(u, copy);
        }
        if (!map.size) continue;
        const swap = (u: string) => map.get(u) || u;
        await d.adminDb
          .collection('products')
          .doc(String(p.id))
          .update({
            primaryImage: swap(String(p.primaryImage || '')),
            images: Array.isArray(p.images) ? p.images.map((u: string) => swap(u)) : [],
            updatedAt: new Date().toISOString(),
          });
        changed++;
      }
      if (changed) console.log(`[imported pictures] copied the Shopify pictures of ${changed} products`);
    } catch (err: any) {
      console.warn('[imported pictures] round failed:', err?.message);
    } finally {
      running = false;
    }
  };

  setTimeout(round, 2 * 60_000).unref?.();
  setInterval(round, 5 * 60_000).unref?.();
  return { round };
}
