// Publishing to each platform. Only official APIs post automatically. Platforms whose official API
// is not connected yet (or forbid automation of their website) use ASSISTED mode: the job pauses, the
// owner gets a notification with the ready post (media + caption + link to the app) and posts it
// himself, or with Claude in his own Chrome with him present; then he marks it done.
// Sessions or passwords of social websites are never stored on the server.
import { env } from './env';
import { NeedsUser, Permanent, noAnswer } from './queue';
import type { Media } from './media';
import { mediaUrl } from './media';
import { publishUploadPost } from './uploadpost';
import { publishPinterest, pinStats, type PinSecret } from './pinterest';

export type Platform = 'FACEBOOK' | 'INSTAGRAM' | 'YOUTUBE' | 'TIKTOK' | 'THREADS' | 'X' | 'PINTEREST' | 'LINKEDIN' | 'SNAPCHAT' | 'WHATSAPP_CHANNEL';

/** What each platform supports here today, shown in the app as it is (nothing claimed that is not done) */
export const PLATFORMS: Record<Platform, { name: string; api: 'READY' | 'PLANNED' | 'BLOCKED'; apiNote: string; home: string }> = {
  FACEBOOK: { name: 'Facebook Page', api: 'READY', apiNote: 'Official Graph API (Page token).', home: 'https://www.facebook.com/' },
  INSTAGRAM: { name: 'Instagram', api: 'READY', apiNote: 'Official Instagram API with Instagram Login (Professional account; no Facebook Page needed), or through the Facebook Page.', home: 'https://www.instagram.com/' },
  YOUTUBE: { name: 'YouTube', api: 'READY', apiNote: 'Automatic through Upload-Post (connect it there with Google). Otherwise assisted.', home: 'https://studio.youtube.com/' },
  TIKTOK: { name: 'TikTok', api: 'READY', apiNote: 'Automatic through Upload-Post (paid Upload-Post plan; connect it there with TikTok). Otherwise assisted.', home: 'https://www.tiktok.com/tiktokstudio/upload' },
  THREADS: { name: 'Threads', api: 'READY', apiNote: 'Official Threads API (free, no monthly limit): "Threads (direct)". Or through Upload-Post. Otherwise assisted.', home: 'https://www.threads.net/' },
  X: { name: 'X (Twitter)', api: 'READY', apiNote: 'Automatic through Upload-Post. Otherwise assisted.', home: 'https://x.com/compose/post' },
  PINTEREST: { name: 'Pinterest', api: 'READY', apiNote: 'Official Pinterest API (free): "Pinterest (direct)" with your own Pinterest app (it needs Pinterest\'s Standard access to post publicly). Otherwise assisted.', home: 'https://www.pinterest.com/pin-creation-tool/' },
  LINKEDIN: { name: 'LinkedIn', api: 'READY', apiNote: 'Automatic through Upload-Post. Otherwise assisted.', home: 'https://www.linkedin.com/' },
  SNAPCHAT: { name: 'Snapchat', api: 'BLOCKED', apiNote: 'No public posting API. Assisted.', home: 'https://my.snapchat.com/' },
  WHATSAPP_CHANNEL: { name: 'WhatsApp Channel', api: 'BLOCKED', apiNote: 'No public posting API for Channels. Assisted.', home: 'https://web.whatsapp.com/' },
};

export type Account = { id: string; platform: Platform; mode: 'API' | 'ASSISTED'; external_id: string | null; name: string };
/** Meta: Page token. Instagram Login: the Instagram user token (igToken, refreshed every few days; igTokenAt
 *  = when it was made). Threads: the Threads user token (thToken, 60 days, renewed weekly). Upload-Post: the
 *  owner's API key and profile name (see uploadpost.ts) */
export type Secret = { pageToken?: string; pageId?: string; igUserId?: string; igToken?: string; igTokenAt?: string; thToken?: string; thUserId?: string; thTokenAt?: string; upKey?: string; upUser?: string } & Partial<PinSecret>;
/** since: when this post was made in the app; taken: is that post on the platform already another post of the
 *  app. Both are for the look "is it up already?" (see once) */
