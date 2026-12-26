// Which slides the home page hero shows, and in what order. Shared by the store (HeroSlider) and the
// server, which draws the first slide's picture into the page before the app has loaded, so both
// always pick the same picture.
import type { Campaign } from './promotions';
import { typeInfo } from './productTypes';
import { codForProduct, codName } from './codLimit';

export type HeroKind = 'CAMPAIGN' | 'FLASH' | 'VIDEO' | 'SALE' | 'NEW' | 'STORE';

type HeroProduct = {
  id: string;
  name: string;
  status: string;
  stock: number;
  price: number;
  compareAtPrice?: number;
  primaryImage?: string;
  videoUrl?: string;
  productType?: string;
  bestSeller?: boolean;
  featured?: boolean;
  createdAt?: string;
  flashEndsAt?: string;
  flashActive?: boolean;
};

type HeroSettings = {
  domesticFreeShippingThreshold?: number;
  codEnabled?: boolean;
  codMaxOrder?: number;
  heroEyebrow?: string;
  heroTitle?: string;
  heroSubtitle?: string;
  heroImageUrl?: string;
  tagline?: string;
  storeName?: string;
};

export type HeroSlideData<T> = {
  key: string;
  kind: HeroKind;
  badge: string;
  title: string;
  subtitle?: string;
  image?: string;
  video?: string;
  price?: number;
  oldPrice?: number;
  endsAt?: string;
  // Offers shown as chips on a product ad (free delivery, Cash on Delivery, best seller)
  promos?: string[];
  cta: string;
  accent: string;
  product?: T;
  campaign?: Campaign;
};

export const isDirectVideo = (u?: string) => !!u && (/\.(mp4|webm|mov)(\?|#|$)/i.test(u) || /^\/media\/[\w.-]+\.(mp4|webm|mov)$/i.test(u));
export const pctOff = (price: number, old?: number) => (old && old > price ? Math.round(((old - price) / old) * 100) : 0);

/** The hero's slides: live campaigns, flash deals, product videos, big discounts, new arrivals, the store */
export function heroSlides<T extends HeroProduct>(products: T[], campaigns: Campaign[], settings: HeroSettings): HeroSlideData<T>[] {
  const live = products.filter((p) => p.status === 'ACTIVE' && p.stock > 0 && p.primaryImage);
  const freeFrom = Number(settings.domesticFreeShippingThreshold) || 0;
  // Delivery chips follow the product's kind: downloads have no courier and no Cash on Delivery
  const promosOf = (p: T) => {
    const t = typeInfo(p.productType);
    const pay = codForProduct(p, p.price, settings) ? 'Cash on Delivery' : t.id === 'DIGITAL' || t.id === 'SOFTWARE' ? 'Instant download' : 'Pay in advance';
    return [p.bestSeller ? 'Best seller' : '', t.ships && freeFrom > 0 && p.price >= freeFrom ? 'Free delivery' : '', pay].filter(Boolean).slice(0, 2);
  };
  const used = new Set<string>();
  const take = (list: T[], n: number) => {
    const out: T[] = [];
    for (const p of list) {
      if (out.length >= n) break;
      if (!used.has(p.id)) {
        used.add(p.id);
        out.push(p);
      }
    }
    return out;
  };
  const s: HeroSlideData<T>[] = [];
  for (const c of campaigns.slice(0, 3)) {
    s.push({
      key: `c-${c.id}`,
      kind: 'CAMPAIGN',
      badge: c.badge || 'Special offer',
      title: c.title,
      subtitle: c.subtitle,
      image: c.bannerUrl,
      cta: 'Shop the sale',
      accent: 'from-[#7C2D12] to-[#B45309]',
      campaign: c,
    });
  }
  const flash = take(
    live.filter((p) => p.flashActive).sort((a, b) => pctOff(b.price, b.compareAtPrice) - pctOff(a.price, a.compareAtPrice)),
    3
  );
  for (const p of flash) {
    s.push({
      key: `f-${p.id}`,
      kind: 'FLASH',
      badge: `Flash deal${pctOff(p.price, p.compareAtPrice) ? ` · ${pctOff(p.price, p.compareAtPrice)}% off` : ''}`,
      title: p.name,
      image: p.primaryImage,
      price: p.price,
      oldPrice: p.compareAtPrice,
      endsAt: p.flashEndsAt,
      promos: promosOf(p),
      cta: 'Grab the deal',
      accent: 'from-[#7F1D1D] to-[#DC2626]',
      product: p,
    });
  }
  for (const p of take(live.filter((p) => isDirectVideo(p.videoUrl)), 2)) {
    s.push({
      key: `v-${p.id}`,
      kind: 'VIDEO',
      badge: 'Watch it in action',
      title: p.name,
      promos: promosOf(p),
      image: p.primaryImage,
      video: p.videoUrl,
      price: p.price,
      oldPrice: p.compareAtPrice,
      cta: 'Watch & shop',
      accent: 'from-[#111827] to-[#1F2937]',
      product: p,
    });
  }
  const sale = take(
    live.filter((p) => pctOff(p.price, p.compareAtPrice) >= 10).sort((a, b) => pctOff(b.price, b.compareAtPrice) - pctOff(a.price, a.compareAtPrice)),
    2
  );
  for (const p of sale) {
    s.push({
      key: `s-${p.id}`,
      kind: 'SALE',
      badge: `Save ${pctOff(p.price, p.compareAtPrice)}%`,
      title: p.name,
      promos: promosOf(p),
      image: p.primaryImage,
      price: p.price,
      oldPrice: p.compareAtPrice,
      cta: 'Shop now',
      accent: 'from-brand-night to-brand',
      product: p,
    });
  }
  const fresh = take(
    [...live].sort((a, b) => Number(!!b.featured) - Number(!!a.featured) || String(b.createdAt).localeCompare(String(a.createdAt))),
    Math.max(2, 6 - s.length)
  );
  for (const p of fresh) {
    s.push({
      key: `n-${p.id}`,
      kind: 'NEW',
      badge: p.featured ? 'Top pick' : 'Just in',
      title: p.name,
      promos: promosOf(p),
      image: p.primaryImage,
      price: p.price,
      oldPrice: p.compareAtPrice,
      cta: 'View product',
      accent: 'from-[#1E3A8A] to-[#2563EB]',
      product: p,
    });
  }
  s.push({
    key: 'store',
    kind: 'STORE',
    badge: settings.heroEyebrow || `${codName(settings)} · All over Pakistan`,
    title: settings.heroTitle || settings.tagline || `Welcome to ${settings.storeName || 'our store'}`,
    subtitle: settings.heroSubtitle || 'Quality products at fair prices, delivered to your door. Order now and pay when your parcel arrives.',
    image: settings.heroImageUrl || undefined,
    cta: 'Shop all products',
    accent: 'from-ink to-ink-2',
  });
  return s.slice(0, 9);
}
