// How much of the database's free day is used. Firestore's free plan (Enterprise edition) has 50,000 read units and 40,000
// write units a day, midnight to midnight US Pacific time, for everything together: store, Admin, backups, tests. A read unit
// is 4 KB, and a question without an index reads the whole collection. When the day is used up nobody gets in with an e-mail
// code, and orders wait in the queue.
//
// Google shows its exact number on its own website; a program gets it only in a project with billing, and this store does not
// switch billing on. So the store counts for itself, rather a little too much than too little: every question is noted as it
// leaves, with all that has to be read for it. How big the collections are, and what the backups used, says the note of the
// last backup (scripts/firestore-backup.ts). From 60 % the owner gets an e-mail; from 75 % the jobs nobody waits for stop
// until the new day; from 88 % other programs (public API, MCP) too. What is left is for sign-in, checkout and orders.
import fs from 'fs';
import os from 'os';
import path from 'path';

export const READ_UNITS_A_DAY = 50_000;
export const WRITE_UNITS_A_DAY = 40_000;
export const WARN_AT = 0.6;
export const SAVE_AT = 0.75;
export const OUTSIDE_AT = 0.88;

const MIN = 60_000;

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

// ------------------------------------------------------------------ what a question costs

/** Documents and read units (4 KB) of every collection, as the last backup found them */
export type Sizes = Map<string, [documents: number, units: number]>;

/** One document by its address (".../documents/orders/A1"): at least one unit */
function oneDocument(name: unknown, sizes: Sizes) {
  const [documents, units] = sizes.get(String(name || '').split('/').at(-2) || '') || [1, 1];
  return Math.max(1, Math.ceil(units / documents));
}
/** A question with a filter or an order goes through the whole collection, whatever comes back: also in the order of the names
 *  (seen on Google's Query insights page, 2026-12-22). The one index there is (products by their last change) is not looked at
 *  here: a start of the store is counted with some 500 units more than it needs */
function search(q: any, sizes: Sizes) {
  const [documents, units] = sizes.get(String(q?.from?.[0]?.collectionId || '')) || [1, 1];
  const whole = Math.max(1, Math.ceil(units));
  const most = Number(q?.limit?.value) || 0;
  return q?.where || q?.orderBy?.length || !most ? whole : Math.min(whole, Math.max(1, Math.ceil((most * units) / documents)));
}
const each = (names: unknown[], sizes: Sizes) => names.reduce<number>((sum, name) => sum + oneDocument(name, sizes), 0);

/** Read units of one request of the Firestore library */
export function readUnits(method: string, request: any, sizes: Sizes): number {
  if (method === 'batchGetDocuments') return each(request?.documents || [], sizes);
  if (method === 'runQuery') return search(request?.structuredQuery, sizes);
  if (method === 'runAggregationQuery') return search({ ...request?.structuredAggregationQuery?.structuredQuery, limit: null }, sizes);
  if (method === 'listen') {
    const t = request?.addTarget;
    // Taken up again after a break: only what changed comes, and that has a free number of its own
    if (!t || t.resumeToken?.length) return 0;
    return t.documents ? each(t.documents.documents || [], sizes) : search(t.query?.structuredQuery, sizes);
  }
  return method.startsWith('list') || method.startsWith('partition') ? 2 : 0;
}

const bytes = (v: any): number => {
  if (typeof v === 'string') return Buffer.byteLength(v);
  if (v instanceof Uint8Array) return v.length;
  if (Array.isArray(v)) return v.reduce((sum, x) => sum + bytes(x), 0);
  if (v && typeof v === 'object') return Object.entries(v).reduce((sum, [k, x]) => sum + k.length + bytes(x), 0);
  return 8;
};
/** Write units (1 KB) of one request. A change of a few fields costs as much as the whole document (seen on Google's pages,
 *  2026-12-22): at least the usual size of a document in that collection */
export const writeUnits = (request: any, sizes: Sizes = new Map()): number =>
  (request?.writes || []).reduce((sum: number, w: any) => {
    const [documents, units] = (w?.updateMask && sizes.get(String(w.update?.name || '').split('/').at(-2) || '')) || [1, 0];
    return sum + Math.max(1, Math.ceil(bytes(w) / 1024), Math.ceil((units * 4) / documents));
  }, 0);

