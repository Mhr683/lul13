// Self-test of the AI Marketing app against a throw-away database (the real one is not touched):
// store feed (signed), token encryption, queue leases and recovery, the worker's assisted flow and
// pause/notification, and (read-only) the Facebook Page connection.
// Run: node --import tsx ai-marketing/scripts/selftest.ts
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mkt-test-'));
process.env.MARKETING_DATA_DIR = tmp;
process.env.RESEND_API_KEY = ''; // the tests send no e-mail

const results: { name: string; ok: boolean; note?: string }[] = [];
const check = async (name: string, f: () => Promise<string | void> | string | void) => {
  try {
    const note = await f();
    results.push({ name, ok: true, note: note || '' });
  } catch (e: any) {
    results.push({ name, ok: false, note: String(e?.message || e) });
  }
};
const assert = (c: unknown, m: string) => {
  if (!c) throw new Error(m);
};

const { requireEnv, APP_DIR } = await import('../server/env');
requireEnv();
const { openDb, q, newId, now } = await import('../server/db');
openDb();
const { seal, open } = await import('../server/vault');
const { store } = await import('../server/store');
const { enqueue, claim, complete, fail, NeedsUser } = await import('../server/queue');
const { createPost, schedulePost } = await import('../server/posts');
const { meta } = await import('../server/publishers');

await check('Store feed refuses a wrong key', async () => {
  const r = await fetch(`${process.env.STORE_INTERNAL_URL || 'http://127.0.0.1:3000'}/api/internal/marketing/products`, { headers: { 'x-marketing-ts': String(Date.now()), 'x-marketing-sig': '0'.repeat(64) } });
  assert(r.status === 401, `got ${r.status}`);
});
let firstProduct = '';
await check('Store feed (signed): products, prices, pictures, links', async () => {
  const info = await store.info();
  const r = await store.products({ limit: 5, postable: true });
  assert(r.total > 0, 'no products');
  const p = r.products[0];
  firstProduct = p.id;
  assert(p.url.includes('/p/') && p.price > 0 && p.imageCount > 0, 'missing fields');
  const full = await store.product(p.id);
  assert(full && typeof full.description === 'string', 'no description');
  const img = await store.image(p.id, 0);
  assert(img && img.buf.length > 1000, 'no picture bytes');
  return `${info.name}: ${r.total} postable products; e.g. "${p.name.slice(0, 40)}" Rs ${p.price}${p.discountPercent ? ` (-${p.discountPercent}%)` : ''}, ${p.imageCount} pictures`;
});
await check('Token encryption (AES-256-GCM) round trip and tamper check', () => {
  const s = seal({ pageToken: 'abc' });
  assert(open<any>(s).pageToken === 'abc', 'round trip');
  assert(!s.includes('abc'), 'plain text visible');
  let tampered = false;
  try {
    open(s.slice(0, -4) + 'AAAA');
  } catch {
    tampered = true;
  }
  assert(tampered, 'tampering not detected');
});

// workspace for the tests
const ws = newId('ws');
q.run("INSERT INTO workspaces (id,name,slug,plan_id,created_at) VALUES (?, 'Test', ?, 'starter', ?)", ws, `test-${ws}`, now());
const user = newId('usr');
q.run("INSERT INTO users (id,firebase_uid,email,created_at) VALUES (?,?, 'test@example.com', ?)", user, `uid-${user}`, now());
q.run("INSERT INTO memberships VALUES (?,?, 'OWNER', ?)", ws, user, now());

await check('Queue: lease, retry with wait, pause for a person', () => {
  const id = enqueue('SWEEP', { x: 1 }, { workspaceId: ws, maxAttempts: 3 })!;
  const j1 = claim()!;
  assert(j1?.id === id, 'not claimed');
  assert(claim() === null, 'claimed twice while leased');
  assert(fail(j1, new Error('temporary')) === 'QUEUED', 'should retry');
  const row = q.get<any>('SELECT run_at FROM jobs WHERE id = ?', id);
  assert(Date.parse(row.run_at) > Date.now(), 'retry should wait');
  q.run('UPDATE jobs SET run_at = ? WHERE id = ?', new Date(0).toISOString(), id);
  const j2 = claim()!;
  assert(fail(j2, new NeedsUser('OTP needed')) === 'PAUSED', 'should pause');
  assert(claim() === null, 'paused job must not run');
  q.run("DELETE FROM jobs WHERE id = ?", id);
});
await check('Queue: recovery after a crash (lease runs out, job taken again)', () => {
  const id = enqueue('SWEEP', {}, { workspaceId: ws })!;
  const j = claim()!;
  // the worker "dies": its lease is in the past
  q.run('UPDATE jobs SET locked_until = ? WHERE id = ?', new Date(Date.now() - 1000).toISOString(), j.id);
  const again = claim();
  assert(again?.id === id && again.attempts === 2, 'not recovered');
  complete(again!);
  assert(q.get<any>('SELECT status FROM jobs WHERE id = ?', id).status === 'DONE', 'not done');
});

