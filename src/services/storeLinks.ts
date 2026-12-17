import type React from 'react';

// Real addresses for the store's public pages, so every product, category, shop and policy link is a
// normal link (<a href>) that search engines can follow, while a plain click still opens the page
// inside the app without loading it again.

/** Category page address: "Airpods & Headsets" -> airpods-and-headsets (same as catSlug in server.ts) */
export const catSlug = (name: unknown) =>
  String(name || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

export const productPath = (id: string) => `/p/${encodeURIComponent(id)}`;
export const categoryPath = (name: string) => `/c/${catSlug(name)}`;
export const shopPath = (sellerId: string) => `/s/${encodeURIComponent(sellerId)}`;

/** onClick for a link that the app opens itself. Ctrl / Cmd / Shift / middle click keep the browser's
 *  own behaviour (open in a new tab or window). */
export const spaClick =
  (open: () => void) =>
  (e: React.MouseEvent<HTMLElement>) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    open();
  };
