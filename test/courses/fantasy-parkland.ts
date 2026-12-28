import { expect } from 'vitest';
import type { Facts } from '../helpers';

export default {
  'keeps the bunker in the middle of Riviera\'s 6th green and the grass rows of the Church Pews': (course) => {
    const inside = (o: readonly (readonly [number, number])[], x: number, z: number): boolean => { let odd = false; for (let i = 0, j = o.length - 1; i < o.length; j = i++) { const [a, b] = o[i], [c, d] = o[j]; if (b > z !== d > z && x < ((c - a) * (z - b)) / (d - b) + a) odd = !odd; } return odd; };
    const green = course.data.greens[course.data.holes[6].green].outline, centre = (o: readonly (readonly [number, number])[]) => [o.reduce((s, p) => s + p[0], 0) / o.length, o.reduce((s, p) => s + p[1], 0) / o.length];
    expect(course.data.bunkers.filter((b) => { const [x, z] = centre(b.outline); return inside(green, x, z); })).toHaveLength(1);
    const h = course.data.holes[4], [tx, tz] = h.tees[0], pews = course.data.bunkers.filter((b) => b.outline.length > 120 && Math.hypot(b.outline[0][0] - tx, b.outline[0][1] - tz) < 330); expect(pews.length).toBeGreaterThan(0);
  },
  'puts the sea beside the first holes and the 10th green, and none beside the last': (course) => {
    const sea = (n: number): number => { const g = course.holes[n - 1].centre; let near = 400; for (let a = 0; a < 6.28; a += 0.13) for (let r = 10; r < near; r += 5) if (course.ground(g.x + r * Math.cos(a), g.z + r * Math.sin(a)) < course.data.sea! - 0.5) near = r; return near; };
    for (const n of [1, 10]) expect(sea(n), `hole ${n}`).toBeLessThan(140); expect(sea(18)).toBeGreaterThan(300);
  },
  'stands Winged Foot\'s clubhouse behind the last green': (course) => {
    const g = course.holes[17].centre, near = Math.min(...course.data.buildings.slice(0, 7).flatMap((b) => b.outline.map(([x, z]) => Math.hypot(x - g.x, z - g.z)))); expect(near).toBeGreaterThan(20); expect(near).toBeLessThan(90);
  },
} satisfies Facts;
