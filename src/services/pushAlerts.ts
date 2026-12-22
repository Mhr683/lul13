import { auth } from '../lib/firebase';

// Notifications while the store is closed (server/pushMessages.ts sends them, public/sw-notifications.js shows them).
// Switched on only by the button; signing out ends them on this device, so the next person at a shared phone gets
// nothing. Not every browser can do it: on an iPhone the store has to be on the Home Screen first.

type Kind = 'CUSTOMER' | 'SELLER';
/** What this device gets, and for whom: "SELLER:<account>" is news of the account's shop, "CUSTOMER:<account>" of its own orders */
const KEY = 'anokha.push.for';
/** The kind the person pressed "Turn off" for: the open page stays quiet about it too */
const QUIET = 'anokha.push.quiet';
const CHECKED = 'anokha.push.checkedAt';
const WEEK = 7 * 86_400_000;

const read = (k: string) => {
  try {
    return localStorage.getItem(k) || '';
  } catch {
    return '';
  }
};
const write = (k: string, v: string) => {
  try {
    if (v) localStorage.setItem(k, v);
    else localStorage.removeItem(k);
  } catch {
    /* private mode: asked again next time */
  }
};

/** Who gets messages on this device changed: every switch on the page shows it */
export const PUSH_CHANGED = 'anokha-push-changed';
const setOwner = (owner: string) => {
  write(KEY, owner);
  window.dispatchEvent(new Event(PUSH_CHANGED));
};

export const pushSupported = () => typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window;
/** This device gets this kind of messages for this account */
export const pushIsOn = (uid: string | undefined | null, kind: Kind) => Boolean(uid) && pushSupported() && Notification.permission === 'granted' && read(KEY) === `${kind}:${uid}`;

/** The store itself sends the shop's news to this device: the open Seller Center then shows none of its own */
export const shopPushIsOn = () => pushIsOn(auth.currentUser?.uid, 'SELLER');
export const alertsQuiet = (kind: Kind) => read(QUIET) === kind;

// Never registers a second service worker: the app's own one (sw.js, src/main.tsx) shows the messages
const worker = async (): Promise<ServiceWorkerRegistration | null> =>
  Promise.race([navigator.serviceWorker.ready, new Promise<null>((r) => setTimeout(() => r(null), 8000))]);

const call = async (url: string, body?: unknown) => {
  const token = await auth.currentUser?.getIdToken();
  const res = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error || 'Could not reach the store. Please try again.');
  return data;
};

const bytesOf = (base64url: string) => {
  const s = atob(base64url.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(base64url.length / 4) * 4, '='));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};
const sameKey = (a: ArrayBuffer | null | undefined, b: Uint8Array) => {
  const x = a ? new Uint8Array(a) : null;
  return Boolean(x) && x!.length === b.length && x!.every((v, i) => v === b[i]);
};

const subscribe = async (uid: string, kind: Kind) => {
  const reg = await worker();
  if (!reg) throw new Error('This browser is not ready yet. Please open the page again.');
  const { key } = await call('/api/push/key');
  if (!key) throw new Error('Notifications are not available right now.');
  const wanted = bytesOf(key);
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub.options.applicationServerKey, wanted)) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: wanted });
  await call('/api/push/on', { kind, subscription: sub.toJSON() });
  setOwner(`${kind}:${uid}`);
  write(CHECKED, String(Date.now()));
};

/** After the button: asks the browser for the permission, then tells the store. The error text can be shown as it is */
export async function turnPushOn(kind: Kind): Promise<{ on: boolean; error?: string }> {
  const uid = auth.currentUser?.uid;
  if (!uid || !pushSupported()) return { on: false, error: 'This browser cannot show notifications.' };
  if ((await Notification.requestPermission()) !== 'granted') return { on: false, error: 'Notifications were not allowed.' };
  try {
    await subscribe(uid, kind);
    write(QUIET, '');
    return { on: true };
  } catch (err: any) {
    // The browser's own errors (AbortError ...) say nothing a customer understands
    return { on: false, error: err instanceof DOMException ? 'Your browser could not switch notifications on. Please try again later.' : err?.message };
  }
}

/** Ends them on this device. Works without the store too: an ended address takes no more messages */
export async function turnPushOff(byButton = false): Promise<void> {
  if (!read(KEY)) return;
  if (byButton) write(QUIET, read(KEY).split(':')[0]);
  const end = async () => {
    if (!pushSupported()) return;
    const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
    if (!sub) return;
    const told = call('/api/push/off', { endpoint: sub.endpoint }).catch(() => {});
    await Promise.all([told, sub.unsubscribe()]);
  };
  // Signing out waits for this, so never long; the page says "off" only afterwards
  await Promise.race([end().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
  setOwner('');
}

/** Once a week: browsers change the address by themselves, and the store's key can be a new one */
export async function keepPushAlive(uid: string, kind: Kind): Promise<void> {
  if (!pushIsOn(uid, kind)) return;
  try {
    const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
    if (sub && Date.now() - Number(read(CHECKED) || 0) < WEEK) return;
    await subscribe(uid, kind);
  } catch {
    /* tried again at the next visit */
  }
}
