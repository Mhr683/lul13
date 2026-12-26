import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, ImagePlus, Lightbulb, Link2, Loader2, Sparkles, Star, Video, Wand2, X } from 'lucide-react';
import { edgeColour, onWhite, whitenBackground, type Pixels } from '../services/pictureBackground';
import type { MainPicture } from '../services/listingQuality';
import { ui } from './SellerUi';
import { HelpDot } from './HelpDot';

// Pictures (up to 9, the first is the main one shown on product cards) and one optional video for a
// product in Seller Center. Files are uploaded through `upload`; links (https://...) can be pasted too.
// The 9 places follow the picture set big marketplaces use (main on white, features, benefits, size, ...).

export const MAX_IMAGES = 9;

export const IMAGE_SLOTS: { title: string; tip: string }[] = [
  { title: 'Main', tip: 'Only the product on a pure white background, no text or logo; the product fills most of the picture' },
  { title: 'Features', tip: 'The product with its 3-5 main features pointed out (e.g. "3 heat levels", "USB-C")' },
  { title: 'Benefits', tip: 'What the customer gains: how it makes life easier' },
  { title: 'Size', tip: 'Length, width, height and weight, next to a hand or an everyday object' },
  { title: 'Lifestyle', tip: 'The product being used in real life: at home, at work, by a person' },
  { title: 'How to use', tip: '3-4 steps with pictures (1 → 2 → 3), little text' },
  { title: 'Why us', tip: 'Why buy from your shop: quality, guarantee, Cash on Delivery, easy return' },
  { title: 'Compare', tip: 'Your product vs. ordinary ones with ✓ and ✗; never another brand\'s name or logo (write "Others")' },
  { title: 'In the box', tip: 'Everything that comes in the package, laid out and counted' },
];

// Cut-out pictures (remove.bg, Photoroom, Pixelcut) have a see-through background
const seeThrough = (img: HTMLImageElement) => {
  const size = 100;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return false;
  ctx.drawImage(img, 0, 0, size, size);
  const d = ctx.getImageData(0, 0, size, size).data;
  let clear = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] < 200) clear++;
  return clear > size * size * 0.005;
};

// Large phone photos are shrunk in the browser (longest side 2000 px, JPEG) before upload: the 2000 x 2000
// pictures sellers make for the 9-picture set stay sharp. A see-through background becomes white
export async function shrinkImage(file: File): Promise<Blob> {
  const small = file.size < 350 * 1024;
  const maybeClear = /^image\/(png|webp|avif)$/.test(file.type);
  if (file.type === 'image/gif' || (small && !maybeClear)) return file;
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = url;
    });
    const clear = maybeClear && seeThrough(img);
    if (small && !clear) return file;
    const scale = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', clear ? 0.92 : 0.86));
    return blob && (clear || blob.size < file.size) ? blob : file;
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(url);
  }
}

const loadPicture = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    if (/^https?:\/\//i.test(src) && !src.startsWith(location.origin)) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('The picture could not be opened.'));
    img.src = src;
  });

/** The picture on a canvas, longest side at most `most` pixels (or exactly w × h); see-through parts show white */
const onCanvas = (img: CanvasImageSource, w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return c;
};
const fullSize = (img: HTMLImageElement) => {
  const scale = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
  return onCanvas(img, img.naturalWidth * scale, img.naturalHeight * scale);
};
const pixelsOf = (c: HTMLCanvasElement): Pixels => c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height);
const smallPixels = (img: CanvasImageSource) => pixelsOf(onCanvas(img, 200, 200));
const isSquare = (w: number, h: number) => Math.abs(w - h) <= Math.max(w, h) * 0.03;
const asJpeg = (c: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('The picture could not be made.'))), 'image/jpeg', 0.92));

