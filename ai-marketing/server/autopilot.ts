// Autopilot: the automatic daily marketing of a workspace linked to the store.
//  - the store's daily AI product video (made at 3 pm) becomes a post for the chosen time;
//  - N product posts a day: the AI picks a product that may be advertised and was not posted lately,
//    takes its pictures and writes the text.
// Mode AUTO publishes by itself; mode APPROVAL makes drafts and notifies the owner, who approves with
// one tap (the post then goes at its planned time, or at once if that time passed).
import { q, now, tx } from './db';
import { store, type StoreProduct } from './store';
import { saveImage, linkVideo } from './media';
import { createPost, schedulePost, spend } from './posts';
import { writeCaptions } from './ai';
import { log, notify } from './activity';
import { fnOn } from './control';

export type Autopilot = {
  enabled: boolean;
  mode: 'AUTO' | 'APPROVAL';
  /** accounts to post to; empty = every connected account */
  accountIds: string[];
  dailyVideo: boolean;
  videoHour: number;
  /** product posts a day (0-4) and their hours (Pakistan time) */
  productPosts: number;
  productHours: number[];
  /** extra instructions for the AI on autopilot posts */
  instructions: string;
  /** a product is not posted again within this many days */
  repeatDays: number;
  /** daily videos sent to YouTube at most this many a week (Upload-Post's free plan: 10 uploads a month);
   *  the other days the video goes to the other accounts only. 0 = never to YouTube, 7 = every day */
  youtubePerWeek: number;
  /** uploads a month in the owner's Upload-Post plan (free 10), shared by YouTube, Instagram, ... */
  uploadPostMonthly: number;
};
export const DEFAULT_AUTOPILOT: Autopilot = {
  enabled: false,
  mode: 'APPROVAL',
  accountIds: [],
  dailyVideo: true,
  videoHour: 17,
  productPosts: 1,
  productHours: [13, 20, 11, 22],
  instructions: '',
  repeatDays: 30,
  youtubePerWeek: 2,
  uploadPostMonthly: 10,
};

// Upload-Post plans have a number of uploads a month (free: 10), shared by every account linked there
// (YouTube, Instagram, ...). Autopilot keeps one of them for the owner and never plans more, so nothing
// is refused for the plan limit; Facebook (official API) is not counted.
const monthStart = () => new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)).toISOString();
const countTargets = (ws: string, where: string, since: string) =>
  q.get<{ n: number }>(
    `SELECT COUNT(*) n FROM post_targets t JOIN social_accounts a ON a.id = t.account_id JOIN posts p ON p.id = t.post_id
     WHERE t.workspace_id = ? AND ${where} AND t.status NOT IN ('CANCELLED','FAILED') AND p.created_at >= ?`,
    ws,
    since
  )?.n || 0;
/** YouTube uploads planned or made (any post) in the last 7 days */
const youtubeThisWeek = (ws: string) => countTargets(ws, "a.platform = 'YOUTUBE'", new Date(Date.now() - 7 * 86400_000).toISOString());
/** Upload-Post uploads still free this month (one kept for the owner) */
const uploadPostLeft = (ws: string, ap: Autopilot) => Math.max(0, ap.uploadPostMonthly - 1 - countTargets(ws, "a.external_id LIKE 'up:%'", monthStart()));
/** "... limited to 1 video every 30 days ..." → 30 */
const daysSaid = (error: string | null) => {
  const rest = String(error || '').split('1 video every ')[1] || '';
  return rest.includes(' days') ? parseInt(rest, 10) || 0 : 0;
};
/** Upload-Post's free plan may take one YouTube video in so many days ("limited to 1 video every 30 days").
 *  Once it has said so, the next daily video waits until those days are over, instead of being refused (and
 *  mailed about) every few days. A YouTube post that works again takes the note away. */
export function youtubeWaits(ws: string, at = Date.now()) {
  const rows = q.all<{ status: string; error: string | null; published_at: string | null }>(
    `SELECT t.status, t.error, t.published_at FROM post_targets t JOIN social_accounts a ON a.id = t.account_id JOIN posts p ON p.id = t.post_id
     WHERE t.workspace_id = ? AND a.platform = 'YOUTUBE' AND a.external_id LIKE 'up:%' AND t.status IN ('PUBLISHED','NEEDS_USER','FAILED') ORDER BY p.created_at DESC LIMIT 40`,
    ws
  );
  const said = rows.findIndex((r) => daysSaid(r.error) > 0);
  const last = rows.findIndex((r) => r.status === 'PUBLISHED' && r.published_at);
  if (said < 0 || last < 0 || last < said) return false;
  return at - Date.parse(rows[last].published_at!) < daysSaid(rows[said].error) * 86400_000;
}
const viaUploadPost = (accountId: string) =>
  String(q.get<{ e: string }>('SELECT external_id e FROM social_accounts WHERE id = ?', accountId)?.e || '').startsWith('up:');

