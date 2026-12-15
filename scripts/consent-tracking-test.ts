// Checks the cookie-choice rules of the customer store without a browser or any network:
// GA4 (src/services/ga4.ts) and the Meta Pixel (src/services/metaPixel.ts) on a stand-in page.
//   - before a choice: no Google / Facebook file, no event
//   - "Analytics only": GA4 only; purchase sent once with order number, PKR, value and items
//   - "Accept all": the Pixel too; Purchase once, with the same event id as the server's
//   - "No thanks" later: both stop and their cookies are removed, other cookies stay
// Run: node --import tsx scripts/consent-tracking-test.ts

const results: { name: string; pass: boolean; info: string }[] = [];
const check = (name: string, pass: unknown, info: unknown = '') => results.push({ name, pass: !!pass, info: String(info).slice(0, 200) });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---- stand-in page ----
const store = new Map<string, string>();
const jar = new Map<string, string>();
const scripts: string[] = [];
const win = new EventTarget() as any;
win.location = { pathname: '/', hostname: 'anokhashopinghub.shop', href: 'https://anokhashopinghub.shop/?utm_source=t&phone=0300', origin: 'https://anokhashopinghub.shop', hash: '' };
const doc = new EventTarget() as any;
doc.readyState = 'complete';
doc.visibilityState = 'visible';
doc.title = 'Test page';
doc.head = { appendChild: (s: any) => scripts.push(s.src) };
doc.createElement = () => ({});
Object.defineProperty(doc, 'cookie', {
  get: () => [...jar].map(([k, v]) => `${k}=${v}`).join('; '),
  set: (v: string) => {
    const [pair, ...attrs] = v.split(';');
    const [k, val] = pair.split('=');
    if (attrs.some((a) => /max-age=0/i.test(a.trim()))) jar.delete(k.trim());
    else jar.set(k.trim(), val);
  },
});
Object.assign(globalThis as any, {
  window: win,
  document: doc,
  localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, String(v)), removeItem: (k: string) => store.delete(k) },
});

const { consent } = await import('../src/services/consent');
const { startGa4, ga4 } = await import('../src/services/ga4');
const { startMetaPixel, metaPixel } = await import('../src/services/metaPixel');

const dl = () => (win.dataLayer || []).map((a: any) => Array.from(a)) as any[][];
const events = (name: string) => dl().filter((a) => a[0] === 'event' && a[1] === name);
const fbCalls = () => ((win.fbq?.queue || []) as any[][]).map((a) => Array.from(a));
const item = { id: 'prod-1', name: 'Test product', category: 'Test', price: 1300, quantity: 1 };

startGa4('G-TEST12345');
startMetaPixel('1000000000000001');

// 1. no choice yet
check('notice is needed before any choice', consent.needsChoice());
const def = dl().find((a) => a[0] === 'consent' && a[1] === 'default')?.[2];
check('GA4 consent default: everything denied', def && def.analytics_storage === 'denied' && def.ad_storage === 'denied' && def.ad_user_data === 'denied' && def.ad_personalization === 'denied', JSON.stringify(def));
ga4.viewItem(item);
ga4.purchase('AN-0', 1500, 200, [item]);
metaPixel.viewContent('prod-1');
check('no GA4 event before a choice', dl().filter((a) => a[0] === 'event').length === 0, dl().filter((a) => a[0] === 'event').map((a) => a[1]).join(','));
check('no Pixel before a choice', !win.fbq);

