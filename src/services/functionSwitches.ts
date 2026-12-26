import React, { useSyncExternalStore } from 'react';

// Functions the owner switched off in Admin → Control (server/controlCatalog.ts has the list). The server refuses them;
// here the pages only hide their buttons. Two lists: "store.*" for everybody (/api/catalog/bootstrap) and "seller.*" for
// the shop that is signed in (/api/seller/me). The first one is kept on the device, so nothing flashes up at the start.

const KEY = 'store_functions_off_v1';
const words = (x: unknown): string[] => (Array.isArray(x) ? x.map(String).filter((s) => /^[a-zA-Z.]{3,60}$/.test(s)) : []);

let pages = new Set<string>();
let shop = new Set<string>();
try {
  pages = new Set(words(JSON.parse(localStorage.getItem(KEY) || '[]')));
} catch {}

const listeners = new Set<() => void>();
const same = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every((x) => b.has(x));
const tell = () => listeners.forEach((f) => f());

export const isOff = (id: string) => pages.has(id) || shop.has(id);
export function onSwitchesChanged(f: () => void) {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
}

export function setPagesOff(list: unknown) {
  const next = new Set(words(list));
  if (same(next, pages)) return;
  pages = next;
  try {
    localStorage.setItem(KEY, JSON.stringify([...next]));
  } catch {}
  tell();
}
export function setShopOff(list: unknown) {
  const next = new Set(words(list));
  if (same(next, shop)) return;
  shop = next;
  tell();
}

/** True while the owner has this function switched off */
export const useOff = (id: string) => useSyncExternalStore(onSwitchesChanged, () => isOff(id));

/** The component, or nothing while its function is switched off */
export function controlled<P extends object>(id: string, Open: React.ComponentType<P>): React.FC<P> {
  const Controlled: React.FC<P> = (props) => (useOff(id) ? null : React.createElement(Open, props));
  return Controlled;
}
