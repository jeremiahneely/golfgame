import { expect } from 'vitest';
import type { Facts } from '../helpers';

export default {
  'has everything that grows and lies among dunes': (course) => {
    expect(course.dunes).toBe(true);
    const found = new Set<string>();
    for (let x = -700; x <= 500; x += 5) for (let z = -760; z <= 640; z += 5) found.add(course.surface(x, z));
    for (const s of ['waste', 'water', 'fairway', 'green', 'prairie', 'sand']) expect(found, s).toContain(s);
  },
  'puts the 16th green on the bluff, with the beach and then the sea below it': (course) => {
    const g = course.holes[15].centre, sea = course.data.sea!;
    expect(course.height(g.x, g.z) - sea).toBeGreaterThan(18);
    const west = Array.from({ length: 260 }, (_, i) => course.surface(g.x - i, g.z));
    const beach = west.indexOf('waste'), wet = west.indexOf('water');
    expect(beach).toBeGreaterThan(0); expect(wet).toBeGreaterThan(beach);
    expect(course.waterLevel(g.x - 255, g.z)).toBeCloseTo(sea, 1);
  },
  'keeps every fairway in bounds and clear of gorse': (course) => {
    for (const h of course.holes) for (const p of [...course.data.holes[h.number - 1].line.map(([x, z]) => ({ x, z })), h.centre]) { expect(course.outOfBounds(p.x, p.z)).toBe(false); expect(course.surface(p.x, p.z), `hole ${h.number}`).not.toBe('prairie'); }
  },
} satisfies Facts;
