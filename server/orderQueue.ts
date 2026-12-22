import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

// Orders are never lost when the database cannot take them (the free Firestore daily limit is used
// up, Google is down, the internet drops for a moment). The order is kept in a file on this computer,
// the customer gets their order number at once, and every few minutes the queue is sent again
// through the normal checkout (same checks, stock, emails) with the same order number and tracking
// key. Orders that can no longer be placed (sold out meanwhile) are kept aside for the store owner.
// An order that would cost more than the customer agreed to (their code ended, a price went up) is not placed: the
// customer is asked first, and it waits here for the answer.
//
//   .private/order-queue.json   { pending, problems, asking: QueuedOrder[] }  (git-ignored)

export interface PriceQuestion {
  at: string;
  /** What the order would cost now */
  total: number;
  /** What the customer agreed to (null: not known, the order came from an older page) */
  agreed: number | null;
  why: string;
}

export interface QueuedOrder {
  id: string;
  at: string;
  body: any;
  userId: string | null;
  token: string;
  /** Order number per seller, given to the customer now and used when the order is placed */
  numbers: Record<string, string>;
  tries: number;
  lastError?: string;
  /** The total the customer saw when they ordered, or said yes to later */
  agreed?: number;
  ask?: PriceQuestion;
}

export type QueueAnswer = { state: 'NONE' | 'CANCELLED' | 'PLACED' | 'WAITING' } | { state: 'CHANGED'; ask: PriceQuestion } | { state: 'PROBLEM'; error: string };

interface QueueDeps {
  dir: string;
  /** true while the database is known to refuse requests (quota) */
  isBlocked: () => boolean;
  /** Sends one queued order through the normal checkout */
  replay: (q: QueuedOrder) => Promise<{ status: number; body: any }>;
  onPlaced?: (q: QueuedOrder, body: any) => void;
  onProblem?: (q: QueuedOrder, error: string) => void;
  /** The order would cost more now: ask the customer */
  onAsk?: (q: QueuedOrder, ask: PriceQuestion) => void;
}

const RETRY_EVERY_MS = 5 * 60_000;
/** How long a customer may think about a higher total; then the store calls */
export const ASK_DAYS = 3;

