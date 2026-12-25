// Upload-Post (https://docs.upload-post.com): an approved posting service that already has the official
// TikTok, YouTube, Instagram, Threads, X and LinkedIn app approvals. The owner connects each account
// on Upload-Post's own page with that platform's "Login with ..." (OAuth); passwords stay with the
// platforms. This app keeps only the owner's Upload-Post API key (encrypted) and the profile name.
//
// No post is ever sent twice: every publish carries a request_id (also the Idempotency-Key) that is
// saved before sending; a later try first asks Upload-Post for that request's status.
import { NeedsUser, Permanent } from './queue';
import type { Media } from './media';
import { mediaUrl } from './media';

// UPLOADPOST_BASE only for the test script's stand-in server
const BASE = (process.env.UPLOADPOST_BASE || 'https://api.upload-post.com').replace(/\/+$/, '');

/** This app's platform → Upload-Post's platform name (only the ones posted through Upload-Post) */
export const UP_PLATFORM: Record<string, string> = {
  TIKTOK: 'tiktok',
  YOUTUBE: 'youtube',
  INSTAGRAM: 'instagram',
  THREADS: 'threads',
  X: 'x',
  LINKEDIN: 'linkedin',
};
export const FROM_UP: Record<string, string> = Object.fromEntries(Object.entries(UP_PLATFORM).map(([k, v]) => [v, k]));

class UpError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function call(key: string, path: string, o: { method?: string; json?: unknown; form?: FormData; headers?: Record<string, string>; timeout?: number } = {}) {
  const headers: Record<string, string> = { Authorization: `Apikey ${key}`, ...(o.headers || {}) };
  let body: BodyInit | undefined;
  if (o.json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(o.json);
  } else if (o.form) body = o.form;
  const r = await fetch(`${BASE}${path}`, { method: o.method || (body ? 'POST' : 'GET'), headers, body, signal: AbortSignal.timeout(o.timeout || 60_000) });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok || j.success === false) throw new UpError(String(j.message || j.error || `Upload-Post HTTP ${r.status}`), r.status);
  return j;
}

/** Login / limit problems need the owner; bad input will not get better by retrying */
function classify(e: any, platformName: string): never {
  const msg = `${platformName} (Upload-Post): ${e?.message || e}`;
  if (e instanceof UpError) {
    const said = e.message.toLowerCase();
    if (e.status === 403 && said.includes('plan') && said.includes('limit')) throw new NeedsUser(msg); // what the plan allows: the key is fine
    if (e.status === 401 || e.status === 403) throw new NeedsUser(`${msg}. Check the Upload-Post API key in Accounts.`);
    if (e.status === 429) throw new NeedsUser(`${msg}. The Upload-Post plan's monthly limit is reached.`);
    if (e.status === 400 || e.status === 404) throw new Permanent(msg);
  }
  if (/reauth|expired|token|unauthori[sz]ed|login|not connected|not configured|disconnected/i.test(String(e?.message))) throw new NeedsUser(`${msg}. Connect the account again on Upload-Post (Accounts → Upload-Post → Connect accounts).`);
  throw new Error(msg); // temporary: retried
}

export const uploadPost = {
  /** The key works (lists the profiles) */
  async check(key: string) {
    const r = await call(key, '/api/uploadposts/users');
    return { plan: String(r.plan || ''), profiles: Array.isArray(r.profiles) ? r.profiles.length : 0, limit: r.limit ?? null };
  },
  /** Makes the profile when it is not there yet */
  async ensureProfile(key: string, username: string, displayName: string) {
    try {
      await call(key, `/api/uploadposts/users/${encodeURIComponent(username)}`);
    } catch (e: any) {
      if (!(e instanceof UpError) || e.status !== 404) throw e;
      await call(key, '/api/uploadposts/users', { json: { username, display_name: displayName } });
    }
  },
  /** The page where the owner links TikTok, YouTube... with each platform's own login (valid 48 h) */
  async connectUrl(key: string, username: string, redirectUrl: string) {
    const r = await call(key, '/api/uploadposts/users/generate-jwt', {
      json: { username, redirect_url: redirectUrl, redirect_button_text: 'Back to AI Marketing', platforms: ['tiktok', 'youtube', 'instagram', 'threads', 'x', 'linkedin'] },
    });
    return String(r.access_url || '');
  },
  /** Accounts linked to the profile: platform → { handle, name, reauth } */
  async linked(key: string, username: string) {
    const r = await call(key, `/api/uploadposts/users/${encodeURIComponent(username)}`);
    const p = r.profile || r;
    const out: { platform: string; handle: string; name: string; reauth: boolean }[] = [];
    for (const [up, a] of Object.entries<any>(p.social_accounts || {})) {
      const platform = FROM_UP[up];
      if (!platform || !a || typeof a !== 'object') continue;
      out.push({ platform, handle: String(a.handle || a.username || ''), name: String(a.display_name || a.handle || a.username || up), reauth: a.reauth_required === true });
    }
    return out;
  },
};

