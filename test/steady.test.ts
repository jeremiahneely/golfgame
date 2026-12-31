import { readFileSync } from 'node:fs';
import { Mesh, Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { ROUND, moves, shiftOf } from '../src/render/gpu/steady';

describe('frame blending', () => {
  it('shifts the picture by well under a pixel, and evenly about its middle', () => {
    const all = Array.from({ length: ROUND }, (_, i) => shiftOf(i)); expect(new Set(all.map(String)).size).toBe(ROUND); expect(shiftOf(ROUND)).toEqual(shiftOf(0));
    for (const k of [0, 1]) { expect(Math.max(...all.map((s) => Math.abs(s[k])))).toBeLessThan(0.5); expect(Math.abs(all.reduce((n, s) => n + s[k], 0) / ROUND)).toBeLessThan(0.06); }
  });
  it('knows what moves by itself', () => {
    const still = new Mesh(), cloth = new Mesh(), cart = new Object3D(), wheel = new Mesh(); cloth.userData.moves = true; cart.userData.dry = true; cart.add(wheel);
    expect(moves(still)).toBe(false); expect(moves(cloth)).toBe(true); expect(moves(wheel)).toBe(true); expect(moves(null)).toBe(false);
  });
  it('turns every shader\'s grain by the same number', () => {
    for (const f of ['sunlight', 'trees', 'far-grass', 'things']) expect(readFileSync(`src/render/gpu/${f}.ts`, 'utf8')).not.toContain('interleavedGradientNoise');
  });
});
