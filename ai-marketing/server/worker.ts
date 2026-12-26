// Background worker: a separate process that runs the queue (publishing, statistics, account checks).
// Run it beside the web server: `node --import tsx ai-marketing/server/worker.ts`. Several workers may
// run at once; a job taken by a worker that stopped is taken again after its lease runs out.
import { env, requireEnv } from './env';
import { openDb, q, now } from './db';
import { claim, complete, fail, heartbeat, enqueue, NeedsUser, noAnswer, WORKER_ID, type Job } from './queue';
import { publish, stats, meta, PLATFORMS, type Account, type Secret } from './publishers';
import { open, seal } from './vault';
import { uploadPost } from './uploadpost';
import { pinterest, type PinSecret } from './pinterest';
import { mediaOf } from './media';
import { refreshPostStatus } from './posts';
import { log, notify } from './activity';
import { autopilotOf, runAutopilot } from './autopilot';
import { fnOn, startControl } from './control';

requireEnv();
openDb();

const accountOf = (id: string) => q.get<Account & { workspace_id: string; secret_enc: string | null; status: string }>('SELECT * FROM social_accounts WHERE id = ?', id);

async function publishTarget(job: Job) {
  const { targetId } = JSON.parse(job.payload);
  const t = q.get<any>('SELECT * FROM post_targets WHERE id = ?', targetId);
  if (!t || t.status === 'PUBLISHED' || t.status === 'CANCELLED') return; // already done: nothing twice
  const post = q.get<any>('SELECT * FROM posts WHERE id = ?', t.post_id);
  const acc = accountOf(t.account_id);
  if (!post || !acc) return;
  const secret = open<Secret>(acc.secret_enc);
  // Upload-Post: the request id is saved BEFORE sending, so a later try asks Upload-Post what happened
  // to that request instead of posting twice (uploadpost.ts)
  const viaUploadPost = acc.mode === 'API' && !!secret?.upKey;
  const requestId = viaUploadPost ? (String(t.external_id || '').startsWith('up:') ? String(t.external_id).slice(3) : `${t.id}-${Date.now().toString(36)}`) : undefined;
  if (t.status === 'PUBLISHING' && !viaUploadPost) {
    // the last try stopped half-way (server restart): it may already be on the platform, so a person
    // checks first instead of posting it twice
    throw new NeedsUser(`${PLATFORMS[acc.platform].name}: the last try was cut off. Check the account: if the post is there press "Posted", otherwise "Retry".`);
  }
  q.run("UPDATE post_targets SET status = 'PUBLISHING', error = NULL, external_id = COALESCE(?, external_id) WHERE id = ?", requestId ? `up:${requestId}` : null, t.id);
  refreshPostStatus(post.id);
  const media = mediaOf(post.workspace_id, JSON.parse(post.media_ids));
  // since / taken: the account is looked at before and after sending, so the same post never goes up twice
  const taken = (id: string) => !!q.get('SELECT id FROM post_targets WHERE account_id = ? AND external_id = ? AND id != ?', acc.id, id, t.id);
  const r = await publish(acc, secret, { caption: post.caption, link: post.link, media, requestId, since: post.created_at, taken });
  q.run("UPDATE post_targets SET status = 'PUBLISHED', external_id = ?, external_url = ?, published_at = ?, error = NULL WHERE id = ?", r.externalId, r.url, now(), t.id);
  refreshPostStatus(post.id);
  log({ workspaceId: post.workspace_id, actor: 'worker', action: 'post.published', target: post.id, detail: { platform: acc.platform, url: r.url } });
  // statistics after one hour and after one day
  enqueue('REFRESH_STATS', { targetId: t.id }, { workspaceId: post.workspace_id, runAt: new Date(Date.now() + 3600_000).toISOString(), dedupeKey: `stats1:${t.id}` });
  enqueue('REFRESH_STATS', { targetId: t.id }, { workspaceId: post.workspace_id, runAt: new Date(Date.now() + 86400_000).toISOString(), dedupeKey: `stats24:${t.id}` });
}

