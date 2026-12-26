// How good is a listing? Worked out on the seller's own device from what is in the form (no server, no AI):
//   - listingProblems: what is missing before it can be saved or go live (each with the field it belongs to)
//   - listingQuality: 0-100 points with the next things that make it better; never needed to go live
//   - nameHints: small advice while the listing name is written
import { famousBrandIn } from './brandRules';

/** The main picture: 'none', still being checked, on pure white, another background, or a link nobody can read */
export type MainPicture = 'none' | 'checking' | 'white' | 'other' | 'unreadable';

export interface ListingDraft {
  name: string;
  price: string;
  stock: string;
  category: string;
  brandType?: 'BRANDED' | 'NONE';
  brand: string;
  images: string[];
  videoUrl: string;
  shortDescription: string;
  description: string;
  weightKg: string;
  dimensions: string;
  info: { material?: string; countryOfOrigin?: string; warranty?: string; modelNumber?: string; barcode?: string; howToUse?: string; careInstructions?: string };
  variants: { name: string; price: string; sku: string; stock: string }[];
  /** Goes by courier / is counted in pieces / is a download (src/services/productTypes.ts) */
  ships: boolean;
  countsStock: boolean;
  isDownload: boolean;
  hasDelivery: boolean;
}

export type ListingField = 'name' | 'price' | 'stock' | 'category' | 'brand' | 'pictures' | 'details' | 'variants' | 'short' | 'features' | 'weight' | 'specs' | 'video' | 'care';
export type ListingProblem = { field: ListingField; text: string };

export const NAME_MAX = 150;
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean);

const onlyDigits = (s: string) => s.length > 0 && [...s].every((c) => c >= '0' && c <= '9');

/** What stops this listing. `live`: it should be on sale (a draft needs only the basics) */
export function listingProblems(d: ListingDraft, live: boolean, main: MainPicture, keepsLivePicture = false): ListingProblem[] {
  const out: ListingProblem[] = [];
  if (d.name.trim().length < 3) out.push({ field: 'name', text: 'Write the listing name.' });
  if (!(Number(d.price) > 0)) out.push({ field: 'price', text: 'Write the price in PKR.' });
  if (d.countsStock && !d.variants.some((v) => v.name.trim()) && !onlyDigits(d.stock.trim())) out.push({ field: 'stock', text: 'Write the stock as a whole number (0 or more).' });
  if (d.category.trim().length < 2) out.push({ field: 'category', text: 'Choose a category.' });
  if (!d.brandType) out.push({ field: 'brand', text: 'Choose "Branded" or "No brand" for this product.' });
  else if (d.brandType === 'BRANDED' && d.brand.trim().length < 2) out.push({ field: 'brand', text: 'Write the brand name, or choose "No brand".' });
  else if (d.brandType === 'NONE') {
    const used = famousBrandIn(`${d.name} ${d.shortDescription}`);
    if (used) out.push({ field: 'name', text: `The listing name or description mentions "${used}". Remove the brand's name, or choose "Branded" and upload the invoice.` });
  }
  if (d.variants.some((v) => !v.name.trim() && (v.price || v.sku))) out.push({ field: 'variants', text: 'Give every variant a name, or remove the empty row.' });
  if (!live) return out;
  if (d.isDownload && !d.hasDelivery) out.push({ field: 'details', text: 'Add the download link (or the licence keys) the customer gets after paying.' });
  if (d.ships && !keepsLivePicture) {
    if (main === 'none') out.push({ field: 'pictures', text: 'Add the main picture: the product on a white background.' });
    else if (main === 'other') out.push({ field: 'pictures', text: 'The main picture (1) must have a pure white background to go live. Press "Make the background white", or use another picture.' });
    else if (main === 'unreadable') out.push({ field: 'pictures', text: 'The main picture is a link that cannot be checked. Upload the picture itself (white background).' });
  }
  return out;
}

export type QualityItem = { field: ListingField; label: string; tip: string; points: number; got: number };

/** Points of a listing, from 0 to 100, and what each part gave */
export function listingQuality(d: ListingDraft, main: MainPicture): { score: number; items: QualityItem[] } {
  const items: QualityItem[] = [];
  const add = (field: ListingField, label: string, tip: string, points: number, part: number) =>
    items.push({ field, label, tip, points, got: Math.round(points * Math.min(1, Math.max(0, part))) });
  const n = d.name.trim().length;
  add('name', 'Listing name', 'What it is + type + colour / size, 40 to 150 letters', 15, n >= 40 && n <= NAME_MAX && words(d.name).length >= 5 ? 1 : n >= 20 ? 0.6 : n >= 3 ? 0.3 : 0);
  if (d.ships) add('pictures', 'Main picture on white', 'Only the product on a pure white background', 15, main === 'white' ? 1 : 0);
  add('pictures', 'More pictures', 'At least 5: features, size, in use, what is in the box', 15, d.images.length / 5);
  add('video', 'Video', 'A short video, your own or made from the pictures', 5, d.videoUrl ? 1 : 0);
  add('short', 'Description', '2 to 3 lines: what it is and why it is good', 10, d.shortDescription.trim().length / 80);
  add('features', 'Key features', 'At least 4 lines, one feature per line', 15, d.description.split('\n').filter((l) => l.trim().length > 3).length / 4);
  add('category', 'Category', 'The right category, so customers find it', 5, d.category ? 1 : 0);
  if (d.ships) {
    const i = d.info;
    const filled = [i.material, d.dimensions, i.countryOfOrigin, i.warranty, i.modelNumber, i.barcode].filter((v) => String(v || '').trim()).length;
    add('specs', 'Specifications', 'At least 3: material, size, country, warranty, model', 10, filled / 3);
    const kg = Number(d.weightKg);
    add('weight', 'Real parcel weight', 'Weighed with the box (0.5 kg is only the starting value)', 5, kg >= 0.05 && kg !== 0.5 ? 1 : 0);
    add('care', 'How to use or care', 'A few steps; fewer questions and returns', 5, i.howToUse?.trim() || i.careInstructions?.trim() ? 1 : 0);
  }
  const all = items.reduce((s, x) => s + x.points, 0);
  const got = items.reduce((s, x) => s + x.got, 0);
  return { score: Math.round((got * 100) / all), items };
}

export const qualityWord = (score: number) => (score >= 85 ? 'Excellent' : score >= 65 ? 'Good' : score >= 40 ? 'Can be better' : 'Just started');

/** Small advice for the listing name; empty when it is fine */
export function nameHints(name: string): string[] {
  const t = name.trim();
  if (!t) return [];
  const out: string[] = [];
  const letters = t.replace(/[^A-Za-z]/g, '');
  if (t.length < 25) out.push('Short: add the type, colour, size or material.');
  if (t.length > NAME_MAX) out.push(`Long: keep it under ${NAME_MAX} letters, the most important words first.`);
  if (letters.length > 12 && letters === letters.toUpperCase()) out.push('Do not write everything in CAPITAL letters.');
  if (/\b(best|cheap(est)?|sasta|sale|offer|free delivery|100 ?% original|no\.? ?1|guaranteed?)\b/i.test(t)) out.push('Leave out words like "best", "cheap" or "sale": say what it is.');
  if (/\p{Extended_Pictographic}/u.test(t) || /[!?*#@]{2,}/.test(t)) out.push('No emoji and no rows of signs in the name.');
  return out;
}
