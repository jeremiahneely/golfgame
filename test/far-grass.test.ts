import { Texture, type InstancedMesh } from 'three';
import { describe, expect, it } from 'vitest';
import { crown, Gorse } from '../src/render/gorse';
import { BLADES_END, PICTURE, card, handover, lastBlade, tussocks } from '../src/render/gpu/far-grass';
import { engine } from '../src/render/port';
import { rng } from '../src/physics/types';
import { loadCourse } from './helpers';

describe('far grass', () => {
  // Pixels that a metre spans a metre away, for a picture so high and an angle so wide.
  const span = (high: number, fov: number) => high / (2 * Math.tan((fov * Math.PI) / 360));
  it('never stands within fifty metres, and takes over where grass is a few pixels high', () => {
    for (const reach of [22, 36, 55]) for (const high of [390, 663, 900, 1440, 2880]) for (const fov of [12, 30, 42, 60, 78]) {
      const at = handover(span(high, fov), reach * 2.9); expect(at).toBeGreaterThan(50); expect(lastBlade(at)).toBeLessThanOrEqual(BLADES_END); expect(lastBlade(at)).toBeLessThanOrEqual(reach * 2.9 + 1e-6);
    }
    expect(handover(span(900, 42), 160)).toBeGreaterThan(handover(span(663, 42), 160));
  });
  it('draws ragged tussocks that let light through at the top and none of whose edges is cut off', () => {
    const p = tussocks(), { wide, high, kinds } = PICTURE, alpha = (x: number, y: number) => p[(y * wide + x) * 4 + 3], share = (y: number) => { let n = 0; for (let x = 0; x < wide; x++) n += alpha(x, y) / 255; return n / wide; };
    expect(p).toEqual(tussocks()); expect(share(8)).toBeGreaterThan(0.4); expect(share(high * 0.4 | 0)).toBeGreaterThan(share(high * 0.75 | 0)); expect(share(high - 1)).toBe(0);
    for (let k = 0; k < kinds; k++) for (let y = 0; y < high; y++) expect(alpha((k * wide) / kinds, y)).toBe(0);
  });
  it('stands on two triangles a piece', () => { expect(card(1).index!.count).toBe(6); expect(card(2).index!.count).toBe(12); });
});

describe('far gorse', () => {
  it('changes nothing close by in WebGPU, and nothing at all in WebGL', () => {
    const course = loadCourse('bandon-dunes'), [x, z] = course.data.shrubs![0], was = engine.gpu, built = (gpu: boolean) => { engine.gpu = gpu; const g = new Gorse(course, new Texture()); g.update({ x, z }, 67); return g.group.children as InstancedMesh[]; };
    try {
      const gl = built(false), gpu = built(true); expect(gl).toHaveLength(3); expect(gpu).toHaveLength(4);
      for (const k of [0, 1]) for (const a of ['position', 'normal', 'uv', 'ao']) expect(gpu[k].geometry.attributes[a].array).toEqual(gl[k].geometry.attributes[a].array);
      expect(gpu[0].count).toBe(gl[0].count); expect(gpu[0].instanceMatrix.array).toEqual(gl[0].instanceMatrix.array);
      // The middle shape holds on a little longer, and no bush is lost or drawn twice.
      expect(gpu[1].count).toBeGreaterThanOrEqual(gl[1].count); expect(gpu[1].instanceMatrix.array.slice(0, gl[1].count * 16 - 16)).toEqual(gl[1].instanceMatrix.array.slice(0, gl[1].count * 16 - 16));
      expect(gpu.slice(1).reduce((n, m) => n + m.count, 0)).toBe(gl.slice(1).reduce((n, m) => n + m.count, 0));
    } finally { engine.gpu = was; }
  });
  it('is uneven, within the measure of a mound, and light', () => {
    for (const [sides, sprays, most] of [[5, 2, 60], [3, 1, 36]]) {
      const g = crown(rng(5), sides, sprays), p = g.attributes.position; expect(g.index!.count / 3).toBeLessThanOrEqual(most);
      for (let i = 0; i < p.count; i++) { expect(Math.hypot(p.getX(i), p.getZ(i))).toBeLessThan(0.85); expect(p.getY(i)).toBeLessThan(0.75); }
      for (const v of g.index!.array) expect(v).toBeLessThan(p.count);
    }
  });
});
