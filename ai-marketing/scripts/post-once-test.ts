// "The same post never twice", against a local stand-in for Meta (no real account, nothing is posted, no mail):
//   1. Instagram answers with an error although the post is up (its spam check, 20-24 December 2026), the line is
//      cut, or a try really fails: the post is on the account once in every case; the same for Facebook, Threads
//   2. a moment without internet does not turn a working account into "connect it again"; a dead login does
//   3. YouTube waits when Upload-Post's plan takes only one video in so many days
// Run: node --import tsx ai-marketing/scripts/post-once-test.ts
import fs from 'fs';
import http from 'node:http';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';

type Row = { id: string; text: string; at: string };
const up: Record<string, Row[]> = { media: [], published_posts: [], videos: [], threads: [] };
const waiting = new Map<string, { edge: string; text: string }>();
let sends = 0; // calls that make a post public
let n = 0;
/** what the next public call does: ok; ERROR_UP = error, but the post is up; ERROR = error, not up; CUT_UP = no answer, but up */
let next: string[] = [];
let listError: '' | 'permission' | 'cut' = '';
let account: 'ok' | 'cut' | 'expired' = 'ok';
const stamp = (ms = Date.now()) => new Date(ms).toISOString().replace(/\.\d+Z$/, '+0000');

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://x');
  let raw = '';
  for await (const c of req) raw += c;
  const p = req.method === 'POST' ? new URLSearchParams(raw) : url.searchParams;
  const send = (code: number, body: unknown) => {
    res.writeHead(code, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  const edge = url.pathname.split('/').pop()!;
  const publish = (list: string, text: string) => {
    sends++;
    const how = next.shift() || 'ok';
    const id = `${list}-${++n}`;
    if (how !== 'ERROR' && how !== 'HELD') up[list].unshift({ id, text, at: stamp() });
    if (how === 'CUT_UP') return void req.socket.destroy();
    if (how === 'ERROR_UP' || how === 'HELD') return send(400, { error: { message: 'Application request limit reached', code: 4, error_subcode: 2207051 } });
    if (how === 'ERROR') return send(500, { error: { message: 'An unexpected error has occurred. Please retry your request later.', code: 2 } });
    return send(200, { id });
  };
  if (req.method === 'GET') {
    if (['media', 'published_posts', 'videos', 'threads'].includes(edge)) {
      if (listError === 'cut') return void req.socket.destroy();
      if (listError) return send(400, { error: { message: 'Permission', code: 10 } });
      const from = Number(p.get('after') || 0);
      const size = Math.min(3, Number(p.get('limit') || 25)); // small pages, so that turning pages is tested too
      const rows = up[edge].slice(from, from + size).map((r) => ({ id: r.id, caption: r.text, text: r.text, message: r.text, description: r.text, timestamp: r.at, created_time: r.at, permalink: `https://example.com/${r.id}` }));
      return send(200, { data: rows, paging: { cursors: { after: String(from + size) }, ...(from + size < up[edge].length ? { next: 'more' } : {}) } });
    }
    if (waiting.has(edge)) return send(200, { status: 'FINISHED', status_code: 'FINISHED' });
    if (edge === 'page1') {
      if (account === 'cut') return void req.socket.destroy();
      if (account === 'expired') return send(400, { error: { message: 'Session has expired', code: 190 } });
      return send(200, { id: 'page1', name: 'Test Page' });
    }
    return send(200, { id: edge, permalink: `https://example.com/${edge}` });
  }
  if (edge === 'media_publish') return publish('media', waiting.get(p.get('creation_id')!)!.text);
  if (edge === 'threads_publish') return publish('threads', waiting.get(p.get('creation_id')!)!.text);
  if (edge === 'feed') return publish('published_posts', p.get('message') || '');
  if (edge === 'videos') return publish('videos', p.get('description') || '');
  if (edge === 'media' || edge === 'threads' || edge === 'photos') {
    const id = `c${++n}`;
    waiting.set(id, { edge, text: p.get('caption') || p.get('text') || '' });
    return send(200, { id });
  }
  send(404, { error: { message: 'no route' } });
});
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
process.env.META_GRAPH_BASE = `http://127.0.0.1:${(server.address() as any).port}`;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mkt-once-'));
process.env.MARKETING_DATA_DIR = tmp;
process.env.RESEND_API_KEY = '';
process.env.MARKETING_INTERNAL_KEY ||= 'test-only';
process.env.MARKETING_SECRET_KEY ||= '0'.repeat(64);
if (!process.env.FIREBASE_SERVICE_ACCOUNT_FILE) {
  fs.writeFileSync(path.join(tmp, 'sa.json'), '{}');
  process.env.FIREBASE_SERVICE_ACCOUNT_FILE = path.join(tmp, 'sa.json');
}

const { publish } = await import('../server/publishers');
const { NeedsUser, Permanent, noAnswer, enqueue } = await import('../server/queue');
const { openDb, q, newId, now } = await import('../server/db');
const { seal } = await import('../server/vault');
const { youtubeWaits } = await import('../server/autopilot');
const { APP_DIR } = await import('../server/env');
openDb();

