// Store traffic tracking (customer store only). Sends small batches to /api/track/events:
//   pv   page view            imp  product shown on screen (once per product per page view)
//   clk  click on a product   view product page opened
//   cart added to cart        chk  checkout started
// The visitor is a random id on this device (no name, phone or email). The traffic source is worked
// out once per visit: Meta / Google / TikTok ads, organic Facebook / Instagram, WhatsApp (and
// Refer & Earn links), search engines, other sites, or direct. The server adds everything up (server/analytics.ts).

import { metaPixel } from './metaPixel';
import { tiktokPixel } from './tiktokPixel';
import { ga4, type GaItem } from './ga4';
import { consent } from './consent';

// GA4 list name for product cards: the store screen they are on (home, catalog, shop, ...)
// (public pages have real addresses: /p/<id> = product, /c/<slug> = catalog, /s/<id> = shop)
const PATH_LIST: Record<string, string> = { p: 'product', c: 'catalog', s: 'shop' };
const listName = () => {
  const fromHash = window.location.hash.replace(/^#/, '').split(/[/?]/)[0];
  const first = window.location.pathname.split('/')[1] || '';
  return (fromHash || PATH_LIST[first] || first || 'home').slice(0, 40);
};
// Product cards seen on screen go to GA4 as one view_item_list per screen, a moment after they show
let seenForGa: GaItem[] = [];
let seenTimer: ReturnType<typeof setTimeout> | undefined;
const queueGaImpression = (id: string) => {
  seenForGa.push({ id });
  // at most one list event every 2 s (a sliding banner keeps showing cards, so no debounce)
  if (seenTimer) return;
  seenTimer = setTimeout(() => {
    seenTimer = undefined;
    const list = seenForGa.splice(0, 50);
    seenForGa = [];
    ga4.viewItemList(listName(), list);
  }, 2000);
};

type Ev = { t: string; p?: string; n?: number };

const isStore = () => typeof window !== 'undefined' && !/^\/(seller|admin)(\/|$)/i.test(window.location.pathname);

const visitorId = () => {
  try {
    let v = localStorage.getItem('vid_v1');
    if (!v || !/^[a-f0-9]{16,64}$/.test(v)) {
      const b = new Uint8Array(12);
      crypto.getRandomValues(b);
      v = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
      localStorage.setItem('vid_v1', v);
    }
    return v;
  } catch {
    return '';
  }
};

// Paid ads are told apart from organic traffic by their click ids (fbclid / gclid / ttclid) or by
// utm_medium=cpc|paid|ads; utm_campaign (campaign name or id) links orders to an ad campaign.
const PAID = /cpc|ppc|paid|ads?\b|cpm/;
const detectAttribution = (): { source: string; campaign: string } => {
  try {
    const saved = JSON.parse(sessionStorage.getItem('attr_v1') || 'null');
    if (saved?.source) return saved;
  } catch {}
  const q = new URLSearchParams(window.location.search);
  const src = (q.get('utm_source') || '').toLowerCase();
  const medium = (q.get('utm_medium') || '').toLowerCase();
  const campaign = (q.get('utm_campaign') || q.get('campaign_id') || '').slice(0, 80);
  let ref = '';
  try {
    ref = document.referrer ? new URL(document.referrer).hostname.toLowerCase() : '';
  } catch {}
  if (ref === window.location.hostname) ref = '';
  let s = 'direct';
  if (q.get('ttclid') || (/tiktok/.test(src) && (PAID.test(medium) || campaign))) s = 'tiktok';
  else if (q.get('gclid') || q.get('gbraid') || q.get('wbraid') || (/google|youtube/.test(src) && PAID.test(medium))) s = 'google';
  else if (/facebook|instagram|fb|ig|meta/.test(src) && (PAID.test(medium) || campaign)) s = 'meta';
  else if (/whatsapp|^wa$/.test(src) || /whatsapp|wa\.me/.test(ref) || q.get('ref')) s = 'whatsapp';
  else if (/facebook|instagram|fb|ig|meta|tiktok/.test(src) || q.get('fbclid') || /facebook|instagram|fb\.com|l\.messenger|tiktok/.test(ref)) s = 'social';
  else if (/google|bing|search|youtube/.test(src) || /google\.|bing\.|yahoo\.|duckduckgo|yandex|youtube/.test(ref)) s = 'search';
  else if (ref || src) s = 'other';
  // Meta's click id makes a Facebook / Instagram ad click (CAPI uses it to match the purchase)
  if (q.get('fbclid') && (PAID.test(medium) || campaign)) s = 'meta';
  const attr = { source: s, campaign: s === 'direct' ? '' : campaign, ...(q.get('fbclid') ? { fbclid: q.get('fbclid')!.slice(0, 200) } : {}) };
  try {
    sessionStorage.setItem('attr_v1', JSON.stringify(attr));
  } catch {}
  return attr;
};

/** Where this visit came from (sent with the order so ads get credit for their sales) */
export const getAttribution = () => {
  // mc: the shopper chose "Accept all" (marketing). Only then does the server send the order to
  // Meta's Conversions API (server/ads.ts); the store's own order report uses source / campaign.
  const mc = consent.marketing() === 'granted';
  try {
    const a: any = detectAttribution();
    return mc ? { ...a, mc: true } : { source: a.source, campaign: a.campaign };
  } catch {
    return { source: 'direct', campaign: '' };
  }
};

let queue: Ev[] = [];
let source = '';
let started = false;
const shown = new Set<string>();

const send = (useBeacon = false) => {
  if (!queue.length) return;
  const v = visitorId();
  if (!v) {
    queue = [];
    return;
  }
  // m: marketing OK ("Accept all"); without it the server never passes these steps on to Meta
  const body = JSON.stringify({ v, s: source, e: queue.splice(0, 200), ...(consent.marketing() === 'granted' ? { m: 1 } : {}) });
  try {
    if (useBeacon && navigator.sendBeacon) {
      navigator.sendBeacon('/api/track/events', new Blob([body], { type: 'application/json' }));
      return;
    }
  } catch {}
  fetch('/api/track/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
};

const push = (e: Ev) => {
  if (!isStore()) return;
  start();
  queue.push(e);
  if (queue.length >= 150) send();
};

// Product cards carry data-pid: they count as an impression when half visible, and a click on them
// counts as a click
function start() {
  if (started || typeof window === 'undefined' || !isStore()) return;
  started = true;
  source = getAttribution().source;
  setInterval(() => send(), 10_000);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && send(true));
  window.addEventListener('pagehide', () => send(true));
  document.addEventListener(
    'click',
    (e) => {
      const el = (e.target as HTMLElement | null)?.closest?.('[data-pid]') as HTMLElement | null;
      if (el?.dataset.pid) {
        push({ t: 'clk', p: el.dataset.pid });
        ga4.selectItem(listName(), { id: el.dataset.pid });
      }
    },
    true
  );
  if (!('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver(
    (entries) => {
      for (const en of entries) {
        if (!en.isIntersecting) continue;
        const pid = (en.target as HTMLElement).dataset.pid;
        io.unobserve(en.target);
        if (pid && !shown.has(pid)) {
          shown.add(pid);
          push({ t: 'imp', p: pid });
          queueGaImpression(pid);
        }
      }
    },
    { threshold: 0.5 }
  );
  const observeAll = (root: ParentNode) => root.querySelectorAll?.('[data-pid]').forEach((el) => io.observe(el));
  observeAll(document);
  new MutationObserver((muts) => {
    for (const m of muts) m.addedNodes.forEach((n) => n instanceof HTMLElement && (n.dataset?.pid ? io.observe(n) : observeAll(n)));
  }).observe(document.body, { childList: true, subtree: true });
}

// The same steps also go to the Meta Pixel (src/services/metaPixel.ts), the TikTok Pixel
// (src/services/tiktokPixel.ts) and Google Analytics 4 (src/services/ga4.ts) when the store has them.
// A new screen's address is written to the address bar a moment after the screen changes (a later
// step of the same update), and the tags send the page address with each event: they are told
// after it, so a product page view is not counted under the list it was opened from.
const afterAddress = (fn: () => void) => setTimeout(fn, 0);
let screens = 0;
export const track = {
  /** A new screen of the store (home, catalog, product, checkout...); impressions count again per screen */
  pageView: () => {
    shown.clear();
    push({ t: 'pv' });
    // the first screen's PageView is sent when the Pixels / GA4 start
    if (screens++ > 0) {
      afterAddress(() => {
        metaPixel.pageView();
        tiktokPixel.pageView();
        ga4.pageView();
      });
    }
  },
  productView: (item: GaItem) => {
    push({ t: 'view', p: item.id });
    afterAddress(() => {
      metaPixel.viewContent(item.id, item.price);
      tiktokPixel.viewContent(item.id, item.price);
      ga4.viewItem(item);
    });
  },
  /** A seller's shop page opened (Seller Center → Traffic shows each seller their visits) */
  shopView: (sellerId: string) => push({ t: 'shop', p: sellerId }),
  addToCart: (item: GaItem) => {
    const qty = item.quantity || 1;
    push({ t: 'cart', p: item.id, n: qty });
    metaPixel.addToCart(item.id, qty, item.price);
    tiktokPixel.addToCart(item.id, qty, item.price);
    ga4.addToCart(item);
  },
  removeFromCart: (item: GaItem) => ga4.removeFromCart(item),
  viewCart: (list: GaItem[]) => ga4.viewCart(list),
  checkoutStarted: (list: GaItem[]) => {
    push({ t: 'chk' });
    afterAddress(() => {
      metaPixel.initiateCheckout();
      tiktokPixel.initiateCheckout();
      ga4.beginCheckout(list);
    });
  },
  /** Login asked / done at checkout, address and payment step opened (Admin → Traffic shows where shoppers stop) */
  checkoutStep: (step: 'loginAsked' | 'loginDone' | 'address' | 'payment') => push({ t: { loginAsked: 'lgn', loginDone: 'lok', address: 'adr', payment: 'pay' }[step] }),
  signedInWithCode: () => push({ t: 'lcd' }),
  search: (term: string) => ga4.search(term),
};
