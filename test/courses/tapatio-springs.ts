import { expect } from 'vitest';
import { straight, type Facts } from '../helpers';

export default {
  'keeps what was surveyed': ({ data }) => { expect(data.greens.length).toBeGreaterThanOrEqual(20); expect(data.trees.length).toBeGreaterThan(5800); expect(data.water.length).toBeGreaterThanOrEqual(4); },
  'keeps the creek trees on the 13th out of the fairway': ({ fields: { fairway } }) => { expect(fairway.bilinear(535, 1010)).toBeLessThan(0); expect(fairway.bilinear(577, 1015)).toBeGreaterThan(0); expect(fairway.bilinear(430, 1043)).toBeGreaterThan(0); },
  // The back tees once started behind an oak grove, and a perfect drive went 25 m. The 9th is left out: its gold tee is behind a real oak.
  'leaves a straight drive clear': (course) => { expect(straight(course, 300, [0], [1])).toEqual([]); expect(straight(course, 45, [0], [4, 7, 12, 13, 17, 18])).toEqual([]); },
} satisfies Facts;
