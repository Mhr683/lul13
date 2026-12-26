import React, { useEffect, useMemo, useState } from 'react';
import { CalendarDays, ArrowLeft, Search, Share2, Store } from 'lucide-react';
import { ProductImage } from './ProductImage';
import { SellerAvatar } from './SellerAvatar';
import { FollowStoreButton } from './FollowStoreButton';
import { SocialIcon } from './SocialIcon';
import { socialLabel } from '../services/socialLinks';
import { ReviewMediaStrip } from './ReviewMedia';
import { CardShareButton, shopShareUrl } from './ShareProductButton';
import { ALL_WORLD_COUNTRIES } from '../services/addressAndPaymentVerification';
import { formatPKR } from '../services/abstractions';
import type { Product } from '../types/store';
import { fetchShop, ProductRatingBadge, SellerRatingBadge, SellerScoreCards, Stars, type ShopInfo } from './SellerRating';
import { formatMoney } from '../services/currency';
import { productPath, spaClick } from '../services/storeLinks';
import { colourOf, textBlocks, type ShopDesign } from '../services/shopDesign';
import { dayText, soldOutText } from '../services/shopBreak';

// A seller's shop inside the store (#shop/<sellerId>): the shop's name, picture and city, and every
// live product it sells, with search, category filter and sorting. Products come from the catalog
// the store already has in memory; only the shop details are fetched (cached on the server).

type Feedback = { id: string; rating: number; comment: string; customerName: string; productNames: string[]; createdAt: string; sellerReply?: string; media?: string[] };
type Sort = 'NEWEST' | 'PRICE_ASC' | 'PRICE_DESC' | 'NAME';
const PAGE = 24;

