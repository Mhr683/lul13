import React, { useMemo, useState } from 'react';
import { Package, Plus } from 'lucide-react';
import type { Product } from '../types/store';
import { bundleState, type Bundle, type BundlePart } from '../services/bundles';
import { formatMoney } from '../services/currency';
import { hasVariants } from '../services/productVariants';
import { productPath, spaClick } from '../services/storeLinks';
import { ProductImage } from './ProductImage';

// Product page: the shop's bundles this product is in ("Buy together and save"). One press puts all parts in the bag;
// the lower price comes from the bag itself (src/services/bundles.ts), the same way the server works it out.

type Props = {
  product: Product;
  products: Product[];
  bundles: Bundle[];
  onSelect: (p: Product) => void;
  onAdd: (p: Product, quantity: number, variant?: string) => boolean;
  onAdded: () => void;
};

const Offer: React.FC<Omit<Props, 'bundles'> & { bundle: Bundle; parts: Array<BundlePart & { p: Product }>; separately: number }> = ({ product, bundle, parts, separately, onSelect, onAdd, onAdded }) => {
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [missing, setMissing] = useState('');
  const save = separately - bundle.price;
  const add = () => {
    const open = parts.find((x) => hasVariants(x.p) && !x.variant && !chosen[x.productId]);
    if (open) return setMissing(open.productId);
    setMissing('');
    if (parts.map((x) => onAdd(x.p, x.qty, x.variant || chosen[x.productId] || undefined)).every(Boolean)) onAdded();
  };
  return (
    <div data-bundle={bundle.id} className="border border-black/[0.1] bg-white p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center gap-5">
      <ul className="flex flex-1 flex-wrap items-stretch gap-x-2 gap-y-4 min-w-0">
        {parts.map((x, i) => (
          <React.Fragment key={x.productId}>
            {i > 0 && (
              <li aria-hidden="true" className="flex items-center text-[#8C6D46]">
                <Plus className="w-4 h-4" />
              </li>
            )}
            <li className="w-[7.5rem] sm:w-36 min-w-0 space-y-1.5">
              <a href={productPath(x.p.id)} onClick={spaClick(() => onSelect(x.p))} className="block cursor-pointer">
                <span className="block aspect-square bg-[#F7F6F2] overflow-hidden">
                  <ProductImage src={x.p.primaryImage} alt={x.p.name} category={x.p.category} className="w-full h-full object-cover" />
                </span>
                <span className="mt-1.5 text-xs font-medium text-[#141413] line-clamp-2">
                  {x.qty > 1 && <strong>{x.qty} × </strong>}
                  {x.p.name}
                </span>
              </a>
              {x.variant && <span className="block text-[11px] text-[#575653]">{x.variant}</span>}
              {hasVariants(x.p) && !x.variant && (
                <select
                  aria-label={`${x.p.variantTitle || 'Option'} of ${x.p.name}`}
                  value={chosen[x.productId] || ''}
                  onChange={(e) => {
                    setMissing('');
                    setChosen({ ...chosen, [x.productId]: e.target.value });
                  }}
                  className={`w-full px-1.5 py-2 bg-white border text-xs text-[#141413] ${missing === x.productId ? 'border-[#991B1B]' : 'border-black/20'}`}
                >
                  <option value="">{x.p.variantTitle || 'Choose'}</option>
                  {(x.p.variants || []).map((v) => (
                    <option key={v.id || v.name} value={v.name} disabled={v.stock < x.qty}>
                      {v.name}
                      {v.stock < x.qty ? ' (sold out)' : ''}
                    </option>
                  ))}
                </select>
              )}
              {x.productId === product.id && <span className="block text-[11px] text-[#8C6D46]">This product</span>}
            </li>
          </React.Fragment>
        ))}
      </ul>
      <div className="lg:w-60 shrink-0 space-y-2.5">
        <h3 className="text-sm font-semibold text-[#141413] break-words">{bundle.name}</h3>
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-xl font-mono tabular-nums font-bold text-[#141413]">{formatMoney(bundle.price)}</span>
          <span className="text-xs text-[#575653]">
            one by one <s className="font-mono tabular-nums">{formatMoney(separately)}</s>
          </span>
        </p>
        <p className="text-xs font-semibold text-[#166534]">You save {formatMoney(save)}</p>
        {missing && (
          <p role="alert" className="text-xs text-[#991B1B]">
            Please choose the option first.
          </p>
        )}
        <button type="button" onClick={add} className="w-full py-3 px-4 bg-[#141413] text-white text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer hover:bg-[#2A2A28]">
          <Package className="w-4 h-4 shrink-0" /> Add all to bag
        </button>
      </div>
    </div>
  );
};

export const BundleOffers: React.FC<Props> = ({ bundles, ...rest }) => {
  const { product, products } = rest;
  const offers = useMemo(() => {
    const here = bundles.filter((b) => b.parts.some((p) => p.productId === product.id));
    if (!here.length) return [];
    const byId = new Map(products.map((p) => [p.id, p]));
    byId.set(product.id, { ...byId.get(product.id), ...product });
    return here
      .map((bundle) => ({ bundle, state: bundleState(bundle, (id) => byId.get(id)), parts: bundle.parts.map((x) => ({ ...x, p: byId.get(x.productId)! })) }))
      .filter((x) => x.state.ok)
      .sort((a, b) => b.state.separately - b.bundle.price - (a.state.separately - a.bundle.price))
      .slice(0, 3);
  }, [bundles, product, products]);
  if (!offers.length) return null;
  return (
    <section aria-labelledby="bundle-offers" className="space-y-4">
      <h2 id="bundle-offers" className="text-2xl font-display font-medium text-[#141413]">
        Buy together and save
      </h2>
      {offers.map((o) => (
        <Offer key={o.bundle.id} {...rest} bundle={o.bundle} parts={o.parts} separately={o.state.separately} />
      ))}
    </section>
  );
};
