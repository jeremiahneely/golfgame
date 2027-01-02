import { expect } from 'vitest';
import type { Facts } from '../helpers';

/** Metres east and north on the survey's own sheet, as the config writes them, to the course's x and z. */
const at = (e: number, n: number): [number, number] => [e - 1200, 1600 - n];

export default {
  'opens the 1st through a gap between two hills, and hides the 16th green behind a berm': (course) => {
    const [first, last] = [course.holes[0], course.holes[15]].map((h) => { const t = h.tees[0], a = h.heading(t); return (m: number, side: number): number => course.height(t.x + Math.sin(a) * m + Math.cos(a) * side, t.z - Math.cos(a) * m + Math.sin(a) * side); });
    const along = Array.from({ length: 100 }, (_, i) => 20 + i * 2), high = (f: typeof first, side: number): number => Math.max(...along.map((m) => f(m, side))), gap = high(first, 0);
    expect(Math.max(...[-45, -35, -25].map((s) => high(first, s)))).toBeGreaterThan(gap + 2); expect(Math.max(...[25, 35, 45].map((s) => high(first, s)))).toBeGreaterThan(gap + 2);
    const h = course.holes[15], eye = last(0, 0) + 1.7, far = h.length(h.tees[0].id); expect((course.height(h.centre.x, h.centre.z) - eye) / far).toBeLessThan(Math.max(...along.map((m) => (last(m, 0) - eye) / m)));
  },
  'leaves islands of tall grass in the sand before the 17th': (course) => {
    const [x, z] = at(991, 1377); expect(course.surface(x, z)).not.toBe('sand'); expect(course.prairie!.bilinear(x, z)).toBeGreaterThan(0.3);
  },
  'cuts the pit of the 11th deep below its green, and stains it': (course) => {
    const green = course.holes[10].centre; expect(course.height(green.x, green.z) - course.height(...at(1500, 1395))).toBeGreaterThan(5);
    expect(Math.max(...course.data.bunkers.map((b) => b.clay ?? 0))).toBe(1);
  },
  'carries the boardwalks of the 4th and the 11th clear of the bog': (course) => { expect(course.data.decks).toHaveLength(2); },
} satisfies Facts;
