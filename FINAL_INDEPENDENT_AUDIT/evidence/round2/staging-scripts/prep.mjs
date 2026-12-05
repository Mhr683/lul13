// STAGING ONLY: adds synthetic test products to the emulator (copies of real catalog rows with new ids).
import { createRequire } from 'module';
const require = createRequire(new URL('./app/package.json', import.meta.url));
if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || '')) { console.error('REFUSED'); process.exit(2); }
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const app = initializeApp({ projectId: 'demo-anokha-staging' });
const db = getFirestore(app, 'ai-studio-1469bab5-af17-489c-8d0c-fc6bc6a1f36e');
const A = 'RFJKdDy1rDWYndNpIA4BvAFnxna2', B = 'b0gf4eo7l3hYsWv7rkjC827NMJ12';
const all = (await db.collection('products').get()).docs.map((d) => d.data());
const phys = all.find((p) => p.sellerId === A && p.status === 'ACTIVE' && (!p.productType || p.productType === 'PHYSICAL') && !(p.variants || []).length);
const dig = all.find((p) => p.productType === 'DIGITAL' && p.status === 'ACTIVE');
const physPriv = (await db.doc(`product_private/${phys.id}`).get()).data() || {};
const digPriv = (await db.doc(`product_private/${dig.id}`).get()).data() || {};
const now = new Date().toISOString();
const mk = async (id, base, priv, over, privOver = {}) => {
  await db.doc(`products/${id}`).set({ ...base, id, sku: id.toUpperCase(), slug: id, name: `Staging ${id}`, createdAt: now, updatedAt: now, ...over });
  await db.doc(`product_private/${id}`).set({ ...priv, ...privOver });
};
await mk('stg-phys-a', phys, physPriv, { sellerId: A, stock: 50, reservedStock: 0, price: 1000, compareAtPrice: 0, status: 'ACTIVE' });
await mk('stg-phys-one', phys, physPriv, { sellerId: A, stock: 1, reservedStock: 0, price: 1000, compareAtPrice: 0, status: 'ACTIVE' });
await mk('stg-phys-b', phys, physPriv, { sellerId: B, sellerName: 'Staging Shop B', stock: 50, reservedStock: 0, price: 2000, compareAtPrice: 0, status: 'ACTIVE' });
await mk('stg-dig-a', dig, digPriv, { sellerId: A, stock: 1000, reservedStock: 0, price: 500, compareAtPrice: 0, status: 'ACTIVE', productType: 'DIGITAL' }, { delivery: { link: 'https://files.staging.test/pattern.pdf', note: 'Staging test file' } });
await mk('stg-dig-nofile', dig, digPriv, { sellerId: A, stock: 1000, reservedStock: 0, price: 500, compareAtPrice: 0, status: 'ACTIVE', productType: 'DIGITAL' }, { delivery: {} });
// Mirror production: the 9 products hidden on the owner's instruction after the backup was taken
const HIDDEN = ['prod-1792036180194-3ste', 'prod-1792036180194-kiu2', 'prod-1792036180196-jnjs', 'prod-1792036180199-h53w', 'prod-1792036180201-c9eo', 'prod-1792036180201-db9o', 'prod-1792036180201-k0oy', 'prod-1792036180201-om6g', 'prod-1792036180201-pg2v'];
for (const id of HIDDEN) await db.doc(`products/${id}`).update({ status: 'DRAFT', updatedAt: now });
await db.doc('products/prod-1793850448413-d6d3').update({ category: "Men's Clothing", subcategory: "Men's Fashion", updatedAt: now });
const active = (await db.collection('products').where('status', '==', 'ACTIVE').count().get()).data().count;
console.log(`active products after mirroring (incl. 5 staging test products): ${active}`);
console.log(`phys base ${phys.id} (${phys.productType || 'PHYSICAL'}), digital base ${dig.id}; base digital has file: ${Boolean(digPriv.delivery?.link || digPriv.delivery?.keys?.length || digPriv.delivery?.note)}`);
