import { describe, expect, it } from 'vitest';
import { COURSES, loadCourse } from './helpers';

describe.skipIf(!COURSES.includes('blackjack-ridge'))('Blackjack Ridge', () => {
  const course = loadCourse('blackjack-ridge'), at = (n: number) => course.holes[n - 1];
  it('drops the 12th from the cliff to the canyon floor', () => {
    const h = at(12); for (const t of h.tees) expect(course.height(t.x, t.z) - course.height(h.centre.x, h.centre.z)).toBeGreaterThan(25);
  });
  it('numbers the holes as the map on the scorecard does', () => {
    // The 1st and 10th run side by side to the east, the 1st on the south. The 9th comes home from the north, the 18th from the south.
    expect(at(1).centre.z).toBeGreaterThan(at(10).centre.z + 40); expect(at(9).tees[0].z).toBeLessThan(at(9).centre.z); expect(at(18).tees[0].z).toBeGreaterThan(at(18).centre.z);
    expect(course.holes.map((h) => h.index).sort((a, b) => a - b)).toEqual(course.holes.map((_, i) => i + 1));
  });
  it('leaves room over every tee to start the ball', () => {
    for (const h of course.holes) for (const t of h.tees) {
      const a = h.heading(t), fx = Math.sin(a), fz = -Math.cos(a);
      // A mid-iron is about 5 m up after 15 m.
      for (let s = 2; s <= 25; s++) { const x = t.x + fx * s, z = t.z + fz * s, y = course.height(t.x, t.z) + s * 0.33;
        for (const c of course.treesNear(x, z)) if (Math.hypot(c.x - x, c.z - z) < c.trunkRadius + 0.3) expect(y, `hole ${h.number}, ${s} m out`).toBeGreaterThan(c.base + c.canopyTop); }
    }
  });
  it('keeps each reach of the creek level and below its banks', () => {
    for (const w of course.data.water) for (const [x, z] of w.outline.slice(0, 4)) if (!course.outOfBounds(x, z)) expect(course.height(x, z)).toBeGreaterThan(w.level - 0.4);
  });
  it('has woods with leaves underneath and bare rock', () => {
    const count = { straw: 0, waste: 0 }, h = course.heights;
    for (let x = h.minX + 20; x < h.minX + 1240; x += 6) for (let z = h.minZ + 20; z < h.minZ + 990; z += 6) { const s = course.surface(x, z); if ((s === 'straw' || s === 'waste') && !course.outOfBounds(x, z)) count[s]++; }
    expect(count.straw).toBeGreaterThan(500); expect(count.waste).toBeGreaterThan(50);
  });
});
