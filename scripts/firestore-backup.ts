// Firestore backup, check and restore (the store's main database: products, orders, sellers, wallet...).
//
//   node --import tsx scripts/firestore-backup.ts backup [dir] [--deep] [--anyway]
//                                                                      save every collection (and sub-collection)
//   node --import tsx scripts/firestore-backup.ts verify <file>        read a backup back, compare it with the live
//                                                                      database and rebuild every document as it
//                                                                      would be written on a restore (writes nothing)
//   node --import tsx scripts/firestore-backup.ts restore <file> <collection> --yes
//                                                                      write one collection back from a backup
//
// Backups hold customers' and sellers' private details: they are written to a private folder outside the
// repository (default %USERPROFILE%\anokha-runtime\backups\firestore, or /opt/anokha/backups/firestore on the
// server), never committed. The last 7 are kept. Nothing secret is printed.
//
// The free plan has one daily number of reads for the live store and for backups together. On 2026-12-21 five backups used 45,000
// of the 50,000 and sign-in codes stopped. So a backup looks first how much the store has counted (server/dbBudget.ts), and does
// not start when it would take the day above 75 %, or after four starts in one day (--anyway starts it all the same).
import 'dotenv/config';
import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
import crypto from 'crypto';
import { initializeApp, cert, applicationDefault } from 'firebase-admin/app';
import { getFirestore, Timestamp, GeoPoint, DocumentReference, type Firestore } from 'firebase-admin/firestore';
import { backupNoteFile, databaseDay, databaseOpensAt, databaseUseFile, READ_UNITS_A_DAY, SAVE_AT } from '../server/dbBudget';

const cfg = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'firebase-applet-config.json'), 'utf-8'));
function serviceAccount() {
  let raw = (process.env.FIREBASE_SERVICE_ACCOUNT || '').trim();
  if (!raw && process.env.FIREBASE_SERVICE_ACCOUNT_FILE) raw = fs.readFileSync(process.env.FIREBASE_SERVICE_ACCOUNT_FILE.trim(), 'utf-8').trim();
  return raw ? JSON.parse(raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf-8')) : null;
}
function connect(): Firestore {
  const sa = serviceAccount();
  initializeApp({ credential: sa ? cert(sa) : applicationDefault(), projectId: cfg.projectId });
  return getFirestore(cfg.firestoreDatabaseId);
}

// Firestore values that JSON cannot hold are kept as tagged objects, and turned back on restore
export function encode(v: any): any {
  if (v instanceof Timestamp) return { __fs: 'ts', s: v.seconds, n: v.nanoseconds };
  if (v instanceof GeoPoint) return { __fs: 'geo', lat: v.latitude, lng: v.longitude };
  if (v instanceof DocumentReference) return { __fs: 'ref', path: v.path };
  if (Buffer.isBuffer(v) || v instanceof Uint8Array) return { __fs: 'bytes', b64: Buffer.from(v).toString('base64') };
  if (Array.isArray(v)) return v.map(encode);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encode(x)]));
  return v;
}
export function decode(v: any, db?: Firestore): any {
  if (Array.isArray(v)) return v.map((x) => decode(x, db));
  if (v && typeof v === 'object') {
    if (v.__fs === 'ts') return new Timestamp(v.s, v.n);
    if (v.__fs === 'geo') return new GeoPoint(v.lat, v.lng);
    if (v.__fs === 'ref') return db ? db.doc(v.path) : { path: v.path };
    if (v.__fs === 'bytes') return Buffer.from(v.b64, 'base64');
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, decode(x, db)]));
  }
  return v;
}
const hash = (o: unknown) => crypto.createHash('sha256').update(JSON.stringify(o)).digest('hex');

// Sub-collections: the store has none and its code makes none (2026-12-21), but only asking every single document proves it,
// and each question costs two read units: more than all the rest of the backup. So an ordinary backup asks the first documents
// of each collection, and all of them as soon as one has something inside; once a month (or with --deep) every document is asked.
const LOOK = 3;
const DEEP_EVERY_DAYS = 30;
/** Read units: 4 KB each, at least one for every question */
let units = 0;
/** "What is inside this document?": two units (Google's Query insights page, 2026-12-22) */
const ASK_UNITS = 2;

// ------------------------------------------------------------------ is there room for it today?

