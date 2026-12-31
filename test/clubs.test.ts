import { expect, it } from 'vitest';
import { Box3, Mesh, Vector3 } from 'three';
import { buildClub, clubSpec, faceOffset } from '../src/actors/clubs';

it('builds every club whole, resting on its sole, with the face where the swing expects it', () => {
  for (const plain of [false, true]) for (const [id, loft] of [['dr', 10.5], ['3w', 15], ['5w', 18], ['hy', 22], ['4i', 24], ['7i', 34], ['pw', 46], ['sw', 56], ['lw', 60], ['pt', 3]] as const) {
    const spec = clubSpec(id, loft), club = buildClub(spec, plain), head = new Box3(), p = new Vector3(), lie = ((90 - spec.lie) * Math.PI) / 180, X = new Vector3(1, 0, 0); let triangles = 0, bad = 0;
    club.updateMatrixWorld(true); club.traverse((o) => {
      if (!(o instanceof Mesh)) return; const at = o.geometry.getAttribute('position'); triangles += at.count / 3;
      for (let i = 0; i < at.count; i++) { p.fromBufferAttribute(at, i); if (!Number.isFinite(p.x + p.y + p.z)) bad++; else if (p.y < -spec.length + 0.05) { p.y += spec.length; head.expandByPoint(p.applyAxisAngle(X, -lie)); } }
    });
    const face = faceOffset(spec); face.y += spec.length; face.applyAxisAngle(X, -lie);
    expect(bad, id).toBe(0); expect(triangles, id).toBeLessThan(plain ? 1200 : 3600);
    expect(Math.abs(head.min.y), id).toBeLessThan(0.0035); expect(face.z, id).toBeGreaterThan(head.min.z + 0.02); expect(face.z, id).toBeLessThan(head.max.z - 0.02); expect(head.max.x, id).toBeLessThan(0.02);
  }
});
