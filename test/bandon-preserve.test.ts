import { describe, expect, it } from 'vitest';
import { loadCourse } from './helpers';
import { YARD } from '../src/physics/types';

const course = loadCourse('bandon-preserve');
const card = [134,150,87,118,142,131,147,63,134,120,142,132,109];
describe('Bandon Preserve', () => {
  it('has the real 13-hole par-39 route with back and front tees', () => {
    expect(course.holes).toHaveLength(13);
    expect(course.holes.reduce((sum,h)=>sum+h.par,0)).toBe(39);
    for (const [i,h] of course.holes.entries()) {
      expect(h.par).toBe(3);
      expect(h.tees.map(t=>t.id)).toEqual(['back','front']);
      expect(Math.abs(h.length('back')/YARD-card[i]), `hole ${i+1}`).toBeLessThan(18);
      expect(h.length('front')).toBeLessThan(h.length('back'));
      for (const t of h.tees) expect(course.surface(t.x,t.z), `tee ${i+1} ${t.id}`).toBe('tee');
      for (const p of h.pins) expect(course.surface(p.x,p.z), `pin ${i+1}`).toBe('green');
    }
  });
  it('keeps holes 4 and 7 on the same shared double green but with different targets', () => {
    const four=course.holes[3], seven=course.holes[6];
    expect(course.data.holes[3].green).toBe(course.data.holes[6].green);
    expect(Math.hypot(four.centre.x-seven.centre.x,four.centre.z-seven.centre.z)).toBeGreaterThan(20);
    expect(four.pins.every(a=>seven.pins.every(b=>Math.hypot(a.x-b.x,a.z-b.z)>4))).toBe(true);
  });
  it('retains the distinct relief of the coastal dunes', () => {
    const drop=(i:number)=>{const h=course.holes[i-1], tee=h.tee('back');return course.height(tee.x,tee.z)-course.height(h.centre.x,h.centre.z);};
    expect(drop(5)).toBeGreaterThan(7);
    expect(drop(7)).toBeLessThan(-3);
    expect(drop(9)).toBeGreaterThan(3);
    expect(drop(13)).toBeGreaterThan(4);
    expect(course.links).toBe(true);
    expect(course.dunes).toBe(true);
    expect(course.data.water.some(w=>w.sea)).toBe(true);
  });
});
