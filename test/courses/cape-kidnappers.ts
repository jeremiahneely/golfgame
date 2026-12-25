import { expect } from 'vitest';
import { YARD } from '../../src/physics/types';
import type { Facts } from '../helpers';

export default {
  'stands on its cliffs, over 7,000 yards long, with a hidden clubhouse': (course) => {
    const { data, holes } = course, yards = holes.reduce((sum, h) => sum + h.length('blue') / YARD, 0);
    expect(yards).toBeGreaterThan(7000); expect(yards).toBeLessThan(7350); expect(holes[14].name).toBe("Pirate's Plank");
    expect(data.sea).toBeLessThan(-125); expect(data.water.some((w) => w.sea)).toBe(true); expect(data.waste.length).toBeGreaterThan(10); expect(data.trees.length).toBeGreaterThan(500);
    expect(data.practice.range?.targets.length).toBeGreaterThanOrEqual(4); expect(data.buildings.some((b) => b.kind === 'clubhouse' && b.hidden)).toBe(true); expect(data.decks).toHaveLength(3);
  },
} satisfies Facts;