type Input = { caption: string; link: string | null; media: Media[]; requestId: string };
type Result = { externalId: string; url: string | null };

const statusOf = async (key: string, requestId: string) => {
  try {
    return await call(key, `/api/uploadposts/status?request_id=${encodeURIComponent(requestId)}`);
  } catch (e: any) {
    if (e instanceof UpError && e.status === 404) return null; // never sent
    throw e;
  }
};

/** Turns a status answer into the result, an error, or "still working" (null) */
function settle(st: any, up: string, platformName: string, requestId: string): Result | null {
  const rows: any[] = Array.isArray(st?.results) ? st.results : st?.results && typeof st.results === 'object' ? Object.entries(st.results).map(([platform, v]: any) => ({ platform, ...v })) : [];
  const mine = rows.find((x) => String(x.platform) === up);
  if (mine?.success === true || mine?.status === 'completed') {
    return { externalId: String(mine.post_id || mine.id || requestId), url: mine.url || mine.post_url || mine.permalink || null };
  }
  if (mine && (mine.success === false || mine.status === 'failed')) classify(new Error(String(mine.error || mine.message || 'failed')), platformName);
  if (mine?.status === 'skipped') throw new NeedsUser(`${platformName} is not connected on Upload-Post any more. Connect it again (Accounts → Upload-Post).`);
  if (st?.status === 'failed') classify(new Error(String(st.error || st.message || 'failed')), platformName);
  if (st?.status === 'completed' && !mine) return { externalId: requestId, url: null };
  return null;
}

export async function publishUploadPost(platform: string, platformName: string, s: { upKey: string; upUser: string }, input: Input): Promise<Result> {
  const up = UP_PLATFORM[platform];
  if (!up) throw new Permanent(`${platformName} is not posted through Upload-Post.`);
  const key = s.upKey;
  try {
    // an earlier try of this same post: never send it again, just follow it
    const before = await statusOf(key, input.requestId);
    if (before) {
      const done = settle(before, up, platformName, input.requestId);
      if (done) return done;
      if (!['failed', 'not_found'].includes(String(before.status))) throw new Error(`${platformName}: Upload-Post is still posting it; checking again soon.`);
    }

    const video = input.media.find((m) => m.kind === 'VIDEO');
    const images = input.media.filter((m) => m.kind === 'IMAGE').slice(0, 10);
    const text = input.link && !input.caption.includes(input.link) ? `${input.caption}\n\n${input.link}` : input.caption;
    const firstLine = input.caption.split('\n').find((l) => l.trim())?.trim() || 'New';
    const f = new FormData();
    f.append('user', s.upUser);
    f.append('platform[]', up);
    f.append('async_upload', 'true');
    f.append('request_id', input.requestId);
    let path: string;
    if (video) {
      path = '/api/upload';
      f.append('video', mediaUrl(video));
      f.append('title', up === 'youtube' ? firstLine.slice(0, 100) : text.slice(0, 2200));
      f.append('description', text.slice(0, 4900));
      if (up === 'youtube') {
        f.append('youtube_title', firstLine.slice(0, 100));
        f.append('youtube_description', text.slice(0, 4900));
        f.append('privacyStatus', 'public');
      }
      if (up === 'tiktok') f.append('privacy_level', 'PUBLIC_TO_EVERYONE');
    } else if (images.length) {
      if (up === 'youtube') throw new Permanent('YouTube needs a video; this post has only pictures.');
      path = '/api/upload_photos';
      for (const m of images) f.append('photos[]', mediaUrl(m));
      f.append('title', up === 'tiktok' ? firstLine.slice(0, 90) : text.slice(0, 2200));
      f.append('description', text.slice(0, 4900));
      if (up === 'tiktok') {
        f.append('tiktok_description', text.slice(0, 2200));
        f.append('privacy_level', 'PUBLIC_TO_EVERYONE');
      }
      if (up === 'instagram') f.append('media_type', 'IMAGE');
    } else {
      if (!['x', 'linkedin', 'threads'].includes(up)) throw new Permanent(`${platformName} needs a picture or a video.`);
      path = '/api/upload_text';
      f.append('title', text);
      if (input.link) f.append('link_url', input.link);
    }
    const sent = await call(key, path, { form: f, headers: { 'Idempotency-Key': input.requestId }, timeout: 180_000 });
    const now = settle(sent, up, platformName, input.requestId);
    if (now) return now;
    // posting runs in the background on Upload-Post: follow it for up to ~3 minutes
    for (let i = 0; i < 18; i++) {
      await new Promise((r) => setTimeout(r, 10_000));
      const st = await statusOf(key, input.requestId);
      const done = st && settle(st, up, platformName, input.requestId);
      if (done) return done;
    }
    throw new Error(`${platformName}: Upload-Post is still posting it; checking again soon.`);
  } catch (e: any) {
    if (e instanceof NeedsUser || e instanceof Permanent) throw e;
    if (/still posting it/.test(String(e?.message))) throw e;
    classify(e, platformName);
  }
}
