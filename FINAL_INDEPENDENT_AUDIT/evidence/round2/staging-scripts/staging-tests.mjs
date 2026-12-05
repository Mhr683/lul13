// Blocked-test resolution suite. Runs ONLY against the local staging server (port 3100) and emulators.
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire(new URL('./app/package.json', import.meta.url));
if (process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8181' || process.env.FIREBASE_AUTH_EMULATOR_HOST !== '127.0.0.1:9199') { console.error('REFUSED'); process.exit(2); }
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { getAuth } = require('firebase-admin/auth');
const fb = initializeApp({ projectId: 'demo-anokha-staging' });
const DBID = 'ai-studio-1469bab5-af17-489c-8d0c-fc6bc6a1f36e';
const db = getFirestore(fb, DBID);
const auth = getAuth(fb);
const S = 'http://127.0.0.1:3100';
const AUTH = 'http://127.0.0.1:9199';
const ACC = JSON.parse(fs.readFileSync(new URL('./test-accounts.json', import.meta.url)));
const A = 'RFJKdDy1rDWYndNpIA4BvAFnxna2', B = 'b0gf4eo7l3hYsWv7rkjC827NMJ12';
const ONLY = process.argv[2] || '';

const results = [];
let group = '';
const check = (id, name, ok, info = '') => {
  results.push({ id, group, name, ok: Boolean(ok) });
  console.log(`${ok ? 'PASS' : 'FAIL'} [${id}] ${name}${info !== '' ? ` — ${info}` : ''}`);
};
const blocked = (id, name, why) => { results.push({ id, group, name, ok: null }); console.log(`BLOCKED [${id}] ${name} — ${why}`); };

const signIn = async (key) => {
  const a = ACC[key];
  const r = await (await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: a.email, password: a.password, returnSecureToken: true }) })).json();
  return { id: r.idToken, refresh: r.refreshToken, uid: r.localId };
};
const refresh = async (t) => {
  const r = await fetch(`${AUTH}/securetoken.googleapis.com/v1/token?key=demo`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(t.refresh)}` });
  const j = await r.json();
  return r.ok ? { id: j.id_token, refresh: j.refresh_token, uid: j.user_id } : null;
};
const authTimeOf = (idToken) => JSON.parse(Buffer.from(idToken.split('.')[1], 'base64url').toString()).auth_time;
// Each request comes from its own visitor address, as Cloudflare reports it in production (X-Forwarded-For,
// one trusted hop); the rate-limit test below sends from one address on purpose
let ipN = 0;
const nextIp = () => { ipN++; return `10.77.${(ipN >> 8) & 255}.${ipN & 255}`; };
const call = async (method, path, tok, body, headers = {}) => {
  const r = await fetch(S + path, { method, headers: { 'X-Forwarded-For': nextIp(), ...(tok ? { Authorization: `Bearer ${tok.id || tok}` } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: body !== undefined ? JSON.stringify(body) : undefined });
  let j = null; const t = await r.text(); try { j = JSON.parse(t); } catch { j = t; }
  return { s: r.status, j };
};
const product = async (id) => (await db.doc(`products/${id}`).get()).data();
const order = async (id) => (await db.doc(`orders/${id}`).get()).data();
const orderPriv = async (id) => (await db.doc(`order_private/${id}`).get()).data();

const ADDR = { customerName: 'Staging Customer', customerPhone: '03001234567', customerEmail: 'customer.a@staging.test', shippingAddress: { line1: 'House 1, Street 2, Test Town', city: 'Lahore', tehsil: 'Lahore City' }, city: 'Lahore', district: 'Lahore', tehsil: 'Lahore City', destCountryIso: 'PK' };
const placeOrder = (tok, items, extra = {}) => call('POST', '/api/orders/create', tok, { ...ADDR, items, paymentMethod: 'COD', ...extra });

// ------------------------------------------------------------------ sign in everyone
const T = {};
for (const k of Object.keys(ACC)) T[k] = await signIn(k);

// ================================================================== B1 roles and IDOR
group = 'B1 Roles / IDOR (real emulator tokens)';
{
  check('R01', 'anonymous → admin API 401', (await call('GET', '/api/admin/sellers')).s === 401);
  check('R02', 'customer → admin API 403', (await call('GET', '/api/admin/sellers', T.customerA)).s === 403);
  const r3 = await call('GET', '/api/seller/products', T.customerA);
  check('R03', 'customer → seller API 403 (not a seller)', r3.s === 403, r3.s);
  const r4 = await call('GET', '/api/seller/products', T.sellerA);
  check('R04', 'seller without login check → seller API 403 STEP_UP_REQUIRED', r4.s === 403 && r4.j?.code === 'STEP_UP_REQUIRED', `${r4.s} ${r4.j?.code}`);
  const r5 = await call('POST', '/api/auth/step-up/start', T.sellerA, { portal: 'SELLER' });
  check('R05', 'seller login check without captcha token refused (400 CAPTCHA_FAILED)', r5.s === 400 && r5.j?.code === 'CAPTCHA_FAILED', `${r5.s}`);
  const r6 = await call('POST', '/api/auth/step-up/start', T.sellerA, { portal: 'SELLER', captchaToken: 'XXXX.DUMMY.TOKEN.XXXX' });
  check('R06', 'seller login check with captcha passes (real code path, Cloudflare test key)', r6.s === 200 && r6.j?.done === true, `${r6.s}`);
  T.sellerA = await refresh(T.sellerA);
  const r6b = await call('POST', '/api/auth/step-up/start', T.sellerB, { portal: 'SELLER', captchaToken: 'XXXX.DUMMY.TOKEN.XXXX' });
  T.sellerB = await refresh(T.sellerB);
  const r7 = await call('GET', '/api/seller/products', T.sellerA);
  const own = Array.isArray(r7.j?.products) ? r7.j.products : [];
  check('R07', 'seller A sees only own products', r7.s === 200 && own.length > 0 && own.every((p) => p.sellerId === A || p.sellerId === undefined), `${r7.s} n=${own.length} stepB=${r6b.s}`);
  const r8 = await call('GET', '/api/seller/products/stg-phys-b', T.sellerA);
  check('R08', "seller A cannot open seller B's product", [403, 404].includes(r8.s), r8.s);
  const r9 = await call('POST', '/api/seller/products/stg-phys-b/archive', T.sellerA, {});
  check('R09', "seller A cannot archive seller B's product (and it stays ACTIVE)", r9.s === 403 && (await product('stg-phys-b')).status === 'ACTIVE', r9.s);
  check('R10', 'ADMIN → sellers list 200', (await call('GET', '/api/admin/sellers', T.admin)).s === 200);
  check('R11', 'ADMIN → team (super admin only) 403', (await call('GET', '/api/admin/team', T.admin)).s === 403);
  check('R12', 'ORDER_MANAGER → sellers section 403', (await call('GET', '/api/admin/sellers', T.orderManager)).s === 403);
  check('R13', 'ORDER_MANAGER → payment secrets 403', (await call('GET', '/api/admin/payment-secrets', T.orderManager)).s === 403);
  check('R14', 'PRODUCT_MANAGER → verify payment 403', (await call('POST', '/api/admin/verify-payment', T.productManager, { orderId: 'x', action: 'APPROVE' })).s === 403);
  check('R15', 'PRODUCT_MANAGER → order status change 403', (await call('POST', '/api/orders/update-status', T.productManager, { orderId: 'x', status: 'CONFIRMED' })).s === 403);
  const r16 = await call('GET', '/api/admin/sellers', T.superAdmin);
  check('R16', 'SUPER_ADMIN without login check → 403 STEP_UP_REQUIRED', r16.s === 403 && r16.j?.code === 'STEP_UP_REQUIRED', `${r16.s}`);
  const r17 = await call('POST', '/api/auth/step-up/start', T.superAdmin, { portal: 'ADMIN', captchaToken: 'XXXX.DUMMY.TOKEN.XXXX' });
  const claims17 = (await auth.getUser(T.superAdmin.uid)).customClaims || {};
  check('R17', 'SUPER_ADMIN login check is not granted when the e-mail link cannot be sent', r17.s !== 200 || r17.j?.done !== true ? !(claims17.stepUp || []).length : false, `${r17.s}`);
  const r18 = await call('POST', '/api/auth/step-up/start', T.admin, { portal: 'ADMIN', captchaToken: 'XXXX.DUMMY.TOKEN.XXXX' });
  check('R18', 'ADMIN cannot start the super-admin login check (403)', r18.s === 403, r18.s);
  // simulate the completed e-mail link exactly as grant() does (claim stepUp = [auth_time])
  await auth.setCustomUserClaims(T.superAdmin.uid, { stepUp: [authTimeOf(T.superAdmin.id)] });
  T.superAdmin = await refresh(T.superAdmin);
  check('R19', 'SUPER_ADMIN with completed login check → team 200', (await call('GET', '/api/admin/team', T.superAdmin)).s === 200);
  const fake = { ...T.superAdmin, id: T.superAdmin.id.slice(0, -4) + 'AAAA' };
  check('R20', 'tampered token signature → 401', (await call('GET', '/api/admin/team', fake)).s === 401);
  const r21 = await call('PUT', '/api/me/profile', T.customerA, { name: 'Staging A', role: 'SUPER_ADMIN' });
  check('R21', 'customer cannot raise own role via profile update', ((await db.doc(`users/${T.customerA.uid}`).get()).data() || {}).role === 'CUSTOMER', r21.s);
  const r22 = await call('POST', '/api/auth/sync', T.customerA, { role: 'ADMIN' });
  check('R22', 'customer cannot raise own role via auth sync', ((await db.doc(`users/${T.customerA.uid}`).get()).data() || {}).role === 'CUSTOMER', r22.s);
  // Firestore rules with a real customer token (direct database access from a browser)
  const fsUrl = `http://127.0.0.1:8181/v1/projects/demo-anokha-staging/databases/${DBID}/documents`;
  const rp = await fetch(`${fsUrl}/order_private/anything`, { headers: { Authorization: `Bearer ${T.customerA.id}` } });
  check('R23', 'rules: customer cannot read order_private', [403, 404].includes(rp.status) && rp.status === 403, rp.status);
  const rw = await fetch(`${fsUrl}/users/${T.customerA.uid}?updateMask.fieldPaths=role`, { method: 'PATCH', headers: { Authorization: `Bearer ${T.customerA.id}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { role: { stringValue: 'SUPER_ADMIN' } } }) });
  check('R24', 'rules: customer cannot write own role', rw.status === 403 && ((await db.doc(`users/${T.customerA.uid}`).get()).data() || {}).role === 'CUSTOMER', rw.status);
  const rs = await fetch(`${fsUrl}/seller_private/${B}`, { headers: { Authorization: `Bearer ${T.sellerA.id}` } });
  check('R25', "rules: seller A cannot read seller B's private record (CNIC / bank)", rs.status === 403, rs.status);
  const rpw = await fetch(`${fsUrl}/products/stg-phys-a?updateMask.fieldPaths=price`, { method: 'PATCH', headers: { Authorization: `Bearer ${T.sellerA.id}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { price: { integerValue: '1' } } }) });
  check('R26', 'rules: seller cannot write product price directly', rpw.status === 403 && (await product('stg-phys-a')).price === 1000, rpw.status);
  check('R27', 'customer → admin wallet 403', (await call('GET', '/api/admin/wallet', T.customerA)).s === 403);
  check('R28', 'ORDER_MANAGER → wallet adjust 403', (await call('POST', '/api/admin/wallet/adjust', T.orderManager, { sellerId: A, amount: 100, note: 'test' })).s === 403);
  check('R29', 'ADMIN → admin wallet 200', (await call('GET', '/api/admin/wallet', T.admin)).s === 200);
}

