// Offline test of Seller AI → "Supplier prices" matching on the real catalog copy (.cache): reads a
// supplier CSV and prints what WOULD change for one seller. Writes nothing anywhere.
// Run: node --import tsx scripts/supplier-price-test.ts <file.csv> "<seller name>" [profit%] [source]
import fs from 'fs';
import zlib from 'zlib';
import { parseCsvRFC4180, parseNumericPrice } from '../src/validation/validators';
import { cleanSupplierRow, matchSupplierPrices, type SupRow } from '../server/supplierPriceMatch';

const [file, sellerName, profitArg, source] = process.argv.slice(2);
if (!file || !sellerName) throw new Error('usage: supplier-price-test.ts <file.csv> "<seller name>" [profit%] [source]');
const snap = JSON.parse(zlib.gunzipSync(fs.readFileSync('.cache/catalog-snapshot.json.gz')).toString());
const privates = new Map<string, any>((snap.privates as any[]).map((e): [string, any] => (Array.isArray(e) ? [String(e[0]), e[1]] : [String(e.productId), e])));
const products = (snap.products as any[]).filter((p) => p.sellerName === sellerName && p.status !== 'ARCHIVED');

const { rows } = parseCsvRFC4180(fs.readFileSync(file, 'utf8'));
const h = rows[0].map((x) => x.toLowerCase().replace(/[^a-z0-9]/g, ''));
const at = (re: RegExp, bad?: RegExp) => h.findIndex((x) => re.test(x) && !(bad && bad.test(x)));
const c = { name: at(/name|title/), cost: at(/dropship|cost|wholesale/), image: at(/image|picture/), link: at(/link|url/, /image|picture/), sku: at(/sku|code/) };
const supplier = rows
  .slice(1)
  .map((r) =>
    cleanSupplierRow({
      name: r[c.name] || '',
      cost: parseNumericPrice(r[c.cost] || ''),
      images: c.image >= 0 && r[c.image] ? [r[c.image]] : [],
      link: c.link >= 0 ? r[c.link] || '' : '',
      sku: c.sku >= 0 ? r[c.sku] || '' : '',
      source: source || '',
    })
  )
  .filter(Boolean) as SupRow[];

const t = Date.now();
const m = matchSupplierPrices(supplier, products, (id) => privates.get(id), Number(profitArg) || 30);
console.log(`${supplier.length} supplier rows, ${products.length} shop products, ${Date.now() - t} ms`);
console.log(`changes ${m.changes.length}, already right ${m.unchanged}, not sure ${m.unsure.length}, not found ${m.notFound.length}, variants ${m.withVariants.length}, supplier data to save ${m.costs.length}`);
console.log('found by:', m.found);
for (const x of m.changes) console.log(`${x.big ? '⚠ ' : '  '}${x.name.slice(0, 48).padEnd(48)} ${String(x.old).padStart(5)} → ${String(x.price).padStart(5)}  (supplier ${x.cost}) by ${x.how}`);
for (const u of m.unsure) console.log(`NOT SURE  ${u.name.slice(0, 45)}  ~  ${u.maybe.slice(0, 45)}  ${u.score}%`);
