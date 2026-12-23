import { describe, expect, it } from 'vitest';
import { loadCourse } from './helpers';
import { YARD } from '../src/physics/types';
import { TREE_SPECS } from '../src/course/treeSpecs';

const course = loadCourse('bad-little-nine');
const polygonArea = (outline: readonly (readonly [number, number])[]) => Math.abs(outline.reduce((s, p, i) => {
  const q = outline[(i + 1) % outline.length]; return s + p[0] * q[1] - p[1] * q[0];
}, 0)) / 2;
describe('Scottsdale National, the Bad Little Nine', () => {
  it('preserves the real routing and compact all-par-three course', () => {
    expect(course.holes).toHaveLength(9); expect(course.holes.every(h => h.par === 3)).toBe(true);
    expect(course.holes.reduce((n,h)=> n+h.length('white')/YARD,0)).toBeGreaterThan(900);
    expect(course.holes.reduce((n,h)=> n+h.length('white')/YARD,0)).toBeLessThan(1080);
    expect(course.holes.map(h=>h.number)).toEqual([1,2,3,4,5,6,7,8,9]);
    for(const h of course.holes) {
      expect(course.surface(h.tees[0].x,h.tees[0].z), String(h.number)).toBe('tee');
      for(const p of h.pins) expect(course.surface(p.x,p.z), String(h.number)).toBe('green');
    }
  });
  it('keeps Grey Dog at the club’s reported 999 square feet', () => {
    const areas=course.holes.map(h=>polygonArea(h.outline));
    expect(areas[8]/0.092903).toBeCloseTo(999, -1);
    expect(areas[8]).toBeLessThan(areas[3]/9);
  });
  it('keeps the earth knobs on Shotgun distinct from the putting surface', () => {
    expect(course.holes[4].name).toBe('Shotgun');
    const m = {x:-60.7,z:-152.4};
    expect(course.surface(m.x,m.z)).not.toBe('green'); expect(course.surface(m.x,m.z)).not.toBe('sand');
  });
  it('retains Stinger’s trench hazards and native cactus silhouettes', () => {
    expect(course.holes[5].name).toBe('Stinger');
    expect(course.data.bunkers.length).toBeGreaterThan(90);
    expect(course.trees.some(t=>TREE_SPECS[t.variant].id.startsWith('saguaro'))).toBe(true);
  });
});
