import { describe, expect, it } from 'vitest';
import { COURSES, loadCourse } from './helpers';

describe.skipIf(!COURSES.includes('southern-hills'))('Southern Hills', () => {
  const course = loadCourse('southern-hills'), at = (n: number) => course.holes[n - 1];
  it('finishes the 9th and 18th side by side below the clubhouse', () => {
    const a = at(9).centre, b = at(18).centre;
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(55);
    for (const n of [9, 18]) expect(course.height(at(n).centre.x, at(n).centre.z)).toBeGreaterThan(course.height(at(5).centre.x, at(5).centre.z) + 12);
  });
  it('runs the creek where the restoration put it', () => {
    // Water lies somewhere along the line of the holes the creek crosses or follows.
    for (const n of [2, 6, 7, 10, 11, 17, 18]) {
      const h = at(n), way = [h.tees[0], ...course.data.holes[n - 1].line.map(([x, z]) => ({ x, z })), h.centre]; let wet = false;
      for (let i = 1; i < way.length; i++) for (let t = 0; t <= 1; t += 0.01) {
        const x = way[i - 1].x + (way[i].x - way[i - 1].x) * t, z = way[i - 1].z + (way[i].z - way[i - 1].z) * t;
        for (let side = -45; side <= 45; side += 3) if (course.surface(x + side, z) === 'water' || course.surface(x, z + side) === 'water') wet = true;
      }
      expect(wet, `hole ${n}`).toBe(true);
    }
  });
  it('keeps each reach of the creek below its banks', () => {
    for (const w of course.data.water) for (const [x, z] of w.outline.slice(0, 4)) if (!course.outOfBounds(x, z)) expect(course.height(x, z)).toBeGreaterThan(w.level - 0.8);
  });
  it('leaves room over every tee to start the ball', () => {
    for (const h of course.holes) for (const t of h.tees) {
      const a = h.heading(t), fx = Math.sin(a), fz = -Math.cos(a);
      for (let s = 2; s <= 25; s++) { const x = t.x + fx * s, z = t.z + fz * s, y = course.height(t.x, t.z) + s * 0.33;
        for (const c of course.treesNear(x, z)) if (Math.hypot(c.x - x, c.z - z) < c.trunkRadius + 0.3) expect(y, `hole ${h.number}, ${s} m out`).toBeGreaterThan(c.base + c.canopyTop); }
    }
  });
  it('numbers the stroke indexes once each', () => {
    expect(course.holes.map((h) => h.index).sort((a, b) => a - b)).toEqual(course.holes.map((_, i) => i + 1));
  });
});
