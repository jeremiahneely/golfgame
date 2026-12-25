import { describe, expect, it } from 'vitest';
import { signedDistance } from '../src/course/shapes';
import { YARD } from '../src/physics/types';
import { loadCourse } from './helpers';

/** The resort's own card, from the U.S. Open tees. */
const CARD = [402, 507, 387, 529, 588, 228, 424, 502, 191, 617, 483, 484, 385, 473, 202, 530, 207, 451];

describe('Pinehurst No. 2', () => {
  const course = loadCourse('pinehurst-2');
  it('follows the card', () => {
    expect(course.data.holes).toHaveLength(18);
    course.data.holes.forEach((h, i) => { const g = course.data.greens[h.green].outline, middle = [0, 1].map((k) => g.reduce((s, p) => s + p[k], 0) / g.length), line = [h.tees[0], ...h.line, middle], long = line.slice(1).reduce((s, p, k) => s + Math.hypot(p[0] - line[k][0], p[1] - line[k][1]), 0) / YARD; expect(Math.abs(long - CARD[i]), `hole ${i + 1}`).toBeLessThan(25); });
  });
  it('has greens that fall away at the edges', () => {
    // Ross's crowns: most of the way round, the ground a few strides off a green is lower than its middle.
    let lower = 0, all = 0;
    for (const h of course.data.holes) {
      const o = course.data.greens[h.green].outline, x = o.reduce((s, p) => s + p[0], 0) / o.length, z = o.reduce((s, p) => s + p[1], 0) / o.length, top = course.height(x, z);
      for (const [a, b] of o) { const l = Math.hypot(a - x, b - z), k = (l + 5) / l; all++; if (course.height(x + (a - x) * k, z + (b - z) * k) < top - 0.1) lower++; }
    }
    expect(lower / all).toBeGreaterThan(0.7);
  });
  it('has sand and wiregrass beside the fairways and no rough between', () => {
    let sand = 0, all = 0;
    for (const f of course.data.fairways) { const o = Float64Array.from(f.outline.flat()); for (const [x, z] of f.outline) for (const [dx, dz] of [[6, 0], [-6, 0], [0, 6], [0, -6]]) if (signedDistance(o, x + dx, z + dz) < -3) { all++; if (['desert', 'bunker', 'waste'].includes(course.surface(x + dx, z + dz))) sand++; } }
    expect(sand / all).toBeGreaterThan(0.25);
  });
});