// 2. Analytics only
consent.set({ analytics: 'granted', marketing: 'denied' });
check('"Analytics only": GA4 consent update granted', dl().some((a) => a[0] === 'consent' && a[1] === 'update' && a[2].analytics_storage === 'granted'));
check('"Analytics only": page_view sent, address keeps utm only', events('page_view').length === 1 && !/phone/.test(events('page_view')[0][2].page_location), events('page_view')[0]?.[2]?.page_location);
check('"Analytics only": the order from before the choice is not sent later', events('purchase').length === 0);
ga4.purchase('AN-1001', 1500, 200, [item]);
ga4.purchase('AN-1001', 1500, 200, [item]);
const p = events('purchase');
check('purchase sent once per order number', p.length === 1, p.length);
check('purchase: transaction id, PKR, value, shipping, items', p[0] && p[0][2].transaction_id === 'AN-1001' && p[0][2].currency === 'PKR' && p[0][2].value === 1500 && p[0][2].shipping === 200 && p[0][2].items[0].item_id === 'prod-1' && p[0][2].items[0].price === 1300, JSON.stringify(p[0]?.[2]));
check('purchase has no personal data', p[0] && !/@|\d{10,}|token/i.test(JSON.stringify(p[0][2])));
metaPixel.purchase('AN-1001', 1500, ['prod-1']);
check('"Analytics only": Pixel not loaded, no Purchase', !win.fbq);
check('"Analytics only" leaves the notice closed', !consent.needsChoice());

// 3. Accept all
consent.set({ analytics: 'granted', marketing: 'granted' });
const q1 = fbCalls();
check('"Accept all": Pixel starts with consent grant, init, PageView', q1[0]?.[0] === 'consent' && q1[0]?.[1] === 'grant' && q1.some((c) => c[0] === 'init' && c[1] === '1000000000000001') && q1.some((c) => c[0] === 'track' && c[1] === 'PageView'), JSON.stringify(q1));
metaPixel.purchase('AN-1002', 999, ['prod-1']);
metaPixel.purchase('AN-1002', 999, ['prod-1']);
const fp = fbCalls().filter((c) => c[1] === 'Purchase');
check('Pixel Purchase once, event id = server Conversions API id', fp.length === 1 && fp[0][3]?.eventID === 'order-AN-1002' && fp[0][2].value === 999 && fp[0][2].currency === 'PKR', JSON.stringify(fp));
check('GA4 page_view not repeated by the second choice', events('page_view').length === 1, events('page_view').length);

await sleep(4200);
check('gtag.js requested once with the id', scripts.filter((s) => s.includes('googletagmanager.com/gtag/js?id=G-TEST12345')).length === 1, scripts.join(' | '));
check('fbevents.js requested once', scripts.filter((s) => s.includes('connect.facebook.net/en_US/fbevents.js')).length === 1, scripts.join(' | '));

// 4. "No thanks" later (footer → Cookie settings)
for (const c of ['_ga=1', '_ga_TEST=1', '_gid=1', '_fbp=1', '_fbc=1', 'store_pref=1']) doc.cookie = c;
const before = { ga: events('purchase').length, fb: fbCalls().filter((c) => c[1] === 'Purchase').length };
consent.set({ analytics: 'denied', marketing: 'denied' });
check('withdraw: GA4 consent update denied', dl().some((a) => a[0] === 'consent' && a[1] === 'update' && a[2].analytics_storage === 'denied'));
check('withdraw: Pixel consent revoked', fbCalls().some((c) => c[0] === 'consent' && c[1] === 'revoke'));
check('withdraw: _ga / _gid / _fbp / _fbc removed, other cookies kept', !/_ga|_gid|_fb[pc]/.test(doc.cookie) && /store_pref/.test(doc.cookie), doc.cookie);
ga4.purchase('AN-1003', 500, 0, [item]);
metaPixel.purchase('AN-1003', 500, ['prod-1']);
ga4.addToCart(item);
check('withdraw: no further events', events('purchase').length === before.ga && events('add_to_cart').length === 0 && fbCalls().filter((c) => c[1] === 'Purchase').length === before.fb);

const fail = results.filter((r) => !r.pass);
for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'} ${r.name}${r.pass ? '' : ` — ${r.info}`}`);
console.log(`\n${results.length - fail.length}/${results.length} passed`);
process.exit(fail.length ? 1 : 0);