/** The accounts a post goes to: official-API accounts always, Upload-Post ones while this month's uploads last */
function withinUploadPlan(ws: string, ap: Autopilot, accounts: string[], allowed: (id: string) => boolean) {
  let left = uploadPostLeft(ws, ap);
  return accounts.filter((id) => {
    if (!allowed(id)) return false;
    if (!viaUploadPost(id)) return true;
    if (left <= 0) return false;
    left--;
    return true;
  });
}

const hour = (v: unknown, d: number) => {
  const n = Math.floor(Number(v));
  return n >= 6 && n <= 23 ? n : d;
};
export function cleanAutopilot(raw: any): Autopilot {
  const d = DEFAULT_AUTOPILOT;
  const hours = Array.isArray(raw?.productHours) ? raw.productHours : d.productHours;
  return {
    enabled: raw?.enabled === true,
    mode: raw?.mode === 'AUTO' ? 'AUTO' : 'APPROVAL',
    accountIds: Array.isArray(raw?.accountIds) ? raw.accountIds.map(String).slice(0, 30) : [],
    dailyVideo: raw?.dailyVideo !== false,
    videoHour: hour(raw?.videoHour, d.videoHour),
    productPosts: Math.min(4, Math.max(0, Math.floor(Number(raw?.productPosts ?? d.productPosts)) || 0)),
    productHours: [0, 1, 2, 3].map((i) => hour(hours[i], d.productHours[i])),
    instructions: String(raw?.instructions ?? '').slice(0, 800),
    repeatDays: Math.min(365, Math.max(1, Math.floor(Number(raw?.repeatDays)) || d.repeatDays)),
    youtubePerWeek: Math.min(7, Math.max(0, Math.floor(Number(raw?.youtubePerWeek ?? d.youtubePerWeek)) || 0)),
    uploadPostMonthly: Math.min(100000, Math.max(1, Math.floor(Number(raw?.uploadPostMonthly)) || d.uploadPostMonthly)),
  };
}
export function autopilotOf(workspaceId: string): Autopilot {
  const w = q.get<{ autopilot: string | null }>('SELECT autopilot FROM workspaces WHERE id = ?', workspaceId);
  try {
    return cleanAutopilot(w?.autopilot ? JSON.parse(w.autopilot) : {});
  } catch {
    return { ...DEFAULT_AUTOPILOT };
  }
}

// Pakistan time (UTC+5, no daylight saving)
const pk = (d = new Date()) => new Date(d.getTime() + 5 * 3600_000);
const pkDay = (d = new Date()) => pk(d).toISOString().slice(0, 10);
const pkHourNow = () => pk().getUTCHours();
/** today's hour h (Pakistan) as a real time; a passed time becomes "in 5 minutes" */
const plannedAt = (h: number) => {
  const t = new Date(`${pkDay()}T${String(h).padStart(2, '0')}:00:00+05:00`);
  return t.getTime() > Date.now() ? t : new Date(Date.now() + 5 * 60_000);
};

const claimItem = (ws: string, kind: string, ref: string) =>
  q.run('INSERT OR IGNORE INTO autopilot_items (workspace_id,kind,ref,at) VALUES (?,?,?,?)', ws, kind, ref, now()).changes > 0;
const usedRecently = (ws: string, days: number) =>
  new Set(
    q
      .all<{ ref: string }>("SELECT ref FROM autopilot_items WHERE workspace_id = ? AND kind = 'PRODUCT' AND at >= ?", ws, new Date(Date.now() - days * 86400_000).toISOString())
      .map((r) => r.ref)
  );

/** Platforms that take a video only (a picture post to them is refused) */
const VIDEO_ONLY = new Set(['YOUTUBE']);
const platformOf = (accountId: string) => q.get<{ platform: string }>('SELECT platform FROM social_accounts WHERE id = ?', accountId)?.platform || '';

function targetAccounts(ws: string, ap: Autopilot): string[] {
  const rows = q.all<{ id: string; platform: string; mode: string; e: string | null }>("SELECT id, platform, mode, external_id e FROM social_accounts WHERE workspace_id = ? AND status = 'CONNECTED'", ws);
  // a working direct Instagram makes the Upload-Post Instagram unnecessary (no double posts, no used-up plan)
  const directIg = rows.some((a) => a.platform === 'INSTAGRAM' && a.mode === 'API' && !String(a.e || '').startsWith('up:'));
  const all = rows.filter((a) => !(directIg && a.platform === 'INSTAGRAM' && String(a.e || '').startsWith('up:'))).map((a) => a.id);
  const chosen = ap.accountIds.filter((id) => all.includes(id));
  return chosen.length ? chosen : all;
}