let good = 0;
let bad = 0;
const check = (name: string, pass: boolean, detail: unknown = '') => {
  if (pass) good++;
  else bad++;
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail === '' ? '' : `  —  ${detail}`}`);
};
const pic = { id: 'm1', kind: 'IMAGE', file: null, url: 'https://example.com/x.jpg' } as any;
const film = { id: 'm2', kind: 'VIDEO', file: null, url: 'https://example.com/x.mp4' } as any;
const ACC = {
  INSTAGRAM: [{ id: 'a1', platform: 'INSTAGRAM', mode: 'API', external_id: 'ig1', name: 'IG' }, { pageToken: 't', igUserId: 'ig1' }],
  FACEBOOK: [{ id: 'a2', platform: 'FACEBOOK', mode: 'API', external_id: 'page1', name: 'FB' }, { pageToken: 't' }],
  THREADS: [{ id: 'a3', platform: 'THREADS', mode: 'API', external_id: 'th1', name: 'TH' }, { thToken: 't', thUserId: 'th1' }],
} as const;
let since = '';
const go = async (platform: keyof typeof ACC, caption: string, o: { media?: any[]; plan?: string[]; taken?: (id: string) => boolean; link?: string | null } = {}) => {
  sends = 0;
  next = [...(o.plan || [])];
  since ||= new Date().toISOString();
  const [a, s] = ACC[platform] as any;
  return publish(a, s, { caption, link: o.link ?? null, media: o.media || [pic], since, taken: o.taken }).then(
    (r) => ({ r, e: null as any }),
    (e) => ({ r: null, e })
  );
};
const copies = (list: string, text: string) => up[list].filter((r) => r.text.startsWith(text)).length;

// ---- Instagram
let x = await go('INSTAGRAM', 'one normal post');
check('Instagram, all well: one post', !!x.r && sends === 1 && copies('media', 'one normal') === 1);
x = await go('INSTAGRAM', 'two   with an\nerror 🌵', { plan: ['ERROR_UP'], link: 'https://example.com/p/2' });
check('Instagram answers "limit reached", post is up: counted as posted, one copy', !!x.r?.url && sends === 1 && copies('media', 'two') === 1, x.e?.message || x.r?.url);
x = await go('INSTAGRAM', 'two   with an\nerror 🌵', { link: 'https://example.com/p/2' });
check('the same post tried again (retry button, restart): nothing is sent', !!x.r && sends === 0 && copies('media', 'two') === 1);
x = await go('INSTAGRAM', 'three cut line', { plan: ['CUT_UP'] });
check('Instagram, line cut while publishing, post is up: one copy', !!x.r && sends === 1 && copies('media', 'three') === 1, x.e?.message);
x = await go('INSTAGRAM', 'four held back', { plan: ['HELD'] });
check('Instagram holds back and the post is not there: failed at once, no storm of tries', x.e instanceof Permanent && /spam check/.test(x.e.message) && sends === 1, x.e?.message);
x = await go('INSTAGRAM', 'five real trouble', { plan: ['ERROR'] });
check('Instagram, passing error and not up: may be tried again', !!x.e && !(x.e instanceof Permanent) && !(x.e instanceof NeedsUser) && noAnswer(x.e) && copies('media', 'five') === 0, x.e?.message);
x = await go('INSTAGRAM', 'five real trouble');
check('... and the next try posts it: one copy', !!x.r && sends === 1 && copies('media', 'five') === 1);
up.media.push({ id: 'old', text: 'six same words as last month', at: stamp(Date.now() - 30 * 86400_000) });
x = await go('INSTAGRAM', 'six same words as last month');
check('an old post with the same words does not stop a new one', !!x.r && sends === 1 && copies('media', 'six') === 2);
const first = x.r!.externalId;
x = await go('INSTAGRAM', 'six same words as last month', { taken: (id) => id === first });
check('two posts of the app with the same words both go out', !!x.r && sends === 1 && copies('media', 'six') === 3);
for (let i = 0; i < 5; i++) up.media.unshift({ id: `other${i}`, text: `other ${i}`, at: stamp() });
x = await go('INSTAGRAM', 'one normal post');
check('found again on a later page of the list', !!x.r && sends === 0);
listError = 'permission';
x = await go('INSTAGRAM', 'seven list not readable');
check('the list may not be read: posts as before', !!x.r && sends === 1);
listError = 'cut';
x = await go('INSTAGRAM', 'eight no internet');
check('no internet before sending: nothing sent, tried later', noAnswer(x.e) && sends === 0, x.e?.message);
listError = '';
x = await go('INSTAGRAM', 'nine album', { media: [pic, pic, pic], plan: ['ERROR_UP'] });
check('Instagram album with the same error: one copy', !!x.r && sends === 1 && copies('media', 'nine') === 1);
x = await go('INSTAGRAM', 'ten reel', { media: [film], plan: ['ERROR_UP'] });
check('Instagram video with the same error: one copy', !!x.r && sends === 1 && copies('media', 'ten') === 1);

// ---- Facebook and Threads
for (const [name, list, media] of [['FACEBOOK', 'published_posts', [pic, pic]], ['FACEBOOK', 'videos', [film]], ['FACEBOOK', 'published_posts', []], ['THREADS', 'threads', [pic]], ['THREADS', 'threads', []]] as const) {
  const what = `${name} ${media.length ? (media[0] === film ? 'video' : `${media.length} picture(s)`) : 'text'}`;
  const text = `${what} post`;
  x = await go(name, text, { media: [...media], plan: ['CUT_UP'], link: 'https://example.com/p/9' });
  const a = !!x.r && sends === 1;
  x = await go(name, text, { media: [...media], link: 'https://example.com/p/9' });
  check(`${what}: line cut, post is up: one copy, not sent again`, a && !!x.r && sends === 0 && copies(list, text) === 1, x.e?.message);
}

// ---- accounts: the real worker process against the stand-in
const ws = newId('ws');
q.run("INSERT INTO workspaces (id,name,slug,plan_id,created_at) VALUES (?, 'Test', ?, 'internal', ?)", ws, ws, now());
const acc = newId('acc');
q.run("INSERT INTO social_accounts (id,workspace_id,platform,mode,external_id,name,secret_enc,status,created_at) VALUES (?,?, 'FACEBOOK', 'API', 'page1', 'Test Page', ?, 'CONNECTED', ?)", acc, ws, seal({ pageToken: 't' }), now());
const runCheck = async () => {
  const id = enqueue('CHECK_ACCOUNT', { accountId: acc }, { workspaceId: ws, maxAttempts: 4 })!;
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 500));
    const j = q.get<any>('SELECT status, attempts, last_error FROM jobs WHERE id = ?', id);
    if (j.attempts > 0 && j.status !== 'RUNNING') {
      q.run("UPDATE jobs SET status = 'DONE' WHERE id = ?", id);
      return j;
    }
  }
  throw new Error('the worker did nothing');
};
const state = () => `${q.get<any>('SELECT status FROM social_accounts WHERE id = ?', acc).status}, mails ${q.get<any>("SELECT COUNT(*) n FROM notifications WHERE workspace_id = ? AND level = 'ACTION'", ws).n}`;
account = 'cut';
const child = spawn(process.execPath, ['--import', 'tsx', path.join(APP_DIR, 'server', 'worker.ts')], { env: { ...process.env }, stdio: 'ignore' });
try {
  let j = await runCheck();
  check('no internet for a moment: account stays connected, no mail, checked again soon', state() === 'CONNECTED, mails 0' && j.status === 'QUEUED', `${state()}, job ${j.status}: ${j.last_error}`);
  account = 'expired';
  j = await runCheck();
  check('login really over: "needs attention" and one mail', state() === 'NEEDS_ATTENTION, mails 1', `${state()}, job ${j.status}`);
  account = 'ok';
  await runCheck();
  check('login works again: connected', state() === 'CONNECTED, mails 1', state());
} finally {
  child.kill();
}

// ---- YouTube through a plan that takes one video in 30 days
const yt = newId('acc');
q.run("INSERT INTO social_accounts (id,workspace_id,platform,mode,external_id,name,status,created_at) VALUES (?,?, 'YOUTUBE', 'API', 'up:x', 'YT', 'CONNECTED', ?)", yt, ws, now());
const day = 86400_000;
const t0 = Date.now();
const ytPost = (daysAgo: number, status: string, error: string | null) => {
  const post = newId('pst');
  const at = new Date(t0 - daysAgo * day).toISOString();
  q.run("INSERT INTO posts (id,workspace_id,caption,status,created_by,created_at,updated_at) VALUES (?,?, 'x', 'PUBLISHED', 'x', ?, ?)", post, ws, at, at);
  q.run('INSERT INTO post_targets (id,post_id,workspace_id,account_id,status,error,published_at) VALUES (?,?,?,?,?,?,?)', newId('tgt'), post, ws, yt, status, error, status === 'PUBLISHED' ? at : null);
};
check('YouTube, nothing said yet: no waiting', youtubeWaits(ws) === false);
ytPost(6, 'PUBLISHED', null);
check('YouTube, a post but no word about a limit: no waiting', youtubeWaits(ws) === false);
ytPost(1, 'NEEDS_USER', 'YouTube (Upload-Post): YouTube uploads on the Free plan are limited to 1 video every 30 days for now.');
check('YouTube, "1 video every 30 days", last one 6 days ago: waits', youtubeWaits(ws) === true);
check('... and goes on after 30 days', youtubeWaits(ws, t0 + 25 * day) === false);
ytPost(0, 'PUBLISHED', null);
check('... and at once when a video works again (another plan)', youtubeWaits(ws) === false);

server.close();
try {
  fs.rmSync(tmp, { recursive: true, force: true });
} catch {
  /* Windows keeps the open test database; the system cleans its temp folder */
}
console.log(`\n${good} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
