import {
  BoxGeometry, BufferAttribute, BufferGeometry, DataTexture, Color, CylinderGeometry, DoubleSide, Group, IcosahedronGeometry, LinearFilter, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Vector3,
  type Material,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { AXLE_FRONT, AXLE_REAR, Cart, TRACK, WHEEL } from './cart';

/** What a ball can hit, in the collector's own frame (+z ahead, +x to its left): half its width, then bottom, top, back and front. */
export const BODY = [[0.74, 0, 1.95, -1.42, 1.22], [1.95, 0, 0.72, 1.22, 2.95]] as const;
/** Half the width it picks balls up over, and how far ahead of its middle. */
export const GATHER = { wide: 1.8, ahead: 2 };

const YELLOW = 0xe2ab1c, STEEL = 0x3a3d40, DISC = 0x1f5a34, BASKET = 0x8d9296;
/** Plain painted geometry, ready to merge. */
export function painted(g: BufferGeometry, colour: number | Color): BufferGeometry {
  const q = g.index ? g.toNonIndexed() : g, c = new Color(colour), n = q.getAttribute('position').count, rgb = new Float32Array(n * 3); for (let i = 0; i < n; i++) rgb.set([c.r, c.g, c.b], i * 3);
  for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k);
  q.setAttribute('color', new BufferAttribute(rgb, 3)); return q;
}
export const bar = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r: number, colour = STEEL, sides = 4): BufferGeometry => {
  const a = new Vector3(x0, y0, z0), d = new Vector3(x1, y1, z1).sub(a), g = new CylinderGeometry(r, r, d.length(), sides, 1), m = new Mesh(g);
  m.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), d.clone().normalize()); m.position.copy(a).addScaledVector(d, 0.5); m.updateMatrix(); return painted(g.applyMatrix4(m.matrix), colour);
};
/** A panel of welded mesh in the plane at `x`, from `z0, y0` to `z1, y1`. */
function mesh(x: number, z0: number, z1: number, y0: number, y1: number): BufferGeometry[] {
  const out: BufferGeometry[] = [], nz = Math.round((z1 - z0) / 0.1), ny = Math.round((y1 - y0) / 0.1);
  for (let i = 0; i <= nz; i++) { const g = new BoxGeometry(0.007, y1 - y0, 0.007); g.translate(x, (y0 + y1) / 2, z0 + ((z1 - z0) * i) / nz); out.push(painted(g, BASKET)); }
  for (let i = 0; i <= ny; i++) { const g = new BoxGeometry(0.007, 0.007, z1 - z0); g.translate(x, y0 + ((y1 - y0) * i) / ny, (z0 + z1) / 2); out.push(painted(g, BASKET)); }
  return out;
}
const turned = (list: BufferGeometry[]): BufferGeometry[] => list.map((g) => g.rotateY(-Math.PI / 2));

