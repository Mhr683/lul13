// Firestore backup, check and restore (the store's main database: products, orders, sellers, wallet...).
//
//   node --import tsx scripts/firestore-backup.ts backup [dir]         save every collection (and sub-collection)
//   node --import tsx scripts/firestore-backup.ts verify <file>        read a backup back, compare it with the live
//                                                                      database and rebuild every document as it
//                                                                      would be written on a restore (writes nothing)
//   node --import tsx scripts/firestore-backup.ts restore <file> <collection> --yes
//                                                                      write one collection back from a backup
//
// Backups hold customers' and sellers' private details: they are written to a private folder outside the
// repository (default %USERPROFILE%\anokha-runtime\backups\firestore, or /opt/anokha/backups/firestore on the
// server), never committed. The last 7 are kept. Nothing secret is printed.
import 'dotenv/config';
import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
import crypto from 'crypto';
import { initializeApp, cert, applicationDefault } from 'firebase-admin/app';
import { getFirestore, Timestamp, GeoPoint, DocumentReference, type Firestore } from 'firebase-admin/firestore';

const cfg = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'firebase-applet-config.json'), 'utf-8'));
function connect(): Firestore {
  let raw = (process.env.FIREBASE_SERVICE_ACCOUNT || '').trim();
  if (!raw && process.env.FIREBASE_SERVICE_ACCOUNT_FILE) raw = fs.readFileSync(process.env.FIREBASE_SERVICE_ACCOUNT_FILE.trim(), 'utf-8').trim();
  const sa = raw ? JSON.parse(raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf-8')) : null;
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

type Doc = { path: string; data: any };
async function dumpCollection(col: FirebaseFirestore.CollectionReference, out: Doc[]) {
  let last: FirebaseFirestore.QueryDocumentSnapshot | undefined;
  for (;;) {
    let q = col.orderBy('__name__').limit(500);
    if (last) q = q.startAfter(last);
    const snap = await q.get();
    for (const d of snap.docs) out.push({ path: d.ref.path, data: encode(d.data()) });
    // sub-collections: asked for 25 documents at a time (one request each)
    for (let i = 0; i < snap.docs.length; i += 25) {
      const subs = await Promise.all(snap.docs.slice(i, i + 25).map((d) => d.ref.listCollections()));
      for (const list of subs) for (const sub of list) await dumpCollection(sub, out);
    }
    if (snap.size < 500) break;
    last = snap.docs[snap.docs.length - 1];
  }
}

const defaultDir = () =>
  fs.existsSync('/opt/anokha') ? '/opt/anokha/backups/firestore' : path.join(os.homedir(), 'anokha-runtime', 'backups', 'firestore');

async function backup(dir = defaultDir()) {
  const db = connect();
  const docs: Doc[] = [];
  for (const col of await db.listCollections()) await dumpCollection(col, docs);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const file = path.join(dir, `firestore-${stamp}.json.gz`);
  const body = { project: cfg.projectId, database: cfg.firestoreDatabaseId, createdAt: new Date().toISOString(), count: docs.length, sha256: hash(docs), docs };
  fs.writeFileSync(file, zlib.gzipSync(JSON.stringify(body)), { mode: 0o600 });
  const old = fs.readdirSync(dir).filter((f) => /^firestore-.*\.json\.gz$/.test(f)).sort().slice(0, -7);
  for (const f of old) fs.unlinkSync(path.join(dir, f));
  const perCol: Record<string, number> = {};
  for (const d of docs) perCol[d.path.split('/')[0]] = (perCol[d.path.split('/')[0]] || 0) + 1;
  console.log(`backup OK: ${docs.length} documents, ${(fs.statSync(file).size / 1024).toFixed(0)} KB -> ${path.basename(file)}`);
  console.log(JSON.stringify(perCol));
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
  // 2) compare with the live database (documents made after the backup are expected to differ)
  const db = connect();
  const perCol: Record<string, { backup: number; live: number }> = {};
  for (const d of body.docs) {
    if (d.path.split('/').length !== 2) continue;
    const c = d.path.split('/')[0];
    (perCol[c] ||= { backup: 0, live: 0 }).backup++;
  }
  for (const c of Object.keys(perCol)) perCol[c].live = (await db.collection(c).count().get()).data().count;
  console.log('top-level documents (backup / live):', JSON.stringify(perCol));
  // 3) a sample of documents read live must match the backup unless changed since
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

const [cmd, a, b, c] = process.argv.slice(2);
const run = cmd === 'backup' ? backup(a) : cmd === 'verify' ? verify(a) : cmd === 'restore' ? restore(a, b, c === '--yes') : Promise.reject(new Error('Use: backup | verify <file> | restore <file> <collection> --yes'));
run.then(() => process.exit(process.exitCode || 0), (err) => {
  console.error('FAILED:', err?.message || err);
  process.exit(1);
});
