import React, { useState } from 'react';
import { AlertCircle, ArrowRight, CheckCircle2, ChevronDown, Circle, History, ImageOff, Package } from 'lucide-react';
import { formatPKR } from '../services/abstractions';
import { qualityWord, type ListingField, type ListingProblem, type QualityItem } from '../services/listingQuality';
import { HelpDot } from './HelpDot';
import { ui } from './SellerUi';

// The help beside the listing form in Seller Center: how complete the listing is (with the next steps), how
// customers will see it, what the seller earns, what is missing before it goes live, and unfinished work.

/** Scrolls to a field of the form (its box carries data-field) and puts the cursor in it */
export const goToField = (field: ListingField) => {
  const box = document.querySelector<HTMLElement>(`[data-field="${field}"]`);
  if (!box) return;
  box.scrollIntoView({ behavior: 'smooth', block: 'center' });
  setTimeout(() => box.querySelector<HTMLElement>('input:not([type=file]),textarea,button')?.focus({ preventScroll: true }), 350);
};

const tone = (score: number) => (score >= 85 ? '#0e7a43' : score >= 65 ? '#2ba96a' : score >= 40 ? '#f0a81c' : '#a9b6ae');

const Ring: React.FC<{ score: number; size: number }> = ({ score, size }) => {
  const r = 15.5;
  const round = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" role="img" aria-label={`Listing quality ${score} of 100`} className="shrink-0">
      <circle cx="18" cy="18" r={r} fill="none" stroke="#e5ede8" strokeWidth="3.5" />
      <circle cx="18" cy="18" r={r} fill="none" stroke={tone(score)} strokeWidth="3.5" strokeLinecap="round" strokeDasharray={`${(score / 100) * round} ${round}`} transform="rotate(-90 18 18)" className="transition-[stroke-dasharray] duration-500" />
      <text x="18" y="21.6" textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#12261c">
        {score}
      </text>
    </svg>
  );
};

const QualityList: React.FC<{ items: QualityItem[] }> = ({ items }) => {
  const [all, setAll] = useState(false);
  const open = items.filter((i) => i.got < i.points).sort((a, b) => b.points - b.got - (a.points - a.got));
  const ready = items.filter((i) => i.got >= i.points);
  return (
    <div className="space-y-1">
      {!open.length && <p className="text-xs text-emerald-800 font-semibold">Everything is filled in. Well done.</p>}
      {(all ? open : open.slice(0, 4)).map((i) => (
        <button key={i.label} type="button" onClick={() => goToField(i.field)} className="group w-full flex items-start gap-2 p-1.5 -mx-1.5 rounded-lg text-left cursor-pointer hover:bg-mist">
          <Circle className="w-4 h-4 mt-px text-faint shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-semibold text-ink">{i.label}</span>
            <span className="block text-2xs text-mute leading-snug">{i.tip}</span>
          </span>
          <span className="text-2xs font-bold text-brand-2 tabular-nums shrink-0">+{i.points - i.got}</span>
        </button>
      ))}
      {(open.length > 4 || ready.length > 0) && (
        <button type="button" onClick={() => setAll(!all)} aria-expanded={all} className={`${ui.link} pt-1`}>
          {all ? 'Show less' : `Show all (${ready.length} of ${items.length} done)`} <ChevronDown className={`w-3.5 h-3.5 transition-transform ${all ? 'rotate-180' : ''}`} />
        </button>
      )}
      {all &&
        ready.map((i) => (
          <div key={i.label} className="flex items-center gap-2 py-1 text-xs text-soft">
            <CheckCircle2 className="w-4 h-4 text-brand shrink-0" /> {i.label}
          </div>
        ))}
    </div>
  );
};

/** Beside the form on a wide screen */
export const ListingSide: React.FC<{
  score: number;
  items: QualityItem[];
  name: string;
  image: string;
  price: number;
  oldPrice: number;
  /** null: not known (a helper of the shop does not see money) */
  commission: number | null;
  cost: number;
}> = ({ score, items, name, image, price, oldPrice, commission, cost }) => {
  const off = oldPrice > price && price > 0 ? Math.round(((oldPrice - price) * 100) / oldPrice) : 0;
  const fee = commission === null ? 0 : Math.round((price * commission) / 100);
  const left = price - fee - cost;
  return (
    <aside className="space-y-3 text-xs" aria-label="Listing quality and preview">
      <section className={`${ui.card} p-4`}>
        <div className="flex items-center gap-3">
          <Ring score={score} size={56} />
          <div className="min-w-0">
            <h3 className="text-[13px] font-bold text-ink flex items-center gap-1.5">
              Listing quality <HelpDot id="seller.product.quality" />
            </h3>
            <p className="text-xs text-soft">{qualityWord(score)}</p>
          </div>
        </div>
        <div className="mt-3 pt-3 border-t border-line">
          <QualityList items={items} />
        </div>
      </section>
      <section className={`${ui.card} p-4`}>
        <h3 className="text-[13px] font-bold text-ink">How customers see it</h3>
        <div className="mt-2.5 mx-auto w-[190px] rounded-xl border border-line overflow-hidden bg-white shadow-[0_1px_2px_rgb(10_58_36/0.05)]">
          <div className="relative aspect-square bg-mist flex items-center justify-center">
            {image ? <img src={image} alt="Main picture" className="w-full h-full object-cover" /> : <Package className="w-8 h-8 text-faint" />}
            {off > 0 && <span className="absolute left-2 top-2 px-1.5 py-0.5 rounded-md bg-rose-600 text-white text-2xs font-bold">-{off}%</span>}
          </div>
          <div className="p-2.5">
            <p className="text-xs leading-snug line-clamp-2 min-h-[2.1rem] text-ink-2">{name.trim() || 'Your listing name'}</p>
            <p className="mt-1 flex items-baseline gap-1.5">
              <strong className="text-sm">{price > 0 ? formatPKR(price) : 'PKR 0'}</strong>
              {off > 0 && <span className="text-2xs text-mute line-through">{formatPKR(oldPrice)}</span>}
            </p>
          </div>
        </div>
      </section>
      {commission !== null && price > 0 && (
        <section className={`${ui.card} p-4 space-y-1.5`}>
          <h3 className="text-[13px] font-bold text-ink">What you earn per piece</h3>
          <p className="flex justify-between gap-2 text-soft">
            <span>Price</span>
            <span className="tabular-nums">{formatPKR(price)}</span>
          </p>
          <p className="flex justify-between gap-2 text-soft">
            <span>Store commission ({commission}%)</span>
            <span className="tabular-nums">− {formatPKR(fee)}</span>
          </p>
          {cost > 0 && (
            <p className="flex justify-between gap-2 text-soft">
              <span>Your cost</span>
              <span className="tabular-nums">− {formatPKR(cost)}</span>
            </p>
          )}
          <p className="flex justify-between gap-2 pt-1.5 border-t border-line font-bold text-ink">
            <span>{cost > 0 ? 'Left for you' : 'You get'}</span>
            <span className={`tabular-nums ${left < 0 ? 'text-rose-700' : 'text-brand-2'}`}>
              {left < 0 ? '− ' : ''}
              {formatPKR(Math.abs(left))}
            </span>
          </p>
          <p className="text-2xs text-mute">Before flash deals, discount codes, packing and returns.</p>
        </section>
      )}
    </aside>
  );
};