/** The canvas with borders, so that it is square; the borders have the colour of the picture's edge when it is plain */
const squared = (c: HTMLCanvasElement) => {
  const side = Math.max(c.width, c.height);
  const { colour, share } = edgeColour(pixelsOf(onCanvas(c, 200, 200)));
  const out = document.createElement('canvas');
  out.width = side;
  out.height = side;
  const ctx = out.getContext('2d')!;
  ctx.fillStyle = share >= 0.6 && Math.min(...colour) < 242 ? `rgb(${colour.join(',')})` : '#fff';
  ctx.fillRect(0, 0, side, side);
  ctx.drawImage(c, Math.round((side - c.width) / 2), Math.round((side - c.height) / 2));
  return out;
};
const whitened = (c: HTMLCanvasElement) => {
  const p = whitenBackground(pixelsOf(c));
  if (!p) return null;
  const ctx = c.getContext('2d')!;
  const d = ctx.createImageData(p.width, p.height);
  d.data.set(p.data);
  ctx.putImageData(d, 0, 0);
  return c;
};

/** A background that looks white but is not quite (off-white, light grey): put right without asking */
const nearlyWhite = (p: Pixels) => {
  const { colour, share } = edgeColour(p);
  return share >= 0.8 && Math.min(...colour) >= 220;
};

/**
 * A new main picture made ready: a nearly white background becomes pure white and a picture on white becomes square.
 * Other pictures are only shrunk. `done` says what was changed, `white` whether it is on pure white in the end.
 */
