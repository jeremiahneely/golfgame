import { expect } from 'vitest';
import { lampLight, lampMap } from '../../src/course/lamps';
import { BallSim } from '../../src/physics/ball';
import { conditions, type Facts } from '../helpers';

export default {
  'lights every tee, green and landing area, and leaves the woods between dark': (course) => {
    const d = course.data, g = d.grid, map = lampMap(d.lights!, g.x, g.z, (g.nx - 1) * g.cell, (g.nz - 1) * g.cell, 4, d.look!.towers);
    expect(d.look?.night).toBe(true);
    for (const h of course.holes) { expect(lampLight(map, h.centre.x, h.centre.z), `green ${h.number}`).toBeGreaterThan(0.5); for (const t of h.tees) expect(lampLight(map, t.x, t.z), `tee ${h.number}`).toBeGreaterThan(0.4); for (const [x, z] of d.holes[h.number - 1].line) expect(lampLight(map, x, z), `line of ${h.number}`).toBeGreaterThan(0.4); }
    const share = map.data.reduce((n, v) => n + (v < 40 ? 1 : 0), 0) / map.data.length; expect(share).toBeGreaterThan(0.25);
  },
  'keeps the towers off everything mown, raked or wet': (course) => { for (const [x, z] of course.data.lights!) expect(['green', 'tee', 'sand', 'water', 'fairway'], `tower at ${x}, ${z}`).not.toContain(course.surface(x, z)); },
  'stops a ball at every tower, from every side and up to the lamps': (course) => {
    const cond = conditions(course);
    for (const [x, z, h, ax, az] of course.data.lights!) {
      const face = Math.atan2(ax - x, az - z), y = course.height(x, z);
      for (let side = 0; side < 8; side++) for (const [up, speed] of [[1, 30], [h * 0.5, 75], [h * 0.9, 60]]) {
        const a = face + side * Math.PI / 4, sx = Math.sin(a), sz = Math.cos(a), b = new BallSim(course, cond); let hit = false, inside = false;
        b.onEvent = (e) => { if (e.kind === 'wall') hit = true; };
        Object.assign(b.pos, { x: x + sx * 2.2, y: y + up, z: z + sz * 2.2 }); b.launch({ x: -sx * speed, y: 0, z: -sz * speed }, { x: 0, y: 0, z: 0 }, false);
        for (let i = 0; i < 20; i++) { b.advance(1 / 60); const dx = b.pos.x - x, dz = b.pos.z - z; if (b.pos.y < y + h * 0.95 && Math.max(Math.abs(dx * Math.cos(face) - dz * Math.sin(face)), Math.abs(dx * Math.sin(face) + dz * Math.cos(face))) < 0.9) inside = true; }
        expect([hit, inside], `tower at ${x}, ${z}, side ${side}, ${up.toFixed(1)} m up`).toEqual([true, false]);
      }
    }
  },
} satisfies Facts;
