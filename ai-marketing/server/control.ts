// What the owner switched off for this app in the store: Admin → Control → AI Marketing (server/controlCatalog.ts there).
// Both processes (web server and worker) ask the store every 30 seconds. While the store does not answer, the last answer
// stays in use; it is also kept in a file, so a restart cannot switch anything on by itself.
import fs from 'fs';
import path from 'path';
import type express from 'express';
import { env } from './env';
import { store } from './store';

type Off = { id: string; name: string };
const EVERY_MS = 30_000;
const file = () => path.join(env.dataDir, 'switches.json');
const clean = (x: unknown): Off[] =>
  Array.isArray(x) ? x.filter((o) => /^marketing\.[a-zA-Z]{2,40}$/.test(String(o?.id))).map((o) => ({ id: String(o.id), name: String(o.name || o.id).slice(0, 120) })) : [];

let off: Off[] = [];

/** May this function be used now? (publish, autopilot, productPosts, dailyVideo, byHand, aiTexts, ...) */
export const fnOn = (id: string) => !off.some((o) => o.id === `marketing.${id}`);
export const offList = (): Off[] => off;
export const offText = (id: string) =>
  `"${off.find((o) => o.id === `marketing.${id}`)?.name || id}" is switched off. The owner can switch it on in the store: Admin → Control → AI Marketing.`;

/** In front of a route: refuses while the function is off */
export const can =
  (...idsOf: string[]): express.RequestHandler =>
  (_req, res, next) => {
    const closed = idsOf.find((id) => !fnOn(id));
    return closed ? res.status(403).json({ error: offText(closed), code: 'SWITCHED_OFF' }) : next();
  };

export function useOffList(list: unknown) {
  const next = clean(list);
  if (JSON.stringify(next) === JSON.stringify(off)) return;
  off = next;
  console.log(`[control] switched off: ${off.map((o) => o.id).join(', ') || 'nothing'}`);
  try {
    const tmp = `${file()}.${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(off));
    fs.renameSync(tmp, file());
  } catch (e: any) {
    console.warn('[control] not kept on the disk:', e?.message);
  }
}

let quiet = false;
export async function askStore() {
  try {
    useOffList(await store.switchedOff());
    quiet = false;
  } catch (e: any) {
    if (!quiet) console.warn('[control] the store did not answer, the last switches stay in use:', e?.message);
    quiet = true;
  }
}

/** Reads the last answer from the disk at once, then asks the store now and every 30 seconds */
export async function startControl() {
  try {
    off = clean(JSON.parse(fs.readFileSync(file(), 'utf8')));
  } catch {
    /* nothing was ever switched off */
  }
  setInterval(askStore, EVERY_MS).unref();
  await askStore();
}
