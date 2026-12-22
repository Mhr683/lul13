import type { Product } from '../types/store';
import { isClosedAnswer } from './storeOpen';

// The shop downloads its product list without the descriptions: they were half of that download, and most visits
// need one of them or none. The product page asks for its own, the search asks for all of them the first time it
// is used. Kept per version of the product (updatedAt), so an edited product gets its new text.
const texts = new Map<string, { at?: string; text: string }>();

/** A product as the shop's list has it: it can be shown and sold, but it is not the whole record */
export const isShortCopy = (p: Product) => p.slug === undefined;

const missing = (p: Product) => p.description === undefined && isShortCopy(p);

/** The list with every description that is already here */
export const withDescriptions = (list: Product[]): Product[] =>
  texts.size
    ? list.map((p) => {
        const known = missing(p) ? texts.get(p.id) : undefined;
        return known && known.at === p.updatedAt ? { ...p, description: known.text } : p;
      })
    : list;

let running: Promise<boolean> | null = null;
/** Gets the descriptions of the whole list; true when there is something new to show */
export function loadDescriptions(list: Product[]): Promise<boolean> {
  if (running) return running;
  const without = list.filter(missing);
  if (!without.length) return Promise.resolve(false);
  // Here already (the search box in the header asked for them): nothing to download, only to show
  if (without.every((p) => texts.has(p.id) && texts.get(p.id)!.at === p.updatedAt)) return Promise.resolve(true);
  running = fetch('/api/catalog/texts', { cache: 'no-cache' })
    .then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const all = new Map(Object.entries((await res.json()).texts as Record<string, string>));
      for (const p of list) texts.set(p.id, { at: p.updatedAt, text: all.get(p.id) || '' });
      return true;
    })
    .catch((err) => {
      console.warn('Descriptions unavailable, searching names and keywords only:', err);
      return false;
    })
    .finally(() => {
      running = null;
    });
  return running;
}

/** The description of one product (its page) */
export async function loadDescription(p: Product): Promise<string> {
  const known = texts.get(p.id);
  if (known && known.at === p.updatedAt) return known.text;
  const res = await fetch(`/api/catalog/texts/${encodeURIComponent(p.id)}`);
  // While the server is off only the file with all descriptions is there (saved copy)
  if (isClosedAnswer(res) && (await loadDescriptions([p]))) return texts.get(p.id)?.text || '';
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = String((await res.json()).description || '');
  texts.set(p.id, { at: p.updatedAt, text });
  return text;
}
