// Meta (Facebook / Instagram) Pixel for the customer store. The Pixel ID comes from the server
// (META_PIXEL_ID in .env, sent with /api/catalog/bootstrap); without it nothing is loaded.
// Product ids are the same as in the catalog feed (/feeds/products.xml), so Meta can show people
// the exact products they looked at ("Anokha Shopping Hub Products" catalog in Commerce Manager).
// Seller Center and the admin panel never load it.
//
// Privacy: marketing tracking waits for the shopper's "Accept all" on the cookie notice
// (src/services/consent.ts). Before that, Facebook's file is not loaded and no event is sent (events
// are dropped, not saved for later). Choosing "No thanks" later revokes consent in the Pixel, stops
// all events and removes the _fbp / _fbc cookies.

import { loadScriptWhenQuiet } from './loadWhenQuiet';
import { consent, dropCookies } from './consent';

type Fbq = ((...args: unknown[]) => void) & { callMethod?: (...a: unknown[]) => void; queue?: unknown[]; loaded?: boolean; version?: string; push?: unknown };

let pixelId = '';
let started = false;
const isStore = () => typeof window !== 'undefined' && !/^\/(seller|admin)(\/|$)/i.test(window.location.pathname) && !/^(seller|admin)\./i.test(window.location.hostname);
const allowed = () => consent.marketing() === 'granted';
// A visit that starts on a product: the product can open before the store's settings (with the Pixel ID) arrive.
// The event waits for them, but only if the shopper had already chosen "Accept all" when it happened
const early: unknown[][] = [];
const fbq = (...args: unknown[]) => {
  if (!allowed()) return;
  if (!pixelId && args[1] !== 'PageView' && early.length < 30) early.push(args);
  if (!started) return;
  try {
    (window as any).fbq?.(...args);
  } catch {
    /* a blocked or failed Pixel must never break the store */
  }
};

const load = () => {
  const w = window as any;
  if (!w.fbq) {
    // Meta's standard loader: queues calls until fbevents.js has loaded
    const f: Fbq = function (...args: unknown[]) {
      if (f.callMethod) f.callMethod(...args);
      else f.queue!.push(args);
    } as Fbq;
    f.queue = [];
    f.loaded = true;
    f.version = '2.0';
    f.push = f;
    w.fbq = f;
    if (!w._fbq) w._fbq = f;
    // Facebook's file (~200 KB) loads only at a quiet moment after the page has shown
    // (src/services/loadWhenQuiet.ts); events wait in the queue above until then.
    loadScriptWhenQuiet('https://connect.facebook.net/en_US/fbevents.js');
  }
  w.fbq('consent', 'grant');
  w.fbq('init', pixelId);
  w.fbq('track', 'PageView');
  for (const args of early.splice(0)) w.fbq(...args);
};

// Runs when the shopper's choice changes
const applyChoice = () => {
  if (!pixelId) return;
  if (allowed()) {
    if (!started) {
      started = true;
      load();
    } else (window as any).fbq?.('consent', 'grant');
  } else if (started || consent.marketing() === 'denied') {
    try {
      (window as any).fbq?.('consent', 'revoke');
    } catch {}
    early.length = 0;
    if (consent.marketing() === 'denied') dropCookies(/^_fb[pc]$/);
  }
};

export function startMetaPixel(id: unknown) {
  const s = String(id || '');
  if (pixelId || !/^\d{6,20}$/.test(s) || !isStore()) return;
  pixelId = s;
  window.addEventListener('consent-changed', applyChoice);
  applyChoice();
  consent.setActive('marketing', 'Meta (Facebook / Instagram)');
}

const product = (id: string, extra: Record<string, unknown> = {}) => ({ content_ids: [id], content_type: 'product', currency: 'PKR', ...extra });
// The product's price (times the quantity) as the event's value, when it is known
const worth = (price?: number, qty = 1) => (Number.isFinite(price) && Number(price) > 0 ? { value: Math.round(Number(price) * qty) } : {});

// A Purchase is sent once per order on this device (a reload of the thank-you screen does not repeat it)
const SENT_KEY = 'fb_tx_v1';
const alreadySent = (tx: string) => {
  try {
    const list: string[] = JSON.parse(localStorage.getItem(SENT_KEY) || '[]');
    if (list.includes(tx)) return true;
    localStorage.setItem(SENT_KEY, JSON.stringify([...list, tx].slice(-30)));
  } catch {}
  return false;
};

export const metaPixel = {
  /** A new screen of the store (the first one is sent when the Pixel starts) */
  pageView: () => fbq('track', 'PageView'),
  viewContent: (productId: string, price?: number) => fbq('track', 'ViewContent', product(productId, worth(price))),
  addToCart: (productId: string, qty = 1, price?: number) => fbq('track', 'AddToCart', product(productId, { num_items: qty, ...worth(price, qty) })),
  initiateCheckout: () => fbq('track', 'InitiateCheckout'),
  /** A placed order (not an unpaid card order). The eventID is the same as the server's Conversions
   * API Purchase (server/ads.ts: "order-<orderNumber>"), so Meta counts the order once. */
  purchase: (orderNumber: string, value: number, productIds: string[]) => {
    if (!orderNumber || !started || !allowed() || alreadySent(orderNumber)) return;
    fbq('track', 'Purchase', { content_ids: productIds, content_type: 'product', currency: 'PKR', value: Math.round(value), num_items: productIds.length }, { eventID: `order-${orderNumber}` });
  },
};