interface Shapes { whole: BufferGeometry; burnt: BufferGeometry; wheel: BufferGeometry; bits: BufferGeometry[] }
let shapes: Shapes | null = null;
/** Every collector is the same machine, so its shapes are only built once. */
function build(): Shapes {
  const cart = new Cart(false), body: BufferGeometry[] = []; cart.group.updateMatrixWorld(true);
  cart.bodywork.traverse((o) => {
    if (!(o instanceof Mesh)) return; const m = o.material as MeshStandardMaterial; if (m.transparent) return;
    const paint = m.color.getHex() === 0xeceae2; body.push(painted((o.geometry as BufferGeometry).clone().applyMatrix4(o.matrixWorld), paint ? YELLOW : m.color.clone().lerp(new Color(1, 1, 1), m.metalness * 0.1)));
  });
  // The cage that keeps the driver from being brained: mesh down both sides, across the front and the back.
  const side = (s: number) => mesh(s * 0.63, -0.7, 0.62, 0.98, 1.84), cage = [...side(1), ...side(-1), ...turned(mesh(0.72, -0.6, 0.6, 0.98, 1.84)), ...turned(mesh(-0.8, -0.6, 0.6, 1.0, 1.84))];
  for (const s of [-1, 1]) cage.push(bar(s * 0.63, 0.98, -0.75, s * 0.63, 0.98, 0.7, 0.014), bar(s * 0.63, 0.6, 0.7, s * 0.63, 1.86, 0.7, 0.016), bar(s * 0.63, 0.6, -0.76, s * 0.63, 1.86, -0.76, 0.016));
  // A hopper of balls where the golf bags would go.
  for (const [x0, x1, z0, z1] of [[-0.56, 0.56, -1.36, -1.33], [-0.56, 0.56, -0.86, -0.83], [-0.56, -0.53, -1.36, -0.83], [0.53, 0.56, -1.36, -0.83]]) { const g = new BoxGeometry(x1 - x0, 0.36, z1 - z0); g.translate((x0 + x1) / 2, 0.82, (z0 + z1) / 2); cage.push(painted(g, STEEL)); }
  const ball = new IcosahedronGeometry(0.03, 0); for (let i = 0; i < 90; i++) { const g = ball.clone(); g.translate(((i % 15) - 7) * 0.068, 0.97 + 0.035 * Math.sin(i * 2.7), -1.28 + Math.floor(i / 15) * 0.078); cage.push(painted(g, 0xf1f0e8)); }
  // Three gangs of discs pushed ahead on a frame, each with a wire basket behind it.
  const gang: BufferGeometry[] = [bar(-0.35, 0.36, 1.15, -0.5, 0.44, 1.9, 0.025), bar(0.35, 0.36, 1.15, 0.5, 0.44, 1.9, 0.025), bar(-1.75, 0.44, 1.75, 1.75, 0.44, 1.75, 0.028)];
  for (const [x, z] of [[-1.27, 2.15], [0, 2.62], [1.27, 2.15]]) {
    const w = 0.6; gang.push(bar(x - w, 0.23, z, x + w, 0.23, z, 0.02), bar(x - w, 0.23, z, x - w, 0.46, z - 0.42, 0.016), bar(x + w, 0.23, z, x + w, 0.46, z - 0.42, 0.016), bar(x, 0.44, 1.75, x, 0.46, z - 0.42, 0.022), bar(x - w, 0.46, z - 0.42, x + w, 0.46, z - 0.42, 0.018));
    for (let i = 0; i < 17; i++) { const g = new CylinderGeometry(0.225, 0.225, 0.014, 18); g.rotateZ(Math.PI / 2); g.translate(x + (i - 8) * 0.071, 0.232, z); gang.push(painted(g, DISC)); }
    for (let i = 0; i <= 12; i++) gang.push(bar(x - w + (i * w) / 6, 0.42, z - 0.13, x - w + (i * w) / 6, 0.17, z - 0.4, 0.006, BASKET));
    for (const [y, d] of [[0.42, 0.13], [0.3, 0.27], [0.17, 0.4]]) gang.push(bar(x - w, y, z - d, x + w, y, z - d, 0.007, BASKET));
  }
  const tyre = new CylinderGeometry(WHEEL, WHEEL, 0.18, 26); tyre.rotateZ(Math.PI / 2); const hub = new CylinderGeometry(0.125, 0.125, 0.19, 18); hub.rotateZ(Math.PI / 2);
  const spokes = Array.from({ length: 5 }, (_, i) => { const g = new BoxGeometry(0.2, 0.03, 0.09); g.translate(0, 0, 0.06); g.rotateX((i / 5) * Math.PI * 2); return painted(g, 0x2a2b2d); });
  const wheel = mergeGeometries([painted(tyre, 0x161616), painted(hub, 0xc9cbcd), ...spokes])!;
  const machine = mergeGeometries(body)!, all = mergeGeometries([machine, ...cage.map((g) => g.clone()), ...gang.map((g) => g.clone())])!;
  const roof = part(machine, (y) => y > 1.8), panel = mergeGeometries(side(1).map((g) => g.translate(-0.63, -1.4, 0)))!, front = mergeGeometries(gang)!;
  roof.translate(0, -1.86, 0); front.translate(0, -0.3, -2.1);
  return shapes = { whole: all, burnt: charred(part(machine, (y) => y < 1.04)), wheel, bits: [roof, front, panel, panel, wheel, wheel, wheel, wheel] };
}
/** The triangles that lie wholly at heights that pass. */
function part(g: BufferGeometry, keep: (y: number) => boolean): BufferGeometry {
  const p = g.getAttribute('position'), from = ['position', 'normal', 'color'] as const, out: Record<string, number[]> = { position: [], normal: [], color: [] };
  for (let i = 0; i < p.count; i += 3) if (keep(p.getY(i)) && keep(p.getY(i + 1)) && keep(p.getY(i + 2))) for (const k of from) for (let j = i * 3; j < i * 3 + 9; j++) out[k].push(g.getAttribute(k).array[j]);
  const q = new BufferGeometry(); for (const k of from) q.setAttribute(k, new BufferAttribute(new Float32Array(out[k]), 3)); return q;
}
/** What is left after the fire: buckled, settled on its axles and black, with bare metal rusting where it was hottest. */
function charred(g: BufferGeometry): BufferGeometry {
  const p = g.getAttribute('position'), c = g.getAttribute('color');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = Math.sin(x * 9 + y * 7) * Math.sin(z * 8 - y * 5), rust = Math.max(0, Math.sin(x * 5 - z * 4) * Math.sin(y * 11 + z * 3));
    p.setXYZ(i, x * (1 + 0.07 * n), y * (0.86 + 0.1 * Math.sin(z * 4 + x * 3)) - 0.1, z + 0.05 * n); c.setXYZ(i, 0.012 + 0.075 * rust, 0.011 + 0.028 * rust, 0.01 + 0.01 * rust);
  }
  g.computeVertexNormals(); return g;
}

