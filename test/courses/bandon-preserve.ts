import { expect } from 'vitest';
import type { Facts } from '../helpers';

export default {
  'keeps holes 4 and 7 on the same shared double green but with different targets': (course) => {
    const four=course.holes[3], seven=course.holes[6];
    expect(course.data.holes[3].green).toBe(course.data.holes[6].green);
    expect(Math.hypot(four.centre.x-seven.centre.x,four.centre.z-seven.centre.z)).toBeGreaterThan(20);
    expect(four.pins.every(a=>seven.pins.every(b=>Math.hypot(a.x-b.x,a.z-b.z)>4))).toBe(true);
  },
  'retains the distinct relief of the coastal dunes': (course) => {
    const drop=(i:number)=>{const h=course.holes[i-1], tee=h.tee('back');return course.height(tee.x,tee.z)-course.height(h.centre.x,h.centre.z);};
    expect(drop(5)).toBeGreaterThan(7);
    expect(drop(7)).toBeLessThan(-3);
    expect(drop(9)).toBeGreaterThan(3);
    expect(drop(13)).toBeGreaterThan(4);
    expect(course.dunes).toBe(true);
    expect(course.data.water.some(w=>w.sea)).toBe(true);
  },
} satisfies Facts;
