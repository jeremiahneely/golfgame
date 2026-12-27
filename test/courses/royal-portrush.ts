import { expect } from 'vitest';
import type { Facts } from '../helpers';

// White and Red yardages from the club's Dunluce Links hole guide.
const white = [382, 536, 145, 455, 379, 185, 552, 410, 418, 363, 472, 499, 165, 386, 370, 202, 360, 426];
const red = [329, 515, 129, 412, 335, 157, 466, 314, 409, 328, 428, 451, 141, 366, 362, 167, 353, 377];

export default {
  'matches the club yardages from the White and Red tees': (course) => {
    for (const [i, hole] of course.holes.entries()) {
      for (const [set, yards] of [[1, white[i]], [2, red[i]]]) {
        const tee = hole.tees[set];
        const actual = Math.round(hole.length(tee.id) / 0.9144);
        expect(Math.abs(actual - yards), `hole ${i + 1}, ${tee.name}: ${actual} yards vs ${yards}`).toBeLessThanOrEqual(20);
      }
    }
  },
} satisfies Facts;
