import { expect } from 'vitest';
import type { Facts } from '../helpers';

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
      for (const [i, length] of yards.entries()) expect(Math.abs(length - CARD[h.number - 1][i]), `hole ${h.number} ${h.tees[i].name}`).toBeLessThanOrEqual(20);
    }
  },
} satisfies Facts;
