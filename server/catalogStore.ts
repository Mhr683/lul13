import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { stripPaymentSecrets } from '../src/services/paymentSecrets';
import { jobsMustWait } from './dbBudget';

// In-memory copy of everything customers browse (products, categories, store settings, active
// coupons, approved reviews) plus the admin-only supplier data. Customers, Seller Center and the
// admin console are served from here, so a visit costs no Firestore reads (the free database allows
// 50,000 reads a day).
//
// Keeping it cheap and running:
// - A compressed snapshot is saved to local disk and to a few Firestore documents (_cache/*). A new
//   server instance (Cloud Run starts them often) loads that in 2-4 reads instead of reading every
//   product again, and serves at once.
// - After that only products / supplier records changed since the snapshot are read (every write
//   sets updatedAt). Once a day the full collections are read again to catch anything missed.
//   "Since" starts a little early and is never later than this server's clock, so a product saved with a
//   wrong clock hides no other change; one that leaves the list of changes is looked at again (deleted, or
//   only an older time on it?) before it leaves the shop.
// - If Firestore stops answering (quota, outage) the last copy keeps being served and the listeners
//   retry later; nothing is cleared.

type Doc = Record<string, any>;
type Mirrored = 'products' | 'product_private';

interface Snapshot {
  v: 1;
  savedAt: string;
  /** When the copy in Firestore was written (or found to be the same) last, and the mark of what is in it */
  remoteSavedAt?: string;
  remoteMark?: string;
  fullSyncAt: string;
  productsSyncedAt: string;
  privateSyncedAt: string;
  products: Doc[];
  privates: [string, Doc][];
  categories: Doc[];
  settings: Doc | null;
  coupons: Doc[];
  reviews: Doc[];
}

const CACHE_COLLECTION = '_cache';
const CHUNK_CHARS = 700_000; // well below Firestore's 1 MB document limit
const FULL_SYNC_EVERY_MS = 24 * 60 * 60 * 1000;
const RETRY_MS = 5 * 60 * 1000;
// Two changes made at the same moment do not always arrive in the order of their times
const OVERLAP_MS = 10 * 60 * 1000;
const SAVE_LOCAL_EVERY_MS = 2 * 60 * 1000;
// The copy in Firestore is for a server that lost its disk (about 650 write units each time, 2026-12-22). It is written
// again only when something in it is different; otherwise only its note (catalog_meta, 1 unit) gets the new times.
const SAVE_REMOTE_EVERY_MS = 15 * 60 * 1000;
const SAVE_REMOTE_WITH_DISK_MS = 12 * 60 * 60 * 1000;

// What the shop's list leaves out: the description comes with the product page and the first search, the rest is
// only used by the server's own pages and the admin
const LIST_LEAVES_OUT = ['description', 'seoDescription', 'seoTitle', 'slug'];
const PACK_AFTER_MS = 15_000;

/** An answer that is the same for every customer, ready to send. `br` follows a little later (see squeeze) */
export interface PackedAnswer {
  json: string;
  etag: string;
  gzip: Buffer;
  br: Buffer | null;
}

/** The same content gives the same mark, in whatever order the fields of a document come */
const markOf = (parts: unknown) =>
  crypto
    .createHash('sha256')
    .update(JSON.stringify(parts, (_k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v)))
    .digest('base64url');

