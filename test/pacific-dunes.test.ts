import { describe, expect, it } from 'vitest';
import { COURSES, loadCourse } from './helpers';
import { YARD } from '../src/physics/types';

describe.runIf(COURSES.includes('pacific-dunes'))('Pacific Dunes', () => {
  const course = loadCourse('pacific-dunes'), at = (n: number) => course.holes[n - 1];
  const card = [370,368,499,463,199,316,464,400,406,206,148,529,444,145,539,338,208,591];
  const pars = [4,4,5,4,3,4,4,4,4,3,3,5,4,3,5,4,3,5];

  it('recreates the full 18-hole par 71 routing from the official card', () => {
    expect(course.holes.map(h => h.par)).toEqual(pars);
    expect(course.holes.reduce((sum, h) => sum + h.par, 0)).toBe(71);
    expect(course.holes.map(h => h.index).sort((a, b) => a - b)).toEqual(card.map((_, i) => i + 1));
    for (const h of course.holes) {
      expect(h.tees.map(t => t.name)).toEqual(['Black','Green','Gold','Orange','Royal Blue']);
      expect(Math.abs(h.length('black') / YARD - card[h.number - 1]), `hole ${h.number}`).toBeLessThan(20);
      expect(h.length('royal blue')).toBeLessThan(h.length('black'));
    }
  });
  it('seats all tee sets and pins on their proper surfaces', () => {
    for (const h of course.holes) {
      for (const t of h.tees) {
        expect(course.outOfBounds(t.x,t.z), `hole ${h.number}: ${t.name}`).toBe(false);
        expect(course.surface(t.x,t.z), `hole ${h.number}: ${t.name}`).toBe('tee');
      }
      for (const p of h.pins) expect(course.surface(p.x,p.z), `hole ${h.number}: ${p.name}`).toBe('green');
    }
  });
  it('keeps the 4th and 13th on the measured coast and rolls as a links', () => {
    expect(course.links).toBe(true);
    expect(course.dunes).toBe(true);
    expect(course.data.water.some(w => w.sea)).toBe(true);
    const sea = course.data.sea!;
    for (const n of [4,13]) {
      const p=at(n).centre;
      expect(course.height(p.x,p.z)-sea).toBeGreaterThan(15);
      expect(Array.from({length:650},(_,i)=>course.surface(p.x-i,p.z))).toContain('water');
    }
  });
  it('distinguishes natural sand, long fescue and raked bunkers', () => {
    const found=new Set<string>();
    for (let x=-650;x<420;x+=7) for(let z=-750;z<750;z+=7) found.add(course.surface(x,z));
    for (const s of ['waste','water','prairie','sand','green','fairway']) expect(found,s).toContain(s);
    expect(course.data.shrubs?.length ?? 0).toBeGreaterThan(100);
  });
  it('includes the resort range and multiple real practice greens', () => {
    expect(course.areas.map(a=>a.kind)).toEqual(['range','putting','chipping']);
    expect(course.areas.find(a=>a.kind==='putting')?.holes.length).toBeGreaterThan(1);
  });
});
