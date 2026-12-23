import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Play, X, ChevronLeft, ChevronRight } from 'lucide-react';
import { smallImage, smallImageSet } from '../services/imageUrl';

// Product page gallery: the big picture (zooms where the mouse points, tap opens full screen, a swipe
// shows the next one), a row of thumbnails for every picture, and the product video (YouTube, Vimeo or
// MP4) when the seller added one. A picture is always shown whole: the frame is never higher than the
// screen (.gallery-frame in index.css).

const youTubeId = (url: string) => {
  const m = url.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{6,20})/);
  return m ? m[1] : '';
};
const vimeoId = (url: string) => {
  const m = url.match(/vimeo\.com\/(?:video\/)?(\d{6,12})/);
  return m ? m[1] : '';
};
const isVideoFile = (url: string) =>
  /\.(mp4|webm|mov)(\?|$)/i.test(url) || /\/o\/products%2F[^?]+\.(mp4|webm|mov)/i.test(url) || /^\/media\/[a-f0-9]+\.(mp4|webm|mov)$/i.test(url);

/** True for links the product page can play: YouTube, Vimeo or a video file */
export const isPlayableVideo = (url?: string) => Boolean(url && (youTubeId(url) || vimeoId(url) || isVideoFile(url)));

/** Plays a YouTube / Vimeo link or an uploaded video file */
export const VideoEmbed: React.FC<{ url: string; title: string; className?: string }> = ({ url, title, className = 'w-full h-full' }) => {
  const yt = youTubeId(url);
  const vm = vimeoId(url);
  if (yt || vm) {
    return (
      <iframe
        src={yt ? `https://www.youtube-nocookie.com/embed/${yt}` : `https://player.vimeo.com/video/${vm}`}
        title={title}
        allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen"
        allowFullScreen
        className={className}
      />
    );
  }
  return <video src={url} controls playsInline preload="metadata" className={`${className} object-contain bg-black`} />;
};

type Slide = { kind: 'image'; src: string } | { kind: 'video'; src: string; youTube: string };

