// The AI Marketing app's own database (SQLite through Node's built-in node:sqlite). It is separate
// from the store's Firestore: marketing jobs, social tokens and records never go into the store.
// Every business row carries workspace_id, so the same tables serve many businesses later (SaaS).
// The SQL is plain enough to move to PostgreSQL when the app gets its own cloud server.
import path from 'path';
import crypto from 'crypto';
import { DatabaseSync } from 'node:sqlite';
import { env } from './env';

let db: DatabaseSync;

const MIGRATIONS: string[] = [
  // 1: tenants, people, plans
  `
  CREATE TABLE plans (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, price_monthly INTEGER NOT NULL DEFAULT 0, currency TEXT NOT NULL DEFAULT 'PKR',
    max_accounts INTEGER NOT NULL, max_posts_month INTEGER NOT NULL, max_ai_month INTEGER NOT NULL, max_users INTEGER NOT NULL,
    white_label INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE workspaces (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT UNIQUE NOT NULL, plan_id TEXT NOT NULL REFERENCES plans(id),
    status TEXT NOT NULL DEFAULT 'ACTIVE', brand_name TEXT, brand_logo TEXT, brand_color TEXT,
    store_link INTEGER NOT NULL DEFAULT 0, timezone TEXT NOT NULL DEFAULT 'Asia/Karachi', created_at TEXT NOT NULL
  );
  CREATE TABLE users (
    id TEXT PRIMARY KEY, firebase_uid TEXT UNIQUE NOT NULL, email TEXT NOT NULL, name TEXT,
    super_admin INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, last_seen_at TEXT
  );
  CREATE TABLE memberships (
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('OWNER','ADMIN','EDITOR','VIEWER')), created_at TEXT NOT NULL,
    PRIMARY KEY (workspace_id, user_id)
  );
  CREATE TABLE invites (
    id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, email TEXT NOT NULL,
    role TEXT NOT NULL, created_by TEXT NOT NULL, created_at TEXT NOT NULL, accepted_at TEXT
  );
  CREATE TABLE subscriptions (
    id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, plan_id TEXT NOT NULL,
    status TEXT NOT NULL, period_start TEXT NOT NULL, period_end TEXT NOT NULL, provider TEXT, provider_ref TEXT, created_at TEXT NOT NULL
  );
  CREATE TABLE usage (
    workspace_id TEXT NOT NULL, month TEXT NOT NULL, metric TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (workspace_id, month, metric)
  );
  CREATE TABLE clients (
    id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, name TEXT NOT NULL,
    contact TEXT, notes TEXT, created_at TEXT NOT NULL
  );
  `,
  // 2: social accounts, content, jobs, logs
  `
  CREATE TABLE social_accounts (
    id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, client_id TEXT,
    platform TEXT NOT NULL, mode TEXT NOT NULL CHECK (mode IN ('API','ASSISTED')),
    external_id TEXT, name TEXT NOT NULL, handle TEXT,
    secret_enc TEXT, scopes TEXT, status TEXT NOT NULL DEFAULT 'CONNECTED', status_detail TEXT,
    checked_at TEXT, created_at TEXT NOT NULL
  );
  CREATE INDEX social_accounts_ws ON social_accounts(workspace_id);
  CREATE TABLE media (
    id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('IMAGE','VIDEO')), file TEXT, url TEXT, source TEXT NOT NULL,
    product_id TEXT, prompt TEXT, bytes INTEGER, created_at TEXT NOT NULL
  );
  CREATE INDEX media_ws ON media(workspace_id);
  CREATE TABLE posts (
    id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, client_id TEXT,
    title TEXT, caption TEXT NOT NULL, link TEXT, product_ids TEXT NOT NULL DEFAULT '[]', media_ids TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL CHECK (status IN ('DRAFT','SCHEDULED','PUBLISHING','PUBLISHED','PARTIAL','FAILED','CANCELLED')),
    scheduled_at TEXT, created_by TEXT NOT NULL, ai_generated INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  CREATE INDEX posts_ws_time ON posts(workspace_id, scheduled_at);
  CREATE TABLE post_targets (
    id TEXT PRIMARY KEY, post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE, workspace_id TEXT NOT NULL,
    account_id TEXT NOT NULL REFERENCES social_accounts(id) ON DELETE CASCADE,
    status TEXT NOT NULL CHECK (status IN ('PENDING','QUEUED','PUBLISHING','PUBLISHED','FAILED','NEEDS_USER','CANCELLED')),
    external_id TEXT, external_url TEXT, error TEXT, published_at TEXT,
    likes INTEGER, comments INTEGER, shares INTEGER, views INTEGER, stats_at TEXT
  );
  CREATE INDEX post_targets_post ON post_targets(post_id);
  CREATE TABLE jobs (
    id TEXT PRIMARY KEY, workspace_id TEXT, type TEXT NOT NULL, payload TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('QUEUED','RUNNING','DONE','FAILED','PAUSED','CANCELLED')),
    run_at TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, max_attempts INTEGER NOT NULL DEFAULT 5,
    locked_by TEXT, locked_until TEXT, last_error TEXT, dedupe_key TEXT UNIQUE,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, finished_at TEXT
  );
  CREATE INDEX jobs_due ON jobs(status, run_at);
  CREATE TABLE activity (
    id INTEGER PRIMARY KEY AUTOINCREMENT, workspace_id TEXT, user_id TEXT, actor TEXT NOT NULL,
    action TEXT NOT NULL, target TEXT, detail TEXT, at TEXT NOT NULL
  );
  CREATE INDEX activity_ws ON activity(workspace_id, id);
  CREATE TABLE notifications (
    id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, level TEXT NOT NULL, title TEXT NOT NULL, body TEXT,
    link TEXT, read_at TEXT, emailed_at TEXT, created_at TEXT NOT NULL
  );
  CREATE INDEX notifications_ws ON notifications(workspace_id, created_at);
  CREATE TABLE worker_heartbeats (id TEXT PRIMARY KEY, host TEXT, pid INTEGER, started_at TEXT, seen_at TEXT, jobs_done INTEGER NOT NULL DEFAULT 0);
  `,
  // 3: the business's standing instructions for the AI
  `ALTER TABLE workspaces ADD COLUMN standing_rules TEXT;`,
  // 4: autopilot (daily automatic posts) and what it already used, so nothing repeats
  `
  ALTER TABLE workspaces ADD COLUMN autopilot TEXT;
  CREATE TABLE autopilot_items (
    workspace_id TEXT NOT NULL, kind TEXT NOT NULL, ref TEXT NOT NULL, post_id TEXT, at TEXT NOT NULL,
    PRIMARY KEY (workspace_id, kind, ref)
  );
  `,
  // 5: Upload-Post connection (the owner's API key, encrypted, and the profile name)
  `ALTER TABLE workspaces ADD COLUMN uploadpost_enc TEXT;`,
];

