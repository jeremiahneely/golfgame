import { expect } from 'vitest';
import { build } from '../../src/courses/sheep-ranch';
import type { Facts } from '../helpers';

export default {
  'keeps the prairie hollows but does not make false sand bunkers': (course) => {
    expect(course.data.bunkers).toHaveLength(0);
    expect(course.data.prairie).toBeDefined();
    expect(course.data.shrubs?.length).toBeGreaterThan(25);
    expect(course.dunes).toBe(true);
  },
  "shares Five Mile Point's green between holes 3 and 16 with independent pins": (course) => {
    const a=course.data.holes[2], b=course.data.holes[15];
    expect(a.green).toBe(b.green);
    expect(a.at).toBeDefined();
    expect(b.at).toBeDefined();
    const ca=course.holes[2].centre, cb=course.holes[15].centre;
    expect(Math.hypot(ca.x-cb.x,ca.z-cb.z)).toBeGreaterThan(25);
    expect(course.height(ca.x,ca.z)-course.data.sea!).toBeGreaterThan(18);
    expect(course.data.water.some(w=>w.sea)).toBe(true);
  },
  'has both practice greens, and the snag behind the first': (course) => {
    expect(course.areas.find(a=>a.kind==='putting')?.holes.length).toBe(2);
    expect(build(course).children.length).toBeGreaterThan(1);
  },
} satisfies Facts;