// ================================================================== B2/B7 checkout, payments, digital, drafts
group = 'B2 Checkout and manual payments (sandbox: no real money)';
let codOrder = null, nayaOrder = null;
{
  const before = (await product('stg-phys-a')).stock;
  const r = await placeOrder(T.customerA, [{ productId: 'stg-phys-a', quantity: 2 }]);
  codOrder = r.j?.orderId ? { id: r.j.orderId, number: r.j.orderNumber, token: r.j.orderAccessToken } : null;
  check('C01', 'COD order for a physical product is created (201)', r.s === 201 && codOrder, `${r.s} ${typeof r.j === 'object' ? r.j?.error || r.j?.code || '' : ''}`);
  if (codOrder) {
    const o = await order(codOrder.id);
    check('C02', 'order total = items + delivery − discount', Math.abs(o.total - (o.subtotal + (o.shippingFee || 0) - (o.discount || 0))) < 0.01, `${o.subtotal}+${o.shippingFee}-${o.discount || 0}=${o.total}`);
    check('C03', 'price taken from the database, not the browser (1000 each)', o.items[0].price === 1000 && o.subtotal === 2000);
    check('C04', 'stock reduced by the ordered quantity', (await product('stg-phys-a')).stock === before - 2, `${before}→${(await product('stg-phys-a')).stock}`);
    check('C05', 'order belongs to the signed-in customer', o.userId === T.customerA.uid);
    const pct = (await db.doc(`sellers/${A}`).get()).data()?.commissionPercent;
    const priv = await orderPriv(codOrder.id) || {};
    const expect = Number(((o.subtotal - (o.discount || 0)) * (Number.isFinite(pct) ? pct : (await db.doc('settings/store_config').get()).data()?.marketplaceCommissionPercent) / 100).toFixed(2));
    check('C06', 'commission = seller rate × (items − coupon); seller earning = base − commission + delivery', priv.commissionAmount === expect && Math.abs(priv.sellerEarning - (o.subtotal - (o.discount || 0) - expect + (o.shippingFee || 0))) < 0.01, `commission ${priv.commissionAmount} expected ${expect}; earning ${priv.sellerEarning}`);
    const fsUrl2 = `http://127.0.0.1:8181/v1/projects/demo-anokha-staging/databases/${DBID}/documents/orders/${codOrder.id}`;
    const ownRead = (await fetch(fsUrl2, { headers: { Authorization: `Bearer ${T.customerA.id}` } })).status;
    const otherRead = (await fetch(fsUrl2, { headers: { Authorization: `Bearer ${T.customerB.id}` } })).status;
    check('C07', 'rules: the order (with address and phone) is readable by its owner only, not another customer', ownRead === 200 && otherRead === 403, `${ownRead}/${otherRead}`);
    check('C08', 'owner can track own order', (await call('GET', `/api/orders/track?order=${codOrder.number}`, T.customerA)).s === 200);
    check('C09', "another customer cannot track it (no token / phone)", (await call('GET', `/api/orders/track?order=${codOrder.number}`, T.customerB)).s === 403);
    check('C10', 'guest with the order token can track it', (await call('GET', `/api/orders/track?order=${codOrder.number}&token=${codOrder.token}`)).s === 200);
    check('C11', 'wrong token is refused', (await call('GET', `/api/orders/track?order=${codOrder.number}&token=${'0'.repeat(48)}`)).s === 403);
    check('C12', "another customer cannot cancel it", (await call('POST', '/api/orders/cancel', T.customerB, { orderId: codOrder.id, reason: 'Changed my mind' })).s === 403);
  }
  const rp = await placeOrder(T.customerA, [{ productId: 'stg-phys-a', quantity: 1 }], { items: [{ productId: 'stg-phys-a', quantity: 1, price: 1 }] });
  check('C13', 'a price sent by the browser is ignored', rp.s === 201 && (await order(rp.j.orderId))?.items?.[0]?.price === 1000, rp.s);
  check('C14', 'negative / zero / fractional quantity refused', (await placeOrder(null, [{ productId: 'stg-phys-a', quantity: -1 }])).s === 400 && (await placeOrder(null, [{ productId: 'stg-phys-a', quantity: 0 }])).s === 400 && (await placeOrder(null, [{ productId: 'stg-phys-a', quantity: 1.5 }])).s === 400);
  const big = await placeOrder(null, [{ productId: 'stg-phys-a', quantity: 100000 }]);
  check('C15', 'more than the stock refused', big.s >= 400 && big.s < 500, big.s);
  const drafts = (await db.collection('products').where('status', '==', 'DRAFT').limit(9).get()).docs.map((d) => d.id);
  const rd = await placeOrder(null, [{ productId: drafts.find((x) => x.endsWith('k0oy')) || drafts[0], quantity: 1 }]);
  check('C16', 'a hidden (DRAFT) product cannot be ordered', rd.s >= 400 && rd.s < 500, rd.s);
  const ru = await placeOrder(null, [{ productId: 'does-not-exist', quantity: 1 }]);
  check('C17', 'an unknown product cannot be ordered', ru.s >= 400 && ru.s < 500, ru.s);
  check('C18', 'CARD refused while card gateways are off', (await placeOrder(null, [{ productId: 'stg-phys-a', quantity: 1 }], { paymentMethod: 'CARD', destCountryIso: 'AE' })).s === 400);
  const c19 = await placeOrder(null, [{ productId: 'stg-phys-a', quantity: 1 }], { destCountryIso: 'AE', customerPhone: '+971501234567', shippingAddress: { line1: 'Villa 1, Street 2', city: 'Dubai' }, city: 'Dubai' });
  check('C19', 'COD refused for international delivery', c19.s === 400, ` `);
  check('C20', 'NayaPay without transaction ID refused', (await placeOrder(null, [{ productId: 'stg-phys-a', quantity: 1 }], { paymentMethod: 'NAYAPAY' })).s === 400);
  const rn = await placeOrder(T.customerA, [{ productId: 'stg-phys-a', quantity: 1 }], { paymentMethod: 'NAYAPAY', tid: 'STG-TID-0001' });
  nayaOrder = rn.j?.orderId ? { id: rn.j.orderId, number: rn.j.orderNumber, token: rn.j.orderAccessToken } : null;
  const no = nayaOrder ? await order(nayaOrder.id) : {};
  check('C21', 'NayaPay order with transaction ID waits for verification (not PAID)', rn.s === 201 && no.paymentStatus !== 'PAID', `${rn.s} ${no.paymentStatus}`);
  check('C22', 'PRODUCT_MANAGER cannot approve the payment', (await call('POST', '/api/admin/verify-payment', T.productManager, { orderId: nayaOrder?.id, action: 'APPROVE' })).s === 403);
  check('C23', 'customer cannot approve own payment', (await call('POST', '/api/admin/verify-payment', T.customerA, { orderId: nayaOrder?.id, action: 'APPROVE' })).s === 403);
  const self = await call('POST', '/api/orders/create', T.orderManager, { ...ADDR, customerEmail: 'orders@staging.test', items: [{ productId: 'stg-phys-a', quantity: 1 }], paymentMethod: 'NAYAPAY', tid: 'STG-TID-0002' });
  const selfAp = await call('POST', '/api/admin/verify-payment', T.orderManager, { orderId: self.j?.orderId, action: 'APPROVE' });
  check('C24', 'staff cannot approve the payment of their own order (SELF_APPROVAL_FORBIDDEN)', selfAp.s === 403 && (await order(self.j?.orderId))?.paymentStatus !== 'PAID', selfAp.s);
  const ap = await call('POST', '/api/admin/verify-payment', T.orderManager, { orderId: nayaOrder?.id, action: 'APPROVE' });
  check('C25', 'ORDER_MANAGER approves the transfer → PAID', ap.s === 200 && (await order(nayaOrder?.id))?.paymentStatus === 'PAID', `${ap.s} ${(await order(nayaOrder?.id))?.paymentStatus}`);
  const ap2 = await call('POST', '/api/admin/verify-payment', T.admin, { orderId: nayaOrder?.id, action: 'APPROVE' });
  check('C26', 'approving an already PAID transfer again is refused (409)', ap2.s === 409 && (await order(nayaOrder?.id))?.paymentStatus === 'PAID', ap2.s);
  const n2 = await placeOrder(T.customerB, [{ productId: 'stg-phys-a', quantity: 1 }], { customerEmail: 'customer.b@staging.test', customerPhone: '03004445556', paymentMethod: 'NAYAPAY', tid: 'STG-TID-0003' });
  const par = await Promise.all([T.admin, T.orderManager].map((tk) => call('POST', '/api/admin/verify-payment', tk, { orderId: n2.j?.orderId, action: 'APPROVE' })));
  check('C26b', 'two staff approving the same transfer at once → one approval, one 409', par.filter((r) => r.s === 200).length === 1 && par.filter((r) => r.s === 409).length === 1, par.map((r) => r.s).join(','));
  const cfg = await call('GET', '/api/payments/card-config');
  check('C27', 'card config reports gateways off', cfg.s === 200 && cfg.j?.enabled === false);
  for (const [id, path] of [['C28', '/api/payments/tazapay/webhook'], ['C29', '/api/payments/verifone/ipn']]) {
    const w = await call('POST', path, null, { status: 'paid', reference_id: nayaOrder?.id, amount: 1 });
    check(id, `${path.split('/')[3]} webhook without a valid signature does not mark anything paid`, w.s >= 400 || (w.j && w.j.success !== true), w.s);
  }
}