export function createOrderQueue(d: QueueDeps) {
  const file = path.join(d.dir, 'order-queue.json');
  let data: { pending: QueuedOrder[]; problems: QueuedOrder[]; asking: QueuedOrder[] } = { pending: [], problems: [], asking: [] };
  try {
    data = { pending: [], problems: [], asking: [], ...JSON.parse(fs.readFileSync(file, 'utf8')) };
  } catch {
    /* no queue yet */
  }
  const save = () => {
    try {
      fs.mkdirSync(d.dir, { recursive: true });
      fs.writeFileSync(file + '.tmp', JSON.stringify(data, null, 1));
      fs.renameSync(file + '.tmp', file);
    } catch (err) {
      console.error('[order-queue] could not save the queue file:', err);
    }
  };

  const add = (entry: Omit<QueuedOrder, 'id' | 'at' | 'tries'>): QueuedOrder => {
    const q: QueuedOrder = { ...entry, id: `q-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`, at: new Date().toISOString(), tries: 0 };
    data.pending.push(q);
    save();
    console.warn(`[order-queue] database not available: order ${Object.values(q.numbers).join(', ')} kept on this computer (${data.pending.length} waiting)`);
    setTimeout(() => void flush(), 60_000);
    return q;
  };

  const toProblems = (q: QueuedOrder, error: string) => {
    q.lastError = error.slice(0, 300);
    data.problems.push(q);
    console.error(`[order-queue] could not place ${Object.values(q.numbers).join(', ')}: ${q.lastError}`);
    d.onProblem?.(q, q.lastError);
  };

  // One order at a time, whoever asks for it (the timer, or a customer who just said yes)
  const sending = new Set<string>();
  const sendOne = async (q: QueuedOrder): Promise<'PLACED' | 'ASKED' | 'PROBLEM' | 'LATER'> => {
    if (sending.has(q.id) || !data.pending.includes(q)) return 'LATER';
    sending.add(q.id);
    try {
      q.tries++;
      let r: { status: number; body: any };
      try {
        r = await d.replay(q);
      } catch (err: any) {
        r = { status: 0, body: { error: err?.message || String(err) } };
      }
      const leave = () => (data.pending = data.pending.filter((x) => x.id !== q.id));
      if (r.status === 201) {
        leave();
        console.log(`[order-queue] placed ${Object.values(q.numbers).join(', ')} from the queue`);
        d.onPlaced?.(q, r.body);
        return 'PLACED';
      }
      if (r.status === 409 && r.body?.code === 'PRICE_HIGHER') {
        leave();
        q.ask = { at: new Date().toISOString(), total: Number(r.body.total) || 0, agreed: typeof r.body.agreed === 'number' ? r.body.agreed : null, why: String(r.body.why || '').slice(0, 300) };
        data.asking.push(q);
        console.log(`[order-queue] ${Object.values(q.numbers).join(', ')} would cost more now: the customer is asked`);
        d.onAsk?.(q, q.ask);
        return 'ASKED';
      }
      if (r.status === 400 || r.status === 401 || q.tries >= 300) {
        // Cannot be placed any more (e.g. sold out meanwhile): kept for the store owner to call the customer
        leave();
        toProblems(q, String(r.body?.error || `HTTP ${r.status}`));
        return 'PROBLEM';
      }
      q.lastError = String(r.body?.error || `HTTP ${r.status}`).slice(0, 300);
      return 'LATER';
    } finally {
      sending.delete(q.id);
      save();
    }
  };

  let flushing = false;
  const flush = async () => {
    if (flushing || !data.pending.length || d.isBlocked()) return;
    flushing = true;
    try {
      for (const q of [...data.pending]) {
        if (d.isBlocked()) break;
        if (!data.pending.includes(q)) continue;
        if ((await sendOne(q)) === 'LATER') break; // database still not available: try again later
        // Space the orders out (the checkout is rate limited per address)
        await new Promise((ok) => setTimeout(ok, 7000));
      }
    } finally {
      flushing = false;
    }
  };

  // No answer for some days: the store calls the customer, the order is not made at the higher total
  const noAnswer = () => {
    const late = data.asking.filter((q) => Date.now() - Date.parse(q.ask?.at || '') > ASK_DAYS * 86_400_000);
    if (!late.length) return;
    data.asking = data.asking.filter((q) => !late.includes(q));
    for (const q of late) toProblems(q, `The customer did not answer. It would cost PKR ${Math.round(q.ask?.total || 0)} now${q.ask?.agreed != null ? `, they agreed to PKR ${Math.round(q.ask.agreed)}` : ''}.`);
    save();
  };

  setTimeout(() => void flush(), 30_000);
  setInterval(() => {
    noAnswer();
    void flush();
  }, RETRY_EVERY_MS);

  return {
    add,
    flush,
    status: () => ({ pending: data.pending.length, problems: data.problems.length, asking: data.asking.length }),
    /** A waiting order by one of its order numbers */
    find: (orderNumber: string) => [...data.pending, ...data.asking].find((q) => Object.values(q.numbers).includes(orderNumber)),
    list: () => ({ pending: data.pending, problems: data.problems, asking: data.asking }),
    /** The customer's answer to the higher total: yes counts for exactly the total they saw */
    answer: async (q: QueuedOrder, accept: boolean, total: number): Promise<QueueAnswer> => {
      if (!q.ask || !data.asking.includes(q)) return { state: 'NONE' };
      if (accept && Math.abs(total - q.ask.total) > 0.5) return { state: 'CHANGED', ask: q.ask };
      data.asking = data.asking.filter((x) => x.id !== q.id);
      if (!accept) {
        save();
        console.log(`[order-queue] ${Object.values(q.numbers).join(', ')}: the customer said no to the new total`);
        return { state: 'CANCELLED' };
      }
      q.agreed = q.ask.total;
      q.ask = undefined;
      q.tries = 0;
      data.pending.push(q);
      save();
      if (d.isBlocked()) return { state: 'WAITING' };
      const r = await sendOne(q);
      const asked = q.ask as PriceQuestion | undefined;
      if (r === 'ASKED' && asked) return { state: 'CHANGED', ask: asked };
      if (r === 'PROBLEM') return { state: 'PROBLEM', error: q.lastError || '' };
      return { state: r === 'PLACED' ? 'PLACED' : 'WAITING' };
    },
    /** The store owner dealt with a problem order (called the customer) */
    dismissProblem: (id: string) => {
      const before = data.problems.length;
      data.problems = data.problems.filter((x) => x.id !== id);
      if (data.problems.length !== before) save();
      return before !== data.problems.length;
    },
  };
}