export const ProductGallery: React.FC<{
  images?: string[];
  primaryImage?: string;
  videoUrl?: string;
  alt: string;
  fallback: React.ReactNode;
  /** Shown on the top-left corner of the big picture (e.g. the share button) */
  overlay?: React.ReactNode;
  /** The video was made by AI: a small "AI video" tag is shown on it */
  videoAi?: boolean;
}> = ({ images, primaryImage, videoUrl, alt, fallback, overlay, videoAi }) => {
  const slides = useMemo<Slide[]>(() => {
    const pics = Array.from(new Set([...(images || []), ...(primaryImage ? [primaryImage] : [])].filter(Boolean)));
    const list: Slide[] = pics.map((src) => ({ kind: 'image', src }));
    if (isPlayableVideo(videoUrl)) list.push({ kind: 'video', src: videoUrl!, youTube: youTubeId(videoUrl!) });
    return list;
  }, [images, primaryImage, videoUrl]);
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null);
  const [full, setFull] = useState(false);
  const [broken, setBroken] = useState<Record<string, boolean>>({});
  const [plain, setPlain] = useState<Record<string, boolean>>({});
  const touch = useRef<{ x: number; y: number } | null>(null);

  // The first picture again when another product opens, not when the same product is loaded afresh
  const slidesKey = slides.map((s) => s.src).join('|');
  useEffect(() => setIndex(0), [slidesKey]);
  // Another picture, or full screen: the mouse zoom starts anew
  useEffect(() => setZoom(null), [index, full, slidesKey]);
  // The chosen thumbnail is brought into view inside its own row; the page itself does not move
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const r = row.current, t = r?.children[index] as HTMLElement | undefined;
    if (!r || !t) return;
    const a = r.getBoundingClientRect(), b = t.getBoundingClientRect();
    if (b.left < a.left) r.scrollLeft -= a.left - b.left + 8;
    else if (b.right > a.right) r.scrollLeft += b.right - a.right + 8;
  }, [index, slidesKey]);
  useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFull(false);
      if (e.key === 'ArrowRight') setIndex((i) => (i + 1) % slides.length);
      if (e.key === 'ArrowLeft') setIndex((i) => (i - 1 + slides.length) % slides.length);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [full, slides.length]);

  const current = slides[Math.min(index, slides.length - 1)];
  if (!current || (current.kind === 'image' && slides.length === 1 && broken[current.src])) {
    return (
      <div className="relative aspect-[4/3] gallery-frame w-full bg-white border border-line overflow-hidden rounded-card">
        {fallback}
        {overlay && <div className="absolute top-3 left-3 z-10">{overlay}</div>}
      </div>
    );
  }

  const video = (s: Extract<Slide, { kind: 'video' }>, _big = false) => <VideoEmbed url={s.src} title={`${alt} video`} />;

  const step = (dir: 1 | -1) => setIndex((i) => (i + dir + slides.length) % slides.length);
  // A sideways swipe with one finger over a picture (a video keeps its own controls)
  const swipe =
    slides.length > 1 && current.kind === 'image'
      ? {
          onTouchStart: (e: React.TouchEvent) => {
            touch.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
          },
          onTouchEnd: (e: React.TouchEvent) => {
            const from = touch.current, to = e.changedTouches[0];
            touch.current = null;
            if (!from || !to || e.touches.length) return;
            const dx = to.clientX - from.x, dy = to.clientY - from.y;
            if (Math.abs(dx) > 40 && Math.abs(dx) > 1.5 * Math.abs(dy)) step(dx < 0 ? 1 : -1);
          },
        }
      : {};
  // small WebP copies for the big picture and the thumbnails (full screen keeps the original)
  const mainSet = current.kind === 'image' && !plain[current.src] ? smallImageSet(current.src, [480, 800, 1200]) : undefined;

  return (
    <div className="space-y-3 min-w-0">
      <div {...swipe} className="relative aspect-[4/3] gallery-frame w-full bg-white border border-line overflow-hidden rounded-card [touch-action:pan-y_pinch-zoom]">
        {current.kind === 'image' ? (
          <img
            key={`${current.src}|${plain[current.src] ? 1 : 0}`}
            src={mainSet ? smallImage(current.src, 800) : current.src}
            srcSet={mainSet}
            sizes={mainSet ? '(min-width: 1024px) 50vw, 100vw' : undefined}
            fetchPriority="high"
            alt={alt}
            onError={() =>
              // the small copy failed: the original picture is tried before giving up
              mainSet ? setPlain((p) => ({ ...p, [current.src]: true })) : setBroken((b) => ({ ...b, [current.src]: true }))
            }
            onPointerMove={(e) => {
              // Only a real mouse zooms: after a tap a phone sends one mouse move and never a "mouse left",
              // so the picture would stay twice as big and cut off
              if (e.pointerType !== 'mouse') return;
              // (the frame is measured, not the picture, which is bigger while it is zoomed)
              const r = e.currentTarget.parentElement!.getBoundingClientRect();
              setZoom({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 });
            }}
            onPointerLeave={() => setZoom(null)}
            onClick={() => setFull(true)}
            style={zoom ? { transform: 'scale(2)', transformOrigin: `${zoom.x}% ${zoom.y}%` } : undefined}
            className="w-full h-full object-contain cursor-zoom-in transition-transform duration-150"
          />
        ) : (
          video(current)
        )}
        {current.kind === 'video' && videoAi && (
          <span className="absolute top-3 right-3 z-10 px-2 py-0.5 rounded-full bg-black/60 text-white text-3xs font-semibold pointer-events-none">
            AI video
          </span>
        )}
        {overlay && <div className="absolute top-3 left-3 z-10">{overlay}</div>}
        {slides.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => step(-1)}
              aria-label="Previous"
              className="absolute left-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/90 shadow flex items-center justify-center cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => step(1)}
              aria-label="Next"
              className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/90 shadow flex items-center justify-center cursor-pointer"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
            <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-full bg-black/60 text-white text-3xs font-mono">
              {index + 1}/{slides.length}
            </span>
          </>
        )}
      </div>

      {slides.length > 1 && (
        <div ref={row} className="flex gap-2 overflow-x-auto overscroll-x-contain pb-1">
          {slides.map((s, i) => (
            <button
              key={`${s.kind}-${s.src}`}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={s.kind === 'video' ? 'Play video' : `Picture ${i + 1}`}
              className={`relative shrink-0 w-16 h-16 sm:w-20 sm:h-20 rounded-lg border-2 overflow-hidden bg-mist cursor-pointer ${
                i === index ? 'border-brand' : 'border-transparent hover:border-black/30'
              }`}
            >
              {s.kind === 'image' ? (
                <img
                  src={plain[s.src] ? s.src : smallImage(s.src, 160)}
                  onError={(e) => {
                    if (e.currentTarget.src.indexOf('/img/') >= 0) setPlain((p) => ({ ...p, [s.src]: true }));
                  }}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-contain bg-white"
                />
              ) : (
                <>
                  {s.youTube ? (
                    <img src={`https://i.ytimg.com/vi/${s.youTube}/mqdefault.jpg`} alt="" loading="lazy" className="w-full h-full object-cover" />
                  ) : vimeoId(s.src) ? (
                    <span className="block w-full h-full bg-[#1AB7EA]" />
                  ) : (
                    <video src={`${s.src}#t=0.5`} muted preload="metadata" className="w-full h-full object-cover" />
                  )}
                  <span className="absolute inset-0 flex items-center justify-center bg-black/30">
                    <Play className="w-6 h-6 text-white" fill="currentColor" />
                  </span>
                </>
              )}
            </button>
          ))}
        </div>
      )}

      {full && (
        <div className="fixed inset-0 z-[100] bg-black/95 flex items-center justify-center" onClick={() => setFull(false)}>
          <button type="button" aria-label="Close" className="absolute top-4 right-4 text-white cursor-pointer" onClick={() => setFull(false)}>
            <X className="w-7 h-7" />
          </button>
          {slides.length > 1 && (
            <>
              <button
                type="button"
                aria-label="Previous"
                onClick={(e) => {
                  e.stopPropagation();
                  step(-1);
                }}
                className="absolute left-3 text-white cursor-pointer"
              >
                <ChevronLeft className="w-9 h-9" />
              </button>
              <button
                type="button"
                aria-label="Next"
                onClick={(e) => {
                  e.stopPropagation();
                  step(1);
                }}
                className="absolute right-3 text-white cursor-pointer"
              >
                <ChevronRight className="w-9 h-9" />
              </button>
            </>
          )}
          <div {...swipe} className="w-[92vw] h-[82vh] supports-[height:1dvh]:h-[82dvh] [touch-action:pan-y_pinch-zoom]" onClick={(e) => e.stopPropagation()}>
            {current.kind === 'image' ? <img src={current.src} alt={alt} className="w-full h-full object-contain" /> : video(current, true)}
          </div>
        </div>
      )}
    </div>
  );
};
