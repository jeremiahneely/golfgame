import { expect } from 'vitest';
import { houses } from '../houses';
import type { Facts } from '../helpers';

export default {
  'lines its holes with houses, fences and pools': (course) => {
    const { homes = [], fences = [], pools = [] } = course.data;
    expect(homes.length).toBeGreaterThan(450); expect(fences.length).toBeGreaterThan(300); expect(pools.length).toBeGreaterThan(80);
  },
  'has sound houses, off the turf': (course) => { houses(course, 4.5); },
  'drops from the houses behind the 18th green down a cliff': (course) => {
    const { x, z } = course.holes[17].centre;
    expect(course.height(x, z + 90) - course.height(x, z + 60)).toBeGreaterThan(10);
  },
} satisfies Facts;
