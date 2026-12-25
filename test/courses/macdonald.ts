import { expect } from 'vitest';
import { Caddie } from '../../src/game/caddie';
import { judgeLie } from '../../src/physics/shot';
import { conditions, type Facts } from '../helpers';

export default {
  'keeps what was surveyed': ({ data }) => {
    expect(data.greens.length).toBeGreaterThanOrEqual(23); expect(data.bunkers.length).toBeGreaterThan(50); expect(data.water.length).toBeGreaterThanOrEqual(10); expect(data.trees.length).toBeGreaterThan(300); expect(data.decks).toHaveLength(3);
  },
  'opens a longer shot from the forward tee of the 14th': (course) => {
    course.play(14); const caddie = new Caddie(course, { ...conditions(course), windX: 0, windZ: 0 }), lie = judgeLie('tee', 0, () => 0.5), t = course.hole.tee('silver'), d = caddie.firstGuess(t, lie);
    for (const seed of [0, 1, 2, 3]) { const o = caddie.sample(d, t, lie, false, seed); expect(o.mode).toBe('rest'); expect(Math.hypot(o.end.x - t.x, o.end.z - t.z)).toBeGreaterThan(120); }
  },
} satisfies Facts;
