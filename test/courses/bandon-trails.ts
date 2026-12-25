import { expect } from 'vitest';
import type { Facts } from '../helpers';

export default {
  'retains the measured inland ridge and forest corridors': (course) => {
    const drop = (n:number) => {const h = course.holes[n - 1], tee=h.tee('black'); return course.height(tee.x,tee.z)-course.height(h.centre.x,h.centre.z);};
    expect(drop(14)).toBeGreaterThan(20);
    expect(drop(16)).toBeLessThan(0);
    expect(course.dunes).toBe(true);
    expect(course.data.trees.length).toBeGreaterThan(3000);
    expect(course.data.water.length).toBeGreaterThan(2);
  },
} satisfies Facts;
