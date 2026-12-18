// Google Analytics 4 for the customer store. The Measurement ID comes from the server
// (GA4_MEASUREMENT_ID in .env, sent with /api/catalog/bootstrap); without it nothing is loaded.
// Seller Center and the admin panel never load it.
//
// Privacy: nothing goes to Google before the shopper chooses "Analytics only" or "Accept all" on the
// cookie notice (src/services/consent.ts): until then gtag.js is not even loaded and events are
// dropped. Choosing "No thanks" later stops it again and removes the _ga cookies. Advertising
// storage, ad user data and ad personalisation stay denied always, and Google signals are off.
// Events carry product ids, names, categories, prices and order numbers only: never a name, phone,
// e-mail, address or the order's access token. Page addresses keep only utm_* / gclid in the query.

import { loadScriptWhenQuiet } from './loadWhenQuiet';
import { consent, dropCookies } from './consent';

export type GaItem = { id: string; name?: string; category?: string; price?: number; quantity?: number; variant?: string };

let measurementId = '';
let gaOff = false;
let scriptLoaded = false;
const isStore = () => typeof window !== 'undefined' && !/^\/(seller|admin)(\/|$)/i.test(window.location.pathname) && !/^(seller|admin)\./i.test(window.location.hostname);
const allowed = () => consent.analytics() === 'granted';
// Events from before the store's settings arrived (first product cards, first screen) wait here;
// they are sent when GA4 starts with the shopper's OK, otherwise dropped
const early: unknown[][] = [];

const gtag = (...args: unknown[]) => {
  if (!measurementId) {
    if (!gaOff && early.length < 30) early.push(args);
    return;
  }
  if (!allowed()) return;
  try {
    (window as any).gtag?.(...args);
  } catch {
    /* a blocked or failed tag must never break the store */
  }
};

// Runs when the shopper's choice changes: OK → load the tag and count this screen; no → stop and clean up
const applyChoice = () => {
  if (!measurementId) return;
  const w = window as any;
  if (allowed()) {
    w.gtag('consent', 'update', { analytics_storage: 'granted' });
    if (!scriptLoaded) {
      scriptLoaded = true;
      ga4.pageView();
      for (const args of early.splice(0)) if (args[0] === 'event' && args[1] !== 'page_view') gtag(...args);
      // gtag.js (~150 KB) loads at a quiet moment; events wait in dataLayer until then
      loadScriptWhenQuiet(`https://www.googletagmanager.com/gtag/js?id=${measurementId}`);
    }
  } else {
    early.length = 0;
    w.gtag('consent', 'update', { analytics_storage: 'denied' });
    if (consent.analytics() === 'denied') dropCookies(/^_ga($|_)|^_gid$|^_gat/);
  }
};

// Page address without personal data: only utm_* and Google click ids stay in the query
const cleanLocation = () => {
  try {
    const u = new URL(window.location.href);
    const keep = new URLSearchParams();
    u.searchParams.forEach((v, k) => {
      if (/^(utm_[a-z]+|gclid|gbraid|wbraid)$/i.test(k)) keep.set(k, v.slice(0, 100));
    });
    const q = keep.toString();
    return `${u.origin}${u.pathname}${q ? `?${q}` : ''}${u.hash.split('?')[0].slice(0, 120)}`;
  } catch {
    return '';
  }
};

/** The store's settings arrived without a GA4 id: nothing is kept for later */
export function ga4Disabled() {
  gaOff = true;
  early.length = 0;
}

