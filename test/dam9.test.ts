import { describe, expect, it } from 'vitest';
import { YARD } from '../src/physics/types';
import { loadCourse } from './helpers';

const course = loadCourse();
/** Back-tee yardages on the club's scorecard. */
const CARD = [388, 388, 548, 175, 381, 183, 420, 402, 513];

describe('Dam 9', () => {
  it('has nine holes and a par of 36', () => {
    expect(course.holes.map((h) => h.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(course.holes.reduce((n, h) => n + h.par, 0)).toBe(36);
    expect(course.holes.map((h) => h.index).sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });
  it.each(course.holes.map((h) => [h.number, h] as const))('hole %i starts and ends where it should', (n, h) => {
    const yards = h.length('back') / YARD;
    expect(yards / CARD[n - 1]).toBeGreaterThan(0.82); expect(yards / CARD[n - 1]).toBeLessThan(1.05);
    expect(h.length('middle')).toBeLessThan(h.length('back')); expect(h.length('front')).toBeLessThan(h.length('middle'));
    for (const t of h.tees) { expect(course.surface(t.x, t.z), t.id).toBe('tee'); expect(course.outOfBounds(t.x, t.z)).toBe(false); }
    expect(course.surface(h.centre.x, h.centre.z)).toBe('green');
  });
  it.each(course.holes.map((h) => [h.number, h] as const))('hole %i has four pins on ground that holds a ball', (_n, h) => {
    const g = { x: 0, y: 0, z: 0 };
    for (const p of h.pins) {
      expect(course.surface(p.x, p.z)).toBe('green');
      course.gradient(p.x, p.z, g);
      expect(Math.hypot(g.x, g.z), p.id).toBeLessThan(0.045);
    }
    expect(new Set(h.pins.map((p) => `${p.x},${p.z}`)).size).toBe(4);
  });
  it('plays its longer holes down their fairways', () => {
    for (const h of course.holes.filter((k) => k.par > 3)) {
      const q = h.toward(h.tees[0], 200);
      expect(course.surface(q.x, q.z), `hole ${h.number}`).toBe('fairway');
    }
  });
});
