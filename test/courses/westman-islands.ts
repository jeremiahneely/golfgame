import { expect } from 'vitest';
import type { Facts } from '../helpers';

export default {
  'has no trees, a sea lagoon and dry basalt before the 17th green': (course) => {
    const { tees: [t], centre: p, name } = course.holes[16]; expect(name).toBe('Mormónapollur'); expect(course.data.greens).toHaveLength(20); expect(course.data.trees).toHaveLength(0);
    expect(course.fields.water.bilinear((t.x + p.x) / 2, (t.z + p.z) / 2)).toBeLessThan(0.25); expect(course.surface(350, 560)).toBe('water'); expect(course.data.water.some((w) => w.sea)).toBe(true);
  },
} satisfies Facts;
