// The app's HTTP API. Every business route works inside one workspace (X-Workspace header) and checks
// the person's role there; data of one workspace is never returned to another.
import express from 'express';
import { q, newId, now, month } from './db';
import { member, signedIn, superAdminOnly, ctxOf, type Role } from './auth';
import { PLATFORMS, meta, type Platform } from './publishers';
import { seal, open } from './vault';
import { uploadPost, UP_PLATFORM } from './uploadpost';
import { env } from './env';
import { store } from './store';
import { saveImage, saveVideo, linkVideo, mediaUrl, mediaOf, type Media } from './media';
import { createPost, schedulePost, cancelPost, refreshPostStatus, spend, used, limitsOf } from './posts';
import { writeCaptions, makeImage } from './ai';
import { resume, enqueue } from './queue';
import { log } from './activity';
import { autopilotOf, cleanAutopilot } from './autopilot';
import { pinterest } from './pinterest';
import { can, fnOn, offList, offText } from './control';

const s = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);
const ids = (v: unknown, max = 20) => (Array.isArray(v) ? v.map((x) => s(x, 64)).filter(Boolean).slice(0, max) : []);
type H = (req: express.Request, res: express.Response) => Promise<any> | any;
/** Errors with a status go to the person as they are; others are logged and shown plainly */
const wrap = (h: H): express.RequestHandler => async (req, res) => {
  try {
    await h(req, res);
  } catch (e: any) {
    if (!e?.status) console.warn('[marketing]', req.method, req.path, e?.message);
    res.status(e?.status || 500).json({ error: e?.status ? e.message : e?.message || 'Something went wrong.' });
  }
};
const bad = (msg: string, status = 400) => Object.assign(new Error(msg), { status });
const workspace = (id: string) => q.get<any>('SELECT * FROM workspaces WHERE id = ?', id);
const storeLinked = (wsId: string) => {
  if (!workspace(wsId)?.store_link) throw bad('This workspace is not linked to an online store.', 403);
};
const accountView = (a: any) => ({
  id: a.id,
  platform: a.platform,
  platformName: PLATFORMS[a.platform as Platform]?.name || a.platform,
  mode: a.mode,
  name: a.name,
  handle: a.handle,
  status: a.status,
  statusDetail: a.status_detail,
  checkedAt: a.checked_at,
  clientId: a.client_id,
  viaUploadPost: String(a.external_id || '').startsWith('up:'),
});
const postView = (p: any) => {
  const targets = q.all<any>(
    'SELECT t.*, a.platform, a.name AS account_name, a.mode FROM post_targets t JOIN social_accounts a ON a.id = t.account_id WHERE t.post_id = ?',
    p.id
  );
  const media = mediaOf(p.workspace_id, JSON.parse(p.media_ids)).map((m) => ({ id: m.id, kind: m.kind, url: mediaUrl(m) }));
  return {
    id: p.id,
    title: p.title,
    caption: p.caption,
    link: p.link,
    status: p.status,
    scheduledAt: p.scheduled_at,
    createdAt: p.created_at,
    aiGenerated: !!p.ai_generated,
    productIds: JSON.parse(p.product_ids),
    media,
    targets: targets.map((t) => ({
      id: t.id,
      accountId: t.account_id,
      accountName: t.account_name,
      platform: t.platform,
      mode: t.mode,
      status: t.status,
      error: t.error,
      url: t.external_url,
      publishedAt: t.published_at,
      likes: t.likes,
      comments: t.comments,
      shares: t.shares,
      home: PLATFORMS[t.platform as Platform]?.home,
    })),
  };
};

// a simple per-person rate limit (protects the AI and the platforms from runaway clicks)
const hits = new Map<string, { n: number; at: number }>();
const limit = (perMin: number): express.RequestHandler => (req, res, next) => {
  const k = `${(req as any).user?.id || req.ip}:${req.path}`;
  const h = hits.get(k);
  if (!h || Date.now() - h.at > 60_000) hits.set(k, { n: 1, at: Date.now() });
  else if (++h.n > perMin) return res.status(429).json({ error: 'Too many requests. Wait a minute.' });
  next();
};

