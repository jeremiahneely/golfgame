import { expect } from 'vitest';
import type { Course } from '../src/course/course';
import { Home } from '../src/course/homes';

/** Every house stands on its ground, within `high` metres of it, under a roof of a believable height; and houses, fences and pools keep off the turf. */
export function houses(course: Course, high: number): void {
  const { homes = [], fences = [], pools = [] } = course.data;
  for (const d of homes) {
    const home = new Home(d), b = home.blocks[0], [x, z] = b.out((b.u0 + b.u1) / 2, (b.v0 + b.v1) / 2), top = home.top(x, z);
    expect(Math.abs(d.base - course.height(x, z)), `${x.toFixed(0)}, ${z.toFixed(0)}`).toBeLessThan(high);
    if (top !== null) { expect(top - d.base).toBeGreaterThan(1.5); expect(top - d.base).toBeLessThan(22); }
  }

  const mown = (x: number, z: number) => ['green', 'tee', 'fairway', 'sand', 'water'].includes(course.surface(x, z));
  for (const d of homes) for (const b of new Home(d).blocks) for (const [u, v] of b.walls()) { const [x, z] = b.out(u, v); expect(mown(x, z), `house ${x.toFixed(0)}, ${z.toFixed(0)}`).toBe(false); }
  for (const [ax, az, bx, bz] of fences) expect(mown((ax + bx) / 2, (az + bz) / 2), `fence ${ax}, ${az}`).toBe(false);
  for (const p of pools) for (const [x, z] of p.outline) expect(mown(x, z), `pool ${x}, ${z}`).toBe(false);
}