// ------------------------------------------------------------------ the two notes on this computer

/** The store's own count of today. The backup reads it before it starts */
export const databaseUseFile = () => path.join(process.cwd(), '.private', 'database-use.json');
/** Written by the backup: what the backups of today used, and the sizes */
export const backupNoteFile = () =>
  process.env.BACKUP_NOTE_FILE ||
  path.join(fs.existsSync('/opt/anokha') ? '/opt/anokha' : path.join(os.homedir(), 'anokha-runtime'), 'backups', 'firestore-reads.json');
const readJson = (file: string): any => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf-8')) || {};
  } catch {
    return {}; // not written yet
  }
};

// ------------------------------------------------------------------ the budget

/** What an open page asks the database itself, without the server (src/context/StoreContext.tsx) */
const PAGE_CUSTOMER = ['orders', 'notifications'];
const PAGE_STAFF = [...PAGE_CUSTOMER, 'order_private', 'ai_tasks', 'categories', 'coupons', 'reviews', 'settings'];

export function createDbBudget(now: () => number = Date.now) {
  let day = '';
  let since = 0;
  let reads = 0;
  let writes = 0;
  let backups = 0;
  let sizes: Sizes = new Map();
  const roll = () => {
    const today = databaseDay(now());
    if (today.key === day) return;
    since = day ? today.start : now();
    day = today.key;
    reads = writes = backups = 0;
  };
  const share = () => {
    roll();
    return Math.max((reads + backups) / READ_UNITS_A_DAY, writes / WRITE_UNITS_A_DAY);
  };
  return {
    /** One request of the Firestore library leaves */
    count: (method: string, request: any) => {
      roll();
      reads += readUnits(method, request, sizes);
      if (method === 'commit' || method === 'batchWrite') writes += writeUnits(request, sizes);
    },
    /** Somebody signed in opened the store or the Admin */
    pageOpened: (staff: boolean) => {
      roll();
      for (const collectionId of staff ? PAGE_STAFF : PAGE_CUSTOMER) reads += search({ from: [{ collectionId }] }, sizes);
    },
    /** After a restart: what this day had before */
    goOn: (saved: any) => {
      roll();
      if (saved?.day !== day) return;
      reads += Math.max(0, Number(saved.reads) || 0);
      writes += Math.max(0, Number(saved.writes) || 0);
      since = Math.min(since, Number(saved.since) || since);
    },
    /** The note of the backups */
    backupsSay: (note: any) => {
      roll();
      const runs = note?.day === day && Array.isArray(note.runs) ? note.runs : [];
      backups = runs.reduce((sum: number, r: any) => sum + (Number(r?.units) || 0), 0);
      const found = Object.entries(note?.sizes || {}).filter(([, v]) => Array.isArray(v) && Number(v[0]) > 0 && Number(v[1]) >= 0);
      if (found.length) sizes = new Map(found as [string, [number, number]][]);
    },
    share,
    /** Jobs nobody waits for rest until the new day */
    saving: () => share() >= SAVE_AT,
    /** Other programs (public API, MCP) wait too */
    outsideWaits: () => share() >= OUTSIDE_AT,
    /** "measured": without the sizes of a backup the count is far too low to be shown */
    state: () => ({ share: share(), day, since, reads, writes, backups, measured: sizes.size > 0 }),
  };
}

/** One budget for the whole server */
export const dbBudget = createDbBudget();

/** Notes every question and every change of this server as it leaves. Only the question, never what comes back */
export function countDatabase(db: any, budget: { count: (method: string, request: any) => void } = dbBudget) {
  for (const [door, place] of [['request', 0], ['requestStream', 1]] as const) {
    const real = db[door];
    if (typeof real !== 'function') {
      console.warn(`[database use] cannot count: this version of the Firestore library has no "${door}"`);
      continue;
    }
    db[door] = function (this: unknown, method: string, ...rest: any[]) {
      try {
        budget.count(method, rest[place]);
      } catch {
        /* counting never stops a question */
      }
      return real.call(this, method, ...rest);
    };
  }
}

