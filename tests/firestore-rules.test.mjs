// Firestore security rules test: each team role may change data directly (browser -> database, bypassing
// the server) only in its own Admin sections. Runs ONLY against the Firebase emulators, with made-up users
// and data. In CI:  npx firebase-tools emulators:exec --only auth,firestore --project demo-rules-ci "node tests/firestore-rules.test.mjs"
import crypto from 'crypto';

const fsHost = process.env.FIRESTORE_EMULATOR_HOST;
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
if (!fsHost || !authHost) {
  console.error('Run this inside the Firebase emulators (FIRESTORE_EMULATOR_HOST / FIREBASE_AUTH_EMULATOR_HOST not set).');
  process.exit(1);
}
if (!/^(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(fsHost) || !/^(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(authHost)) {
  console.error('Refusing to run: emulator hosts must be local.');
  process.exit(1);
}
const project = process.env.GCLOUD_PROJECT || 'demo-rules-ci';
if (!project.startsWith('demo-')) {
  console.error('Refusing to run: use a demo- project id (emulator only).');
  process.exit(1);
}
const DB = 'ai-studio-1469bab5-af17-489c-8d0c-fc6bc6a1f36e';
const BASE = `http://${fsHost}/v1/projects/${project}/databases/${DB}/documents`;
const OWNER = { authorization: 'Bearer owner' }; // emulator admin access, used only to set up test data

const enc = (v) => {
  if (v === null) return { nullValue: null };
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (Number.isInteger(v)) return { integerValue: String(v) };
  if (typeof v === 'number') return { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(enc) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } };
};
const fields = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, enc(v)]));

async function call(method, path, headers, body) {
  const r = await fetch(`${BASE}/${path}`, { method, headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify({ fields: fields(body) }) : undefined });
  return r.status;
}
async function newUser(role) {
  const email = `${role.toLowerCase()}-${crypto.randomUUID().slice(0, 8)}@rules.test`;
  const r = await fetch(`http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-emulator-key`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: crypto.randomBytes(16).toString('hex'), returnSecureToken: true }),
  });
  const j = await r.json();
  if (!j.idToken) throw new Error('emulator sign-up failed');
  if (role !== 'NONE') await call('PATCH', `users/${j.localId}`, OWNER, { uid: j.localId, email, role, createdAt: new Date().toISOString() });
  return { authorization: `Bearer ${j.idToken}` };
}

const now = new Date().toISOString();
const product = { id: 'p-rules-1', sku: 'RULES-1', name: 'Rules test product', slug: 'rules-test-product', price: 100, stock: 5, category: 'Test', brand: 'No Brand', status: 'ACTIVE', createdAt: now };
const category = { id: 'c-rules-1', name: 'Rules test', slug: 'rules-test' };
const order = { id: 'o-rules-1', orderNumber: 'RT-1', userId: 'someone-else', customerName: 'Test Customer', customerEmail: 'c@rules.test', status: 'PENDING', paymentStatus: 'PENDING', paymentMethod: 'COD', total: 100, createdAt: now };

await call('PATCH', `products/${product.id}`, OWNER, product);
await call('PATCH', `categories/${category.id}`, OWNER, category);
await call('PATCH', `orders/${order.id}`, OWNER, order);
await call('PATCH', `order_private/${order.id}`, OWNER, { items: [] });
await call('PATCH', `sellers/s-rules-1`, OWNER, { status: 'APPROVED' });
await call('PATCH', `seller_private/s-rules-1`, OWNER, { iban: 'TEST' });
await call('PATCH', `email_logs/e-rules-1`, OWNER, { to: 'c@rules.test' });
await call('PATCH', `support_tickets/t-rules-1`, OWNER, { subject: 'x' });
await call('PATCH', `api_keys/k-rules-1`, OWNER, { name: 'x', hash: 'x' });
await call('PATCH', `api_webhooks/w-rules-1`, OWNER, { url: 'https://example.com/x' });

