import { expect } from 'vitest';
import { signedDistance } from '../../src/course/shapes';
import type { Facts } from '../helpers';

export default {
  'has greens that fall away at the edges': (course) => {
    // Ross's crowns: most of the way round, the ground a few strides off a green is lower than its middle.
    let lower = 0, all = 0;
    for (const h of course.data.holes) {
      const o = course.data.greens[h.green].outline, x = o.reduce((s, p) => s + p[0], 0) / o.length, z = o.reduce((s, p) => s + p[1], 0) / o.length, top = course.height(x, z);
      for (const [a, b] of o) { const l = Math.hypot(a - x, b - z), k = (l + 5) / l; all++; if (course.height(x + (a - x) * k, z + (b - z) * k) < top - 0.1) lower++; }
    }
    expect(lower / all).toBeGreaterThan(0.7);
  },
  'has sand and wiregrass beside the fairways and no rough between': (course) => {
    let sand = 0, all = 0;
    for (const f of course.data.fairways) { const o = Float64Array.from(f.outline.flat()); for (const [x, z] of f.outline) for (const [dx, dz] of [[6, 0], [-6, 0], [0, 6], [0, -6]]) if (signedDistance(o, x + dx, z + dz) < -3) { all++; if (['desert', 'bunker', 'waste'].includes(course.surface(x + dx, z + dz))) sand++; } }
    expect(sand / all).toBeGreaterThan(0.25);
  },
} satisfies Facts;