export function api(): express.Router {
  const r = express.Router();
  r.use(express.json({ limit: '1mb' }));

  // ---------------------------------------------------------------- me / workspace
  r.get('/me', signedIn, wrap((req, res) => {
    const u = (req as any).user;
    const wss = u.superAdmin
      ? q.all<any>("SELECT w.*, COALESCE(m.role, 'OWNER') AS role FROM workspaces w LEFT JOIN memberships m ON m.workspace_id = w.id AND m.user_id = ? ORDER BY w.created_at", u.id)
      : q.all<any>('SELECT w.*, m.role FROM memberships m JOIN workspaces w ON w.id = m.workspace_id WHERE m.user_id = ? ORDER BY w.created_at', u.id);
    res.json({
      user: u,
      off: offList(),
      workspaces: wss.map((w) => ({ id: w.id, name: w.name, role: w.role, status: w.status, brand: { name: w.brand_name || w.name, logo: w.brand_logo, color: w.brand_color || '#C5A059' }, storeLinked: !!w.store_link })),
    });
  }));

  r.get('/ws', ...member(), wrap((req, res) => {
    const { workspaceId } = ctxOf(req);
    const w = workspace(workspaceId);
    const l = limitsOf(workspaceId);
    res.json({
      workspace: { id: w.id, name: w.name, plan: w.plan_id, status: w.status, timezone: w.timezone, standingRules: w.standing_rules || '', brand: { name: w.brand_name, logo: w.brand_logo, color: w.brand_color }, storeLinked: !!w.store_link },
      limits: l,
      usage: {
        month: month(),
        posts: used(workspaceId, 'posts'),
        ai: used(workspaceId, 'ai'),
        accounts: q.get<any>('SELECT COUNT(*) n FROM social_accounts WHERE workspace_id = ?', workspaceId).n,
        users: q.get<any>('SELECT COUNT(*) n FROM memberships WHERE workspace_id = ?', workspaceId).n,
      },
    });
  }));
  r.patch('/ws', ...member('ADMIN'), wrap((req, res) => {
    const { workspaceId, user } = ctxOf(req);
    const b = req.body || {};
    const wl = limitsOf(workspaceId).white_label;
    if (typeof b.standingRules === 'string') q.run('UPDATE workspaces SET standing_rules = ? WHERE id = ?', s(b.standingRules, 1500), workspaceId);
    if (typeof b.name === 'string' && s(b.name, 80)) q.run('UPDATE workspaces SET name = ? WHERE id = ?', s(b.name, 80), workspaceId);
    if (b.brand && wl) {
      const color = /^#[0-9a-f]{6}$/i.test(String(b.brand.color)) ? String(b.brand.color) : null;
      const logo = /^https:\/\/\S+$/.test(String(b.brand.logo || '')) ? s(b.brand.logo, 500) : null;
      q.run('UPDATE workspaces SET brand_name = ?, brand_logo = ?, brand_color = ? WHERE id = ?', s(b.brand.name, 80) || null, logo, color, workspaceId);
    } else if (b.brand) throw bad('White-label branding is part of the Agency plan.', 402);
    log({ workspaceId, userId: user.id, actor: user.email, action: 'workspace.updated' });
    res.json({ ok: true });
  }));

  // ---------------------------------------------------------------- team
  r.get('/members', ...member(), wrap((req, res) => {
    const { workspaceId } = ctxOf(req);
    res.json({
      members: q.all('SELECT u.id, u.email, u.name, m.role, u.last_seen_at AS lastSeen FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.workspace_id = ? ORDER BY m.created_at', workspaceId),
      invites: q.all('SELECT id, email, role, created_at AS createdAt FROM invites WHERE workspace_id = ? AND accepted_at IS NULL', workspaceId),
    });
  }));
  r.post('/members/invite', ...member('ADMIN'), can('team'), wrap((req, res) => {
    const { workspaceId, user, role: myRole } = ctxOf(req);
    const email = s(req.body?.email, 200).toLowerCase();
    const role = s(req.body?.role, 10) as Role;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw bad('Write a valid e-mail.');
    if (!['ADMIN', 'EDITOR', 'VIEWER'].includes(role) || (role === 'ADMIN' && myRole !== 'OWNER')) throw bad('Choose a role you may give.');
    const count = q.get<any>('SELECT COUNT(*) n FROM memberships WHERE workspace_id = ?', workspaceId).n + q.get<any>('SELECT COUNT(*) n FROM invites WHERE workspace_id = ? AND accepted_at IS NULL', workspaceId).n;
    if (count >= limitsOf(workspaceId).max_users) throw bad('Your plan has no more seats for people.', 402);
    q.run('INSERT INTO invites (id,workspace_id,email,role,created_by,created_at) VALUES (?,?,?,?,?,?)', newId('inv'), workspaceId, email, role, user.id, now());
    log({ workspaceId, userId: user.id, actor: user.email, action: 'member.invited', target: email, detail: { role } });
    res.json({ ok: true });
  }));
  r.delete('/members/:userId', ...member('OWNER'), wrap((req, res) => {
    const { workspaceId, user } = ctxOf(req);
    if (req.params.userId === user.id) throw bad('You cannot remove yourself.');
    q.run('DELETE FROM memberships WHERE workspace_id = ? AND user_id = ?', workspaceId, req.params.userId);
    log({ workspaceId, userId: user.id, actor: user.email, action: 'member.removed', target: req.params.userId });
    res.json({ ok: true });
  }));

  // ---------------------------------------------------------------- clients (agencies)
  r.get('/clients', ...member(), wrap((req, res) => res.json({ clients: q.all('SELECT * FROM clients WHERE workspace_id = ? ORDER BY name', ctxOf(req).workspaceId) })));
  r.post('/clients', ...member('ADMIN'), can('team'), wrap((req, res) => {
    const { workspaceId, user } = ctxOf(req);
    const name = s(req.body?.name, 120);
    if (!name) throw bad('Write the client name.');
    const id = newId('cli');
    q.run('INSERT INTO clients (id,workspace_id,name,contact,notes,created_at) VALUES (?,?,?,?,?,?)', id, workspaceId, name, s(req.body?.contact, 200) || null, s(req.body?.notes, 1000) || null, now());
    log({ workspaceId, userId: user.id, actor: user.email, action: 'client.created', target: id });
    res.json({ id });
  }));

  // ---------------------------------------------------------------- social accounts
  r.get('/accounts', ...member(), wrap((req, res) => {
    res.json({
      accounts: q.all('SELECT * FROM social_accounts WHERE workspace_id = ? ORDER BY platform, name', ctxOf(req).workspaceId).map(accountView),
      platforms: PLATFORMS,
    });
  }));
  const roomForAccount = (wsId: string, n = 1) => {
    if (q.get<any>('SELECT COUNT(*) n FROM social_accounts WHERE workspace_id = ?', wsId).n + n > limitsOf(wsId).max_accounts) throw bad('Your plan has no more room for accounts.', 402);
  };
  // An account the owner posts to himself (with the app's help) until its official API is connected
  r.post('/accounts/assisted', ...member('ADMIN'), can('accounts'), wrap((req, res) => {
    const { workspaceId, user } = ctxOf(req);
    const platform = s(req.body?.platform, 30) as Platform;
    if (!PLATFORMS[platform]) throw bad('Unknown platform.');
    const name = s(req.body?.name, 100) || PLATFORMS[platform].name;
    roomForAccount(workspaceId);
    const id = newId('acc');
    q.run(
      "INSERT INTO social_accounts (id,workspace_id,client_id,platform,mode,name,handle,status,created_at) VALUES (?,?,?,?, 'ASSISTED', ?,?, 'CONNECTED', ?)",
      id,
      workspaceId,
      s(req.body?.clientId, 64) || null,
      platform,
      name,
      s(req.body?.handle, 100) || null,
      now()
    );
    log({ workspaceId, userId: user.id, actor: user.email, action: 'account.added', target: id, detail: { platform, mode: 'ASSISTED' } });
    res.json({ id });
  }));
  // Facebook Page (and its linked Instagram) through the official Graph API, with a Page / system-user token
  r.post('/accounts/meta', ...member('ADMIN'), can('accounts'), limit(10), wrap(async (req, res) => {
    const { workspaceId, user } = ctxOf(req);
    const pageId = s(req.body?.pageId, 40);
    let token = s(req.body?.token, 1000);
    if (!/^\d{5,30}$/.test(pageId) || token.length < 30) throw bad('Write the Page ID and the access token.');
    // a system-user token is turned into the Page's own token
    try {
      const pt = (await meta.graph(pageId, { fields: 'access_token', access_token: token }, 'GET')).access_token;
      if (pt) token = pt;
    } catch {
      /* already a Page token */
    }
    let page;
    try {
      page = await meta.checkPage(pageId, token);
    } catch (e: any) {
      throw bad(`Facebook did not accept this: ${e.message}`);
    }
    const out: string[] = [];
    const upsert = (platform: Platform, externalId: string, name: string, handle: string | null, secret: object) => {
      const old = q.get<any>('SELECT id FROM social_accounts WHERE workspace_id = ? AND platform = ? AND external_id = ?', workspaceId, platform, externalId);
      if (old) {
        q.run("UPDATE social_accounts SET mode = 'API', name = ?, handle = ?, secret_enc = ?, status = 'CONNECTED', status_detail = NULL, checked_at = ? WHERE id = ?", name, handle, seal(secret), now(), old.id);
        return old.id;
      }
      roomForAccount(workspaceId);
      const id = newId('acc');
      q.run(
        "INSERT INTO social_accounts (id,workspace_id,platform,mode,external_id,name,handle,secret_enc,status,checked_at,created_at) VALUES (?,?,?, 'API', ?,?,?,?, 'CONNECTED', ?,?)",
        id,
        workspaceId,
        platform,
        externalId,
        name,
        handle,
        seal(secret),
        now(),
        now()
      );
      return id;
    };
    out.push(upsert('FACEBOOK', pageId, page.name, null, { pageToken: token, pageId }));
    if (page.ig) out.push(upsert('INSTAGRAM', page.ig.id, `@${page.ig.username}`, page.ig.username, { pageToken: token, pageId, igUserId: page.ig.id }));
    log({ workspaceId, userId: user.id, actor: user.email, action: 'account.connected', detail: { platform: 'META', page: page.name, instagram: page.ig?.username || null } });
    res.json({ ids: out, page: page.name, instagram: page.ig?.username || null });
  }));
  // Instagram on its own (Instagram API with Instagram Login): a Professional account's token from the
  // Meta app dashboard. No Facebook Page is needed. Kept encrypted; renewed by the worker.
  r.post('/accounts/instagram', ...member('ADMIN'), can('accounts'), limit(10), wrap(async (req, res) => {
    const { workspaceId, user } = ctxOf(req);
    const token = s(req.body?.token, 1000);
    const igId = s(req.body?.igId, 40);
    if (token.length < 30 || /\s/.test(token)) throw bad('Paste the Instagram access token (Meta app → Instagram API → Generate token).');
    if (igId && !/^\d{5,30}$/.test(igId)) throw bad('The Instagram account ID is a number (shown under the username in the Meta app).');
    // Instagram-login token (graph.instagram.com), or a newer app's Unified-login system-user token that
    // works on graph.facebook.com with the Instagram account ID (never expires, nothing to renew)
    let me;
    let secretData: object;
    try {
      me = await meta.checkInstagram(token);
      secretData = { igToken: token, igUserId: me.id, igTokenAt: now() };
    } catch (e1: any) {
      if (!igId) throw bad(`Instagram did not accept this token: ${e1.message}. If the Meta app shows an Instagram account ID under the username, write it too.`);
      try {
        me = await meta.checkInstagramById(igId, token);
        secretData = { pageToken: token, igUserId: me.id };
      } catch (e2: any) {
        throw bad(`Instagram did not accept this token: ${e2.message}`);
      }
    }
    const secret = seal(secretData);
    const name = `@${me.username}`;
    // the same Instagram account already here through the Facebook Page / Upload-Post becomes this one
    const old =
      q.get<any>("SELECT id FROM social_accounts WHERE workspace_id = ? AND platform = 'INSTAGRAM' AND external_id = ?", workspaceId, me.id) ||
      q.get<any>("SELECT id FROM social_accounts WHERE workspace_id = ? AND platform = 'INSTAGRAM' AND lower(handle) = lower(?) AND (external_id IS NULL OR external_id NOT LIKE 'up:%')", workspaceId, me.username);
    let id: string;
    if (old) {
      id = old.id;
      q.run("UPDATE social_accounts SET mode = 'API', external_id = ?, name = ?, handle = ?, secret_enc = ?, status = 'CONNECTED', status_detail = NULL, checked_at = ? WHERE id = ?", me.id, name, me.username, secret, now(), id);
    } else {
      roomForAccount(workspaceId);
      id = newId('acc');
      q.run(
        "INSERT INTO social_accounts (id,workspace_id,platform,mode,external_id,name,handle,secret_enc,status,checked_at,created_at) VALUES (?,?, 'INSTAGRAM', 'API', ?,?,?,?, 'CONNECTED', ?,?)",
        id,
        workspaceId,
        me.id,
        name,
        me.username,
        secret,
        now(),
        now()
      );
    }
    log({ workspaceId, userId: user.id, actor: user.email, action: 'account.connected', target: id, detail: { platform: 'INSTAGRAM', via: 'instagram-login', username: me.username } });
    // the Upload-Post Instagram stays, but Autopilot no longer uses it while this direct one works
    const viaUploadPost = !!q.get("SELECT 1 FROM social_accounts WHERE workspace_id = ? AND platform = 'INSTAGRAM' AND external_id LIKE 'up:%'", workspaceId);
    res.json({ id, username: me.username, type: me.type, viaUploadPost });
  }));
  // Threads on its own (official Threads API): the token from the Meta app's Threads use case
  // (User Token Generator). Kept encrypted; renewed by the worker every week (it lasts 60 days).
  r.post('/accounts/threads', ...member('ADMIN'), can('accounts'), limit(10), wrap(async (req, res) => {
    const { workspaceId, user } = ctxOf(req);
    const token = s(req.body?.token, 1000);
    if (token.length < 30 || /\s/.test(token)) throw bad('Paste the Threads access token (Meta app → Use cases → Threads API → Settings → User Token Generator).');
    let me;
    try {
      me = await meta.checkThreads(token);
    } catch (e: any) {
      throw bad(`Threads did not accept this token: ${e.message}`);
    }
    const secret = seal({ thToken: token, thUserId: me.id, thTokenAt: now() });
    const name = `@${me.username}`;
    const old =
      q.get<any>("SELECT id FROM social_accounts WHERE workspace_id = ? AND platform = 'THREADS' AND external_id = ?", workspaceId, me.id) ||
      q.get<any>("SELECT id FROM social_accounts WHERE workspace_id = ? AND platform = 'THREADS' AND mode = 'ASSISTED' AND lower(coalesce(handle,'')) IN (lower(?), '')", workspaceId, me.username);
    let id: string;
    if (old) {
      id = old.id;
      q.run("UPDATE social_accounts SET mode = 'API', external_id = ?, name = ?, handle = ?, secret_enc = ?, status = 'CONNECTED', status_detail = NULL, checked_at = ? WHERE id = ?", me.id, name, me.username, secret, now(), id);
    } else {
      roomForAccount(workspaceId);
      id = newId('acc');
      q.run(
        "INSERT INTO social_accounts (id,workspace_id,platform,mode,external_id,name,handle,secret_enc,status,checked_at,created_at) VALUES (?,?, 'THREADS', 'API', ?,?,?,?, 'CONNECTED', ?,?)",
        id,
        workspaceId,
        me.id,
        name,
        me.username,
        secret,
        now(),
        now()
      );
    }
    log({ workspaceId, userId: user.id, actor: user.email, action: 'account.connected', target: id, detail: { platform: 'THREADS', via: 'threads-api', username: me.username } });
    res.json({ id, username: me.username });
  }));
  // ---------------------------------------------------------------- Pinterest (official API v5)
  // 1) the owner pastes his Pinterest app's ID and secret, 2) he is sent to Pinterest's own login page and
  // allows, 3) Pinterest sends him back here with a one-time code, which becomes the tokens (kept encrypted).
  const pinPending = new Map<string, { workspaceId: string; userId: string; actor: string; appId: string; appSecret: string; at: number }>();
  const pinRedirect = () => `${env.publicUrl}/api/oauth/pinterest/callback`;
  r.post('/accounts/pinterest/start', ...member('ADMIN'), can('accounts'), limit(10), wrap((req, res) => {
    const { workspaceId, user } = ctxOf(req);
    const appId = s(req.body?.appId, 40);
    const appSecret = s(req.body?.appSecret, 200);
    if (!/^\d{4,30}$/.test(appId)) throw bad('The Pinterest App ID is a number (developers.pinterest.com → My apps → your app).');
    if (appSecret.length < 10 || /\s/.test(appSecret)) throw bad('Paste the App secret key of the same Pinterest app.');
    for (const [k, v] of pinPending) if (Date.now() - v.at > 15 * 60_000) pinPending.delete(k);
    const state = newId('pin');
    pinPending.set(state, { workspaceId, userId: user.id, actor: user.email, appId, appSecret, at: Date.now() });
    res.json({ url: pinterest.authUrl(appId, pinRedirect(), state), redirectUri: pinRedirect() });
  }));
  r.get('/oauth/pinterest/callback', limit(20), wrap(async (req, res) => {
    const back = (msg: string) => res.redirect(`/#/accounts?pinterest=${encodeURIComponent(msg)}`);
    const state = s(req.query.state, 64);
    const p = pinPending.get(state);
    pinPending.delete(state);
    if (!p || Date.now() - p.at > 15 * 60_000) return back('The Pinterest connection timed out. Press Connect again.');
    if (!fnOn('accounts')) return back(offText('accounts'));
    if (req.query.error || !req.query.code) return back(`Pinterest did not allow it: ${s(req.query.error_description || req.query.error || 'no code', 200)}`);
    try {
      const t = await pinterest.exchange(p.appId, p.appSecret, s(req.query.code, 500), pinRedirect());
      const me = await pinterest.me(t.token);
      const ws = workspace(p.workspaceId);
      const board = await pinterest.board(t.token, String(ws.brand_name || ws.name || 'Shop').slice(0, 50));
      const secret = seal({ pinToken: t.token, pinRefresh: t.refresh, pinTokenAt: now(), pinAppId: p.appId, pinAppSecret: p.appSecret, pinBoardId: board.id });
      const name = `@${me.username} · ${board.name}`;
      const old =
        q.get<any>("SELECT id FROM social_accounts WHERE workspace_id = ? AND platform = 'PINTEREST' AND external_id = ?", p.workspaceId, me.username) ||
        q.get<any>("SELECT id FROM social_accounts WHERE workspace_id = ? AND platform = 'PINTEREST' AND mode = 'ASSISTED'", p.workspaceId);
      let id: string;
      if (old) {
        id = old.id;
        q.run("UPDATE social_accounts SET mode = 'API', external_id = ?, name = ?, handle = ?, secret_enc = ?, status = 'CONNECTED', status_detail = NULL, checked_at = ? WHERE id = ?", me.username, name, me.username, secret, now(), id);
      } else {
        roomForAccount(p.workspaceId);
        id = newId('acc');
        q.run(
          "INSERT INTO social_accounts (id,workspace_id,platform,mode,external_id,name,handle,secret_enc,status,checked_at,created_at) VALUES (?,?, 'PINTEREST', 'API', ?,?,?,?, 'CONNECTED', ?,?)",
          id,
          p.workspaceId,
          me.username,
          name,
          me.username,
          secret,
          now(),
          now()
        );
      }
      log({ workspaceId: p.workspaceId, userId: p.userId, actor: p.actor, action: 'account.connected', target: id, detail: { platform: 'PINTEREST', username: me.username, board: board.name } });
      back(`ok:${me.username}`);
    } catch (e: any) {
      back(`Pinterest connection failed: ${String(e?.message || e).slice(0, 200)}`);
    }
  }));
  // ---------------------------------------------------------------- Upload-Post (TikTok, YouTube, ...)
  // The owner's own Upload-Post account: he pastes its API key here (kept encrypted, never shown again),
  // links TikTok / YouTube... on Upload-Post's page with each platform's own login, then "Refresh".
  const upOf = (wsId: string) => {
    const enc = workspace(wsId)?.uploadpost_enc;
    return enc ? open<{ key: string; user: string }>(enc) : null;
  };
  r.get('/integrations/uploadpost', ...member(), wrap((req, res) => {
    const up = upOf(ctxOf(req).workspaceId);
    res.json({ connected: !!up, profile: up?.user || null });
  }));
  r.put('/integrations/uploadpost', ...member('ADMIN'), can('accounts'), limit(10), wrap(async (req, res) => {
    const { workspaceId, user } = ctxOf(req);
    const key = s(req.body?.apiKey, 400);
    if (key.length < 20 || /\s/.test(key)) throw bad('Paste the API key from your Upload-Post dashboard (API keys).');
    let info;
    try {
      info = await uploadPost.check(key);
    } catch (e: any) {
      throw bad(`Upload-Post did not accept this key: ${e.message}`);
    }
    const ws = workspace(workspaceId);
    const profile = `anokha-${String(ws.slug || workspaceId).replace(/[^a-z0-9_-]/gi, '').slice(0, 30)}`;
    try {
      await uploadPost.ensureProfile(key, profile, String(ws.brand_name || ws.name || 'Shop').slice(0, 80));
    } catch (e: any) {
      throw bad(`Could not make the Upload-Post profile: ${e.message}`);
    }
    q.run('UPDATE workspaces SET uploadpost_enc = ? WHERE id = ?', seal({ key, user: profile }), workspaceId);
    log({ workspaceId, userId: user.id, actor: user.email, action: 'integration.uploadpost.connected', detail: { plan: info.plan } });
    res.json({ ok: true, profile, plan: info.plan });
  }));
  r.delete('/integrations/uploadpost', ...member('ADMIN'), can('accounts'), wrap((req, res) => {
    const { workspaceId, user } = ctxOf(req);
    q.run('UPDATE workspaces SET uploadpost_enc = NULL WHERE id = ?', workspaceId);
    // its accounts stop posting automatically; they stay as assisted
    q.run("UPDATE social_accounts SET mode = 'ASSISTED', secret_enc = NULL, status_detail = 'Upload-Post key removed' WHERE workspace_id = ? AND external_id LIKE 'up:%'", workspaceId);
    log({ workspaceId, userId: user.id, actor: user.email, action: 'integration.uploadpost.removed' });
    res.json({ ok: true });
  }));
  r.post('/integrations/uploadpost/connect', ...member('ADMIN'), can('accounts'), limit(20), wrap(async (req, res) => {
    const up = upOf(ctxOf(req).workspaceId);
    if (!up) throw bad('Save the Upload-Post API key first.');
    try {
      res.json({ url: await uploadPost.connectUrl(up.key, up.user, `${env.publicUrl}/#/accounts`) });
    } catch (e: any) {
      throw bad(`Upload-Post: ${e.message}`);
    }
  }));
  // Brings the accounts linked on Upload-Post into this app as automatic accounts
  r.post('/integrations/uploadpost/sync', ...member('ADMIN'), can('accounts'), limit(20), wrap(async (req, res) => {
    const { workspaceId, user } = ctxOf(req);
    const up = upOf(workspaceId);
    if (!up) throw bad('Save the Upload-Post API key first.');
    let linked;
    try {
      linked = await uploadPost.linked(up.key, up.user);
    } catch (e: any) {
      throw bad(`Upload-Post: ${e.message}`);
    }
    const added: string[] = [];
    for (const a of linked) {
      // Instagram already connected through the Facebook Page stays on that direct connection
      if (a.platform === 'INSTAGRAM' && q.get("SELECT 1 FROM social_accounts WHERE workspace_id = ? AND platform = 'INSTAGRAM' AND mode = 'API' AND (external_id IS NULL OR external_id NOT LIKE 'up:%')", workspaceId)) continue;
      const externalId = `up:${UP_PLATFORM[a.platform]}`;
      const secret = seal({ upKey: up.key, upUser: up.user });
      const status = a.reauth ? 'NEEDS_ATTENTION' : 'CONNECTED';
      const detail = a.reauth ? 'Upload-Post asks to connect it again' : null;
      const old = q.get<any>('SELECT id FROM social_accounts WHERE workspace_id = ? AND platform = ? AND external_id = ?', workspaceId, a.platform, externalId);
      if (old) {
        q.run("UPDATE social_accounts SET mode = 'API', name = ?, handle = ?, secret_enc = ?, status = ?, status_detail = ?, checked_at = ? WHERE id = ?", a.name, a.handle || null, secret, status, detail, now(), old.id);
      } else {
        roomForAccount(workspaceId);
        q.run(
          "INSERT INTO social_accounts (id,workspace_id,platform,mode,external_id,name,handle,secret_enc,status,status_detail,checked_at,created_at) VALUES (?,?,?, 'API', ?,?,?,?,?,?,?,?)",
          newId('acc'),
          workspaceId,
          a.platform,
          externalId,
          a.name,
          a.handle || null,
          secret,
          status,
          detail,
          now(),
          now()
        );
      }
      added.push(PLATFORMS[a.platform as Platform]?.name || a.platform);
    }
    log({ workspaceId, userId: user.id, actor: user.email, action: 'integration.uploadpost.synced', detail: { platforms: added } });
    res.json({ accounts: added });
  }));

  r.post('/accounts/:id/check', ...member('ADMIN'), wrap((req, res) => {
    const { workspaceId } = ctxOf(req);
    const a = q.get<any>('SELECT id FROM social_accounts WHERE id = ? AND workspace_id = ?', req.params.id, workspaceId);
    if (!a) throw bad('Not found.', 404);
    enqueue('CHECK_ACCOUNT', { accountId: a.id }, { workspaceId, maxAttempts: 1 });
    res.json({ ok: true });
  }));
  r.delete('/accounts/:id', ...member('ADMIN'), can('accounts'), wrap((req, res) => {
    const { workspaceId, user } = ctxOf(req);
    const n = q.run('DELETE FROM social_accounts WHERE id = ? AND workspace_id = ?', req.params.id, workspaceId).changes;
    if (n) log({ workspaceId, userId: user.id, actor: user.email, action: 'account.removed', target: req.params.id });
    res.json({ ok: !!n });
  }));

  // ---------------------------------------------------------------- store products
  r.get('/products', ...member(), wrap(async (req, res) => {
    storeLinked(ctxOf(req).workspaceId);
    res.json(await store.products({ q: s(req.query.q, 80), offset: Number(req.query.offset) || 0, limit: 24, postable: req.query.postable === '1' }));
  }));
  r.get('/products/:id', ...member(), wrap(async (req, res) => {
    storeLinked(ctxOf(req).workspaceId);
    const p = await store.product(s(req.params.id, 128));
    if (!p) throw bad('Product not found.', 404);
    res.json({ product: p });
  }));
  // copies the product's pictures (and links its video) into this app, ready for a post
  r.post('/products/:id/media', ...member('EDITOR'), can('byHand'), limit(30), wrap(async (req, res) => {
    const { workspaceId } = ctxOf(req);
    storeLinked(workspaceId);
    const p = await store.product(s(req.params.id, 128));
    if (!p) throw bad('Product not found.', 404);
    const want: number[] = Array.isArray(req.body?.images) ? req.body.images.map(Number).filter((n: number) => n >= 0 && n < p.imageCount).slice(0, 10) : [0];
    const out: { id: string; kind: string; url: string }[] = [];
    for (const n of want) {
      const img = await store.image(p.id, n);
      if (img) out.push({ ...(await saveImage(workspaceId, img.buf, { source: 'STORE', productId: p.id })), kind: 'IMAGE' });
    }
    if (req.body?.video && p.videoUrl && /\.(mp4|mov)(\?|$)/i.test(p.videoUrl)) out.push({ ...linkVideo(workspaceId, p.videoUrl, p.id), kind: 'VIDEO' });
    res.json({ media: out, product: p });
  }));

  // ---------------------------------------------------------------- media
  r.get('/media', ...member(), wrap((req, res) => {
    const rows = q.all<Media>('SELECT * FROM media WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 60', ctxOf(req).workspaceId);
    res.json({ media: rows.map((m) => ({ id: m.id, kind: m.kind, url: mediaUrl(m), source: m.source, productId: m.product_id })) });
  }));
  r.post('/media/upload', ...member('EDITOR'), can('upload'), express.raw({ type: () => true, limit: '200mb' }), wrap(async (req, res) => {
    const { workspaceId, user } = ctxOf(req);
    const type = String(req.headers['content-type'] || '').split(';')[0].toLowerCase();
    const buf = req.body as Buffer;
    if (!Buffer.isBuffer(buf) || buf.length < 500) throw bad('The file is empty.');
    let m;
    if (/^image\/(jpeg|jpg|png|webp|heic|heif)$/.test(type)) m = { ...(await saveImage(workspaceId, buf, { source: 'UPLOAD' })), kind: 'IMAGE' };
    else if (type === 'video/mp4' || type === 'video/quicktime') m = { ...(await saveVideo(workspaceId, buf, type === 'video/mp4' ? 'mp4' : 'mov', { source: 'UPLOAD' })), kind: 'VIDEO' };
    else throw bad('Only photos (JPG, PNG, WEBP) and MP4 / MOV videos.');
    log({ workspaceId, userId: user.id, actor: user.email, action: 'media.uploaded', target: m.id });
    res.json({ media: m });
  }));
  r.post('/media/ai-image', ...member('EDITOR'), can('aiPictures'), limit(6), wrap(async (req, res) => {
    const { workspaceId, user } = ctxOf(req);
    const prompt = s(req.body?.prompt, 800);
    if (prompt.length < 5) throw bad('Describe the picture.');
    let base;
    const productId = s(req.body?.productId, 128);
    if (productId) {
      storeLinked(workspaceId);
      base = (await store.image(productId, Number(req.body?.imageIndex) || 0)) || undefined;
    }
    spend(workspaceId, 'ai');
    const buf = await makeImage({ prompt, base });
    const m = await saveImage(workspaceId, buf, { source: 'AI', productId: productId || undefined, prompt });
    log({ workspaceId, userId: user.id, actor: user.email, action: 'ai.image', target: m.id });
    res.json({ media: { ...m, kind: 'IMAGE' } });
  }));

  // ---------------------------------------------------------------- AI writing
  r.post('/ai/captions', ...member('EDITOR'), can('aiTexts'), limit(20), wrap(async (req, res) => {
    const { workspaceId, user } = ctxOf(req);
    const w = workspace(workspaceId);
    const productIds = ids(req.body?.productIds, 6);
    const products = productIds.length ? (await Promise.all(productIds.map((id) => store.product(id)))).filter(Boolean) : [];
    if (productIds.length) storeLinked(workspaceId);
    spend(workspaceId, 'ai');
    const out = await writeCaptions({
      products: products as any,
      instructions: s(req.body?.instructions, 1200),
      platforms: ids(req.body?.platforms, 10).map((p) => p.toUpperCase()),
      brand: w.name,
      standing: w.standing_rules || '',
    });
    log({ workspaceId, userId: user.id, actor: user.email, action: 'ai.captions' });
    res.json(out);
  }));

  // ---------------------------------------------------------------- posts
  r.get('/posts', ...member(), wrap((req, res) => {
    const { workspaceId } = ctxOf(req);
    const from = s(req.query.from, 30) || '0000';
    const to = s(req.query.to, 30) || '9999';
    const status = s(req.query.status, 20);
    const rows = q.all<any>(
      `SELECT * FROM posts WHERE workspace_id = ? AND COALESCE(scheduled_at, created_at) BETWEEN ? AND ? ${status ? 'AND status = ?' : ''} ORDER BY COALESCE(scheduled_at, created_at) DESC LIMIT 200`,
      workspaceId,
      from,
      to,
      ...(status ? [status] : [])
    );
    res.json({ posts: rows.map(postView) });
  }));
  r.get('/posts/:id', ...member(), wrap((req, res) => {
    const p = q.get<any>('SELECT * FROM posts WHERE id = ? AND workspace_id = ?', req.params.id, ctxOf(req).workspaceId);
    if (!p) throw bad('Post not found.', 404);
    res.json({ post: postView(p) });
  }));
  r.post('/posts', ...member('EDITOR'), can('byHand'), wrap((req, res) => {
    const { workspaceId, user } = ctxOf(req);
    const caption = String(req.body?.caption ?? '').replace(/\r/g, '').trim().slice(0, 5000);
    if (!caption) throw bad('Write the post text.');
    const mediaIds = ids(req.body?.mediaIds, 10);
    if (mediaOf(workspaceId, mediaIds).length !== mediaIds.length) throw bad('A picture or video was not found.');
    const link = s(req.body?.link, 500);
    if (link && !/^https?:\/\/\S+$/.test(link)) throw bad('The link must start with https://');
    const id = createPost(workspaceId, user.id, {
      title: s(req.body?.title, 120) || undefined,
      caption,
      link: link || null,
      productIds: ids(req.body?.productIds, 6),
      mediaIds,
      accountIds: ids(req.body?.accountIds, 20),
      clientId: s(req.body?.clientId, 64) || null,
      ai: !!req.body?.ai,
    });
    const when = req.body?.publish === 'now' ? new Date() : req.body?.scheduleAt ? new Date(String(req.body.scheduleAt)) : null;
    if (when) {
      if (isNaN(+when) || +when < Date.now() - 60_000) throw bad('Choose a time in the future.');
      schedulePost(workspaceId, id, when);
    }
    log({ workspaceId, userId: user.id, actor: user.email, action: when ? 'post.scheduled' : 'post.drafted', target: id, detail: when ? { at: when.toISOString() } : undefined });
    res.json({ post: postView(q.get('SELECT * FROM posts WHERE id = ?', id)) });
  }));
  r.patch('/posts/:id', ...member('EDITOR'), can('byHand'), wrap((req, res) => {
    const { workspaceId, user } = ctxOf(req);
    const p = q.get<any>('SELECT * FROM posts WHERE id = ? AND workspace_id = ?', req.params.id, workspaceId);
    if (!p) throw bad('Post not found.', 404);
    if (!['DRAFT', 'SCHEDULED'].includes(p.status)) throw bad('Only drafts and scheduled posts can be changed.', 409);
    const caption = typeof req.body?.caption === 'string' ? req.body.caption.replace(/\r/g, '').trim().slice(0, 5000) : p.caption;
    if (!caption) throw bad('Write the post text.');
    q.run('UPDATE posts SET caption = ?, updated_at = ? WHERE id = ?', caption, now(), p.id);
    log({ workspaceId, userId: user.id, actor: user.email, action: 'post.edited', target: p.id });
    res.json({ post: postView(q.get('SELECT * FROM posts WHERE id = ?', p.id)) });
  }));
  r.post('/posts/:id/schedule', ...member('EDITOR'), can('byHand'), wrap((req, res) => {
    const { workspaceId, user } = ctxOf(req);
    const when = req.body?.at === 'now' ? new Date() : new Date(String(req.body?.at));
    if (isNaN(+when) || +when < Date.now() - 60_000) throw bad('Choose a time in the future.');
    schedulePost(workspaceId, String(req.params.id), when);
    log({ workspaceId, userId: user.id, actor: user.email, action: 'post.scheduled', target: req.params.id, detail: { at: when.toISOString() } });
    res.json({ post: postView(q.get('SELECT * FROM posts WHERE id = ?', req.params.id)) });
  }));
  r.post('/posts/:id/cancel', ...member('EDITOR'), wrap((req, res) => {
    const { workspaceId, user } = ctxOf(req);
    cancelPost(workspaceId, String(req.params.id));
    log({ workspaceId, userId: user.id, actor: user.email, action: 'post.cancelled', target: req.params.id });
    res.json({ ok: true });
  }));
  // Autopilot drafts: "Approve" sends it at its planned time (or now, if that time has passed)
  r.post('/posts/:id/approve', ...member('EDITOR'), can('byHand'), wrap((req, res) => {
    const { workspaceId, user } = ctxOf(req);
    const p = q.get<any>("SELECT * FROM posts WHERE id = ? AND workspace_id = ? AND status = 'DRAFT'", req.params.id, workspaceId);
    if (!p) throw bad('This post is not waiting for approval.', 409);
    const planned = p.scheduled_at ? new Date(p.scheduled_at) : new Date();
    schedulePost(workspaceId, p.id, planned.getTime() > Date.now() ? planned : new Date());
    log({ workspaceId, userId: user.id, actor: user.email, action: 'post.approved', target: p.id });
    res.json({ post: postView(q.get('SELECT * FROM posts WHERE id = ?', p.id)) });
  }));

  // ---------------------------------------------------------------- autopilot
  r.get('/autopilot', ...member(), wrap((req, res) => {
    const { workspaceId } = ctxOf(req);
    const since = new Date(Date.now() - 3 * 86400_000).toISOString();
    const items = q.all<any>(
      "SELECT i.kind, i.ref, i.at, p.id post_id FROM autopilot_items i LEFT JOIN posts p ON p.id = i.post_id WHERE i.workspace_id = ? AND i.kind IN ('VIDEO','SLOT') AND i.at >= ? ORDER BY i.at DESC",
      workspaceId,
      since
    );
    const posts = items.filter((i) => i.post_id).map((i) => postView(q.get('SELECT * FROM posts WHERE id = ?', i.post_id)));
    res.json({ autopilot: autopilotOf(workspaceId), storeLinked: !!workspace(workspaceId)?.store_link, posts });
  }));
  r.put('/autopilot', ...member('ADMIN'), wrap((req, res) => {
    const { workspaceId, user } = ctxOf(req);
    storeLinked(workspaceId);
    const ap = cleanAutopilot(req.body || {});
    q.run('UPDATE workspaces SET autopilot = ? WHERE id = ?', JSON.stringify(ap), workspaceId);
    log({ workspaceId, userId: user.id, actor: user.email, action: 'autopilot.saved', detail: { enabled: ap.enabled, mode: ap.mode, video: ap.dailyVideo, posts: ap.productPosts } });
    if (ap.enabled) enqueue('AUTOPILOT', {}, { workspaceId, maxAttempts: 2 });
    res.json({ autopilot: ap });
  }));
  // "Make today's posts now" (whatever the hour)
  r.post('/autopilot/run', ...member('ADMIN'), can('publish', 'autopilot'), limit(5), wrap((req, res) => {
    const { workspaceId, user } = ctxOf(req);
    storeLinked(workspaceId);
    enqueue('AUTOPILOT', { force: true }, { workspaceId, maxAttempts: 2 });
    log({ workspaceId, userId: user.id, actor: user.email, action: 'autopilot.run_now' });
    res.json({ ok: true });
  }));

  // assisted platforms: the owner posted it himself
  r.post('/targets/:id/posted', ...member('EDITOR'), wrap((req, res) => {
    const { workspaceId, user } = ctxOf(req);
    const t = q.get<any>("SELECT * FROM post_targets WHERE id = ? AND workspace_id = ? AND status IN ('NEEDS_USER','FAILED','QUEUED')", req.params.id, workspaceId);
    if (!t) throw bad('Not found.', 404);
    const url = s(req.body?.url, 500);
    q.run("UPDATE post_targets SET status = 'PUBLISHED', external_url = ?, published_at = ?, error = NULL WHERE id = ?", /^https:\/\//.test(url) ? url : null, now(), t.id);
    q.run("UPDATE jobs SET status = 'DONE', finished_at = ?, updated_at = ? WHERE dedupe_key = ?", now(), now(), `pub:${t.id}`);
    refreshPostStatus(t.post_id);
    log({ workspaceId, userId: user.id, actor: user.email, action: 'post.marked_posted', target: t.id });
    res.json({ ok: true });
  }));
  r.post('/targets/:id/retry', ...member('EDITOR'), can('byHand'), wrap((req, res) => {
    const { workspaceId, user } = ctxOf(req);
    const t = q.get<any>("SELECT * FROM post_targets WHERE id = ? AND workspace_id = ? AND status IN ('NEEDS_USER','FAILED')", req.params.id, workspaceId);
    if (!t) throw bad('Not found.', 404);
    // an Upload-Post request that failed or needed the owner is sent as a new request
    q.run("UPDATE post_targets SET status = 'QUEUED', error = NULL, external_id = CASE WHEN external_id LIKE 'up:%' THEN NULL ELSE external_id END WHERE id = ?", t.id);
    const job = q.get<any>('SELECT id FROM jobs WHERE dedupe_key = ?', `pub:${t.id}`);
    if (job) resume(job.id, workspaceId);
    refreshPostStatus(t.post_id);
    log({ workspaceId, userId: user.id, actor: user.email, action: 'post.retry', target: t.id });
    res.json({ ok: true });
  }));

  // ---------------------------------------------------------------- jobs, activity, notifications, analytics
  r.get('/jobs', ...member(), wrap((req, res) => {
    const { workspaceId } = ctxOf(req);
    res.json({
      jobs: q.all('SELECT id, type, status, run_at AS runAt, attempts, max_attempts AS maxAttempts, last_error AS error, updated_at AS updatedAt FROM jobs WHERE workspace_id = ? ORDER BY updated_at DESC LIMIT 100', workspaceId),
      counts: q.all('SELECT status, COUNT(*) n FROM jobs WHERE workspace_id = ? GROUP BY status', workspaceId),
    });
  }));
  r.get('/activity', ...member(), wrap((req, res) => {
    res.json({ activity: q.all('SELECT id, actor, action, target, detail, at FROM activity WHERE workspace_id = ? ORDER BY id DESC LIMIT 150', ctxOf(req).workspaceId) });
  }));
  r.get('/notifications', ...member(), wrap((req, res) => {
    const { workspaceId } = ctxOf(req);
    res.json({ off: offList(),
      notifications: q.all('SELECT id, level, title, body, link, read_at AS readAt, created_at AS createdAt FROM notifications WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 50', workspaceId),
      unread: q.get<any>('SELECT COUNT(*) n FROM notifications WHERE workspace_id = ? AND read_at IS NULL', workspaceId).n,
    });
  }));
  r.post('/notifications/read', ...member(), wrap((req, res) => {
    q.run('UPDATE notifications SET read_at = ? WHERE workspace_id = ? AND read_at IS NULL', now(), ctxOf(req).workspaceId);
    res.json({ ok: true });
  }));
  r.get('/analytics', ...member(), wrap((req, res) => {
    const { workspaceId } = ctxOf(req);
    const days = Math.min(365, Math.max(1, Number(req.query.days) || 30));
    const since = new Date(Date.now() - days * 86400_000).toISOString();
    res.json({
      days,
      byPlatform: q.all(
        `SELECT a.platform, COUNT(*) posts, SUM(COALESCE(t.likes,0)) likes, SUM(COALESCE(t.comments,0)) comments, SUM(COALESCE(t.shares,0)) shares
         FROM post_targets t JOIN social_accounts a ON a.id = t.account_id WHERE t.workspace_id = ? AND t.status = 'PUBLISHED' AND t.published_at >= ? GROUP BY a.platform`,
        workspaceId,
        since
      ),
      byDay: q.all("SELECT substr(published_at,1,10) day, COUNT(*) n FROM post_targets WHERE workspace_id = ? AND status = 'PUBLISHED' AND published_at >= ? GROUP BY day ORDER BY day", workspaceId, since),
      top: q.all(
        `SELECT p.id, p.caption, a.platform, t.external_url url, COALESCE(t.likes,0)+COALESCE(t.comments,0)*2+COALESCE(t.shares,0)*3 score, t.likes, t.comments, t.shares
         FROM post_targets t JOIN posts p ON p.id = t.post_id JOIN social_accounts a ON a.id = t.account_id
         WHERE t.workspace_id = ? AND t.status = 'PUBLISHED' AND t.published_at >= ? ORDER BY score DESC LIMIT 10`,
        workspaceId,
        since
      ),
      failed: q.get<any>("SELECT COUNT(*) n FROM post_targets WHERE workspace_id = ? AND status = 'FAILED'", workspaceId).n,
      waiting: q.get<any>("SELECT COUNT(*) n FROM post_targets WHERE workspace_id = ? AND status = 'NEEDS_USER'", workspaceId).n,
    });
  }));

  // ---------------------------------------------------------------- Super Admin (the platform)
  r.get('/admin/overview', ...superAdminOnly, wrap((_req, res) => {
    res.json({
      workspaces: q.all(
        `SELECT w.id, w.name, w.plan_id plan, w.status, w.created_at createdAt,
          (SELECT COUNT(*) FROM memberships m WHERE m.workspace_id = w.id) users,
          (SELECT COUNT(*) FROM social_accounts a WHERE a.workspace_id = w.id) accounts,
          (SELECT COALESCE(SUM(count),0) FROM usage u WHERE u.workspace_id = w.id AND u.month = ? AND u.metric = 'posts') postsThisMonth
         FROM workspaces w ORDER BY w.created_at`,
        month()
      ),
      plans: q.all('SELECT * FROM plans ORDER BY price_monthly'),
      workers: q.all('SELECT * FROM worker_heartbeats ORDER BY seen_at DESC LIMIT 10'),
      queue: q.all('SELECT status, COUNT(*) n FROM jobs GROUP BY status'),
    });
  }));
  r.post('/admin/workspaces', ...superAdminOnly, wrap((req, res) => {
    const u = (req as any).user;
    const name = s(req.body?.name, 80);
    const plan = s(req.body?.plan, 20) || 'starter';
    const ownerEmail = s(req.body?.ownerEmail, 200).toLowerCase();
    if (!name || !q.get('SELECT 1 FROM plans WHERE id = ?', plan)) throw bad('Write a name and choose a plan.');
    const id = newId('ws');
    const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}-${id.slice(-4)}`;
    q.run('INSERT INTO workspaces (id,name,slug,plan_id,created_at) VALUES (?,?,?,?,?)', id, name, slug, plan, now());
    if (ownerEmail) q.run('INSERT INTO invites (id,workspace_id,email,role,created_by,created_at) VALUES (?,?,?,?,?,?)', newId('inv'), id, ownerEmail, 'OWNER', u.id, now());
    log({ workspaceId: id, userId: u.id, actor: u.email, action: 'workspace.created', detail: { plan, ownerEmail } });
    res.json({ id });
  }));
  r.patch('/admin/workspaces/:id', ...superAdminOnly, wrap((req, res) => {
    const u = (req as any).user;
    const w = workspace(String(req.params.id));
    if (!w) throw bad('Not found.', 404);
    if (req.body?.plan && q.get('SELECT 1 FROM plans WHERE id = ?', s(req.body.plan, 20))) q.run('UPDATE workspaces SET plan_id = ? WHERE id = ?', s(req.body.plan, 20), w.id);
    if (['ACTIVE', 'SUSPENDED'].includes(req.body?.status)) q.run('UPDATE workspaces SET status = ? WHERE id = ?', req.body.status, w.id);
    log({ workspaceId: w.id, userId: u.id, actor: u.email, action: 'workspace.admin_change', detail: req.body });
    res.json({ ok: true });
  }));

  return r;
}