export type PublishInput = { caption: string; link: string | null; media: Media[]; requestId?: string; since?: string; taken?: (externalId: string) => boolean };
export type PublishResult = { externalId: string; url: string | null };

// ------------------------------------------------------------------ Meta Graph API
// META_GRAPH_BASE only for the test script's stand-in server
const host = (h: string) => (process.env.META_GRAPH_BASE || `https://${h}`).replace(/\/+$/, '');
const GRAPH = () => `${host('graph.facebook.com')}/${env.graphVersion}`;
/** Instagram API with Instagram Login: same calls, own host, works without a Facebook Page */
const IG_GRAPH = () => `${host('graph.instagram.com')}/${env.graphVersion}`;
/** Threads API: Meta's own host and version line */
const TH_GRAPH = `${host('graph.threads.net')}/v1.0`;

async function graph(pathname: string, params: Record<string, string>, method: 'GET' | 'POST' | 'DELETE' = 'POST', base = GRAPH()) {
  const body = new URLSearchParams(params);
  const r = await fetch(`${base}/${pathname}${method === 'POST' ? '' : `?${body}`}`, {
    method,
    ...(method === 'POST' ? { body } : {}),
    signal: AbortSignal.timeout(120_000),
  });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok || j.error) {
    const e = j.error || {};
    const msg = `${e.message || `HTTP ${r.status}`}${e.code ? ` (code ${e.code}${e.error_subcode ? `/${e.error_subcode}` : ''})` : ''}`;
    // 190: token expired / revoked, 102: session: a person must connect again
    if (e.code === 190 || e.code === 102 || e.error_subcode === 463 || e.error_subcode === 467) throw new NeedsUser(`${base.includes('threads') ? 'Threads' : base.includes('instagram') ? 'Instagram' : 'Facebook'} login expired: connect the account again. ${msg}`);
    // 10, 200-299: permission missing; 100: bad parameter: retrying will not help
    if (e.code === 10 || (e.code >= 200 && e.code < 300) || e.code === 100) throw new Permanent(msg);
    // rate limits (4, 17, 32, 613) and temporary errors (1, 2, 5xx): retried
    throw Object.assign(new Error(msg), { sub: Number(e.error_subcode) || 0, temporary: [1, 2, 4, 17, 32, 613].includes(e.code) || r.status >= 500 });
  }
  return j;
}

// ------------------------------------------------------------------ the same post never twice
/** Instagram's brake on an account that posts a lot ("suspected to be spam", error 4). Seen 20-24 December
 *  2026: the answer is this error, and the post is up all the same. */
const HELD_BACK = 2207051;
const LOOKS = (process.env.META_GRAPH_BASE ? [10, 10] : [4000, 8000, 15000]); // waits before each look
const plain = (t: unknown) => String(t ?? '').normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, 200);

/** This very post on the account (same text, put there since the post was made in the app), or null. `page`
 *  asks for the newest posts; `text` and `at` name the fields with the text and the time. */
async function findUp(page: (after: string) => Promise<any>, text: string, at: string, wanted: string, input: PublishInput, url: (m: any) => string | null): Promise<PublishResult | null> {
  const want = plain(wanted);
  const from = Date.parse(input.since || '') - 60_000;
  if (!want || !Number.isFinite(from)) return null;
  let after = '';
  for (let i = 0; i < 4; i++) {
    const r = await page(after);
    const rows: any[] = Array.isArray(r.data) ? r.data : [];
    const m = rows.find((x) => Date.parse(x[at]) >= from && plain(x[text]) === want && !input.taken?.(String(x.id)));
    if (m) return { externalId: String(m.id), url: url(m) };
    after = r.paging?.next ? String(r.paging?.cursors?.after || '') : '';
    if (!after || !rows.length || Date.parse(rows[rows.length - 1][at]) < from) break;
  }
  return null;
}

