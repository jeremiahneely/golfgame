import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Course } from '../src/course/course';
import { TREE_SPECS } from '../src/course/treeSpecs';
import { canopy } from '../src/render/ground';

const N = 81, spec = TREE_SPECS.findIndex((s) => s.id === 'elm-a');
const course = (trees: { x: number; z: number }[], shrubs: [number, number, number][] = []): Course => ({
  heights: { nx: N, nz: N, cell: 1, minX: -40, minZ: -40 }, trees: trees.map((t) => ({ ...t, variant: spec, scale: 1, spread: 1, rotation: 0 })), data: { shrubs },
}) as unknown as Course;
const at = (m: Uint8Array, x: number, z: number): number => m[(z + 40) * N + x + 40];

describe('how much of the sky plants hide from the ground', () => {
  it('is most under the crown, less at its edge and nothing in the open', () => {
    const m = canopy(course([{ x: 0, z: 0 }])); expect(at(m, 0, 0)).toBeGreaterThan(60); expect(at(m, 5, 0)).toBeLessThan(at(m, 0, 0)); expect(at(m, 5, 0)).toBeGreaterThan(0); expect(at(m, 30, 0)).toBe(0);
  });
  it('adds up in a wood without running over', () => {
    const wood = Array.from({ length: 49 }, (_, i) => ({ x: (i % 7) * 3 - 9, z: Math.floor(i / 7) * 3 - 9 })), m = canopy(course(wood));
    expect(at(m, 0, 0)).toBeGreaterThan(at(canopy(course([{ x: 0, z: 0 }])), 0, 0)); expect(at(m, 0, 0)).toBeGreaterThan(200);
  });
  it('sets a bush on the ground, and copes with one at the edge of the survey', () => {
    const m = canopy(course([], [[10, 10, 0.8], [-40, -40, 2]])); expect(at(m, 10, 10)).toBeGreaterThan(150); expect(at(m, 14, 10)).toBe(0); expect(m[0]).toBeGreaterThan(150);
  });
});
it('cuts the leaves out of the pictures of trees, where Three ignores a mask', () => {
  const code = readFileSync(new URL('../src/render/gpu/trees.ts', import.meta.url), 'utf8'), paint = code.slice(code.indexOf('const paint ='), code.indexOf('const done:'));
  expect(paint).toContain('Discard('); expect(paint).not.toContain('maskNode =');
});
