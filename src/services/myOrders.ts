import { auth } from '../lib/firebase';

// The signed-in customer's recent orders on this device (order number + private access token), for
// quick links and the notification bell. Every entry belongs to one account: signed out, or signed
// in as someone else, none of them show. The server checks the account on every request anyway
// (server/orderAccess.ts); this only keeps one buyer's order numbers away from the next person.

export interface SavedOrderRef {
  orderNumber: string;
  token: string;
  createdAt: string;
  uid?: string;
}

const ORDERS_KEY = 'my_orders_v1';
const SEEN_KEY = 'my_order_updates_seen_v1';
const MAX_SAVED = 40;

function readAll(): SavedOrderRef[] {
  try {
    const list = JSON.parse(localStorage.getItem(ORDERS_KEY) || '[]');
    return Array.isArray(list)
      ? list.filter((o) => o && typeof o.orderNumber === 'string' && typeof o.token === 'string')
      : [];
  } catch {
    return [];
  }
}

export function getSavedOrders(): SavedOrderRef[] {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  return readAll().filter((o) => o.uid === uid);
}

export function rememberOrder(orderNumber: string, token: string) {
  const uid = auth.currentUser?.uid;
  if (!orderNumber || !token || !uid) return;
  try {
    // Entries from before accounts were required have no owner: they are dropped
    const rest = readAll().filter((o) => o.uid && !(o.uid === uid && o.orderNumber === orderNumber));
    const next = [{ orderNumber, token, createdAt: new Date().toISOString(), uid }, ...rest].slice(0, MAX_SAVED);
    localStorage.setItem(ORDERS_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event('my-orders-changed'));
  } catch {}
}

export function tokenForOrder(orderNumber: string): string | undefined {
  return getSavedOrders().find((o) => o.orderNumber === orderNumber)?.token;
}

/** Time of the newest update the customer has already looked at */
export function getUpdatesSeenAt(): string {
  try {
    return localStorage.getItem(SEEN_KEY) || '';
  } catch {
    return '';
  }
}

export function markUpdatesSeen(at: string) {
  try {
    localStorage.setItem(SEEN_KEY, at);
  } catch {}
}
