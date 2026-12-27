import { expect } from 'vitest';
import type { Facts } from '../helpers';

export default {
  'has sloping bunkers on the parkland holes, and stacked turf on most of the links': (course) => {
    const soft = course.data.bunkers.filter((b) => b.soft), stacked = course.data.bunkers.filter((b) => !b.soft); expect(soft.length).toBeGreaterThan(30); expect(stacked.length).toBeGreaterThan(20);
    for (const b of stacked) for (const [x, z] of b.outline) expect(course.parkland(x, z), `stacked bunker at ${x}, ${z}`).toBe(false);
  },
  'keeps the Postage Stamp and the 7th at Pebble Beach the shortest holes, and the Road Hole the 17th': (course) => {
    const yards = course.holes.map((h) => h.length(h.tees[0].id) / 0.9144), short = yards.map((y, i) => [y, i + 1]).sort((a, b) => a[0] - b[0]).slice(0, 2).map((e) => e[1]).sort((a, b) => a - b);
    expect(short).toEqual([5, 8]); expect(course.holes[16].par).toBe(4); expect(yards[16]).toBeGreaterThan(480);
  },
} satisfies Facts;
