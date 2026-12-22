import { describe, expect, it } from 'vitest';
import { YARD } from '../src/physics/types';
import { COURSES, loadCourse } from './helpers';

/** The championship card, in yards. */
const CARD = [375, 452, 398, 480, 570, 416, 371, 187, 352, 386, 174, 351, 465, 614, 455, 418, 495, 365];

describe.skipIf(!COURSES.includes('st-andrews'))('the Old Course', () => {
  const course = loadCourse('st-andrews'), apart = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
  it('measures close to its card', () => {
    // The 13th's furthest tee is not on the map.
    course.holes.forEach((h, i) => { if (i !== 12) expect(Math.abs(h.left(h.tees[0]) / YARD - CARD[i]), `hole ${i + 1}`).toBeLessThan(22); });
    expect(course.holes.reduce((n, h) => n + h.par, 0)).toBe(72);
  });
  it('shares seven greens between holes whose numbers add up to eighteen', () => {
    const pairs = course.data.holes.flatMap((a, i) => course.data.holes.slice(i + 1).filter((b) => b.green === a.green).map((b) => [a.number, b.number]));
    expect(pairs).toHaveLength(7); for (const [a, b] of pairs) expect(a + b).toBe(18);
  });
  it('keeps the two flags of a shared green apart, and in different colours', () => {
    for (const a of course.holes) for (const b of course.holes) {
      if (a.number >= b.number || course.data.holes[a.number - 1].green !== course.data.holes[b.number - 1].green) continue;
      for (const p of a.pins) for (const q of b.pins) expect(apart(p, q), `${a.number} and ${b.number}`).toBeGreaterThan(7.5);
      expect(a.flag).not.toBe(b.flag);
    }
    for (const h of course.holes) for (const p of h.pins) expect(course.surface(p.x, p.z), `hole ${h.number}`).toBe('green');
  });
  it('walls its bunkers steeply around a level floor', () => {
    let steep = 0, count = 0; const g = { x: 0, y: 0, z: 0 };
    for (const b of course.data.bunkers) {
      const x = b.outline.reduce((n, p) => n + p[0], 0) / b.outline.length, z = b.outline.reduce((n, p) => n + p[1], 0) / b.outline.length;
      if (course.surface(x, z) !== 'sand') continue;
      count++; let most = 0;
      for (const [px, pz] of b.outline) for (const k of [0.8, 0.9, 1]) { course.gradient(x + (px - x) * k, z + (pz - z) * k, g); most = Math.max(most, Math.hypot(g.x, g.z)); }
      if (most > 0.7) steep++;
    }
    expect(count).toBeGreaterThan(200); expect(steep / count).toBeGreaterThan(0.6);
  });
  it('puts the Road Hole beside a road and a wall that a ball can reach but not pass', () => {
    course.play(17); expect(course.pins[1].note).toMatch(/Sand/);
    const c = course.hole.centre, walls = course.data.buildings.filter((b) => b.kind === 'wall').flatMap((b) => b.outline);
    expect(Math.min(...walls.map(([x, z]) => apart({ x, z }, c)))).toBeLessThan(40);
    let road = false; for (let a = 0; a < 6.3; a += 0.05) for (let r = 8; r < 32; r += 1) road ||= course.surface(c.x + Math.cos(a) * r, c.z + Math.sin(a) * r) === 'path';
    expect(road).toBe(true);
  });
});
