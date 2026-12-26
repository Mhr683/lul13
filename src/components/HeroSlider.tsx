import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Flame, PlayCircle, Sparkles, Tag, Zap } from 'lucide-react';
import type { Product, StoreSettings } from '../types/store';
import type { Campaign } from '../services/promotions';
import { formatPKR } from '../services/abstractions';
import { formatMoney } from '../services/currency';
import { heroSlides, pctOff, type HeroSlideData } from '../services/heroSlides';
import { controlled } from '../services/functionSwitches';

// Home page hero: slides that move by themselves (and with a swipe) — live campaigns, flash deals
// with a running countdown, product videos, big discounts, new arrivals and the store's own slide.
// Everything comes from the catalog already loaded in the browser: no extra database reads.
// Below it, a strip of trending products scrolls on its own.

type P = Product & { flashActive?: boolean };

// The slides and their order come from services/heroSlides (the server picks the same first picture)
type Slide = HeroSlideData<P> & { open: () => void };

// Product ads show the whole picture big with only the price and offers (no description)
const isProductSlide = (s: Slide) => s.kind === 'FLASH' || s.kind === 'VIDEO' || s.kind === 'SALE' || s.kind === 'NEW';

const AUTO_MS = 5000;
const VIDEO_MS = 9000;

const Countdown: React.FC<{ endsAt: string }> = ({ endsAt }) => {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.floor((Date.parse(endsAt) - now) / 1000));
  const parts = [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map((n) => String(n).padStart(2, '0'));
  return (
    <span className="inline-flex items-center gap-1 font-mono tabular-nums">
      {parts.map((p, i) => (
        <React.Fragment key={i}>
          {i > 0 && <span className="opacity-70">:</span>}
          <span className="px-1.5 py-0.5 bg-white text-[#B91C1C] font-bold rounded">{p}</span>
        </React.Fragment>
      ))}
    </span>
  );
};

// Videos start by themselves only on bigger screens without data saver. On phones a product video
// (often 3 MB or more) made the home page very slow on mobile data: there the picture shows with a
// play button, and the video loads only when the visitor taps it.
const AUTO_VIDEO =
  typeof window !== 'undefined' &&
  !!window.matchMedia &&
  window.matchMedia('(min-width: 768px)').matches &&
  !(navigator as any).connection?.saveData;

// The slide's video. Some phones (battery saver, data saver, older Android) do not start a video by
// themselves: then it is started from code, and if the phone still refuses, a big play button shows
// so one tap starts it (the tap plays the video instead of opening the product).
const HeroVideo: React.FC<{ src: string; poster?: string; fill?: boolean; onStart?: () => void }> = ({ src, poster, fill, onStart }) => {
  const ref = useRef<HTMLVideoElement>(null);
  // phones: no video at all until the play button is tapped
  const [wanted, setWanted] = useState(AUTO_VIDEO);
  const [blocked, setBlocked] = useState(false);
  // (a full-size video shows only once it really plays; until then the picture under it shows)
  const [playing, setPlaying] = useState(false);
  const start = () => {
    const v = ref.current;
    if (!v) return;
    v.muted = true;
    const p = v.play();
    if (p && typeof p.then === 'function') p.then(() => setBlocked(false)).catch(() => setBlocked(true));
  };
  useEffect(() => {
    if (!wanted) return;
    start();
    // Still not playing after 2.5 s (no error either): offer the button
    const t = setTimeout(() => {
      const v = ref.current;
      if (v && v.paused) setBlocked(true);
    }, 2500);
    return () => clearTimeout(t);
  }, [src, wanted]);
  if (!wanted) {
    return (
      <button
        type="button"
        aria-label="Play video"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          onStart?.();
          setWanted(true);
        }}
        className="absolute inset-0 flex items-center justify-center cursor-pointer"
      >
        <PlayCircle className="w-16 h-16 text-white drop-shadow-lg" />
      </button>
    );
  }
  return (
    <>
      <video
        ref={ref}
        src={src}
        poster={poster}
        className={fill ? `w-full h-full object-cover transition-opacity duration-500 ${playing && !blocked ? 'opacity-100' : 'opacity-0'}` : 'max-h-full max-w-full object-contain sm:rounded shadow-2xl'}
        autoPlay
        muted
        loop
        playsInline
        preload="metadata"
        onPlaying={() => {
          setBlocked(false);
          setPlaying(true);
        }}
      />
      {blocked && (
        <button
          type="button"
          aria-label="Play video"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            start();
          }}
          className="absolute inset-0 flex items-center justify-center cursor-pointer"
        >
          <PlayCircle className="w-16 h-16 text-white drop-shadow-lg" />
        </button>
      )}
    </>
  );
};

