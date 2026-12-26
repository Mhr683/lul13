// Persistent job queue in the app's database. A worker takes a job by writing a lease (locked_until);
// if the worker or the server stops, the lease runs out and another worker takes the job again, so
// nothing is lost on a restart. Failures retry with growing waits; jobs that need a person are PAUSED.
import os from 'os';
import { q, newId, now, tx } from './db';
import { fnOn } from './control';

export type JobType = 'PUBLISH_TARGET' | 'REFRESH_STATS' | 'CHECK_ACCOUNT' | 'AUTOPILOT' | 'SWEEP';
export type Job = {
  id: string;
  workspace_id: string | null;
  type: JobType;
  payload: string;
  status: string;
  run_at: string;
  attempts: number;
  max_attempts: number;
  last_error: string | null;
};

/** Raised by a handler when a person must act (login expired, OTP, CAPTCHA, assisted posting) */
export class NeedsUser extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NeedsUser';
  }
}
/** Raised when retrying cannot help (bad input, permission missing) */
export class Permanent extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'Permanent';
  }
}

/** No answer or a passing trouble on the other side (internet away, time over, "try again later"): it says
 *  nothing about the login, so nobody has to connect an account again because of it */
export const noAnswer = (e: any) => e?.temporary === true || Number(e?.status) >= 500 || e?.name === 'TimeoutError' || e?.name === 'AbortError' || (e instanceof TypeError && /fetch failed|network/i.test(e.message));

export function enqueue(type: JobType, payload: object, o: { workspaceId?: string; runAt?: string; maxAttempts?: number; dedupeKey?: string } = {}) {
  const id = newId('job');
  const r = q.run(
    `INSERT INTO jobs (id,workspace_id,type,payload,status,run_at,max_attempts,dedupe_key,created_at,updated_at)
     VALUES (?,?,?,?, 'QUEUED', ?,?,?,?,?) ON CONFLICT(dedupe_key) DO NOTHING`,
    id,
    o.workspaceId ?? null,
    type,
    JSON.stringify(payload),
    o.runAt || now(),
    o.maxAttempts ?? 5,
    o.dedupeKey ?? null,
    now(),
    now()
  );
  return r.changes ? id : null;
}

export const WORKER_ID = `${os.hostname()}:${process.pid}`;
const LEASE_MS = 5 * 60_000;

/** Takes the next due job (or one whose lease ran out) for this worker. Posts wait while the owner has posting switched off */
export function claim(): Job | null {
  return tx(() => {
    const t = now();
    const job = q.get<Job>(
      `SELECT * FROM jobs WHERE ((status = 'QUEUED' AND run_at <= ?) OR (status = 'RUNNING' AND locked_until < ?))
       ${fnOn('publish') ? '' : "AND type != 'PUBLISH_TARGET'"} ORDER BY run_at LIMIT 1`,
      t,
      t
    );
    if (!job) return null;
    q.run(
      "UPDATE jobs SET status = 'RUNNING', locked_by = ?, locked_until = ?, attempts = attempts + 1, updated_at = ? WHERE id = ?",
      WORKER_ID,
      new Date(Date.now() + LEASE_MS).toISOString(),
      t,
      job.id
    );
    return { ...job, attempts: job.attempts + 1 };
  });
}

export function complete(job: Job) {
  q.run("UPDATE jobs SET status = 'DONE', locked_by = NULL, locked_until = NULL, last_error = NULL, finished_at = ?, updated_at = ? WHERE id = ?", now(), now(), job.id);
}

/** Retry later (1, 4, 9, 16... minutes), or give up after max_attempts. Returns the new status. */
export function fail(job: Job, err: unknown): 'QUEUED' | 'FAILED' | 'PAUSED' {
  const msg = String((err as any)?.message || err).slice(0, 1000);
  let status: 'QUEUED' | 'FAILED' | 'PAUSED' = 'QUEUED';
  if (err instanceof NeedsUser) status = 'PAUSED';
  else if (err instanceof Permanent || job.attempts >= job.max_attempts) status = 'FAILED';
  const runAt = new Date(Date.now() + job.attempts * job.attempts * 60_000).toISOString();
  q.run(
    'UPDATE jobs SET status = ?, run_at = ?, last_error = ?, locked_by = NULL, locked_until = NULL, updated_at = ?, finished_at = ? WHERE id = ?',
    status,
    runAt,
    msg,
    now(),
    status === 'QUEUED' ? null : now(),
    job.id
  );
  return status;
}

/** A person fixed the problem (logged in again, etc.): paused or failed jobs run again */
export function resume(jobId: string, workspaceId: string) {
  return q.run(
    "UPDATE jobs SET status = 'QUEUED', run_at = ?, attempts = 0, last_error = NULL, finished_at = NULL, updated_at = ? WHERE id = ? AND workspace_id = ? AND status IN ('PAUSED','FAILED')",
    now(),
    now(),
    jobId,
    workspaceId
  ).changes;
}

export function heartbeat(done: number) {
  q.run(
    `INSERT INTO worker_heartbeats (id,host,pid,started_at,seen_at,jobs_done) VALUES (?,?,?,?,?,?)
     ON CONFLICT(id) DO UPDATE SET seen_at = excluded.seen_at, jobs_done = excluded.jobs_done`,
    WORKER_ID,
    os.hostname(),
    process.pid,
    now(),
    now(),
    done
  );
}
