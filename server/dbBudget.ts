// How much of the database's free day is used. Firestore's free plan (Enterprise edition) has 50,000 read units and 40,000
// write units a day, midnight to midnight US Pacific time, for everything together: store, Admin, backups, tests. A read unit
// is 4 KB, and a question without an index reads the whole collection. When the day is used up nobody gets in with an e-mail
// code, and orders wait in the queue.
//
// Google's own numbers are asked every ten minutes (Cloud Monitoring: free, and not a database read). From 60 % the owner gets
// an e-mail; from 75 % the jobs nobody waits for stop until the new day; from 88 % other programs (public API, MCP) too. What
// is left is for sign-in, checkout and orders. Without an answer from Google everything runs as if there were room. The store's
// key needs the read-only role "Monitoring Viewer" in the Google Cloud project for it.
import fs from 'fs';
import path from 'path';
import { googleCall, type ServiceAccount } from './googleAccess';

export const READ_UNITS_A_DAY = 50_000;
export const WRITE_UNITS_A_DAY = 40_000;
export const WARN_AT = 0.6;
export const SAVE_AT = 0.75;
export const OUTSIDE_AT = 0.88;

const MIN = 60_000;
const EVERY = 10 * MIN;
const MONITORING = 'https://www.googleapis.com/auth/monitoring.read';

// ------------------------------------------------------------------ the database's day

const CLOCK = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Los_Angeles', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
});
const pacific = (t: number) => {
  const p = Object.fromEntries(CLOCK.formatToParts(t).map((x) => [x.type, x.value]));
  const wall = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute), Number(p.second));
  return { key: `${p.year}-${p.month}-${p.day}`, midnight: Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day)), ahead: wall - Math.floor(t / 1000) * 1000 };
};
/** The moment a Pacific wall-clock midnight really was (the clock may change on that very day) */
const real = (midnight: number, about: number) => midnight - pacific(midnight - pacific(about).ahead).ahead;

/** The day the database counts now: its name, when it began and when the next one begins */
export function databaseDay(now = Date.now()) {
  const p = pacific(now);
  return { key: p.key, start: real(p.midnight, now), next: real(p.midnight + 24 * 60 * MIN, now) };
}
/** When the free day starts again, on a clock in Pakistan: "12:00 noon" in the US summer, "1:00 pm" in winter */
export function databaseOpensAt(now = Date.now()) {
  const h = (new Date(databaseDay(now).next).getUTCHours() + 5) % 24;
  return h === 12 ? '12:00 noon' : `${h % 12 || 12}:00 ${h < 12 ? 'am' : 'pm'}`;
}

// ------------------------------------------------------------------ Google's numbers

export type DatabaseUse = { day: string; reads: number; writes: number };

/** What the whole project used since the day began; throws when Google does not answer (its number is a few minutes behind) */
export async function readDatabaseUse(credentials: ServiceAccount, project: string, now = Date.now()): Promise<DatabaseUse> {
  const day = databaseDay(now);
  if (now - day.start < 2 * MIN) return { day: day.key, reads: 0, writes: 0 };
  const used = async (metric: string) => {
    const q = new URLSearchParams({
      filter: `metric.type="serviceruntime.googleapis.com/quota/rate/net_usage" AND resource.type="consumer_quota" AND metric.label.quota_metric="firestore.googleapis.com/${metric}"`,
      'interval.startTime': new Date(day.start).toISOString(),
      'interval.endTime': new Date(now).toISOString(),
      'aggregation.alignmentPeriod': '600s',
      'aggregation.perSeriesAligner': 'ALIGN_SUM',
      'aggregation.crossSeriesReducer': 'REDUCE_SUM',
    });
    const x = await googleCall(credentials, MONITORING, `https://monitoring.googleapis.com/v3/projects/${encodeURIComponent(project)}/timeSeries?${q}`);
    let sum = 0;
    for (const s of x?.timeSeries || []) for (const p of s.points || []) sum += Number(p.value?.int64Value ?? p.value?.doubleValue ?? 0) || 0;
    return sum;
  };
  // One after the other: the second uses the sign-in of the first
  const reads = await used('read_units_per_project');
  return { day: day.key, reads, writes: await used('write_units_per_project') };
}

// ------------------------------------------------------------------ the budget

