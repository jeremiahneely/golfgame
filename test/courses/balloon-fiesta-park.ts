import { expect } from 'vitest';
import type { Facts } from '../helpers';

export default {
  'keeps the water off the four open holes and brings it into the last two': (course) => {
    const wet = course.holes.map((h) => { const t = h.tee('middle'); let near = Infinity; for (let i = 0; i <= 60; i++) { const x = t.x + ((h.centre.x - t.x) * i) / 60, z = t.z + ((h.centre.z - t.z) * i) / 60; for (let a = 0; a < 12; a++) for (let r = 0; r < 25; r += 1) if (course.fields.water.bilinear(x + Math.cos(a / 12 * 2 * Math.PI) * r, z + Math.sin(a / 12 * 2 * Math.PI) * r) > 0) near = Math.min(near, r); } return near; });
    for (const d of wet.slice(1, 4)) expect(d).toBe(Infinity); expect(wet[4]).toBeLessThan(25); expect(wet[5]).toBe(0);
  },
} satisfies Facts;
