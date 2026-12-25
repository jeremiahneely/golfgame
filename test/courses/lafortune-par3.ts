import { expect } from 'vitest';
import { lampLight, lampMap } from '../../src/course/lamps';
import type { Facts } from '../helpers';

export default {
  'lights every green and every tee, and leaves the far fairways of the main course dark': (course) => {
    const h = course.heights, lights = course.data.lights!, map = lampMap(lights, h.minX, h.minZ, 1500, 1700);
    expect(course.data.look?.night).toBe(true);
    for (const x of course.holes) { expect(lampLight(map, x.centre.x, x.centre.z), `green ${x.number}`).toBeGreaterThan(0.5); for (const t of x.tees) expect(lampLight(map, t.x, t.z), `tee ${x.number}`).toBeGreaterThan(0.3); }
    expect(lampLight(map, 361, 622)).toBeLessThan(0.05);
  },
  'keeps the poles off the greens, tees and sand': (course) => { for (const [x, z] of course.data.lights!) expect(['green', 'tee', 'sand', 'water'], `pole at ${x}, ${z}`).not.toContain(course.surface(x, z)); },
} satisfies Facts;
