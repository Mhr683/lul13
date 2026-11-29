// Facebook publishing permission check WITHOUT a public post: uploads one UNPUBLISHED photo to the Page
// (nobody sees it), reads it back, then deletes it. Prints no token.
// Run: node --import tsx ai-marketing/scripts/fbcheck.ts
import { requireEnv } from '../server/env';
import { openDb, q } from '../server/db';
import { open } from '../server/vault';
import { meta } from '../server/publishers';

requireEnv();
openDb();
const acc = q.get<any>("SELECT * FROM social_accounts WHERE platform = 'FACEBOOK' AND mode = 'API' LIMIT 1");
if (!acc) throw new Error('No Facebook account connected');
const s = open<any>(acc.secret_enc);
const pic = 'https://anokhashopinghub.shop/apple-touch-icon.png';
const up = await meta.graph(`${acc.external_id}/photos`, { url: pic, published: 'false', access_token: s.pageToken });
console.log('unpublished photo uploaded:', Boolean(up.id));
const back = await meta.graph(String(up.id), { fields: 'id,created_time', access_token: s.pageToken }, 'GET');
console.log('read back:', Boolean(back.id));
const del = await meta.graph(String(up.id), { access_token: s.pageToken }, 'DELETE');
console.log('deleted:', del.success === true);
