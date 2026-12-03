// Pinterest (official API v5). The owner makes his own Pinterest app (developers.pinterest.com), pastes its
// App ID and secret here once, then logs in on Pinterest's own page and allows. The tokens and the secret
// are kept encrypted; the access token (30 days) is renewed by the worker with the refresh token.
import { NeedsUser, Permanent } from './queue';
import type { Media } from './media';
import { mediaUrl } from './media';

const API = 'https://api.pinterest.com/v5';
export const PIN_SCOPES = 'boards:read,boards:write,pins:read,pins:write,user_accounts:read';

export type PinSecret = { pinToken: string; pinRefresh: string; pinTokenAt: string; pinAppId: string; pinAppSecret: string; pinBoardId: string };

async function call(token: string, pathname: string, o: { method?: string; body?: unknown } = {}) {
  const r = await fetch(`${API}/${pathname}`, {
    method: o.method || 'GET',
    headers: { Authorization: `Bearer ${token}`, ...(o.body ? { 'Content-Type': 'application/json' } : {}) },
    ...(o.body ? { body: JSON.stringify(o.body) } : {}),
    signal: AbortSignal.timeout(120_000),
  });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = `Pinterest: ${j.message || `HTTP ${r.status}`}${j.code ? ` (code ${j.code})` : ''}`;
    if (r.status === 401) throw new NeedsUser(`${msg}. Connect Pinterest again.`);
    if (r.status === 429 || r.status >= 500) throw new Error(msg); // retried
    throw new Permanent(msg);
  }
  return j;
}

async function tokenCall(appId: string, appSecret: string, params: Record<string, string>) {
  const r = await fetch(`${API}/oauth/token`, {
    method: 'POST',
    headers: { Authorization: `Basic ${Buffer.from(`${appId}:${appSecret}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(30_000),
  });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(j.message || j.error_description || `HTTP ${r.status}`);
  return { token: String(j.access_token), refresh: j.refresh_token ? String(j.refresh_token) : '' };
}

export const pinterest = {
  authUrl: (appId: string, redirect: string, state: string) =>
    `https://www.pinterest.com/oauth/?${new URLSearchParams({ client_id: appId, redirect_uri: redirect, response_type: 'code', scope: PIN_SCOPES, state })}`,
  exchange: (appId: string, appSecret: string, code: string, redirect: string) => tokenCall(appId, appSecret, { grant_type: 'authorization_code', code, redirect_uri: redirect }),
  refresh: (s: PinSecret) => tokenCall(s.pinAppId, s.pinAppSecret, { grant_type: 'refresh_token', refresh_token: s.pinRefresh, continuous_refresh: 'true' }),
  async me(token: string) {
    const u = await call(token, 'user_account');
    return { username: String(u.username || ''), type: String(u.account_type || '') };
  },
  /** The board pins go to: one with the shop's name, made if missing */
  async board(token: string, name: string) {
    const list = await call(token, 'boards?page_size=100');
    const found = (list.items || []).find((b: any) => String(b.name).trim().toLowerCase() === name.trim().toLowerCase());
    if (found) return { id: String(found.id), name: String(found.name) };
    const b = await call(token, 'boards', { method: 'POST', body: { name, description: `${name}: products with Cash on Delivery all over Pakistan.`, privacy: 'PUBLIC' } });
    return { id: String(b.id), name: String(b.name) };
  },
};

/** Pinterest wants a short title, a description and one link; the link is taken out of the text */
export function pinText(caption: string, link: string | null) {
  const urls = caption.match(/https?:\/\/\S+/g) || [];
  const url = link || urls[urls.length - 1] || null;
  const plain = caption.replace(/https?:\/\/\S+/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/(\n[^\p{L}\p{N}\n]*)+$/u, '').trim();
  const firstLine = (plain.split('\n').find((l) => /[\p{L}\p{N}]/u.test(l)) || '').replace(/^[^\p{L}\p{N}]+/u, '').trim();
  const title = [...firstLine].slice(0, 100).join('');
  const description = [...plain].slice(0, 800).join('');
  return { title, description, link: url };
}

async function uploadVideo(token: string, video: Media) {
  const reg = await call(token, 'media', { method: 'POST', body: { media_type: 'video' } });
  const file = await fetch(mediaUrl(video), { signal: AbortSignal.timeout(300_000) });
  if (!file.ok) throw new Error(`Could not read the video (HTTP ${file.status})`);
  const form = new FormData();
  for (const [k, v] of Object.entries(reg.upload_parameters || {})) form.append(k, String(v));
  form.append('file', new Blob([await file.arrayBuffer()], { type: 'video/mp4' }), 'video.mp4');
  const up = await fetch(reg.upload_url, { method: 'POST', body: form, signal: AbortSignal.timeout(600_000) });
  if (!up.ok) throw new Error(`Pinterest video upload failed (HTTP ${up.status})`);
  for (let i = 0; i < 60; i++) {
    const st = await call(token, `media/${reg.media_id}`);
    if (st.status === 'succeeded') return String(reg.media_id);
    if (st.status === 'failed') throw new Permanent('Pinterest could not use the video.');
    await new Promise((r) => setTimeout(r, 5000));
  }
  throw new Error('Pinterest is still processing the video; will try again.');
}

export async function publishPinterest(s: PinSecret, input: { caption: string; link: string | null; media: Media[] }) {
  const t = pinText(input.caption, input.link);
  const images = input.media.filter((m) => m.kind === 'IMAGE').slice(0, 5);
  const video = input.media.find((m) => m.kind === 'VIDEO');
  let media_source: any;
  if (images.length === 1) media_source = { source_type: 'image_url', url: mediaUrl(images[0]) };
  else if (images.length > 1) media_source = { source_type: 'multiple_image_urls', items: images.map((m) => ({ url: mediaUrl(m) })) };
  else if (video) media_source = { source_type: 'video_id', media_id: await uploadVideo(s.pinToken, video), cover_image_key_frame_time: 1 };
  else throw new Permanent('Pinterest needs a picture or a video.');
  const pin = await call(s.pinToken, 'pins', {
    method: 'POST',
    body: { board_id: s.pinBoardId, title: t.title, description: t.description, ...(t.link ? { link: t.link } : {}), alt_text: t.title, media_source },
  });
  return { externalId: String(pin.id), url: `https://www.pinterest.com/pin/${pin.id}/` };
}

export async function pinStats(s: PinSecret, pinId: string) {
  try {
    const end = new Date().toISOString().slice(0, 10);
    const start = new Date(Date.now() - 30 * 86400_000).toISOString().slice(0, 10);
    const r = await call(s.pinToken, `pins/${pinId}/analytics?start_date=${start}&end_date=${end}&metric_types=IMPRESSION,SAVE,PIN_CLICK`);
    const sum = r.all?.lifetime_metrics || r.all?.summary_metrics || {};
    return { likes: Number(sum.SAVE || 0), comments: null, shares: Number(sum.PIN_CLICK || 0), views: Number(sum.IMPRESSION || 0) };
  } catch {
    return null;
  }
}