/** Puts a post up exactly once. An error, or no answer at all, does not prove that the post is not there. So
 *  the account itself is looked at first (an earlier try may have worked) and again after an error; only a
 *  post that is really missing is tried another time. */
async function once(name: string, find: () => Promise<PublishResult | null>, prepare: () => Promise<() => Promise<PublishResult>>): Promise<PublishResult> {
  const before = await find().catch((e) => {
    if (noAnswer(e)) throw e; // nothing was sent yet: later
    return null; // the list may not be read with this login: post as before
  });
  if (before) return before;
  const send = await prepare();
  try {
    return await send();
  } catch (e: any) {
    if (e instanceof NeedsUser || e instanceof Permanent) throw e;
    for (const ms of LOOKS) {
      await new Promise((r) => setTimeout(r, ms));
      const up = await find().catch(() => null);
      if (up) {
        console.warn(`[marketing] ${name} answered "${e?.message}", but the post is up: not sent again`);
        return up;
      }
    }
    if (e?.sub === HELD_BACK) throw new Permanent(`${name} is holding back this account's posts for now (its spam check) and this one is not on the account. It is not tried again by itself, because more tries make it worse. Post less often, or press "Retry" tomorrow. ${e.message}`);
    throw e;
  }
}

export const meta = {
  graph,
  /** Who the token belongs to, for the "Check" button */
  async checkPage(pageId: string, token: string) {
    const p = await graph(pageId, { fields: 'name,instagram_business_account{id,username}', access_token: token }, 'GET');
    return { name: String(p.name || ''), ig: p.instagram_business_account ? { id: String(p.instagram_business_account.id), username: String(p.instagram_business_account.username || '') } : null };
  },
  /** Instagram Login token: whose account it is (Professional accounts only) */
  async checkInstagram(token: string) {
    const me = await graph('me', { fields: 'user_id,username,account_type,name', access_token: token }, 'GET', IG_GRAPH());
    return { id: String(me.user_id || me.id), username: String(me.username || ''), type: String(me.account_type || ''), name: String(me.name || '') };
  },
  /** Unified-login (system-user) token on the Facebook host: the Instagram account by its ID */
  async checkInstagramById(igId: string, token: string) {
    const me = await graph(igId, { fields: 'id,username,name', access_token: token }, 'GET');
    return { id: String(me.id), username: String(me.username || ''), type: 'BUSINESS', name: String(me.name || '') };
  },
  /** A fresh 60-day token for one that is at least a day old and still valid */
  async refreshInstagram(token: string) {
    const r = await fetch(`https://graph.instagram.com/refresh_access_token?${new URLSearchParams({ grant_type: 'ig_refresh_token', access_token: token })}`, { signal: AbortSignal.timeout(30_000) });
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok || !j.access_token) throw new Error(j.error?.message || `HTTP ${r.status}`);
    return { token: String(j.access_token), expiresIn: Number(j.expires_in) || 0 };
  },
  /** Threads token: whose profile it is */
  async checkThreads(token: string) {
    const me = await graph('me', { fields: 'id,username,name', access_token: token }, 'GET', TH_GRAPH);
    return { id: String(me.id), username: String(me.username || ''), name: String(me.name || '') };
  },
  /** A fresh 60-day Threads token for one that is at least a day old and still valid */
  async refreshThreads(token: string) {
    const r = await fetch(`https://graph.threads.net/refresh_access_token?${new URLSearchParams({ grant_type: 'th_refresh_token', access_token: token })}`, { signal: AbortSignal.timeout(30_000) });
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok || !j.access_token) throw new Error(j.error?.message || `HTTP ${r.status}`);
    return { token: String(j.access_token), expiresIn: Number(j.expires_in) || 0 };
  },
};

/** Threads takes 500 characters and one topic tag: the first hashtag stays, the others go, the
 *  product link (the last link in the text) is always kept at the end */
