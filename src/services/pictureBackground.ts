// Picture maths for the main picture of a listing (no browser parts, so scripts/listing-test.ts can check it):
//   - is the picture on a pure white background? A product may touch the edge of its picture
//   - make a plain background (off-white, grey, one colour) pure white, free and on the seller's own device
// A picture is the raw RGBA bytes a canvas gives (4 per pixel).

export type Pixels = { data: Uint8ClampedArray | Uint8Array; width: number; height: number };
type Rgb = [number, number, number];

/** From here on a pixel counts as white (JPEG files are never exactly 255 everywhere) */
const WHITE = 242;
const least = (d: Pixels['data'], i: number) => Math.min(d[i], d[i + 1], d[i + 2]);

/** Runs over the outer 4 % of the picture */
const eachEdge = ({ width: w, height: h }: Pixels, f: (i: number, x: number, y: number) => void) => {
  const bx = Math.max(2, Math.round(w * 0.04));
  const by = Math.max(2, Math.round(h * 0.04));
  for (let y = 0; y < h; y++) {
    const whole = y < by || y >= h - by;
    for (let x = 0; x < w; x++) {
      if (!whole && x === bx) x = w - bx;
      f((y * w + x) * 4, x, y);
    }
  }
};

/**
 * Is the background pure white? Yes when the edge is white all around, and also when the product reaches the edge:
 * then most of the edge and at least three corners are white, and what is left is the product, not a light tint.
 */
export function onWhite(p: Pixels): boolean {
  const { data: d, width: w, height: h } = p;
  let edge = 0;
  let white = 0;
  let tinted = 0;
  const corner = [0, 0, 0, 0];
  const cornerWhite = [0, 0, 0, 0];
  const cx = w * 0.08;
  const cy = h * 0.08;
  eachEdge(p, (i, x, y) => {
    const v = least(d, i);
    edge++;
    if (v >= WHITE) white++;
    else if (v >= 215) tinted++;
    const right = x >= w - cx;
    const low = y >= h - cy;
    if ((x < cx || right) && (y < cy || low)) {
      const k = (right ? 1 : 0) + (low ? 2 : 0);
      corner[k]++;
      if (v >= WHITE) cornerWhite[k]++;
    }
  });
  if (white / edge >= 0.9) return true;
  const corners = corner.filter((n, k) => n > 0 && cornerWhite[k] / n >= 0.85).length;
  return white / edge >= 0.55 && tinted / edge <= 0.08 && corners >= 3;
}

/** The colour the edge mostly has, and how much of the edge has it (1 = everywhere) */
export function edgeColour(p: Pixels): { colour: Rgb; share: number } {
  const d = p.data;
  const count = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
  let edge = 0;
  eachEdge(p, (i) => {
    edge++;
    for (let c = 0; c < 3; c++) count[c][d[i + c]]++;
  });
  const colour = count.map((n) => {
    let seen = 0;
    for (let v = 0; v < 256; v++) if ((seen += n[v]) * 2 >= edge) return v;
    return 255;
  }) as Rgb;
  let same = 0;
  eachEdge(p, (i) => {
    if (Math.max(Math.abs(d[i] - colour[0]), Math.abs(d[i + 1] - colour[1]), Math.abs(d[i + 2] - colour[2])) <= 24) same++;
  });
  return { colour, share: same / edge };
}

/**
 * The picture with its plain background made pure white, or null when the background is not one plain colour (a room, a
 * street, a hand): that needs a cut-out. Works from the edge inwards and stops at the product, so white or grey parts of
 * the product itself stay. A soft shadow under the product fades out.
 */
export function whitenBackground(p: Pixels): Pixels | null {
  const { data: d, width: w, height: h } = p;
  const { colour: m, share } = edgeColour(p);
  // A dark background: black products and texts on it would go too
  if (share < 0.7 || Math.max(...m) < 140) return null;
  const size = w * h;
  const light = Math.min(...m) >= 165 && Math.max(...m) - Math.min(...m) <= 40;
  const lum = (m[0] + m[1] + m[2]) / 3 || 1;
  // How bright the background is at this pixel (1 = as at the edge, less = shadow), or 0 when it is not background
  const background = (i: number) => {
    if (light) {
      const k = (d[i] + d[i + 1] + d[i + 2]) / 3 / lum;
      if (k < 0.8) return 0;
      const off = Math.max(Math.abs(d[i] - m[0] * k), Math.abs(d[i + 1] - m[1] * k), Math.abs(d[i + 2] - m[2] * k));
      return off <= 9 ? k : 0;
    }
    return Math.max(Math.abs(d[i] - m[0]), Math.abs(d[i + 1] - m[1]), Math.abs(d[i + 2] - m[2])) <= 26 ? 1 : 0;
  };
  const inside = new Uint8Array(size);
  const queue = new Int32Array(size);
  let end = 0;
  const add = (at: number) => {
    if (!inside[at] && background(at * 4)) {
      inside[at] = 1;
      queue[end++] = at;
    }
  };
  for (let x = 0; x < w; x++) {
    add(x);
    add((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    add(y * w);
    add(y * w + w - 1);
  }
  // On to a neighbour only where the picture is smooth: the outline of a product of nearly the same colour stops it
  const smooth = (a: number, b: number) => {
    const i = a * 4;
    const j = b * 4;
    return Math.max(Math.abs(d[i] - d[j]), Math.abs(d[i + 1] - d[j + 1]), Math.abs(d[i + 2] - d[j + 2])) <= (light ? 9 : 22);
  };
  for (let k = 0; k < end; k++) {
    const at = queue[k];
    const x = at % w;
    if (x > 0 && smooth(at, at - 1)) add(at - 1);
    if (x < w - 1 && smooth(at, at + 1)) add(at + 1);
    if (at >= w && smooth(at, at - w)) add(at - w);
    if (at < size - w && smooth(at, at + w)) add(at + w);
  }
  // Nearly nothing or nearly everything was background: something is wrong, better leave the picture alone
  if (end < size * 0.08 || end > size * 0.985) return null;
  const out = new Uint8ClampedArray(d);
  for (let k = 0; k < end; k++) {
    const at = queue[k];
    const i = at * 4;
    const t = light ? Math.min(1, Math.max(0, (background(i) - 0.8) / 0.12)) : 1;
    for (let c = 0; c < 3; c++) out[i + c] = 255 * t + Math.min(255, (d[i + c] * 255) / Math.max(1, m[c])) * (1 - t);
    out[i + 3] = 255;
  }
  // The thin line between product and background is a mix of both: the background's part of it becomes white too
  for (let k = 0; k < end; k++) {
    const at = queue[k];
    const x = at % w;
    for (const [n, ok] of [
      [at - 1, x > 0],
      [at + 1, x < w - 1],
      [at - w, at >= w],
      [at + w, at < size - w],
    ] as [number, boolean][]) {
      if (!ok || inside[n]) continue;
      inside[n] = 2;
      const i = n * 4;
      const far = Math.max(Math.abs(d[i] - m[0]), Math.abs(d[i + 1] - m[1]), Math.abs(d[i + 2] - m[2]));
      const a = Math.min(1, far / 90);
      for (let c = 0; c < 3; c++) out[i + c] = d[i + c] + (1 - a) * (255 - m[c]);
    }
  }
  const done = { data: out, width: w, height: h };
  return onWhite(done) ? done : null;
}
