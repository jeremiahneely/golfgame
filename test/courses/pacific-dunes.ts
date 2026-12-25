import { expect } from 'vitest';
import type { Facts } from '../helpers';

export default {
  'keeps the 4th and 13th on the measured coast': (course) => {
    expect(course.dunes).toBe(true);
    expect(course.data.water.some(w => w.sea)).toBe(true);
    const sea = course.data.sea!;
    for (const n of [4,13]) {
      const p=course.holes[n - 1].centre;
      expect(course.height(p.x,p.z)-sea).toBeGreaterThan(15);
      expect(Array.from({length:650},(_,i)=>course.surface(p.x-i,p.z))).toContain('water');
    }
  },
  'distinguishes natural sand, long fescue and raked bunkers': (course) => {
    const found=new Set<string>();
    for (let x=-650;x<420;x+=7) for(let z=-750;z<750;z+=7) found.add(course.surface(x,z));
    for (const s of ['waste','water','prairie','sand','green','fairway']) expect(found,s).toContain(s);
    expect(course.data.shrubs?.length ?? 0).toBeGreaterThan(100);
  },
  'has more than one practice green': (course) => { expect(course.areas.find((a) => a.kind === 'putting')?.holes.length).toBeGreaterThan(1); },
} satisfies Facts;
