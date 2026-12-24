import { describe, expect, it } from 'vitest';
import { Home } from '../src/course/homes';
import { COURSES, loadCourse } from './helpers';

describe.skipIf(!COURSES.includes('canyon-springs'))('Canyon Springs', () => {
  const course = loadCourse('canyon-springs'), { homes = [], fences = [], pools = [] } = course.data;
  it('lines its holes with houses, fences and pools', () => {
    expect(homes.length).toBeGreaterThan(450); expect(fences.length).toBeGreaterThan(300); expect(pools.length).toBeGreaterThan(80);
    expect(course.holes).toHaveLength(18);
  });
  it('stands every house on its ground, under a roof of a believable height', () => {
    for (const d of homes) {
      const home = new Home(d), b = home.blocks[0], [x, z] = b.out((b.u0 + b.u1) / 2, (b.v0 + b.v1) / 2), top = home.top(x, z);
      expect(Math.abs(d.base - course.height(x, z)), `${x.toFixed(0)}, ${z.toFixed(0)}`).toBeLessThan(4.5);
      if (top !== null) { expect(top - d.base).toBeGreaterThan(1.5); expect(top - d.base).toBeLessThan(22); }
    }
  });
  it('keeps houses, fences and pools off the turf', () => {
    const mown = (x: number, z: number) => ['green', 'tee', 'fairway', 'sand', 'water'].includes(course.surface(x, z));
    for (const d of homes) for (const b of new Home(d).blocks) for (const [u, v] of b.walls()) { const [x, z] = b.out(u, v); expect(mown(x, z), `house ${x.toFixed(0)}, ${z.toFixed(0)}`).toBe(false); }
    for (const [ax, az, bx, bz] of fences) expect(mown((ax + bx) / 2, (az + bz) / 2), `fence ${ax}, ${az}`).toBe(false);
    for (const p of pools) for (const [x, z] of p.outline) expect(mown(x, z), `pool ${x}, ${z}`).toBe(false);
  });
  it('drops from the houses behind the 18th green down a cliff', () => {
    const { x, z } = course.holes[17].centre;
    expect(course.height(x, z + 90) - course.height(x, z + 60)).toBeGreaterThan(10);
  });
});