export const SellerShopPage: React.FC<{
  sellerId: string;
  products: Product[];
  onSelectProduct: (p: Product) => void;
  onAddToCart: (p: Product) => void;
  onBack: () => void;
  showToast: (msg: string) => void;
  /** Seller Center → Shop look: this look instead of the published one, without the buttons that do something */
  preview?: ShopDesign;
}> = ({ sellerId, products, onSelectProduct, onAddToCart, onBack, showToast, preview }) => {
  const [shop, setShop] = useState<ShopInfo | null>(null);
  const [missing, setMissing] = useState(false);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('ALL');
  const [sort, setSort] = useState<Sort>('NEWEST');
  const [shown, setShown] = useState(PAGE);
  const [feedback, setFeedback] = useState<Feedback[] | null>(null);
  const [feedbackShown, setFeedbackShown] = useState(5);
  /** The seller's own page that is open; empty = the products */
  const [openPage, setOpenPage] = useState('');
  const inPreview = Boolean(preview);

  useEffect(() => {
    let cancelled = false;
    setShop(null);
    setMissing(false);
    setFeedback(null);
    setOpenPage('');
    fetch(`/api/shops/${encodeURIComponent(sellerId)}`)
      .then(async (res) => {
        if (cancelled) return;
        if (res.status === 404) return setMissing(true);
        const data = await res.json().catch(() => ({}));
        if (data?.shop) setShop(data.shop);
      })
      .catch(() => {
        fetchShop(sellerId).then((s) => !cancelled && s && setShop(s));
      });
    if (inPreview) {
      return () => {
        cancelled = true;
      };
    }
    fetch(`/api/shops/${encodeURIComponent(sellerId)}/feedback`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!cancelled) setFeedback(Array.isArray(data?.feedback) ? data.feedback : []);
      })
      .catch(() => !cancelled && setFeedback([]));
    window.scrollTo({ top: 0 });
    return () => {
      cancelled = true;
    };
  }, [sellerId, inPreview]);

  const shopProducts = useMemo(
    () => products.filter((p) => p.sellerId === sellerId && p.status === 'ACTIVE'),
    [products, sellerId]
  );
  const name = shop?.shopName || shopProducts[0]?.sellerName || 'Shop';

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of shopProducts) counts.set(p.category, (counts.get(p.category) || 0) + 1);
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [shopProducts]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = shopProducts.filter(
      (p) =>
        (category === 'ALL' || p.category === category) &&
        (!q || [p.name, p.category, p.shortDescription].some((v) => String(v || '').toLowerCase().includes(q)))
    );
    const sorted = [...list];
    if (sort === 'PRICE_ASC') sorted.sort((a, b) => a.price - b.price);
    else if (sort === 'PRICE_DESC') sorted.sort((a, b) => b.price - a.price);
    else if (sort === 'NAME') sorted.sort((a, b) => a.name.localeCompare(b.name));
    else sorted.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    return sorted;
  }, [shopProducts, search, category, sort]);

  useEffect(() => setShown(PAGE), [search, category, sort, sellerId]);

  const share = async () => {
    const url = shopShareUrl(sellerId);
    try {
      if (navigator.share) await navigator.share({ title: name, url });
      else {
        await navigator.clipboard.writeText(url);
        showToast('Shop link copied.');
      }
    } catch {
      // the customer closed the share sheet
    }
  };

  const shopId = shop?.vendorId || String((products.find((p) => p.sellerId === sellerId) as any)?.vendorId || '');
  // The look the seller gave the shop (Seller Center → Shop look); without one the page looks as it always did
  const look = preview || shop?.design;
  const colour = colourOf(look);
  const paint = colour ? { backgroundColor: colour, borderColor: colour } : undefined;
  const first = (look?.featured || []).map((id) => shopProducts.find((p) => p.id === id)).filter((p): p is Product => Boolean(p));
  const pages = look?.pages || [];
  const page = pages.find((p) => p.title === openPage);

  const joined = shop?.joinedAt ? new Date(shop.joinedAt).toLocaleDateString('en-PK', { month: 'long', year: 'numeric' }) : '';

  const card = (p: Product) => (
    <article key={p.id} data-pid={p.id} className="group flex flex-col justify-between border border-line bg-white [content-visibility:auto] [contain-intrinsic-size:auto_340px] rounded-card">
      <div className="relative">
        <CardShareButton productId={p.id} productName={p.name} price={p.price} showToast={showToast} />
        <div onClick={() => onSelectProduct(p)} className="aspect-square bg-mist overflow-hidden cursor-pointer">
          <ProductImage
            src={p.primaryImage}
            alt={p.name}
            category={p.category}
            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
          />
        </div>
        <div className="p-3">
          <div className="text-2xs font-semibold text-soft truncate">{p.category}</div>
          {/* h2 (the shop name is the page's h1); the name is a real link to the product page */}
          <h2 className="text-sm font-bold text-black line-clamp-2 cursor-pointer group-hover:text-stone-700">
            <a href={productPath(p.id)} onClick={spaClick(() => onSelectProduct(p))}>
              {p.name}
            </a>
          </h2>
          <ProductRatingBadge rating={p.rating} reviewCount={p.reviewCount} className="mt-1" />
        </div>
      </div>
      <div className="px-3 pb-3 pt-2 border-t border-line flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-sm font-extrabold text-black">
          {formatMoney(p.price)}
          {p.compareAtPrice && p.compareAtPrice > p.price ? (
            <span className="block text-2xs font-normal text-soft line-through">{formatMoney(p.compareAtPrice)}</span>
          ) : null}
        </span>
        <button
          type="button"
          disabled={p.stock <= 0}
          onClick={() => onAddToCart(p)}
          className="px-3 py-1.5 bg-brand text-white text-xs font-bold disabled:opacity-40 cursor-pointer rounded-btn"
          style={paint}
        >
          {p.downloadPending ? 'Coming soon' : p.stock > 0 ? 'Add to Bag' : soldOutText(p)}
        </button>
      </div>
    </article>
  );

  return (
    <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      {!inPreview && (
        <button type="button" onClick={onBack} className="text-xs font-semibold text-ink flex items-center gap-1 cursor-pointer hover:underline">
          <ArrowLeft className="w-4 h-4" /> Back
        </button>
      )}

      {/* Shop header */}
      {/* Cover picture (Seller Center → Account settings) above the shop header */}
      {shop?.coverUrl && (
        <div className="-mb-6 aspect-[3/1] max-h-72 w-full overflow-hidden bg-mist rounded-t-card">
          <img src={shop.coverUrl} alt={`${name} cover`} className="w-full h-full object-cover" />
        </div>
      )}
      <div className="p-5 sm:p-6 bg-white border border-line flex flex-wrap items-center gap-4 relative rounded-card" style={colour ? { borderTop: `4px solid ${colour}` } : undefined}>
        <SellerAvatar src={shop?.logoUrl} name={name} size={72} className="border border-line" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-2xs font-bold text-brand" style={colour ? { color: colour } : undefined}>
            <Store className="w-3.5 h-3.5" /> Shop
            {shop?.aiPowered && (
              <span
                title="This shop uses AI to make its product videos and descriptions clearer"
                className="ml-1 px-2 py-0.5 rounded-full bg-gradient-to-r from-violet-100 to-amber-100 text-violet-800 border border-violet-200 normal-case tracking-normal"
              >
                AI Powered Shop ✨
              </span>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-ink line-clamp-2">{name}</h1>
          <p className="text-xs text-soft">
            {/* How many products a shop has is not shown to customers */}
            {[shop?.city, joined ? `selling since ${joined}` : ''].filter(Boolean).join(' · ')}
            {shop?.shipsFromCountry && (
              <>
                {shop?.city || joined ? ' · ' : ''}ships from{' '}
                <strong className="text-ink">
                  {(() => {
                    const c = ALL_WORLD_COUNTRIES.find((x) => x.isoCode === shop.shipsFromCountry);
                    return c ? `${c.flag} ${c.name}` : shop.shipsFromCountry;
                  })()}
                </strong>
              </>
            )}
          </p>
          {/* The shop's ID: customers can type it in the store search to find this shop again */}
          {shopId && (
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(shopId);
                  showToast('Shop ID copied.');
                } catch {
                  /* clipboard blocked: the ID is on screen */
                }
              }}
              title="Copy the shop ID"
              className="mt-1 mr-2 inline-flex items-center gap-1 text-2xs text-soft hover:text-ink cursor-pointer"
            >
              Shop ID: <strong className="font-mono text-ink tracking-wide">{shopId}</strong>
            </button>
          )}
          {/* The shop's own social media pages (Seller Center → Account settings → Shop connect to media) */}
          {shop?.socialLinks && shop.socialLinks.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="text-2xs text-soft mr-0.5">Follow us:</span>
              {shop.socialLinks.map((l) => (
                <a
                  key={l.url}
                  href={l.url}
                  target="_blank"
                  rel="noopener noreferrer nofollow ugc"
                  title={socialLabel(l)}
                  aria-label={`${name} on ${socialLabel(l)}`}
                  className="inline-flex items-center gap-1 pl-0.5 pr-2 py-0.5 rounded-full border border-line bg-white text-2xs font-semibold text-ink hover:border-black/40"
                >
                  <SocialIcon platform={l.platform} size={18} className="!rounded-full" />
                  {socialLabel(l).replace(/ (channel|\(Twitter\))$/i, '')}
                </a>
              ))}
            </div>
          )}
          <SellerRatingBadge shop={shop} className="mt-1" />
          <SellerScoreCards shop={shop} className="mt-3 max-w-md" />
        </div>
        <div className={inPreview ? 'hidden' : 'flex flex-wrap items-center gap-2 w-full lg:w-auto'}>
          {shop && <FollowStoreButton sellerId={sellerId} shopName={name} followers={shop.followers} showToast={showToast} />}
          <button
            type="button"
            onClick={share}
            className="px-4 py-2 border border-line-2 text-xs font-semibold flex items-center gap-1.5 cursor-pointer hover:border-black rounded-btn"
          >
            <Share2 className="w-4 h-4" /> Share shop
          </button>
        </div>
      </div>

      {shop?.onBreak && (
        <div role="status" data-shop-break className="p-4 sm:p-5 bg-amber-50 border border-amber-300 text-amber-950 rounded-card flex items-start gap-3">
          <CalendarDays className="w-5 h-5 shrink-0 mt-0.5" />
          <div className="min-w-0 text-sm">
            <strong className="block">This shop is on a break and opens again on {dayText(shop.onBreak.backOn)}</strong>
            {shop.onBreak.note && <span className="block break-words">“{shop.onBreak.note}”</span>}
            <span className="block text-xs mt-0.5">You can look at the products and ask for an e-mail on the product page. Orders you placed before go on as normal.</span>
          </div>
        </div>
      )}
      {(look?.headline || look?.intro) && (
        <section aria-label={`Welcome to ${name}`} className="p-5 sm:p-6 bg-white border border-line rounded-card">
          {look.headline && (
            <h2 className="text-xl sm:text-2xl font-display font-bold text-ink break-words" style={colour ? { color: colour } : undefined}>
              {look.headline}
            </h2>
          )}
          {look.intro && <p className={`text-sm leading-relaxed text-soft whitespace-pre-line break-words max-w-3xl ${look.headline ? 'mt-2' : ''}`}>{look.intro}</p>}
        </section>
      )}
      {pages.length > 0 && (
        <nav aria-label={`Pages of ${name}`} className="flex gap-2 overflow-x-auto pb-1">
          {['', ...pages.map((p) => p.title)].map((t) => (
            <button
              key={t || 'products'}
              type="button"
              aria-current={(page?.title || '') === t ? 'page' : undefined}
              onClick={() => setOpenPage(t)}
              className={`min-h-[40px] px-4 py-2 text-xs font-semibold border whitespace-nowrap cursor-pointer rounded-btn ${(page?.title || '') === t ? 'bg-brand text-white border-brand' : 'bg-white border-line-2 text-ink'}`}
              style={(page?.title || '') === t ? paint : undefined}
            >
              {t || 'Products'}
            </button>
          ))}
        </nav>
      )}

      {page ? (
        <article className="p-5 sm:p-8 bg-white border border-line rounded-card">
          <h2 className="text-xl sm:text-2xl font-display font-bold text-ink break-words">{page.title}</h2>
          <div className="mt-3 max-w-3xl space-y-3 text-sm leading-relaxed text-soft break-words">
            {textBlocks(page.text).map((b, i) =>
              'list' in b ? (
                <ul key={i} className="list-disc pl-5 space-y-1">
                  {b.list.map((x, k) => (
                    <li key={k}>{x}</li>
                  ))}
                </ul>
              ) : (
                <p key={i} className="whitespace-pre-line">
                  {b.p}
                </p>
              )
            )}
          </div>
        </article>
      ) : missing && shopProducts.length === 0 ? (
        <div className="p-10 bg-white border border-line text-center text-sm text-soft rounded-card">
          This shop is not available right now.
        </div>
      ) : (
        <>
          {first.length > 0 && !search && category === 'ALL' && (
            <section aria-label={look?.featuredTitle || 'Shown first'} className="space-y-3">
              {look?.featuredTitle && <h2 className="text-lg font-display font-bold text-ink break-words">{look.featuredTitle}</h2>}
              <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-5">{first.map(card)}</div>
            </section>
          )}
          {/* Search, categories, sort */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-soft" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`Search in ${name}`}
                className="w-full pl-9 pr-3 py-2.5 bg-white border border-line-2 text-sm focus:border-black focus:outline-none"
              />
            </div>
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as Sort)}
              className="px-3 py-2.5 bg-white border border-line-2 text-sm"
            >
              <option value="NEWEST">Newest first</option>
              <option value="PRICE_ASC">Price: low to high</option>
              <option value="PRICE_DESC">Price: high to low</option>
              <option value="NAME">Name A–Z</option>
            </select>
          </div>
          {categories.length > 1 && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {[['ALL', shopProducts.length] as [string, number], ...categories].map(([c, n]) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCategory(c)}
                  style={category === c ? paint : undefined}
                  className={`px-3 py-1.5 text-xs font-semibold border whitespace-nowrap cursor-pointer rounded-btn ${
                    category === c ? 'bg-brand text-white border-brand' : 'bg-white border-line-2 text-ink'
                  }`}
                >
                  {c === 'ALL' ? 'All' : c}
                </button>
              ))}
            </div>
          )}

          {/* Products */}
          {visible.length === 0 ? (
            <div className="p-10 bg-white border border-line text-center text-sm text-soft rounded-card">
              {shopProducts.length === 0 ? 'This shop has no products right now.' : 'No products match your search.'}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-5">
                {visible.slice(0, shown).map(card)}
              </div>
              <div className="flex flex-col items-center gap-2 pt-2 text-xs text-soft">
                {visible.length > shown && (
                  <button
                    type="button"
                    onClick={() => setShown((n) => n + PAGE)}
                    className="px-6 py-2.5 bg-brand text-white text-xs font-bold cursor-pointer hover:bg-brand-2 rounded-btn"
                    style={paint}
                  >
                    Show more products
                  </button>
                )}
              </div>
            </>
          )}

          {/* What buyers say (from delivered orders) */}
          <section className={inPreview ? 'hidden' : 'p-5 bg-white border border-line space-y-3'}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-display font-bold text-ink">Customer feedback</h2>
              <SellerRatingBadge shop={shop} />
            </div>
            {feedback === null ? (
              <p className="text-xs text-soft">Loading reviews...</p>
            ) : feedback.length === 0 ? (
              <p className="text-xs text-soft">No reviews yet. Buyers can rate this shop after their order is delivered.</p>
            ) : (
              <>
                <ul className="divide-y divide-black/[0.06]">
                  {feedback.slice(0, feedbackShown).map((f) => (
                    <li key={f.id} className="py-3 space-y-1 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <Stars value={f.rating} />
                        <strong className="text-ink">{f.customerName}</strong>
                        <span className="text-soft">
                          {new Date(f.createdAt).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' })}
                        </span>
                        <span className="px-1.5 py-0.5 bg-emerald-50 border border-emerald-300 text-emerald-900 text-3xs font-bold rounded">
                          Verified purchase
                        </span>
                      </div>
                      {f.comment && <p className="text-ink whitespace-pre-line">{f.comment}</p>}
                      <ReviewMediaStrip media={f.media} />
                      {f.productNames?.length > 0 && <p className="text-soft truncate">Bought: {f.productNames.join(', ')}</p>}
                      {f.sellerReply && (
                        <p className="pl-3 border-l-2 border-brand text-soft">
                          <strong>Seller reply:</strong> {f.sellerReply}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
                {feedback.length > feedbackShown && (
                  <button
                    type="button"
                    onClick={() => setFeedbackShown((n) => n + 10)}
                    className="px-4 py-2 border border-line-2 text-xs font-semibold cursor-pointer rounded-btn"
                  >
                    Show more reviews ({feedback.length - feedbackShown})
                  </button>
                )}
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
};
