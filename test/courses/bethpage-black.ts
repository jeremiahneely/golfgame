import { expect } from 'vitest';
import { TALL } from '../../src/render/ground';
import type { Facts } from '../helpers';

const middle = (o: readonly (readonly [number, number])[]) => [o.reduce((s, p) => s + p[0], 0) / o.length, o.reduce((s, p) => s + p[1], 0) / o.length] as const;

export default {
  'climbs to the 4th, 15th and 18th greens': (course) => {
    // From the ground where a second or third shot is played, some hundred metres short, up to the green.
    for (const [number, climb] of [[4, 5], [15, 9], [18, 6]]) {
      const h = course.data.holes[number - 1], [x, z] = middle(course.data.greens[h.green].outline), from = h.line[h.line.length - 1], l = Math.hypot(x - from[0], z - from[1]);
      expect(course.height(x, z) - course.height(x + ((from[0] - x) * 110) / l, z + ((from[1] - z) * 110) / l), `hole ${number}`).toBeGreaterThan(climb);
    }
  },
  'has tall bluestem on the lips of its bunkers': (course) => {
    let tall = 0;
    for (const b of course.data.bunkers) if (b.outline.some(([x, z]) => [[2, 0], [-2, 0], [0, 2], [0, -2]].some(([a, c]) => course.prairie!.bilinear(x + a, z + c) > 0.6))) tall++;
    expect(TALL).toBeGreaterThan(0.95); expect(tall / course.data.bunkers.length).toBeGreaterThan(0.4);
  },
} satisfies Facts;