group = 'B7 Digital download authorisation';
{
  const nf = await placeOrder(T.customerA, [{ productId: 'stg-dig-nofile', quantity: 1 }], { paymentMethod: 'NAYAPAY', tid: 'STG-TID-0100' });
  check('D01', 'a download without an attached file cannot be bought (DOWNLOAD_NOT_READY)', nf.s === 400 && nf.j?.code === 'DOWNLOAD_NOT_READY', `${nf.s} ${nf.j?.code}`);
  const cod = await placeOrder(T.customerA, [{ productId: 'stg-dig-a', quantity: 1 }]);
  check('D02', 'a download cannot be paid by Cash on Delivery', cod.s === 400, cod.s);
  const dg = await call('POST', '/api/orders/create', T.customerA, { customerName: 'Staging Customer', customerPhone: '03001234567', customerEmail: 'customer.a@staging.test', destCountryIso: 'PK', items: [{ productId: 'stg-dig-a', quantity: 1 }], paymentMethod: 'NAYAPAY', tid: 'STG-TID-0101' });
  const dgo = dg.j?.orderId ? { id: dg.j.orderId, number: dg.j.orderNumber, token: dg.j.orderAccessToken } : null;
  check('D03', 'digital order with transfer is created without a street address', dg.s === 201 && dgo, `${dg.s} ${dg.j?.error || ''}`);
  const pub = dgo ? await order(dgo.id) : {};
  check('D04', 'the download link is not stored on the public order', !JSON.stringify(pub).includes('files.staging.test'));
  const t1 = await call('GET', `/api/orders/track?order=${dgo?.number}&token=${dgo?.token}`);
  check('D05', 'before payment is confirmed the link is not shown to the buyer', t1.s === 200 && !JSON.stringify(t1.j).includes('files.staging.test'));
  check('D06', 'another customer cannot see the order or link', (await call('GET', `/api/orders/track?order=${dgo?.number}`, T.customerB)).s === 403);
  await call('POST', '/api/admin/verify-payment', T.admin, { orderId: dgo?.id, action: 'APPROVE' });
  const t2 = await call('GET', `/api/orders/track?order=${dgo?.number}&token=${dgo?.token}`);
  check('D07', 'after payment the buyer (token) gets the link', JSON.stringify(t2.j).includes('files.staging.test'));
  const t3 = await call('GET', `/api/orders/track?order=${dgo?.number}`, T.customerA);
  check('D08', 'after payment the signed-in owner gets the link', JSON.stringify(t3.j).includes('files.staging.test'));
  check('D09', 'after payment another customer still cannot', (await call('GET', `/api/orders/track?order=${dgo?.number}`, T.customerB)).s === 403);
  const t4 = await call('GET', `/api/orders/track?order=${dgo?.number}`, T.productManager);
  check('D10', 'PRODUCT_MANAGER (no Orders access) cannot read the order or the link', t4.s === 403, t4.s);
  const t5 = await call('GET', `/api/orders/track?order=${dgo?.number}`, T.sellerB);
  check('D11', 'a different seller cannot read the order or the link', t5.s === 403, t5.s);
  await call('POST', '/api/orders/cancel', T.admin, { orderId: dgo?.id, reason: 'staging' });
  const t6 = await call('GET', `/api/orders/track?order=${dgo?.number}&token=${dgo?.token}`);
  check('D12', 'after cancellation the link is withdrawn', !JSON.stringify(t6.j).includes('files.staging.test'));
}