/** A soft dark patch, for things too far off or too brief to be worth a shadow map. */
export function shadow(): Mesh {
  const n = 32, px = new Uint8Array(n * n * 4); for (let i = 0; i < n * n; i++) { const d = Math.hypot((i % n) + 0.5 - n / 2, Math.floor(i / n) + 0.5 - n / 2) / (n / 2), k = Math.max(0, 1 - d); px[i * 4 + 3] = 255 * Math.min(0.62, k * (0.95 - 0.25 * k)); }
  const map = new DataTexture(px, n, n); map.magFilter = map.minFilter = LinearFilter; map.needsUpdate = true;
  const p = new PlaneGeometry(1, 1); p.rotateX(-Math.PI / 2); return new Mesh(p, new MeshBasicMaterial({ map, color: 0x000000, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
}

/** A caged cart that pushes ball-picking gear across the range. In one piece it costs six draw calls. */
export class CollectorModel {
  readonly group = new Group();
  readonly shade: Mesh;
  /** The parts that come off, once it has blown up. */
  readonly bits: Mesh[];
  private readonly body: Mesh; private readonly wheels: Mesh[] = []; private readonly whole: Shapes['whole']; private readonly burnt: BufferGeometry;

  constructor() {
    const s = shapes ?? build(), skin: Material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: DoubleSide });
    this.whole = s.whole; this.burnt = s.burnt; this.body = new Mesh(s.whole, skin); this.group.add(this.body); this.shade = shadow();
    for (const z of [AXLE_FRONT, AXLE_REAR]) for (const x of [TRACK, -TRACK]) { const w = new Mesh(s.wheel, skin); w.position.set(x, WHEEL, z); this.group.add(w); this.wheels.push(w); }
    this.bits = s.bits.map((g) => { const m = new Mesh(g, skin); m.visible = false; return m; });
    for (const m of [this.body, ...this.wheels, ...this.bits]) m.receiveShadow = true;
  }
  /** `roll` is how far the wheels have turned and `steer` how far the front ones are turned aside, in radians. */
  pose(roll: number, steer: number): void { this.wheels.forEach((w, i) => w.rotation.set(roll, i < 2 ? steer : 0, 0, 'YXZ')); }
  set blown(b: boolean) { this.body.geometry = b ? this.burnt : this.whole; for (const w of this.wheels) w.visible = !b; for (const m of this.bits) m.visible = b; }
}
