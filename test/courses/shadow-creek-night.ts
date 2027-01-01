import { expect } from 'vitest';
import { lampLight, lampMap } from '../../src/course/lamps';
import type { Facts } from '../helpers';

export default {
  'lights every tee, green and landing area, and leaves the woods between dark': (course) => {
    const d = course.data, g = d.grid, map = lampMap(d.lights!, g.x, g.z, (g.nx - 1) * g.cell, (g.nz - 1) * g.cell, 4, d.look!.towers);
    expect(d.look?.night).toBe(true);
    for (const h of course.holes) { expect(lampLight(map, h.centre.x, h.centre.z), `green ${h.number}`).toBeGreaterThan(0.5); for (const t of h.tees) expect(lampLight(map, t.x, t.z), `tee ${h.number}`).toBeGreaterThan(0.4); for (const [x, z] of d.holes[h.number - 1].line) expect(lampLight(map, x, z), `line of ${h.number}`).toBeGreaterThan(0.4); }
    const share = map.data.reduce((n, v) => n + (v < 40 ? 1 : 0), 0) / map.data.length; expect(share).toBeGreaterThan(0.25);
  },
  'keeps the towers off everything mown, raked or wet': (course) => { for (const [x, z] of course.data.lights!) expect(['green', 'tee', 'sand', 'water', 'fairway'], `tower at ${x}, ${z}`).not.toContain(course.surface(x, z)); },
} satisfies Facts;
