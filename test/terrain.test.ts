import { Box3, MeshStandardMaterial, PerspectiveCamera, type Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import { Terrain } from '../src/render/terrain';
import { loadCourse } from './helpers';

describe('the ground in tiles', () => {
  const c = loadCourse('southern-hills'), t = new Terrain(c, new MeshStandardMaterial(), 1), camera = new PerspectiveCamera(50, 1, 0.1, 10000), h = c.heights;
  const drawn = () => (t.group.children as Mesh[]).filter((m) => m.visible), flat = (m: Mesh) => { const b = new Box3().setFromBufferAttribute(m.geometry.attributes.position as never); return { w: b.max.x - b.min.x, d: b.max.z - b.min.z }; };
  const look = (x: number, z: number, up = 3) => { camera.position.set(x, c.height(x, z) + up, z); camera.updateMatrixWorld(); t.update(camera, true); };
  it('covers all of the course once, however tiles are joined', () => {
    const whole = (h.nx - 1) * h.cell * (h.nz - 1) * h.cell;
    for (const [x, z] of [[c.pin.x, c.pin.z], [h.minX + 5, h.minZ + 5], [0, 0]]) {
      look(x, z); let area = 0; for (const m of drawn()) { const { w, d } = flat(m); area += w * d; }
      // A joined block at the ragged end of the course may span less than its box, never more.
      expect(area / whole).toBeGreaterThan(0.999); expect(area / whole).toBeLessThan(1.001);
    }
  });
  it('takes far fewer draws than there are tiles', () => { look(c.pin.x, c.pin.z); const tiles = Math.ceil(((h.nx - 1) * h.cell) / 60) * Math.ceil(((h.nz - 1) * h.cell) / 60); expect(drawn().length).toBeLessThan(tiles / 2); });
  it('draws close ground finely again after it has been far away', () => {
    look(h.minX + 5, h.minZ + 5); look(c.pin.x, c.pin.z); const near = drawn().filter((m) => { m.geometry.computeBoundingBox(); return m.geometry.boundingBox!.containsPoint(camera.position.clone().setY(m.geometry.boundingBox!.min.y)); });
    expect(near.length).toBe(1); const { w } = flat(near[0]); expect(w).toBeLessThan(90); expect(near[0].geometry.attributes.position.count).toBeGreaterThan(1500);
  });
});