/** A simple text when the AI is not available, from the store's own facts only */
function plainCaption(p: StoreProduct) {
  const pkr = (n: number) => `Rs ${Math.round(n).toLocaleString('en-PK')}`;
  return [
    `✨ ${p.name.slice(0, 120)}`,
    '',
    p.compareAtPrice ? `🔥 Sirf ${pkr(p.price)} (pehle ${pkr(p.compareAtPrice)})` : `💰 Sirf ${pkr(p.price)}`,
    `🚚 Poore Pakistan mein delivery${p.cod === false ? '' : ' · Cash on Delivery'}`,
    '',
    `🛒 Order karein: ${p.url}`,
  ].join('\n');
}

/** Owner's rule for the daily video post: no price, the shop and Anokha named, an invitation to sell */
const VIDEO_RULES =
  'Never write any price, amount or discount (prices change). Say it is available on Anokha Shopping Hub (name the seller shop if given), ask people to buy now, and, just before the product link, invite people to open their own shop and earn as a seller on Anokha: https://seller.anokhashopinghub.shop/';

async function captionFor(ws: string, p: StoreProduct, ap: Autopilot, accounts: string[], extra = '', fallback?: string) {
  if (!fnOn('aiTexts')) return { text: fallback ?? plainCaption(p), ai: false };
  const w = q.get<any>('SELECT name, standing_rules FROM workspaces WHERE id = ?', ws);
  const platforms = [...new Set(q.all<{ platform: string }>(`SELECT platform FROM social_accounts WHERE id IN (${accounts.map(() => '?').join(',')})`, ...accounts).map((a) => a.platform))];
  try {
    spend(ws, 'ai');
    const full = (await store.product(p.id)) || p;
    const r = await writeCaptions({ products: [full], instructions: `${ap.instructions}${extra ? `\n${extra}` : ''}\nEnd with the product link: ${p.url}`, platforms, brand: w.name, standing: w.standing_rules || '' });
    const text = `${r.caption}${r.hashtags.length ? `\n\n${r.hashtags.map((h) => (h.startsWith('#') ? h : `#${h}`)).join(' ')}` : ''}`;
    return { text: text.includes(p.url) ? text : `${text}\n\n🛒 ${p.url}`, ai: true };
  } catch (e: any) {
    console.warn('[autopilot] AI text failed, using the plain text:', e?.message);
    return { text: fallback ?? plainCaption(p), ai: false };
  }
}

/** Puts the post in the queue (AUTO) or keeps it as a draft with its planned time (APPROVAL) */
function place(ws: string, postId: string, at: Date, ap: Autopilot) {
  if (ap.mode === 'AUTO') schedulePost(ws, postId, at);
  else q.run('UPDATE posts SET scheduled_at = ? WHERE id = ?', at.toISOString(), postId);
}

