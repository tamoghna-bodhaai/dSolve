/**
 * Finding the sheet of paper in a camera frame and straightening it, so a
 * phone propped at an angle still yields a page that fills the picture.
 *
 * It must never crop away working. Anything doubtful (a pale desk, a shadow
 * across the page, a hand over a corner) returns null and the whole frame is
 * sent instead.
 */

export interface Point {
  x: number;
  y: number;
}
/** Top-left, top-right, bottom-right, bottom-left, as fractions of the frame. */
export type Quad = [Point, Point, Point, Point];

const MIN_AREA = 0.12;
const MARGIN = 0.03;

/** Otsu's threshold: the grey level that best splits the frame in two. */
function threshold(g: Uint8Array): number {
  const hist = new Float64Array(256);
  for (const v of g) hist[v]++;
  let total = 0;
  for (let i = 0; i < 256; i++) total += i * hist[i];
  let below = 0;
  let sum = 0;
  let best = 0;
  let at = 127;
  for (let i = 0; i < 256; i++) {
    below += hist[i];
    const above = g.length - below;
    if (!below || !above) continue;
    sum += i * hist[i];
    const gap = sum / below - (total - sum) / above;
    const score = below * above * gap * gap;
    if (score > best) [best, at] = [score, i];
  }
  return at;
}

/** Whether a point lies within all four edges. */
function inside(q: Quad, x: number, y: number): boolean {
  for (let i = 0; i < 4; i++) {
    const a = q[i];
    const b = q[(i + 1) % 4];
    if ((b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x) < 0) return false;
  }
  return true;
}

const grow = (q: Quad, by: number): Quad => {
  const cx = (q[0].x + q[1].x + q[2].x + q[3].x) / 4;
  const cy = (q[0].y + q[1].y + q[2].y + q[3].y) / 4;
  return q.map((p) => ({ x: p.x + (p.x - cx) * by, y: p.y + (p.y - cy) * by })) as Quad;
};

/** The page's corners in a small greyscale frame, or null if it isn't clearly there. */
export function findPage(g: Uint8Array, w: number, h: number): Quad | null {
  const t = threshold(g);
  const seen = new Uint8Array(g.length);
  let page: number[] = [];
  for (let s = 0; s < g.length; s++) {
    if (seen[s] || g[s] <= t) continue;
    const blob = [s];
    seen[s] = 1;
    for (let k = 0; k < blob.length; k++) {
      const i = blob[k];
      const x = i % w;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
        if (j >= 0 && j < g.length && !seen[j] && g[j] > t) {
          seen[j] = 1;
          blob.push(j);
        }
      }
    }
    if (blob.length > page.length) page = blob;
  }
  if (page.length < MIN_AREA * g.length) return null;

  const far = (score: (x: number, y: number) => number): Point => {
    let best = -Infinity;
    let p = { x: 0, y: 0 };
    for (const i of page) {
      const x = i % w;
      const y = (i - x) / w;
      const v = score(x, y);
      if (v > best) [best, p] = [v, { x, y }];
    }
    return p;
  };
  const q: Quad = [far((x, y) => -x - y), far((x, y) => x - y), far((x, y) => x + y), far((x, y) => y - x)];

  // Four straight edges account for the whole sheet, and it is well clear of the desk.
  const loose = grow(q, 0.04);
  const on = new Uint8Array(g.length);
  let out = 0;
  let sumIn = 0;
  for (const i of page) {
    on[i] = 1;
    sumIn += g[i];
    if (!inside(loose, i % w, Math.floor(i / w))) out++;
  }
  let area = 0;
  let around = 0;
  let sumAround = 0;
  const ring = grow(q, 0.2);
  for (let i = 0; i < g.length; i++) {
    const x = i % w;
    const y = Math.floor(i / w);
    if (inside(q, x, y)) area++;
    else if (!inside(loose, x, y) && inside(ring, x, y)) {
      around++;
      sumAround += g[i];
    }
  }
  if (out > page.length * 0.015 || area < MIN_AREA * g.length || page.length < area * 0.7) return null;
  // Too little desk in view to gain anything, or a "desk" bright enough to be shaded paper.
  if (around < g.length * 0.01 || sumAround / around > (sumIn / page.length) * 0.72) return null;

  return grow(q, MARGIN).map((p) => ({
    x: Math.min(1, Math.max(0, (p.x + 0.5) / w)),
    y: Math.min(1, Math.max(0, (p.y + 0.5) / h)),
  })) as Quad;
}

/** Maps the unit square onto a quad (Heckbert's square-to-quad projection). */
export function projection(q: Quad): (u: number, v: number) => Point {
  const [a, b, c, d] = q;
  const sx = a.x - b.x + c.x - d.x;
  const sy = a.y - b.y + c.y - d.y;
  const dx1 = b.x - c.x;
  const dx2 = d.x - c.x;
  const dy1 = b.y - c.y;
  const dy2 = d.y - c.y;
  const det = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / det;
  const h = (dx1 * sy - sx * dy1) / det;
  const ax = b.x - a.x + g * b.x;
  const bx = d.x - a.x + h * d.x;
  const ay = b.y - a.y + g * b.y;
  const by = d.y - a.y + h * d.y;
  return (u, v) => {
    const k = g * u + h * v + 1;
    return { x: (ax * u + bx * v + a.x) / k, y: (ay * u + by * v + a.y) / k };
  };
}

/** Straightens the page out of `src`, at most `edge` pixels on its long side. */
export function flatten(src: ImageData, quad: Quad, edge: number): { data: Uint8ClampedArray<ArrayBuffer>; width: number; height: number } {
  const q = quad.map((p) => ({ x: p.x * (src.width - 1), y: p.y * (src.height - 1) })) as Quad;
  const len = (i: number, j: number) => Math.hypot(q[i].x - q[j].x, q[i].y - q[j].y);
  const fullW = Math.max(len(0, 1), len(3, 2));
  const fullH = Math.max(len(0, 3), len(1, 2));
  const scale = Math.min(1, edge / Math.max(fullW, fullH));
  const width = Math.max(1, Math.round(fullW * scale));
  const height = Math.max(1, Math.round(fullH * scale));
  const at = projection(q);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0, o = 0; y < height; y++) {
    for (let x = 0; x < width; x++, o += 4) {
      const p = at((x + 0.5) / width, (y + 0.5) / height);
      const x0 = Math.min(src.width - 2, Math.max(0, Math.floor(p.x)));
      const y0 = Math.min(src.height - 2, Math.max(0, Math.floor(p.y)));
      const fx = Math.min(1, Math.max(0, p.x - x0));
      const fy = Math.min(1, Math.max(0, p.y - y0));
      const i = (y0 * src.width + x0) * 4;
      const j = i + src.width * 4;
      for (let c = 0; c < 3; c++) {
        data[o + c] =
          (src.data[i + c] * (1 - fx) + src.data[i + 4 + c] * fx) * (1 - fy) + (src.data[j + c] * (1 - fx) + src.data[j + 4 + c] * fx) * fy;
      }
      data[o + 3] = 255;
    }
  }
  return { data, width, height };
}
