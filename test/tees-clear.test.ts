import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { CourseData } from '../src/course/data';
import { signedDistance, type Point } from '../src/course/shapes';

/** Every tee of every course, not only the back ones: a tree over a forward tee went unseen for a long time. */
describe('trees by the tees', () => {
  for (const file of readdirSync('public/assets').filter((f) => f.endsWith('.json'))) {
    const d = JSON.parse(readFileSync(`public/assets/${file}`, 'utf8')) as CourseData; if (!d.holes || !d.trees) continue;
    it(`leave ${file.slice(0, -5)} clear to swing and to drive`, () => {
      const wrong: string[] = [];
      for (const h of d.holes) {
        const g = d.greens[h.green].outline, green: Point = [g.reduce((s, p) => s + p[0], 0) / g.length, g.reduce((s, p) => s + p[1], 0) / g.length];
        h.tees.forEach(([x, z], i) => {
          const far = [...h.line, green].find((p) => Math.hypot(p[0] - x, p[1] - z) > 120) ?? green, to = h.par === 3 ? green : far, l = Math.hypot(to[0] - x, to[1] - z), ux = (to[0] - x) / l, uz = (to[1] - z) / l;
          for (const [a, b, , r] of d.trees) {
            const dx = a - x, dz = b - z, ahead = dx * ux + dz * uz, aside = Math.abs(dx * uz - dz * ux);
            if (Math.hypot(dx, dz) < 3.5 || (ahead > 0 && ahead < 16 && aside < r * 0.4)) wrong.push(`hole ${h.number}, tee ${i + 1}: a tree at ${a}, ${b}`);
          }
        });
      }
      for (const t of d.tees) { const p = Float64Array.from(t.outline.flat()); for (const [a, b] of d.trees) if (signedDistance(p, a, b) > 0.5) wrong.push(`a trunk in a tee at ${a}, ${b}`); }
      expect(wrong).toEqual([]);
    });
  }
});
