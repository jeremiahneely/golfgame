import { describe, expect, it } from 'vitest';
import { COURSES, loadCourse } from './helpers';
import { YARD } from '../src/physics/types';

describe.runIf(COURSES.includes('bandon-trails'))('Bandon Trails', () => {
  const course = loadCourse('bandon-trails'), hole = (n:number) => course.holes[n - 1];
  const card = [392,214,549,408,133,395,440,321,567,418,445,242,401,325,406,530,182,420];
  it('matches the eighteen-hole, five-tee 2026 resort card', () => {
    expect(course.holes).toHaveLength(18);
    expect(course.holes.reduce((s,h)=>s+h.par,0)).toBe(71);
    expect(course.holes.map(h=>h.index).sort((a,b)=>a-b)).toEqual(card.map((_,i)=>i+1));
    for (const [i,h] of course.holes.entries()) {
      expect(h.tees.map(t=>t.id)).toEqual(['black','green','gold','orange','royal blue']);
      expect(Math.abs(h.length('black')/YARD-card[i]), `hole ${i+1}`).toBeLessThan(18);
      for(const t of h.tees) {
        expect(course.outOfBounds(t.x,t.z), `tee ${i+1} ${t.name}`).toBe(false);
        expect(course.surface(t.x,t.z), `tee ${i+1} ${t.name}`).toBe('tee');
      }
      for(const p of h.pins) expect(course.surface(p.x,p.z),`pin ${i+1}`).toBe('green');
    }
  });
  it('retains the measured inland ridge and forest corridors', () => {
    const drop = (n:number) => {const h = hole(n), tee=h.tee('black'); return course.height(tee.x,tee.z)-course.height(h.centre.x,h.centre.z);};
    expect(drop(14)).toBeGreaterThan(20);
    expect(drop(16)).toBeLessThan(0);
    expect(course.dunes).toBe(true);
    expect(course.links).toBe(true);
    expect(course.data.trees.length).toBeGreaterThan(3000);
    expect(course.data.water.length).toBeGreaterThan(2);
  });
});
