import {
  BufferGeometry, CapsuleGeometry, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute, Group, LatheGeometry, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Shape,
  SphereGeometry, Vector2, Vector3,
} from 'three';
import { fuse } from './fuse';

export type ClubKind = 'driver' | 'wood' | 'hybrid' | 'iron' | 'wedge' | 'putter';
/** How each club is built: metres and degrees. `lie` is the shaft's angle from the ground at address. */
export interface ClubSpec { kind: ClubKind; length: number; lie: number; loft: number; /** A wood held to putt with. */ putting?: boolean }

const SPECS: Record<string, ClubSpec> = {
  dr: { kind: 'driver', length: 1.14, lie: 50.5, loft: 10.5 },
  '3w': { kind: 'wood', length: 1.085, lie: 53, loft: 15 }, '5w': { kind: 'wood', length: 1.06, lie: 54, loft: 18 },
  hy: { kind: 'hybrid', length: 1.01, lie: 56.5, loft: 22 }, pt: { kind: 'putter', length: 0.88, lie: 71, loft: 3 },
};
export function clubSpec(id: string, loft: number): ClubSpec {
  const known = SPECS[id];
  if (known) return known;
  const wedge = loft >= 44;
  return { kind: wedge ? 'wedge' : 'iron', length: wedge ? 0.9 : Math.max(0.91, 0.985 - (loft - 21) * 0.0032), lie: Math.min(64, 61 + (loft - 21) * 0.09), loft };
}

const STEEL = new MeshPhysicalMaterial({ color: 0xc9ccd0, metalness: 1, roughness: 0.24 });
const SATIN = new MeshStandardMaterial({ color: 0xb4b7bb, metalness: 1, roughness: 0.42 });
const RUBBER = new MeshStandardMaterial({ color: 0x17181a, roughness: 0.92 });
const FERRULE = new MeshStandardMaterial({ color: 0x0c0c0e, roughness: 0.35 });
const GLOSS = new MeshPhysicalMaterial({ color: 0x101318, metalness: 0.2, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.06 });
const ACCENT = new MeshStandardMaterial({ color: 0x9d2020, roughness: 0.4 });
const WHITE = new MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.4 });

/**
 * A club with the butt of the grip at the origin and the shaft running down -y.
 * The face looks along +x (the target) and the toe points along +z (away from the player).
 */
export function buildClub(spec: ClubSpec): Group {
  const g = new Group(), L = spec.length, putter = spec.kind === 'putter';
  const grip = new Mesh<BufferGeometry>(new LatheGeometry([[0, 0], [0.0125, 0.001], [0.0135, 0.004], [0.0132, 0.02], [0.0118, 0.13], [0.0102, 0.262], [0.0088, 0.268], [0, 0.268]].map(([r, y]) => new Vector2(r, -y)).reverse(), 14), RUBBER);
  if (putter) { grip.geometry.dispose(); grip.geometry = paddle(); }
  const shaft = new Mesh(new CylinderGeometry(0.0072, putter ? 0.0066 : 0.0047, L - 0.3, 10, 1), STEEL); shaft.position.y = -0.24 - (L - 0.3) / 2;
  const ferrule = new Mesh(new CylinderGeometry(0.0058, 0.0068, 0.024, 12), FERRULE); ferrule.position.y = -(L - 0.066);
  g.add(grip, shaft, ferrule);
  const head = headFor(spec);
  // The head sits level on the ground when the shaft leans at the lie angle.
  const holder = new Group(); holder.position.y = -L; holder.rotation.x = ((90 - spec.lie) * Math.PI) / 180; holder.add(head);
  g.add(holder);
  return fuse(g);
}
/** A putter's grip: thick, the same size most of the way down, and flat along the front for the thumbs. */
function paddle(): BufferGeometry {
  const g = new LatheGeometry([[0, 0], [0.0128, 0.0008], [0.0142, 0.004], [0.0142, 0.02], [0.0142, 0.1], [0.0142, 0.2], [0.012, 0.25], [0.0082, 0.268], [0, 0.268]].map(([r, y]) => new Vector2(r, -y)).reverse(), 40), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setZ(i, Math.min(p.getZ(i), 0.0105));
  g.computeVertexNormals(); return g;
}
/** From the butt of the grip to the middle of the face, in the club's own frame. */
export function faceOffset(spec: ClubSpec): Vector3 {
  const a = ((90 - spec.lie) * Math.PI) / 180, out = spec.kind === 'putter' ? 0.02 : 0.045, up = 0.018;
  return new Vector3(0, -spec.length + up * Math.cos(a) - out * Math.sin(a), up * Math.sin(a) + out * Math.cos(a));
}