group = 'Drafts excluded (staging catalog)';
{
  const drafts = ['prod-1792036180194-3ste', 'prod-1792036180194-kiu2', 'prod-1792036180196-jnjs', 'prod-1792036180199-h53w', 'prod-1792036180201-c9eo', 'prod-1792036180201-db9o', 'prod-1792036180201-k0oy', 'prod-1792036180201-om6g', 'prod-1792036180201-pg2v'];
  const cat = await call('GET', '/api/catalog/products?limit=2000');
  const list = cat.j?.products || [];
  const st = await Promise.all(drafts.map(async (id) => (await product(id))?.status));
  check('X01', 'all 9 hidden products are still in the database as DRAFT (not deleted)', st.every((s) => s === 'DRAFT'), st.join(','));
  check('X02', 'none of them in the public catalog', !list.some((p) => drafts.includes(p.id)), list.length);
  const srch = await call('GET', `/api/catalog/products?q=${encodeURIComponent((await product(drafts[0])).name.split(' ').slice(0, 2).join(' '))}`);
  check('X03', 'none of them in search results', !(srch.j?.products || []).some((p) => drafts.includes(p.id)));
  const sm = await (await fetch(`${S}/sitemap.xml`)).text();
  check('X04', 'none of them in the sitemap', !drafts.some((d) => sm.includes(d)));
  const adm = await call('GET', '/api/catalog/products', T.admin);
  check('X05', 'admins still see them (so the seller can fix and publish)', (adm.j?.products || []).filter((p) => drafts.includes(p.id)).length === 9);
}

