import { PerspectiveCamera, Matrix4 } from 'three';
import { describe, expect, it } from 'vitest';
import { hull, within } from '../src/render/gpu/ponds';

describe('the part of the picture that is mirrored', () => {
  const pond = hull([[-10, -30], [10, -30], [10, -50], [-10, -50], [0, -40], [3, -31]]), view = (z: number) => { const c = new PerspectiveCamera(50, 0.5); c.position.set(0, 2, z); c.updateMatrixWorld(); c.updateProjectionMatrix(); return new Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); };
  const seen = (z: number) => { const box = [1, 1, 0, 0]; within(box, pond.flat(), 0, view(z)); return box; };
  it('draws a tight line round a pond', () => { expect(pond.length).toBe(4); });
  it('holds a far pond in a strip below the middle', () => { const [, top, , foot] = seen(0); expect(top).toBeGreaterThan(0.5); expect(foot).toBeLessThan(0.6); });
  it('reaches to the foot of the picture from the water’s edge, and is empty once the pond is behind the eye', () => { expect(seen(-35)[3]).toBeGreaterThan(1); expect(seen(-60)).toEqual([1, 1, 0, 0]); });
});
