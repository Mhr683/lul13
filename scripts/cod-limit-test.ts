// The Cash on Delivery amounts (src/services/codLimit.ts) and that server, checkout and texts all use them. Asks nobody.
//   npx tsx scripts/cod-limit-test.ts
import fs from 'node:fs';
import { codForProduct, codMaxOf, codName, codOver, codProblem, codStoreText, codTextsOf } from '../src/services/codLimit';
import { heroSlides } from '../src/services/heroSlides';
import { offlineSupportReply } from '../server/offlineAnswers';

let faults = 0;
const check = (name: string, ok: boolean, seen: unknown = '') => {
  if (!ok) faults++;
  console.log(`${ok ? 'ok   ' : 'WRONG'} ${name}${ok ? '' : `  (${JSON.stringify(seen)})`}`);
};
const S = { codEnabled: true, codMinOrder: 0, codMaxOrder: 5000 };

{
  const saved = { id: 'x', price: 9000, stock: 3, description: 'A drill.\n\nOrder online in Pakistan with Cash on Delivery.', seoDescription: 'Drill. Cash on Delivery, 7-day returns. Strong.' };
  const dear = codTextsOf(saved, false), again = codTextsOf(dear, true);
  check('a dear product promises no Cash on Delivery', !/cash on delivery/i.test(JSON.stringify(dear)) && dear.description.endsWith('Order online in Pakistan and pay in advance.'), dear);
  check('nothing else of it changes, the saved one stays', dear.price === 9000 && dear.stock === 3 && saved.description.includes('with Cash on Delivery'));
  check('cheaper again: the promise is back', again.description === saved.description, again);
  check('a product within the limit is the very same object', codTextsOf(saved, true) === saved);
  const terms = 'We accept Cash on Delivery (COD), Direct Bank Transfer', faq = 'Yes. Physical products can be paid in cash when the courier delivers them anywhere in Pakistan.', intro = 'Pay with Cash on Delivery or online, get your parcel';
  check('terms, questions and category texts name the amount', [terms, faq, intro].every((x) => codStoreText(x, S).includes('Rs 5,000')), [terms, faq, intro].map((x) => codStoreText(x, S)));
  check('without a limit they stay as they are', [terms, faq, intro].every((x) => codStoreText(x, { codEnabled: true, codMaxOrder: 0 }) === x) && codName({ codMaxOrder: 0 }) === 'Cash on Delivery');
  check('switched off: no promise', !/^Yes|with Cash on Delivery/.test(codStoreText(faq, { codEnabled: false }) + codStoreText(intro, { codEnabled: false })) && codName(S) === 'Cash on Delivery up to Rs 5,000');
}
check('exactly 5,000 goes by Cash on Delivery', codProblem(5000, S) === '');
check('5,001 is paid in advance', /up to Rs 5,000\. A bigger order is paid in advance/.test(codProblem(5001, S)), codProblem(5001, S));
check('5,000.01 is paid in advance', codProblem(5000.01, S) !== '');
check('sums of decimals do not trip the limit', codProblem(1666.67 + 1666.67 + 1666.66, S) === '');
check('5,600 with 700 off is 4,900: Cash on Delivery', codProblem(5600 - 700, S) === '');
check('0 = no limit', codProblem(999999, { ...S, codMaxOrder: 0 }) === '');
check('empty settings = no limit', codProblem(999999, {}) === '' && codProblem(999999, undefined) === '');
check('a wrong value is no limit', codMaxOf({ codMaxOrder: 'x' as any }) === 0 && codMaxOf({ codMaxOrder: -5 }) === 0);
check('smallest amount works too', /from Rs 500/.test(codProblem(499, { ...S, codMinOrder: 500 })) && codProblem(500, { ...S, codMinOrder: 500 }) === '');
check('switched off = never', /switched off/.test(codProblem(100, { ...S, codEnabled: false })));
check('codOver says the same as the rule', !codOver(5000, S) && codOver(5001, S));

check('a product of 376 promises it', codForProduct({ productType: 'PHYSICAL' }, 376, S));
check('a product of 9,788 does not', !codForProduct({ productType: 'PHYSICAL' }, 9788, S));
check('a download never does', !codForProduct({ productType: 'DIGITAL' }, 100, S));

const product = (id: string, price: number) => ({ id, name: id, status: 'ACTIVE', stock: 5, price, compareAtPrice: price * 2, primaryImage: '/x.jpg', createdAt: '2026-12-01' });
const slides = heroSlides([product('cheap', 900), product('dear', 9000)] as any[], [], S as any);
const promos = (id: string) => (slides.find((s: any) => s.product?.id === id) as any)?.promos || [];
check('home banner: cheap product says Cash on Delivery', promos('cheap').includes('Cash on Delivery'), slides.map((s: any) => [s.key, s.promos]));
check('home banner: dear product says Pay in advance', promos('dear').includes('Pay in advance') && !promos('dear').includes('Cash on Delivery'), promos('dear'));

const reply = offlineSupportReply('how can I pay?', { codMaxOrder: 5000 });
check('help chat without AI names the amount', /up to Rs 5,000/.test(reply), reply);
check('help chat without a limit says nothing about it', !/up to/.test(offlineSupportReply('how can I pay?', {})));

// The server must refuse by itself: a request made by hand does not pass through the page
const server = fs.readFileSync(new URL('../server.ts', import.meta.url), 'utf8');
const order = server.slice(server.indexOf("'/api/orders/create'"));
check('the order is checked while it is made', /codProblem\(netSubtotal - discount - promoDiscount, storeSettings/.test(order));
check('and while it waits for the database', /codProblem\(agreedTotal !== undefined/.test(order));
check('the page uses the same amount', /codProblem\(cartSubtotal - discountAmount, settings\)/.test(fs.readFileSync(new URL('../src/components/StorefrontView.tsx', import.meta.url), 'utf8')));

console.log(faults ? `${faults} WRONG` : 'ALL OK');
process.exit(faults ? 1 : 0);