const MOST_A_DAY = 4;
/** The monthly look at every document only on a day with plenty of room */
const DEEP_BELOW = 0.5;
/** Also read by the store: today's runs, how many documents and read units each collection has, and the last good backup */
type Note = { day: string; runs: { at: number; units: number }[]; ordinary: number; documents: number; sizes: Record<string, [number, number]>; last?: { at: number; documents: number } };
function readNote(day: string): Note {
  let x: any = {};
  try {
    x = JSON.parse(fs.readFileSync(backupNoteFile(), 'utf-8'));
  } catch {
    /* the first backup with a note */
  }
  return { day, runs: x.day === day && Array.isArray(x.runs) ? x.runs : [], ordinary: Number(x.ordinary) || 3000, documents: Number(x.documents) || 5000, sizes: x.sizes || {}, last: x.last };
}
const saveNote = (note: Note) => {
  fs.mkdirSync(path.dirname(backupNoteFile()), { recursive: true });
  fs.writeFileSync(backupNoteFile(), JSON.stringify(note));
};
const count = (x: number) => Math.round(x).toLocaleString('en-US');

/** Read units used today: what the store counted, and the backups */
function usedToday(note: Note) {
  const own = note.runs.reduce((s, r) => s + r.units, 0);
  try {
    const store = JSON.parse(fs.readFileSync(databaseUseFile(), 'utf-8'));
    if (store.day === note.day && Number(store.reads) >= 0) return { units: own + Number(store.reads), from: 'counted by the store' };
  } catch {
    /* the store has no count yet */
  }
  console.log('(the store has not counted its own use today: only the backups are known)');
  return { units: own, from: 'the backups of today alone' };
}

type Doc = { path: string; data: any };
/** What Google counts for a document: beside its text its name and a fixed part (together with this it agrees with the units on
 *  Google's Query insights page, 2026-12-22; the text alone was 6 % too little, for small documents a third) */
const bytesOf = (d: Doc) => Buffer.byteLength(JSON.stringify(d.data)) + Buffer.byteLength(d.path) + 48;
async function dumpCollection(col: FirebaseFirestore.CollectionReference, out: Doc[], deep: boolean) {
  // asked for 25 documents at a time (one request each); true = something was inside
  const inside = async (docs: FirebaseFirestore.QueryDocumentSnapshot[]) => {
    let found = false;
    for (let i = 0; i < docs.length; i += 25) {
      const part = docs.slice(i, i + 25);
      units += ASK_UNITS * part.length;
      for (const list of await Promise.all(part.map((d) => d.ref.listCollections()))) {
        for (const sub of list) {
          found = true;
          await dumpCollection(sub, out, deep);
        }
      }
    }
    return found;
  };
  // The whole collection in one question. Asked for 500 at a time, as before 2026-12-22, the database read all of it again for
  // every 500: products twice, the change log three times. The order stays: when the connection breaks half way, the library
  // goes on after the last document it got, and that is only right in the order of the names
  const { docs } = await col.orderBy('__name__').get();
  let bytes = 0;
  for (const d of docs) {
    const saved = { path: d.ref.path, data: encode(d.data()) };
    bytes += bytesOf(saved);
    out.push(saved);
  }
  units += Math.max(1, Math.ceil(bytes / 4096));
  if (deep) await inside(docs);
  else if (await inside(docs.slice(0, LOOK))) await inside(docs.slice(LOOK));
}

const defaultDir = () =>
  fs.existsSync('/opt/anokha') ? '/opt/anokha/backups/firestore' : path.join(os.homedir(), 'anokha-runtime', 'backups', 'firestore');

/** How many documents each collection has, and how many read units of 4 KB they are together */
function sizesOf(docs: Doc[]) {
  const sizes: Note['sizes'] = {};
  for (const d of docs) {
    const s = (sizes[d.path.split('/').at(-2) || ''] ||= [0, 0]);
    s[0]++;
    s[1] += bytesOf(d) / 4096;
  }
  for (const s of Object.values(sizes)) s[1] = Math.round(s[1] * 100) / 100;
  return sizes;
}

