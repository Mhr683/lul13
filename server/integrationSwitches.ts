// What the owner switched or entered in Admin → Integrations for services the store itself loads or calls:
//  - on / off (Google Analytics, Meta and TikTok Pixel, Clarity, IndexNow, Google's numbers, WhatsApp...)
//  - the public ids of Google Analytics, Clarity and the TikTok Pixel (before: only in .env)
//
// Saved in Firestore integration_status/settings (off, ids) by server/integrations.ts. A copy in .private is
// read at start, so what the owner switched off stays off even when the database does not answer.
import fs from 'fs';
import path from 'path';
import { STORE_SWITCHES } from '../src/data/integrationCatalog';

const FILE = path.join(process.cwd(), '.private', 'integration-switches.json');
const env = (k: string) => String(process.env[k] || '').trim();

/** Ids that every visitor's browser gets anyway: public, not secrets */
const ID_RULES: Record<string, { env: string; re: RegExp; upper?: boolean }> = {
  ga4: { env: 'GA4_MEASUREMENT_ID', re: /^G-[A-Z0-9]{4,15}$/i, upper: true },
  clarity: { env: 'CLARITY_PROJECT_ID', re: /^[a-z0-9]{6,20}$/i },
  tiktok_pixel: { env: 'TIKTOK_PIXEL_ID', re: /^[A-Z0-9]{10,30}$/i, upper: true },
  meta_pixel: { env: 'META_PIXEL_ID', re: /^\d{6,20}$/ },
};
const cleanId = (id: string, v: unknown) => {
  const rule = ID_RULES[id];
  const s = String(v ?? '').trim();
  return rule?.re.test(s) ? (rule.upper ? s.toUpperCase() : s) : '';
};
/** Ids that can be entered in Admin (the Meta Pixel belongs to its server key, so it stays in .env) */
export const EDITABLE_IDS = ['ga4', 'clarity', 'tiktok_pixel'];

type Saved = { off: string[]; ids: Record<string, string> };
const cleanSaved = (x: any): Saved => ({
  off: STORE_SWITCHES.filter((id) => Array.isArray(x?.off) && x.off.includes(id)),
  ids: Object.fromEntries(EDITABLE_IDS.filter((id) => typeof x?.ids?.[id] === 'string').map((id) => [id, cleanId(id, x.ids[id])])),
});

let saved: Saved = { off: [], ids: {} };
try {
  saved = cleanSaved(JSON.parse(fs.readFileSync(FILE, 'utf-8')));
} catch {
  /* nothing was ever changed here */
}

/** May the store use this service now? */
export const isOn = (id: string) => !saved.off.includes(id);
export const switchSettings = (): Saved => ({ off: [...saved.off], ids: { ...saved.ids } });
export function useSwitchSettings(x: unknown) {
  saved = cleanSaved(x);
  try {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(saved));
  } catch (err: any) {
    console.warn('[integrations] switches not copied to the disk:', err?.message);
  }
}

export const validId = cleanId;
/** The id in use: what the owner entered ('' = disconnected), otherwise the one from .env */
export const publicId = (id: string) => saved.ids[id] ?? cleanId(id, env(ID_RULES[id]?.env || ''));
/** The id the store may load now: nothing while the service is switched off */
export const tagId = (id: string) => (isOn(id) ? publicId(id) : '');
