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
