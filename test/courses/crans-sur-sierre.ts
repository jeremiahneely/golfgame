import { expect } from 'vitest';
import { straight, type Facts } from '../helpers';

export default {
  'lies in the Alps, with Le Sporting by the 18th': ({ bars, data }) => {
    expect(data.elevation).toBeGreaterThan(1400); expect(data.elevation).toBeLessThan(1600); expect(data.trees.length).toBeGreaterThan(200); expect(data.greens.length).toBeGreaterThanOrEqual(21);
    expect(bars.map((b) => b.name)).toContain('Le Sporting');
  },
  'leaves a straight drive clear': (course) => { expect(straight(course, 45)).toEqual([]); },
} satisfies Facts;
