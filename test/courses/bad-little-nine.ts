import { expect } from 'vitest';
import { TREE_SPECS } from '../../src/course/treeSpecs';
import { YARD } from '../../src/physics/types';
import type { Facts } from '../helpers';

const polygonArea = (outline: readonly (readonly [number, number])[]) => Math.abs(outline.reduce((s, p, i) => {
  const q = outline[(i + 1) % outline.length]; return s + p[0] * q[1] - p[1] * q[0];
}, 0)) / 2;

export default {
  'is a compact course': (course) => {
    const yards = course.holes.reduce((n, h) => n + h.length('white') / YARD, 0);
    expect(yards).toBeGreaterThan(900); expect(yards).toBeLessThan(1080);
  },
  'keeps Grey Dog at the club’s reported 999 square feet': (course) => {
    const areas=course.holes.map(h=>polygonArea(h.outline));
    expect(areas[8]/0.092903).toBeCloseTo(999, -1);
    expect(areas[8]).toBeLessThan(areas[3]/9);
  },
  'keeps the earth knobs on Shotgun distinct from the putting surface': (course) => {
    expect(course.holes[4].name).toBe('Shotgun');
    const m = {x:-60.7,z:-152.4};
    expect(course.surface(m.x,m.z)).not.toBe('green'); expect(course.surface(m.x,m.z)).not.toBe('sand');
  },
  'retains Stinger’s trench hazards and native cactus silhouettes': (course) => {
    expect(course.holes[5].name).toBe('Stinger');
    expect(course.data.bunkers.length).toBeGreaterThan(90);
    expect(course.trees.some(t=>TREE_SPECS[t.variant].id.startsWith('saguaro'))).toBe(true);
  },
} satisfies Facts;
