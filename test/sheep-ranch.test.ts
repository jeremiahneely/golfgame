import { describe, expect, it } from 'vitest';
import { COURSES, loadCourse } from './helpers';
import { YARD } from '../src/physics/types';
import { build } from '../src/courses/sheep-ranch';

describe.runIf(COURSES.includes('sheep-ranch'))('Sheep Ranch', () => {
  const course = loadCourse('sheep-ranch');
  const pars = [5,4,3,4,3,4,3,4,4,4,5,4,5,4,4,3,4,5];
  const card = [549,318,120,474,198,460,155,429,399,390,529,440,510,403,321,151,326,464];
  it('plays the eighteen-hole par-72 card and five tee sets', () => {
    expect(course.holes.map(h => h.par)).toEqual(pars);
    expect(course.holes.map(h => h.index).sort((a,b)=>a-b)).toEqual(card.map((_,i)=>i+1));
    for (const h of course.holes) {
      expect(h.tees.map(t=>t.name)).toEqual(['Black','Green','Gold','Orange','Royal Blue']);
      expect(Math.abs(h.length('black')/YARD-card[h.number-1]), `hole ${h.number}`).toBeLessThan(27);
      expect(h.length('royal blue')).toBeLessThan(h.length('black'));
    }
  });
  it('keeps the prairie hollows but does not make false sand bunkers', () => {
    expect(course.data.bunkers).toHaveLength(0);
    expect(course.data.prairie).toBeDefined();
    expect(course.data.shrubs?.length).toBeGreaterThan(25);
    expect(course.links).toBe(true);
    expect(course.dunes).toBe(true);
  });
  it("shares Five Mile Point's green between holes 3 and 16 with independent pins", () => {
    const a=course.data.holes[2], b=course.data.holes[15];
    expect(a.green).toBe(b.green);
    expect(a.at).toBeDefined();
    expect(b.at).toBeDefined();
    const ca=course.holes[2].centre, cb=course.holes[15].centre;
    expect(Math.hypot(ca.x-cb.x,ca.z-cb.z)).toBeGreaterThan(25);
    expect(course.height(ca.x,ca.z)-course.data.sea!).toBeGreaterThan(18);
    expect(course.data.water.some(w=>w.sea)).toBe(true);
  });
  it('starts every tee in bounds and places each pin on the green', () => {
    for (const h of course.holes) {
      for (const t of h.tees) {
        expect(course.outOfBounds(t.x,t.z), `hole ${h.number}: ${t.name}`).toBe(false);
        expect(course.surface(t.x,t.z), `hole ${h.number}: ${t.name}`).toBe('tee');
      }
      for (const p of h.pins) expect(course.surface(p.x,p.z), `hole ${h.number}: ${p.name}`).toBe('green');
    }
  });
  it('models the actual range and both practice greens with the snag behind the first', () => {
    expect(course.areas.map(a=>a.kind)).toEqual(['range','putting','chipping']);
    expect(course.areas.find(a=>a.kind==='putting')?.holes.length).toBe(2);
    expect(build(course).children.length).toBeGreaterThan(1);
  });
});
