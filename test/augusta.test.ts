import { describe, expect, it } from 'vitest';
import { loadCourse } from './helpers';

describe('Augusta National', () => {
  it('has a level pad under every tee', () => {
    const course = loadCourse('augusta');
    for (let n = 1; n <= 18; n++) {
      course.play(n);
      // The survey is older than some back tees, and once left the 15th's climbing 2 m across its pad.
      for (const t of course.hole.tees) {
        const steep = Math.hypot(course.height(t.x + 1, t.z) - course.height(t.x - 1, t.z), course.height(t.x, t.z + 1) - course.height(t.x, t.z - 1)) / 2;
        expect(steep, `hole ${n}, ${t.id} tee`).toBeLessThan(0.025);
      }
    }
  });
});
