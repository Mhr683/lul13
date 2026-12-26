// The switches of the store's Admin → Control in this app, against a local stand-in for the store and the sign-in
// (no real account, nothing is posted, no mail, no AI). Run: node --import tsx ai-marketing/scripts/control-test.ts
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';

const KEY = 'k'.repeat(40);
let off: { id: string; name: string }[] = [];
let answer: 'ok' | 'cut' | 'old' = 'ok'; // cut: the store does not answer; old: a store without this route
let asked = 0;
const day = (back = 0) => new Date(Date.now() + 5 * 3600_000 - back * 86400_000).toISOString().slice(0, 10);
const product = (id: string) => ({ id, name: `Product ${id}`, category: 'Test', brand: '', price: 500, compareAtPrice: null, discountPercent: 0, currency: 'PKR', inStock: true, cod: true, imageCount: 1, images: [], videoUrl: null, url: `https://example.com/p/${id}`, shortDescription: 'x', sellerName: null, postable: true, notPostableReason: '' });
const videos = [0, 1, 2].map((b) => ({ id: `v${b}`, day: day(b), productId: `pv${b}`, productName: `Video ${b}`, videoUrl: 'https://example.com/v.mp4', caption: `Caption ${b}`, createdAt: new Date().toISOString() }));
const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

const server = http.createServer((req, res) => {
  const url = req.url || '/';
  const send = (code: number, body: unknown) => (res.writeHead(code, { 'Content-Type': 'application/json' }), res.end(JSON.stringify(body)));
  if (url.includes('accounts:lookup')) {
    let raw = '';
    req.on('data', (c) => (raw += c)).on('end', () => send(200, { users: JSON.parse(raw).localId.map((id: string) => ({ localId: id, email: `${id}@example.com`, validSince: '0' })) }));
    return;
  }
  const ts = String(req.headers['x-marketing-ts']);
  const good = crypto.createHmac('sha256', KEY).update(`${ts}\nGET\n${url}`).digest('hex') === req.headers['x-marketing-sig'];
  if (!good) return send(401, { error: 'Not signed.' });
  if (url === '/api/internal/marketing/control') {
    asked++;
    if (answer === 'cut') return void req.socket.destroy();
    return answer === 'old' ? send(404, { error: 'no' }) : send(200, { off });
  }
  if (url.startsWith('/api/internal/marketing/daily-videos')) return send(200, { videos });
  if (/\/images\/\d+$/.test(url)) return res.writeHead(200, { 'Content-Type': 'image/png' }), res.end(pixel);
  if (/\/products\?/.test(url)) return send(200, { total: 8, products: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => product(`p${n}`)) });
  return send(200, { product: product(url.split('/').pop()!) });
});
await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
const at = `127.0.0.1:${(server.address() as AddressInfo).port}`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mkt-control-'));
Object.assign(process.env, {
  MARKETING_DATA_DIR: dir, STORE_INTERNAL_URL: `http://${at}`, MARKETING_INTERNAL_KEY: KEY, MARKETING_SECRET_KEY: 'a'.repeat(64), MARKETING_SUPER_ADMINS: 'owner@example.com',
  MARKETING_PUBLIC_URL: 'http://localhost', GEMINI_API_KEY: '', RESEND_API_KEY: '', FIREBASE_AUTH_EMULATOR_HOST: at,
});
fs.mkdirSync(path.join(dir, 'uploads'), { recursive: true });

const { initializeApp } = await import('firebase-admin/app');
initializeApp({ projectId: 'demo-control' });
const { openDb, q, newId, now } = await import('../server/db');
openDb();
const control = await import('../server/control');
const { enqueue, claim, complete } = await import('../server/queue');
const { runAutopilot, cleanAutopilot } = await import('../server/autopilot');
const { api } = await import('../server/api');
const { default: express } = await import('express');

let faults = 0;
const check = (name: string, ok: boolean, seen: unknown = '') => {
  if (!ok) faults++;
  console.log(`${ok ? 'ok   ' : 'WRONG'} ${name}${ok ? '' : `  (${JSON.stringify(seen)?.slice(0, 600)})`}`);
};
const set = async (...ids: string[]) => {
  off = ids.map((id) => ({ id: `marketing.${id}`, name: `Name of ${id}` }));
  await control.askStore();
};
const file = path.join(dir, 'switches.json');

