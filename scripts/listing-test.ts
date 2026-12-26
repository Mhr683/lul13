// The listing form of Seller Center: what stops a listing, its quality points, the name advice, and the white
// background check of the main picture (made-up pictures as plain pixels). Asks nobody.
//   npx tsx scripts/listing-test.ts
import fs from 'node:fs';
import { listingProblems, listingQuality, nameHints, type ListingDraft } from '../src/services/listingQuality';
import { suggestCategories } from '../src/data/productCategories';
import { edgeColour, onWhite, whitenBackground, type Pixels } from '../src/services/pictureBackground';

let faults = 0;
const check = (name: string, ok: boolean, seen: unknown = '') => {
  if (!ok) faults++;
  console.log(`${ok ? 'ok   ' : 'WRONG'} ${name}${ok ? '' : `  (${JSON.stringify(seen)})`}`);
};

// ---------------------------------------------------------------- what stops a listing
const good: ListingDraft = {
  name: 'Wireless Bluetooth Earbuds with Charging Case, Black', price: '2499', stock: '12', category: 'Electronics', brandType: 'NONE', brand: '',
  images: ['1', '2', '3', '4', '5'], videoUrl: 'v', shortDescription: 'Small earbuds with a clear sound and a case that charges them three times on the way to work.',
  description: 'Bluetooth 5.4\n30 hours with the case\nTouch buttons\nUSB-C', weightKg: '0.2', dimensions: '6 x 5 x 3 cm',
  info: { material: 'ABS plastic', countryOfOrigin: 'China', warranty: '7 days', howToUse: 'Open the case' }, variants: [], ships: true, countsStock: true, isDownload: false, hasDelivery: false,
};
const fields = (d: ListingDraft, live = true, main: any = 'white', keeps = false) => listingProblems(d, live, main, keeps).map((p) => p.field).join();
const empty: ListingDraft = { ...good, name: '', price: '', stock: '', category: '', brandType: undefined, images: [], videoUrl: '', shortDescription: '', description: '', weightKg: '0.5', dimensions: '', info: {} };
check('a complete listing: nothing stops it', fields(good) === '', fields(good));
check('an empty form: everything that is missing at once', fields(empty, true, 'none') === 'name,price,stock,category,brand,pictures', fields(empty, true, 'none'));
check('a draft does not need a picture', fields({ ...good, images: [] }, false, 'none') === '');
check('another background stops only going live', fields(good, true, 'other') === 'pictures' && fields(good, false, 'other') === '');
check('a live product keeps its old main picture', fields(good, true, 'other', true) === '');
check('a link that cannot be checked stops', fields(good, true, 'unreadable') === 'pictures');
check('still being checked is not called a problem', fields(good, true, 'checking') === '');
check('a service or download needs no white picture', fields({ ...good, ships: false }, true, 'none') === '');
check('branded without a name', fields({ ...good, brandType: 'BRANDED' }) === 'brand');
check('"No brand" with a famous name in the listing', fields({ ...good, name: 'Samsung charger 25W with cable' }) === 'name', fields({ ...good, name: 'Samsung charger 25W with cable' }));
check('a variant without a name', fields({ ...good, variants: [{ name: '', price: '10', sku: '', stock: '0' }] }) === 'variants');
check('variants carry the stock', fields({ ...good, stock: '', variants: [{ name: 'Red', price: '', sku: '', stock: '3' }] }) === '');
check('half pieces are no stock', fields({ ...good, stock: '1.5' }) === 'stock' && fields({ ...good, stock: '-1' }) === 'stock' && fields({ ...good, stock: '0' }) === '');
check('a download needs its file or keys to go live', fields({ ...good, ships: false, countsStock: false, isDownload: true }) === 'details' && fields({ ...good, ships: false, countsStock: false, isDownload: true, hasDelivery: true }) === '');

// ---------------------------------------------------------------- points
const full = listingQuality(good, 'white'), none = listingQuality(empty, 'none');
check('everything filled in: 100', full.score === 100, full);
check('an empty form: 0', none.score === 0, none);
check('the points add up to 100 for a product that ships', full.items.reduce((s, x) => s + x.points, 0) === 100);
check('never above 100 or below 0, never more than a part is worth', [full, none].every((q) => q.score >= 0 && q.score <= 100 && q.items.every((i) => i.got >= 0 && i.got <= i.points)));
check('a service can reach 100 too (no weight, no parcel)', listingQuality({ ...good, ships: false }, 'none').score === 100 && !listingQuality({ ...good, ships: false }, 'none').items.some((i) => i.field === 'weight'));
check('two more pictures give more points', listingQuality({ ...good, images: ['1', '2', '3'] }, 'white').score < full.score);
check('the starting weight 0.5 kg gives no points', listingQuality({ ...good, weightKg: '0.5' }, 'white').score === 95);

// ---------------------------------------------------------------- the name
check('a good name: no advice', nameHints(good.name).length === 0, nameHints(good.name));
check('too short, all capitals, "best", emoji', [['Earbuds', /Short/], ['WIRELESS EARBUDS WITH CHARGING CASE', /CAPITAL/], ['Best wireless earbuds with charging case', /Leave out/], ['Wireless earbuds with a charging case 🔥', /emoji/]].every(([n, re]) => (re as RegExp).test(nameHints(n as string).join(' '))));

// ---------------------------------------------------------------- the category that follows the name
check('a table lamp is lighting, not a tablet or furniture', suggestCategories('Ceramic table lamp with cotton shade')[0] === 'Lighting & LED', suggestCategories('Ceramic table lamp with cotton shade'));
check('a half-typed word leaves no category behind', fs.readFileSync(new URL('../src/components/SellerCenterView.tsx', import.meta.url), 'utf-8').includes('!editing.category || editing.category === guessed.current'));

