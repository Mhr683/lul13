// B6: compares the original backup with a backup taken from the emulator database it was restored into.
import fs from 'fs';
import zlib from 'zlib';
import crypto from 'crypto';
const [orig, again, ...cols] = process.argv.slice(2);
const load = (f) => JSON.parse(zlib.gunzipSync(fs.readFileSync(f)));
const hash = (o) => crypto.createHash('sha256').update(JSON.stringify(o)).digest('hex');
const A = load(orig), B = load(again);
const pick = (b) => new Map(b.docs.filter((d) => cols.includes(d.path.split('/')[0])).map((d) => [d.path, hash(d.data)]));
const a = pick(A), b = pick(B);
let same = 0, diff = 0, missing = 0;
for (const [p, h] of a) { if (!b.has(p)) missing++; else if (b.get(p) === h) same++; else diff++; }
const extra = [...b.keys()].filter((p) => !a.has(p)).length;
const per = {};
for (const p of a.keys()) { const c = p.split('/')[0]; per[c] = per[c] || [0, 0]; per[c][0]++; }
for (const p of b.keys()) { const c = p.split('/')[0]; per[c] = per[c] || [0, 0]; per[c][1]++; }
console.log(`collections ${cols.join(', ')}`);
console.log(`per collection (backup / restored): ${JSON.stringify(per)}`);
console.log(`documents identical ${same}, different ${diff}, missing ${missing}, extra ${extra}`);
console.log(diff === 0 && missing === 0 && extra === 0 && same === a.size ? 'PASS restore is exact' : 'FAIL restore differs');
