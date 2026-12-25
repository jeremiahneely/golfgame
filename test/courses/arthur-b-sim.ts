import { expect } from 'vitest';
import type { Facts } from '../helpers';

export default {
  'keeps the Arkansas River, its sandbars and the bunkers': (course) => {
    const { bunkers, fairways, greens, trees, waste, water } = course.data;
    expect(greens).toHaveLength(19); expect(fairways.length).toBeGreaterThanOrEqual(13); expect(bunkers.length).toBeGreaterThanOrEqual(29);
    expect(trees.length).toBeGreaterThan(350); expect(water.length).toBeGreaterThan(2); expect(waste.length).toBeGreaterThan(3);
    expect(course.surface(46, 516)).toBe('water'); expect(course.data.opening).toBe(4);
  },
} satisfies Facts;
