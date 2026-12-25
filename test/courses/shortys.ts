import { expect } from 'vitest';
import type { Facts } from '../helpers';

export default {
  'uses one horseshoe green for holes six and eighteen and one long green for nine and thirteen': (course) => {
    expect(course.data.holes[5].green).toBe(course.data.holes[17].green);
    expect(course.data.holes[8].green).toBe(course.data.holes[12].green);
    for (const [a,b] of [[5,17],[8,12]]) {
      expect(course.data.holes[a].at).not.toEqual(course.data.holes[b].at);
      for (const p of course.holes[a].pins) for (const q of course.holes[b].pins) {
        expect(Math.hypot(p.x-q.x,p.z-q.z)).toBeGreaterThan(4.9);
      }
    }
  },
} satisfies Facts;
