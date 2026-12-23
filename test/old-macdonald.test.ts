import { describe, expect, it } from 'vitest';
import { COURSES, loadCourse } from './helpers';
import { YARD } from '../src/physics/types';
import { build } from '../src/courses/old-macdonald';

describe.runIf(COURSES.includes('old-macdonald'))('Old Macdonald', () => {
  const course = loadCourse('old-macdonald');
  const black = [341,200,375,504,175,555,363,181,416,465,445,237,346,370,535,455,546,469];
  const pars = [4,3,4,4,3,5,4,3,4,4,4,3,4,4,5,4,5,4];
  it('retains the 18 named holes and five tees, near the current card', () => {
    expect(course.holes.map(h => h.par)).toEqual(pars);
    expect(course.holes.map(h => h.index).sort((a,b)=>a-b)).toEqual(black.map((_,i)=>i+1));
    expect(course.holes.map(h => h.name)).toContain('Sahara');
    expect(course.holes.map(h => h.name)).toContain('Biarritz');
    expect(course.holes.map(h => h.name)).toContain('Punchbowl');
    for (const h of course.holes) {
      expect(h.tees.map(t=>t.name)).toEqual(['Black','Green','Gold','Orange','Royal Blue']);
      expect(Math.abs(h.length('black') / YARD - black[h.number-1]), `hole ${h.number}`).toBeLessThan(22);
      expect(h.length('royal blue')).toBeLessThan(h.length('black'));
    }
  });
  it('keeps the tee markers in bounds and pins on the greens', () => {
    for (const h of course.holes) {
      for (const t of h.tees) {
        expect(course.outOfBounds(t.x,t.z), `hole ${h.number} ${t.name}`).toBe(false);
        expect(course.surface(t.x,t.z), `hole ${h.number} ${t.name}`).toBe('tee');
      }
      for (const p of h.pins) expect(course.surface(p.x,p.z), `hole ${h.number} ${p.name}`).toBe('green');
    }
  });
  it('shares the large fifth/tenth green and gives each its own pins', () => {
    const a = course.data.holes[4], b = course.data.holes[9];
    expect(a.green).toBe(b.green);
    expect(a.at).toBeDefined();
    expect(b.at).toBeDefined();
    expect(Math.hypot(course.holes[4].centre.x-course.holes[9].centre.x,course.holes[4].centre.z-course.holes[9].centre.z)).toBeGreaterThan(15);
  });
  it('retains the measured blind-drive dune, uphill Ocean approach and Biarritz depression', () => {
    const sahara = course.holes[2], tee = sahara.tees[0];
    const ridge = Array.from({length:40},(_,i)=>sahara.point(sahara.total*i/39))
      .map(({x,z})=>course.height(x,z));
    expect(Math.max(...ridge)-course.height(tee.x,tee.z)).toBeGreaterThan(5);
    const ocean = course.holes[6];
    expect(course.height(ocean.centre.x,ocean.centre.z)-course.height(ocean.tees[0].x,ocean.tees[0].z)).toBeGreaterThan(2);
    const biarritz = course.holes[7], c = biarritz.centre, here=course.height(c.x,c.z);
    const side = {x:c.x-22,z:c.z};
    expect(course.height(side.x,side.z)-here).toBeGreaterThan(.45);
  });
  it('provides the ocean, fescue rough and resort practice facilities', () => {
    expect(course.links).toBe(true);
    expect(course.dunes).toBe(true);
    expect(course.data.water.some(w=>w.sea)).toBe(true);
    expect(course.data.prairie).toBeDefined();
    expect(course.areas.map(a=>a.kind)).toEqual(['range','putting','chipping']);
  });
  it('adds the leafless cedar at its mapped position, with a solid trunk', () => {
    const group = build(course);
    expect(group.position.x).toBeCloseTo(223.36,2);
    expect(group.position.z).toBeCloseTo(-306.55,2);
    expect(group.children).toHaveLength(1);
    expect(course.data.buildings.some(b => b.hidden && b.kind==='wall' && b.ridge > 13)).toBe(true);
  });
});