/** The same quality on a phone: one line at the top of the form that opens */
export const ListingQualityLine: React.FC<{ score: number; items: QualityItem[] }> = ({ score, items }) => (
  <details className="xl:hidden group rounded-xl border border-line bg-page">
    <summary className="px-3 py-2.5 flex items-center gap-3 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
      <Ring score={score} size={40} />
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-bold text-ink">Listing quality</span>
        <span className="block text-2xs text-mute">{qualityWord(score)} · tap to see what makes it better</span>
      </span>
      <ChevronDown className="w-4 h-4 text-mute transition-transform group-open:rotate-180" />
    </summary>
    <div className="px-3 pb-3 pt-1 border-t border-line">
      <QualityList items={items} />
    </div>
  </details>
);

/** What is missing, all at once; every line goes to its field */
export const ListingProblems: React.FC<{ problems: ListingProblem[]; live: boolean }> = ({ problems, live }) => (
  <div role="alert" data-listing-problems className="rounded-xl border border-rose-300 bg-rose-50 p-3.5 text-rose-950">
    <p className="text-[13px] font-bold flex items-center gap-2">
      <AlertCircle className="w-4 h-4 shrink-0" />
      {problems.length === 1 ? 'One thing' : `${problems.length} things`} to do before this listing can {live ? 'go live' : 'be saved'}
    </p>
    <ul className="mt-2 space-y-1">
      {problems.map((p) => (
        <li key={p.text}>
          <button type="button" onClick={() => goToField(p.field)} className="w-full flex items-start gap-2 text-left text-xs cursor-pointer hover:underline">
            <ArrowRight className="w-3.5 h-3.5 mt-px shrink-0" /> {p.text}
          </button>
        </li>
      ))}
    </ul>
  </div>
);

export type UnsavedListing = { key: string; id: string; name: string; image: string; at: number; changes: Record<string, any> };
const ago = (at: number) => {
  const m = Math.max(0, Math.round((Date.now() - at) / 60_000));
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};

/** Listings the seller started and did not save (kept on this device) */
export const UnsavedListings: React.FC<{ list: UnsavedListing[]; onContinue: (u: UnsavedListing) => void; onDiscard: (u: UnsavedListing) => void }> = ({ list, onContinue, onDiscard }) =>
  list.length ? (
    <section className="rounded-2xl border border-amber-300 bg-amber-50 divide-y divide-amber-200" data-unsaved-listings>
      {list.map((u) => (
        <div key={u.key} className="px-3.5 py-3 flex flex-wrap items-center gap-3 text-xs text-amber-950">
          <span className="w-10 h-10 rounded-lg bg-white border border-amber-200 overflow-hidden flex items-center justify-center shrink-0">
            {u.image ? <img src={u.image} alt="" className="w-full h-full object-cover" /> : <History className="w-4 h-4 text-amber-700" />}
          </span>
          <div className="min-w-0 flex-1 basis-40">
            <p className="font-bold line-clamp-1">{u.name.trim() || 'New listing without a name'}</p>
            <p className="text-2xs">
              {u.id ? 'Changes not saved' : 'Not finished'} · {ago(u.at)} · kept on this device
            </p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => onDiscard(u)} className={ui.secondary}>
              Discard
            </button>
            <button type="button" onClick={() => onContinue(u)} className={ui.primary}>
              Continue
            </button>
          </div>
        </div>
      ))}
    </section>
  ) : null;

/** Picture of a product in a list; a picture that is gone shows a quiet symbol instead of a broken one */
export const ListingThumb: React.FC<{ src?: string }> = ({ src }) => {
  const [gone, setGone] = useState('');
  if (!src || gone === src)
    return (
      <div className="w-full h-full flex items-center justify-center" title={src ? 'This picture cannot be opened any more. Add a new one.' : 'No picture yet'}>
        {src ? <ImageOff className="w-6 h-6 text-faint" /> : <Package className="w-6 h-6 text-faint" />}
      </div>
    );
  return <img src={src} alt="" width={88} height={88} className="w-full h-full object-cover" loading="lazy" decoding="async" onError={() => setGone(src)} />;
};
