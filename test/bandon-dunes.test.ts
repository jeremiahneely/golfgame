import { describe, expect, it } from 'vitest';
import menu from '../src/menu/menu-data.json';
import { COURSES, loadCourse } from './helpers';

describe.runIf(COURSES.includes('bandon-dunes'))('Bandon Dunes', () => {
  const course = loadCourse('bandon-dunes'), at = (n: number) => course.holes[n - 1];

  it('has all 18 holes near the lengths on the card', () => {
    const card = [398, 220, 563, 443, 445, 217, 411, 385, 585, 380, 452, 238, 553, 390, 206, 363, 405, 558];
    card.forEach((yards, i) => expect(Math.abs(menu.courses['bandon-dunes'].holes[i].yards[0] - yards), `hole ${i + 1}`).toBeLessThan(20));
    expect(course.holes.map((h) => h.index).sort((a, b) => a - b)).toEqual(card.map((_, i) => i + 1));
  });

  it('looks like a links but rolls like any other course', () => {
    expect(course.dunes).toBe(true); expect(course.links).toBe(false);
    const found = new Set<string>();
    for (let x = -700; x <= 500; x += 5) for (let z = -760; z <= 640; z += 5) found.add(course.surface(x, z));
    for (const s of ['waste', 'water', 'fairway', 'green', 'prairie', 'sand']) expect(found, s).toContain(s);
  });

  it('puts the 16th green on the bluff, with the beach and then the sea below it', () => {
    const g = at(16).centre, sea = course.data.sea!;
    expect(course.height(g.x, g.z) - sea).toBeGreaterThan(18);
    const west = Array.from({ length: 260 }, (_, i) => course.surface(g.x - i, g.z));
    const beach = west.indexOf('waste'), wet = west.indexOf('water');
    expect(beach).toBeGreaterThan(0); expect(wet).toBeGreaterThan(beach);
    expect(course.waterLevel(g.x - 255, g.z)).toBeCloseTo(sea, 1);
  });

  it('keeps every fairway in bounds and clear of gorse', () => {
    for (const h of course.holes) for (const p of [...course.data.holes[h.number - 1].line.map(([x, z]) => ({ x, z })), h.centre]) { expect(course.outOfBounds(p.x, p.z)).toBe(false); expect(course.surface(p.x, p.z), `hole ${h.number}`).not.toBe('prairie'); }
  });

  it('leaves room over every tee to start the ball', () => {
    for (const h of course.holes) for (const t of h.tees) {
      const a = h.heading(t), fx = Math.sin(a), fz = -Math.cos(a);
      for (let s = 2; s <= 25; s++) { const x = t.x + fx * s, z = t.z + fz * s, y = course.height(t.x, t.z) + s * 0.33;
        for (const c of course.treesNear(x, z)) if (Math.hypot(c.x - x, c.z - z) < c.trunkRadius + 0.3) expect(y, `hole ${h.number}, ${s} m out`).toBeGreaterThan(c.base + c.canopyTop); }
    }
  });
});