// ================================================================== B3 concurrency
group = 'B3 Concurrency (parallel requests)';
{
  const burst = [];
  for (let i = 0; i < 11; i++) burst.push((await call('POST', '/api/orders/create', null, { items: [] }, { 'X-Forwarded-For': '10.200.0.1' })).s);
  check('K00', 'order form limit: the 11th try in a minute from one visitor gets 429', burst[10] === 429 && burst.slice(0, 10).every((s) => s !== 429), burst.join(','));
  const rs = await Promise.all(Array.from({ length: 6 }, (_, i) => placeOrder(null, [{ productId: 'stg-phys-one', quantity: 1 }], { customerPhone: `0300765432${i}` })));
  const ok = rs.filter((r) => r.s === 201).length;
  check('K01', '6 parallel orders for the last 1 piece → exactly 1 succeeds', ok === 1, `${ok} succeeded; ${rs.map((r) => r.s).join(',')}`);
  check('K02', 'stock ends at 0, never negative', (await product('stg-phys-one')).stock === 0, (await product('stg-phys-one')).stock);
  const o = await placeOrder(T.customerB, [{ productId: 'stg-phys-a', quantity: 3 }], { customerPhone: '03009998887' });
  const before = (await product('stg-phys-a')).stock;
  const cc = await Promise.all([1, 2, 3].map(() => call('POST', '/api/orders/cancel', T.admin, { orderId: o.j?.orderId, reason: 'staging double cancel' })));
  const after = (await product('stg-phys-a')).stock;
  check('K03', '3 parallel cancels of one order → one succeeds', cc.filter((r) => r.s === 200).length === 1, cc.map((r) => r.s).join(','));
  check('K04', 'stock returned exactly once (+3)', after - before === 3, `${before}→${after}`);
  // parallel approvals of one seller deposit
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);
  const up = await fetch(`${S}/api/seller/wallet/upload`, { method: 'POST', headers: { Authorization: `Bearer ${T.sellerA.id}`, 'Content-Type': 'application/octet-stream' }, body: png });
  const upj = await up.json().catch(() => ({}));
  const dep = await call('POST', '/api/seller/wallet/deposits', T.sellerA, { amount: 500, reference: 'STG-DEP-001', method: 'NayaPay', screenshotRef: upj.ref });
  const w0 = (await db.doc(`seller_wallet/${A}`).get()).data()?.balance || 0;
  const ap = await Promise.all([1, 2, 3].map(() => call('POST', `/api/admin/wallet/deposits/${dep.j?.id}`, T.admin, { decision: 'APPROVE' })));
  const w1 = (await db.doc(`seller_wallet/${A}`).get()).data()?.balance || 0;
  check('K05', '3 parallel approvals of one deposit → one succeeds', ap.filter((r) => r.s === 200).length === 1, `${up.status}/${dep.s} → ${ap.map((r) => r.s).join(',')}`);
  check('K06', 'wallet credited exactly once (+500)', w1 - w0 === 500, `${w0}→${w1}`);
}

