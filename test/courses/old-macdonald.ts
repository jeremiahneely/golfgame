import { expect } from 'vitest';
import { build } from '../../src/courses/old-macdonald';
import type { Facts } from '../helpers';

export default {
  'names its holes': (course) => { expect(course.holes.map((h) => h.name)).toEqual(expect.arrayContaining(['Sahara', 'Biarritz', 'Punchbowl'])); },
  'shares the large fifth/tenth green and gives each its own pins': (course) => {
    const a = course.data.holes[4], b = course.data.holes[9];
    expect(a.green).toBe(b.green);
    expect(a.at).toBeDefined();
    expect(b.at).toBeDefined();
    expect(Math.hypot(course.holes[4].centre.x-course.holes[9].centre.x,course.holes[4].centre.z-course.holes[9].centre.z)).toBeGreaterThan(15);
  },
  'retains the measured blind-drive dune, uphill Ocean approach and Biarritz depression': (course) => {
    const sahara = course.holes[2], tee = sahara.tees[0];
    const ridge = Array.from({length:40},(_,i)=>sahara.point(sahara.total*i/39))
      .map(({x,z})=>course.height(x,z));
    expect(Math.max(...ridge)-course.height(tee.x,tee.z)).toBeGreaterThan(5);
    const ocean = course.holes[6];
    expect(course.height(ocean.centre.x,ocean.centre.z)-course.height(ocean.tees[0].x,ocean.tees[0].z)).toBeGreaterThan(2);
    const biarritz = course.holes[7], c = biarritz.centre, here=course.height(c.x,c.z);
    const side = {x:c.x-22,z:c.z};
    expect(course.height(side.x,side.z)-here).toBeGreaterThan(.45);
  },
  'lies among dunes by the ocean': (course) => {
    expect(course.dunes).toBe(true);
    expect(course.data.water.some(w=>w.sea)).toBe(true);
    expect(course.data.prairie).toBeDefined();
  },
  'adds the leafless cedar at its mapped position, with a solid trunk': (course) => {
    const group = build(course);
    expect(group.position.x).toBeCloseTo(223.36,2);
    expect(group.position.z).toBeCloseTo(-306.55,2);
    expect(group.children).toHaveLength(1);
    expect(course.data.buildings.some(b => b.hidden && b.kind==='wall' && b.ridge > 13)).toBe(true);
  },
} satisfies Facts;