async function refreshStats(job: Job) {
  if (!fnOn('numbers')) return; // Admin → Control
  const { targetId } = JSON.parse(job.payload);
  const t = q.get<any>("SELECT * FROM post_targets WHERE id = ? AND status = 'PUBLISHED'", targetId);
  const acc = t && accountOf(t.account_id);
  if (!t || !acc || !t.external_id) return;
  const s = await stats(acc, open<Secret>(acc.secret_enc), t.external_id);
  if (s) q.run('UPDATE post_targets SET likes = ?, comments = ?, shares = ?, views = ?, stats_at = ? WHERE id = ?', s.likes, s.comments, s.shares, s.views, now(), t.id);
}

/** No answer (internet away for a moment) says nothing about a login: the check is made again a little later,
 *  the account stays as it was and nobody gets a mail */
async function checkAccount(job: Job) {
  const { accountId } = JSON.parse(job.payload);
  const acc = accountOf(accountId);
  if (!acc || acc.mode !== 'API') return;
  const s = open<Secret>(acc.secret_enc);
  if (s?.upKey && s.upUser) {
    // Upload-Post account: still linked there, and no new login needed
    try {
      const a = (await uploadPost.linked(s.upKey, s.upUser)).find((x) => x.platform === acc.platform);
      const problem = !a ? 'Not connected on Upload-Post any more' : a.reauth ? 'Upload-Post asks to connect it again' : '';
      q.run('UPDATE social_accounts SET status = ?, status_detail = ?, checked_at = ? WHERE id = ?', problem ? 'NEEDS_ATTENTION' : 'CONNECTED', problem || null, now(), acc.id);
      if (problem && acc.status !== 'NEEDS_ATTENTION') await notify(acc.workspace_id, { level: 'ACTION', title: `${acc.name}: connect it again`, body: `${problem}. Accounts → Upload-Post → Connect accounts.`, link: '/#/accounts' });
    } catch (e: any) {
      if (noAnswer(e)) throw e;
      q.run("UPDATE social_accounts SET status = 'NEEDS_ATTENTION', status_detail = ?, checked_at = ? WHERE id = ?", String(e.message).slice(0, 300), now(), acc.id);
    }
    return;
  }
  if (s?.igToken) {
    // Instagram Login token: still valid, and renewed once it is a week old (it lasts 60 days)
    try {
      let token = s.igToken;
      const age = Date.now() - Date.parse(s.igTokenAt || '1970-01-01');
      if (age > 7 * 86400_000) {
        token = (await meta.refreshInstagram(token)).token;
        q.run('UPDATE social_accounts SET secret_enc = ? WHERE id = ?', seal({ ...s, igToken: token, igTokenAt: now() }), acc.id);
      }
      const me = await meta.checkInstagram(token);
      q.run("UPDATE social_accounts SET status = 'CONNECTED', status_detail = NULL, name = ?, handle = ?, checked_at = ? WHERE id = ?", `@${me.username}`, me.username, now(), acc.id);
    } catch (e: any) {
      if (noAnswer(e)) throw e;
      q.run("UPDATE social_accounts SET status = 'NEEDS_ATTENTION', status_detail = ?, checked_at = ? WHERE id = ?", String(e.message).slice(0, 300), now(), acc.id);
      if (acc.status !== 'NEEDS_ATTENTION') await notify(acc.workspace_id, { level: 'ACTION', title: `${acc.name}: connect Instagram again`, body: `${e.message}. Accounts → Instagram (direct) → paste a new token.`, link: '/#/accounts' });
    }
    return;
  }
  if (s?.pinToken) {
    // Pinterest: the access token lasts 30 days; renewed with the refresh token when 20 days old
    try {
      let cur = s as PinSecret;
      if (Date.now() - Date.parse(cur.pinTokenAt || '1970-01-01') > 20 * 86400_000) {
        const t = await pinterest.refresh(cur);
        cur = { ...cur, pinToken: t.token, pinRefresh: t.refresh || cur.pinRefresh, pinTokenAt: now() };
        q.run('UPDATE social_accounts SET secret_enc = ? WHERE id = ?', seal(cur), acc.id);
      }
      await pinterest.me(cur.pinToken);
      q.run("UPDATE social_accounts SET status = 'CONNECTED', status_detail = NULL, checked_at = ? WHERE id = ?", now(), acc.id);
    } catch (e: any) {
      if (noAnswer(e)) throw e;
      q.run("UPDATE social_accounts SET status = 'NEEDS_ATTENTION', status_detail = ?, checked_at = ? WHERE id = ?", String(e.message).slice(0, 300), now(), acc.id);
      if (acc.status !== 'NEEDS_ATTENTION') await notify(acc.workspace_id, { level: 'ACTION', title: `${acc.name}: connect Pinterest again`, body: `${e.message}. Accounts → Pinterest (direct) → Connect.`, link: '/#/accounts' });
    }
    return;
  }
  if (s?.thToken) {
    // Threads token: still valid, and renewed once it is a week old (it lasts 60 days)
    try {
      let token = s.thToken;
      const age = Date.now() - Date.parse(s.thTokenAt || '1970-01-01');
      if (age > 7 * 86400_000) {
        token = (await meta.refreshThreads(token)).token;
        q.run('UPDATE social_accounts SET secret_enc = ? WHERE id = ?', seal({ ...s, thToken: token, thTokenAt: now() }), acc.id);
      }
      const me = await meta.checkThreads(token);
      q.run("UPDATE social_accounts SET status = 'CONNECTED', status_detail = NULL, name = ?, handle = ?, checked_at = ? WHERE id = ?", `@${me.username}`, me.username, now(), acc.id);
    } catch (e: any) {
      if (noAnswer(e)) throw e;
      q.run("UPDATE social_accounts SET status = 'NEEDS_ATTENTION', status_detail = ?, checked_at = ? WHERE id = ?", String(e.message).slice(0, 300), now(), acc.id);
      if (acc.status !== 'NEEDS_ATTENTION') await notify(acc.workspace_id, { level: 'ACTION', title: `${acc.name}: connect Threads again`, body: `${e.message}. Accounts → Threads (direct) → paste a new token.`, link: '/#/accounts' });
    }
    return;
  }
  if (acc.platform === 'INSTAGRAM' && s?.pageToken && !s.pageId && s.igUserId) {
    // Unified-login (system-user) token: the Instagram account still answers
    try {
      const me = await meta.checkInstagramById(s.igUserId, s.pageToken);
      q.run("UPDATE social_accounts SET status = 'CONNECTED', status_detail = NULL, handle = ?, checked_at = ? WHERE id = ?", me.username, now(), acc.id);
    } catch (e: any) {
      if (noAnswer(e)) throw e;
      q.run("UPDATE social_accounts SET status = 'NEEDS_ATTENTION', status_detail = ?, checked_at = ? WHERE id = ?", String(e.message).slice(0, 300), now(), acc.id);
      if (acc.status !== 'NEEDS_ATTENTION') await notify(acc.workspace_id, { level: 'ACTION', title: `${acc.name}: connect Instagram again`, body: String(e.message), link: '/#/accounts' });
    }
    return;
  }
  try {
    const page = await meta.checkPage(acc.platform === 'FACEBOOK' ? acc.external_id! : String(s?.pageId || ''), String(s?.pageToken || ''));
    const ok = acc.platform === 'FACEBOOK' || !!page.ig;
    q.run('UPDATE social_accounts SET status = ?, status_detail = ?, checked_at = ? WHERE id = ?', ok ? 'CONNECTED' : 'NEEDS_ATTENTION', ok ? null : 'Instagram is not linked to the Page', now(), acc.id);
  } catch (e: any) {
    if (noAnswer(e)) throw e;
    q.run("UPDATE social_accounts SET status = 'NEEDS_ATTENTION', status_detail = ?, checked_at = ? WHERE id = ?", String(e.message).slice(0, 300), now(), acc.id);
    if (acc.status !== 'NEEDS_ATTENTION') await notify(acc.workspace_id, { level: 'ACTION', title: `${acc.name}: connection needs attention`, body: String(e.message), link: '/#/accounts' });
  }
}

