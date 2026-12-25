import { expect } from 'vitest';
import type { Facts } from '../helpers';

export default {
  'starts and ends each nine by the clubhouse, in daylight': (course) => {
    expect(course.data.look?.night).toBeFalsy();
    const house = { x: -205, z: 16 }; for (const p of [course.holes[0].tees[0], course.holes[9].tees[0], course.holes[8].centre, course.holes[17].centre]) expect(Math.hypot(p.x - house.x, p.z - house.z)).toBeLessThan(260);
  },
} satisfies Facts;