async function backup(dir = defaultDir(), deep = false, anyway = false) {
  const note = readNote(databaseDay().key);
  const mark = path.join(path.dirname(backupNoteFile()), 'firestore-deep-look.txt'); // (its folder is there: the note was written)
  const lastDeep = fs.existsSync(mark) ? fs.statSync(mark).mtimeMs : 0;
  let askAll = deep || Date.now() - lastDeep > DEEP_EVERY_DAYS * 86_400_000;
  const used = usedToday(note);
  const share = (more: number) => (used.units + more) / READ_UNITS_A_DAY;
  if (askAll && !deep && share(note.ordinary + ASK_UNITS * note.documents) > DEEP_BELOW) {
    askAll = false;
    console.log('(the monthly look for sub-collections waits for a day with more room)');
  }
  // Comparing it with the live database takes about 300 more
  const need = note.ordinary + 300 + (askAll ? ASK_UNITS * note.documents : 0);
  const no =
    note.runs.length >= MOST_A_DAY
      ? `${note.runs.length} backups were already started today`
      : share(need) > SAVE_AT
        ? `${count(used.units)} of today's ${count(READ_UNITS_A_DAY)} read units are used (${used.from}) and a backup needs about ${count(need)}; the rest is kept for the store`
        : '';
  if (no && !anyway) {
    throw new Error(`NOT STARTED: ${no}. A new day starts at ${databaseOpensAt()} Pakistan time. Nothing was read.`);
  }
  if (no) console.log(`(started all the same: ${no})`);
  // Counted before it starts: a backup that breaks off half way has used reads too
  const run = { at: Date.now(), units: need };
  note.runs.push(run);
  saveNote(note);

  const db = connect();
  const docs: Doc[] = [];
  units += ASK_UNITS;
  for (const col of await db.listCollections()) await dumpCollection(col, docs, askAll);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const file = path.join(dir, `firestore-${stamp}.json.gz`);
  const body = { project: cfg.projectId, database: cfg.firestoreDatabaseId, createdAt: new Date().toISOString(), count: docs.length, sha256: hash(docs), docs };
  fs.writeFileSync(file, zlib.gzipSync(JSON.stringify(body)), { mode: 0o600 });
  // Read back from the disk: a damaged file is reported now, not when it is needed
  if (load(file).docs.length !== docs.length) throw new Error('The backup file is not complete.');
  const old = fs.readdirSync(dir).filter((f) => /^firestore-.*\.json\.gz$/.test(f)).sort().slice(0, -7);
  for (const f of old) fs.unlinkSync(path.join(dir, f));
  const perCol: Record<string, number> = {};
  for (const d of docs) perCol[d.path.split('/')[0]] = (perCol[d.path.split('/')[0]] || 0) + 1;
  console.log(`backup OK: ${docs.length} documents, ${(fs.statSync(file).size / 1024).toFixed(0)} KB -> ${path.basename(file)}; about ${units} read units${askAll ? ' (every document asked for sub-collections, once a month)' : ''}`);
  console.log(JSON.stringify(perCol));
  if (askAll) fs.writeFileSync(mark, new Date().toISOString());
  run.units = units + 300;
  if (!askAll) note.ordinary = units;
  note.documents = docs.length;
  note.sizes = sizesOf(docs);
  note.last = { at: Date.now(), documents: docs.length };
  saveNote(note);
}

function load(file: string) {
  const body = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString('utf8'));
  if (hash(body.docs) !== body.sha256) throw new Error('Backup file is damaged (checksum does not match).');
  return body as { createdAt: string; count: number; docs: Doc[] };
}

async function verify(file: string) {
  const body = load(file);
  console.log(`checksum OK, ${body.count} documents, made ${body.createdAt}`);
  // 1) every document turns back into Firestore values and encodes to exactly the same thing
  let roundTrip = 0;
  for (const d of body.docs) if (hash(encode(decode(d.data))) === hash(d.data)) roundTrip++;
  console.log(`restore rebuild: ${roundTrip}/${body.docs.length} documents rebuild exactly`);
  // 2) a sample of documents read live must match the backup unless changed since. (Counting the collections too, as before
  // 2026-12-21, read the whole database a second time and proved nothing more)
  const db = connect();
  const sample = body.docs.filter((_, i) => i % Math.max(1, Math.floor(body.docs.length / 200)) === 0).slice(0, 200);
  let same = 0, changed = 0, gone = 0;
  for (const d of sample) {
    const live = await db.doc(d.path).get();
    if (!live.exists) gone++;
    else if (hash(encode(live.data())) === hash(d.data)) same++;
    else changed++;
  }
  console.log(`live sample of ${sample.length}: ${same} identical, ${changed} changed since the backup, ${gone} removed since`);
  process.exitCode = roundTrip === body.docs.length ? 0 : 1;
}

async function restore(file: string, collection: string, yes: boolean) {
  if (!collection || !yes) throw new Error('Give the collection name and --yes (this overwrites live documents).');
  const body = load(file);
  const db = connect();
  const docs = body.docs.filter((d) => d.path === collection || d.path.startsWith(`${collection}/`));
  for (let i = 0; i < docs.length; i += 400) {
    const batch = db.batch();
    for (const d of docs.slice(i, i + 400)) batch.set(db.doc(d.path), decode(d.data, db));
    await batch.commit();
  }
  console.log(`restored ${docs.length} documents of ${collection} from ${path.basename(file)}`);
}

const flags = ['--deep', '--anyway'];
const [cmd, a, b, c] = process.argv.slice(2).filter((x) => !flags.includes(x));
const run = cmd === 'backup' ? backup(a, process.argv.includes('--deep'), process.argv.includes('--anyway')) : cmd === 'verify' ? verify(a) : cmd === 'restore' ? restore(a, b, c === '--yes') : Promise.reject(new Error('Use: backup | verify <file> | restore <file> <collection> --yes'));
run.then(() => process.exit(process.exitCode || 0), (err) => {
  console.error('FAILED:', err?.message || err);
  process.exit(1);
});
