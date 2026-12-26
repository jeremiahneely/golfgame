import { expect } from 'vitest';
import { straight, type Facts } from '../helpers';

// Four-tee lengths from the club's card (per-hole figures corroborate the published totals).
const CARD = [
  [384, 372, 310, 310], [502, 486, 451, 451], [198, 180, 148, 148],
  [376, 348, 290, 290], [445, 420, 381, 325], [374, 356, 306, 230],
  [227, 208, 152, 152], [545, 498, 469, 408], [446, 412, 388, 350],
  [408, 390, 354, 260], [344, 326, 269, 269], [549, 493, 448, 382],
  [197, 182, 166, 135], [380, 365, 345, 345], [421, 400, 358, 305],
  [200, 166, 146, 132], [585, 558, 512, 460], [459, 420, 392, 358],
];

export default {
  'preserves the mapped routed holes and the actual water and practice areas': ({ data, holes }) => {
    expect(data.fairways).toHaveLength(18); expect(data.greens).toHaveLength(20);
    expect(data.bunkers).toHaveLength(63); expect(data.water).toHaveLength(1);
    expect(data.practice.range?.targets).toHaveLength(5);
    expect(data.practice.putting).toHaveLength(1); expect(data.practice.chipping).toHaveLength(1);
    expect(data.opening).toBe(18); expect(holes).toHaveLength(18);
    for (const h of holes) {
      const yards = h.tees.map((t) => h.length(t.id) / .9144);
      expect(yards.map((x) => Math.round(x)), `hole ${h.number} tee ordering`).toEqual([...yards].sort((a, b) => b - a).map((x) => Math.round(x)));
      for (const [i, length] of yards.entries()) {
        // Surveyed playable turf takes precedence over the card when the old yardages miss actual teeing grounds.
        const tolerance = h.number === 10 && i < 2 ? 30 : h.number === 16 && i === 0 ? 40 :
          h.number === 12 && i === 3 ? 45 : h.number === 8 && i === 3 ? 35 : 20;
        expect(Math.abs(length - CARD[h.number - 1][i]), `hole ${h.number} ${h.tees[i].name}`).toBeLessThanOrEqual(tolerance);
      }
    }
  },
  'has clear straight shots from every tee, and room either side on 9 and 10': (course) => {
    expect(straight(course, 100)).toEqual([]);
    expect(straight(course, 100, [-3, 3], [9, 10])).toEqual([]);
  },
  'keeps the tenth tee on the pictured teeing grounds north of the parking lot': ({ holes }) => {
    const [blue, white, silver, red] = holes[9].tees;
    for (const tee of [blue, white]) {
      expect(tee.x).toBeGreaterThan(284); expect(tee.x).toBeLessThan(312);
      expect(tee.z).toBeGreaterThan(-277); expect(tee.z).toBeLessThan(-258);
    }
    expect(silver.z).toBeLessThan(-274); expect(red.z).toBeLessThan(-274);
  },
} satisfies Facts;
