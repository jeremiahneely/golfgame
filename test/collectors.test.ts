import { describe, expect, it } from 'vitest';
import { drivable, laps } from '../src/course/collecting';
import { rangeLine } from '../src/course/practice';
import { COURSES, loadCourse } from './helpers';

describe.each(COURSES)('ball collectors at %s', (id) => {
  const course = loadCourse(id), line = rangeLine(course), routes = laps(course);
  it('drive wherever there is a range, one on each side', () => { expect(routes.length).toBe(line ? 2 : 0); });
  it.runIf(line)('have a long clear route in front of the tee', () => {
    for (const r of routes) {
      expect(r.length).toBeGreaterThan(250);
      for (let s = 0; s < r.length; s += 0.5) {
        const p = r.at(s), out = (p.x - line!.x) * line!.fx + (p.z - line!.z) * line!.fz;
        expect(drivable(course, p.x, p.z, 1.6), `${s.toFixed(1)} m round`).toBe(true); expect(out).toBeGreaterThan(44); expect(out).toBeLessThan(line!.reach);
      }
    }
  });
  it.runIf(line)('never meet', () => {
    const [a, b] = routes.map((r) => Array.from({ length: Math.floor(r.length / 2) }, (_, i) => r.at(i * 2)));
    expect(Math.min(...a.map((p) => Math.min(...b.map((q) => Math.hypot(p.x - q.x, p.z - q.z)))))).toBeGreaterThan(4.5);
  });
});
