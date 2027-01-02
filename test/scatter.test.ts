import { BoxGeometry, InstancedMesh, Matrix4, MeshBasicMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { Scatter } from '../src/render/scatter';

describe('many copies of a small thing', () => {
  const spots = [5, 30, 60, 300, 5000].map((x) => new Matrix4().setPosition(x, 0, 0)), make = () => new Scatter([[new BoxGeometry(), 40], [new BoxGeometry(), 100], [new BoxGeometry(), 0]], new MeshBasicMaterial(), spots, undefined, true);
  const counts = (s: Scatter) => s.children.map((m) => (m as InstancedMesh).count), places = (m: InstancedMesh) => { const a = new Matrix4(); return Array.from({ length: m.count }, (_, i) => { m.getMatrixAt(i, a); return a.elements[12]; }); };
  it('draws each in the detail its distance asks for, leaves out specks, and gives the mirror the near ones plainly', () => { const s = make(); s.sort(0, 0); expect(counts(s)).toEqual([2, 1, 1, 2]); expect(places(s.children[0] as InstancedMesh)).toEqual([5, 30]); });
  it('sorts them anew once the eye has gone a step', () => { const s = make(); s.sort(0, 0); s.sort(1, 0); expect(counts(s)).toEqual([2, 1, 1, 2]); s.sort(5000, 0); expect(counts(s)).toEqual([1, 0, 0, 1]); expect(places(s.children[0] as InstancedMesh)).toEqual([5000]); });
});
