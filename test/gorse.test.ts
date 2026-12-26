import type { InstancedMesh } from 'three';
import { Matrix4, Texture, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Gorse } from '../src/render/gorse';
import { loadCourse } from './helpers';

describe('gorse', () => {
  const course = loadCourse('bandon-dunes'), gorse = new Gorse(course, new Texture()), [close, whole, far] = gorse.group.children as InstancedMesh[];
  const at = new Matrix4(), p = new Vector3(), [x, z] = course.data.shrubs![0];
  it('fills the thickets round the eye, in more detail the closer they are', () => {
    gorse.update({ x, z }, 100); expect(close.count).toBeGreaterThan(20); expect(whole.count).toBeGreaterThan(20); expect(far.count).toBeGreaterThan(20);
    expect(close.geometry.index!.count).toBeGreaterThan(whole.geometry.index!.count); expect(far.geometry.index!.count).toBeLessThan(100);
  });
  it('stands on the ground and keeps off greens, tees and fairways', () => {
    for (const m of [close, whole, far]) for (let i = 0; i < m.count; i++) {
      m.getMatrixAt(i, at); p.setFromMatrixPosition(at); expect(Math.abs(p.y - course.height(p.x, p.z))).toBeLessThan(0.4);
      if (m !== close) for (const k of ['green', 'fairway', 'tee'] as const) expect(course.fields[k].bilinear(p.x, p.z)).toBeLessThan(0.1);
    }
  });
});

it('uses a textured solid mass at distance in WebGPU and keeps the near and middle geometry unchanged', async () => {
  const { engine, portOf } = await import('../src/render/port');
  const course = loadCourse('bandon-dunes'), [x, z] = course.data.shrubs![0];
  const was = engine.gpu;
  try {
    engine.gpu = false; const gl = new Gorse(course, new Texture()); 
    engine.gpu = true; const gpu = new Gorse(course, new Texture());
    const [near, mid, far] = gpu.group.children as InstancedMesh[];
    for (let i = 0; i < 2; i++) {
      const original = gl.group.children[i] as InstancedMesh, next = gpu.group.children[i] as InstancedMesh;
      expect(next.geometry.attributes.position.array).toEqual(original.geometry.attributes.position.array);
    }
    expect(portOf(far.material as import('three').Material)?.data.mass).toBe(true);
    expect(portOf(near.material as import('three').Material)?.data.mass).toBe(false);
    expect(portOf(mid.material as import('three').Material)?.data.mass).toBe(false);
    expect(far.geometry.attributes.position.count).toBe(44); // 10 radial sides, three rows, duplicated seam
    gpu.update({ x, z }, 100); expect(far.count).toBeGreaterThan(20);
    expect(far.castShadow).toBe(false);
  } finally { engine.gpu = was; }
});