/** Every 6 hours each API account is checked, so an expired login is noticed before a post fails */
function scheduleChecks() {
  const slot = Math.floor(Date.now() / (6 * 3600_000));
  for (const a of q.all<{ id: string; workspace_id: string }>("SELECT id, workspace_id FROM social_accounts WHERE mode = 'API'")) {
    enqueue('CHECK_ACCOUNT', { accountId: a.id }, { workspaceId: a.workspace_id, dedupeKey: `check:${a.id}:${slot}`, maxAttempts: 4 });
  }
}

/** Every 5 minutes each workspace with Autopilot on gets one round (made posts are never made twice) */
function scheduleAutopilot() {
  const slot = Math.floor(Date.now() / (5 * 60_000));
  for (const w of q.all<{ id: string; autopilot: string | null }>("SELECT id, autopilot FROM workspaces WHERE status = 'ACTIVE' AND store_link = 1 AND autopilot IS NOT NULL")) {
    if (autopilotOf(w.id).enabled) enqueue('AUTOPILOT', {}, { workspaceId: w.id, dedupeKey: `ap:${w.id}:${slot}`, maxAttempts: 2 });
  }
}

const HANDLERS: Partial<Record<Job['type'], (j: Job) => Promise<void>>> = {
  PUBLISH_TARGET: publishTarget,
  REFRESH_STATS: refreshStats,
  CHECK_ACCOUNT: checkAccount,
  AUTOPILOT: async (j) => {
    await runAutopilot(j.workspace_id!, { force: !!JSON.parse(j.payload).force });
  },
};

