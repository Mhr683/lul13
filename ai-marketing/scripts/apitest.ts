// End-to-end API test of the running app (https or http://localhost:3003) as the owner, on the real
// workspace. It publishes NOTHING: posts stay drafts and are cancelled. Tokens are never printed.
// Run: node --import tsx ai-marketing/scripts/apitest.ts [baseUrl]
import fs from 'fs';
import path from 'path';
import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { env, APP_DIR } from '../server/env';

const base = (process.argv[2] || 'http://localhost:3003').replace(/\/+$/, '');
const owner = env.superAdmins[0];
const webKey = JSON.parse(fs.readFileSync(path.join(APP_DIR, '..', 'firebase-applet-config.json'), 'utf8')).apiKey;
if (!getApps().length) initializeApp({ credential: cert(JSON.parse(fs.readFileSync(env.firebaseServiceAccountFile, 'utf8'))) });
const uid = (await getAuth().getUserByEmail(owner)).uid;
const custom = await getAuth().createCustomToken(uid);
const ex = await (await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${webKey}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: custom, returnSecureToken: true }) })).json();
if (!ex.idToken) throw new Error(`token exchange failed: ${ex.error?.message}`);
const idToken: string = ex.idToken;

let ws = '';
const call = async (method: string, p: string, body?: unknown, o: { auth?: boolean; ws?: string } = {}) => {
  const h: Record<string, string> = {};
  if (o.auth !== false) h.Authorization = `Bearer ${idToken}`;
  if ((o.ws ?? ws)) h['X-Workspace'] = o.ws ?? ws;
  if (body !== undefined) h['Content-Type'] = 'application/json';
  const r = await fetch(`${base}/api${p}`, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: (await r.json().catch(() => ({}))) as any };
};
const results: string[] = [];
let fails = 0;
const t = async (name: string, f: () => Promise<string | void>) => {
  try {
    const n = await f();
    results.push(`PASS  ${name}${n ? `  —  ${n}` : ''}`);
  } catch (e: any) {
    fails++;
    results.push(`FAIL  ${name}  —  ${e.message}`);
  }
};
const must = (c: unknown, m: string) => {
  if (!c) throw new Error(m);
};

