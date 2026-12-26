// What the owner switched off in Admin → Control: functions of the four programs (customer website, Seller Center,
// Admin, AI Marketing app). Everything is on until the owner switches it off.
//
//   off     off for everyone
//   shops   per shop: off although it is on for everyone, or on although it is off for everyone (Seller Center only)
//   staff   sections of Admin that a team role may not open (src/services/adminRoles.ts says which it has at all)
//
// Saved in Firestore control_center/switches by server/controlCenter.ts. The copy in .private is read at start, so what
// is off stays off even when the database does not answer. No question to the database per request.
import fs from 'fs';
import path from 'path';
import { ADMIN_TABS, ROLE_LABELS, type AdminTab } from '../src/services/adminRoles';
import { FUNCTIONS, functionById } from './controlCatalog';

const FILE = path.join(process.cwd(), '.private', 'function-switches.json');

export interface ShopSwitches {
  off: string[];
  on: string[];
}
export interface Switches {
  off: string[];
  shops: Record<string, ShopSwitches>;
  staff: Record<string, AdminTab[]>;
}

const known = (v: unknown, ok: (id: string) => boolean): string[] => (Array.isArray(v) ? [...new Set(v.map(String))].filter(ok) : []);
const perShop = (id: string) => functionById(id)?.shops === true;

export function cleanSwitches(x: any): Switches {
  const shops: Record<string, ShopSwitches> = {};
  for (const [id, s] of Object.entries((x?.shops || {}) as Record<string, any>).slice(0, 2000)) {
    if (!/^[\w-]{1,128}$/.test(id) || id === '__proto__') continue;
    const off = known(s?.off, perShop);
    const on = known(s?.on, perShop).filter((f) => !off.includes(f));
    if (off.length || on.length) shops[id] = { off, on };
  }
  const staff: Record<string, AdminTab[]> = {};
  for (const role of Object.keys(ROLE_LABELS)) {
    if (role === 'SUPER_ADMIN') continue; // the owner is never locked out
    const closed = known(x?.staff?.[role], (t) => (ADMIN_TABS as string[]).includes(t)) as AdminTab[];
    if (closed.length) staff[role] = closed;
  }
  return { off: known(x?.off, (id) => Boolean(functionById(id))), shops, staff };
}

let saved: Switches = { off: [], shops: {}, staff: {} };
try {
  saved = cleanSwitches(JSON.parse(fs.readFileSync(FILE, 'utf-8')));
} catch {
  /* nothing was ever switched off */
}

export const switches = (): Switches => structuredClone(saved);

export function useSwitches(x: unknown) {
  saved = cleanSwitches(x);
  try {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFileSync(`${FILE}.new`, JSON.stringify(saved));
    fs.renameSync(`${FILE}.new`, FILE);
  } catch (err: any) {
    console.warn('[control] switches not copied to the disk:', err?.message);
  }
}

/** May this function be used now (by this shop)? */
export function fnOn(id: string, shopId = ''): boolean {
  const shop = shopId && Object.hasOwn(saved.shops, shopId) ? saved.shops[shopId] : null;
  if (shop?.off.includes(id)) return false;
  if (shop?.on.includes(id)) return true;
  return !saved.off.includes(id);
}

/** Is this section of Admin closed for this team role? */
export const sectionClosed = (role: string | null | undefined, tab: string): boolean =>
  (saved.staff[String(role || '').toUpperCase()] || []).includes(tab as AdminTab);
export const closedSections = (role: string | null | undefined): AdminTab[] => [...(saved.staff[String(role || '').toUpperCase()] || [])];

/** What the pages of customers hide: only names of functions, nothing about a shop or the team */
export const offForPages = (): string[] => saved.off.filter((id) => id.startsWith('store.') || id === 'seller.apply');
/** What Seller Center hides for this shop, with the names for the line that says so */
export const offForShop = (shopId: string): { id: string; name: string }[] => FUNCTIONS.filter((f) => f.shops && !fnOn(f.id, shopId)).map(({ id, name }) => ({ id, name }));
/** What the AI Marketing app may not do, with the names for its pages */
export const offForMarketing = (): { id: string; name: string }[] => FUNCTIONS.filter((f) => f.program === 'marketing' && !fnOn(f.id)).map(({ id, name }) => ({ id, name }));

export const SWITCHED_OFF = 'SWITCHED_OFF';
/** What the person reads when they try a function that is off */
export const offText = (id: string) => functionById(id)?.say || 'The store has switched this off for now.';
