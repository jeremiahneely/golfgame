import { beforeAll, describe, expect, it } from 'vitest';
import { loadCourse } from './helpers';
import { YARD } from '../src/physics/types';

const run = !process.env.COURSE || process.env.COURSE === 'shortys';
describe.runIf(run)('Shorty’s, the 2024 nineteen-hole course', () => {
  let course: ReturnType<typeof loadCourse>;
  beforeAll(() => { course = loadCourse('shortys'); }, 120_000);
  const officialBack = [119,124,85,80,117,84,114,104,72,101,148,133,152,161,51,123,80,92,57];
  it('has the complete routing and four genuine tee sets', () => {
    expect(course.holes).toHaveLength(19);
    expect(course.holes.reduce((n,h) => n + h.par, 0)).toBe(57);
    expect(course.data.teeNames).toEqual(['Back','Middle','Front','Putting']);
    for (const h of course.holes) {
      expect(h.tees.map(t => t.id)).toEqual(['back','middle','front','putting']);
      expect(Math.abs(h.length('back')/YARD - officialBack[h.number-1])).toBeLessThan(6.1);
      for (const t of h.tees) expect(course.surface(t.x,t.z),`hole ${h.number} ${t.name}`).toBe('tee');
    }
  }, 30_000);
  it('uses one horseshoe green for holes six and eighteen and one long green for nine and thirteen', () => {
    const c = course;
    expect(c.data.holes[5].green).toBe(c.data.holes[17].green);
    expect(c.data.holes[8].green).toBe(c.data.holes[12].green);
    for (const [a,b] of [[5,17],[8,12]]) {
      expect(c.data.holes[a].at).not.toEqual(c.data.holes[b].at);
      for (const p of c.holes[a].pins) for (const q of c.holes[b].pins) {
        expect(Math.hypot(p.x-q.x,p.z-q.z)).toBeGreaterThan(4.9);
      }
    }
  }, 30_000);
});
