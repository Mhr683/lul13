// Posts, their targets (one per social account), scheduling and the monthly limits of the plan.
import { q, newId, now, month, tx } from './db';
import { enqueue } from './queue';

export type Limits = { max_accounts: number; max_posts_month: number; max_ai_month: number; max_users: number; white_label: number };

export function limitsOf(workspaceId: string): Limits {
  return q.get<Limits>('SELECT p.* FROM workspaces w JOIN plans p ON p.id = w.plan_id WHERE w.id = ?', workspaceId)!;
}
export function used(workspaceId: string, metric: 'posts' | 'ai'): number {
  return q.get<{ count: number }>('SELECT count FROM usage WHERE workspace_id = ? AND month = ? AND metric = ?', workspaceId, month(), metric)?.count ?? 0;
}
/** Counts one use, or throws when the plan's monthly limit is reached */
export function spend(workspaceId: string, metric: 'posts' | 'ai', n = 1) {
  const l = limitsOf(workspaceId);
  const max = metric === 'posts' ? l.max_posts_month : l.max_ai_month;
  if (used(workspaceId, metric) + n > max) throw Object.assign(new Error(`Your plan allows ${max} ${metric === 'posts' ? 'posts' : 'AI uses'} a month. Upgrade the plan for more.`), { status: 402 });
  q.run(
    'INSERT INTO usage (workspace_id,month,metric,count) VALUES (?,?,?,?) ON CONFLICT(workspace_id,month,metric) DO UPDATE SET count = count + excluded.count',
    workspaceId,
    month(),
    metric,
    n
  );
}

export function createPost(workspaceId: string, userId: string, o: { title?: string; caption: string; link?: string | null; productIds: string[]; mediaIds: string[]; accountIds: string[]; clientId?: string | null; ai?: boolean }) {
  const accounts = o.accountIds.length
    ? q.all<{ id: string }>(`SELECT id FROM social_accounts WHERE workspace_id = ? AND id IN (${o.accountIds.map(() => '?').join(',')})`, workspaceId, ...o.accountIds)
    : [];
  if (!accounts.length) throw Object.assign(new Error('Choose at least one account.'), { status: 400 });
  const id = newId('pst');
  tx(() => {
    q.run(
      `INSERT INTO posts (id,workspace_id,client_id,title,caption,link,product_ids,media_ids,status,created_by,ai_generated,created_at,updated_at)
       VALUES (?,?,?,?,?,?,?,?, 'DRAFT', ?,?,?,?)`,
      id,
      workspaceId,
      o.clientId ?? null,
      o.title ?? null,
      o.caption,
      o.link ?? null,
      JSON.stringify(o.productIds),
      JSON.stringify(o.mediaIds),
      userId,
      o.ai ? 1 : 0,
      now(),
      now()
    );
    for (const a of accounts) q.run("INSERT INTO post_targets (id,post_id,workspace_id,account_id,status) VALUES (?,?,?,?, 'PENDING')", newId('tgt'), id, workspaceId, a.id);
  });
  return id;
}

/** Puts every not-yet-published target of the post in the queue for the given time (now or later) */
export function schedulePost(workspaceId: string, postId: string, at: Date) {
  const post = q.get<any>('SELECT * FROM posts WHERE id = ? AND workspace_id = ?', postId, workspaceId);
  if (!post) throw Object.assign(new Error('Post not found.'), { status: 404 });
  if (['PUBLISHED', 'CANCELLED'].includes(post.status)) throw Object.assign(new Error('This post is already finished.'), { status: 409 });
  const runAt = at.toISOString();
  const first = post.status === 'DRAFT';
  if (first) spend(workspaceId, 'posts');
  tx(() => {
    for (const t of q.all<any>("SELECT * FROM post_targets WHERE post_id = ? AND status IN ('PENDING','QUEUED','FAILED','NEEDS_USER')", postId)) {
      q.run("UPDATE post_targets SET status = 'QUEUED', error = NULL WHERE id = ?", t.id);
      // one publishing job per target: moved if it exists, made if not
      const moved = q.run(
        "UPDATE jobs SET status = 'QUEUED', run_at = ?, attempts = 0, last_error = NULL, finished_at = NULL, updated_at = ? WHERE dedupe_key = ? AND status IN ('QUEUED','PAUSED','FAILED','CANCELLED')",
        runAt,
        now(),
        `pub:${t.id}`
      ).changes;
      if (!moved) enqueue('PUBLISH_TARGET', { targetId: t.id }, { workspaceId, runAt, dedupeKey: `pub:${t.id}`, maxAttempts: 4 });
    }
    q.run("UPDATE posts SET status = 'SCHEDULED', scheduled_at = ?, updated_at = ? WHERE id = ?", runAt, now(), postId);
  });
}

export function cancelPost(workspaceId: string, postId: string) {
  tx(() => {
    for (const t of q.all<any>("SELECT id FROM post_targets WHERE post_id = ? AND workspace_id = ? AND status IN ('PENDING','QUEUED','NEEDS_USER','FAILED')", postId, workspaceId)) {
      q.run("UPDATE post_targets SET status = 'CANCELLED' WHERE id = ?", t.id);
      q.run("UPDATE jobs SET status = 'CANCELLED', updated_at = ? WHERE dedupe_key = ? AND status IN ('QUEUED','PAUSED','FAILED')", now(), `pub:${t.id}`);
    }
    // a draft has nothing published: it is simply cancelled
    q.run("UPDATE posts SET status = 'CANCELLED', updated_at = ? WHERE id = ? AND workspace_id = ? AND status = 'DRAFT'", now(), postId, workspaceId);
    refreshPostStatus(postId);
  });
}

/** The post's status from its targets */
export function refreshPostStatus(postId: string) {
  const ts = q.all<{ status: string }>('SELECT status FROM post_targets WHERE post_id = ?', postId).map((t) => t.status);
  const post = q.get<{ status: string }>('SELECT status FROM posts WHERE id = ?', postId);
  if (!post || post.status === 'DRAFT') return;
  const live = ts.filter((s) => s !== 'CANCELLED');
  let s: string;
  if (!live.length) s = 'CANCELLED';
  else if (live.every((x) => x === 'PUBLISHED')) s = 'PUBLISHED';
  else if (live.some((x) => x === 'PUBLISHING')) s = 'PUBLISHING';
  else if (live.some((x) => x === 'QUEUED')) s = live.some((x) => x === 'PUBLISHED') ? 'PUBLISHING' : 'SCHEDULED';
  else if (live.some((x) => x === 'PUBLISHED')) s = 'PARTIAL';
  else s = live.every((x) => x === 'FAILED') ? 'FAILED' : 'PARTIAL';
  q.run('UPDATE posts SET status = ?, updated_at = ? WHERE id = ?', s, now(), postId);
}
