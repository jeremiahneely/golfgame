import { expect } from 'vitest';
import { onFoot, steepness, type Facts } from '../helpers';

export default {
  'cuts five pins a green on ground that holds a ball': (course) => {
    for (const h of course.holes) { expect(new Set(h.pins.map((p) => `${p.x},${p.z}`)).size).toBe(5); for (const p of h.pins) expect(steepness(course, p), `hole ${h.number}, ${p.id}`).toBeLessThan(h.number === 6 ? 0.035 : 0.045); }
  },
  'has no prairie grass': (course) => { expect(course.prairie).toBeNull(); },
  'plays its longer holes down their fairways': (course) => { for (const h of course.holes.filter((k) => k.par > 3)) { const q = h.toward(h.tees[0], 200); expect(course.surface(q.x, q.z), `hole ${h.number}`).toBe('fairway'); } },
  'can be walked from every green to the next tee': (course) => {
    const reached = onFoot(course); for (const h of course.holes) for (const p of [...h.tees, h.centre]) expect(reached(p), `hole ${h.number}`).toBe(true);
  },
} satisfies Facts;
