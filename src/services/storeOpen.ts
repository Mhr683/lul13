import { useEffect, useSyncExternalStore } from 'react';

// Can orders be taken right now? The store's server runs on one computer. While that computer is off, a
// small Cloudflare Worker (edge/shop-window) shows the last saved copy of the public pages, so people can
// still look around. Nothing can be bought from a saved copy: orders are made only by the server, which
// checks price and stock itself. The Worker marks its answers with "x-store-closed: <time of the copy>".

/** Marks an answer that did not come from the store's own server */
const CLOSED_HEADER = 'x-store-closed';

export const ORDERS_CLOSED = 'Orders are closed right now';
/** An order was on its way when the store went off: it may or may not have arrived */
export const ORDER_INTERRUPTED =
  'The connection to the store was lost while your order was being sent. If it went through, you will get an e-mail. Please keep this page open and press the button again when checkout opens: the same order is never made twice.';

type State = { closed: boolean; asOf: string; sending: boolean };
const OPEN: State = { closed: false, asOf: '', sending: false };
let state = OPEN;
const listeners = new Set<() => void>();
const set = (next: State) => {
  if (next.closed === state.closed && next.asOf === state.asOf && next.sending === state.sending) return;
  const opened = state.closed && !next.closed;
  state = next;
  listeners.forEach((f) => f());
  watch();
  // The store is back: StoreContext gets the current prices and stock
  if (opened) window.dispatchEvent(new Event(STORE_OPENED));
};
export const STORE_OPENED = 'store-opened';

/** A saved copy, or Cloudflare's own "server not reachable" page. The store's own 503 ("busy") is not that. */
export const isClosedAnswer = (res: Response) =>
  res.headers.has(CLOSED_HEADER) || res.status === 502 || res.status === 504 || (res.status >= 520 && res.status <= 530);

/** Looks at an answer of the store and remembers what it says; true when the store is closed.
 *  `sending`: it is the answer to an order. */
export function noteAnswer(res: Response, sending = false): boolean {
  if (isClosedAnswer(res)) {
    set({ closed: true, asOf: res.headers.get(CLOSED_HEADER) || state.asOf, sending: sending || state.sending });
    return true;
  }
  if (res.ok) set(OPEN);
  return false;
}

/** Asks the server (a few bytes, no database). No connection at all is the visitor's own internet: nothing changes. */
export async function checkOpen(): Promise<void> {
  try {
    noteAnswer(await fetch('/api/health', { cache: 'no-store' }));
  } catch {}
}

// While closed: after 4 seconds (a single lost answer is not a closed store), every 30 seconds for the first five
// minutes, then every two minutes, only in a tab somebody looks at
let timer: ReturnType<typeof setTimeout> | null = null;
let asked = 0;
function watch() {
  if (!state.closed) {
    if (timer) clearTimeout(timer);
    timer = null;
    asked = 0;
    return;
  }
  if (timer) return;
  timer = setTimeout(async () => {
    asked++;
    if (document.visibilityState === 'visible') await checkOpen();
    timer = null;
    watch();
  }, asked === 0 ? 4_000 : asked < 11 ? 30_000 : 120_000);
}

const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
};
const snapshot = () => state;

/** asOf: the time of the saved copy (ISO), when known. sending: an order was on its way when it closed. */
export const useStoreClosed = (): State => useSyncExternalStore(subscribe, snapshot);

/** Asks once each time `when` becomes true (checkout opened), so nobody fills in a form that cannot be sent */
export function useCheckOpen(when: boolean) {
  useEffect(() => {
    if (when) checkOpen();
  }, [when]);
}
