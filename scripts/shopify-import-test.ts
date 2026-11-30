// Shopify "Products → Export → CSV for Excel" file → Seller Center bulk rows (offline, nothing is uploaded)
// Run: node --import tsx scripts/shopify-import-test.ts
import { parseSellerCsv } from '../src/services/sellerCsv';

const csv = [
  'Handle,Title,Body (HTML),Vendor,Product Category,Type,Tags,Published,Option1 Name,Option1 Value,Option2 Name,Option2 Value,Option3 Name,Option3 Value,Variant SKU,Variant Grams,Variant Inventory Tracker,Variant Inventory Qty,Variant Inventory Policy,Variant Fulfillment Service,Variant Price,Variant Compare At Price,Variant Requires Shipping,Variant Taxable,Variant Barcode,Image Src,Image Position,Image Alt Text,Gift Card,SEO Title,SEO Description,Variant Image,Variant Weight Unit,Status',
  'cotton-tshirt,Cotton T-Shirt,"<p>Soft <b>100% cotton</b>, regular fit</p>",Anokha,Apparel & Accessories > Clothing > Shirts & Tops,T-Shirt,men,TRUE,Color,Black,Size,M,,,TS-BLK-M,250,shopify,5,deny,manual,1499,1999,TRUE,TRUE,,https://cdn.shopify.com/s/files/tshirt-1.jpg,1,,FALSE,,Soft cotton t-shirt,,g,active',
  'cotton-tshirt,,,,,,,,,Black,,L,,,TS-BLK-L,250,shopify,3,deny,manual,1499,1999,TRUE,TRUE,,https://cdn.shopify.com/s/files/tshirt-2.jpg,2,,,,,,g,',
  'cotton-tshirt,,,,,,,,,White,,M,,,TS-WHT-M,250,shopify,0,deny,manual,1599,1999,TRUE,TRUE,,https://cdn.shopify.com/s/files/tshirt-3.jpg,3,,,,,https://cdn.shopify.com/s/files/tshirt-white.jpg,g,',
  'cotton-tshirt,,,,,,,,,,,,,,,,,,,,,,,,,https://cdn.shopify.com/s/files/tshirt-4.jpg,4,,,,,,,',
  'steel-water-bottle,Steel Water Bottle 1L,<p>Keeps water cold for 24 hours</p>,HomePro,,Bottle,,TRUE,Title,Default Title,,,,,BTL-1L,400,shopify,12,deny,manual,1200,,TRUE,TRUE,,https://cdn.shopify.com/s/files/bottle.jpg,1,,FALSE,,,,g,active',
  'old-item,Old Item,<p>Gone</p>,X,,Misc,,FALSE,Title,Default Title,,,,,OLD-1,100,,,deny,manual,500,,TRUE,TRUE,,,,,FALSE,,,,g,archived',
].join('\n');

let ok = true;
const check = (name: string, pass: boolean, detail = '') => {
  ok &&= pass;
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  —  ${detail}` : ''}`);
};

const out = parseSellerCsv(csv, 278.5);
const [shirt, bottle, old] = out.rows;
check('Recognised as a Shopify file, 3 products (not one per line)', out.shopify === true && out.rows.length === 3, `rows ${out.rows.length}`);
check('T-shirt: all 5 pictures in order (incl. variant picture)', shirt.images?.length === 5 && shirt.primaryImage.endsWith('tshirt-1.jpg'), String(shirt.images?.length));
check(
  'T-shirt: 3 choices "Black / M", "Black / L", "White / M", title "Color / Size"',
  shirt.variants?.map((v) => v.name).join('|') === 'Black / M|Black / L|White / M' && shirt.variantTitle === 'Color / Size',
  shirt.variants?.map((v) => v.name).join('|')
);
check('T-shirt: price = cheapest choice, dearer choice keeps its own price', shirt.price === 1499 && shirt.variants?.[2].price === 1599 && shirt.variants?.[0].price === undefined);
check('T-shirt: old price, stock = sum of choices (5+3+0)', shirt.compareAtPrice === 1999 && shirt.stock === 8, `${shirt.compareAtPrice} / ${shirt.stock}`);
check('T-shirt: description without HTML, brand from Vendor, weight 0.25 kg', shirt.description === 'Soft 100% cotton, regular fit', shirt.description);
check('T-shirt: category matched to a store category', shirt.category.length > 1 && !shirt.problem, shirt.category);
check('Bottle: no choices for "Default Title", one picture, stock 12', !bottle.variants && !bottle.images && bottle.primaryImage.endsWith('bottle.jpg') && bottle.stock === 12, bottle.category);
check('Archived / unpublished product comes as a draft', old.status === 'DRAFT' && shirt.status === 'ACTIVE');
check('Brand and weight', shirt.brand === 'Anokha' && shirt.weightKg === 0.25);

// An ordinary CSV is still read the old way
const plain = parseSellerCsv('sku,name,price,category\nA-1,Plain Thing,999,Kitchen\n', 278.5);
check('Ordinary CSV unchanged', !plain.shopify && plain.rows.length === 1 && plain.rows[0].price === 999);

console.log(ok ? '\nAll Shopify import tests passed.' : '\nSome Shopify import tests FAILED.');
process.exit(ok ? 0 : 1);
