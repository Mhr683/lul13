// Shopify / supplier picture copier (server/importedPictures.ts) with a stand-in database and storage.
// Fetches one real public picture from Shopify's CDN and one from the supplier site; nothing is written to the store.
// Run: node --import tsx scripts/imported-pictures-test.ts
import { startImportedPictureCopier, isShopifyPicture, isImportedPicture } from '../server/importedPictures';

const REAL = 'https://cdn.shopify.com/s/files/1/0533/2089/files/placeholder-images-image_large.png';
const SUPPLIER = 'https://admin.yourmart.pk/storage/uploads/inventory/products/media/9_1758021308.jpg';
const updates: { id: string; data: any }[] = [];
const stored: { bytes: number; ext: string }[] = [];
const products = [
  { id: 'p1', primaryImage: REAL, images: [REAL, 'https://example.com/other.jpg'] },
  { id: 'p2', primaryImage: 'https://cdn.shopify.com/s/files/does-not-exist-12345.jpg', images: [] },
  { id: 'p3', primaryImage: '/media/own.jpg', images: ['/media/own.jpg'] },
  { id: 'p4', primaryImage: SUPPLIER, images: [SUPPLIER] },
];
const fakeDb: any = {
  collection: () => ({ doc: (id: string) => ({ update: async (data: any) => void updates.push({ id, data }) }) }),
};

let ok = true;
const check = (name: string, pass: boolean, detail = '') => {
  ok &&= pass;
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  —  ${detail}` : ''}`);
};

check('Only Shopify CDN links count', isShopifyPicture(REAL) && !isShopifyPicture('https://evil.com/cdn.shopify.com/x.jpg') && !isShopifyPicture('http://cdn.shopify.com/x.jpg'));
check('Supplier host counts; look-alikes and http do not', isImportedPicture(SUPPLIER) && isImportedPicture(REAL) && !isImportedPicture('https://admin.yourmart.pk.evil.com/x.jpg') && !isImportedPicture('http://admin.yourmart.pk/x.jpg') && !isImportedPicture('https://evil.com/admin.yourmart.pk/x.jpg') && !isImportedPicture('/media/own.jpg'));

const copier = startImportedPictureCopier({
  adminDb: fakeDb,
  allProducts: () => products,
  catalogReady: () => true,
  storeMedia: async (buf, ext) => {
    stored.push({ bytes: buf.length, ext });
    return `/media/copy-${stored.length}.${ext}`;
  },
  isQuotaHit: () => false,
});
await copier.round();
const u1 = updates.find((u) => u.id === 'p1');
check('Real Shopify and supplier pictures copied once each (each used twice)', stored.length === 2 && stored.every((s) => s.bytes > 100), JSON.stringify(stored));
// The CDN may serve the same picture as png or jpg, so the copy keeps whatever type arrived
const copyPath = `/media/copy-1.${stored[0]?.ext}`;
check('Product points to the copy; other links kept', u1?.data.primaryImage === copyPath && u1?.data.images[0] === copyPath && u1?.data.images[1] === 'https://example.com/other.jpg', JSON.stringify(u1?.data));
check('Missing picture: product left as it is', !updates.some((u) => u.id === 'p2'));
check('Own pictures never fetched', !updates.some((u) => u.id === 'p3'));
const u4 = updates.find((u) => u.id === 'p4');
check('Supplier product points to its copy', /^\/media\/copy-\d\.\w+$/.test(u4?.data.primaryImage || '') && u4?.data.images[0] === u4?.data.primaryImage, JSON.stringify(u4?.data));

console.log(ok ? '\nAll picture copier tests passed.' : '\nSome picture copier tests FAILED.');
process.exit(ok ? 0 : 1);
