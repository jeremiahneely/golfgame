import { readFileSync } from 'node:fs';
import { Mesh, Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { ROUND, moves, shiftOf } from '../src/render/gpu/steady';

describe('frame blending', () => {
  it('shifts the picture by well under a pixel, and evenly about its middle', () => {
    const all = Array.from({ length: ROUND }, (_, i) => shiftOf(i)); expect(new Set(all.map(String)).size).toBe(ROUND); expect(shiftOf(ROUND)).toEqual(shiftOf(0));
    for (const k of [0, 1]) { expect(Math.max(...all.map((s) => Math.abs(s[k])))).toBeLessThan(0.5); expect(Math.abs(all.reduce((n, s) => n + s[k], 0) / ROUND)).toBeLessThan(0.06); }
  });
  it('covers a whole pixel, evenly, where the scene is smaller than the picture', () => {
    const round = Math.ceil(ROUND / 0.6 ** 2), all = Array.from({ length: round }, (_, i) => shiftOf(i, round, 1)); expect(new Set(all.map(String)).size).toBe(round);
    for (const k of [0, 1]) { const v = all.map((s) => s[k]); expect(Math.min(...v)).toBeLessThan(-0.4); expect(Math.max(...v)).toBeGreaterThan(0.4); expect(Math.abs(v.reduce((n, x) => n + x, 0) / round)).toBeLessThan(0.06); }
  });
  it('patches a method of Three that still takes what it did', () => {
    const three = readFileSync('node_modules/three/src/nodes/accessors/TextureNode.js', 'utf8');
    expect(three).toMatch(/generateSnippet\( builder, textureProperty, uvSnippet, levelSnippet, biasSnippet, depthSnippet, compareSnippet, gradSnippet, gatherSnippet/);
  });
  it('knows what moves by itself', () => {
    const still = new Mesh(), cloth = new Mesh(), cart = new Object3D(), wheel = new Mesh(); cloth.userData.moves = true; cart.userData.dry = true; cart.add(wheel);
    expect(moves(still)).toBe(false); expect(moves(cloth)).toBe(true); expect(moves(wheel)).toBe(true); expect(moves(null)).toBe(false);
  });
  it('turns every shader\'s grain by the same number', () => {
    for (const f of ['sunlight', 'trees', 'far-grass', 'things']) expect(readFileSync(`src/render/gpu/${f}.ts`, 'utf8')).not.toContain('interleavedGradientNoise');
  });
});