// ---------------------------------------------------------------- asking the store
await control.startControl();
check('in the beginning everything is on, the store was asked once', control.offList().length === 0 && asked === 1, [control.offList(), asked]);
await set('publish', 'aiTexts');
check('the answer of the store counts and is kept on the disk', !control.fnOn('publish') && !control.fnOn('aiTexts') && control.fnOn('autopilot') && JSON.parse(fs.readFileSync(file, 'utf8')).length === 2);
answer = 'cut';
off = [];
await control.askStore();
check('no answer from the store: the last switches stay', !control.fnOn('publish'));
answer = 'old';
await control.askStore();
check('an answer without a list changes nothing either', !control.fnOn('publish'));
answer = 'ok';
await control.askStore();
check('on again as soon as the store says so', control.fnOn('publish') && control.offList().length === 0 && fs.readFileSync(file, 'utf8') === '[]');

// ---------------------------------------------------------------- posts wait
q.run("INSERT INTO workspaces (id,name,slug,plan_id,brand_name,brand_color,store_link,created_at) VALUES ('w1','W','w','internal','W','#000',1,?)", now());
enqueue('PUBLISH_TARGET', { targetId: 't1' }, { workspaceId: 'w1', dedupeKey: 'pub:t1' });
enqueue('CHECK_ACCOUNT', { accountId: 'a1' }, { workspaceId: 'w1' });
await set('publish');
const first = claim();
check('posting off: other work goes on, the post waits', first?.type === 'CHECK_ACCOUNT' && (complete(first), claim()) === null, first);
check('the waiting post is not marked as failed and has no try used up', JSON.stringify(q.get("SELECT status, attempts FROM jobs WHERE dedupe_key = 'pub:t1'")) === '{"status":"QUEUED","attempts":0}', q.get("SELECT * FROM jobs WHERE dedupe_key = 'pub:t1'"));
await set();
const post = claim();
check('posting on again: it goes out', post?.type === 'PUBLISH_TARGET', post);
if (post) complete(post);

// ---------------------------------------------------------------- autopilot
q.run("INSERT INTO users (id,firebase_uid,email,name,super_admin,created_at,last_seen_at) VALUES ('u0','own0','x@example.com','X',0,?,?)", now(), now());
q.run("INSERT INTO memberships (workspace_id,user_id,role,created_at) VALUES ('w1','u0','OWNER',?)", now());
q.run("INSERT INTO social_accounts (id,workspace_id,platform,mode,name,external_id,status,created_at) VALUES ('a1','w1','FACEBOOK','API','Page','page1','CONNECTED',?)", now());
q.run('UPDATE workspaces SET autopilot = ? WHERE id = ?', JSON.stringify(cleanAutopilot({ enabled: true, mode: 'APPROVAL', dailyVideo: true, productPosts: 2 })), 'w1');
const posts = () => q.all<{ title: string; caption: string }>('SELECT title, caption FROM posts ORDER BY created_at').map((p) => p.title);
for (const id of ['publish', 'autopilot']) {
  await set(id);
  await runAutopilot('w1', { force: true });
  check(`${id} off: Autopilot makes nothing, not even by the button`, posts().length === 0, posts());
}
check('videos of earlier days do not go out later, today’s still can', JSON.stringify(q.all<{ ref: string }>("SELECT ref FROM autopilot_items WHERE kind = 'VIDEO' ORDER BY ref").map((r) => r.ref)) === '["v1","v2"]', q.all("SELECT * FROM autopilot_items"));
await set('dailyVideo', 'productPosts');
await runAutopilot('w1', { force: true });
check('both kinds of posts off: nothing', posts().length === 0, posts());
await set('productPosts', 'aiTexts');
await runAutopilot('w1', { force: true });
check('product posts off: only today’s video, with the text of the store', JSON.stringify(posts()) === '["Autopilot · daily video"]' && q.get<any>('SELECT caption FROM posts').caption.startsWith('Caption 0'), q.all('SELECT title, caption FROM posts'));
await set('dailyVideo');
await runAutopilot('w1', { force: true });
check('daily video off: the product posts come', posts().length === 3 && posts().filter((t) => /product/.test(t)).length === 2, posts());
await set();