export async function prepareMainPicture(file: File): Promise<{ blob: Blob; done: string; white: boolean }> {
  if (file.type === 'image/gif') return { blob: file, done: '', white: false };
  const url = URL.createObjectURL(file);
  try {
    const img = await loadPicture(url);
    const small = smallPixels(img);
    let c: HTMLCanvasElement | null = null;
    const done: string[] = [];
    if (!onWhite(small) && nearlyWhite(small)) {
      c = whitened(fullSize(img));
      if (c) done.push('the background is pure white now');
    }
    if ((c || onWhite(small)) && !isSquare(img.naturalWidth, img.naturalHeight)) {
      c = squared(c || fullSize(img));
      done.push('the picture is square now');
    }
    return c ? { blob: await asJpeg(c), done: done.join(' and '), white: true } : { blob: await shrinkImage(file), done: '', white: onWhite(small) };
  } catch {
    return { blob: await shrinkImage(file), done: '', white: false };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The picture with its plain background made white (and square), or null when the background is not plain */
export async function whitenPicture(src: string): Promise<Blob | null> {
  const c = whitened(fullSize(await loadPicture(src)));
  return c && asJpeg(isSquare(c.width, c.height) ? c : squared(c));
}
const squarePicture = async (src: string) => asJpeg(squared(fullSize(await loadPicture(src))));

// Checks a picture: square, big enough, and (for the main picture) a white background. Pictures from other websites
// that the browser may not read get only the size check.
export type PictureCheck = {
  width: number;
  height: number;
  square: boolean;
  bigEnough: boolean;
  whiteBackground: boolean | null;
  /** Not on white, but the background is plain: 'light' is put right by itself, 'colour' with one click */
  plain: 'light' | 'colour' | null;
};
const checkCache = new Map<string, Promise<PictureCheck | null>>();
export function checkPicture(src: string): Promise<PictureCheck | null> {
  const hit = checkCache.get(src);
  if (hit) return hit;
  const about = (img: HTMLImageElement, whiteBackground: boolean | null, plain: PictureCheck['plain']): PictureCheck => ({
    width: img.naturalWidth,
    height: img.naturalHeight,
    square: isSquare(img.naturalWidth, img.naturalHeight),
    bigEnough: Math.min(img.naturalWidth, img.naturalHeight) >= 1000,
    whiteBackground,
    plain,
  });
  const job = loadPicture(src)
    .then((img) => {
      try {
        const p = smallPixels(img);
        if (onWhite(p)) return about(img, true, null);
        return about(img, false, whitenBackground(p) ? (nearlyWhite(p) ? 'light' : 'colour') : null);
      } catch {
        return about(img, null, null);
      }
    })
    // A website that does not allow reading its pictures: load it plainly, only the size is checked
    .catch(
      () =>
        new Promise<PictureCheck | null>((resolve) => {
          const img = new Image();
          img.onload = () => resolve(about(img, null, null));
          img.onerror = () => resolve(null);
          img.src = src;
        })
    );
  checkCache.set(src, job);
  return job;
}

export const mainPictureState = (src: string | undefined, c: PictureCheck | null | undefined): MainPicture =>
  !src ? 'none' : c === undefined ? 'checking' : c?.whiteBackground === true ? 'white' : c?.whiteBackground === false ? 'other' : 'unreadable';

/** What the check says about the main picture, for the form around the pictures */
export function useMainPicture(src: string | undefined): MainPicture {
  const [seen, setSeen] = useState<{ src: string; check: PictureCheck | null } | null>(null);
  useEffect(() => {
    if (!src) return;
    let alive = true;
    checkPicture(src).then((check) => alive && setSeen({ src, check }));
    return () => {
      alive = false;
    };
  }, [src]);
  return mainPictureState(src, seen && seen.src === src ? seen.check : undefined);
}

export const isVideoFile = (url: string) => /\.(mp4|webm|mov)(\?|$)/i.test(url);

/** A pasted link made usable: http:// becomes https://, and "youtu.be/..." gets https:// in front ('' if it is not a link) */
export const fixLink = (raw: string) => {
  const u = raw.trim();
  if (!u) return '';
  if (/^https:\/\//i.test(u)) return u;
  if (/^http:\/\//i.test(u)) return `https://${u.slice(7)}`;
  if (/^\/\//.test(u)) return `https:${u}`;
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/|$)/i.test(u) ? `https://${u}` : '';
};

const round = 'w-6 h-6 rounded-full bg-white/95 text-ink border border-line-2 shadow-sm flex items-center justify-center cursor-pointer hover:border-ink disabled:opacity-30 disabled:cursor-default';

export const ProductMediaEditor: React.FC<{
  images: string[];
  videoUrl: string;
  onChange: (next: { images: string[]; videoUrl: string }) => void;
  upload: (file: Blob) => Promise<string>;
  onError: (message: string) => void;
  /** Puts the main picture's product on a white background with AI (needs a Google key with billing); the new link */
  makeWhite?: (url: string) => Promise<string>;
  /** Copies a picture from a pasted link into the store; its new link */
  copyLink?: (url: string) => Promise<string>;
  /** This kind of product goes live only with its main picture on white */
  needsWhite?: boolean;
  /** The product is on sale with this main picture already: it may stay */
  keepsLive?: boolean;
}> = ({ images, videoUrl, onChange, upload, onError, makeWhite, copyLink, needsWhite, keepsLive }) => {
  const photoInput = useRef<HTMLInputElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState('');
  const [link, setLink] = useState('');
  const [videoLink, setVideoLink] = useState('');
  const [over, setOver] = useState(false);
  const moving = useRef<number | null>(null);
  // What was changed on the main picture by itself, with the seller's own file to go back to
  const [changed, setChanged] = useState<{ url: string; done: string; file: Blob } | null>(null);
  // The free white background, shown next to the old picture before it is used
  const [offer, setOffer] = useState<{ src: string; url: string; blob: Blob } | null>(null);
  useEffect(() => () => void (offer && URL.revokeObjectURL(offer.url)), [offer]);
  // Size / square / white-background check of each picture
  const [checks, setChecks] = useState<Record<string, PictureCheck | null>>({});
  useEffect(() => {
    let alive = true;
    images.forEach((src) => {
      if (src in checks) return;
      checkPicture(src).then((r) => alive && setChecks((c) => ({ ...c, [src]: r })));
    });
    return () => {
      alive = false;
    };
  }, [images]);
  const main = images[0] ? checks[images[0]] : undefined;
  const state = mainPictureState(images[0], images[0] ? checks[images[0]] : undefined);
  const stops = Boolean(needsWhite && !keepsLive && (state === 'other' || state === 'unreadable'));
  const numbers = (list: number[]) => `Picture${list.length > 1 ? 's' : ''} ${list.join(', ')} ${list.length > 1 ? 'are' : 'is'}`;
  const small = images.map((src, i) => (checks[src] && !checks[src]!.bigEnough ? i + 1 : 0)).filter(Boolean);
  const notSquare = images.map((src, i) => (checks[src] && !checks[src]!.square ? i + 1 : 0)).filter(Boolean);

  const setImages = (next: string[]) => onChange({ images: next.slice(0, MAX_IMAGES), videoUrl });
  const work = async (text: string, f: () => Promise<void>, failed: string) => {
    setBusy(text);
    try {
      await f();
    } catch (err: any) {
      onError(err?.message || failed);
    } finally {
      setBusy('');
    }
  };

  const addPhotos = async (files: FileList | File[] | null) => {
    const list0 = Array.from(files || []);
    const good = list0.filter((f) => /^image\/(jpeg|png|webp|gif)$/.test(f.type));
    if (good.length < list0.length) onError('Use JPG, PNG or WEBP pictures.');
    if (!good.length) return;
    const room = MAX_IMAGES - images.length;
    if (room <= 0) return onError(`You can add up to ${MAX_IMAGES} pictures.`);
    const chosen = good.slice(0, room);
    if (good.length > room) onError(`There is room for ${room} more: only the first ${room === 1 ? 'one is' : `${room} are`} added.`);
    let list = [...images];
    for (let i = 0; i < chosen.length; i++) {
      setBusy(`Uploading picture ${i + 1} of ${chosen.length}...`);
      try {
        const first = needsWhite && !list.length;
        const ready = first ? await prepareMainPicture(chosen[i]) : { blob: await shrinkImage(chosen[i]), done: '', white: false };
        const url = await upload(ready.blob);
        if (first) setChanged(ready.done ? { url, done: ready.done, file: await shrinkImage(chosen[i]) } : null);
        if (!list.includes(url)) list = [...list, url];
        onChange({ images: list.slice(0, MAX_IMAGES), videoUrl });
      } catch (err: any) {
        onError(err.message || 'Could not upload the picture.');
      }
    }
    setBusy('');
  };

  const addVideo = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 50 * 1024 * 1024) return onError('The video can be at most 50 MB. Please trim or compress it.');
    await work('Uploading the video...', async () => onChange({ images, videoUrl: await upload(file) }), 'Could not upload the video.');
  };

  const addLink = async () => {
    const u = fixLink(link);
    if (!u) return onError('This does not look like a picture link. Copy the full link, or upload the picture instead.');
    if (images.length >= MAX_IMAGES) return onError(`You can add up to ${MAX_IMAGES} pictures.`);
    if (images.includes(u)) return setLink('');
    setBusy('Fetching the picture...');
    let url = u;
    // The store keeps its own copy: it stays when the other website removes it, and the background can be checked
    if (copyLink) url = await copyLink(u).catch(() => u);
    setBusy('');
    if (!images.includes(url)) setImages([...images, url]);
    setLink('');
  };

  const place = (from: number, to: number) => {
    if (to < 0 || to >= images.length || from === to) return;
    const next = [...images];
    next.splice(to, 0, ...next.splice(from, 1));
    setImages(next);
  };

  const offerWhite = () =>
    work(
      'Making the background white...',
      async () => {
        const blob = await whitenPicture(images[0]);
        if (!blob) throw new Error('This background is not one plain colour, so it has to be cut out. See the free way below the button.');
        setOffer({ src: images[0], url: URL.createObjectURL(blob), blob });
      },
      'The picture could not be made right now.'
    );
  const useOffer = () =>
    offer &&
    work(
      'Uploading the picture...',
      async () => {
        const url = await upload(offer.blob);
        setImages(images.map((x) => (x === offer.src ? url : x)));
        setOffer(null);
      },
      'Could not upload the picture.'
    );
  const makeSquare = () =>
    work(
      'Making the pictures square...',
      async () => {
        const next = [...images];
        for (const n of notSquare) next[n - 1] = await upload(await squarePicture(images[n - 1]));
        setImages(Array.from(new Set(next)));
      },
      'A picture from another website cannot be changed here. Upload the picture itself.'
    );

  const empty = IMAGE_SLOTS.slice(images.length);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold text-ink flex items-center gap-1.5">
          Pictures ({images.length}/{MAX_IMAGES}) <HelpDot id="seller.product.pictures9" />
        </span>
        {busy && (
          <span className="text-2xs text-brand-2 font-semibold flex items-center gap-1.5" role="status">
            <Loader2 className="w-3.5 h-3.5 animate-spin" /> {busy}
          </span>
        )}
      </div>

      <div
        className={`grid grid-cols-3 sm:grid-cols-6 gap-2.5 rounded-xl transition-shadow ${over ? 'ring-2 ring-brand ring-offset-4 ring-offset-page' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          if (moving.current === null) setOver(true);
        }}
        onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          if (moving.current === null && !busy) addPhotos(e.dataTransfer.files);
          moving.current = null;
        }}
      >
        {images.map((src, i) => (
          <div
            key={src}
            title={IMAGE_SLOTS[i]?.tip}
            draggable
            onDragStart={() => (moving.current = i)}
            onDragEnd={() => (moving.current = null)}
            onDrop={() => moving.current !== null && place(moving.current, i)}
            className={`relative aspect-square rounded-xl overflow-hidden border bg-white ${
              i ? 'border-line-2' : `col-span-2 row-span-2 border-2 ${stops ? 'border-rose-400' : 'border-brand'}`
            }`}
          >
            <img src={src} alt="" className="w-full h-full object-contain" loading="lazy" draggable={false} />
            <span className={`absolute left-1.5 top-1.5 px-1.5 py-0.5 rounded-md text-3xs font-bold flex items-center gap-1 ${i ? 'bg-white/95 text-ink-2 border border-line' : stops ? 'bg-rose-600 text-white' : 'bg-brand text-white'}`}>
              {i === 0 && state === 'white' && <CheckCircle2 className="w-3 h-3" />}
              {i === 0 && stops && <AlertCircle className="w-3 h-3" />}
              {i + 1} {i === 0 && IMAGE_SLOTS[i].title}
            </span>
            <button type="button" onClick={() => setImages(images.filter((_, k) => k !== i))} aria-label="Remove picture" className={`absolute right-1.5 top-1.5 ${round}`}>
              <X className="w-3.5 h-3.5" />
            </button>
            <div className="absolute inset-x-1.5 bottom-1.5 flex justify-between">
              <button type="button" onClick={() => place(i, i - 1)} aria-label="Move left" className={round} disabled={i === 0}>
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
              {i !== 0 && (
                <button type="button" onClick={() => place(i, 0)} aria-label="Make main picture" title="Make main picture" className={round}>
                  <Star className="w-3.5 h-3.5" />
                </button>
              )}
              <button type="button" onClick={() => place(i, i + 1)} aria-label="Move right" className={round} disabled={i === images.length - 1}>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
        {/* The places still empty, each with what belongs there */}
        {empty.map((slot, k) => {
          const i = images.length + k;
          return (
            <button
              key={slot.title}
              type="button"
              disabled={!!busy}
              onClick={() => photoInput.current?.click()}
              title={slot.tip}
              className={`aspect-square rounded-xl border border-dashed border-line-2 bg-white flex flex-col items-center justify-center gap-1 px-1.5 text-center text-soft hover:border-brand hover:bg-brand-tint/40 cursor-pointer transition-colors disabled:opacity-50 ${
                i ? '' : 'col-span-2 row-span-2'
              }`}
            >
              <ImagePlus className={i ? 'w-4 h-4' : 'w-7 h-7 text-brand'} />
              <span className={`font-bold text-ink-2 ${i ? 'text-3xs' : 'text-[13px]'}`}>
                {i + 1} {slot.title}
              </span>
              {!i && <span className="text-2xs text-mute max-w-[190px]">Tap to choose, or drop pictures here. The product on a white background, 2000 × 2000 is best.</span>}
            </button>
          );
        })}
      </div>

      {/* One clear answer about the main picture: ready, or what to do */}
      {needsWhite && state === 'white' && (
        <div className="text-xs text-emerald-800 font-semibold flex items-start gap-2" data-main-picture="ready">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span className="min-w-0">
            Main picture is ready to go live
            {changed && changed.url === images[0] ? <span className="font-normal text-soft">: {changed.done}. </span> : '.'}
          {changed && changed.url === images[0] && (
            <button
              type="button"
              disabled={!!busy}
              className={ui.link}
              onClick={() =>
                work(
                  'Uploading your picture...',
                  async () => {
                    const url = await upload(changed.file);
                    setImages([url, ...images.slice(1).filter((x) => x !== url)]);
                    setChanged(null);
                  },
                  'Could not upload the picture.'
                )
              }
            >
              Use my own as it was
            </button>
          )}
          </span>
        </div>
      )}
      {stops && !offer && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-950 space-y-2.5" data-main-picture="stop">
          <p className="font-semibold flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-px shrink-0" />
            {state === 'unreadable'
              ? 'The main picture is a link that cannot be checked. Upload the picture itself to go live.'
              : 'The main picture needs a pure white background to go live. You can save a draft meanwhile.'}
          </p>
          {state === 'other' && (
            <div className="flex flex-wrap items-center gap-2">
              {main?.plain && (
                <button type="button" disabled={!!busy} onClick={offerWhite} className={ui.primary}>
                  <Wand2 className="w-3.5 h-3.5" /> Make the background white
                </button>
              )}
              {makeWhite && !main?.plain && (
                <button
                  type="button"
                  disabled={!!busy}
                  onClick={() =>
                    work(
                      'Making a white background with AI (up to a minute)...',
                      async () => {
                        const fresh = await makeWhite(images[0]);
                        // the old picture moves to the end (useful as a lifestyle picture) when there is room
                        const rest = images.slice(1);
                        setImages([fresh, ...rest, ...(rest.length < MAX_IMAGES - 1 ? [images[0]] : [])]);
                      },
                      'The picture could not be made right now.'
                    )
                  }
                  className={ui.secondary}
                >
                  <Sparkles className="w-3.5 h-3.5" /> Try with AI (Google key with billing)
                </button>
              )}
              <span className="text-rose-900/80 basis-full">
                {main?.plain
                  ? 'Free and done in a moment. You see the new picture before it is used.'
                  : 'Free way: cut the product out in the Photoroom or Pixelcut phone app, or on remove.bg, and upload that picture. It turns white by itself.'}
              </span>
            </div>
          )}
        </div>
      )}
      {offer && (
        <div className="rounded-xl border border-line-2 bg-white p-3 space-y-3" data-white-offer>
          <div className="grid grid-cols-2 gap-3 max-w-md">
            {([['Before', offer.src], ['After', offer.url]] as const).map(([t, u]) => (
              <figure key={t}>
                <div className="aspect-square rounded-lg border border-line overflow-hidden bg-white">
                  <img src={u} alt={`${t}: main picture`} className="w-full h-full object-contain" />
                </div>
                <figcaption className="mt-1 text-2xs font-semibold text-mute text-center">{t}</figcaption>
              </figure>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" disabled={!!busy} onClick={useOffer} className={ui.primary}>
              <CheckCircle2 className="w-3.5 h-3.5" /> Use this picture
            </button>
            <button type="button" onClick={() => setOffer(null)} className={ui.secondary}>
              Keep my picture
            </button>
            <span className="text-2xs text-mute">Look closely: is the whole product still there?</span>
          </div>
        </div>
      )}
      {(small.length > 0 || notSquare.length > 0 || (needsWhite && keepsLive && state === 'other')) && (
        <div className="rounded-xl border border-line bg-white p-3 text-2xs text-soft space-y-1.5" data-picture-tips>
          <p className="text-xs font-semibold text-ink-2 flex items-center gap-1.5">
            <Lightbulb className="w-4 h-4 text-gold-deep" /> Good to improve. The listing can go live without it.
          </p>
          {needsWhite && keepsLive && state === 'other' && (
            <p>
              Your main picture is not on pure white. It may stay; a new main picture has to be on white.{' '}
              {main?.plain && (
                <button type="button" disabled={!!busy || !!offer} onClick={offerWhite} className={ui.link}>
                  Make the background white
                </button>
              )}
            </p>
          )}
          {small.length > 0 && <p>{numbers(small)} under 1000 pixels. From 1000 on a picture stays sharp when customers zoom; 2000 × 2000 is best.</p>}
          {notSquare.length > 0 && (
            <p>
              {numbers(notSquare)} not square.{' '}
              <button type="button" disabled={!!busy} onClick={makeSquare} className={ui.link}>
                Make square
              </button>
            </p>
          )}
        </div>
      )}
      <input
        ref={photoInput}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        multiple
        className="hidden"
        onChange={(e) => {
          addPhotos(Array.from(e.target.files || []));
          e.target.value = '';
        }}
      />
      <div className="flex gap-2">
        <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="or paste a picture link (optional)" aria-label="Picture link" className={`${ui.field} flex-1 min-w-0`} />
        <button type="button" onClick={addLink} disabled={!link.trim() || !!busy} className={ui.secondary}>
          <Link2 className="w-3.5 h-3.5" /> Add link
        </button>
      </div>

      <div className="pt-3 border-t border-line space-y-2" data-field="video">
        <span className="text-xs font-bold text-ink flex items-center gap-1.5">
          Video (optional, 1 video, up to 50 MB) <HelpDot id="seller.product.media" />
        </span>
        {videoUrl ? (
          <div className="flex flex-wrap items-center gap-3">
            {isVideoFile(videoUrl) ? (
              <video src={videoUrl} controls preload="metadata" className="w-48 max-h-32 bg-black rounded-lg" />
            ) : (
              <a href={videoUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-brand underline break-all">
                {videoUrl}
              </a>
            )}
            <button type="button" onClick={() => onChange({ images, videoUrl: '' })} className={ui.secondary}>
              <X className="w-3.5 h-3.5" /> Remove video
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={!!busy} onClick={() => videoInput.current?.click()} className={ui.secondary}>
              <Video className="w-3.5 h-3.5" /> Upload video
            </button>
            <input value={videoLink} onChange={(e) => setVideoLink(e.target.value)} placeholder="or paste a YouTube / video link (optional)" aria-label="Video link" className={`${ui.field} flex-1 min-w-[180px]`} />
            <button
              type="button"
              disabled={!videoLink.trim()}
              onClick={() => {
                const u = fixLink(videoLink);
                if (!u) return onError('This does not look like a video link. Copy the full link, or upload the video instead.');
                onChange({ images, videoUrl: u });
                setVideoLink('');
              }}
              className={ui.secondary}
            >
              <Link2 className="w-3.5 h-3.5" /> Add link
            </button>
          </div>
        )}
        <input
          ref={videoInput}
          type="file"
          accept="video/mp4,video/webm,video/quicktime"
          className="hidden"
          onChange={(e) => {
            addVideo(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>
    </div>
  );
};
