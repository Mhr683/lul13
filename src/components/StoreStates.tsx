import React, { useEffect, useState } from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';

// What the store shows while something is loading, when there is nothing to show, and when it could not be loaded:
// the same three looks on every page, always with the next thing to press.

/** Nothing here yet (or nothing found): an icon, one line, a short explanation and the next step */
export const EmptyBox: React.FC<{
  icon: React.ReactNode;
  title: string;
  text?: React.ReactNode;
  action?: { label: string; onClick: () => void };
  /** Without the white card around it (inside a drawer) */
  plain?: boolean;
}> = ({ icon, title, text, action, plain }) => (
  <div className={`text-center px-5 py-12 sm:py-16 ${plain ? '' : 'rounded-card border border-line bg-white'}`}>
    <span className="w-16 h-16 mx-auto rounded-2xl bg-brand-tint text-brand flex items-center justify-center [&>svg]:w-7 [&>svg]:h-7">{icon}</span>
    <p className="mt-4 text-lg font-display font-bold text-ink">{title}</p>
    {text && <p className="mt-1 text-xs text-soft leading-relaxed max-w-sm mx-auto">{text}</p>}
    {action && (
      <button
        type="button"
        onClick={action.onClick}
        className="mt-5 px-6 py-3 rounded-btn bg-brand text-white text-xs font-bold hover:bg-brand-2 transition-colors cursor-pointer"
      >
        {action.label}
      </button>
    )}
  </div>
);

const Bar: React.FC<{ className: string }> = ({ className }) => <span className={`block rounded-md bg-mist-2 ${className}`} />;

/** Grey cards in the shape of the product cards, while the products are on their way */
export const CardSkeletons: React.FC<{ count?: number; className?: string }> = ({ count = 8, className = '' }) => (
  <div className={className} aria-busy="true">
    <span className="sr-only" role="status">
      Loading products
    </span>
    {Array.from({ length: count }, (_, i) => (
      <div key={i} aria-hidden="true" className="rounded-card border border-line bg-white overflow-hidden animate-pulse">
        <span className="block aspect-square bg-mist" />
        <div className="p-2.5 lg:p-4 space-y-2">
          <Bar className="h-3.5 w-11/12" />
          <Bar className="h-3.5 w-2/3" />
          <Bar className="h-5 w-1/2 !mt-4" />
          <Bar className="h-9 w-full !rounded-btn" />
        </div>
      </div>
    ))}
  </div>
);

/** The product list before the products are there. After 12 seconds it says so and offers to try again. */
export const ProductsWait: React.FC<{ count?: number; className?: string }> = ({ count, className }) => {
  const [late, setLate] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setLate(true), 12_000);
    return () => clearTimeout(t);
  }, []);
  if (!late) return <CardSkeletons count={count} className={className} />;
  return (
    <div role="alert" className="rounded-card border border-line bg-white text-center px-5 py-12 sm:py-16">
      <span className="w-16 h-16 mx-auto rounded-2xl bg-gold-tint text-gold-deep flex items-center justify-center">
        <WifiOff className="w-7 h-7" />
      </span>
      <p className="mt-4 text-lg font-display font-bold text-ink">The products could not be loaded</p>
      <p className="mt-1 text-xs text-soft leading-relaxed max-w-sm mx-auto">Please check your internet connection, then try again. Your bag is safe.</p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="mt-5 inline-flex items-center gap-2 px-6 py-3 rounded-btn bg-brand text-white text-xs font-bold hover:bg-brand-2 transition-colors cursor-pointer"
      >
        <RefreshCw className="w-4 h-4" /> Try again
      </button>
    </div>
  );
};

/** A product page before the product is there: the picture on the left, name, price and buttons on the right */
export const ProductSkeleton: React.FC = () => (
  <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-6 sm:py-10" aria-busy="true">
    <span className="sr-only" role="status">
      Opening product...
    </span>
    <div aria-hidden="true" className="animate-pulse">
      <Bar className="h-4 w-40 mb-6" />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
        <div className="lg:col-span-7 space-y-4">
          <span className="block aspect-[4/3] rounded-card bg-white border border-line" />
          <div className="flex gap-2.5">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-white border border-line" />
            ))}
          </div>
        </div>
        <div className="lg:col-span-5 rounded-card bg-white border border-line shadow-card p-5 sm:p-7 space-y-5">
          <Bar className="h-4 w-1/3" />
          <div className="space-y-2.5">
            <Bar className="h-7 w-full" />
            <Bar className="h-7 w-3/4" />
          </div>
          <Bar className="h-9 w-2/5" />
          <div className="space-y-2">
            <Bar className="h-3.5 w-full" />
            <Bar className="h-3.5 w-full" />
            <Bar className="h-3.5 w-1/2" />
          </div>
          <Bar className="h-12 w-full !rounded-btn" />
          <Bar className="h-12 w-full !rounded-btn" />
        </div>
      </div>
    </div>
  </div>
);

/** Seller Center or the admin panel is being opened: the app's mark, what is happening, a moving line */
export const AppOpening: React.FC<{ text: string }> = ({ text }) => (
  <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-page" role="status">
    <span className="bands w-16 h-16 rounded-2xl shadow-card flex items-center justify-center font-display text-3xl font-bold text-white" aria-hidden="true">A</span>
    <p className="text-sm font-semibold text-soft">{text}</p>
    <span className="block w-40 h-1 rounded-full bg-mist-2 overflow-hidden" aria-hidden="true">
      <span className="block h-full w-1/3 rounded-full bg-brand animate-[opening_1.1s_ease-in-out_infinite_alternate]" />
    </span>
  </div>
);