/** One autopilot round for a workspace. force: make today's product posts now, whatever the hour. */
export async function runAutopilot(ws: string, o: { force?: boolean } = {}) {
  const w = q.get<any>('SELECT id, store_link, status FROM workspaces WHERE id = ?', ws);
  const ap = autopilotOf(ws);
  if (!w || w.status !== 'ACTIVE' || !w.store_link || (!ap.enabled && !o.force)) return { made: 0 };
  // Switched off by the owner (Admin → Control). Videos of earlier days count as passed, so they do not all go out
  // together when it is switched on again; today's video still can
  const closed = !fnOn('publish') || !fnOn('autopilot');
  const videoOn = !closed && fnOn('dailyVideo');
  if (ap.dailyVideo && !videoOn) for (const v of await store.dailyVideos().catch(() => [])) if (v.day < pkDay()) claimItem(ws, 'VIDEO', v.id);
  if (closed) return { made: 0, note: 'Switched off in Admin → Control.' };
  const accounts = targetAccounts(ws, ap);
  if (!accounts.length) return { made: 0, note: 'No connected account.' };
  const owner = q.get<{ id: string }>("SELECT user_id id FROM memberships WHERE workspace_id = ? AND role = 'OWNER' LIMIT 1", ws)?.id || 'autopilot';
  const made: { id: string; what: string; at: Date }[] = [];
  const day = pkDay();

  // 1) the store's daily AI video
  if (ap.dailyVideo && videoOn) {
    for (const v of await store.dailyVideos().catch(() => [])) {
      if (!claimItem(ws, 'VIDEO', v.id)) continue;
      const m = linkVideo(ws, v.videoUrl, v.productId);
      const p = await store.product(v.productId).catch(() => null);
      // YouTube only while this week's / month's share is not used up (the free plan's 10 uploads a month)
      const youtubeOk = !youtubeWaits(ws) && youtubeThisWeek(ws) < Math.max(0, Math.min(7, ap.youtubePerWeek));
      const videoAccounts = withinUploadPlan(ws, ap, accounts, (id) => youtubeOk || platformOf(id) !== 'YOUTUBE');
      if (!videoAccounts.length) continue;
      const cap = p ? await captionFor(ws, p, ap, videoAccounts, VIDEO_RULES, v.caption) : { text: v.caption, ai: false };
      const id = createPost(ws, owner, { title: 'Autopilot · daily video', caption: cap.text, link: p?.url || null, productIds: [v.productId], mediaIds: [m.id], accountIds: videoAccounts, ai: cap.ai });
      q.run("UPDATE autopilot_items SET post_id = ? WHERE workspace_id = ? AND kind = 'VIDEO' AND ref = ?", id, ws, v.id);
      claimItem(ws, 'PRODUCT', v.productId);
      const at = plannedAt(ap.videoHour);
      place(ws, id, at, ap);
      made.push({ id, what: `Video: ${v.productName.slice(0, 60)}`, at });
    }
  }

  // 2) product posts (made from 10 am, each for its own hour)
  if (ap.productPosts > 0 && fnOn('productPosts') && (o.force || pkHourNow() >= 10)) {
    for (let i = 0; i < ap.productPosts; i++) {
      if (!claimItem(ws, 'SLOT', `${day}:${i}`)) continue;
      let product: StoreProduct | null = null;
      try {
        const used = usedRecently(ws, ap.repeatDays);
        const first = await store.products({ postable: true, limit: 100, offset: 0 });
        const pages = Math.max(1, Math.ceil(first.total / 100));
        // look through a random page first for variety, then the first page
        const start = Math.floor(Math.random() * pages) * 100;
        const lists = start ? [(await store.products({ postable: true, limit: 100, offset: start })).products, first.products] : [first.products];
        const pool = lists.flat().filter((p) => !used.has(p.id));
        product = pool.length ? pool[Math.floor(Math.random() * Math.min(pool.length, 20))] : null;
      } catch (e: any) {
        q.run("DELETE FROM autopilot_items WHERE workspace_id = ? AND kind = 'SLOT' AND ref = ?", ws, `${day}:${i}`);
        throw e; // the store did not answer: the job retries later
      }
      if (!product) {
        await notify(ws, { level: 'INFO', title: 'Autopilot: no new product to post', body: `Every product that may be advertised was posted in the last ${ap.repeatDays} days.` });
        break;
      }
      claimItem(ws, 'PRODUCT', product.id);
      const mediaIds: string[] = [];
      for (let n = 0; n < Math.min(10, product.imageCount); n++) {
        const img = await store.image(product.id, n).catch(() => null);
        if (img) mediaIds.push((await saveImage(ws, img.buf, { source: 'STORE', productId: product.id })).id);
      }
      if (!mediaIds.length) continue;
      // Picture posts skip accounts that take videos only (YouTube): they would only fail every day
      const pictureAccounts = withinUploadPlan(ws, ap, accounts, (id) => !VIDEO_ONLY.has(platformOf(id)));
      if (!pictureAccounts.length) continue;
      const cap = await captionFor(ws, product, ap, pictureAccounts);
      const id = createPost(ws, owner, { title: `Autopilot · product ${i + 1}`, caption: cap.text, link: product.url, productIds: [product.id], mediaIds, accountIds: pictureAccounts, ai: cap.ai });
      tx(() => q.run("UPDATE autopilot_items SET post_id = ? WHERE workspace_id = ? AND kind = 'SLOT' AND ref = ?", id, ws, `${day}:${i}`));
      const at = plannedAt(ap.productHours[i]);
      place(ws, id, at, ap);
      made.push({ id, what: product.name.slice(0, 60), at });
    }
  }

  if (made.length) {
    const when = (d: Date) => d.toLocaleTimeString('en-PK', { timeZone: 'Asia/Karachi', hour: 'numeric', minute: '2-digit' });
    log({ workspaceId: ws, actor: 'autopilot', action: 'autopilot.made', detail: made.map((m) => `${m.what} @ ${when(m.at)}`).join(' | ') });
    await notify(ws, {
      level: ap.mode === 'AUTO' ? 'INFO' : 'ACTION',
      title: ap.mode === 'AUTO' ? `Autopilot scheduled ${made.length} post${made.length > 1 ? 's' : ''}` : `Approve today's ${made.length} autopilot post${made.length > 1 ? 's' : ''}`,
      body: made.map((m) => `• ${m.what} (${when(m.at)})`).join('\n'),
      link: made.length === 1 ? `/#/posts/${made[0].id}` : '/#/autopilot',
    });
  }
  return { made: made.length };
}
