import { describe, expect, it } from 'vitest';
import { CORNERS, area, fewer, hull, outlines, type Corner } from '../src/render/gpu/trim';

const inside = (h: Corner[], [x, y]: Corner): boolean => { const s = h.map((a, i) => { const b = h[(i + 1) % h.length]; return (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]); }); return s.every((v) => v > -1e-6) || s.every((v) => v < 1e-6); };

describe('leaves cut close', () => {
  const round: Corner[] = Array.from({ length: 40 }, (_, i) => [0.5 + 0.3 * Math.cos(i / 40 * 2 * Math.PI), 0.5 + 0.42 * Math.sin(i / 40 * 2 * Math.PI)]);
  it('keeps every leaf inside with few corners', () => {
    const leaf = round.map(([x, y]): Corner => [x, 0.1 + y * 0.8]), h = fewer(hull(leaf), CORNERS); expect(h).toHaveLength(CORNERS); for (const p of leaf) expect(inside(h, p)).toBe(true);
    expect(area(h)).toBeLessThan(0.4);
  });
  it('settles for the box where a corner would leave the picture', () => {
    const h = fewer(hull(round.map(([x, y]): Corner => [(x - 0.2) / 0.6, (y - 0.08) / 0.84])), CORNERS); for (const [x, y] of h) { expect(x).toBeGreaterThan(-1e-6); expect(x).toBeLessThan(1 + 1e-6); expect(y).toBeGreaterThan(-1e-6); expect(y).toBeLessThan(1 + 1e-6); }
  });
  it('finds each quarter of the picture by itself', () => {
    const [a, b, c, d] = outlines((x, y) => (Math.hypot(x - 16, y - 16) < 6 || (x > 40 && x < 50 && y > 34 && y < 62) ? 1 : 0), 64);
    expect(area(a)).toBeLessThan(0.3); expect(area(b)).toBe(1); expect(area(c)).toBe(1); expect(area(d)).toBeLessThan(0.45);
    for (const x of [10.5, 16, 21.5]) expect(inside(a, [x / 32, 0.5])).toBe(true); expect(inside(d, [9 / 32, 3 / 32])).toBe(true);
  });
});
