import { describe, expect, it } from 'vitest';
import { BoxGeometry, InstancedMesh, Mesh, MeshBasicMaterial } from 'three';
import { Turns, triangles } from '../src/render/gpu/sunlight';

describe('a shadow map drawn over several frames', () => {
  const all = [30, 50, 40, 200, 10, 5].map((cost) => ({ cost })), frame = (t: Turns): number[] => { t.start(); return all.filter((o) => t.next(o, o.cost, 100)).map((o) => o.cost); };
  it('draws everything once, with no more in a frame than it has to', () => {
    const t = new Turns(), frames: number[][] = []; do frames.push(frame(t)); while (t.more);
    expect(frames).toEqual([[30, 50, 10, 5], [40], [200]]);
  });
  it('lets every part of one thing through', () => { const t = new Turns(), o = {}; t.start(); expect([t.next(o, 90, 100), t.next({}, 5, 100), t.next(o, 90, 100), t.more]).toEqual([true, true, true, false]); t.start(); expect(t.next(o, 90, 100)).toBe(false); });
  it('counts what a mesh draws', () => {
    const g = new BoxGeometry(), m = new MeshBasicMaterial(); expect(triangles(new Mesh(g, m), g)).toBe(12); expect(triangles(new InstancedMesh(g, m, 5), g)).toBe(60);
    const part = g.clone(); part.setDrawRange(0, 6); expect(triangles(new Mesh(part, m), part)).toBe(2);
  });
});