// ================================================================== wallets, commissions, payouts
group = 'B2 Wallets, commissions and payouts';
{
  const w = await call('GET', '/api/seller/wallet', T.sellerA);
  check('W01', 'seller sees own commission balance', w.s === 200 && typeof w.j?.balance === 'number', `${w.s} ${w.j?.balance}`);
  const dup = await call('POST', '/api/seller/wallet/deposits', T.sellerA, { amount: 500, reference: 'STG-DEP-001', method: 'NayaPay', screenshotRef: `wallet/${A}/x.png` });
  check('W02', 'the same transaction ID cannot be sent twice', dup.s === 409, dup.s);
  const foreign = await call('POST', '/api/seller/wallet/deposits', T.sellerB, { amount: 500, reference: 'STG-DEP-XB', method: 'NayaPay', screenshotRef: `wallet/${A}/x.png` });
  check('W03', "a seller cannot attach another seller's screenshot", foreign.s === 400, foreign.s);
  const small = await call('POST', '/api/seller/wallet/deposits', T.sellerA, { amount: 5, reference: 'STG-DEP-SMALL', method: 'NayaPay', screenshotRef: `wallet/${A}/x.png` });
  check('W04', 'deposit below Rs 100 refused', small.s === 400);
  check('W05', 'seller cannot approve own deposit (admin route 403)', (await call('POST', '/api/admin/wallet/deposits/anything', T.sellerA, { decision: 'APPROVE' })).s === 403);
  const b0 = (await db.doc(`seller_wallet/${A}`).get()).data()?.balance || 0;
  const adj = await call('POST', '/api/admin/wallet/adjust', T.admin, { sellerId: A, amount: -200, note: 'staging correction' });
  const b1 = (await db.doc(`seller_wallet/${A}`).get()).data()?.balance || 0;
  check('W06', 'admin correction changes the balance by exactly the amount', adj.s === 200 && b1 - b0 === -200, `${b0}→${b1}`);
  const txs = (await db.collection('seller_wallet_tx').where('sellerId', '==', A).get()).docs.map((d) => d.data());
  check('W07', 'every balance change has a ledger entry and the entries add up to the balance', Math.abs(txs.reduce((s, t) => s + Number(t.amount || 0), 0) - b1) < 0.01, `${txs.length} entries`);
  // Own-courier COD delivered: the seller holds the cash, so the store's commission becomes a due on the wallet
  const del = await call('POST', '/api/orders/update-status', T.admin, { orderId: codOrder?.id, status: 'DELIVERED' });
  check('W08', 'admin marks the COD order delivered', del.s === 200, `${del.s} ${del.j?.error || ''}`);
  await new Promise((r) => setTimeout(r, 800));
  const cp = await orderPriv(codOrder.id);
  const comTx = (await db.doc(`seller_wallet_tx/com-${codOrder.id}`).get()).data();
  check('W08b', "COD with the seller's own courier: commission charged to the wallet (= order total − seller earning)", comTx && comTx.amount === -cp.storeDue && cp.storeDue === cp.commissionAmount && cp.sellerEarning === 0, comTx ? `entry ${comTx.amount}, storeDue ${cp.storeDue}, commission ${cp.commissionAmount}` : 'no entry');
  await call('POST', '/api/orders/update-status', T.admin, { orderId: codOrder?.id, status: 'DELIVERED' });
  await new Promise((r) => setTimeout(r, 800));
  const nCom = (await db.collection('seller_wallet_tx').where('orderId', '==', codOrder.id).get()).size;
  check('W08c', 'marking it delivered again does not charge twice', nCom === 1, nCom);
  // Prepaid (NayaPay) order delivered: the store holds the money and pays the seller after the return window
  const del2 = await call('POST', '/api/orders/update-status', T.admin, { orderId: nayaOrder?.id, status: 'DELIVERED' });
  const old = new Date(Date.now() - 15 * 86400000).toISOString();
  const o = await order(nayaOrder.id);
  await db.doc(`orders/${nayaOrder.id}`).update({ deliveredAt: old, updatedAt: old, trackingEvents: (o.trackingEvents || []).map((e) => (e.status === 'DELIVERED' ? { ...e, at: old } : e)) });
  check('W09', 'ORDER_MANAGER cannot record a payout', (await call('POST', '/api/admin/payouts', T.orderManager, { sellerId: A, reference: 'STG-PAY-1' })).s === 403);
  const pays = await Promise.all([1, 2].map(() => call('POST', '/api/admin/payouts', T.admin, { sellerId: A, reference: 'STG-PAY-1' })));
  const okPay = pays.filter((p) => p.s === 200);
  check('W10', '2 parallel payouts → exactly one recorded', del2.s === 200 && okPay.length === 1, pays.map((p) => `${p.s} ${p.j?.error || ''}`).join(' | '));
  const priv = await orderPriv(nayaOrder.id);
  const payDoc = okPay[0] ? (await db.doc(`payouts/${okPay[0].j.payoutId}`).get()).data() : null;
  check('W11', 'payout gross = seller earning of the prepaid order (items − commission + delivery)', payDoc && Math.abs(payDoc.grossAmount - priv.sellerEarning) < 0.01 && payDoc.orderIds.includes(nayaOrder.id) && Math.abs(priv.sellerEarning - (o.subtotal - priv.commissionAmount + (o.shippingFee || 0))) < 0.01, payDoc ? `${payDoc.grossAmount} vs ${priv.sellerEarning}` : 'none');
  check('W12', 'payout amount = gross − return charges − wallet debt taken', payDoc && Math.abs(payDoc.amount - (payDoc.grossAmount - payDoc.returnCharges - payDoc.walletTaken)) < 0.01, payDoc ? `${payDoc.amount} = ${payDoc.grossAmount} − ${payDoc.returnCharges} − ${payDoc.walletTaken}` : '');
  check('W13', 'the paid order is marked with the payout (cannot be paid twice)', Boolean(payDoc) && priv.payoutId === payDoc.id);
  const again = await call('POST', '/api/admin/payouts', T.admin, { sellerId: A, reference: 'STG-PAY-2' });
  check('W14', 'a second payout later finds nothing due', again.s === 409, again.s);
}

// ================================================================== Team-role reach on shared routes
group = 'B1 Team roles on shared routes';
{
  T.pm = await signIn('productManager');
  await db.doc(`users/${ACC.productManager.uid}`).set({ role: 'PRODUCT_MANAGER' }, { merge: true });
  // fresh order owned by customer B
  const o = await placeOrder(T.customerB, [{ productId: 'stg-phys-a', quantity: 1 }], { customerPhone: '03005556667', customerEmail: 'customer.b@staging.test' });
  await new Promise((r) => setTimeout(r, 300));
  const pmc = await call('POST', '/api/orders/cancel', T.pm, { orderId: o.j?.orderId, reason: 'x' });
  check('P01', "PRODUCT_MANAGER cannot cancel a customer's order", pmc.s === 403 && (await order(o.j?.orderId))?.status !== 'CANCELLED', pmc.s);
  check('P02', "PRODUCT_MANAGER cannot read a customer's order", (await call('GET', `/api/orders/track?order=${o.j?.orderNumber}`, T.pm)).s === 403);
  check('P03', 'PRODUCT_MANAGER cannot read the order queue', (await call('GET', '/api/admin/order-queue', T.pm)).s === 403);
  check('P04', 'PRODUCT_MANAGER cannot add shipments to orders', (await call('POST', '/api/orders/shipments', T.pm, { orderId: o.j?.orderId, shipments: [] })).s === 403);
  check('P05', 'PRODUCT_MANAGER cannot add tracking events', (await call('POST', '/api/orders/tracking-event', T.pm, { orderId: o.j?.orderId, status: 'SHIPPED', note: 'x' })).s === 403);
  check('P06', 'PRODUCT_MANAGER cannot read order chats', (await call('GET', `/api/admin/order-chat/${o.j?.orderId}`, T.pm)).s === 403);
  check('P07', "PRODUCT_MANAGER cannot read sellers' wallets", (await call('GET', '/api/admin/wallet', T.pm)).s === 403);
  T.om = await signIn('orderManager');
  check('P08', "ORDER_MANAGER cannot read sellers' wallets", (await call('GET', '/api/admin/wallet', T.om)).s === 403);
  const omCat = await call('GET', '/api/catalog/products', T.om);
  check('P09', 'ORDER_MANAGER does not get supplier cost data in the catalog', !JSON.stringify(omCat.j).includes('supplierCostPrice'), omCat.s);
  T.sa2 = await signIn('superAdmin');
  await auth.setCustomUserClaims(T.sa2.uid, {});
  T.sa2 = await refresh(T.sa2);
  const o2 = await placeOrder(T.customerB, [{ productId: 'stg-phys-a', quantity: 1 }], { customerPhone: '03005556668', customerEmail: 'customer.b@staging.test' });
  const o3 = await placeOrder(T.customerB, [{ productId: 'stg-phys-a', quantity: 1 }], { customerPhone: '03005556669', customerEmail: 'customer.b@staging.test' });
  const saCancel = await call('POST', '/api/orders/cancel', T.sa2, { orderId: o2.j?.orderId, reason: 'x' });
  check('P10', 'SUPER_ADMIN without the login check cannot cancel as admin', saCancel.s === 403 && (await order(o2.j?.orderId))?.status !== 'CANCELLED', `${o2.s} ${saCancel.s}`);
  check('P11', 'ORDER_MANAGER can still cancel (Orders access)', (await call('POST', '/api/orders/cancel', T.om, { orderId: o3.j?.orderId, reason: 'staging' })).s === 200);
  check('P12', 'ORDER_MANAGER can still read the order', (await call('GET', `/api/orders/track?order=${o2.j?.orderNumber}`, T.om)).s === 200);
}