export function startGa4(id: unknown) {
  const mid = String(id || '').trim().toUpperCase();
  if (measurementId || !/^G-[A-Z0-9]{4,15}$/.test(mid) || !isStore()) return;
  measurementId = mid;
  const w = window as any;
  w.dataLayer = w.dataLayer || [];
  // eslint-disable-next-line prefer-rest-params
  w.gtag = function () {
    w.dataLayer.push(arguments);
  };
  w.gtag('consent', 'default', {
    analytics_storage: allowed() ? 'granted' : 'denied',
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
  });
  w.gtag('set', 'ads_data_redaction', true);
  // Page views are sent per store screen (single-page app), see ga4.pageView. Google's tag starts at the
  // 'js' command and passes over the 'config' below as a repeat, so this has to come before both;
  // otherwise the first screen is counted twice, once with the full address (?order=...)
  w.gtag('set', 'send_page_view', false);
  w.gtag('js', new Date());
  w.gtag('config', mid, { send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false });
  window.addEventListener('consent-changed', applyChoice);
  applyChoice();
  consent.setActive('analytics', 'Google Analytics');
}

const items = (list: GaItem[]) =>
  list.slice(0, 50).map((i, index) => ({
    item_id: String(i.id).slice(0, 100),
    ...(i.name ? { item_name: String(i.name).slice(0, 100) } : {}),
    ...(i.category ? { item_category: String(i.category).slice(0, 100) } : {}),
    ...(i.variant && i.variant !== 'Standard Edition' ? { item_variant: String(i.variant).slice(0, 100) } : {}),
    ...(Number.isFinite(i.price) ? { price: Math.round(Number(i.price)) } : {}),
    quantity: i.quantity || 1,
    index,
  }));
const value = (list: GaItem[]) => Math.round(list.reduce((s, i) => s + (Number(i.price) || 0) * (i.quantity || 1), 0));
const ev = (name: string, list: GaItem[], extra: Record<string, unknown> = {}) =>
  gtag('event', name, { currency: 'PKR', value: value(list), items: items(list), ...extra });

// A search word that looks like a phone number or an e-mail is not sent
const safeTerm = (t: string) => {
  const s = t.trim().slice(0, 80);
  return s.length < 2 || /@|\d{7,}/.test(s.replace(/[\s-]/g, '')) ? '' : s;
};

const SENT_KEY = 'ga_tx_v1';
const alreadySent = (tx: string) => {
  try {
    const list: string[] = JSON.parse(localStorage.getItem(SENT_KEY) || '[]');
    if (list.includes(tx)) return true;
    localStorage.setItem(SENT_KEY, JSON.stringify([...list, tx].slice(-30)));
  } catch {}
  return false;
};

export const ga4 = {
  pageView: () => gtag('event', 'page_view', { page_location: cleanLocation(), page_title: document.title.slice(0, 100) }),
  viewItemList: (listName: string, list: GaItem[]) => list.length && gtag('event', 'view_item_list', { item_list_name: listName, items: items(list) }),
  selectItem: (listName: string, item: GaItem) => gtag('event', 'select_item', { item_list_name: listName, items: items([item]) }),
  viewItem: (item: GaItem) => ev('view_item', [item]),
  search: (term: string) => {
    const t = safeTerm(term);
    if (t) gtag('event', 'search', { search_term: t });
  },
  addToCart: (item: GaItem) => ev('add_to_cart', [item]),
  removeFromCart: (item: GaItem) => ev('remove_from_cart', [item]),
  viewCart: (list: GaItem[]) => list.length && ev('view_cart', list),
  beginCheckout: (list: GaItem[]) => list.length && ev('begin_checkout', list),
  addShippingInfo: (list: GaItem[], tier: string) => ev('add_shipping_info', list, { shipping_tier: tier.slice(0, 50) }),
  addPaymentInfo: (list: GaItem[], paymentType: string) => ev('add_payment_info', list, { payment_type: paymentType.slice(0, 50) }),
  /** A placed order (not an unpaid card order); sent once per order number on this device */
  purchase: (orderNumber: string, total: number, shipping: number, list: GaItem[]) => {
    if (!orderNumber || !measurementId || !allowed() || alreadySent(orderNumber)) return;
    gtag('event', 'purchase', { transaction_id: orderNumber, currency: 'PKR', value: Math.round(total), shipping: Math.round(shipping || 0), items: items(list) });
  },
  signUp: (method: string) => gtag('event', 'sign_up', { method }),
  login: (method: string) => gtag('event', 'login', { method }),
};
