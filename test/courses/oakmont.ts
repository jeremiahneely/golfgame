import { expect } from 'vitest';
import type { Facts } from '../helpers';

/** Along the middle of the Church Pews, from the 3rd tee toward its green. */
const NAVE = Array.from({ length: 331 }, (_, i) => [566 - i * 0.018, -26 - i * 0.3] as const);

export default {
  'has thirteen pews of tall grass across the sand between the 3rd and the 4th': (course) => {
    const pews: (readonly [number, number])[][] = []; let was = true;
    for (const p of NAVE) { const grass = course.surface(...p) !== 'sand'; if (grass && !was) pews.push([]); if (grass) pews.at(-1)?.push(p); was = grass; }
    expect(pews).toHaveLength(13); for (const pew of pews) expect(course.prairie!.bilinear(...pew[pew.length >> 1]), `the pew at ${pew[0][1]}`).toBeGreaterThan(0.5);
  },
  'carries two footbridges level over the turnpike': (course) => {
    const bridges = course.data.decks.filter((d) => d.kind === 'cart'); expect(bridges).toHaveLength(2);
    for (const { line: [a, b], top } of bridges) {
      expect(course.height((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)).toBeLessThan(Math.min(...top) - 6);
      [a, b].forEach(([x, z], i) => expect(Math.abs(course.height(x, z) - top[i])).toBeLessThan(0.3));
    }
  },
  'tilts the greens of the 1st, 10th and 12th away from the player': (course) => {
    for (const number of [1, 10, 12]) {
      const h = course.data.holes[number - 1], o = course.data.greens[h.green].outline, x = o.reduce((s, p) => s + p[0], 0) / o.length, z = o.reduce((s, p) => s + p[1], 0) / o.length, from = h.line[h.line.length - 1], l = Math.hypot(x - from[0], z - from[1]), ux = (x - from[0]) / l, uz = (z - from[1]) / l;
      expect(course.height(x - ux * 10, z - uz * 10) - course.height(x + ux * 10, z + uz * 10), `hole ${number}`).toBeGreaterThan(0.1);
    }
  },
} satisfies Facts;
