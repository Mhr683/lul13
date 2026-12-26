// Admin → Control: the list of functions fits the code, and the rules do what the page says. Asks nobody, writes only in a
// folder of its own.
//   npx tsx scripts/control-switches-test.ts
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';

const repo = process.cwd();
const own = fs.mkdtempSync(path.join(os.tmpdir(), 'control-test-'));
process.chdir(own); // the switches are kept in .private of the folder the server runs in
const { FUNCTIONS, ELSEWHERE, NOT_SWITCHED, functionById } = await import('../server/controlCatalog');
const sw = await import('../server/functionSwitches');
const { closedForShop, customerGuard, functionOf } = await import('../server/controlCenter');
const { ADMIN_TABS, tabsForRole } = await import('../src/services/adminRoles');

let faults = 0;
const check = (name: string, ok: boolean, seen: unknown = '') => {
  if (!ok) faults++;
  console.log(`${ok ? 'ok   ' : 'WRONG'} ${name}${ok ? '' : `  (${JSON.stringify(seen)?.slice(0, 900)})`}`);
};
const none = (name: string, list: unknown[]) => check(name, list.length === 0, list);

// ------------------------------------------------------------------ the list and the code
const files = ['server.ts', ...fs.readdirSync(path.join(repo, 'server')).filter((f) => f.endsWith('.ts')).map((f) => `server/${f}`)];
const code = Object.fromEntries(files.map((f) => [f, fs.readFileSync(path.join(repo, f), 'utf8')]));
const routes = new Map<string, string>(); // "POST /api/x" → the guards written after it
for (const t of Object.values(code))
  for (const m of t.matchAll(/\b(?:app|d\.app)\.(get|post|put|patch|delete)\(\s*(\[[^\]]*\]|['"`][^'"`]+['"`])\s*,([\s\S]{0,300}?)(?:async\b|=>|function\b|\);)/g))
    for (const p of m[2].matchAll(/['"`]([^'"`]+)['"`]/g)) routes.set(`${m[1].toUpperCase()} ${p[1]}`, m[3]);
check('routes were found', routes.size > 250, routes.size);
const inList = FUNCTIONS.flatMap((f) => (f.routes || []).map(([m, p]) => ({ f, key: `${m} ${p}` })));

check('every id is there once', new Set(FUNCTIONS.map((f) => f.id)).size === FUNCTIONS.length);
none('every route of a function exists', inList.filter((r) => !routes.has(r.key)).map((r) => r.key));
none('every route left out with a reason exists', Object.keys(NOT_SWITCHED).filter((k) => !routes.has(k)));
none('a route belongs to one function only', inList.filter((r, i) => inList.findIndex((x) => x.key === r.key) !== i).map((r) => r.key));
none('functions of a shop pass the check of the shop', inList.filter((r) => r.f.shops && !/requireSeller|requireAdminOrSeller|sellerOnly|ownerOnly/.test(routes.get(r.key) || '')).map((r) => `${r.key}: ${(routes.get(r.key) || '').trim().slice(0, 60)}`));
{
  const staff = /requireAdmin\b|requireSuperAdmin|requireFullAdmin|adminOnly/;
  const prefixes = Object.values(code).flatMap((t) => [...t.matchAll(/app\.use\(\s*['"`](\/api[^'"`]*)['"`]\s*,\s*(?:d\.)?(?:requireAdmin|requireSuperAdmin)\s*\)/g)].map((m) => m[1]));
  const open = [...routes].filter(([k, guard]) => {
    const [method, p] = k.split(' ');
    return method !== 'GET' && !staff.test(guard) && !prefixes.some((x) => p.startsWith(`${x}/`)) && !/^\/api\/(admin|internal|v1)\//.test(p);
  });
  none('every changing route of customers and sellers has a switch or a reason', open.map(([k]) => k).filter((k) => !NOT_SWITCHED[k] && !inList.some((r) => r.key === k)));
}
{
  // Each switch does something: it has routes, or its id is asked for in the code
  const walk = (dir: string): string[] => fs.readdirSync(path.join(repo, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : /\.tsx?$/.test(e.name) ? [`${dir}/${e.name}`] : []));
  const pages = Object.fromEntries([...walk('src'), ...walk('ai-marketing/server')].map((f) => [f, fs.readFileSync(path.join(repo, f), 'utf8')]));
  const all = Object.entries({ ...code, ...pages }).filter(([f]) => !/controlCatalog\.ts$/.test(f));
  const text = all.map(([, t]) => t).join('\n');
  const market = all.filter(([f]) => f.startsWith('ai-marketing/')).map(([, t]) => t).join('\n');
  const asked = (id: string) => (id.startsWith('marketing.') ? new RegExp(`(?:fnOn|can)\\((?:'[a-zA-Z]+', )*'${id.slice(10)}'`).test(market) : text.includes(`'${id}'`));
  none('no switch without effect', FUNCTIONS.filter((f) => !f.routes?.length && !asked(f.id)).map((f) => f.id));
  const used = [...text.matchAll(/(?:fnOn|useOff|isOff|controlled|refuse|offText)\((?:res, )?'((?:store|seller|auto|marketing)\.[a-zA-Z]+)'/g)].map((m) => m[1]);
  none('no unknown id in the code', [...new Set(used)].filter((id) => !functionById(id)));
  const inMarket = [...market.matchAll(/(?:fnOn|can|offText)\(((?:'[a-zA-Z]+'(?:, )?)+)\)/g)].flatMap((m) => [...m[1].matchAll(/'([a-zA-Z]+)'/g)].map((x) => `marketing.${x[1]}`));
  none('no unknown id in the marketing app', [...new Set(inMarket)].filter((id) => !functionById(id)));
  check('customers’ functions are hidden on the pages too', FUNCTIONS.filter((f) => f.program === 'store' && !['store.emailLogin', 'store.bundles', 'store.reviews'].includes(f.id)).every((f) => Object.entries(pages).some(([, t]) => t.includes(`'${f.id}'`))),
    FUNCTIONS.filter((f) => f.program === 'store' && !Object.entries(pages).some(([, t]) => t.includes(`'${f.id}'`))).map((f) => f.id));
}
none('places of other switches are real sections', ELSEWHERE.filter((e) => !ADMIN_TABS.includes(e.tab)).map((e) => e.name));
check('the guide of the section is there', fs.readFileSync(path.join(repo, 'src/data/helpGuides.ts'), 'utf8').includes("'admin.tab.CONTROL'"));

// ------------------------------------------------------------------ the rules
const { cleanSwitches, closedSections, fnOn, offForMarketing, offForPages, offForShop, sectionClosed, switches, useSwitches } = sw;
check('in the beginning everything is on', FUNCTIONS.every((f) => fnOn(f.id)) && offForPages().length === 0 && offForMarketing().length === 0 && offForShop('s1').length === 0);
useSwitches({ off: ['store.likes', 'seller.apply', 'seller.deals', 'marketing.publish', 'nonsense'], shops: { s1: { off: ['seller.codes'], on: ['seller.deals'] }, s2: { off: ['store.orders'] }, __proto__: { off: ['seller.codes'] } }, staff: { MANAGER: ['ORDERS', 'NOPE'], SUPER_ADMIN: ['ORDERS'] } });
check('off for everyone', !fnOn('store.likes') && !fnOn('seller.deals') && !fnOn('seller.deals', 's2'));
check('one shop may although the others may not', fnOn('seller.deals', 's1'));
check('one shop may not although the others may', !fnOn('seller.codes', 's1') && fnOn('seller.codes') && fnOn('seller.codes', 's2'));
check('unknown names and functions that are not per shop are dropped', JSON.stringify(switches()) === JSON.stringify({ off: ['store.likes', 'seller.apply', 'seller.deals', 'marketing.publish'], shops: { s1: { off: ['seller.codes'], on: ['seller.deals'] } }, staff: { MANAGER: ['ORDERS'] } }), switches());
check('the owner is never locked out', !sectionClosed('SUPER_ADMIN', 'ORDERS') && sectionClosed('manager', 'ORDERS') && !sectionClosed('ORDER_MANAGER', 'ORDERS'));
check('only the owner has the section Control', tabsForRole('SUPER_ADMIN').includes('CONTROL') && !['ADMIN', 'MANAGER', 'PRODUCT_MANAGER', 'ORDER_MANAGER', ''].some((r) => tabsForRole(r).includes('CONTROL')));
check('customers’ pages hear nothing about shops, team or marketing', JSON.stringify(offForPages()) === '["store.likes","seller.apply"]', offForPages());
check('a shop hears its own list with names', JSON.stringify(offForShop('s1').map((x) => x.id)) === '["seller.codes"]' && JSON.stringify(offForShop('s2').map((x) => x.id)) === '["seller.deals"]' && offForShop('s2')[0].name === 'Flash deals', [offForShop('s1'), offForShop('s2')]);
check('the marketing app hears its own list', JSON.stringify(offForMarketing()) === '[{"id":"marketing.publish","name":"Posts go out"}]', offForMarketing());
check('a changed copy does not change the switches', (switches().off.push('store.orders'), fnOn('store.orders')));
check('kept on the disk for the next start', JSON.stringify(cleanSwitches(JSON.parse(fs.readFileSync(path.join(own, '.private/function-switches.json'), 'utf8')))) === JSON.stringify(switches()));

const ask = (method: string, url: string, body: any = {}) => ({ method, baseUrl: '', path: url.split('?')[0], body }) as any;
const through = (req: any) => {
  let said: any = 'next';
  const res: any = { code: 200, status: (c: number) => ((res.code = c), res), json: (j: any) => (said = { s: res.code, ...j }) };
  customerGuard(req, res, () => {});
  return said;
};
check('a customer is refused with the reason', through(ask('POST', '/api/products/p1/react?x=1')).s === 403 && through(ask('POST', '/api/products/p1/react')).code === 'SWITCHED_OFF');
check('other letters or a slash at the end do not help', through(ask('POST', '/API/Products/p1/REACT/')).s === 403);
check('everything else passes', through(ask('POST', '/api/products/p1/questions')) === 'next' && through(ask('GET', '/api/catalog/list')) === 'next');
{
  const app = express();
  app.use(customerGuard);
  app.post('/api/products/:id/react', (_req, res) => res.json({ done: true }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const send = (p: string) => new Promise<number>((r) => http.request({ host: '127.0.0.1', port: (server.address() as any).port, method: 'POST', path: p }, (a) => (a.resume(), r(a.statusCode || 0))).end());
  const codes = [await send('/api/products/p1/react'), await send('http://shop.example/api/products/p1/react'), await send('/api/products/p1/react?a=/api/x'), await send('/api//products/p1/react')];
  check('through Express: no way of writing the address reaches a function that is off', codes.join() === '403,403,403,404', codes);
  server.close();
}
useSwitches({ off: ['store.topSellers'] });
check('a list that is off is empty, no error', through(ask('GET', '/api/top-sellers')).s === 200 && through(ask('GET', '/api/top-sellers')).sellers.length === 0 && through(ask('HEAD', '/api/top-sellers')).s === 200);
check('a new product and a changed one are two functions', functionOf('POST', '/api/seller/products', {})?.id === 'seller.addProducts' && functionOf('POST', '/api/seller/products', { id: 'p1' })?.id === 'seller.editProducts');
useSwitches({ off: ['seller.editProducts'] });
check('no way around "change products": assistant, supplier prices, flash deal, coach', ['ai/apply', 'ai/supplier-prices/apply', 'coach/rewrite-all', 'coach/fix-brands', 'coach/autofix', 'coach/video-save', 'products/p1/flash'].every((p) => closedForShop(ask('POST', `/api/seller/${p}`), 's1') === 'seller.editProducts'));
check('the same with other letters or a slash at the end; other addresses are left alone', closedForShop(ask('POST', '/API/Seller/AI/Apply/'), 's1') === 'seller.editProducts' && closedForShop(ask('POST', '/api/seller/products/P1/FLASH/'), 's1') === 'seller.editProducts' && ['/api/seller/ai/apply/x', '/api/seller/products//flash', '/api/admin/ai/apply', '/seller/ai/apply'].every((p) => closedForShop(ask('POST', p), 's1') === '') && closedForShop(ask('GET', '/api/seller/ai/apply'), 's1') === '');
check('new products and taking off sale still work', closedForShop(ask('POST', '/api/seller/products', {}), 's1') === '' && closedForShop(ask('POST', '/api/seller/products/p1/archive'), 's1') === '');
useSwitches({ off: [], shops: { s1: { off: ['seller.helpers'], on: [] } } });
check('helpers of that shop are out, its owner is not', closedForShop(ask('GET', '/api/seller/me'), 's1', true) === 'seller.helpers' && closedForShop(ask('GET', '/api/seller/me'), 's1') === '' && closedForShop(ask('GET', '/api/seller/me'), 's2', true) === '');
useSwitches({ staff: { MANAGER: ['ORDERS'] } });
check('sections of a role', JSON.stringify(closedSections('MANAGER')) === '["ORDERS"]' && closedSections('ADMIN').length === 0);

process.chdir(repo);
fs.rmSync(own, { recursive: true, force: true });
console.log(faults ? `\n${faults} WRONG` : '\nALL OK');
process.exit(faults ? 1 : 0);
