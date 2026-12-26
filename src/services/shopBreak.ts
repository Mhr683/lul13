// A shop takes a break (holiday, illness, Eid): from the first day until the day it opens again nobody can buy from it.
// Used by Seller Center (the form), the store (what customers read) and the server (server/shopBreak.ts).
// Days are days in Pakistan, written as 2027-01-05.

export interface ShopBreak {
  /** first day of the break */
  from: string;
  /** first day the shop is open again */
  backOn: string;
  /** a line for customers on the shop page */
  note?: string;
  setAt?: string;
}

export const MAX_BREAK_DAYS = 60;
export const MAX_AHEAD_DAYS = 90;
export const MAX_BREAK_NOTE = 140;

const DAY_MS = 86_400_000;
const at = (day: string) => Date.parse(`${day}T00:00:00Z`);

/** Today in Pakistan */
export const pkDay = (t: number = Date.now()): string => new Date(t + 5 * 3_600_000).toISOString().slice(0, 10);
export const addDays = (day: string, n: number): string => new Date(at(day) + n * DAY_MS).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string): number => Math.round((at(b) - at(a)) / DAY_MS);
/** A day that exists (31 February does not) */
export const isDay = (v: unknown): v is string => typeof v === 'string' && v.length === 10 && Number.isFinite(at(v)) && new Date(at(v)).toISOString().slice(0, 10) === v;
/** "5 January" */
export const dayText = (day: string): string => (isDay(day) ? new Date(at(day)).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long' }) : '');

export const breakState = (b: ShopBreak | null | undefined, today: string = pkDay()): 'NONE' | 'PLANNED' | 'NOW' => {
  if (!b || !isDay(b.from) || !isDay(b.backOn) || today >= b.backOn) return 'NONE';
  return today < b.from ? 'PLANNED' : 'NOW';
};

/** On a button or beside the stock: "Sold out", or when its shop opens again */
export const soldOutText = (p: { shopBackOn?: string }, otherwise = 'Sold out') => (p.shopBackOn ? `Back on ${dayText(p.shopBackOn)}` : otherwise);

export function checkBreak(body: any, today: string = pkDay()): { error: string } | { value: { from: string; backOn: string; note: string } } {
  const from = body?.from ? String(body.from) : today;
  const backOn = String(body?.backOn || '');
  if (!isDay(from)) return { error: 'Choose the first day of the break.' };
  if (!isDay(backOn)) return { error: 'Choose the day your shop opens again.' };
  if (from < today) return { error: 'The first day of the break is already over. Choose today or a later day.' };
  if (daysBetween(today, from) > MAX_AHEAD_DAYS) return { error: `A break can be planned at most ${MAX_AHEAD_DAYS} days ahead.` };
  if (backOn <= from) return { error: 'The shop has to open again after the first day of the break.' };
  if (daysBetween(from, backOn) > MAX_BREAK_DAYS) return { error: `A break can last at most ${MAX_BREAK_DAYS} days. You can start a new one afterwards.` };
  const note = String(body?.note ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_BREAK_NOTE);
  return { value: { from, backOn, note } };
}