export function createDbBudget(now: () => number = Date.now) {
  let day = '';
  let reads = 0;
  let writes = 0;
  let at = 0;
  let noRight = false;
  const roll = () => {
    const today = databaseDay(now()).key;
    if (today === day) return;
    day = today;
    reads = writes = at = 0;
  };
  const share = () => {
    roll();
    return Math.max(reads / READ_UNITS_A_DAY, writes / WRITE_UNITS_A_DAY);
  };
  return {
    /** Google's answer; one of yesterday that comes after midnight does not count for today */
    answered: (use: DatabaseUse) => {
      roll();
      if (use.day !== day) return;
      reads = Math.max(reads, use.reads);
      writes = Math.max(writes, use.writes);
      at = now();
      noRight = false;
    },
    /** Google did not tell; "no right" is something only the owner can change */
    refused: (status: number) => {
      noRight = status === 401 || status === 403;
    },
    share,
    /** Jobs nobody waits for rest until the new day */
    saving: () => share() >= SAVE_AT,
    /** Other programs (public API, MCP) wait too */
    outsideWaits: () => share() >= OUTSIDE_AT,
    state: () => ({ share: share(), day, reads, writes, at: at ? new Date(at).toISOString() : '', noRight }),
  };
}

/** One budget for the whole server */
export const dbBudget = createDbBudget();

let isFull: () => boolean = () => false;
/** For work that nobody is waiting for: also true while the database answers "used up" */
export const jobsMustWait = () => isFull() || dbBudget.saving();

const n = (x: number) => Math.round(x).toLocaleString('en-US');
const percent = (x: number) => `${Math.round(x * 100)} %`;
export const RIGHT_NEEDED =
  'To see how much of the database is used each day (free, one minute): console.cloud.google.com → IAM → the "firebase-adminsdk" account → Edit → add the role "Monitoring Viewer" → Save. It may only read numbers.';
/** One line for Admin → Integrations; '' until Google has answered today */
export function databaseUseLine(s = dbBudget.state(), opensAt = databaseOpensAt()) {
  if (!s.at) return s.noRight ? 'Not known: the store may not read this number at Google yet' : '';
  return `Today ${n(s.reads)} of ${n(READ_UNITS_A_DAY)} reads (${percent(s.reads / READ_UNITS_A_DAY)}) and ${n(s.writes)} of ${n(WRITE_UNITS_A_DAY)} writes (${percent(s.writes / WRITE_UNITS_A_DAY)}); a new day starts at ${opensAt} Pakistan time`;
}

/** Asks Google every ten minutes and tells the owner, each level at most once a day (also across a restart) */
export function watchDatabaseUse(d: {
  credentials: ServiceAccount;
  project: string;
  isFull: () => boolean;
  tellOwner: (subject: string, lines: string[]) => Promise<unknown>;
}) {
  isFull = d.isFull;
  if (!d.credentials?.client_email) return;
  const file = path.join(process.cwd(), '.private', 'database-use.json');
  let told: { day: string; levels: number[] } = { day: '', levels: [] };
  try {
    const x = JSON.parse(fs.readFileSync(file, 'utf-8'));
    if (typeof x?.day === 'string' && Array.isArray(x.levels)) told = { day: x.day, levels: x.levels.map(Number) };
  } catch {
    /* nobody was told yet */
  }
  let quiet = false;
  const look = async () => {
    try {
      dbBudget.answered(await readDatabaseUse(d.credentials, d.project));
      quiet = false;
    } catch (err: any) {
      // Said once, not every ten minutes
      if (!quiet) console.warn('[database use] Google did not tell the numbers:', String(err?.message || err).slice(0, 200));
      quiet = true;
      dbBudget.refused(Number(err?.status) || 0);
      return;
    }
    const s = dbBudget.state();
    if (told.day !== s.day) told = { day: s.day, levels: [] };
    const level = s.share >= SAVE_AT ? SAVE_AT : s.share >= WARN_AT ? WARN_AT : 0;
    if (!level || told.levels.some((x) => x >= level)) return;
    told.levels.push(level);
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify(told));
    } catch (err: any) {
      console.warn('[database use] could not note that the owner was told:', err?.message);
    }
    const saving = level === SAVE_AT;
    console.warn(`[database use] ${percent(s.share)} of today's free database use is gone${saving ? ': jobs that can wait are resting' : ''}`);
    await d
      .tellOwner(`Store database: ${percent(s.share)} of today's free limit is used`, [
        `${databaseUseLine(s)}.`,
        saving
          ? 'Reminder e-mails, automatic checks and other jobs that can wait are resting until then, so that sign-in, checkout and orders keep the rest. Customers notice nothing.'
          : `Nothing has stopped. From ${percent(SAVE_AT)} on, jobs that can wait will rest until the new day, so that sign-in, checkout and orders keep the rest.`,
        'You do not have to do anything. If this e-mail comes on several days, tell Claude: something is reading more than it should.',
      ])
      .catch((err) => console.warn('[database use] e-mail to the owner:', err?.message));
  };
  setTimeout(() => void look(), 20_000).unref?.();
  setInterval(() => void look(), EVERY).unref?.();
}
