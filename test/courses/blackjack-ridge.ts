import { expect } from 'vitest';
import type { Facts } from '../helpers';

export default {
  'drops the 12th from the cliff to the canyon floor': (course) => {
    const h = course.holes[11]; for (const t of h.tees) expect(course.height(t.x, t.z) - course.height(h.centre.x, h.centre.z)).toBeGreaterThan(25);
  },
  'numbers the holes as the map on the scorecard does': (course) => {
    const at = (n: number) => course.holes[n - 1];
    // The 1st and 10th run side by side to the east, the 1st on the south. The 9th comes home from the north, the 18th from the south.
    expect(at(1).centre.z).toBeGreaterThan(at(10).centre.z + 40); expect(at(9).tees[0].z).toBeLessThan(at(9).centre.z); expect(at(18).tees[0].z).toBeGreaterThan(at(18).centre.z);
  },
  'keeps each reach of the creek level and below its banks': (course) => {
    for (const w of course.data.water) for (const [x, z] of w.outline.slice(0, 4)) if (!course.outOfBounds(x, z)) expect(course.height(x, z)).toBeGreaterThan(w.level - 0.4);
  },
  'has woods with leaves underneath and bare rock': (course) => {
    const count = { straw: 0, waste: 0 }, h = course.heights;
    for (let x = h.minX + 20; x < h.minX + 1240; x += 6) for (let z = h.minZ + 20; z < h.minZ + 990; z += 6) { const s = course.surface(x, z); if ((s === 'straw' || s === 'waste') && !course.outOfBounds(x, z)) count[s]++; }
    expect(count.straw).toBeGreaterThan(500); expect(count.waste).toBeGreaterThan(50);
  },
} satisfies Facts;
