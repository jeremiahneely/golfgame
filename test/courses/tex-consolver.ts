import { expect } from 'vitest';
import type { Facts } from '../helpers';

export default {
  'keeps what was surveyed, and shorter tees one after another': ({ data, holes }) => {
    expect(data.fairways.length).toBeGreaterThanOrEqual(15); expect(data.greens).toHaveLength(21); expect(data.bunkers.length).toBeGreaterThanOrEqual(45); expect(data.water.length).toBeGreaterThanOrEqual(6); expect(data.trees.length).toBeGreaterThan(300); expect(data.opening).toBe(9);
    for (const h of holes) { const long = h.tees.map((t) => h.length(t.id)); expect(long, `hole ${h.number}`).toEqual([...long].sort((a, b) => b - a)); }
  },
} satisfies Facts;
