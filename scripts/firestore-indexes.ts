// The database's indexes: which ones the store needs (firestore.indexes.json), and which ones it has.
//
//   node --import tsx scripts/firestore-indexes.ts check              compares the list with the database (changes nothing)
//   node --import tsx scripts/firestore-indexes.ts create [n] --yes   makes the first n missing ones (default: one)
//
// Why: this database (Firestore Enterprise edition) makes no index by itself, and a question without one reads the whole
// collection. Finding one order by its number then costs as much as reading all orders, out of 50,000 read units a day for
// everything. With an index it reads what it finds. An index is only an addition: no document changes, and one that is not
// wanted any more can be deleted without a loss. Building it costs one write unit per document, every later change of that
// field one more; so only fields that are asked often, in collections that grow.
import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { googleCall } from '../server/googleAccess';

const cfg = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'firebase-applet-config.json'), 'utf-8'));
const SCOPE = 'https://www.googleapis.com/auth/datastore';
const base = `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/${cfg.firestoreDatabaseId}/collectionGroups`;

type Field = { fieldPath: string; order?: 'ASCENDING' | 'DESCENDING' };
type Index = { collectionGroup: string; queryScope: string; fields: Field[] };
const nameOf = (x: Index) => `${x.collectionGroup}: ${x.fields.map((f) => `${f.fieldPath} ${f.order === 'DESCENDING' ? 'down' : 'up'}`).join(', ')}`;

function serviceAccount() {
  let raw = (process.env.FIREBASE_SERVICE_ACCOUNT || '').trim();
  if (!raw && process.env.FIREBASE_SERVICE_ACCOUNT_FILE) raw = fs.readFileSync(process.env.FIREBASE_SERVICE_ACCOUNT_FILE.trim(), 'utf-8').trim();
  return raw ? JSON.parse(raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf-8')) : null;
}

export function wanted(file = path.join(process.cwd(), 'firestore.indexes.json')): Index[] {
  return JSON.parse(fs.readFileSync(file, 'utf-8')).indexes;
}

async function existing(): Promise<{ index: Index; state: string }[]> {
  const out: { index: Index; state: string }[] = [];
  let page = '';
  do {
    const x = await googleCall(serviceAccount(), SCOPE, `${base}/-/indexes${page ? `?pageToken=${encodeURIComponent(page)}` : ''}`);
    for (const i of x.indexes || []) {
      out.push({
        state: String(i.state || ''),
        index: {
          collectionGroup: String(i.name || '').split('/collectionGroups/')[1]?.split('/')[0] || '',
          queryScope: String(i.queryScope || ''),
          // (the document's own name is added by the database itself)
          fields: (i.fields || []).filter((f: any) => f.fieldPath !== '__name__').map((f: any) => ({ fieldPath: f.fieldPath, order: f.order })),
        },
      });
    }
    page = String(x.nextPageToken || '');
  } while (page);
  return out;
}

async function main() {
  const [cmd, second] = process.argv.slice(2).filter((x) => x !== '--yes');
  if (cmd !== 'check' && cmd !== 'create') throw new Error('Use: check | create [n] --yes');
  const has = new Map((await existing()).map((x) => [nameOf(x.index), x.state]));
  const list = wanted();
  for (const x of list) console.log(`${(has.get(nameOf(x)) || 'MISSING').padEnd(9)} ${nameOf(x)}`);
  for (const [name, state] of has) if (!list.some((x) => nameOf(x) === name)) console.log(`${state.padEnd(9)} ${name} (not in firestore.indexes.json)`);
  const missing = list.filter((x) => !has.has(nameOf(x)));
  console.log(`${list.length} wanted, ${missing.length} missing`);
  if (cmd === 'check') return;
  if (!process.argv.includes('--yes')) throw new Error('Give --yes: this adds indexes to the live database.');
  for (const x of missing.slice(0, Math.max(1, Number(second) || 1))) {
    await googleCall(serviceAccount(), SCOPE, `${base}/${encodeURIComponent(x.collectionGroup)}/indexes`, { queryScope: x.queryScope, fields: x.fields });
    console.log(`being built: ${nameOf(x)}`);
  }
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error('FAILED:', String(err?.message || err).replaceAll(String(cfg.projectId), '<project>'));
    process.exit(1);
  }
);
