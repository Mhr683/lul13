import type express from 'express';
import { fnOn } from './functionSwitches';
import crypto from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { bundleState, readBundle, type Bundle, type BundleProduct, type BundleUse } from '../src/services/bundles';

// Bundles: products of one shop together at one price (rules: src/services/bundles.ts; order: server.ts).
//
//   seller_bundles/{id}   one document per bundle, written only here
//
// They are read from the database once after a start and then kept in memory, so the store pages, the carts and the
// orders cost no reads. Browsers cannot read the collection (firestore.rules refuses everything that is not listed).

type Handler = (req: express.Request, res: express.Response, next: express.NextFunction) => any;

interface Deps {
  adminDb: FirebaseFirestore.Firestore;
  requireSeller: Handler;
  requireAdmin: Handler;
  limitPerIp: (name: string, max: number, windowMs?: number) => Handler;
  /** From the catalog in memory */
  productOf: (id: string) => BundleProduct | null | undefined;
}

const MAX_WORKING = 20;
const MAX_ALL = 60;

export function createBundles(d: Deps) {
  const col = () => d.adminDb.collection('seller_bundles');
  const all = new Map<string, Bundle>();
  let loaded = false;
  let loading: Promise<void> | null = null;
  let tryAgainAt = 0;
  let publicList: { at: number; body: string } | null = null;

  /** Reads them once; after a failure the next try is a minute later */
  const load = async (): Promise<boolean> => {
    if (loaded) return true;
    if (!loading) {
      if (Date.now() < tryAgainAt) return false;
      loading = col()
        .get()
        .then((snap) => {
          for (const x of snap.docs) if (!all.has(x.id)) all.set(x.id, { ...(x.data() as Bundle), id: x.id });
          loaded = true;
          publicList = null;
        })
        .catch((err) => {
          tryAgainAt = Date.now() + 60_000;
          console.warn('[bundles] not loaded:', err?.message);
        })
        .finally(() => {
          loading = null;
        });
    }
    await loading;
    return loaded;
  };
  const put = (b: Bundle) => {
    all.set(b.id, b);
    publicList = null;
  };
  const ofShop = (uid: string) => [...all.values()].filter((b) => b.sellerId === uid).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  const withState = (b: Bundle) => ({ ...b, state: bundleState(b, d.productOf) });
  const notNow = (res: express.Response) => res.status(503).json({ error: 'Bundles cannot be opened right now. Please try again in a few minutes.' });

  /** The bundles a customer can buy now whose products are all in this cart: the same ones the store shows */
  const forProducts = async (ids: Iterable<string>): Promise<Bundle[]> => {
    if (!(await load())) return [];
    const have = new Set(ids);
    return [...all.values()].filter((b) => b.parts.every((p) => have.has(p.productId)) && bundleState(b, d.productOf).ok);
  };
  /** Counts the order for the shop's list; an order never waits for it or fails because of it */
  const sold = (uses: BundleUse[]) => {
    for (const u of uses) {
      const b = all.get(u.id);
      if (!b) continue;
      col()
        .doc(u.id)
        .update({ usedCount: FieldValue.increment(1) })
        .then(() => {
          const cur = all.get(u.id);
          if (cur) all.set(u.id, { ...cur, usedCount: (Number(cur.usedCount) || 0) + 1 });
        })
        .catch((err) => console.warn('[bundles] not counted:', err?.message));
    }
  };

  const register = (app: express.Express) => {
    // What the store shows: only bundles a customer can buy now, without anything about sales
    app.get('/api/bundles', d.limitPerIp('bundles', 120), async (_req, res) => {
      if (!fnOn('store.bundles') || !(await load())) {
        res.setHeader('Cache-Control', 'no-store');
        return res.json({ success: true, bundles: [] });
      }
      if (!publicList || Date.now() - publicList.at > 30_000) {
        const list = [...all.values()]
          .filter((b) => bundleState(b, d.productOf).ok)
          .map(({ id, sellerId, name, parts, price }) => ({ id, sellerId, name, parts, price }));
        publicList = { at: Date.now(), body: JSON.stringify({ success: true, bundles: list }) };
      }
      res.setHeader('Cache-Control', 'public, max-age=30');
      res.type('application/json').send(publicList.body);
    });

    app.get('/api/seller/bundles', d.requireSeller, async (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      if (!(await load())) return notNow(res);
      res.json({ success: true, bundles: ofShop((req as any).user.uid).map(withState) });
    });

    // One change of a shop at a time, so two quick presses cannot pass the limits
    const busy = new Set<string>();
    const alone = (work: (req: express.Request, res: express.Response, uid: string) => Promise<any>): Handler => async (req, res) => {
      const uid = String((req as any).user.uid);
      if (busy.has(uid)) return res.status(409).json({ error: 'Your last change is still being saved. Please try again.' });
      busy.add(uid);
      try {
        if (!(await load())) return notNow(res);
        await work(req, res, uid);
      } catch (err) {
        console.error('[seller/bundles] not saved:', err);
        res.status(503).json({ error: 'Could not save. Please try again.' });
      } finally {
        busy.delete(uid);
      }
    };
    const mine = (req: express.Request, uid: string) => {
      const b = all.get(String(req.params.id)); // only bundles that exist are in this list
      return b && b.sellerId === uid ? b : null;
    };
    const workingOf = (uid: string) => ofShop(uid).filter((b) => b.active !== false && !b.stoppedByStore).length;

    app.post(
      '/api/seller/bundles',
      d.requireSeller,
      d.limitPerIp('seller-bundles', 20),
      alone(async (req, res, uid) => {
        const read = readBundle(req.body, uid, d.productOf);
        if ('error' in read) return res.status(400).json({ error: read.error });
        const own = ofShop(uid);
        if (own.length >= MAX_ALL) return res.status(409).json({ error: `A shop can keep ${MAX_ALL} bundles. Please delete one first.` });
        if (workingOf(uid) >= MAX_WORKING) return res.status(409).json({ error: `You already have ${MAX_WORKING} bundles switched on. Please switch one off first.` });
        const b: Bundle = {
          id: `b-${crypto.randomBytes(6).toString('hex')}`,
          ...read.bundle,
          shopName: String((req as any).seller?.shopName || 'Seller').slice(0, 120),
          active: true,
          usedCount: 0,
          createdAt: new Date().toISOString(),
        };
        await col().doc(b.id).create(b);
        put(b);
        res.status(201).json({ success: true, bundle: withState(b) });
      })
    );

    app.post(
      '/api/seller/bundles/:id/active',
      d.requireSeller,
      alone(async (req, res, uid) => {
        const on = req.body?.on;
        if (typeof on !== 'boolean') return res.status(400).json({ error: 'Choose on or off.' });
        const b = mine(req, uid);
        if (!b) return res.status(404).json({ error: 'Bundle not found.' });
        if (on && b.stoppedByStore) return res.status(409).json({ error: 'The store has stopped this bundle. Please write to the store.' });
        if (on && b.active === false && workingOf(uid) >= MAX_WORKING) return res.status(409).json({ error: `You already have ${MAX_WORKING} bundles switched on. Please switch one off first.` });
        await col().doc(b.id).update({ active: on, updatedAt: new Date().toISOString() });
        put({ ...(all.get(b.id) || b), active: on });
        res.json({ success: true, bundle: withState(all.get(b.id)!) });
      })
    );

    // Orders keep the bundle's name and what it took off, so nothing is lost with it
    app.post(
      '/api/seller/bundles/:id/delete',
      d.requireSeller,
      alone(async (req, res, uid) => {
        const b = mine(req, uid);
        if (!b) return res.status(404).json({ error: 'Bundle not found.' });
        await col().doc(b.id).delete();
        all.delete(b.id);
        publicList = null;
        res.json({ success: true });
      })
    );

    // Store team: see the shops' bundles and stop one
    app.get('/api/admin/seller-bundles', d.requireAdmin, async (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      if (!(await load())) return notNow(res);
      const list = [...all.values()].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))).slice(0, 200);
      res.json({ success: true, bundles: list.map((b) => ({ ...withState(b), products: b.parts.map((p) => `${p.qty} × ${d.productOf(p.productId)?.name || 'Product'}`) })) });
    });

    app.post('/api/admin/seller-bundles/:id/stop', d.requireAdmin, async (req, res) => {
      if (!(await load())) return notNow(res);
      const id = String(req.params.id);
      const b = all.get(id);
      if (!b) return res.status(404).json({ error: 'Bundle not found.' });
      try {
        await col().doc(id).update({ active: false, stoppedByStore: true, updatedAt: new Date().toISOString() });
        put({ ...(all.get(id) || b), active: false, stoppedByStore: true });
        res.json({ success: true, bundle: withState(all.get(id)!) });
      } catch (err) {
        console.error('[admin/seller-bundles] stop failed:', err);
        res.status(503).json({ error: 'Could not stop the bundle. Please try again.' });
      }
    });
  };

  /** Something outside the bundles changed what can be bought (a shop on a break) */
  const remake = () => {
    publicList = null;
  };

  return { register, forProducts, sold, remake };
}
