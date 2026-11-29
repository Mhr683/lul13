// One-time setup on the store's own computer: makes the Anokha workspace (if missing) and connects the
// store's Facebook Page (and Instagram, when linked) from the store's .env, stored encrypted in the
// marketing database. Prints no token. Run: node --import tsx ai-marketing/scripts/import-store-meta.ts
import fs from 'fs';
import path from 'path';
import { requireEnv, APP_DIR } from '../server/env';
import { openDb, q, newId, now } from '../server/db';
import { seal } from '../server/vault';
import { meta } from '../server/publishers';

requireEnv();
openDb();
const storeEnv = fs.readFileSync(path.join(APP_DIR, '..', '.env'), 'utf8');
const get = (k: string) => (new RegExp(`^${k}=(.*)$`, 'm').exec(storeEnv)?.[1] || '').trim().replace(/^"|"$/g, '');
const pageId = get('META_PAGE_ID');
let token = get('META_PAGE_TOKEN');
if (!pageId || !token) throw new Error('META_PAGE_ID / META_PAGE_TOKEN are not in the store .env');

let ws = q.get<{ id: string }>("SELECT id FROM workspaces WHERE slug = 'anokha'")?.id;
if (!ws) {
  ws = newId('ws');
  q.run(
    "INSERT INTO workspaces (id,name,slug,plan_id,brand_name,brand_color,store_link,created_at) VALUES (?, 'Anokha Shopping Hub', 'anokha', 'internal', 'Anokha AI Marketing', '#C5A059', 1, ?)",
    ws,
    now()
  );
  console.log('workspace created');
}
try {
  const pt = (await meta.graph(pageId, { fields: 'access_token', access_token: token }, 'GET')).access_token;
  if (pt) token = pt;
} catch {}
const page = await meta.checkPage(pageId, token);
const upsert = (platform: string, ext: string, name: string, handle: string | null, secret: object) => {
  const old = q.get<{ id: string }>('SELECT id FROM social_accounts WHERE workspace_id = ? AND platform = ? AND external_id = ?', ws, platform, ext);
  if (old) q.run("UPDATE social_accounts SET mode='API', name=?, handle=?, secret_enc=?, status='CONNECTED', status_detail=NULL, checked_at=? WHERE id=?", name, handle, seal(secret), now(), old.id);
  else
    q.run(
      "INSERT INTO social_accounts (id,workspace_id,platform,mode,external_id,name,handle,secret_enc,status,checked_at,created_at) VALUES (?,?,?, 'API', ?,?,?,?, 'CONNECTED', ?,?)",
      newId('acc'),
      ws,
      platform,
      ext,
      name,
      handle,
      seal(secret),
      now(),
      now()
    );
  console.log(`${platform}: ${name} connected (official API)`);
};
upsert('FACEBOOK', pageId, page.name, null, { pageToken: token, pageId });
if (page.ig) upsert('INSTAGRAM', page.ig.id, `@${page.ig.username}`, page.ig.username, { pageToken: token, pageId, igUserId: page.ig.id });
else console.log('INSTAGRAM: not linked to the Page yet');