let isFull: () => boolean = () => false;
/** For work that nobody is waiting for: also true while the database answers "used up" */
export const jobsMustWait = () => isFull() || dbBudget.saving();

const n = (x: number) => Math.round(x).toLocaleString('en-US');
const percent = (x: number) => `${Math.round(x * 100)} %`;
const inPakistan = (t: number) => new Date(t).toLocaleTimeString('en-US', { timeZone: 'Asia/Karachi', hour: 'numeric', minute: '2-digit' }).toLowerCase();
/** One line for Admin → Integrations */
export function databaseUseLine(s = dbBudget.state(), opensAt = databaseOpensAt()) {
  if (!s.measured) return 'Not known yet: the next backup measures how big the collections are';
  const reads = s.reads + s.backups;
  // The first day of the count, or the store was off when the day began
  const late = s.since - databaseDay(s.since).start > 10 * MIN ? `, counted since ${inPakistan(s.since)}` : '';
  return `Today about ${n(reads)} of ${n(READ_UNITS_A_DAY)} reads (${percent(reads / READ_UNITS_A_DAY)}${s.backups ? `, ${n(s.backups)} by backups` : ''}) and ${n(s.writes)} of ${n(WRITE_UNITS_A_DAY)} writes (${percent(s.writes / WRITE_UNITS_A_DAY)})${late}; a new day starts at ${opensAt} Pakistan time`;
}

/** Looks every minute, keeps the count for a restart, and tells the owner: each level at most once a day */
export function watchDatabaseUse(d: { isFull: () => boolean; tellOwner: (subject: string, lines: string[]) => Promise<unknown> }) {
  isFull = d.isFull;
  const file = databaseUseFile();
  const saved = readJson(file);
  dbBudget.goOn(saved);
  dbBudget.backupsSay(readJson(backupNoteFile()));
  const told: { day: string; levels: number[] } = { day: String(saved.day || ''), levels: Array.isArray(saved.levels) ? saved.levels.map(Number) : [] };
  let written = '';
  let quiet = false;
  const keep = () => {
    const { day, since, reads, writes } = dbBudget.state();
    const text = JSON.stringify({ day, since, reads: Math.round(reads), writes: Math.round(writes), levels: told.levels });
    if (text === written) return;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, text);
      written = text;
      quiet = false;
    } catch (err: any) {
      // Said once, not every minute
      if (!quiet) console.warn('[database use] could not keep the count:', err?.message);
      quiet = true;
    }
  };
  const look = async () => {
    dbBudget.backupsSay(readJson(backupNoteFile()));
    const s = dbBudget.state();
    if (told.day !== s.day) Object.assign(told, { day: s.day, levels: [] });
    const level = s.share >= SAVE_AT ? SAVE_AT : s.share >= WARN_AT ? WARN_AT : 0;
    const news = Boolean(level) && !told.levels.some((x) => x >= level);
    if (news) told.levels.push(level);
    keep();
    if (!news) return;
    const saving = level === SAVE_AT;
    console.warn(`[database use] ${percent(s.share)} of today's free database use is gone${saving ? ': jobs that can wait are resting' : ''}`);
    await d
      .tellOwner(`Store database: about ${percent(s.share)} of today's free limit is used`, [
        `${databaseUseLine(s)}. The store counts this itself, rather a little too much than too little.`,
        saving
          ? 'Reminder e-mails, automatic checks and other jobs that can wait are resting until then, so that sign-in, checkout and orders keep the rest. Customers notice nothing.'
          : `Nothing has stopped. From ${percent(SAVE_AT)} on, jobs that can wait will rest until the new day, so that sign-in, checkout and orders keep the rest.`,
        'You do not have to do anything. If this e-mail comes on several days, tell Claude: something is reading more than it should.',
      ])
      .catch((err) => console.warn('[database use] e-mail to the owner:', err?.message));
  };
  setTimeout(() => void look(), 20_000).unref?.();
  setInterval(() => void look(), MIN).unref?.();
}
