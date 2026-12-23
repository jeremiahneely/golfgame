import { describe, expect, it } from 'vitest';
import { COURSES, loadCourse } from './helpers';

describe.skipIf(!COURSES.includes('paako-ridge'))('Paako Ridge', () => {
  const course = loadCourse('paako-ridge'), at = (n: number) => course.holes[n - 1], drop = (n: number) => { const h = at(n), t = h.tees[0]; return course.height(t.x, t.z) - course.height(h.centre.x, h.centre.z); };
  it('has a stroke index for every hole', () => { expect(course.holes.map((h) => h.index).sort((a, b) => a - b)).toEqual(course.holes.map((_, i) => i + 1)); });
  it('puts the back tee of the 17th on its crag, 25 m over the green', () => { expect(drop(17)).toBeGreaterThan(23); expect(drop(17)).toBeLessThan(28); });
  it('gives the 4th a green in tiers, over 80 m from end to end', () => {
    const o = course.data.greens[course.data.holes[3].green].outline, far = Math.max(...o.flatMap((a) => o.map((b) => Math.hypot(a[0] - b[0], a[1] - b[1]))));
    expect(far).toBeGreaterThan(80); const y = o.map(([x, z]) => course.height(x, z)); expect(Math.max(...y) - Math.min(...y)).toBeGreaterThan(2.5);
  });
  it('makes the 16th carry water', () => {
    const h = at(16), t = h.tees[0]; let wet = 0; for (let k = 0; k <= 1; k += 0.01) if (course.surface(t.x + (h.centre.x - t.x) * k, t.z + (h.centre.z - t.z) * k) === 'water') wet++;
    expect(wet).toBeGreaterThan(4);
  });
  it('leaves room over every tee to start the ball', () => {
    for (const h of course.holes) for (const t of h.tees) {
      const a = h.heading(t), fx = Math.sin(a), fz = -Math.cos(a);
      for (let s = 2; s <= 25; s++) { const x = t.x + fx * s, z = t.z + fz * s, y = course.height(t.x, t.z) + s * 0.33;
        for (const c of course.treesNear(x, z)) if (Math.hypot(c.x - x, c.z - z) < c.canopyRadius) expect(y, `hole ${h.number}, ${s} m out`).toBeGreaterThan(c.base + c.canopyTop); }
    }
  });
  it('keeps the brush off the watered grass between the holes and desert everywhere else', () => {
    const count: Record<string, number> = {}, h = course.heights;
    for (let x = h.minX + 20; x < h.minX + 2090; x += 7) for (let z = h.minZ + 20; z < h.minZ + 1390; z += 7) if (!course.outOfBounds(x, z)) { const s = course.surface(x, z); count[s] = (count[s] ?? 0) + 1; }
    expect(count.waste).toBeGreaterThan(count.fairway * 2); expect(count.waste).toBeGreaterThan(count.rough);
  });
});
