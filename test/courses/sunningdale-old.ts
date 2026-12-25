import { expect } from 'vitest';
import type { Facts } from '../helpers';

export default {
  'keeps what was surveyed, and the great oak by the clubhouse': ({ data }) => {
    expect(data.trees.length).toBeGreaterThan(1500); expect(data.bunkers.length).toBeGreaterThan(80); expect(data.water.length).toBeGreaterThanOrEqual(1); expect(data.practice.range?.targets).toHaveLength(3);
    expect(data.buildings.some((b) => b.kind === 'clubhouse')).toBe(true); expect(data.trees.some(([x, z, h]) => Math.hypot(x - 359.5, z + 364.5) < 1 && h > 20)).toBe(true);
  },
} satisfies Facts;
