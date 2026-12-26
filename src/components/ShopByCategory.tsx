import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { Product } from '../types/store';
import { ADULT_ITEM } from '../services/adultItems';
import { categoryPath, spaClick } from '../services/storeLinks';
import { ProductImage } from './ProductImage';
import { controlled } from '../services/functionSwitches';

// Home page: the categories that have products, each shown with a picture of one of its own products (from the catalog that
// is already loaded, nothing extra is asked from the server). Real links, so search engines can follow them too.

const MOST = 8;

const ShopByCategoryOpen: React.FC<{
  products: Product[];
  categories: Array<{ id: string; name: string }>;
  onOpen: (category: string) => void;
  onAll: () => void;
}> = ({ products, categories, onOpen, onAll }) => {
  const tiles = useMemo(() => {
    const found = new Map<string, { count: number; image: string }>();
    for (const p of products) {
      if (p.status !== 'ACTIVE') continue;
      const key = String(p.category || '').trim().toLowerCase();
      const c = found.get(key) || { count: 0, image: '' };
      c.count += 1;
      if (!c.image && p.primaryImage && p.stock > 0 && !ADULT_ITEM.test(p.name)) c.image = p.primaryImage;
      found.set(key, c);
    }
    return categories
      .map((c) => ({ id: c.id, name: c.name, ...(found.get(c.name.trim().toLowerCase()) || { count: 0, image: '' }) }))
      .filter((c) => c.image)
      .sort((a, b) => b.count - a.count)
      .slice(0, MOST);
  }, [products, categories]);
  // While the products are on their way the place is kept with empty tiles, so nothing below jumps down when they come
  const waiting = products.length === 0;
  const [gaveUp, setGaveUp] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const t = setTimeout(() => setGaveUp(true), 12_000);
    return () => clearTimeout(t);
  }, [waiting]);
  if (waiting ? gaveUp : tiles.length < 3) return null;
  return (
    <section className="max-w-[1400px] mx-auto px-3 sm:px-6 pt-6 sm:pt-9 pb-6 sm:pb-8">
      <div className="flex items-center justify-between gap-3 mb-3 sm:mb-5">
        <h2 className="ribbon-title text-xl sm:text-2xl font-display font-bold text-ink">Shop by category</h2>
        <a href="/catalog" onClick={spaClick(onAll)} className="shrink-0 inline-flex items-center gap-1 text-xs font-bold text-brand hover:text-brand-2">
          See all <ArrowRight className="w-3.5 h-3.5" />
        </a>
      </div>
      <div className="grid grid-cols-4 lg:grid-cols-8 gap-x-2 gap-y-3.5 sm:gap-4">
        {waiting &&
          Array.from({ length: MOST }, (_, i) => (
            <span key={i} className="min-w-0 text-center" aria-hidden="true">
              <span className="block aspect-square rounded-2xl bg-mist border border-line" />
              <span className="mt-1.5 sm:mt-2 block text-2xs sm:text-xs leading-tight">
                <span className="inline-block w-3/4 h-2 rounded bg-mist-2 align-middle" />
                <br />&nbsp;
              </span>
            </span>
          ))}
        {tiles.map((c) => (
          <a key={c.id} href={categoryPath(c.name)} onClick={spaClick(() => onOpen(c.name))} className="group min-w-0 text-center">
            <span className="block aspect-square rounded-2xl overflow-hidden bg-white border border-line group-hover:border-brand group-hover:shadow-lift transition-all">
              <ProductImage
                src={c.image}
                alt=""
                category={c.name}
                sizes="(min-width: 1024px) 160px, 25vw"
                widths={[160, 320]}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              />
            </span>
            <span className="mt-1.5 sm:mt-2 block text-2xs sm:text-xs font-semibold text-ink leading-tight line-clamp-2 break-words group-hover:text-brand">{c.name}</span>
          </a>
        ))}
      </div>
    </section>
  );
};

export const ShopByCategory = controlled('store.categoriesBar', ShopByCategoryOpen);