// ---------------------------------------------------------------- the pages
const app = express();
app.use('/api', api());
const web = app.listen(0, '127.0.0.1');
await new Promise((r) => web.once('listening', r));
const base = `http://127.0.0.1:${(web.address() as AddressInfo).port}/api`;
const b64 = (x: unknown) => Buffer.from(JSON.stringify(x)).toString('base64url');
const token = (who: string) => {
  const t = Math.floor(Date.now() / 1000);
  return `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ iss: 'https://securetoken.google.com/demo-control', aud: 'demo-control', sub: who, user_id: who, auth_time: t, iat: t, exp: t + 3600, email: `${who}@example.com`, email_verified: true })}.`;
};
const call = async (who: string, method: string, p: string, body: unknown = {}) => {
  const r = await fetch(`${base}${p}`, { method, headers: { Authorization: `Bearer ${token(who)}`, 'X-Workspace': 'w1', 'Content-Type': 'application/json' }, body: method === 'GET' ? undefined : JSON.stringify(body) });
  return { s: r.status, j: (await r.json().catch(() => ({}))) as any };
};
await call('staff', 'GET', '/me');
q.run("INSERT INTO memberships (workspace_id,user_id,role,created_at) SELECT 'w1', id, 'ADMIN', ? FROM users WHERE firebase_uid = 'staff'", now());
check('everything on: owner and team come in, the list is empty', (await call('owner', 'GET', '/ws')).s === 200 && (await call('staff', 'GET', '/ws')).s === 200 && (await call('staff', 'GET', '/me')).j.off.length === 0);

const ROUTES: Record<string, [string, string][]> = {
  byHand: [['POST', '/posts'], ['PATCH', '/posts/x'], ['POST', '/posts/x/schedule'], ['POST', '/posts/x/approve'], ['POST', '/targets/x/retry'], ['POST', '/products/p1/media']],
  aiTexts: [['POST', '/ai/captions']],
  aiPictures: [['POST', '/media/ai-image']],
  upload: [['POST', '/media/upload']],
  accounts: [['POST', '/accounts/assisted'], ['POST', '/accounts/meta'], ['POST', '/accounts/instagram'], ['POST', '/accounts/threads'], ['POST', '/accounts/pinterest/start'], ['PUT', '/integrations/uploadpost'], ['DELETE', '/integrations/uploadpost'], ['POST', '/integrations/uploadpost/connect'], ['POST', '/integrations/uploadpost/sync'], ['DELETE', '/accounts/none']],
  team: [['POST', '/members/invite'], ['POST', '/clients']],
  autopilot: [['POST', '/autopilot/run']],
  publish: [['POST', '/autopilot/run']],
};
for (const [id, list] of Object.entries(ROUTES)) {
  await set(id);
  const seen = await Promise.all(list.map(async ([m, p]) => ({ p, ...(await call('owner', m, p)) })));
  check(`${id} off: ${list.length} route(s) refuse with the name of the function`, seen.every((r) => r.s === 403 && r.j.code === 'SWITCHED_OFF' && r.j.error.includes(`Name of ${id}`)), seen);
  await set();
  const open = await Promise.all(list.filter(([, p]) => p !== '/autopilot/run').map(async ([m, p]) => ({ p, ...(await call('owner', m, p)) })));
  check(`${id} on: they answer by themselves again`, open.every((r) => r.j.code !== 'SWITCHED_OFF'), open);
}
await set('byHand');
check('stopping a post stays possible', (await call('owner', 'POST', '/posts/x/cancel')).j.code !== 'SWITCHED_OFF');
check('the page is told what is off', (await call('owner', 'GET', '/me')).j.off[0]?.name === 'Name of byHand' && (await call('owner', 'GET', '/notifications')).j.off.length === 1);
await set('members');
const [staff, owner] = [await call('staff', 'GET', '/ws'), await call('owner', 'GET', '/ws')];
check('closed for the team: the owner still comes in', staff.s === 403 && staff.j.code === 'SWITCHED_OFF' && owner.s === 200, [staff, owner.s]);

web.close();
server.close();
console.log(faults ? `\n${faults} WRONG` : '\nALL OK');
process.exit(faults ? 1 : 0);
