// Product feed: a seller's shop name or the store's name is not sent as the brand, a real brand is;
// promotional words ("Top Quality") are left out of the feed title, the rest of the name stays.
// Run: node --import tsx scripts/feed-brand-title-test.ts
import { brandIsShop, feedTitle } from '../server/seo';

let fail = 0;
const check = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` — got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`);
};

check('seller name as brand', brandIsShop({ brand: 'Attractive Shopping Mall', sellerName: 'Attractive Shopping Mall' }), true);
check('shorter form of the seller name', brandIsShop({ brand: 'BKH Lifestyle', sellerName: 'BKH Lifestyle Enterprises' }), true);
check('store name as brand', brandIsShop({ brand: 'Anokha Shopping Hub', sellerName: 'TrendAura' }), true);
check('store name from settings', brandIsShop({ brand: 'My Store', sellerName: 'X' }, 'My Store'), true);
check('real brand kept', brandIsShop({ brand: 'KAYSERIA', sellerName: 'Attractive Shopping Mall' }), false);
check('the first word of the shop name alone counts as the shop', brandIsShop({ brand: 'Attractive', sellerName: 'Attractive Shopping Mall' }), true);
check('brand "Nova" with another shop kept', brandIsShop({ brand: 'Nova', sellerName: 'BKH Lifestyle Enterprises' }), false);
check('empty brand is not a shop', brandIsShop({ brand: '', sellerName: 'A' }), false);

check('"Top Quality" part dropped', feedTitle('12-Inch Multi-Color LCD Writing Tablet | Top Quality | Reusable Drawing & Note-Taking Tool for Kids | Random Colors'), '12-Inch Multi-Color LCD Writing Tablet | Reusable Drawing & Note-Taking Tool for Kids | Random Colors');
check('"Premium Quality" part dropped', feedTitle('8.5-Inch Multi-Color LCD Writing Tablet | Premium Quality  | Reusable Drawing'), '8.5-Inch Multi-Color LCD Writing Tablet | Reusable Drawing');
check('promotion words inside a part dropped', feedTitle('Premium Quality Kids Watch | Blue'), 'Kids Watch | Blue');
check('Free Delivery / Best Price parts dropped', feedTitle('Steel Bottle 1L | Free Delivery | Best Price | Silver'), 'Steel Bottle 1L | Silver');
check('a normal name is unchanged', feedTitle('Nova Electric Lint Remover NLR-208 | High Quality Fabric Shaver for Wool & Clothes'), 'Nova Electric Lint Remover NLR-208 | High Quality Fabric Shaver for Wool & Clothes');
check('the first part is never dropped', feedTitle('Sale | Summer Lawn Suit'), 'Sale | Summer Lawn Suit');
check('a name that is only promotion stays', feedTitle('Top Quality'), 'Top Quality');

console.log(fail ? `\n${fail} failed` : '\nall passed');
process.exit(fail ? 1 : 0);
