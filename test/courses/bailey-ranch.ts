import { ShapeUtils, Vector2 } from 'three';
import { expect } from 'vitest';
import { Home } from '../../src/course/homes';
import { closedCurve } from '../../src/course/shapes';
import { houses } from '../houses';
import type { Facts } from '../helpers';

export default {
  'lines its holes with houses, fences and pools': (course) => {
    const { homes = [], fences = [], pools = [] } = course.data;
    expect(homes.length).toBeGreaterThan(550); expect(fences.length).toBeGreaterThan(1300); expect(pools.length).toBeGreaterThan(70);
    for (const h of course.holes.filter((q) => ![10, 13, 17].includes(q.number))) {
      const near = homes.filter((d) => { const b = new Home(d); return Math.hypot((b.minX + b.maxX) / 2 - h.centre.x, (b.minZ + b.maxZ) / 2 - h.centre.z) < 260; });
      expect(near.length, `hole ${h.number}`).toBeGreaterThan(2);
    }
  },
  'has sound houses, off the turf': (course) => { houses(course, 3.5); },
  'fills every lake to its shore': (course) => {
    for (const w of course.data.water) {
      const line = closedCurve(w.outline, 3), p: Vector2[] = []; for (let i = 0; i < line.length; i += 2) p.push(new Vector2(line[i], line[i + 1]));
      const whole = Math.abs(ShapeUtils.area(p)), filled = ShapeUtils.triangulateShape(p, []).reduce((s, t) => s + Math.abs(ShapeUtils.area(t.map((i) => p[i]))), 0);
      expect(Math.abs(filled - whole) / whole, `at ${w.outline[0]}`).toBeLessThan(0.01);
    }
  },
  'holds the 17th green above the lake with a wall': (course) => {
    const { x, z } = course.holes[16].centre;
    expect(course.data.sleepers!).toHaveLength(1); expect(Math.min(...course.data.sleepers![0].map((p) => Math.hypot(p[0] - x, p[1] - z)))).toBeLessThan(35);
  },
  'stops a ball at a house wall': (course) => {
    const homes = course.data.homes!;
    const home = new Home(homes[0]), b = home.blocks[0], [x, z] = b.out(b.u0 + 0.5, (b.v0 + b.v1) / 2), out = { x: 0, z: 0, depth: 0, bounce: 0 } as never;
    expect(home.push(x, z, homes[0].base + 1, 0.02, out)).toBe(true);
  },
} satisfies Facts;