// ---------------------------------------------------------------- pictures
type Rgb = [number, number, number];
const picture = (back: (x: number, y: number) => Rgb, box: [number, number, number, number] = [60, 60, 140, 140], colour: Rgb = [20, 85, 170], n = 200): Pixels => {
  const data = new Uint8ClampedArray(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) data.set([...(x >= box[0] && x < box[2] && y >= box[1] && y < box[3] ? colour : back(x, y)), 255], (y * n + x) * 4);
  return { width: n, height: n, data };
};
const plain = (r: number, g: number, b: number) => () => [r, g, b] as Rgb;
const pixel = (p: Pixels, x: number, y: number) => [...p.data.slice((y * p.width + x) * 4, (y * p.width + x) * 4 + 3)];
check('product on white: white', onWhite(picture(plain(255, 255, 255))));
check('product touching one side of a white picture: still white', onWhite(picture(plain(255, 255, 255), [60, 40, 200, 200])));
check('grey, red and black backgrounds: not white', [plain(176, 176, 176), plain(192, 48, 32), plain(10, 10, 10)].every((b) => !onWhite(picture(b))));
check('off-white is not pure white yet', !onWhite(picture(plain(232, 230, 226))));
for (const [name, back] of [['off-white', plain(232, 230, 226)], ['grey', plain(176, 176, 176)], ['grey running from light to dark', (x: number, y: number) => [225 - y / 5, 225 - y / 5, 227 - y / 5] as Rgb]] as [string, (x: number, y: number) => Rgb][]) {
  const w = whitenBackground(picture(back));
  check(`${name}: turned white, the product stays as it is`, !!w && onWhite(w) && pixel(w, 3, 3).every((v) => v >= 250) && pixel(w, 100, 100).join() === '20,85,170', w && [pixel(w, 3, 3), pixel(w, 100, 100)]);
}
check('black background: left alone (black products would go with it)', whitenBackground(picture(plain(8, 8, 10))) === null);
check('a room or a pattern: left alone', whitenBackground(picture((x, y) => [(x * 37 + y * 11) % 255, (x * 13 + y * 71) % 255, (x * 5 + y * 29) % 255])) === null);
{
  // White products: a tube on light grey with soft edges, and one that is only seen by its faint outline
  const soft = (bg: number, product: number) => picture((x, y) => {
    const far = Math.max(Math.abs(x - 100), Math.abs(y - 100)) - 40;
    const v = far > 3 ? bg : far < 0 ? product : product + ((bg - product) * far) / 3;
    return [v, v, v];
  }, [0, 0, 0, 0]);
  const tube = whitenBackground(soft(222, 252));
  check('a white tube on light grey is not eaten: left alone, or its edge is still seen', !tube || pixel(tube, 100, 62).every((v) => v <= 253), tube && pixel(tube, 100, 62));
  const pen = whitenBackground(picture((x, y) => { const far = Math.max(Math.abs(x - 100), Math.abs(y - 100)); const v = far > 41 ? 246 : far > 39 ? 230 : 251; return [v, v, v]; }, [0, 0, 0, 0]));
  check('the faint outline of a white product stays', !pen || pixel(pen, 100, 60).every((v) => v <= 246), pen && pixel(pen, 100, 60));
  const round = whitenBackground(picture((x, y) => { const v = 245 - Math.hypot(x - 100, y - 100) * 0.42; return [v, v, v]; }));
  check('light in the middle and dark at the corners: all of it white, or left alone', !round || [[100, 40], [40, 100], [160, 160]].every(([x, y]) => pixel(round, x, y).every((v) => v >= 246)), round && [pixel(round, 100, 40), pixel(round, 40, 100)]);
}
check('a white product on grey keeps its white', (() => { const w = whitenBackground(picture(plain(170, 170, 172), [60, 60, 140, 140], [250, 250, 250])); return !!w && pixel(w, 100, 100).join() === '250,250,250'; })());
check('the colour of the edge is found', edgeColour(picture(plain(176, 170, 160))).colour.join() === '176,170,160', edgeColour(picture(plain(176, 170, 160))));

// ---------------------------------------------------------------- the words and places in the code
const read = (f: string) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf-8');
const view = read('src/components/SellerCenterView.tsx'), server = read('server/marketplace.ts');
check('the form says "Listing name", nowhere "New product" or "Edit product"', view.includes('Listing name *') && !/'(New|Edit) product'|> New product/.test(view));
const kept = view.match(/const KEPT = [\s\S]*?\);/)?.[0] || '';
check('private parts are never kept on the device', ['delivery', 'supplierName', 'supplierCostPrice', 'supplierProductUrl', 'supplierSku', 'brandProofUrl'].every((k) => kept.includes(`'${k}'`)), kept);
const quick = server.slice(server.indexOf("'/api/seller/products/:id/quick'"), server.indexOf("'/api/seller/products/:id/archive'"));
check('quick change: seller only, own product only', /requireSeller, requireConduct/.test(quick) && /p\.sellerId !== uid\) return res\.status\(403\)/.test(quick));
const link = server.slice(server.indexOf("'/api/seller/media/from-link'"), server.indexOf("'/api/seller/media/archive'"));
check('a picture from a link: seller only, public addresses only, checked by its bytes', /requireSeller/.test(link) && /safeFetch\(/.test(link) && /sniffMedia\(body\)/.test(link) && !/[^e]fetch\(/.test(link.replace(/safeFetch\(/g, '')));

console.log(faults ? `\n${faults} WRONG` : '\nALL OK');
process.exit(faults ? 1 : 0);
