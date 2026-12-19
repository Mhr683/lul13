// The public API's own small database (SQLite through Node's built-in node:sqlite, like the marketing
// app): events, webhook deliveries with their retries, the request log, idempotency records, OAuth
// access tokens, daily usage and the sandbox data of test keys. Kept on this computer in
// .private/api-hub.db, so none of it uses the store database's free daily reads and writes.
// API keys and webhook subscriptions themselves are in Firestore (api_keys, api_webhooks).
//
// No customer contact details are stored here: events and logs carry ids, numbers and statuses only.
import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL, type TEXT NOT NULL, mode TEXT NOT NULL,
  seller_id TEXT NOT NULL DEFAULT '', key_id TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL, data TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS events_at ON events(at);
CREATE TABLE IF NOT EXISTS deliveries (
  id TEXT PRIMARY KEY, webhook_id TEXT NOT NULL, event_id TEXT NOT NULL, event_type TEXT NOT NULL, body TEXT NOT NULL,
  state TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, next_at INTEGER NOT NULL, locked_at INTEGER NOT NULL DEFAULT 0,
  last_status INTEGER NOT NULL DEFAULT 0, last_error TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, done_at INTEGER NOT NULL DEFAULT 0,
  UNIQUE (webhook_id, event_id)
);
CREATE INDEX IF NOT EXISTS deliveries_due ON deliveries(state, next_at);
CREATE INDEX IF NOT EXISTS deliveries_hook ON deliveries(webhook_id, created_at);
CREATE TABLE IF NOT EXISTS requests (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL, at INTEGER NOT NULL, key_id TEXT NOT NULL, mode TEXT NOT NULL, op TEXT NOT NULL,
  method TEXT NOT NULL, target TEXT NOT NULL DEFAULT '', status INTEGER NOT NULL, code TEXT NOT NULL DEFAULT '', ms INTEGER NOT NULL, ip TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS requests_at ON requests(at);
CREATE TABLE IF NOT EXISTS usage (
  day TEXT NOT NULL, key_id TEXT NOT NULL, requests INTEGER NOT NULL DEFAULT 0, errors INTEGER NOT NULL DEFAULT 0,
  limited INTEGER NOT NULL DEFAULT 0, db_reads INTEGER NOT NULL DEFAULT 0, last_at INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, key_id)
);
CREATE TABLE IF NOT EXISTS idempotency (
  key_id TEXT NOT NULL, idem TEXT NOT NULL, fingerprint TEXT NOT NULL, status INTEGER NOT NULL DEFAULT 0, body TEXT NOT NULL DEFAULT '',
  at INTEGER NOT NULL, PRIMARY KEY (key_id, idem)
);
CREATE TABLE IF NOT EXISTS tokens (
  hash TEXT PRIMARY KEY, key_id TEXT NOT NULL, scopes TEXT NOT NULL, expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sandbox (
  key_id TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL, json TEXT NOT NULL, PRIMARY KEY (key_id, kind, id)
);
`;

const DAY = 86_400_000;
export const dayOf = (ms = Date.now()) => new Date(ms).toISOString().slice(0, 10);

export interface StoredEvent {
  seq: number;
  id: string;
  type: string;
  mode: string;
  at: number;
  data: any;
}
export interface DeliveryRow {
  id: string;
  webhook_id: string;
  event_id: string;
  event_type: string;
  body: string;
  state: 'PENDING' | 'SENDING' | 'DELIVERED' | 'FAILED';
  attempts: number;
  next_at: number;
  last_status: number;
  last_error: string;
  created_at: number;
  done_at: number;
}

export function openApiStore(dir: string) {
  fs.mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(path.join(dir, 'api-hub.db'));
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 3000;');
  db.exec(SCHEMA);
  // A delivery that was being sent when the server stopped is sent again (receivers see the same event id)
  db.exec("UPDATE deliveries SET state = 'PENDING', locked_at = 0 WHERE state = 'SENDING'");

  const q = {
    addEvent: db.prepare('INSERT OR IGNORE INTO events (id, type, mode, seller_id, key_id, at, data) VALUES (?, ?, ?, ?, ?, ?, ?)'),
    addDelivery: db.prepare(
      "INSERT OR IGNORE INTO deliveries (id, webhook_id, event_id, event_type, body, state, next_at, created_at) VALUES (?, ?, ?, ?, ?, 'PENDING', ?, ?)"
    ),
    due: db.prepare("SELECT * FROM deliveries WHERE state = 'PENDING' AND next_at <= ? ORDER BY next_at LIMIT ?"),
    claim: db.prepare("UPDATE deliveries SET state = 'SENDING', locked_at = ?, attempts = attempts + 1 WHERE id = ? AND state = 'PENDING'"),
    finish: db.prepare('UPDATE deliveries SET state = ?, next_at = ?, last_status = ?, last_error = ?, done_at = ?, locked_at = 0 WHERE id = ?'),
    delivery: db.prepare('SELECT * FROM deliveries WHERE id = ?'),
    retry: db.prepare("UPDATE deliveries SET state = 'PENDING', next_at = ?, done_at = 0 WHERE id = ? AND state = 'FAILED'"),
    dropPending: db.prepare("UPDATE deliveries SET state = 'FAILED', last_error = ?, done_at = ? WHERE webhook_id = ? AND state = 'PENDING'"),
    log: db.prepare('INSERT INTO requests (id, at, key_id, mode, op, method, target, status, code, ms, ip) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'),
    use: db.prepare(
      'INSERT INTO usage (day, key_id, requests, errors, limited, db_reads, last_at) VALUES (?, ?, ?, ?, ?, ?, ?) ' +
        'ON CONFLICT (day, key_id) DO UPDATE SET requests = requests + excluded.requests, errors = errors + excluded.errors, ' +
        'limited = limited + excluded.limited, db_reads = db_reads + excluded.db_reads, last_at = MAX(last_at, excluded.last_at)'
    ),
    readsToday: db.prepare('SELECT COALESCE(SUM(db_reads), 0) AS n FROM usage WHERE day = ?'),
    readsOfKey: db.prepare('SELECT COALESCE(SUM(db_reads), 0) AS n FROM usage WHERE day = ? AND key_id = ?'),
    idemAdd: db.prepare('INSERT OR IGNORE INTO idempotency (key_id, idem, fingerprint, at) VALUES (?, ?, ?, ?)'),
    idemGet: db.prepare('SELECT * FROM idempotency WHERE key_id = ? AND idem = ?'),
    idemDone: db.prepare('UPDATE idempotency SET status = ?, body = ? WHERE key_id = ? AND idem = ?'),
    idemDrop: db.prepare('DELETE FROM idempotency WHERE key_id = ? AND idem = ?'),
    tokenAdd: db.prepare('INSERT INTO tokens (hash, key_id, scopes, expires_at) VALUES (?, ?, ?, ?)'),
    tokenGet: db.prepare('SELECT * FROM tokens WHERE hash = ? AND expires_at > ?'),
    tokenDropKey: db.prepare('DELETE FROM tokens WHERE key_id = ?'),
    sbGet: db.prepare('SELECT json FROM sandbox WHERE key_id = ? AND kind = ? AND id = ?'),
    sbList: db.prepare('SELECT json FROM sandbox WHERE key_id = ? AND kind = ? ORDER BY id'),
    sbPut: db.prepare('INSERT INTO sandbox (key_id, kind, id, json) VALUES (?, ?, ?, ?) ON CONFLICT (key_id, kind, id) DO UPDATE SET json = excluded.json'),
    sbCount: db.prepare('SELECT COUNT(*) AS n FROM sandbox WHERE key_id = ?'),
    sbClear: db.prepare('DELETE FROM sandbox WHERE key_id = ?'),
  };
  const rows = <T>(x: unknown) => x as T[];
  const num = (x: unknown) => Number((x as any)?.n) || 0;

  // Old rows are removed once an hour: the log and usage are for monitoring, not an archive
  const clean = () => {
    const now = Date.now();
    db.prepare('DELETE FROM events WHERE at < ?').run(now - 30 * DAY);
    db.prepare("DELETE FROM deliveries WHERE created_at < ? AND state IN ('DELIVERED', 'FAILED')").run(now - 30 * DAY);
    db.prepare('DELETE FROM requests WHERE at < ?').run(now - 14 * DAY);
    db.prepare('DELETE FROM requests WHERE seq < (SELECT MAX(seq) FROM requests) - 100000').run();
    db.prepare('DELETE FROM idempotency WHERE at < ?').run(now - DAY);
    db.prepare('DELETE FROM tokens WHERE expires_at < ?').run(now);
    db.prepare('DELETE FROM usage WHERE day < ?').run(dayOf(now - 90 * DAY));
  };
  clean();
  setInterval(() => {
    try {
      clean();
    } catch (err: any) {
      console.warn('[api-hub] cleaning old records failed:', err?.message);
    }
  }, 3_600_000).unref?.();

  return {
    // ---------------------------------------------------------------- events and deliveries
    /** Saves an event once (the id makes a repeated report of the same change a no-op); true when it is new */
    addEvent: (e: { id: string; type: string; mode: string; sellerId: string; keyId: string; at: number; data: unknown }) =>
      Number(q.addEvent.run(e.id, e.type, e.mode, e.sellerId, e.keyId, e.at, JSON.stringify(e.data)).changes) > 0,
    listEvents: (f: { mode: string; sellerId?: string; keyId?: string; types: string[]; after: number; limit: number }): StoredEvent[] => {
      if (!f.types.length) return [];
      const where = ['mode = ?', 'seq > ?', `type IN (${f.types.map(() => '?').join(', ')})`];
      const args: (string | number)[] = [f.mode, f.after, ...f.types];
      if (f.sellerId) (where.push('seller_id = ?'), args.push(f.sellerId));
      if (f.keyId) (where.push('key_id = ?'), args.push(f.keyId));
      return rows<any>(db.prepare(`SELECT * FROM events WHERE ${where.join(' AND ')} ORDER BY seq LIMIT ?`).all(...args, f.limit)).map((r) => ({
        seq: r.seq,
        id: r.id,
        type: r.type,
        mode: r.mode,
        at: r.at,
        data: JSON.parse(r.data),
      }));
    },
    addDelivery: (id: string, webhookId: string, eventId: string, type: string, body: string) =>
      Number(q.addDelivery.run(id, webhookId, eventId, type, body, Date.now(), Date.now()).changes) > 0,
    dueDeliveries: (limit: number) => rows<DeliveryRow>(q.due.all(Date.now(), limit)),
    claimDelivery: (id: string) => Number(q.claim.run(Date.now(), id).changes) > 0,
    finishDelivery: (id: string, r: { state: DeliveryRow['state']; nextAt?: number; status: number; error: string }) =>
      q.finish.run(r.state, r.nextAt || 0, r.status, r.error.slice(0, 200), r.state === 'PENDING' ? 0 : Date.now(), id),
    delivery: (id: string) => (q.delivery.get(id) as unknown as DeliveryRow) || null,
    retryDelivery: (id: string) => Number(q.retry.run(Date.now(), id).changes) > 0,
    dropPending: (webhookId: string, reason: string) => q.dropPending.run(reason, Date.now(), webhookId),
    deliveriesOf: (webhookId: string, limit: number) =>
      rows<DeliveryRow>(db.prepare('SELECT * FROM deliveries WHERE webhook_id = ? ORDER BY created_at DESC, id LIMIT ?').all(webhookId, limit)),
    failedDeliveries: (limit: number) => rows<DeliveryRow>(db.prepare("SELECT * FROM deliveries WHERE state = 'FAILED' ORDER BY done_at DESC LIMIT ?").all(limit)),
    /** Events of the last 30 days that were never put in the queue of this webhook (it was switched off) */
    eventsWithoutDelivery: (webhookId: string, mode: string, types: string[], since: number, limit: number) =>
      types.length
        ? rows<any>(
            db
              .prepare(
                `SELECT * FROM events e WHERE e.mode = ? AND e.at >= ? AND e.type IN (${types.map(() => '?').join(', ')}) AND NOT EXISTS (SELECT 1 FROM deliveries d WHERE d.webhook_id = ? AND d.event_id = e.id) ORDER BY e.seq LIMIT ?`
              )
              .all(mode, since, ...types, webhookId, limit)
          ).map((r) => ({ seq: Number(r.seq), id: String(r.id), type: String(r.type), mode: String(r.mode), at: Number(r.at), data: JSON.parse(r.data), sellerId: String(r.seller_id), keyId: String(r.key_id) }))
        : [],
    /** Deliveries that were waiting when the webhook was switched off */
    droppedDeliveries: (webhookId: string, reason: string, limit: number) =>
      rows<{ id: string }>(db.prepare("SELECT id FROM deliveries WHERE webhook_id = ? AND state = 'FAILED' AND last_error = ? ORDER BY created_at LIMIT ?").all(webhookId, reason, limit)).map((r) => r.id),
    lastDelivered: (webhookId: string) =>
      Number((db.prepare("SELECT MAX(done_at) AS n FROM deliveries WHERE webhook_id = ? AND state = 'DELIVERED'").get(webhookId) as any)?.n) || 0,
    deliveryCounts: (since: number) =>
      Object.fromEntries(
        rows<{ state: string; n: number }>(db.prepare('SELECT state, COUNT(*) AS n FROM deliveries WHERE created_at >= ? GROUP BY state').all(since)).map((r) => [r.state, r.n])
      ) as Record<string, number>,

    // ---------------------------------------------------------------- request log and usage
    logRequest: (r: { id: string; keyId: string; mode: string; op: string; method: string; target: string; status: number; code: string; ms: number; ip: string }) => {
      const now = Date.now();
      q.log.run(r.id, now, r.keyId, r.mode, r.op, r.method, r.target.slice(0, 120), r.status, r.code, r.ms, r.ip);
      // A refused MCP tool call travels inside a 200 answer: its code tells it
      q.use.run(dayOf(now), r.keyId || '-', 1, r.status >= 400 || r.code ? 1 : 0, r.status === 429 ? 1 : 0, 0, now);
    },
    /** Adds database documents read for a key (0 = the store itself) */
    addReads: (keyId: string, n: number) => q.use.run(dayOf(), keyId || '-', 0, 0, 0, n, Date.now()),
    /** Database documents read through the API today (all keys, or one key) */
    readsToday: (keyId?: string) => num(keyId ? q.readsOfKey.get(dayOf(), keyId) : q.readsToday.get(dayOf())),
    usage: (days: number) =>
      rows<{ day: string; key_id: string; requests: number; errors: number; limited: number; db_reads: number; last_at: number }>(
        db.prepare('SELECT * FROM usage WHERE day >= ? ORDER BY day DESC').all(dayOf(Date.now() - (days - 1) * DAY))
      ),
    failures: (limit: number) =>
      rows<{ id: string; at: number; key_id: string; op: string; method: string; target: string; status: number; code: string; ms: number; ip: string }>(
        db.prepare("SELECT id, at, key_id, op, method, target, status, code, ms, ip FROM requests WHERE status >= 400 OR code <> '' ORDER BY seq DESC LIMIT ?").all(limit)
      ),
    /** Newest refused or failed requests of these keys */
    failuresOf: (keyIds: string[], limit: number) =>
      keyIds.length
        ? rows<{ at: number; key_id: string; op: string; status: number; code: string }>(
            db.prepare(`SELECT at, key_id, op, status, code FROM requests WHERE key_id IN (${keyIds.map(() => '?').join(', ')}) AND (status >= 400 OR code <> '') ORDER BY seq DESC LIMIT ?`).all(...keyIds, limit)
          )
        : [],
    speed: (since: number) => {
      const ms = rows<{ ms: number }>(db.prepare('SELECT ms FROM requests WHERE at >= ? ORDER BY ms').all(since)).map((r) => r.ms);
      const at = (p: number) => (ms.length ? ms[Math.min(ms.length - 1, Math.floor(ms.length * p))] : 0);
      return { requests: ms.length, p50: at(0.5), p95: at(0.95) };
    },

    // ---------------------------------------------------------------- idempotency
    /** Reserves the key. 'NEW' = go on; otherwise what is known about the earlier request with the same key */
    idemStart: (keyId: string, idem: string, fingerprint: string): 'NEW' | { fingerprint: string; status: number; body: string } => {
      if (Number(q.idemAdd.run(keyId, idem, fingerprint, Date.now()).changes) > 0) return 'NEW';
      return q.idemGet.get(keyId, idem) as any;
    },
    idemDone: (keyId: string, idem: string, status: number, body: string) => q.idemDone.run(status, body, keyId, idem),
    idemDrop: (keyId: string, idem: string) => q.idemDrop.run(keyId, idem),

    // ---------------------------------------------------------------- OAuth access tokens (only their hash)
    addToken: (hash: string, keyId: string, scopes: string[], expiresAt: number) => q.tokenAdd.run(hash, keyId, JSON.stringify(scopes), expiresAt),
    token: (hash: string) => {
      const t = q.tokenGet.get(hash, Date.now()) as any;
      return t ? { keyId: String(t.key_id), scopes: JSON.parse(t.scopes) as string[] } : null;
    },
    dropTokens: (keyId: string) => q.tokenDropKey.run(keyId),

    // ---------------------------------------------------------------- sandbox data of one test key
    sandbox: {
      get: (keyId: string, kind: string, id: string) => {
        const r = q.sbGet.get(keyId, kind, id) as any;
        return r ? JSON.parse(r.json) : null;
      },
      list: (keyId: string, kind: string) => rows<{ json: string }>(q.sbList.all(keyId, kind)).map((r) => JSON.parse(r.json)),
      put: (keyId: string, kind: string, id: string, value: unknown) => q.sbPut.run(keyId, kind, id, JSON.stringify(value)),
      count: (keyId: string) => num(q.sbCount.get(keyId)),
      clear: (keyId: string) => q.sbClear.run(keyId),
    },
    close: () => db.close(),
  };
}

export type ApiStore = ReturnType<typeof openApiStore>;
