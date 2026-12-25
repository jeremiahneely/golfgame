import { expect } from 'vitest';
import type { Facts } from '../helpers';

export default {
  'shares seven greens between holes whose numbers add up to eighteen': (course) => {
    const pairs = course.data.holes.flatMap((a, i) => course.data.holes.slice(i + 1).filter((b) => b.green === a.green).map((b) => [a.number, b.number]));
    expect(pairs).toHaveLength(7); for (const [a, b] of pairs) expect(a + b).toBe(18);
  },
  'keeps the two flags of a shared green apart, and in different colours': (course) => {
    const apart = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
    for (const a of course.holes) for (const b of course.holes) {
      if (a.number >= b.number || course.data.holes[a.number - 1].green !== course.data.holes[b.number - 1].green) continue;
      for (const p of a.pins) for (const q of b.pins) expect(apart(p, q), `${a.number} and ${b.number}`).toBeGreaterThan(7.5);
      expect(a.flag).not.toBe(b.flag);
    }
  },
  'walls its bunkers steeply around a level floor': (course) => {
    let steep = 0, count = 0; const g = { x: 0, y: 0, z: 0 };
    for (const b of course.data.bunkers) {
      const x = b.outline.reduce((n, p) => n + p[0], 0) / b.outline.length, z = b.outline.reduce((n, p) => n + p[1], 0) / b.outline.length;
      if (course.surface(x, z) !== 'sand') continue;
      count++; let most = 0;
      for (const [px, pz] of b.outline) for (const k of [0.8, 0.9, 1]) { course.gradient(x + (px - x) * k, z + (pz - z) * k, g); most = Math.max(most, Math.hypot(g.x, g.z)); }
      if (most > 0.7) steep++;
    }
    expect(count).toBeGreaterThan(200); expect(steep / count).toBeGreaterThan(0.6);
  },
  'puts the Road Hole beside a road and a wall that a ball can reach but not pass': (course) => {
    const apart = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
    course.play(17); expect(course.pins[1].note).toMatch(/Sand/);
    const c = course.hole.centre, walls = course.data.buildings.filter((b) => b.kind === 'wall').flatMap((b) => b.outline);
    expect(Math.min(...walls.map(([x, z]) => apart({ x, z }, c)))).toBeLessThan(40);
    let road = false; for (let a = 0; a < 6.3; a += 0.05) for (let r = 8; r < 32; r += 1) road ||= course.surface(c.x + Math.cos(a) * r, c.z + Math.sin(a) * r) === 'path';
    expect(road).toBe(true);
  },
} satisfies Facts;
