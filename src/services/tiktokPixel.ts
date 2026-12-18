// TikTok Pixel for the customer store. The Pixel ID comes from the server (TIKTOK_PIXEL_ID in .env,
// sent with /api/catalog/bootstrap); without it nothing is loaded. Seller Center and the admin panel
// never load it.
//
// Privacy: it counts as "marketing" on the store's cookie notice (src/services/consent.ts), like the
// Meta Pixel. Before the shopper chooses "Accept all", TikTok's file is not loaded and events are
// dropped (not saved for later). Choosing "No thanks" later revokes consent in the pixel and removes
// the _ttp cookie. Events carry product ids, value and the order number only: never a name, phone,
// e-mail or address (no advanced matching).
// The CompletePayment event id is "order-<orderNumber>", the same form as the Meta Purchase, so a
// server-side TikTok Events API sender added later can be deduplicated against it.

import { consent, dropCookies } from './consent';

let pixelId = '';
let started = false;
const isStore = () => typeof window !== 'undefined' && !/^\/(seller|admin)(\/|$)/i.test(window.location.pathname) && !/^(seller|admin)\./i.test(window.location.hostname);
const allowed = () => consent.marketing() === 'granted';

// A visit that starts on a product: the product can open before the store's settings (with the Pixel ID) arrive.
// The event waits for them, but only if the shopper had already chosen "Accept all" when it happened
const early: unknown[][] = [];
const ttq = (method: string, ...args: unknown[]) => {
  if (!allowed()) return;
  if (!pixelId && method === 'track' && early.length < 30) early.push(args);
  if (!started) return;
  try {
    (window as any).ttq?.[method]?.(...args);
  } catch {
    /* a blocked or failed pixel must never break the store */
  }
};

// TikTok's published base code (queue + loader), started only after consent
const loadBaseCode = (id: string) => {
  const w = window as any;
  const t = 'ttq';
  w.TiktokAnalyticsObject = t;
  const q: any = (w[t] = w[t] || []);
  q.methods = ['page', 'track', 'identify', 'instances', 'debug', 'on', 'off', 'once', 'ready', 'alias', 'group', 'enableCookie', 'disableCookie', 'holdConsent', 'revokeConsent', 'grantConsent'];
  q.setAndDefer = (o: any, m: string) => {
    o[m] = function () {
      // eslint-disable-next-line prefer-rest-params
      o.push([m].concat(Array.prototype.slice.call(arguments, 0)));
    };
  };
  for (const m of q.methods) q.setAndDefer(q, m);
  q.instance = (name: string) => {
    const e = q._i[name] || [];
    for (const m of q.methods) q.setAndDefer(e, m);
    return e;
  };
  q.load = (e: string, n?: any) => {
    const r = 'https://analytics.tiktok.com/i18n/pixel/events.js';
    q._i = q._i || {};
    q._i[e] = [];
    q._i[e]._u = r;
    q._t = q._t || {};
    q._t[e] = +new Date();
    q._o = q._o || {};
    q._o[e] = n || {};
    const s = document.createElement('script');
    s.type = 'text/javascript';
    s.async = true;
    s.src = `${r}?sdkid=${encodeURIComponent(e)}&lib=${t}`;
    document.head.appendChild(s);
  };
  q.load(id);
  q.page();
  for (const args of early.splice(0)) q.track(...args);
};

const applyChoice = () => {
  if (!pixelId) return;
  if (allowed()) {
    if (!started) {
      started = true;
      loadBaseCode(pixelId);
    } else (window as any).ttq?.grantConsent?.();
  } else if (started || consent.marketing() === 'denied') {
    try {
      (window as any).ttq?.revokeConsent?.();
    } catch {}
    early.length = 0;
    if (consent.marketing() === 'denied') dropCookies(/^_ttp$/);
  }
};

export function startTikTokPixel(id: unknown) {
  const s = String(id || '').trim().toUpperCase();
  if (pixelId || !/^[A-Z0-9]{10,30}$/.test(s) || !isStore()) return;
  pixelId = s;
  window.addEventListener('consent-changed', applyChoice);
  applyChoice();
  consent.setActive('marketing', 'TikTok');
}

const content = (id: string, extra: Record<string, unknown> = {}) => ({ contents: [{ content_id: id, content_type: 'product' }], currency: 'PKR', ...extra });
// The product's price (times the quantity) as the event's value, when it is known (TikTok asks for it)
const worth = (price?: number, qty = 1) => (Number.isFinite(price) && Number(price) > 0 ? { value: Math.round(Number(price) * qty) } : {});

const SENT_KEY = 'tt_tx_v1';
const alreadySent = (tx: string) => {
  try {
    const list: string[] = JSON.parse(localStorage.getItem(SENT_KEY) || '[]');
    if (list.includes(tx)) return true;
    localStorage.setItem(SENT_KEY, JSON.stringify([...list, tx].slice(-30)));
  } catch {}
  return false;
};

export const tiktokPixel = {
  /** A new screen of the store (the first one is sent when the pixel starts) */
  pageView: () => ttq('page'),
  viewContent: (productId: string, price?: number) => ttq('track', 'ViewContent', content(productId, worth(price))),
  addToCart: (productId: string, qty = 1, price?: number) => ttq('track', 'AddToCart', content(productId, { quantity: qty, ...worth(price, qty) })),
  initiateCheckout: () => ttq('track', 'InitiateCheckout'),
  /** A placed order (not an unpaid card order), once per order number on this device */
  purchase: (orderNumber: string, value: number, productIds: string[]) => {
    if (!orderNumber || !started || !allowed() || alreadySent(orderNumber)) return;
    ttq(
      'track',
      'CompletePayment',
      { contents: productIds.slice(0, 50).map((id) => ({ content_id: id, content_type: 'product' })), currency: 'PKR', value: Math.round(value) },
      { event_id: `order-${orderNumber}` },
    );
  },
};