export function threadsText(caption: string, link: string | null) {
  let t = link && !caption.includes(link) ? `${caption}\n\n${link}` : caption;
  let first = true;
  t = t
    .replace(/(^|[ \t])#[\p{L}\p{N}_]+/gu, (m) => (first ? ((first = false), m) : ''))
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  const MAX = 490; // a little under 500: some emoji count double
  if (t.length <= MAX) return t;
  const urls = t.match(/https?:\/\/\S+/g) || [];
  const url = urls[urls.length - 1] || '';
  const tail = url ? `\n\n🛒 ${url}` : '';
  const body = url ? t.slice(0, t.lastIndexOf(url)).replace(/[🛒\s]+$/u, '') : t;
  return `${[...body].slice(0, MAX - tail.length - 1).join('').trimEnd()}…${tail}`;
}

async function publishThreads(acc: Account, s: Secret, input: PublishInput): Promise<PublishResult> {
  const uid = s.thUserId || acc.external_id;
  const token = s.thToken!;
  if (!uid) throw new NeedsUser('Threads is not connected: paste the Threads token again.');
  const call = (p: string, params: Record<string, string>, m: 'GET' | 'POST' = 'POST') => graph(p, params, m, TH_GRAPH);
  const wait = async (id: string) => {
    // Meta asks for a short pause before publishing; the status says when the file is ready
    for (let i = 0; i < 40; i++) {
      const st = await call(id, { fields: 'status,error_message', access_token: token }, 'GET');
      if (st.status === 'FINISHED' || st.status === 'PUBLISHED') return;
      if (st.status === 'ERROR' || st.status === 'EXPIRED') throw new Permanent(`Threads could not use the file: ${st.error_message || st.status}`);
      await new Promise((r) => setTimeout(r, 5000));
    }
    throw new Error('Threads is still processing the file; will try again.');
  };
  const text = threadsText(input.caption, input.link);
  const video = input.media.find((m) => m.kind === 'VIDEO');
  const images = input.media.filter((m) => m.kind === 'IMAGE').slice(0, 10);
  const find = () => findUp((after) => call(`${uid}/threads`, { fields: 'id,text,timestamp,permalink', limit: '25', ...(after ? { after } : {}), access_token: token }, 'GET'), 'text', 'timestamp', text, input, (m) => m.permalink || null);
  return once('Threads', find, async () => {
    let creation: string;
    if (video) {
      creation = String((await call(`${uid}/threads`, { media_type: 'VIDEO', video_url: mediaUrl(video), text, access_token: token })).id);
    } else if (images.length === 1) {
      creation = String((await call(`${uid}/threads`, { media_type: 'IMAGE', image_url: mediaUrl(images[0]), text, access_token: token })).id);
    } else if (images.length > 1) {
      const children: string[] = [];
      for (const m of images) children.push(String((await call(`${uid}/threads`, { media_type: 'IMAGE', image_url: mediaUrl(m), is_carousel_item: 'true', access_token: token })).id));
      for (const c of children) await wait(c);
      creation = String((await call(`${uid}/threads`, { media_type: 'CAROUSEL', children: children.join(','), text, access_token: token })).id);
    } else {
      creation = String((await call(`${uid}/threads`, { media_type: 'TEXT', text, access_token: token })).id);
    }
    await wait(creation);
    return async () => {
      const r = await call(`${uid}/threads_publish`, { creation_id: creation, access_token: token });
      const link = await call(String(r.id), { fields: 'permalink', access_token: token }, 'GET').catch(() => ({}));
      return { externalId: String(r.id), url: (link as any).permalink || null };
    };
  });
}

async function publishFacebook(acc: Account, s: Secret, input: PublishInput): Promise<PublishResult> {
  const page = acc.external_id!;
  const token = s.pageToken!;
  const video = input.media.find((m) => m.kind === 'VIDEO');
  const images = input.media.filter((m) => m.kind === 'IMAGE').slice(0, 10);
  const text = input.link && !input.caption.includes(input.link) ? `${input.caption}\n\n${input.link}` : input.caption;
  const list = (edge: string, fields: string) => (after: string) => graph(`${page}/${edge}`, { fields, limit: '25', ...(after ? { after } : {}), access_token: token }, 'GET');
  if (video) {
    const url = (id: string) => `https://www.facebook.com/${page}/videos/${id}`;
    return once('Facebook', () => findUp(list('videos', 'id,description,created_time'), 'description', 'created_time', text, input, (m) => url(m.id)), async () => async () => {
      const r = await graph(`${page}/videos`, { file_url: mediaUrl(video), description: text, access_token: token });
      return { externalId: String(r.id), url: url(String(r.id)) };
    });
  }
  const message = images.length ? text : input.caption;
  return once('Facebook', () => findUp(list('published_posts', 'id,message,created_time'), 'message', 'created_time', message, input, (m) => `https://www.facebook.com/${m.id}`), async () => {
    const params: Record<string, string> = { message, access_token: token };
    if (!images.length && input.link) params.link = input.link;
    for (const [i, m] of images.entries()) params[`attached_media[${i}]`] = JSON.stringify({ media_fbid: String((await graph(`${page}/photos`, { url: mediaUrl(m), published: 'false', access_token: token })).id) });
    return async () => {
      const r = await graph(`${page}/feed`, params);
      return { externalId: String(r.id), url: `https://www.facebook.com/${r.id}` };
    };
  });
}

async function waitContainer(id: string, token: string, base: string) {
  for (let i = 0; i < 40; i++) {
    const s = await graph(id, { fields: 'status_code,status', access_token: token }, 'GET', base);
    if (s.status_code === 'FINISHED') return;
    if (s.status_code === 'ERROR' || s.status_code === 'EXPIRED') throw new Permanent(`Instagram could not use the file: ${s.status || s.status_code}`);
    await new Promise((r) => setTimeout(r, 5000));
  }
  throw new Error('Instagram is still processing the file; will try again.');
}

async function publishInstagram(acc: Account, s: Secret, input: PublishInput): Promise<PublishResult> {
  const ig = s.igUserId || acc.external_id;
  // Instagram Login token (no Facebook Page) or the Facebook Page's token: the calls are the same
  const direct = !!s.igToken;
  const token = direct ? s.igToken! : s.pageToken!;
  const base = direct ? IG_GRAPH() : GRAPH();
  const call = (p: string, params: Record<string, string>, m: 'GET' | 'POST' = 'POST') => graph(p, params, m, base);
  if (!ig) throw new NeedsUser('Instagram is not linked to the Facebook Page yet.');
  // Instagram shows no clickable links in captions: the link goes in as text
  const caption = (input.link && !input.caption.includes(input.link) ? `${input.caption}\n\n${input.link}` : input.caption).slice(0, 2200);
  const video = input.media.find((m) => m.kind === 'VIDEO');
  const images = input.media.filter((m) => m.kind === 'IMAGE').slice(0, 10);
  const find = () => findUp((after) => call(`${ig}/media`, { fields: 'id,caption,timestamp,permalink', limit: '25', ...(after ? { after } : {}), access_token: token }, 'GET'), 'caption', 'timestamp', caption, input, (m) => m.permalink || null);
  return once('Instagram', find, async () => {
    let creation: string;
    if (video) {
      creation = String((await call(`${ig}/media`, { media_type: 'REELS', video_url: mediaUrl(video), caption, share_to_feed: 'true', access_token: token })).id);
      await waitContainer(creation, token, base);
    } else if (images.length === 1) {
      creation = String((await call(`${ig}/media`, { image_url: mediaUrl(images[0]), caption, access_token: token })).id);
      await waitContainer(creation, token, base);
    } else if (images.length > 1) {
      const children: string[] = [];
      for (const m of images) children.push(String((await call(`${ig}/media`, { image_url: mediaUrl(m), is_carousel_item: 'true', access_token: token })).id));
      for (const c of children) await waitContainer(c, token, base);
      creation = String((await call(`${ig}/media`, { media_type: 'CAROUSEL', children: children.join(','), caption, access_token: token })).id);
      await waitContainer(creation, token, base);
    } else {
      throw new Permanent('Instagram needs at least one picture or a video.');
    }
    return async () => {
      const r = await call(`${ig}/media_publish`, { creation_id: creation, access_token: token });
      const link = await call(String(r.id), { fields: 'permalink', access_token: token }, 'GET').catch(() => ({}));
      return { externalId: String(r.id), url: (link as any).permalink || null };
    };
  });
}

export async function publish(acc: Account, secret: Secret | null, input: PublishInput): Promise<PublishResult> {
  if (acc.mode === 'ASSISTED') {
    throw new NeedsUser(`${PLATFORMS[acc.platform].name}: post this one yourself (assisted). Open it in the app, download the media, copy the caption, then press "Posted".`);
  }
  if (secret?.upKey && secret.upUser) {
    if (!input.requestId) throw new Permanent('Missing request id.');
    return publishUploadPost(acc.platform, PLATFORMS[acc.platform].name, { upKey: secret.upKey, upUser: secret.upUser }, { ...input, requestId: input.requestId });
  }
  if (acc.platform === 'INSTAGRAM' && secret?.igToken) return publishInstagram(acc, secret, input);
  if (acc.platform === 'THREADS' && secret?.thToken) return publishThreads(acc, secret, input);
  if (acc.platform === 'PINTEREST' && secret?.pinToken) return publishPinterest(secret as PinSecret, input);
  if (!secret?.pageToken) throw new NeedsUser('The account has no valid connection: connect it again.');
  if (acc.platform === 'FACEBOOK') return publishFacebook(acc, secret, input);
  if (acc.platform === 'INSTAGRAM') return publishInstagram(acc, secret, input);
  throw new Permanent(`${acc.platform}: automatic publishing is not available yet.`);
}

/** Likes, comments, shares of a published post (official APIs only) */
export async function stats(acc: Account, secret: Secret | null, externalId: string) {
  if (acc.mode !== 'API') return null;
  if (acc.platform === 'PINTEREST' && secret?.pinToken) return pinStats(secret as PinSecret, externalId);
  if (acc.platform === 'THREADS' && secret?.thToken) {
    // needs the threads_manage_insights permission; without it there are simply no numbers
    try {
      const r = await graph(`${externalId}/insights`, { metric: 'likes,replies,reposts,views', access_token: secret.thToken }, 'GET', TH_GRAPH);
      const v = (n: string) => Number((r.data || []).find((d: any) => d.name === n)?.values?.[0]?.value ?? 0);
      return { likes: v('likes'), comments: v('replies'), shares: v('reposts'), views: v('views') };
    } catch {
      return null;
    }
  }
  if (acc.platform === 'INSTAGRAM' && secret?.igToken) {
    const r = await graph(externalId, { fields: 'like_count,comments_count', access_token: secret.igToken }, 'GET', IG_GRAPH());
    return { likes: r.like_count ?? 0, comments: r.comments_count ?? 0, shares: null, views: null };
  }
  if (!secret?.pageToken) return null;
  const token = secret.pageToken;
  if (acc.platform === 'FACEBOOK') {
    const r = await graph(externalId, { fields: 'reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0),shares', access_token: token }, 'GET');
    return { likes: r.reactions?.summary?.total_count ?? 0, comments: r.comments?.summary?.total_count ?? 0, shares: r.shares?.count ?? 0, views: null };
  }
  if (acc.platform === 'INSTAGRAM') {
    const r = await graph(externalId, { fields: 'like_count,comments_count', access_token: token }, 'GET');
    return { likes: r.like_count ?? 0, comments: r.comments_count ?? 0, shares: null, views: null };
  }
  return null;
}
