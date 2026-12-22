import type express from 'express';
import { designTexts, isPlain, readDesign, sameDesign, type ShopDesign } from '../src/services/shopDesign';

// The look a seller gives the own shop page (rules: src/services/shopDesign.ts).
//
//   shop_designs/{sellerId}   { design, at, versions: [{ at, design }], removedAt?, removedWhy? }   written only here
//
// Read once after a start and then kept in memory, so opening a shop costs no extra read. Every earlier look is kept
// (the last ten), so the seller can always go back.

type Handler = (req: express.Request, res: express.Response, next: express.NextFunction) => any;
interface Kept {
  design: ShopDesign;
  at: string;
  versions: Array<{ at: string; design: ShopDesign }>;
  /** The store took the last look off */
  removedAt?: string;
  removedWhy?: string;
}

interface Deps {
  adminDb: FirebaseFirestore.Firestore;
  requireSeller: Handler;
  requireAdmin: Handler;
  limitPerIp: (name: string, max: number, windowMs?: number) => Handler;
  /** From the catalog in memory */
  sellerOfProduct: (id: string) => string | undefined;
  /** Contact details in a text customers see (server/orderChat.ts) */
  contactReason: (text: string) => string | null;
}

const MAX_VERSIONS = 10;
const NO_CONTACT = 'Phone numbers, e-mails, links and WhatsApp are not allowed here. Customers write to you through the store. (Number, e-mail ya link likhna mana hai.)';
const LINK = /https?:|www\.|\b[a-z0-9-]+\.(com|pk|net|org|shop|store|link)\b/i;

export function createShopDesigns(d: Deps) {
  const col = () => d.adminDb.collection('shop_designs');
  const all = new Map<string, Kept>();
  let loaded = false;
  let loading: Promise<void> | null = null;
  let tryAgainAt = 0;

  /** Reads them once; after a failure the next try is a minute later */
  const load = async (): Promise<boolean> => {
    if (loaded) return true;
    if (!loading) {
      if (Date.now() < tryAgainAt) return false;
      loading = col()
        .get()
        .then((snap) => {
          for (const x of snap.docs) if (!all.has(x.id)) all.set(x.id, x.data() as Kept);
          loaded = true;
        })
        .catch((err) => {
          tryAgainAt = Date.now() + 60_000;
          console.warn('[shop design] not loaded:', err?.message);
        })
        .finally(() => {
          loading = null;
        });
    }
    await loading;
    return loaded;
  };

  /** What customers see; undefined for a shop with the normal look. The shop page works without it */
  const of = async (sellerId: string): Promise<ShopDesign | undefined> => {
    await load();
    return known(sellerId);
  };
  /** The same without waiting (the page for search engines) */
  const known = (sellerId: string): ShopDesign | undefined => {
    if (!loaded) void load();
    const design = all.get(sellerId)?.design;
    return isPlain(design) ? undefined : design;
  };

  const register = (app: express.Express) => {
    const notNow = (res: express.Response) => res.status(503).json({ error: 'The look of your shop cannot be opened right now. Please try again in a few minutes.' });
    const view = (uid: string) => {
      const k = all.get(uid);
      return { design: k?.design || {}, at: k?.at || '', versions: k?.versions || [], ...(k?.removedAt ? { removedAt: k.removedAt, removedWhy: k.removedWhy || '' } : {}) };
    };

    app.get('/api/seller/shop-design', d.requireSeller, async (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      if (!(await load())) return notNow(res);
      res.json({ success: true, ...view(String((req as any).user.uid)) });
    });

    const busy = new Set<string>();
    app.post('/api/seller/shop-design', d.requireSeller, d.limitPerIp('shop-design', 30), async (req, res) => {
      const uid = String((req as any).user.uid);
      if (busy.has(uid)) return res.status(409).json({ error: 'Your last change is still being saved. Please try again.' });
      busy.add(uid);
      try {
        if (!(await load())) return notNow(res);
        const read = readDesign(req.body?.design, (id) => d.sellerOfProduct(id) === uid);
        if ('error' in read) return res.status(400).json({ error: read.error });
        if (designTexts(read.design).some((t) => LINK.test(t) || d.contactReason(t))) return res.status(400).json({ error: NO_CONTACT });
        const cur = all.get(uid);
        // Two open windows: the second one must not undo what the first one published
        if (String(req.body?.at ?? '') !== (cur?.at || '')) return res.status(409).json({ error: 'The look of your shop was changed in another window. Please open this page again.' });
        if (sameDesign(read.design, cur?.design || {})) return res.json({ success: true, ...view(uid) });
        const next: Kept = {
          design: read.design,
          at: new Date().toISOString(),
          versions: [...(cur && !isPlain(cur.design) ? [{ at: cur.at, design: cur.design }] : []), ...(cur?.versions || [])].slice(0, MAX_VERSIONS),
        };
        await col().doc(uid).set(next);
        all.set(uid, next);
        res.json({ success: true, ...view(uid) });
      } catch (err) {
        console.error('[seller/shop-design] not saved:', err);
        res.status(503).json({ error: 'Could not save. Please try again.' });
      } finally {
        busy.delete(uid);
      }
    });

    // Store team: see whether a shop has its own look, and take it off
    app.get('/api/admin/shop-designs/:id', d.requireAdmin, async (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      if (!(await load())) return notNow(res);
      const k = all.get(String(req.params.id));
      res.json({ success: true, own: Boolean(k && !isPlain(k.design)), at: k?.at || '', removedAt: k?.removedAt || '' });
    });
    app.post('/api/admin/shop-designs/:id/remove', d.requireAdmin, async (req, res) => {
      if (!(await load())) return notNow(res);
      const id = String(req.params.id);
      const cur = all.get(id);
      if (!cur || isPlain(cur.design)) return res.status(404).json({ error: 'This shop has the normal look.' });
      const now = new Date().toISOString();
      // Kept among the earlier looks: the seller can correct it and publish again
      const next: Kept = {
        design: {},
        at: now,
        versions: [{ at: cur.at, design: cur.design }, ...cur.versions].slice(0, MAX_VERSIONS),
        removedAt: now,
        removedWhy: String(req.body?.why ?? '').replace(/\s+/g, ' ').trim().slice(0, 300),
      };
      try {
        await col().doc(id).set(next);
        all.set(id, next);
        res.json({ success: true });
      } catch (err) {
        console.error('[admin/shop-designs] not removed:', err);
        res.status(503).json({ error: 'Could not save. Please try again.' });
      }
    });
  };

  return { register, of, known };
}