const SEED_PLANS = [
  // internal: the store's own workspace; the others are for selling the app later
  { id: 'internal', name: 'Internal (Anokha)', price: 0, acc: 1000, posts: 100000, ai: 100000, users: 100, wl: 1 },
  { id: 'starter', name: 'Starter', price: 2999, acc: 3, posts: 60, ai: 100, users: 1, wl: 0 },
  { id: 'growth', name: 'Growth', price: 7999, acc: 10, posts: 300, ai: 600, users: 5, wl: 0 },
  { id: 'agency', name: 'Agency', price: 19999, acc: 50, posts: 2000, ai: 4000, users: 25, wl: 1 },
];

export function openDb(): DatabaseSync {
  if (db) return db;
  db = new DatabaseSync(path.join(env.dataDir, 'marketing.db'));
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec('CREATE TABLE IF NOT EXISTS schema_version (v INTEGER NOT NULL)');
  const row = db.prepare('SELECT v FROM schema_version').get() as { v: number } | undefined;
  let v = row?.v ?? 0;
  if (!row) db.prepare('INSERT INTO schema_version (v) VALUES (0)').run();
  for (; v < MIGRATIONS.length; v++) {
    tx(() => {
      db.exec(MIGRATIONS[v]);
      db.prepare('UPDATE schema_version SET v = ?').run(v + 1);
    });
  }
  const ins = db.prepare(
    `INSERT OR IGNORE INTO plans (id,name,price_monthly,max_accounts,max_posts_month,max_ai_month,max_users,white_label) VALUES (?,?,?,?,?,?,?,?)`
  );
  for (const p of SEED_PLANS) ins.run(p.id, p.name, p.price, p.acc, p.posts, p.ai, p.users, p.wl);
  return db;
}

/** Runs fn in one transaction (all or nothing) */
export function tx<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

export const q = {
  get: <T = any>(sql: string, ...a: any[]) => openDb().prepare(sql).get(...a) as T | undefined,
  all: <T = any>(sql: string, ...a: any[]) => openDb().prepare(sql).all(...a) as T[],
  run: (sql: string, ...a: any[]) => openDb().prepare(sql).run(...a),
};

export const newId = (prefix: string) => `${prefix}_${crypto.randomBytes(9).toString('base64url')}`;
export const now = () => new Date().toISOString();
export const month = (d = new Date()) => d.toISOString().slice(0, 7);
