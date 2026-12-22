// How a seller's shop page looks (server/shopDesign.ts keeps it, src/components/SellerShopPage.tsx shows it). Every part is
// optional: a shop without a design looks as it always did. The same reading is used by the form and the server.

/** White text is readable on each of them (contrast 4.5 : 1 or more) */
export const SHOP_COLOURS = [
  { id: 'green', name: 'Green', hex: '#0E7A43' },
  { id: 'teal', name: 'Teal', hex: '#0F766E' },
  { id: 'blue', name: 'Blue', hex: '#1D4ED8' },
  { id: 'navy', name: 'Navy', hex: '#1E3A5F' },
  { id: 'purple', name: 'Purple', hex: '#6D28D9' },
  { id: 'pink', name: 'Pink', hex: '#BE185D' },
  { id: 'red', name: 'Red', hex: '#B91C1C' },
  { id: 'brown', name: 'Brown', hex: '#7C4A21' },
] as const;

export interface ShopPageText {
  title: string;
  text: string;
}
export interface ShopDesign {
  colour?: string;
  headline?: string;
  intro?: string;
  /** Products shown first, in this order */
  featured?: string[];
  featuredTitle?: string;
  pages?: ShopPageText[];
}

export const DESIGN_LIMITS = { headline: 80, intro: 400, featured: 8, featuredTitle: 40, pages: 4, pageTitle: 30, pageText: 3000 };

export const colourOf = (d?: ShopDesign | null) => SHOP_COLOURS.find((c) => c.id === d?.colour)?.hex || '';

const oneLine = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim();
const lines = (v: unknown) =>
  String(v ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/** Every word a customer would read */
export const designTexts = (d: ShopDesign) => [d.headline, d.intro, d.featuredTitle, ...(d.pages || []).flatMap((p) => [p.title, p.text])].filter((x): x is string => Boolean(x));

/** Only the known parts, tidied; empty ones are left out. A sentence for the seller when something is wrong */
export function readDesign(raw: unknown, isOwn: (productId: string) => boolean): { design: ShopDesign } | { error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { error: 'The look of the shop is missing.' };
  const r = raw as Record<string, unknown>;
  const L = DESIGN_LIMITS;
  const design: ShopDesign = {};
  if (r.colour) {
    if (!SHOP_COLOURS.some((c) => c.id === r.colour)) return { error: 'Please choose one of the colours.' };
    design.colour = String(r.colour);
  }
  const headline = oneLine(r.headline);
  if (headline.length > L.headline) return { error: `The welcome line can have ${L.headline} letters.` };
  if (headline) design.headline = headline;
  const intro = lines(r.intro);
  if (intro.length > L.intro) return { error: `The welcome text can have ${L.intro} letters.` };
  if (intro) design.intro = intro;

  const featured = [...new Set((Array.isArray(r.featured) ? r.featured : []).slice(0, 100).map((x) => String(x)))];
  if (featured.length > L.featured) return { error: `You can show ${L.featured} products first.` };
  if (!featured.every(isOwn)) return { error: 'Only products of your own shop can be shown first.' };
  if (featured.length) {
    design.featured = featured;
    const title = oneLine(r.featuredTitle);
    if (title.length > L.featuredTitle) return { error: `The heading above these products can have ${L.featuredTitle} letters.` };
    if (title) design.featuredTitle = title;
  }

  const pages: ShopPageText[] = [];
  for (const p of (Array.isArray(r.pages) ? r.pages : []).slice(0, 50)) {
    const title = oneLine(p?.title);
    const text = lines(p?.text);
    if (!title && !text) continue;
    if (!title) return { error: 'Please give every page a name.' };
    if (!text) return { error: `The page "${title.slice(0, L.pageTitle)}" is empty. Please write its text or remove it.` };
    if (title.length > L.pageTitle) return { error: `The name of a page can have ${L.pageTitle} letters.` };
    if (text.length > L.pageText) return { error: `The page "${title}" is too long: ${L.pageText} letters at most.` };
    if (title.toLowerCase() === 'products' || pages.some((x) => x.title.toLowerCase() === title.toLowerCase())) return { error: `There is already a page called "${title}".` };
    pages.push({ title, text });
  }
  if (pages.length > L.pages) return { error: `A shop can have ${L.pages} pages of its own.` };
  if (pages.length) design.pages = pages;
  return { design };
}

/** The parts are always read in the same order, so the text of two equal designs is equal */
export const sameDesign = (a: ShopDesign, b: ShopDesign) => JSON.stringify(a) === JSON.stringify(b);
export const isPlain = (d?: ShopDesign | null) => !d || !Object.keys(d).length;

/** A page's text as paragraphs and lists (lines that start with "- ") */
export function textBlocks(text: string): Array<{ list: string[] } | { p: string }> {
  const out: Array<{ list: string[] } | { p: string }> = [];
  for (const block of text.split(/\n{2,}/)) {
    let words: string[] = [];
    const flush = () => {
      if (words.length) out.push({ p: words.join('\n') });
      words = [];
    };
    for (const line of block.split('\n')) {
      const item = /^\s*[-•]\s+(.+)$/.exec(line)?.[1];
      if (!item) {
        words.push(line);
        continue;
      }
      flush();
      const last = out[out.length - 1];
      if (last && 'list' in last) last.list.push(item);
      else out.push({ list: [item] });
    }
    flush();
  }
  return out;
}