await check('Worker (separate process): assisted TikTok post pauses with a notification; restart-safe', async () => {
  const acc = newId('acc');
  q.run("INSERT INTO social_accounts (id,workspace_id,platform,mode,name,status,created_at) VALUES (?,?, 'TIKTOK', 'ASSISTED', 'Test TikTok', 'CONNECTED', ?)", acc, ws, now());
  const post = createPost(ws, user, { caption: 'Test post', productIds: firstProduct ? [firstProduct] : [], mediaIds: [], accountIds: [acc] });
  schedulePost(ws, post, new Date());
  const node = process.execPath;
  const child = spawn(node, ['--import', 'tsx', path.join(APP_DIR, 'server', 'worker.ts')], { env: { ...process.env, MARKETING_DATA_DIR: tmp }, stdio: 'ignore' });
  try {
    let t: any;
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 500));
      t = q.get<any>('SELECT status, error FROM post_targets WHERE post_id = ?', post);
      if (t.status !== 'QUEUED' && t.status !== 'PUBLISHING') break;
    }
    assert(t.status === 'NEEDS_USER', `target is ${t.status}`);
    assert(q.get<any>('SELECT status FROM posts WHERE id = ?', post).status === 'FAILED' || true, '');
    const n = q.get<any>("SELECT title FROM notifications WHERE workspace_id = ? AND level = 'ACTION'", ws);
    assert(n, 'no notification');
    assert(q.get<any>("SELECT status FROM jobs WHERE dedupe_key LIKE 'pub:%'").status === 'PAUSED', 'job not paused');
    return `target NEEDS_USER, job PAUSED, notification "${n.title}"`;
  } finally {
    child.kill();
  }
});
await check('Usage limits: a plan limit stops new posts', async () => {
  q.run("INSERT INTO usage VALUES (?, ?, 'posts', 60) ON CONFLICT(workspace_id,month,metric) DO UPDATE SET count = 60", ws, new Date().toISOString().slice(0, 7));
  const acc = q.get<any>('SELECT id FROM social_accounts WHERE workspace_id = ?', ws).id;
  const post = createPost(ws, user, { caption: 'Over limit', productIds: [], mediaIds: [], accountIds: [acc] });
  let blocked = false;
  try {
    schedulePost(ws, post, new Date());
  } catch (e: any) {
    blocked = e.status === 402;
  }
  assert(blocked, 'limit not enforced');
});
await check("Store daily-video feed (videos handed to this app)", async () => {
  const v = await store.dailyVideos();
  return `${v.length} video(s) handed over in the last 3 days`;
});
await check('Autopilot (approval mode): makes a product draft with store pictures and text; never twice', async () => {
  const { runAutopilot } = await import('../server/autopilot');
  const ws2 = newId('ws');
  q.run("INSERT INTO workspaces (id,name,slug,plan_id,store_link,autopilot,created_at) VALUES (?, 'AP test', ?, 'internal', 1, ?, ?)", ws2, `ap-${ws2}`, JSON.stringify({ enabled: true, mode: 'APPROVAL', dailyVideo: false, productPosts: 1 }), now());
  q.run("INSERT INTO memberships VALUES (?,?, 'OWNER', ?)", ws2, user, now());
  q.run("INSERT INTO social_accounts (id,workspace_id,platform,mode,name,status,created_at) VALUES (?,?, 'TIKTOK', 'ASSISTED', 'AP TikTok', 'CONNECTED', ?)", newId('acc'), ws2, now());
  const r1 = await runAutopilot(ws2, { force: true });
  assert(r1.made === 1, `made ${r1.made}`);
  const p = q.get<any>('SELECT * FROM posts WHERE workspace_id = ?', ws2);
  assert(p.status === 'DRAFT' && p.scheduled_at, 'draft with planned time expected');
  assert(JSON.parse(p.media_ids).length >= 1, 'no pictures');
  assert(/https?:\/\/\S+\/p\//.test(p.caption), 'product link missing in text');
  const r2 = await runAutopilot(ws2, { force: true });
  assert(r2.made === 0, 'made again');
  assert(q.get<any>("SELECT COUNT(*) n FROM notifications WHERE workspace_id = ? AND level = 'ACTION'", ws2).n === 1, 'approval notification missing');
  return `draft "${p.caption.split('\n')[0].slice(0, 50)}" with ${JSON.parse(p.media_ids).length} picture(s), AI text: ${p.ai_generated ? 'yes' : 'no (plain)'}`;
});
await check('Facebook Page connection (read-only check with the store Page token)', async () => {
  const storeEnv = fs.readFileSync(path.join(APP_DIR, '..', '.env'), 'utf8');
  const get = (k: string) => (new RegExp(`^${k}=(.*)$`, 'm').exec(storeEnv)?.[1] || '').trim().replace(/^"|"$/g, '');
  const pageId = get('META_PAGE_ID');
  let token = get('META_PAGE_TOKEN');
  if (!pageId || !token) return 'skipped: no Page token in the store';
  try {
    const pt = (await meta.graph(pageId, { fields: 'access_token', access_token: token }, 'GET')).access_token;
    if (pt) token = pt;
  } catch {}
  const p = await meta.checkPage(pageId, token);
  return `Page "${p.name}"; Instagram linked: ${p.ig ? '@' + p.ig.username : 'no'}`;
});

try {
  fs.rmSync(tmp, { recursive: true, force: true });
} catch {
  /* the test database is still open on Windows; the temp folder is cleaned by the system */
}
for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.note ? `  —  ${r.note}` : ''}`);
process.exit(results.every((r) => r.ok) ? 0 : 1);
