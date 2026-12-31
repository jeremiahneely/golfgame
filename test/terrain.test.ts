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
  it('leaves out corners far away only where the ground is even, and leaves no gap', () => {
    const u = new Terrain(c, new MeshStandardMaterial(), 1); u.last = true; camera.position.set(h.minX + 5, 60, h.minZ + 5); camera.updateMatrixWorld(); u.update(camera, true);
    const blocks = (u as unknown as { blocks: { mesh: Mesh | null; thin: Mesh | null }[] }).blocks.filter((b) => b.thin?.visible); expect(blocks.length).toBeGreaterThan(3); let full = 0, thin = 0;
    for (const b of blocks) {
      expect(b.mesh!.visible).toBe(false); const p = b.thin!.geometry.attributes.position.array;
      // The ground as seen from above, without the upright curtain, and the edges that only one triangle has.
      const seen = (m: Mesh) => { const i = m.geometry.index!.array, edges = new Map<string, number>(); let area = 0, least = 0; const at = (n: number) => `${p[n * 3].toFixed(2)},${p[n * 3 + 2].toFixed(2)}`;
        for (let k = 0; k < i.length; k += 3) { const [q, r, s] = [i[k], i[k + 1], i[k + 2]], size = ((p[s * 3] - p[q * 3]) * (p[r * 3 + 2] - p[q * 3 + 2]) - (p[r * 3] - p[q * 3]) * (p[s * 3 + 2] - p[q * 3 + 2])) / 2; least = Math.min(least, size); if (Math.abs(size) < 1e-3) continue; area += size;
          for (const [e, f] of [[q, r], [r, s], [s, q]]) { const back = `${at(f)} ${at(e)}`; if (edges.get(back)) edges.set(back, edges.get(back)! - 1); else edges.set(`${at(e)} ${at(f)}`, (edges.get(`${at(e)} ${at(f)}`) ?? 0) + 1); } }
        let rim = 0; for (const n of edges.values()) rim += n; return { area, rim, least }; };
      const a = seen(b.mesh!), z = seen(b.thin!); expect(z.area).toBeCloseTo(a.area, 0); expect(z.least).toBeGreaterThan(-1e-3); expect(z.rim).toBe(a.rim); full += b.mesh!.geometry.index!.count; thin += b.thin!.geometry.index!.count;
    }
    expect(thin / full).toBeLessThan(0.8);
  });
  it('draws close ground finely again after it has been far away', () => {
    look(h.minX + 5, h.minZ + 5); look(c.pin.x, c.pin.z); const near = drawn().filter((m) => { m.geometry.computeBoundingBox(); return m.geometry.boundingBox!.containsPoint(camera.position.clone().setY(m.geometry.boundingBox!.min.y)); });
    expect(near.length).toBe(1); const { w } = flat(near[0]); expect(w).toBeLessThan(90); expect(near[0].geometry.attributes.position.count).toBeGreaterThan(1500);
  });
  it('opens over the cup without a gap round it, also where tiles meet', () => {
    const u = new Terrain(c, new MeshStandardMaterial(), 1), seam = (u as unknown as { tiles: { x: number }[] }).tiles.map((q) => q.x).filter((x) => x > c.pin.x).sort((p, q) => p - q)[0];
    // The ground within a few strides of a spot, seen from above: how much there is, and whether any of it lies over the spot.
    const above = (x: number, z: number) => {
      camera.position.set(x, c.height(x, z) + 2, z); camera.updateMatrixWorld(); u.update(camera, true); let area = 0, over = 0, least = 0;
      for (const m of (u.group.children as Mesh[]).filter((o) => o.visible && o.geometry.attributes.position.count > 1500)) {
        const p = m.geometry.attributes.position.array, i = m.geometry.index!.array;
        for (let k = 0; k < i.length; k += 3) {
          const [ax, az, bx, bz, ex, ez] = [i[k], i[k + 1], i[k + 2]].flatMap((v) => [p[v * 3] - x, p[v * 3 + 2] - z]); if (Math.max(Math.abs(ax), Math.abs(az)) > 6) continue;
          const turn = (px: number, pz: number, qx: number, qz: number) => pz * qx - px * qz, size = turn(ax - ex, az - ez, bx - ex, bz - ez) / 2; area += size; least = Math.min(least, size);
          const s = [turn(ax, az, bx, bz), turn(bx, bz, ex, ez), turn(ex, ez, ax, az)]; if (Math.abs(size) > 1e-5 && (s.every((v) => v > 0) || s.every((v) => v < 0))) over++;
        }
      }
      return { area, over, least };
    };
    for (const [x, z] of [[c.pin.x, c.pin.z], [seam + 0.02, c.pin.z], [seam - 0.03, c.pin.z + 0.4], [seam - 20, c.pin.z + 0.4]]) {
      u.pierce(1e6, 1e6); const whole = above(x, z); u.pierce(x, z); const cut = above(x, z);
      expect(whole.over).toBeGreaterThan(0); expect(cut.over).toBe(0); expect(cut.least).toBeGreaterThan(-1e-3);
      expect(whole.area - cut.area).toBeGreaterThan(0.008); expect(whole.area - cut.area).toBeLessThan(0.01);
    }
  });
});
