import { describe, expect, it } from 'vitest';
import { loadCourse } from './helpers';
import { walkingOnly } from '../src/course/walking';

const courses = [
  ['st-andrews-new', 18, 71, 3],
  ['st-andrews-jubilee', 18, 72, 3],
  ['st-andrews-eden', 18, 70, 3],
  ['st-andrews-strathtyrum', 18, 69, 3],
  ['st-andrews-balgove', 9, 30, 1],
  ['st-andrews-castle', 18, 71, 4],
  ['st-andrews-craigtoun', 18, 71, 4],
] as const;

describe('the complete St Andrews resort', () => {
  it.each(courses)('%s has the proper routing, playable tees and cups', (id, holes, par, tees) => {
    const c = loadCourse(id);
    expect(c.holes.length).toBe(holes);
    expect(c.holes.reduce((sum, h) => sum + h.par, 0)).toBe(par);
    for (const h of c.holes) {
      expect(h.tees.length).toBe(tees);
      for (const p of h.tees) { expect(c.outOfBounds(p.x, p.z)).toBe(false); expect(c.surface(p.x, p.z)).toBe('tee'); }
      for (const p of h.pins) { expect(c.outOfBounds(p.x, p.z)).toBe(false); expect(c.surface(p.x, p.z)).toBe('green'); }
    }
    expect(c.links).toBe(id !== 'st-andrews-craigtoun');
    expect(walkingOnly(id)).toBe(id !== 'st-andrews-craigtoun');
    expect(c.bars.length).toBeGreaterThan(0);
    expect(c.areas.map(a => a.kind)).toEqual(['range', 'putting', 'chipping']);
  }, 30000);
});