/** Heads are drawn with the sole at y = 0, the heel at z = 0 and the toe toward +z. */
function headFor(spec: ClubSpec): Group {
  const g = new Group(), loft = (spec.loft * Math.PI) / 180;
  const hosel = (h: number, r: number, lie = spec.lie) => {
    const m = new Mesh(new CylinderGeometry(r * 0.92, r, h, 14), SATIN), lean = ((90 - lie) * Math.PI) / 180;
    m.position.set(0, Math.cos(lean) * h * 0.5 + 0.004, -Math.sin(lean) * h * 0.5); m.rotation.x = -lean; return m;
  };
  if (spec.kind === 'iron' || spec.kind === 'wedge') {
    const tall = spec.kind === 'wedge' ? 0.062 : 0.055;
    // Seen from the front: heel at the left, high toe at the right.
    const s = new Shape(); s.moveTo(-0.006, 0.006); s.quadraticCurveTo(0.02, -0.002, 0.052, 0.002); s.quadraticCurveTo(0.077, 0.004, 0.081, 0.026);
    s.quadraticCurveTo(0.083, tall, 0.069, tall); s.quadraticCurveTo(0.04, 0.043, 0.012, 0.03); s.lineTo(-0.006, 0.03); s.closePath();
    const blade = new ExtrudeGeometry(s, { depth: 0.0045, bevelEnabled: true, bevelSize: 0.0014, bevelThickness: 0.0014, bevelSegments: 3, curveSegments: 14 });
    blade.rotateY(-Math.PI / 2); blade.translate(0.004, 0, 0);
    thicken(blade); blade.rotateZ(loft); g.add(new Mesh(blade, SATIN));
    for (let i = 0; i < 9; i++) {
      const line = new Mesh(new CapsuleGeometry(0.00028, 0.043, 2, 5), FERRULE); line.rotation.x = Math.PI / 2;
      line.position.set(0.0056, 0.0085 + i * 0.0036, 0.036); const holder = new Group(); holder.rotation.z = loft; holder.add(line); g.add(holder);
    }
    g.add(hosel(0.07, 0.0066));
  } else if (spec.kind === 'putter') {
    const s = new Shape(); s.moveTo(-0.045, 0); s.lineTo(0.05, 0); s.quadraticCurveTo(0.06, 0.03, 0.05, 0.026); s.lineTo(-0.045, 0.026); s.closePath();
    const face = new ExtrudeGeometry(s, { depth: 0.014, bevelEnabled: true, bevelSize: 0.002, bevelThickness: 0.002, bevelSegments: 3 }); face.rotateY(-Math.PI / 2); face.translate(0.002, 0.002, 0.012);
    g.add(new Mesh(face, SATIN));
    const flange = new Mesh(new CylinderGeometry(0.043, 0.045, 0.013, 32, 1, false, 0, Math.PI), GLOSS); flange.rotation.y = Math.PI; flange.position.set(-0.014, 0.009, 0.015); g.add(flange);
    const line = new Mesh(new CapsuleGeometry(0.0011, 0.036, 2, 6), WHITE); line.rotation.z = Math.PI / 2; line.position.set(-0.035, 0.0158, 0.015); g.add(line);
    g.add(hosel(0.075, 0.0062, 71));
  } else {
    const big = spec.kind === 'driver' ? 1 : spec.kind === 'wood' ? 0.8 : 0.62, w = 0.118 * big, d = (spec.kind === 'hybrid' ? 0.085 : 0.112) * big, h = (spec.kind === 'driver' ? 0.062 : 0.05) * (spec.kind === 'hybrid' ? 0.8 : 1);
    const crown = new SphereGeometry(1, 36, 22), p = crown.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      y = y > 0 ? Math.pow(y, 0.9) * 0.62 : y * 0.38;
      // Flatten the front into a face leaning back by the loft.
      const front = 0.42 - y * Math.tan(loft) * 0.7;
      if (x > front) x = front + (x - front) * 0.07;
      p.setXYZ(i, (x - 0.42) * d * 0.7, (y + 0.38) * h, (z * 0.5 + 0.42) * w);
    }
    crown.computeVertexNormals(); g.add(new Mesh(crown, GLOSS));
    const face = new Mesh(new SphereGeometry(1, 24, 12), SATIN); face.scale.set(0.0022, h * 0.36, w * 0.36); face.position.set(0.0005, h * 0.42, w * 0.42); face.rotation.z = loft; g.add(face);
    const mark = new Mesh(new CapsuleGeometry(0.0012, 0.008, 2, 6), WHITE); mark.position.set(-0.008, h * 0.93, w * 0.42); mark.rotation.z = Math.PI / 2; g.add(mark);
    const trim = new Mesh(new SphereGeometry(1, 20, 10), ACCENT); trim.scale.set(d * 0.2, 0.003, w * 0.16); trim.position.set(-d * 0.45, 0.002, w * 0.42); g.add(trim);
    g.add(hosel(0.06, 0.0066));
  }
  return g;
}

/** Makes the sole wider than the top line, as on a real iron. */
function thicken(g: BufferGeometry): void {
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const back = p.getX(i) < 0.0015, y = p.getY(i);
    if (back) p.setX(i, p.getX(i) - 0.013 * Math.max(0, 1 - y / 0.026) ** 1.4);
  }
  g.computeVertexNormals();
  if (!g.getAttribute('uv')) g.setAttribute('uv', new Float32BufferAttribute(new Float32Array(p.count * 2), 2));
}
