import type { Texture } from 'three';

/** A corner of an outline, across and down a leaf picture's quarter, 0 to 1. */
export type Corner = [x: number, y: number];
/** How many corners a spray of leaves has. */
export const CORNERS = 6;
const WHOLE: Corner[] = [[0, 0], [1, 0], [1, 1], [0, 1]];

const turn = (a: Corner, b: Corner, c: Corner): number => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
export const area = (h: readonly Corner[]): number => Math.abs(h.reduce((s, p, i) => { const q = h[(i + 1) % h.length]; return s + p[0] * q[1] - p[1] * q[0]; }, 0) / 2);

/** The tightest outline without a dent round some points. */
export function hull(points: Corner[]): Corner[] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]), side = (all: Corner[]): Corner[] => { const r: Corner[] = []; for (const q of all) { while (r.length > 1 && turn(r[r.length - 2], r[r.length - 1], q) <= 0) r.pop(); r.push(q); } r.pop(); return r; };
  return [...side(p), ...side(p.reverse())];
}
/** The same outline with only `n` corners. It still holds all that it did: an edge goes by running the two beside it on until they meet, where that adds least. */
export function fewer(from: Corner[], n: number): Corner[] {
  // Where a corner would fall outside the picture, the box round it all has to do.
  const h = [...from], xs = from.map((p) => p[0]), ys = from.map((p) => p[1]), l = Math.min(...xs), r_ = Math.max(...xs), t_ = Math.min(...ys), b_ = Math.max(...ys);
  while (h.length > n) {
    let best: { i: number; at: Corner; more: number } | null = null;
    for (let i = 0; i < h.length; i++) {
      const a = h[(i + h.length - 1) % h.length], b = h[i], c = h[(i + 1) % h.length], d = h[(i + 2) % h.length], r = [b[0] - a[0], b[1] - a[1]], s = [c[0] - d[0], c[1] - d[1]], k = r[0] * s[1] - r[1] * s[0]; if (Math.abs(k) < 1e-9) continue;
      const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / k, u = ((d[0] - a[0]) * r[1] - (d[1] - a[1]) * r[0]) / k; if (t < 1 || u < 1) continue;
      const at: Corner = [a[0] + r[0] * t, a[1] + r[1] * t]; if (Math.min(...at) < -1e-6 || Math.max(...at) > 1 + 1e-6) continue;
      const more = area([b, at, c]); if (!best || more < best.more) best = { i, at, more };
    }
    if (!best) return [[l, t_], [r_, t_], [r_, b_], [l, b_]]; h[best.i] = best.at; h.splice((best.i + 1) % h.length, 1);
  }
  return h;
}

/** Outlines of what is not empty in the four quarters of a picture, given how much each spot of it covers. In the order left and right, then the lower row the same. */
export function outlines(cover: (x: number, y: number) => number, side: number): Corner[][] {
  const half = side / 2;
  return [[0, 0], [1, 0], [0, 1], [1, 1]].map(([right, low]) => {
    const points: Corner[] = [], fit = (v: number): number => Math.min(1, Math.max(0, v / half));
    for (let y = 0; y < half; y++) {
      let from = -1, to = -1; for (let x = 0; x < half; x++) if (cover(x + right * half, y + low * half) > 0.03) { if (from < 0) from = x; to = x; }
      // One spot of room all round, for the blur of a picture seen from afar.
      if (from >= 0) for (const edge of [y - 1, y + 2]) points.push([fit(from - 1), fit(edge)], [fit(to + 2), fit(edge)]);
    }
    return points.length ? fewer(hull(points), CORNERS) : WHOLE;
  });
}

const known = new WeakMap<Texture, Corner[][]>(), SIDE = 256;
/**
 * Where the leaves are in each quarter of a leaf picture. Half of a square with a spray on it is empty, and the graphics card has to look at every spot of it before it knows,
 * layer upon layer through a whole crown. Cut close round the leaves, a spray looks the same and costs about half.
 */
export function trimmed(map: Texture): Corner[][] {
  let t = known.get(map); if (t) return t;
  const canvas = document.createElement('canvas'), g = canvas.getContext('2d', { willReadFrequently: true }); canvas.width = canvas.height = SIDE; if (!g) return [WHOLE, WHOLE, WHOLE, WHOLE];
  g.drawImage(map.image as CanvasImageSource, 0, 0, SIDE, SIDE); const d = g.getImageData(0, 0, SIDE, SIDE).data;
  known.set(map, t = outlines((x, y) => d[((map.flipY ? SIDE - 1 - y : y) * SIDE + x) * 4 + 3] / 255, SIDE)); return t;
}
