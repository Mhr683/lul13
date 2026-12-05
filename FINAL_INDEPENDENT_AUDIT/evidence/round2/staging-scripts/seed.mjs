// Seeds the STAGING emulators only. Refuses to run against anything else.
// Copies non-personal catalog data from the verified backup and creates synthetic test accounts.
import { createRequire } from 'module';
import fs from 'fs';
import zlib from 'zlib';
import crypto from 'crypto';
const require = createRequire(new URL('./app/package.json', import.meta.url));
const PROJECT = 'demo-anokha-staging';
const DB = 'ai-studio-1469bab5-af17-489c-8d0c-fc6bc6a1f36e';
if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || '') || !/^127\.0\.0\.1:\d+$/.test(process.env.FIREBASE_AUTH_EMULATOR_HOST || '')) {
  console.error('REFUSED: emulator hosts not set'); process.exit(2);
}
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { getAuth } = require('firebase-admin/auth');
const app = initializeApp({ projectId: PROJECT });
if (!app.options.projectId.startsWith('demo-')) { console.error('REFUSED: not a demo project'); process.exit(2); }
const db = getFirestore(app, DB);
const auth = getAuth(app);

const backup = JSON.parse(zlib.gunzipSync(fs.readFileSync(process.argv[2])));
// Only catalog data; no users, orders, tickets, logs, carts, private keys or seller private records
const KEEP = new Set(['products', 'product_private', 'categories', 'counters', 'currency_exchange_rates', 'settings']);
const SELLER_A = 'RFJKdDy1rDWYndNpIA4BvAFnxna2';
const SELLER_B = 'b0gf4eo7l3hYsWv7rkjC827NMJ12';
const scrubConfig = (d) => {
  const out = {};
  for (const [k, v] of Object.entries(d)) {
    if (/telegram|webhook|secret|token|apikey|api_key/i.test(k)) continue;
    if (typeof v === 'string' && /email/i.test(k)) out[k] = 'support@staging.test';
    else if (typeof v === 'string' && /phone|whatsapp/i.test(k)) out[k] = '+920000000000';
    else out[k] = v;
  }
  return out;
};
let n = 0;
let batch = db.batch(); let inBatch = 0;
const put = async (path, data) => { batch.set(db.doc(path), data); n++; if (++inBatch >= 400) { await batch.commit(); batch = db.batch(); inBatch = 0; } };
for (const d of backup.docs) {
  const col = d.path.split('/')[0];
  if (col === 'sellers') {
    const id = d.path.split('/')[1];
    const synthetic = { ...d.data, ownerEmail: `seller.${id.slice(0, 6).toLowerCase()}@staging.test`, ownerName: 'Staging Seller', phone: '+920000000001', socialLinks: {}, csvFiles: [], city: d.data.city ? 'Lahore' : '' };
    if (id === SELLER_A) Object.assign(synthetic, { ownerEmail: 'seller.a@staging.test', status: 'APPROVED' });
    if (id === SELLER_B) Object.assign(synthetic, { ownerEmail: 'seller.b@staging.test', status: 'APPROVED', shopName: d.data.shopName || 'Staging Shop B' });
    await put(d.path, synthetic);
    continue;
  }
  if (!KEEP.has(col)) continue;
  await put(d.path, col === 'settings' ? scrubConfig(d.data) : d.data);
}
await batch.commit();

// Synthetic accounts (passwords random, kept only in the local staging folder)
const accounts = [
  { key: 'customerA', email: 'customer.a@staging.test', role: 'CUSTOMER' },
  { key: 'customerB', email: 'customer.b@staging.test', role: 'CUSTOMER' },
  { key: 'sellerA', email: 'seller.a@staging.test', role: 'CUSTOMER', uid: SELLER_A },
  { key: 'sellerB', email: 'seller.b@staging.test', role: 'CUSTOMER', uid: SELLER_B },
  { key: 'admin', email: 'admin@staging.test', role: 'ADMIN' },
  { key: 'orderManager', email: 'orders@staging.test', role: 'ORDER_MANAGER' },
  { key: 'productManager', email: 'products@staging.test', role: 'PRODUCT_MANAGER' },
  { key: 'superAdmin', email: 'owner@staging.test', role: 'SUPER_ADMIN' },
];
const saved = {};
for (const a of accounts) {
  const password = crypto.randomBytes(12).toString('base64url');
  const u = await auth.createUser({ ...(a.uid ? { uid: a.uid } : {}), email: a.email, emailVerified: true, password, displayName: `Staging ${a.key}` });
  const now = new Date().toISOString();
  await db.doc(`users/${u.uid}`).set({ uid: u.uid, email: a.email, name: `Staging ${a.key}`, role: a.role, createdAt: now, updatedAt: now });
  saved[a.key] = { uid: u.uid, email: a.email, password, role: a.role };
}
await db.doc('admin_config/owner').set({ email: 'owner@staging.test' });
fs.writeFileSync(new URL('./test-accounts.json', import.meta.url), JSON.stringify(saved, null, 2));
const counts = {};
for (const c of [...KEEP, 'sellers', 'users']) counts[c] = (await db.collection(c).count().get()).data().count;
console.log(`seeded ${n} documents; accounts ${Object.keys(saved).length}; counts ${JSON.stringify(counts)}`);