const HeroSliderOpen: React.FC<{
  products: P[];
  campaigns: Campaign[];
  settings: StoreSettings;
  onOpenProduct: (p: Product) => void;
  onOpenCampaign: (c: Campaign) => void;
  onShopAll: () => void;
  renderImage: (src: string, alt: string, className: string, eager: boolean) => React.ReactNode;
}> = ({ products, campaigns, settings, onOpenProduct, onOpenCampaign, onShopAll, renderImage }) => {
  // The page passes new handler functions on every render; reading them through a ref keeps the
  // slides (and the autoplay timer) from being rebuilt each time
  const handlers = useRef({ onOpenProduct, onOpenCampaign, onShopAll });
  handlers.current = { onOpenProduct, onOpenCampaign, onShopAll };
  const slides = useMemo<Slide[]>(
    () =>
      heroSlides(products, campaigns, settings).map((d) => ({
        ...d,
        open: d.product
          ? () => handlers.current.onOpenProduct(d.product as Product)
          : d.campaign
            ? () => handlers.current.onOpenCampaign(d.campaign as Campaign)
            : () => handlers.current.onShopAll(),
      })),
    [products, campaigns, settings]
  );

  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = slides.length;
  const active = Math.min(index, count - 1);
  const go = useCallback((i: number) => setIndex(((i % count) + count) % count), [count]);

  // Moves on by itself; waits while the visitor holds or hovers it, or the tab is hidden (then it
  // tries again a little later instead of stopping for good)
  const [retry, setRetry] = useState(0);
  // a video the visitor started by tapping keeps its slide until they swipe on
  const [hold, setHold] = useState(false);
  useEffect(() => setHold(false), [active]);
  useEffect(() => {
    if (paused || hold || count < 2) return;
    const ms = slides[active]?.kind === 'VIDEO' && AUTO_VIDEO ? VIDEO_MS : AUTO_MS;
    const t = setTimeout(() => {
      if (document.visibilityState === 'visible') go(active + 1);
      else setRetry((n) => n + 1);
    }, ms);
    return () => clearTimeout(t);
  }, [active, paused, hold, count, go, slides[active]?.kind, retry]);

  // Swipe with a finger (or drag with the mouse)
  // The distance lives in the ref too: a quick swipe can end before React has re-rendered
  const drag = useRef<{ x: number; y: number; moved: boolean; dx: number } | null>(null);
  const [dx, setDx] = useState(0);
  const onDown = (e: React.PointerEvent) => {
    drag.current = { x: e.clientX, y: e.clientY, moved: false, dx: 0 };
    setPaused(true);
  };
  const onMove = (e: React.PointerEvent) => {
    if (!drag.current) return;
    const mx = e.clientX - drag.current.x;
    if (Math.abs(mx) > 8 && Math.abs(mx) > Math.abs(e.clientY - drag.current.y)) {
      drag.current.moved = true;
      drag.current.dx = mx;
      setDx(mx);
    }
  };
  const onUp = () => {
    if (!drag.current) return;
    const moved = drag.current.dx;
    if (moved < -50) go(active + 1);
    else if (moved > 50) go(active - 1);
    setDx(0);
    setTimeout(() => (drag.current = null), 0);
    setPaused(false);
  };
  const clickSlide = (s: Slide) => {
    if (drag.current?.moved) return;
    s.open();
  };

  if (!count) return null;

  return (
    <section
      className="relative overflow-hidden bg-ink select-none"
      aria-roledescription="carousel"
      aria-label="Offers and products"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <style>{`
        @keyframes hs-zoom { from { transform: scale(1) } to { transform: scale(1.08) } }
        @keyframes hs-up { from { opacity: 0; transform: translateY(14px) } to { opacity: 1; transform: none } }
        /* the progress line grows with transform, not width: a width animation made the phone lay out and
           re-paint the page on every frame for the whole 9 s (taps felt slow, measured ~0.4 s) */
        @keyframes hs-bar { from { transform: scaleX(0) } to { transform: scaleX(1) } }
        .hs-zoom { animation: hs-zoom 9s ease-out forwards }
        .hs-up { animation: hs-up .6s ease-out both }
        /* product ads: the picture flies in from the side, then keeps floating gently; offers pop in */
        @keyframes hs-fly { 0% { opacity: 0; transform: translateX(28%) translateY(6%) scale(1.25) rotate(2deg) } 60% { opacity: 1 } 100% { opacity: 1; transform: none } }
        @keyframes hs-float { 0%, 100% { transform: scale(1.04) translateY(0) } 50% { transform: scale(1.09) translateY(-2.5%) } }
        @keyframes hs-pop { 0% { opacity: 0; transform: translateY(18px) scale(.85) } 70% { opacity: 1; transform: translateY(-3px) scale(1.04) } 100% { opacity: 1; transform: none } }
        .hs-fly { animation: hs-fly 1.1s cubic-bezier(.2,.9,.25,1) both }
        .hs-float { animation: hs-float 6s ease-in-out 1.1s infinite }
        .hs-pop { animation: hs-pop .6s cubic-bezier(.2,.9,.25,1) both }
        /* the "Watch & shop" button pops in by size only: a fade left its text half-transparent for a moment,
           hard to read (and flagged as low contrast by Google's accessibility check) */
        @keyframes hs-cta { 0% { transform: scale(0) } 70% { transform: scale(1.06) } 100% { transform: none } }
        .hs-cta { animation: hs-cta .6s cubic-bezier(.2,.9,.25,1) both }
        /* from tablet width on the words stand on the store's green, cut along the slant of the ribbon in the logo; the
           picture fills the rest. The server draws the same shape before the app starts (server.ts, FIRST_SCREEN_CSS) */
        .hs-panel { --slant: 64px; position: absolute; inset: 0 auto 0 0; width: calc(46% + 14px); background: var(--color-brand); pointer-events: none }
        .hs-panel::before { content: ''; position: absolute; inset: 0 14px 0 0; background: var(--color-brand-night) }
        .hs-panel, .hs-panel::before { clip-path: polygon(0 0, 100% 0, calc(100% - var(--slant)) 100%, 0 100%) }
        @media (min-width: 1024px) { .hs-panel { --slant: 96px } }
      `}</style>

      <div
        className="flex touch-pan-y"
        style={{ transform: `translateX(calc(${-active * 100}% + ${dx}px))`, transition: dx ? 'none' : 'transform 600ms cubic-bezier(.22,.8,.2,1)' }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onPointerLeave={() => drag.current && onUp()}
      >
        {slides.map((s, i) => {
          const isActive = i === active;
          // the current, next and first pictures load at once (the others wait), so a slide never shows empty
          const near = (k: number) => k === 0 || k === active || k === (active + 1) % count;
          const off = pctOff(s.price || 0, s.oldPrice);
          return (
            <div
              key={s.key}
              className={`relative w-full shrink-0 h-[420px] max-[380px]:h-[370px] sm:h-[400px] lg:h-[480px] cursor-pointer bg-gradient-to-br ${s.accent}`}
              onClick={() => clickSlide(s)}
              aria-hidden={!isActive}
              role="group"
              aria-label={`${i + 1} of ${count}: ${s.title}`}
            >
              {/* Soft blurred copy of the picture fills the background */}
              {s.image && (
                <div className="absolute inset-0 opacity-40 blur-2xl scale-110 pointer-events-none">
                  {renderImage(s.image, '', 'w-full h-full object-cover', i === 0)}
                </div>
              )}
              {isProductSlide(s) ? (
                <>
                  {/* Product ad. Phones: the picture fills the whole ad, price and offers sit on top of it. Wider: side by side */}
                  <div className="absolute inset-0 sm:left-[36%] overflow-hidden">
                    {s.video && isActive ? (
                      <>
                        {/* the picture under the video: shows while the video loads or if the phone does not play it */}
                        {s.image && <div className="absolute inset-0">{renderImage(s.image, s.title, 'h-full w-full object-cover', near(i))}</div>}
                        <div className="absolute inset-0 hs-fly">
                          <HeroVideo src={s.video} poster={s.image} fill onStart={() => setHold(true)} />
                        </div>
                      </>
                    ) : s.image ? (
                      <div className={`h-full w-full ${isActive ? 'hs-fly' : ''}`}>
                        <div className={`h-full w-full ${isActive ? 'hs-float' : ''}`}>
                        {renderImage(s.image, s.title, 'h-full w-full object-cover', near(i))}
                        </div>
                      </div>
                    ) : null}
                    {s.video && !isActive && <PlayCircle className="absolute inset-0 m-auto w-14 h-14 text-white/80" />}
                  </div>
                  <div className="sm:hidden absolute inset-x-0 bottom-0 h-[62%] bg-gradient-to-t from-black/90 via-black/55 to-transparent pointer-events-none" />
                  <div className="hs-panel hidden sm:block" aria-hidden="true" />
                  <div
                    key={isActive ? `on-${s.key}` : s.key}
                    className="absolute inset-x-0 bottom-0 sm:bottom-auto sm:top-1/2 sm:-translate-y-1/2 sm:left-0 sm:right-auto sm:w-[40%] 2xl:w-[42%] px-4 sm:pl-16 lg:pl-20 sm:pr-0 2xl:pl-[calc(50vw-676px)] pb-8 sm:pb-0 text-white space-y-1.5 sm:space-y-3"
                  >
                    <div className={`${isActive ? 'hs-pop' : ''} flex flex-wrap items-center gap-1.5`} style={{ animationDelay: '450ms' }}>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-white/15 backdrop-blur border border-white/25 text-3xs sm:text-2xs font-bold rounded-full">
                        {s.kind === 'FLASH' ? <Zap className="w-3 h-3 text-yellow-300" /> : s.kind === 'SALE' ? <Tag className="w-3 h-3" /> : s.kind === 'VIDEO' ? <PlayCircle className="w-3 h-3" /> : <Sparkles className="w-3 h-3" />}
                        {s.badge}
                      </span>
                      {(s.promos || []).map((p) => (
                        <span key={p} className="px-2 py-0.5 bg-brand text-white text-3xs sm:text-2xs font-bold rounded-full">
                          {p}
                        </span>
                      ))}
                    </div>
                    {/* (no product name: the picture, price and offers speak for themselves) */}
                    <div className={`${isActive ? 'hs-pop' : ''} flex flex-wrap items-center gap-x-2.5 gap-y-1`} style={{ animationDelay: '650ms' }}>
                      {s.price ? <span className="text-3xl sm:text-4xl lg:text-5xl leading-none font-extrabold font-mono text-white">{formatMoney(s.price)}</span> : null}
                      {off > 0 && (
                        <>
                          <span className="text-xs sm:text-base line-through text-white/65 font-mono">{formatMoney(Number(s.oldPrice))}</span>
                          <span className="px-1.5 py-0.5 bg-[#DC2626] text-white text-2xs sm:text-xs font-bold rounded">-{off}%</span>
                          <span className="text-2xs sm:text-xs font-semibold text-gold">Save {formatMoney(Number(s.oldPrice) - Number(s.price))}</span>
                        </>
                      )}
                      {s.endsAt && (
                        <span className="flex items-center gap-1.5 text-2xs sm:text-xs font-semibold">
                          Ends in <Countdown endsAt={s.endsAt} />
                        </span>
                      )}
                    </div>
                    <div className={isActive ? 'hs-cta' : ''} style={{ animationDelay: '850ms' }}>
                      <span className="inline-flex items-center gap-1.5 px-4 sm:px-6 py-1.5 sm:py-3 bg-white text-ink text-xs sm:text-sm font-bold rounded-full shadow-lg">
                        {s.cta} <ArrowRight className="w-4 h-4" />
                      </span>
                    </div>
                  </div>
                </>
              ) : (
              <>
              <div className="absolute inset-0 bg-gradient-to-t sm:bg-gradient-to-r from-black/75 via-black/35 to-black/5 pointer-events-none" />

              <div className="relative h-full max-w-[1400px] mx-auto px-4 sm:px-14 2xl:px-6 grid grid-cols-1 sm:grid-cols-2 items-center gap-4">
                {/* The product / banner, gently zooming while it is shown */}
                <div className="absolute inset-x-0 top-0 h-[47%] sm:static sm:h-full sm:order-2 flex items-center justify-center overflow-hidden">
                  {s.video && isActive ? (
                    <HeroVideo src={s.video} poster={s.image} />
                  ) : s.image ? (
                    <div className={`h-full w-full flex items-center justify-center p-3 sm:p-8 ${isActive ? 'hs-zoom' : ''}`}>
                      {renderImage(s.image, s.title, 'max-h-full max-w-full object-contain drop-shadow-2xl rounded', i === 0)}
                    </div>
                  ) : (
                    <Sparkles className="w-24 h-24 text-white/20" />
                  )}
                  {s.video && !isActive && <PlayCircle className="absolute w-14 h-14 text-white/80" />}
                </div>

                {/* Words: badge, title, price / countdown, button */}
                <div key={isActive ? `on-${s.key}` : s.key} className="relative z-10 self-end sm:self-center pb-9 sm:pb-0 text-white space-y-1.5 sm:space-y-3 sm:order-1">
                  <span className={`${isActive ? 'hs-up' : ''} inline-flex items-center gap-1.5 px-2.5 py-1 bg-white/15 backdrop-blur border border-white/25 text-2xs sm:text-xs font-bold rounded-full`}>
                    {s.kind === 'FLASH' ? <Zap className="w-3.5 h-3.5 text-yellow-300" /> : s.kind === 'SALE' ? <Tag className="w-3.5 h-3.5" /> : s.kind === 'VIDEO' ? <PlayCircle className="w-3.5 h-3.5" /> : s.kind === 'CAMPAIGN' ? <Flame className="w-3.5 h-3.5 text-orange-300" /> : <Sparkles className="w-3.5 h-3.5" />}
                    {s.badge}
                  </span>
                  <h2
                    className={`${isActive ? 'hs-up' : ''} text-lg sm:text-3xl lg:text-5xl font-display font-bold leading-tight line-clamp-2 [text-shadow:0_2px_8px_rgba(0,0,0,0.5)]`}
                    style={{ animationDelay: '80ms' }}
                  >
                    {s.title}
                  </h2>
                  {s.subtitle && (
                    <p className={`${isActive ? 'hs-up' : ''} hidden sm:block text-sm lg:text-base text-white/85 max-w-md line-clamp-2`} style={{ animationDelay: '140ms' }}>
                      {s.subtitle}
                    </p>
                  )}
                  {(s.price || s.endsAt) && (
                    <div className={`${isActive ? 'hs-up' : ''} flex flex-wrap items-center gap-x-3 gap-y-1.5`} style={{ animationDelay: '200ms' }}>
                      {s.price ? <span className="text-lg sm:text-2xl font-extrabold font-mono">{formatMoney(s.price)}</span> : null}
                      {off > 0 && (
                        <>
                          <span className="text-xs sm:text-sm line-through text-white/60 font-mono">{formatMoney(Number(s.oldPrice))}</span>
                          <span className="px-1.5 py-0.5 bg-[#DC2626] text-white text-2xs font-bold rounded">-{off}%</span>
                        </>
                      )}
                      {s.endsAt && (
                        <span className="flex items-center gap-1.5 text-2xs sm:text-xs font-semibold">
                          Ends in <Countdown endsAt={s.endsAt} />
                        </span>
                      )}
                    </div>
                  )}
                  <div className={isActive ? 'hs-up' : ''} style={{ animationDelay: '260ms' }}>
                    <span className="inline-flex items-center gap-2 mt-1 px-4 sm:px-6 py-2 sm:py-3 bg-white text-ink text-xs sm:text-sm font-bold rounded-full shadow-lg group-hover:gap-3 transition-all">
                      {s.cta} <ArrowRight className="w-4 h-4" />
                    </span>
                  </div>
                </div>
              </div>
              </>
              )}
            </div>
          );
        })}
      </div>

      {count > 1 && (
        <>
          <button
            type="button"
            onClick={() => go(active - 1)}
            aria-label="Previous slide"
            className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 items-center justify-center rounded-full bg-ink/45 hover:bg-ink/70 backdrop-blur text-white cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => go(active + 1)}
            aria-label="Next slide"
            className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 items-center justify-center rounded-full bg-ink/45 hover:bg-ink/70 backdrop-blur text-white cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
          {/* Dots; the current one fills up until the next slide */}
          {/* The dots stay small, but each one's tap area is 24 px wide and high (easier to hit on a phone) */}
          <div className="absolute bottom-3 left-0 right-0 flex justify-center">
            {slides.map((s, i) => (
              <button
                key={s.key}
                type="button"
                onClick={() => go(i)}
                aria-label={`Go to slide ${i + 1}`}
                className="h-6 -my-[9px] px-[9px] flex items-center cursor-pointer"
              >
                <span className={`block h-1.5 rounded-full overflow-hidden bg-white/35 transition-all ${i === active ? 'w-8' : 'w-1.5'}`}>
                  {i === active && (
                    <span
                      key={`${active}-${paused}`}
                      className="block h-full w-full bg-white origin-left"
                      style={{ animation: paused || hold ? 'none' : `hs-bar ${s.kind === 'VIDEO' && AUTO_VIDEO ? VIDEO_MS : AUTO_MS}ms linear forwards` }}
                    />
                  )}
                </span>
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
};

/** Products that scroll sideways on their own (tap one to open it; touching it pauses it) */
const TrendingTickerOpen: React.FC<{
  products: P[];
  onOpen: (p: Product) => void;
  renderImage: (src: string, alt: string, className: string, eager: boolean) => React.ReactNode;
}> = ({ products, onOpen, renderImage }) => {
  const list = useMemo(
    () =>
      products
        .filter((p) => p.status === 'ACTIVE' && p.stock > 0 && p.primaryImage)
        .sort((a, b) => Number(!!b.bestSeller) - Number(!!a.bestSeller) || (Number(b.reviewCount) || 0) - (Number(a.reviewCount) || 0))
        .slice(0, 14),
    [products]
  );
  if (list.length < 4) return null;
  const row = [...list, ...list];
  return (
    <div className="bg-white border-b border-line py-2.5 overflow-hidden">
      <style>{`
        @keyframes tt-move { from { transform: translateX(0) } to { transform: translateX(-50%) } }
        .tt-track { animation: tt-move ${list.length * 4}s linear infinite }
        .tt-wrap:hover .tt-track, .tt-wrap:active .tt-track { animation-play-state: paused }
      `}</style>
      <div className="flex items-center gap-3">
        <span className="shrink-0 pl-3 sm:pl-6 flex items-center gap-1 text-2xs sm:text-xs font-extrabold text-[#B91C1C]">
          <Flame className="w-4 h-4" /> Trending
        </span>
        <div className="tt-wrap flex-1 overflow-hidden">
          <div className="tt-track flex w-max gap-2.5">
            {row.map((p, i) => (
              <button
                key={`${p.id}-${i}`}
                type="button"
                onClick={() => onOpen(p)}
                className="flex items-center gap-2 pr-3 bg-mist border border-line rounded-full cursor-pointer hover:border-black/30"
              >
                <span className="w-9 h-9 rounded-full overflow-hidden bg-white shrink-0">{renderImage(p.primaryImage!, p.name, 'w-full h-full object-cover', false)}</span>
                <span className="text-2xs font-semibold text-ink max-w-[120px] truncate">{p.name}</span>
                <span className="text-2xs font-extrabold font-mono text-brand">{formatMoney(p.price)}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export const HeroSlider = controlled('store.slider', HeroSliderOpen);

export const TrendingTicker = controlled('store.trending', TrendingTickerOpen);
