import { ShapeUtils, Vector2 } from 'three';
import { describe, expect, it } from 'vitest';
import { Home } from '../src/course/homes';
import { closedCurve } from '../src/course/shapes';
import { COURSES, loadCourse } from './helpers';

describe.skipIf(!COURSES.includes('bailey-ranch'))('Bailey Ranch', () => {
  const course = loadCourse('bailey-ranch'), { homes = [], fences = [], pools = [], sleepers = [] } = course.data;
  it('lines its holes with houses, fences and pools', () => {
    expect(homes.length).toBeGreaterThan(550); expect(fences.length).toBeGreaterThan(1300); expect(pools.length).toBeGreaterThan(70);
    for (const h of course.holes.filter((q) => ![10, 13, 17].includes(q.number))) {
      const near = homes.filter((d) => { const b = new Home(d); return Math.hypot((b.minX + b.maxX) / 2 - h.centre.x, (b.minZ + b.maxZ) / 2 - h.centre.z) < 260; });
      expect(near.length, `hole ${h.number}`).toBeGreaterThan(2);
    }
  });
  it('stands every house on its ground, under a roof of a believable height', () => {
    for (const d of homes) {
      const home = new Home(d), b = home.blocks[0], [x, z] = b.out((b.u0 + b.u1) / 2, (b.v0 + b.v1) / 2), top = home.top(x, z);
      expect(Math.abs(d.base - course.height(x, z)), `${x.toFixed(0)}, ${z.toFixed(0)}`).toBeLessThan(3.5);
      if (top !== null) { expect(top - d.base).toBeGreaterThan(1.5); expect(top - d.base).toBeLessThan(22); }
    }
  });
  it('keeps houses, fences and pools off the turf', () => {
    const mown = (x: number, z: number) => ['green', 'tee', 'fairway', 'sand', 'water'].includes(course.surface(x, z));
    for (const d of homes) for (const b of new Home(d).blocks) for (const [u, v] of b.walls()) { const [x, z] = b.out(u, v); expect(mown(x, z), `house ${x.toFixed(0)}, ${z.toFixed(0)}`).toBe(false); }
    for (const [ax, az, bx, bz] of fences) expect(mown((ax + bx) / 2, (az + bz) / 2), `fence ${ax}, ${az}`).toBe(false);
    for (const p of pools) for (const [x, z] of p.outline) expect(mown(x, z), `pool ${x}, ${z}`).toBe(false);
  });
  it('fills every lake to its shore', () => {
    for (const w of course.data.water) {
      const line = closedCurve(w.outline, 3), p: Vector2[] = []; for (let i = 0; i < line.length; i += 2) p.push(new Vector2(line[i], line[i + 1]));
      const whole = Math.abs(ShapeUtils.area(p)), filled = ShapeUtils.triangulateShape(p, []).reduce((s, t) => s + Math.abs(ShapeUtils.area(t.map((i) => p[i]))), 0);
      expect(Math.abs(filled - whole) / whole, `at ${w.outline[0]}`).toBeLessThan(0.01);
    }
  });
  it('holds the 17th green above the lake with a wall', () => {
    const { x, z } = course.holes[16].centre;
    expect(sleepers).toHaveLength(1); expect(Math.min(...sleepers[0].map((p) => Math.hypot(p[0] - x, p[1] - z)))).toBeLessThan(35);
  });
  it('stops a ball at a house wall', () => {
    const home = new Home(homes[0]), b = home.blocks[0], [x, z] = b.out(b.u0 + 0.5, (b.v0 + b.v1) / 2), out = { x: 0, z: 0, depth: 0, bounce: 0 } as never;
    expect(home.push(x, z, homes[0].base + 1, 0.02, out)).toBe(true);
  });
});
