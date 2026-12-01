// Publishing to each platform. Only official APIs post automatically. Platforms whose official API
// is not connected yet (or forbid automation of their website) use ASSISTED mode: the job pauses, the
// owner gets a notification with the ready post (media + caption + link to the app) and posts it
// himself, or with Claude in his own Chrome with him present; then he marks it done.
// Sessions or passwords of social websites are never stored on the server.
import { env } from './env';
import { NeedsUser, Permanent } from './queue';
import type { Media } from './media';
import { mediaUrl } from './media';
import { publishUploadPost } from './uploadpost';

export type Platform = 'FACEBOOK' | 'INSTAGRAM' | 'YOUTUBE' | 'TIKTOK' | 'THREADS' | 'X' | 'PINTEREST' | 'LINKEDIN' | 'SNAPCHAT' | 'WHATSAPP_CHANNEL';

/** What each platform supports here today, shown in the app as it is (nothing claimed that is not done) */
export const PLATFORMS: Record<Platform, { name: string; api: 'READY' | 'PLANNED' | 'BLOCKED'; apiNote: string; home: string }> = {
  FACEBOOK: { name: 'Facebook Page', api: 'READY', apiNote: 'Official Graph API (Page token).', home: 'https://www.facebook.com/' },
  INSTAGRAM: { name: 'Instagram', api: 'READY', apiNote: 'Official Instagram API with Instagram Login (Professional account; no Facebook Page needed), or through the Facebook Page.', home: 'https://www.instagram.com/' },
  YOUTUBE: { name: 'YouTube', api: 'READY', apiNote: 'Automatic through Upload-Post (connect it there with Google). Otherwise assisted.', home: 'https://studio.youtube.com/' },
  TIKTOK: { name: 'TikTok', api: 'READY', apiNote: 'Automatic through Upload-Post (paid Upload-Post plan; connect it there with TikTok). Otherwise assisted.', home: 'https://www.tiktok.com/tiktokstudio/upload' },
  THREADS: { name: 'Threads', api: 'READY', apiNote: 'Automatic through Upload-Post. Otherwise assisted.', home: 'https://www.threads.net/' },
  X: { name: 'X (Twitter)', api: 'READY', apiNote: 'Automatic through Upload-Post. Otherwise assisted.', home: 'https://x.com/compose/post' },
  PINTEREST: { name: 'Pinterest', api: 'PLANNED', apiNote: 'Official Pinterest API needs app approval (phase 3). Assisted.', home: 'https://www.pinterest.com/pin-creation-tool/' },
  LINKEDIN: { name: 'LinkedIn', api: 'READY', apiNote: 'Automatic through Upload-Post. Otherwise assisted.', home: 'https://www.linkedin.com/' },
  SNAPCHAT: { name: 'Snapchat', api: 'BLOCKED', apiNote: 'No public posting API. Assisted.', home: 'https://my.snapchat.com/' },
  WHATSAPP_CHANNEL: { name: 'WhatsApp Channel', api: 'BLOCKED', apiNote: 'No public posting API for Channels. Assisted.', home: 'https://web.whatsapp.com/' },
};

export type Account = { id: string; platform: Platform; mode: 'API' | 'ASSISTED'; external_id: string | null; name: string };
/** Meta: Page token. Instagram Login: the Instagram user token (igToken, refreshed every few days; igTokenAt
 *  = when it was made). Upload-Post: the owner's API key and profile name (see uploadpost.ts) */
export type Secret = { pageToken?: string; pageId?: string; igUserId?: string; igToken?: string; igTokenAt?: string; upKey?: string; upUser?: string };
export type PublishInput = { caption: string; link: string | null; media: Media[]; requestId?: string };
export type PublishResult = { externalId: string; url: string | null };

// ------------------------------------------------------------------ Meta Graph API
const GRAPH = () => `https://graph.facebook.com/${env.graphVersion}`;
/** Instagram API with Instagram Login: same calls, own host, works without a Facebook Page */
const IG_GRAPH = () => `https://graph.instagram.com/${env.graphVersion}`;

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
    const msg = `${e.message || `HTTP ${r.status}`}${e.code ? ` (code ${e.code})` : ''}`;
    // 190: token expired / revoked, 102: session: a person must connect again
    if (e.code === 190 || e.code === 102 || e.error_subcode === 463 || e.error_subcode === 467) throw new NeedsUser(`${base.includes('instagram') ? 'Instagram' : 'Facebook'} login expired: connect the account again. ${msg}`);
    // 10, 200-299: permission missing; 100: bad parameter: retrying will not help
    if (e.code === 10 || (e.code >= 200 && e.code < 300) || e.code === 100) throw new Permanent(msg);
    throw new Error(msg); // rate limits (4, 17, 32, 613) and temporary errors: retried
  }
  return j;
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
};

async function publishFacebook(acc: Account, s: Secret, input: PublishInput): Promise<PublishResult> {
  const page = acc.external_id!;
  const token = s.pageToken!;
  const video = input.media.find((m) => m.kind === 'VIDEO');
  const images = input.media.filter((m) => m.kind === 'IMAGE').slice(0, 10);
  const text = input.link && !input.caption.includes(input.link) ? `${input.caption}\n\n${input.link}` : input.caption;
  if (video) {
    const r = await graph(`${page}/videos`, { file_url: mediaUrl(video), description: text, access_token: token });
    return { externalId: String(r.id), url: `https://www.facebook.com/${page}/videos/${r.id}` };
  }
  if (images.length) {
    const ids: string[] = [];
    for (const m of images) ids.push(String((await graph(`${page}/photos`, { url: mediaUrl(m), published: 'false', access_token: token })).id));
    const params: Record<string, string> = { message: text, access_token: token };
    ids.forEach((id, i) => (params[`attached_media[${i}]`] = JSON.stringify({ media_fbid: id })));
    const r = await graph(`${page}/feed`, params);
    return { externalId: String(r.id), url: `https://www.facebook.com/${r.id}` };
  }
  const r = await graph(`${page}/feed`, { message: input.caption, ...(input.link ? { link: input.link } : {}), access_token: token });
  return { externalId: String(r.id), url: `https://www.facebook.com/${r.id}` };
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
  const r = await call(`${ig}/media_publish`, { creation_id: creation, access_token: token });
  const link = await call(String(r.id), { fields: 'permalink', access_token: token }, 'GET').catch(() => ({}));
  return { externalId: String(r.id), url: (link as any).permalink || null };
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
  if (!secret?.pageToken) throw new NeedsUser('The account has no valid connection: connect it again.');
  if (acc.platform === 'FACEBOOK') return publishFacebook(acc, secret, input);
  if (acc.platform === 'INSTAGRAM') return publishInstagram(acc, secret, input);
  throw new Permanent(`${acc.platform}: automatic publishing is not available yet.`);
}

/** Likes, comments, shares of a published post (official APIs only) */
export async function stats(acc: Account, secret: Secret | null, externalId: string) {
  if (acc.mode !== 'API') return null;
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