const admin = await newUser('ADMIN');
const manager = await newUser('MANAGER');
const pm = await newUser('PRODUCT_MANAGER');
const om = await newUser('ORDER_MANAGER');
const customer = await newUser('CUSTOMER');

const cases = [
  // [id, description, user, method, path, body, expected status]
  ['R01', 'Product Manager can save a product', pm, 'PATCH', `products/${product.id}`, product, 200],
  ['R02', 'Order Manager cannot save a product', om, 'PATCH', `products/${product.id}`, product, 403],
  ['R03', 'Order Manager cannot delete a product', om, 'DELETE', `products/${product.id}`, null, 403],
  ['R04', 'Order Manager cannot save a category', om, 'PATCH', `categories/${category.id}`, category, 403],
  ['R05', 'Product Manager can save a category', pm, 'PATCH', `categories/${category.id}`, category, 200],
  ['R06', 'Order Manager cannot write product supplier / cost data', om, 'PATCH', `product_private/${product.id}`, { costPrice: 1 }, 403],
  ['R07', 'Order Manager can save an order', om, 'PATCH', `orders/${order.id}`, order, 200],
  ['R08', 'Product Manager cannot save an order', pm, 'PATCH', `orders/${order.id}`, order, 403],
  ['R09', 'Product Manager cannot read order supplier data', pm, 'GET', `order_private/${order.id}`, null, 403],
  ['R10', 'Order Manager can read order supplier data', om, 'GET', `order_private/${order.id}`, null, 200],
  ['R11', 'Product Manager cannot read seller private (KYC / bank) data', pm, 'GET', 'seller_private/s-rules-1', null, 403],
  ['R12', 'Manager cannot read seller records (owner / admin only)', manager, 'GET', 'sellers/s-rules-1', null, 403],
  ['R13', 'Admin can read seller records', admin, 'GET', 'seller_private/s-rules-1', null, 200],
  ['R14', 'Product Manager cannot read the e-mail log', pm, 'GET', 'email_logs/e-rules-1', null, 403],
  ['R15', 'Nobody writes the e-mail log from a browser (server only)', admin, 'PATCH', 'email_logs/e-rules-2', { to: 'x' }, 403],
  ['R16', 'Product Manager cannot read support tickets', pm, 'GET', 'support_tickets/t-rules-1', null, 403],
  ['R17', 'Order Manager can read support tickets', om, 'GET', 'support_tickets/t-rules-1', null, 200],
  ['R18', 'Manager can save a product', manager, 'PATCH', `products/${product.id}`, product, 200],
  ['R19', 'Admin can save an order', admin, 'PATCH', `orders/${order.id}`, order, 200],
  ['R20', 'Customer cannot save a product', customer, 'PATCH', `products/${product.id}`, product, 403],
  ['R21', 'Customer can read an active product', customer, 'GET', `products/${product.id}`, null, 200],
  ['R22', 'Signed-out visitor cannot save a category', {}, 'PATCH', `categories/${category.id}`, category, 403],
  ['R23', 'API keys are never read from a browser, not even by an admin (server only)', admin, 'GET', 'api_keys/k-rules-1', null, 403],
  ['R24', 'API keys are never written from a browser', admin, 'PATCH', 'api_keys/k-rules-2', { hash: 'x' }, 403],
  ['R25', 'API webhooks are never read from a browser', admin, 'GET', 'api_webhooks/w-rules-1', null, 403],
  ['R26', 'Signed-out visitor cannot write an API webhook', {}, 'PATCH', 'api_webhooks/w-rules-2', { url: 'x' }, 403],
];

let failed = 0;
for (const [id, name, user, method, path, body, expected] of cases) {
  const got = await call(method, path, user, body);
  const pass = got === expected;
  if (!pass) failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'} [${id}] ${name} (expected ${expected}, got ${got})`);
}
console.log(`\n${cases.length} rules checks, ${failed} failed`);
process.exit(failed ? 1 : 0);
