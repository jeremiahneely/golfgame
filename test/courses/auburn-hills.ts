import { expect } from 'vitest';
import type { Facts } from '../helpers';

export default {
  'keeps the wetlands, the houses, three cart bridges and the tunnel beneath 135th Street': ({ data }) => {
    expect(data.water.length).toBeGreaterThanOrEqual(15); expect(data.bunkers.length).toBeGreaterThanOrEqual(45); expect(data.buildings.length).toBeGreaterThan(100); expect(data.trees.length).toBeGreaterThan(200);
    expect(data.decks.filter((d) => d.kind === 'cart')).toHaveLength(3); expect(data.decks.some((d) => d.kind === 'road' && d.passage)).toBe(true);
  },
} satisfies Facts;
