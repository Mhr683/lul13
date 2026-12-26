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

/** The brightness of the edge as a slope: in the middle, and how much it changes from left to right and from top to bottom */
const slopeOf = (p: Pixels, m: Rgb): [number, number, number] => {
  const { data: d, width: w, height: h } = p;
  const mid = (m[0] + m[1] + m[2]) / 3 || 1;
  const s = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  eachEdge(p, (i, x, y) => {
    const v = (d[i] + d[i + 1] + d[i + 2]) / 3;
    const k = v / mid;
    // (a product that touches the edge does not count: another colour, or much darker or brighter)
    if (k < 0.78 || k > 1.22 || Math.max(Math.abs(d[i] - m[0] * k), Math.abs(d[i + 1] - m[1] * k), Math.abs(d[i + 2] - m[2] * k)) > 9) return;
    const u = x / w - 0.5;
    const t = y / h - 0.5;
    const add = [1, u, t, u * u, u * t, t * t, v, v * u, v * t];
    for (let n = 0; n < 9; n++) s[n] += add[n];
  });
  const [n, a, b, aa, ab, bb, v, va, vb] = s;
  const det = n * (aa * bb - ab * ab) - a * (a * bb - ab * b) + b * (a * ab - aa * b);
  if (n < 50 || Math.abs(det) < 1e-6) return [mid, 0, 0];
  const c0 = (v * (aa * bb - ab * ab) - a * (va * bb - ab * vb) + b * (va * ab - aa * vb)) / det;
  const c1 = (n * (va * bb - ab * vb) - v * (a * bb - ab * b) + b * (a * vb - va * b)) / det;
  const c2 = (n * (aa * vb - va * ab) - a * (a * vb - va * b) + v * (a * ab - aa * b)) / det;
  return Math.abs(c1) + Math.abs(c2) > mid * 0.6 ? [mid, 0, 0] : [c0, c1, c2];
};

/**
 * The picture with its plain background made pure white, or null when the background is not one plain colour (a room, a
 * street, a hand): that needs a cut-out. Works from the edge inwards and stops at the product, so white or grey parts of
 * the product itself stay. A soft shadow under the product gets lighter.
 * A white product on a light grey background is brighter than the background: the work stops there. Where the background
 * goes on evenly but is no longer the same (light falling from one side), the answer is null as well: half of it would
 * become white and the rest not.
 */
export function whitenBackground(p: Pixels): Pixels | null {
  const { data: d, width: w, height: h } = p;
  const { colour: m, share } = edgeColour(p);
  // A dark background: black products and texts on it would go too
  if (share < 0.7 || Math.max(...m) < 140) return null;
  const size = w * h;
  const light = Math.min(...m) >= 165 && Math.max(...m) - Math.min(...m) <= 40;
  const lum = (m[0] + m[1] + m[2]) / 3 || 1;
  // Light from one side: how bright the background is at a place, as a slope through the edge of the picture
  const [flat, right, down] = light ? slopeOf(p, m) : [lum, 0, 0];
  const lightAt = (at: number) => flat + right * ((at % w) / w - 0.5) + down * (Math.floor(at / w) / h - 0.5);
  // How bright the background is at this pixel (1 = as it should be here, less = shadow), or 0 when it is not background
  const background = (i: number) => {
    if (light) {
      const here = (d[i] + d[i + 1] + d[i + 2]) / 3;
      const k = here / lightAt(i / 4);
      if (k < 0.8 || k > 1.05) return 0;
      const q = here / lum;
      const off = Math.max(Math.abs(d[i] - m[0] * q), Math.abs(d[i + 1] - m[1] * q), Math.abs(d[i + 2] - m[2] * q));
      return off <= 9 ? k : 0;
    }
    return Math.max(Math.abs(d[i] - m[0]), Math.abs(d[i + 1] - m[1]), Math.abs(d[i + 2] - m[2])) <= 26 ? 1 : 0;
  };
  /** Brighter than the background: a white product, or light on the wall. (On a dark side it is a shadow, that may stay.) */
  const beyond = (i: number) => !light || (d[i] + d[i + 1] + d[i + 2]) / 3 / lightAt(i / 4) > 1.05;
  let unfinished = 0;
  const inside = new Uint8Array(size);
  const queue = new Int32Array(size);
  let end = 0;
  const step = (a: number, b: number) => {
    const i = a * 4;
    const j = b * 4;
    return Math.max(Math.abs(d[i] - d[j]), Math.abs(d[i + 1] - d[j + 1]), Math.abs(d[i + 2] - d[j + 2]));
  };
  const add = (at: number, from = -1) => {
    if (inside[at]) return;
    if (background(at * 4)) {
      inside[at] = 1;
      queue[end++] = at;
    } else if (from >= 0 && beyond(at * 4) && step(from, at) <= 5) unfinished++;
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
  const smooth = (a: number, b: number) => step(a, b) <= (light ? 9 : 22);
  for (let k = 0; k < end; k++) {
    const at = queue[k];
    const x = at % w;
    if (x > 0 && smooth(at, at - 1)) add(at - 1, at);
    if (x < w - 1 && smooth(at, at + 1)) add(at + 1, at);
    if (at >= w && smooth(at, at - w)) add(at - w, at);
    if (at < size - w && smooth(at, at + w)) add(at + w, at);
  }
  // Nearly nothing or nearly everything was background: something is wrong, better leave the picture alone
  if (end < size * 0.08 || end > size * 0.985) return null;
  // The background goes on evenly past the place where the work stopped
  if (unfinished > (w + h) * 0.05) return null;
  const out = new Uint8ClampedArray(d);
  for (let k = 0; k < end; k++) {
    const at = queue[k];
    const i = at * 4;
    // (a faint outline of a white product, a little darker than the background, stays visible)
    const t = light ? Math.min(1, Math.max(0, (background(i) - 0.94) / 0.04)) : 1;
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