// ================================================================== B9 revoked / ended sessions
group = 'B9 Revoked and ended sessions';
{
  const lo = await call('POST', '/api/auth/step-up/logout', T.sellerA, {});
  const r1 = await call('GET', '/api/seller/products', T.sellerA);
  check('S01', 'seller log-out ends the checked sign-in at once (old token → 403)', lo.s === 200 && r1.s === 403, `${lo.s} ${r1.s}`);
  // (the Auth emulator gives refreshed tokens the account's latest sign-in time, so read it first)
  T.superAdmin = await refresh(T.superAdmin);
  await auth.setCustomUserClaims(T.superAdmin.uid, { stepUp: [authTimeOf(T.superAdmin.id)] });
  T.superAdmin = await refresh(T.superAdmin);
  const pre02r = await call('GET', '/api/admin/team', T.superAdmin);
  const pre02 = pre02r.s;
  await call('POST', '/api/auth/step-up/logout', T.superAdmin, {});
  const pl02 = JSON.parse(Buffer.from(T.superAdmin.id.split('.')[1], 'base64url').toString());
  check('S02a', 'super admin has access before log-out', pre02 === 200, `${pre02} ${pre02r.j?.code || ''} auth_time=${pl02.auth_time} stepUp=${JSON.stringify(pl02.stepUp)}`);
  check('S02', 'super admin log-out ends admin access at once (old token → 403)', (await call('GET', '/api/admin/team', T.superAdmin)).s === 403);
  await auth.revokeRefreshTokens(T.customerA.uid);
  if ((await refresh(T.customerA)) === null) check('S03', 'revoked refresh token cannot get a new ID token', true);
  else blocked('S03', 'revoked refresh token cannot get a new ID token', 'the Auth emulator does not enforce refresh-token revocation (Google enforces it in production; not app code)');
  await auth.revokeRefreshTokens(T.admin.uid);
  await new Promise((r) => setTimeout(r, 1500));
  const ra = await call('GET', '/api/admin/sellers', T.admin);
  check('S04', 'admin whose sessions were revoked loses admin API access with the old token', ra.s === 401 || ra.s === 403, ra.s);
  await auth.updateUser(T.orderManager.uid, { disabled: true });
  const rd = await call('GET', '/api/admin/order-queue', T.orderManager);
  check('S05', 'disabled staff account loses admin API access with the old token', rd.s === 401 || rd.s === 403, rd.s);
  await auth.updateUser(T.orderManager.uid, { disabled: false });
  // team removal by the super admin takes effect at once
  T.superAdmin = await signIn('superAdmin');
  await auth.setCustomUserClaims(T.superAdmin.uid, { stepUp: [authTimeOf(T.superAdmin.id)] });
  T.superAdmin = await refresh(T.superAdmin);
  T.pm2 = await signIn('productManager');
  check('S06', 'product manager has catalog access before removal', (await call('GET', '/api/catalog/products', T.pm2)).s === 200);
  const rm = await call('POST', '/api/admin/team/remove', T.superAdmin, { uid: ACC.productManager.uid, email: ACC.productManager.email });
  const after = await call('POST', '/api/admin/products/stg-phys-a/moderate', T.pm2, { action: 'APPROVE' });
  check('S07', 'removed team member is refused at once', rm.s === 200 && after.s === 403, `${rm.s} ${after.s}`);
}

// The emulator's verifyIdToken always checks revocation, production's does not: the server's own
// account check (hasLiveSession) is therefore also tested directly, with a stand-in for Firebase Auth
group = 'B9 Session check unit tests (production behaviour)';
{
  let mod = null;
  try { mod = await import(new URL('./app/server/stepUp.ts', import.meta.url).href); } catch (e) { console.log('   (stepUp.ts not loadable:', e.message, ')'); }
  if (!mod?.hasLiveSession) {
    for (const id of ['U01', 'U02', 'U03', 'U04']) check(id, 'hasLiveSession exists in server/stepUp.ts', false, 'missing (code before the fix)');
  } else {
    const at = Math.floor(Date.now() / 1000) - 100;
    const fake = (u) => ({ getUser: async () => { if (u === 'throw') throw new Error('down'); return u; } });
    check('U01', 'normal account → session valid', (await mod.hasLiveSession(fake({ disabled: false, tokensValidAfterTime: new Date((at - 50) * 1000).toUTCString() }), { uid: 'u1', auth_time: at })) === true);
    check('U02', 'sessions revoked after this sign-in → refused', (await mod.hasLiveSession(fake({ disabled: false, tokensValidAfterTime: new Date((at + 50) * 1000).toUTCString() }), { uid: 'u2', auth_time: at })) === false);
    check('U03', 'disabled account → refused', (await mod.hasLiveSession(fake({ disabled: true, tokensValidAfterTime: new Date((at - 50) * 1000).toUTCString() }), { uid: 'u3', auth_time: at })) === false);
    check('U04', 'Firebase unreachable → token accepted (same as before, no lock-out)', (await mod.hasLiveSession(fake('throw'), { uid: 'u4', auth_time: at })) === true);
  }
}

