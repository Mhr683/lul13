// Private keys that arrive in a link: the order's access token of the tracking link
// (/track?order=..&token=..) and the "finish my order" key of the cart reminder e-mail (/?cart=..).
// Analytics and advertising tags (Google Analytics, Meta, TikTok, Clarity) send the page address with
// their events, so on the customer store these keys are taken out of the address bar as soon as the
// page starts, before any tag can read it. The screens that need them read them here instead. The
// order token is kept for this browser tab only (a refresh of the tracking page still works) and is
// only given out for the order number of the same link; the cart key is used once.

const STORE = 'link_keys_v1';
type Kept = { token?: string; tokenOrder?: string; cart?: string };
let kept: Kept = {};

const isStore = () => !/^\/(seller|admin)(\/|$)/i.test(window.location.pathname) && !/^(seller|admin)\./i.test(window.location.hostname);
const save = () => {
  try {
    sessionStorage.setItem(STORE, JSON.stringify(kept));
  } catch {
    /* private mode: kept in memory for this page only */
  }
};

/** Runs once when the page starts (src/main.tsx), before the store and its tags load */
export function takeLinkSecrets() {
  if (typeof window === 'undefined' || !isStore()) return;
  try {
    const old = JSON.parse(sessionStorage.getItem(STORE) || '{}');
    if (old && typeof old === 'object') kept = old;
  } catch {
    kept = {};
  }
  try {
    const url = new URL(window.location.href);
    const token = url.searchParams.get('token');
    const cart = url.searchParams.get('cart');
    if (token === null && cart === null) return;
    if (token !== null) {
      url.searchParams.delete('token');
      const order = (url.searchParams.get('order') || '').trim().toUpperCase();
      kept.token = token.slice(0, 200);
      kept.tokenOrder = order.slice(0, 60);
    }
    if (cart !== null) {
      url.searchParams.delete('cart');
      kept.cart = cart.slice(0, 200);
    }
    save();
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  } catch {
    /* an odd address is left as it is */
  }
}

/** The tracking link's token, only for the order number that came with it */
export function linkOrderToken(orderNumber: string | null | undefined): string {
  const order = String(orderNumber || '').trim().toUpperCase();
  return order && kept.token && kept.tokenOrder === order ? kept.token : '';
}

/** The cart reminder's key, given out once */
export function takeLinkCartKey(): string {
  const key = kept.cart || '';
  if (key) {
    delete kept.cart;
    save();
  }
  return key;
}
