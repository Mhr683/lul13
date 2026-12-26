// AI writing and pictures (Google Gemini). Each use counts toward the workspace's monthly AI limit.
import { GoogleGenAI, Type } from '@google/genai';
import { env } from './env';
import type { StoreProduct } from './store';

const TEXT_MODEL = process.env.MARKETING_TEXT_MODEL || 'gemini-3.1-flash-lite';
const IMAGE_MODEL = process.env.MARKETING_IMAGE_MODEL || 'gemini-2.5-flash-image';

let client: GoogleGenAI | null = null;
const ai = () => {
  if (!env.geminiKey) throw new Error('AI is not set up (GEMINI_API_KEY missing in ai-marketing/.env).');
  return (client ||= new GoogleGenAI({ apiKey: env.geminiKey }));
};

const RULES = `Rules you must always follow:
- Never invent prices, discounts, offers, delivery promises or guarantees; use only the facts given.
- No medical, health or "cure" claims. No other brands' names.
- Write the language the instructions ask for; if none, Roman Urdu (Urdu in English letters) with simple English words.
- Short lines, a few fitting emojis, then 3-6 relevant hashtags.`;

export type CaptionSet = { caption: string; hashtags: string[]; perPlatform: Record<string, string> };

/** Captions for a post: one main caption and a short version per chosen platform */
export async function writeCaptions(o: { products: StoreProduct[]; instructions: string; platforms: string[]; brand: string; standing?: string }): Promise<CaptionSet> {
  const facts = o.products
    .map(
      (p, i) =>
        `Product ${i + 1}: ${p.name}\nPrice: ${p.currency} ${p.price.toLocaleString('en-PK')}${p.compareAtPrice ? ` (was ${p.compareAtPrice.toLocaleString('en-PK')}, ${p.discountPercent}% off)` : ''}\nCategory: ${p.category}${p.cod === false ? '\nPayment: in advance only (never write Cash on Delivery or COD for this product)' : ''}\nAbout: ${(p.description || p.shortDescription || '').slice(0, 800)}\nLink: ${p.url}`
    )
    .join('\n\n');
  const prompt = `You write social media posts for ${o.brand}.
${RULES}
${o.standing ? `Standing instructions of the business (follow them):\n${o.standing}\n` : ''}
The owner's instructions for this post (follow them exactly): ${o.instructions || '(none: write an attractive product post)'}

${facts || '(no product: write about the business itself)'}

Platforms: ${o.platforms.join(', ') || 'FACEBOOK'}. For TIKTOK and INSTAGRAM keep it shorter; for X stay under 260 characters; for YOUTUBE write a title on the first line.`;
  const r = await ai().models.generateContent({
    model: TEXT_MODEL,
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: { caption: { type: Type.STRING }, hashtags: { type: Type.ARRAY, items: { type: Type.STRING } } },
        required: ['caption', 'hashtags'],
      },
      // a stuck answer must not hold the page (the web address cuts requests at 100 seconds)
      maxOutputTokens: 1500,
      abortSignal: AbortSignal.timeout(45_000),
    },
  });
  let j: any;
  try {
    j = JSON.parse(r.text || '{}');
  } catch {
    throw new Error('The AI answer was cut off. Press "Write with AI" again.');
  }
  if (!j.caption) throw new Error('The AI wrote nothing. Press "Write with AI" again.');
  return { caption: String(j.caption).slice(0, 3000), hashtags: (j.hashtags || []).map(String).slice(0, 8), perPlatform: {} };
}

/** A marketing picture from a description (optionally starting from a product picture) */
export async function makeImage(o: { prompt: string; base?: { buf: Buffer; type: string } }): Promise<Buffer> {
  const parts: any[] = [];
  if (o.base) parts.push({ inlineData: { mimeType: o.base.type, data: o.base.buf.toString('base64') } });
  parts.push({
    text: `${o.prompt}\nSquare 1:1 advertising picture for social media. Keep the product exactly as it is (shape, colours, details). No text, no logos, no brand names, no watermarks.`,
  });
  const r = await ai().models.generateContent({ model: IMAGE_MODEL, contents: [{ role: 'user', parts }], config: { abortSignal: AbortSignal.timeout(90_000) } });
  const img = r.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData?.data);
  if (!img?.inlineData?.data) throw new Error('The AI did not return a picture. Try other words.');
  return Buffer.from(img.inlineData.data, 'base64');
}