export function createCatalogStore(
  adminDb: FirebaseFirestore.Firestore,
  opts: { toPublic: (p: Doc) => Doc; dir: string; onListenerError?: (err: any) => void }
) {
  const products = new Map<string, Doc>();
  const privates = new Map<string, Doc>();
  let categories: Doc[] = [];
  let settings: Doc | null = null;
  let coupons: Doc[] = [];
  let reviews: Doc[] = [];
  let fullSyncAt = '';
  let productsSyncedAt = '';
  let privateSyncedAt = '';
  let productsReady = false;
  let privateReady = false;
  let dirty = false;
  let lastRemoteSave = 0;
  let remoteMark = '';
  // This start found its copy on the disk, so the disk outlives a restart
  let diskKeeps = false;
  let publicJson: string | null = null;
  let publicGzip: Buffer | null = null;
  let packedList: PackedAnswer | null = null;
  let packedTexts: PackedAnswer | null = null;
  let packTimer: ReturnType<typeof setTimeout> | null = null;
  const unsubs: Record<string, () => void> = {};
  // Told when a product the copy knew as out of stock has stock again (back-in-stock alerts)
  let restockHook: ((product: Doc) => void) | null = null;
  // Told about every product that really changed (null before = new, null after = deleted): API events
  let changeHook: ((before: Doc | null, after: Doc | null) => void) | null = null;
  const tellChange = (before: Doc | null, after: Doc | null) => {
    try {
      changeHook?.(before, after);
    } catch (err: any) {
      console.warn('[Catalog] change hook failed:', err?.message);
    }
  };

  const localFile = path.join(opts.dir, 'catalog-snapshot.json.gz');

  const changed = () => {
    dirty = true;
    remake();
  };
  /** What customers get is made again (the saved copy stays as it is) */
  const remake = () => {
    publicJson = null;
    publicGzip = null;
    packedList = null;
    packedTexts = null;
    if (packTimer) clearTimeout(packTimer);
    packTimer = setTimeout(() => {
      packTimer = null;
      if (productsReady) squeeze(publicList()).then(() => squeeze(publicTexts()));
    }, PACK_AFTER_MS);
    packTimer.unref?.();
  };

  const maxIso = (a: string, b: string) => (b > a ? b : a);
  /** The time of a change, never later than `limit`; '' when it cannot be read */
  const timeOf = (v: unknown, limit = Date.now()) => {
    const t = typeof v === 'string' ? Date.parse(v) : NaN;
    return Number.isFinite(t) ? new Date(Math.min(t, limit)).toISOString() : '';
  };

  // ------------------------------------------------------------------ snapshot load / save

  const applySnapshot = (s: Snapshot) => {
    products.clear();
    for (const p of s.products) products.set(p.id, p);
    privates.clear();
    for (const [id, d] of s.privates) privates.set(id, d);
    categories = s.categories || [];
    settings = s.settings ? stripPaymentSecrets(s.settings) : null;
    coupons = s.coupons || [];
    reviews = s.reviews || [];
    fullSyncAt = s.fullSyncAt || '';
    // (a copy cannot know changes made after it was saved, whatever a product's own time says)
    const saved = Date.parse(s.savedAt) || 0;
    productsSyncedAt = timeOf(s.productsSyncedAt, saved);
    privateSyncedAt = timeOf(s.privateSyncedAt, saved);
    productsReady = true;
    privateReady = true;
    changed();
    dirty = false;
  };

  const byId = (a: Doc, b: Doc) => (String(a.id) < String(b.id) ? -1 : 1);
  const contentMark = () =>
    markOf([
      Array.from(products.values()).sort(byId),
      Array.from(privates.entries()).sort((a, b) => (a[0] < b[0] ? -1 : 1)),
      [...categories].sort(byId),
      settings,
      [...coupons].sort(byId),
      [...reviews].sort(byId),
    ]);

  const buildSnapshot = (): Snapshot => ({
    v: 1,
    remoteSavedAt: new Date(lastRemoteSave).toISOString(),
    remoteMark,
    savedAt: new Date().toISOString(),
    fullSyncAt,
    productsSyncedAt,
    privateSyncedAt,
    products: Array.from(products.values()),
    privates: Array.from(privates.entries()),
    categories,
    settings,
    coupons,
    reviews,
  });

  const loadLocal = (): Snapshot | null => {
    try {
      if (!fs.existsSync(localFile)) return null;
      const s = JSON.parse(zlib.gunzipSync(fs.readFileSync(localFile)).toString('utf8'));
      return s?.v === 1 ? s : null;
    } catch (err: any) {
      console.warn('[Catalog] Local snapshot unreadable:', err?.message);
      return null;
    }
  };

  const loadRemote = async (): Promise<Snapshot | null> => {
    try {
      const meta = await adminDb.collection(CACHE_COLLECTION).doc('catalog_meta').get();
      const chunks = Number(meta.data()?.chunks) || 0;
      if (!chunks) return null;
      const refs = Array.from({ length: chunks }, (_, i) => adminDb.collection(CACHE_COLLECTION).doc(`catalog_${i}`));
      const docs = await adminDb.getAll(...refs);
      const b64 = docs.map((d) => String(d.data()?.data || '')).join('');
      const s = JSON.parse(zlib.gunzipSync(Buffer.from(b64, 'base64')).toString('utf8'));
      if (s?.v !== 1) return null;
      // Nothing was different at a later look: the copy is as good as one made then
      const { same, mark } = meta.data() as Doc;
      return { ...s, ...(same || {}), remoteMark: String(mark || '') };
    } catch (err: any) {
      console.warn('[Catalog] Saved snapshot could not be loaded:', err?.message);
      return null;
    }
  };

  const saveLocal = (packed: Buffer) => {
    try {
      fs.mkdirSync(opts.dir, { recursive: true });
      fs.writeFileSync(localFile + '.tmp', packed);
      fs.renameSync(localFile + '.tmp', localFile);
    } catch (err: any) {
      console.warn('[Catalog] Local snapshot not saved:', err?.message);
    }
  };

  const metaRef = adminDb.collection(CACHE_COLLECTION).doc('catalog_meta');
  const saveRemote = async (packed: Buffer, mark: string) => {
    const b64 = packed.toString('base64');
    const chunks = Math.ceil(b64.length / CHUNK_CHARS);
    const batch = adminDb.batch();
    for (let i = 0; i < chunks; i++) {
      batch.set(adminDb.collection(CACHE_COLLECTION).doc(`catalog_${i}`), { data: b64.slice(i * CHUNK_CHARS, (i + 1) * CHUNK_CHARS) });
    }
    batch.set(metaRef, { chunks, savedAt: new Date().toISOString(), mark });
    await batch.commit();
  };

  const save = async (remote: boolean) => {
    if (!productsReady || !privateReady) return;
    const pack = () => zlib.gzipSync(JSON.stringify(buildSnapshot()));
    if (remote) {
      const mark = contentMark();
      const now = Date.now();
      try {
        if (mark === remoteMark) {
          await metaRef.update({ same: { savedAt: new Date(now).toISOString(), fullSyncAt, productsSyncedAt, privateSyncedAt } });
        } else {
          await saveRemote(pack(), mark);
        }
        remoteMark = mark;
        lastRemoteSave = now;
      } catch (err: any) {
        if (err?.code === 5) remoteMark = ''; // its note is gone: written whole the next time
        console.warn('[Catalog] Snapshot not saved to Firestore:', err?.message);
        saveLocal(pack());
        return;
      }
    }
    saveLocal(pack());
    dirty = false;
  };

  // ------------------------------------------------------------------ listeners

  const retryLater = (name: string, start: () => void, err: any) => {
    opts.onListenerError?.(err);
    console.warn(`[Catalog] ${name} listener stopped (${err?.code || ''} ${err?.message || err}); serving the last copy, retrying in 5 min`);
    unsubs[name]?.();
    delete unsubs[name];
    setTimeout(start, RETRY_MS);
  };

  /** One document as the database has it now (null = deleted). Says whether anything is different from `before` */
  const take = (name: Mirrored, id: string, raw: Doc | null, before: Doc | undefined, tell: boolean): boolean => {
    const map = name === 'products' ? products : privates;
    if (!raw) {
      if (tell && before) tellChange(before, null);
      return map.delete(id);
    }
    const data: Doc = name === 'products' ? { ...raw, id } : raw;
    const was = map.get(id);
    map.set(id, data);
    // The overlap brings back what is known already
    if (before && JSON.stringify(before) === JSON.stringify(data)) return false;
    if (name === 'products' && restockHook && was && Number(was.stock) <= 0 && Number(data.stock) > 0 && data.status === 'ACTIVE') {
      try {
        restockHook(data);
      } catch (err: any) {
        console.warn('[Catalog] restock hook failed:', err?.message);
      }
    }
    if (tell) tellChange(before || null, data);
    return true;
  };

  // Documents being looked at again, with the number of the last look: an answer counts only when nothing
  // newer came in for that document meanwhile
  const looking = { products: new Map<string, number>(), product_private: new Map<string, number>() };
  let looks = 0;
  const lookAgain = async (name: Mirrored, ids: string[]): Promise<void> => {
    if (!ids.length) return;
    const look = ++looks;
    const map = name === 'products' ? products : privates;
    const open = looking[name];
    for (const id of ids) open.set(id, look);
    const mine = () => ids.filter((id) => open.get(id) === look);
    try {
      const col = adminDb.collection(name);
      const found = await adminDb.getAll(...ids.map((id) => col.doc(id)));
      let different = false;
      for (const snap of found) {
        if (open.get(snap.id) !== look) continue;
        open.delete(snap.id);
        const tell = name === 'products' && Boolean(changeHook);
        if (take(name, snap.id, snap.exists ? (snap.data() as Doc) : null, map.get(snap.id), tell)) different = true;
      }
      if (different) changed();
    } catch (err: any) {
      // Not known is not the same as deleted: the last copy stays until the database answers
      opts.onListenerError?.(err);
      console.warn(`[Catalog] ${name}: ${ids.length} could not be looked at again (${err?.code || ''} ${err?.message || err}); trying again in 5 min`);
      setTimeout(() => void lookAgain(name, mine()), RETRY_MS).unref?.();
    }
  };

  // Products and supplier records: everything (full) or only what changed since the snapshot
  const listenCollection = (
    name: Mirrored,
    target: Map<string, Doc>,
    full: boolean,
    since: () => string,
    onSynced: (iso: string) => void,
    onReady: () => void
  ) => {
    const start = () => {
      const col = adminDb.collection(name);
      const whole = full || !since();
      const q = whole ? col : col.where('updatedAt', '>', new Date(Date.parse(since()) - OVERLAP_MS).toISOString());
      let first = true;
      unsubs[name] = q.onSnapshot(
        (snap) => {
          // What was known before this answer. On a first start (no saved copy) nothing is "new"
          const replaces = first && whole;
          const known = name === 'products' && changeHook ? (replaces ? new Map(target) : target) : null;
          const tell = Boolean(known?.size);
          // A full read replaces the copy, so products deleted meanwhile disappear too
          if (replaces) target.clear();
          let latest = since();
          let different = replaces;
          const left: string[] = [];
          for (const ch of snap.docChanges()) {
            const id = ch.doc.id;
            // Out of the list of changes: deleted, or saved with an older time (a slow clock)
            if (ch.type === 'removed' && !whole) {
              left.push(id);
              continue;
            }
            looking[name].delete(id);
            const raw = ch.type === 'removed' ? null : (ch.doc.data() as Doc);
            if (take(name, id, raw, (known || target).get(id), tell)) different = true;
            if (raw) latest = maxIso(latest, timeOf(raw.updatedAt));
          }
          void lookAgain(name, left);
          // Deleted while this server was off: in the saved copy, but not in the full read
          if (tell && known !== target) for (const [id, p] of known!) if (!target.has(id)) tellChange(p, null);
          onSynced(latest);
          if (first) {
            first = false;
            onReady();
            console.log(`[Catalog] ${name}: ${whole ? 'full read' : 'changes only'}, ${snap.size} documents read, ${target.size} in memory`);
          }
          if (different) changed();
        },
        (err) => retryLater(name, start, err)
      );
    };
    start();
  };

  const listenSmall = () => {
    const startCategories = () => {
      unsubs.categories = adminDb.collection('categories').onSnapshot(
        (snap) => {
          categories = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Doc) }));
          changed();
        },
        (err) => retryLater('categories', startCategories, err)
      );
    };
    const startSettings = () => {
      unsubs.settings = adminDb.collection('settings').doc('store_config').onSnapshot(
        (snap) => {
          // Gateway secrets are never sent to the store (they belong in settings_private/payment)
          settings = snap.exists ? stripPaymentSecrets(snap.data() as Doc) : null;
          changed();
        },
        (err) => retryLater('settings', startSettings, err)
      );
    };
    const startCoupons = () => {
      unsubs.coupons = adminDb
        .collection('coupons')
        .where('active', '==', true)
        .onSnapshot(
          (snap) => {
            coupons = snap.docs.map((d) => d.data() as Doc);
            changed();
          },
          (err) => retryLater('coupons', startCoupons, err)
        );
    };
    const startReviews = () => {
      unsubs.reviews = adminDb
        .collection('reviews')
        .where('status', '==', 'APPROVED')
        .onSnapshot(
          (snap) => {
            reviews = snap.docs.map((d) => d.data() as Doc);
            changed();
          },
          (err) => retryLater('reviews', startReviews, err)
        );
    };
    startCategories();
    startSettings();
    startCoupons();
    startReviews();
  };

  const startSync = (full: boolean) => {
    unsubs.products?.();
    unsubs.product_private?.();
    let pending = 2;
    const done = () => {
      if (--pending === 0 && full) {
        fullSyncAt = new Date().toISOString();
        save(true).catch(() => {});
      }
    };
    listenCollection('products', products, full, () => productsSyncedAt, (iso) => (productsSyncedAt = iso), () => {
      productsReady = true;
      done();
    });
    listenCollection('product_private', privates, full, () => privateSyncedAt, (iso) => (privateSyncedAt = iso), () => {
      privateReady = true;
      done();
    });
  };

  // ------------------------------------------------------------------ start

  const start = async () => {
    const local = loadLocal();
    const snap = local || (await loadRemote());
    if (snap) {
      applySnapshot(snap);
      diskKeeps = Boolean(local);
      lastRemoteSave = Date.parse(String(local ? snap.remoteSavedAt : snap.savedAt)) || 0;
      remoteMark = snap.remoteMark || '';
      console.log(`[Catalog] Loaded saved copy from ${local ? 'disk' : 'Firestore'}: ${products.size} products (saved ${snap.savedAt})`);
    }
    const needFull = !snap || !fullSyncAt || Date.now() - Date.parse(fullSyncAt) > FULL_SYNC_EVERY_MS;
    startSync(needFull);
    listenSmall();

    setInterval(() => {
      if (dirty) save(Date.now() - lastRemoteSave > (diskKeeps ? SAVE_REMOTE_WITH_DISK_MS : SAVE_REMOTE_EVERY_MS)).catch(() => {});
    }, SAVE_LOCAL_EVERY_MS).unref?.();
    setInterval(() => {
      // (the daily full read waits for the new day when most of this one is used; changes go on arriving meanwhile)
      if (Date.now() - Date.parse(fullSyncAt || '1970') > FULL_SYNC_EVERY_MS && !jobsMustWait()) startSync(true);
    }, 60 * 60 * 1000).unref?.();

    // Cloud Run stops idle instances with SIGTERM: keep the latest copy for the next one
    process.once('SIGTERM', () => {
      const exit = () => process.exit(0);
      // other modules (e.g. analytics) register last-moment saves in globalThis.__shutdownTasks
      const extra = ((globalThis as any).__shutdownTasks || []) as Array<() => Promise<unknown>>;
      Promise.allSettled([dirty ? save(!diskKeeps) : Promise.resolve(), ...extra.map((f) => f())]).then(exit, exit);
      setTimeout(exit, 6000).unref?.();
    });
  };

  // ------------------------------------------------------------------ reads (no Firestore)

  // A download / software product whose file (link, keys or note) the seller has not added yet cannot
  // be bought (orders/create refuses it); the store shows "Coming soon" instead of Add to Bag. Only this
  // yes/no is public, never the link itself.
  const toPublicMarked = (p: Doc): Doc => {
    const pub = opts.toPublic(p);
    const kind = String(p.productType || '').toUpperCase();
    if (privateReady && (kind === 'DIGITAL' || kind === 'SOFTWARE')) {
      const del = privates.get(p.id)?.delivery;
      if (!del?.link && !del?.keys?.length && !del?.note) return { ...pub, downloadPending: true };
    }
    return pub;
  };

  // ------------------------------------------------------------------ answers for the shop pages

  const pack = (data: unknown): PackedAnswer => {
    const json = JSON.stringify(data);
    return { json, etag: `W/"${crypto.createHash('sha256').update(json).digest('base64url')}"`, gzip: zlib.gzipSync(json), br: null };
  };
  // The smallest form takes about 2 seconds of work: made beside the requests (not in their way), and only once
  // the catalog has been quiet for a moment. Until then the gzip form is sent.
  const squeeze = (a: PackedAnswer) =>
    new Promise<void>((done) => {
      if (a.br) return done();
      const { BROTLI_PARAM_QUALITY, BROTLI_PARAM_SIZE_HINT } = zlib.constants;
      zlib.brotliCompress(a.json, { params: { [BROTLI_PARAM_QUALITY]: 11, [BROTLI_PARAM_SIZE_HINT]: Buffer.byteLength(a.json) } }, (err, out) => {
        if (!err) a.br = out;
        done();
      });
    });
  const activeProducts = () => Array.from(products.values()).filter((p) => p.status === 'ACTIVE');
  const publicList = () => {
    if (!packedList) {
      const list = activeProducts().map((p) => {
        const short = { ...toPublicMarked(p) };
        for (const k of LIST_LEAVES_OUT) delete short[k];
        return short;
      });
      packedList = pack({ success: true, total: list.length, products: list });
    }
    return packedList;
  };
  const publicTexts = () => (packedTexts ||= pack({ texts: Object.fromEntries(activeProducts().map((p) => [p.id, String(opts.toPublic(p).description || '')])) }));

  return {
    start,
    get ready() {
      return productsReady;
    },
    get privateReady() {
      return privateReady;
    },
    /** Live products, customer-safe fields only */
    publicProducts: () => {
      const list: Doc[] = [];
      for (const p of products.values()) if (p.status === 'ACTIVE') list.push(toPublicMarked(p));
      return list;
    },
    publicCatalogResponse: () => {
      if (!publicJson) {
        const all: Doc[] = [];
        for (const p of products.values()) if (p.status === 'ACTIVE') all.push(toPublicMarked(p));
        publicJson = JSON.stringify({ success: true, total: all.length, products: all });
        publicGzip = zlib.gzipSync(publicJson);
      }
      return { json: publicJson, gzip: publicGzip! };
    },
    /** The list the shop pages download: everything needed to show, find and sell, without the long texts */
    publicList,
    /** The descriptions of all live products, by product id */
    publicTexts,
    allProducts: () => Array.from(products.values()),
    product: (id: string) => products.get(id) || null,
    productsOfSeller: (sellerId: string, activeOnly = false) => {
      const list: Doc[] = [];
      for (const p of products.values()) if (p.sellerId === sellerId && (!activeOnly || p.status === 'ACTIVE')) list.push(p);
      return list;
    },
    supplierOf: (id: string) => privates.get(id) || null,
    categories: () => categories,
    settings: () => settings,
    coupons: () => coupons,
    reviews: () => reviews,
    /** Runs when a known out-of-stock product gets stock again (seen by the live listener) */
    setRestockHook: (fn: (product: Doc) => void) => {
      restockHook = fn;
    },
    /** Runs for every product that was added, changed or deleted (seen by the live listener) */
    setChangeHook: (fn: (before: Doc | null, after: Doc | null) => void) => {
      changeHook = fn;
    },
    /** Reads these products again: the admin panel deletes many at once by itself, and the changes-only sync does not see that */
    lookAgain: async (ids: string[]) => {
      await Promise.all([lookAgain('products', ids), lookAgain('product_private', ids)]);
    },
    /** Something outside the products changed what customers see (a shop on a break: server/shopBreak.ts) */
    remake,
    /** Called after the server deletes a product (deletions are not seen by the changes-only sync) */
    removeProduct: (id: string) => {
      const gone = products.get(id);
      if (gone) tellChange(gone, null);
      products.delete(id);
      privates.delete(id);
      changed();
    },
  };
}

export type CatalogStore = ReturnType<typeof createCatalogStore>;
