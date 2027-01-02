import { PerspectiveCamera, Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { cut, hull, turnOver, within } from '../src/render/gpu/ponds';

describe('the part of the picture that is mirrored', () => {
  const pond = hull([[-10, -30], [10, -30], [10, -50], [-10, -50], [0, -40], [3, -31]]), view = (z: number) => { const c = new PerspectiveCamera(50, 0.5); c.position.set(0, 2, z); c.updateMatrixWorld(); c.updateProjectionMatrix(); return new Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); };
  const seen = (z: number) => { const box = [1, 1, 0, 0]; within(box, pond.flat(), 0, view(z)); return box; };
  it('draws a tight line round a pond', () => { expect(pond.length).toBe(4); });
  it('holds a far pond in a strip below the middle', () => { const [, top, , foot] = seen(0); expect(top).toBeGreaterThan(0.5); expect(foot).toBeLessThan(0.6); });
  it('reaches to the foot of the picture from the water’s edge, and is empty once the pond is behind the eye', () => { expect(seen(-35)[3]).toBeGreaterThan(1); expect(seen(-60)).toEqual([1, 1, 0, 0]); });
  it('holds the reflection of water on one side of the picture', () => {
    for (const turn of [-0.35, -0.2, 0, 0.2, 0.35]) {
      const c = new PerspectiveCamera(60, 1.5), m = new PerspectiveCamera(60, 1.5); c.position.set(0, 2, -15); c.rotation.set(-0.05, turn, 0.03, 'YXZ'); c.updateMatrixWorld(); c.updateProjectionMatrix();
      turnOver(m, c, 0); m.updateMatrixWorld(); m.updateProjectionMatrix();
      const box = [1, 1, 0, 0]; within(box, pond.flat(), 0, new Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)); const [x0, y0, x1, y1] = cut(box, 300, 200, 0.1); let looked = 0;
      for (let x = -10; x <= 10; x += 2) for (let z = -50; z <= -30; z += 2) {
        const on = new Vector3(x, 0, z).project(c); if (Math.abs(on.x) > 1 || Math.abs(on.y) > 1) continue; looked++;
        const at = new Vector3(x, 0, z).project(m), px = (at.x * 0.5 + 0.5) * 300, py = (0.5 - at.y * 0.5) * 200; expect(px).toBeGreaterThanOrEqual(x0); expect(px).toBeLessThanOrEqual(x1); expect(py).toBeGreaterThanOrEqual(y0); expect(py).toBeLessThanOrEqual(y1);
      }
      expect(looked).toBeGreaterThan(20); if (Math.abs(turn) > 0.3) expect(x1 - x0).toBeLessThan(290);
    }
  });
});