async function afterFailure(job: Job, status: string, err: any) {
  if (job.type !== 'PUBLISH_TARGET') return;
  const { targetId } = JSON.parse(job.payload);
  const t = q.get<any>('SELECT t.*, a.name AS account_name FROM post_targets t JOIN social_accounts a ON a.id = t.account_id WHERE t.id = ?', targetId);
  if (!t) return;
  if (status === 'QUEUED') {
    // will try again: the target waits in the queue (not "publishing")
    q.run("UPDATE post_targets SET status = 'QUEUED', error = ? WHERE id = ?", String(err.message).slice(0, 500), t.id);
  } else {
    q.run('UPDATE post_targets SET status = ?, error = ? WHERE id = ?', status === 'PAUSED' ? 'NEEDS_USER' : 'FAILED', String(err.message).slice(0, 500), t.id);
    await notify(t.workspace_id, {
      level: status === 'PAUSED' ? 'ACTION' : 'ERROR',
      title: status === 'PAUSED' ? `${t.account_name}: needs you` : `${t.account_name}: post failed`,
      body: String(err.message),
      link: `/#/posts/${t.post_id}`,
    });
  }
  refreshPostStatus(t.post_id);
}

let done = 0;
let stopping = false;
async function loop() {
  console.log(`[marketing-worker] ${WORKER_ID} started (data: ${env.dataDir})`);
  await startControl(); // what the owner switched off, before the first job
  let lastChecks = 0;
  let lastAutopilot = 0;
  while (!stopping) {
    heartbeat(done);
    if (Date.now() - lastChecks > 30 * 60_000) {
      scheduleChecks();
      lastChecks = Date.now();
    }
    if (Date.now() - lastAutopilot > 5 * 60_000) {
      scheduleAutopilot();
      lastAutopilot = Date.now();
    }
    const job = claim();
    if (!job) {
      await new Promise((r) => setTimeout(r, 3000));
      continue;
    }
    const handler = HANDLERS[job.type];
    try {
      if (!handler) throw new Error(`No handler for ${job.type}`);
      await handler(job);
      complete(job);
      done++;
    } catch (err: any) {
      const status = fail(job, err);
      console.warn(`[marketing-worker] ${job.type} ${job.id} -> ${status}: ${err?.message}`);
      log({ workspaceId: job.workspace_id, actor: 'worker', action: `job.${status.toLowerCase()}`, target: job.id, detail: { type: job.type, error: String(err?.message) } });
      await afterFailure(job, status, err).catch(() => {});
    }
  }
}

for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => (stopping = true));
loop().then(() => process.exit(0));