await t('Health', async () => {
  const r = await call('GET', '/health', undefined, { auth: false, ws: '' });
  must(r.body.ok && r.body.worker === 'RUNNING', JSON.stringify(r.body));
  return `worker ${r.body.worker}`;
});
await t('No sign-in is refused (401)', async () => must((await call('GET', '/me', undefined, { auth: false, ws: '' })).status === 401, 'not 401'));
await t('Me: owner, Super Admin, Anokha workspace', async () => {
  const r = await call('GET', '/me', undefined, { ws: '' });
  must(r.status === 200, r.body.error);
  must(r.body.user.superAdmin, 'not super admin');
  const w = r.body.workspaces.find((x: any) => x.storeLinked);
  must(w, 'no store workspace');
  ws = w.id;
  return `${r.body.workspaces.length} workspace(s), role ${w.role}`;
});
await t('Wrong workspace is refused (403)', async () => must((await call('GET', '/ws', undefined, { ws: 'ws_nope' })).status === 403, 'not 403'));
await t('Workspace, plan, usage', async () => {
  const r = await call('GET', '/ws');
  must(r.status === 200, r.body.error);
  return `plan ${r.body.workspace.plan}, posts ${r.body.usage.posts}/${r.body.limits.max_posts_month}`;
});
let fb = '';
await t('Accounts list (no secrets in the answer)', async () => {
  const r = await call('GET', '/accounts');
  must(r.status === 200, r.body.error);
  must(!JSON.stringify(r.body).includes('secret'), 'secret field leaked');
  fb = r.body.accounts.find((a: any) => a.platform === 'FACEBOOK')?.id;
  must(fb, 'no Facebook account');
  return `${r.body.accounts.length} account(s); ${Object.keys(r.body.platforms).length} platforms described`;
});
let product: any;
await t('Products: search and one product with description', async () => {
  const r = await call('GET', '/products?q=bag&postable=1');
  must(r.status === 200 && r.body.products.length, r.body.error || 'nothing found');
  const one = await call('GET', `/products/${encodeURIComponent(r.body.products[0].id)}`);
  must(one.status === 200 && typeof one.body.product.description === 'string', 'no product');
  product = one.body.product;
  return `${r.body.total} result(s) for "bag"; "${product.name.slice(0, 40)}"`;
});
let media: any[] = [];
await t('Product pictures copied into the app (public /files link)', async () => {
  const r = await call('POST', `/products/${encodeURIComponent(product.id)}/media`, { images: [0, 1] });
  must(r.status === 200 && r.body.media.length, r.body.error || 'no media');
  media = r.body.media;
  const f = await fetch(media[0].url.replace(env.publicUrl, base));
  must(f.ok && (f.headers.get('content-type') || '').includes('image'), `file ${f.status}`);
  return `${media.length} picture(s)`;
});
await t('Upload a photo (raw)', async () => {
  const sharp = (await import('sharp')).default;
  const png = await sharp({ create: { width: 200, height: 200, channels: 3, background: '#c5a059' } }).png().toBuffer();
  const r = await fetch(`${base}/api/media/upload`, { method: 'POST', headers: { Authorization: `Bearer ${idToken}`, 'X-Workspace': ws, 'Content-Type': 'image/png' }, body: new Uint8Array(png) });
  const j: any = await r.json();
  must(r.ok && j.media?.kind === 'IMAGE', j.error);
});
await t('Upload refuses a wrong file type', async () => {
  const r = await fetch(`${base}/api/media/upload`, { method: 'POST', headers: { Authorization: `Bearer ${idToken}`, 'X-Workspace': ws, 'Content-Type': 'text/html' }, body: '<html>'.repeat(200) });
  must(r.status === 400, `got ${r.status}`);
});
let caption = '';
await t('AI writes the post text', async () => {
  const r = await call('POST', '/ai/captions', { productIds: [product.id], instructions: 'Roman Urdu, short', platforms: ['FACEBOOK', 'TIKTOK'] });
  must(r.status === 200 && r.body.caption, r.body.error);
  caption = r.body.caption;
  return `"${caption.split('\n')[0].slice(0, 60)}" + ${r.body.hashtags.length} hashtags`;
});
let postId = '';
await t('Draft post (not published), edit, calendar, cancel', async () => {
  const r = await call('POST', '/posts', { caption: `[TEST - not posted] ${caption}`, link: product.url, productIds: [product.id], mediaIds: media.map((m) => m.id), accountIds: [fb] });
  must(r.status === 200 && r.body.post.status === 'DRAFT', r.body.error);
  postId = r.body.post.id;
  const e = await call('PATCH', `/posts/${postId}`, { caption: '[TEST - not posted] edited' });
  must(e.status === 200 && e.body.post.caption.includes('edited'), e.body.error);
  const from = new Date(Date.now() - 86400_000).toISOString();
  const to = new Date(Date.now() + 86400_000).toISOString();
  const cal = await call('GET', `/posts?from=${from}&to=${to}`);
  must(cal.body.posts.some((p: any) => p.id === postId), 'not in calendar range');
  const c = await call('POST', `/posts/${postId}/cancel`, {});
  must(c.status === 200, c.body.error);
  const after = await call('GET', `/posts/${postId}`);
  must(after.body.post.status === 'CANCELLED', `status ${after.body.post.status}`);
});
await t('Validation: no text / no account / past time are refused', async () => {
  must((await call('POST', '/posts', { caption: '', accountIds: [fb] })).status === 400, 'empty text accepted');
  must((await call('POST', '/posts', { caption: 'x', accountIds: [] })).status === 400, 'no account accepted');
  must((await call('POST', '/posts', { caption: 'x', accountIds: [fb], scheduleAt: '2020-01-01T00:00:00Z' })).status === 400, 'past time accepted');
});
await t('Analytics, jobs, activity, notifications, members, clients list', async () => {
  for (const p of ['/analytics?days=30', '/jobs', '/activity', '/notifications', '/members', '/clients', '/media']) {
    const r = await call('GET', p);
    must(r.status === 200, `${p}: ${r.body.error}`);
  }
});
await t('Autopilot settings read', async () => {
  const r = await call('GET', '/autopilot');
  must(r.status === 200 && r.body.autopilot, r.body.error);
  return `enabled ${r.body.autopilot.enabled}, mode ${r.body.autopilot.mode}`;
});
await t('Super Admin overview', async () => {
  const r = await call('GET', '/admin/overview', undefined, { ws: '' });
  must(r.status === 200 && r.body.workers.length, r.body.error);
  return `${r.body.workspaces.length} workspace(s), ${r.body.plans.length} plans`;
});

console.log(results.join('\n'));
process.exit(fails ? 1 : 0);