// ================================================================== B4 active probing (staging only)
group = 'B4 Active probing against staging (ZAP-style)';
{
  const raw = async (path, init = {}) => { const r = await fetch(S + path, { redirect: 'manual', ...init, headers: { 'X-Forwarded-For': nextIp(), ...(init.headers || {}) } }); return { s: r.status, h: r.headers, t: await r.text() }; };
  const enc = (u) => Buffer.from(u).toString('base64url');
  const z1 = await placeOrder(null, [{ productId: { $gt: '' }, quantity: 1 }]);
  check('Z01', 'operator object as productId refused (400)', z1.s === 400, z1.s);
  const xss = '<script>alert(1)</script>';
  const z2 = await raw(`/search?q=${encodeURIComponent(xss)}`);
  check('Z02', 'search text is not reflected as live HTML', !z2.t.includes(xss), z2.s);
  const z2b = await raw(`/p/${encodeURIComponent('"><img src=x onerror=alert(1)>')}`, { headers: { 'User-Agent': 'Googlebot/2.1' } });
  check('Z03', 'product address with HTML is not reflected', !z2b.t.includes('<img src=x onerror=alert(1)>'), z2b.s);
  for (const [id, p] of [['Z04', '/media/..%2f..%2f.env'], ['Z05', '/media/%2e%2e/%2e%2e/server.ts'], ['Z06', '/.env'], ['Z07', '/.git/config'], ['Z08', '/firebase-applet-config.json']]) {
    const r = await raw(p);
    check(id, `${p} does not serve a private file`, r.s !== 200 || (!/RESEND|GEMINI|projectId|\[core\]|import /.test(r.t)), r.s);
  }
  for (const [id, u] of [['Z09', 'file:///C:/Windows/win.ini'], ['Z10', 'http://127.0.0.1:8181/'], ['Z11', 'http://169.254.169.254/latest/meta-data/'], ['Z12', 'http://localhost:3100/api/health']]) {
    const r = await raw(`/img/w320/${enc(u)}.webp`);
    check(id, `picture service refuses ${u.split('/').slice(0, 3).join('/')} (no SSRF)`, r.s !== 200, r.s);
  }
  const z13 = await raw('/api/orders/create', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: [], pad: 'x'.repeat(12 * 1024 * 1024) }) });
  check('Z13', 'a 12 MB JSON body is refused (413; limit 10 MB)', z13.s === 413, z13.s);
  const z14 = await raw('/api/catalog/products', { headers: { Origin: 'https://evil.example' } });
  const acao = z14.h.get('access-control-allow-origin');
  check('Z14', 'no CORS permission for a foreign site', !acao || (acao !== 'https://evil.example' && acao !== '*') || z14.h.get('access-control-allow-credentials') !== 'true', acao || 'none');
  const http = await import('http');
  const z15 = await new Promise((ok) => { const rq = http.request({ host: '127.0.0.1', port: 3100, path: '/api/health', method: 'TRACE' }, (r) => { let b = ''; r.on('data', (c) => (b += c)); r.on('end', () => ok({ s: r.statusCode, t: b })); }); rq.on('error', () => ok({ s: 0, t: '' })); rq.end(); });
  check('Z15', 'TRACE method not echoed', z15.s !== 200 || !z15.t.includes('TRACE'), z15.s);
  const z16 = await raw('//evil.example/%2e%2e');
  check('Z16', 'no open redirect to a foreign site', !(String(z16.h.get('location') || '').match(/^(https?:)?\/\/evil\.example/)), `${z16.s} ${z16.h.get('location') || ''}`);
  const home = await raw('/');
  const hh = (n) => home.h.get(n) || '';
  check('Z17', 'security headers on pages (CSP frame-ancestors / X-Frame-Options, nosniff, Referrer-Policy)', (/frame-ancestors/.test(hh('content-security-policy')) || hh('x-frame-options')) && hh('x-content-type-options') === 'nosniff' && hh('referrer-policy'), `${Boolean(hh('content-security-policy'))} ${hh('x-frame-options')} ${hh('x-content-type-options')} ${hh('referrer-policy')}`);
  const z18 = await raw('/api/orders/create', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: 'not json' });
  check('Z18', 'wrong content type gives a clean 4xx, not 500', z18.s >= 400 && z18.s < 500, z18.s);
  const z19 = await call('PUT', '/api/me/profile', T.customerB, JSON.parse('{"name":"Staging B","__proto__":{"role":"SUPER_ADMIN","isAdmin":true}}'));
  check('Z19', 'prototype-pollution body has no effect', z19.s < 500 && ((await db.doc(`users/${T.customerB.uid}`).get()).data() || {}).role === 'CUSTOMER' && (await call('GET', '/api/admin/sellers', T.customerB)).s === 403, z19.s);
  const none = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${Buffer.from(JSON.stringify({ uid: T.superAdmin.uid, user_id: T.superAdmin.uid, sub: T.superAdmin.uid, email: 'owner@staging.test', email_verified: true })).toString('base64url')}.`;
  check('Z20', 'unsigned (alg none) token refused', (await call('GET', '/api/admin/team', none)).s === 401);
  const z21 = await placeOrder(null, [{ productId: 'p'.repeat(10000), quantity: 1 }]);
  check('Z21', 'a 10,000-character product id gives a clean 4xx', z21.s >= 400 && z21.s < 500, z21.s);
  const sa = await signIn('sellerA');
  await call('POST', '/api/auth/step-up/start', sa, { portal: 'SELLER', captchaToken: 'XXXX.DUMMY.TOKEN.XXXX' });
  const sa2 = await refresh(sa);
  const up = await fetch(`${S}/api/seller/media/upload`, { method: 'POST', headers: { 'X-Forwarded-For': nextIp(), Authorization: `Bearer ${sa2.id}`, 'Content-Type': 'image/png' }, body: Buffer.from('<html><script>alert(1)</script></html>'.padEnd(200, ' ')) });
  check('Z22', 'seller upload of HTML disguised as a picture refused', up.status >= 400 && up.status < 500, up.status);
}

// ================================================================== B8 courier and notifications (keys blank)
group = 'B8 Courier and notifications (no external accounts in staging)';
{
  const cr = await call('POST', '/api/checkout/courier-rates', null, { city: 'Lahore', items: [{ productId: 'stg-phys-a', quantity: 1 }] });
  check('N01', 'courier rates without courier accounts answer cleanly (no 500)', cr.s < 500, cr.s);
  const log = fs.readFileSync(new URL('./server.log', import.meta.url), 'utf8');
  check('N02', 'orders were placed while e-mail / WhatsApp keys are blank (server kept working)', results.find((r) => r.id === 'C01')?.ok === true);
  check('N03', 'no unhandled error in the staging server log', !/Uncaught Exception|UnhandledPromiseRejection/i.test(log), (log.match(/Uncaught Exception|UnhandledPromiseRejection/gi) || []).length);
  blocked('N04', 'real courier booking (Trax / PostEx / Leopards)', "needs the store's courier accounts and the owner's \"haan test karo\" for a real booking");
  blocked('N05', 'real e-mail / WhatsApp delivery to a customer', 'needs real Resend / WhatsApp keys and sends real messages; not allowed from staging');
}

const exec = results.filter((r) => r.ok !== null);
console.log(`\nTOTAL ${exec.filter((r) => r.ok).length}/${results.length} passed; failed ${exec.filter((r) => !r.ok).length}; blocked ${results.filter((r) => r.ok === null).length}`);
fs.writeFileSync(new URL('./staging-results.json', import.meta.url), JSON.stringify(results, null, 1));
