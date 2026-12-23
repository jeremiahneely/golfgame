import { BoxGeometry, BufferGeometry, Color, CylinderGeometry, DoubleSide, Group, IcosahedronGeometry, Mesh, MeshStandardMaterial, PlaneGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { letter, panel } from '../render/bars';
import { AXLE_FRONT, AXLE_REAR, Cart, TRACK, WHEEL } from './cart';
import { bar, painted, shadow } from './collector';

/** What a ball can hit, in the cart's own frame (+z ahead, +x to its left): half its width, then bottom, top, back and front. */
export const SHELL = [0.68, 0, 2.26, -1.88, 1.24] as const;
/** Where the driver stands to serve, beside the counter on the left. Mirrored when the customer is on the other side. */
export const COUNTER = { x: 1.12, z: -1.05 };

const STEEL = 0xb9bfc3, DARK = 0x54595d, CREAM = 0xf1ece0, ICE = 0xe3eef2;
const CANS = [0xb9322c, 0x2f6b9a, 0xd8b23a, 0x3f8a54, 0xdfe3e6, 0xe0702c], BAGS = [0xe0a92c, 0xb9322c, 0x2f6b9a, 0x3f8a54];
const block = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, colour: number): BufferGeometry => { const g = new BoxGeometry(x1 - x0, y1 - y0, z1 - z0); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); return painted(g, colour); };
const tin = (x: number, y: number, z: number, r: number, h: number, colour: number, sides = 8): BufferGeometry => { const g = new CylinderGeometry(r, r, h, sides); g.translate(x, y + h / 2, z); return painted(g, colour); };
/** A flat four-sided piece, seen from both sides. */
function flap(a: number[], b: number[], c: number[], d: number[], colour: number): BufferGeometry { const g = new BufferGeometry().setFromPoints([a, b, c, a, c, d].map(([x, y, z]) => ({ x, y, z })) as never); g.computeVertexNormals(); return painted(g, colour); }

interface Shapes { body: BufferGeometry; wheel: BufferGeometry }
const made = new Map<number, Shapes>();
/** A golf cart whose back half is a bar: ice and cans on top, food in the drawers, and an awning in the club's colour. */
function build(colour: number): Shapes {
  const cart = new Cart(false), parts: BufferGeometry[] = []; cart.group.updateMatrixWorld(true);
  cart.bodywork.traverse((o) => { if (!(o instanceof Mesh)) return; const m = o.material as MeshStandardMaterial; if (m.transparent) return; const paint = m.color.getHex() === 0xeceae2; parts.push(painted((o.geometry as BufferGeometry).clone().applyMatrix4(o.matrixWorld), paint ? CREAM : m.color.clone().lerp(new Color(1, 1, 1), m.metalness * 0.1))); });
  // The cabinet, with drawers down both sides and a rail to lean on.
  parts.push(block(-0.62, 0.62, 0.42, 1.0, -1.84, -0.74, STEEL), block(-0.66, 0.66, 1.0, 1.035, -1.88, -0.7, 0xd7dbdd), block(-0.6, 0.6, 0.32, 0.42, -1.8, -1.15, DARK), block(-0.625, 0.625, 0.44, 0.5, -1.845, -0.735, colour));
  for (const s of [-1, 1]) for (const [y0, y1] of [[0.54, 0.74], [0.77, 0.96]]) for (const [z0, z1] of [[-1.8, -1.31], [-1.27, -0.78]]) parts.push(block(Math.min(s * 0.62, s * 0.632), Math.max(s * 0.62, s * 0.632), y0, y1, z0, z1, 0xcfd4d7), bar(s * 0.645, y1 - 0.04, z0 + 0.12, s * 0.645, y1 - 0.04, z1 - 0.12, 0.007, DARK));
  // A tub of ice with bottles and cans pushed into it.
  parts.push(block(-0.56, 0.1, 1.035, 1.17, -1.8, -1.2, STEEL), block(-0.53, 0.07, 1.1, 1.18, -1.77, -1.23, ICE)); const cube = new IcosahedronGeometry(0.028, 0);
  for (let i = 0; i < 46; i++) { const g = cube.clone(); g.translate(-0.5 + (i % 10) * 0.06, 1.18 + 0.012 * Math.sin(i * 3.1), -1.74 + Math.floor(i / 10) * 0.115); parts.push(painted(g, i % 3 ? ICE : 0xffffff)); }
  for (let i = 0; i < 18; i++) { const x = -0.47 + (i % 6) * 0.098, z = -1.69 + Math.floor(i / 6) * 0.19; if (i % 6 === 4) { parts.push(tin(x, 1.12, z, 0.033, 0.17, 0x7fb3c8), tin(x, 1.29, z, 0.013, 0.05, 0xf4f4f0, 6)); } else parts.push(tin(x, 1.1, z, 0.033, 0.13, CANS[(i * 5) % 6]), tin(x, 1.229, z, 0.03, 0.004, 0xd9dcde)); }
  // Food under a glass lid is more than a cart needs. Rolls in paper on a tray, and bags on a rack.
  parts.push(block(0.16, 0.56, 1.035, 1.06, -1.8, -1.2, 0x8b6b44)); for (let i = 0; i < 8; i++) { const g = new CylinderGeometry(0.042, 0.042, 0.15, 8); g.rotateZ(Math.PI / 2); g.scale(1, 0.85, 1.05); g.translate(0.26 + (i % 2) * 0.19, 1.1 + 0, -1.73 + Math.floor(i / 2) * 0.14); parts.push(painted(g, i % 3 ? 0xf2eee2 : 0xd9a45c)); }
  for (const y of [1.2, 1.42]) { parts.push(block(-0.56, 0.56, y, y + 0.015, -1.0, -0.78, DARK)); for (let i = 0; i < 9; i++) { const g = new BoxGeometry(0.095, 0.15, 0.05); g.rotateZ(0.07 * Math.sin(i * 2.3)); g.rotateX(-0.14); g.translate(-0.48 + i * 0.12, y + 0.09, -0.89 + 0.02 * Math.sin(i * 1.7)); parts.push(painted(g, y > 1.3 ? BAGS[(i * 3) % 4] : i % 2 ? 0x8a4a24 : 0xe8d9b0)); } }
  // Cups, and a jar for tips.
  for (let i = 0; i < 3; i++) parts.push(tin(0.24 + i * 0.1, 1.035, -1.1, 0.036, 0.22 - i * 0.03, 0xf6f3ea)); parts.push(tin(0.5, 1.035, -1.12, 0.045, 0.12, 0xc8dcc8));
  // Posts, and a striped roof that slopes out over both counters.
  for (const s of [-1, 1]) parts.push(bar(s * 0.58, 1.0, -1.8, s * 0.58, 2.22, -1.8, 0.016), bar(s * 0.58, 1.0, -0.76, s * 0.58, 2.22, -0.76, 0.016), bar(s * 0.58, 2.22, -1.8, s * 0.58, 2.22, -0.76, 0.012));
  parts.push(block(-0.6, 0.6, 2.22, 2.25, -1.84, -0.72, colour)); const n = 7, z0 = -1.84, step = 1.12 / n;
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) { const a = z0 + i * step, b = a + step, c = i % 2 ? CREAM : colour; parts.push(flap([s * 0.6, 2.24, a], [s * 0.6, 2.24, b], [s * 1.02, 2.07, b], [s * 1.02, 2.07, a], c), flap([s * 1.02, 2.07, a], [s * 1.02, 2.07, b], [s * 1.02, 1.98, b], [s * 1.02, 1.98, a], c)); }
  for (const s of [-1, 1]) parts.push(bar(s * 0.58, 1.85, -1.8, s * 1.0, 2.06, -1.8, 0.008), bar(s * 0.58, 1.85, -0.76, s * 1.0, 2.06, -0.76, 0.008));
  const tyre = new CylinderGeometry(WHEEL, WHEEL, 0.18, 26); tyre.rotateZ(Math.PI / 2); const hub = new CylinderGeometry(0.125, 0.125, 0.19, 18); hub.rotateZ(Math.PI / 2);
  const spokes = Array.from({ length: 5 }, (_, i) => { const g = new BoxGeometry(0.2, 0.03, 0.09); g.translate(0, 0, 0.06); g.rotateX((i / 5) * Math.PI * 2); return painted(g, 0x2a2b2d); });
  const s = { body: mergeGeometries(parts)!, wheel: mergeGeometries([painted(tyre, 0x161616), painted(hub, 0xc9cbcd), ...spokes])! }; made.set(colour, s); return s;
}

/** The drinks cart. In one piece it costs eight draw calls. */
export class DrinksCartModel {
  readonly group = new Group(); readonly shade: Mesh; private readonly wheels: Mesh[] = [];
  constructor(colour: number) {
    const s = made.get(colour) ?? build(colour), skin = new MeshStandardMaterial({ vertexColors: true, roughness: 0.5, side: DoubleSide }), body = new Mesh(s.body, skin); this.group.add(body); this.shade = shadow();
    for (const z of [AXLE_FRONT, AXLE_REAR]) for (const x of [TRACK, -TRACK]) { const w = new Mesh(s.wheel, skin); w.position.set(x, WHEEL, z); this.group.add(w); this.wheels.push(w); }
    const css = `#${colour.toString(16).padStart(6, '0')}`, sign = panel(1.0, 0.3, (g, w, h) => { g.fillStyle = css; g.fillRect(0, 0, w, h); g.strokeStyle = '#f1ece0'; g.lineWidth = h * 0.04; g.strokeRect(h * 0.08, h * 0.08, w - h * 0.16, h * 0.84); letter(g, 'Food and drinks', w / 2, h * 0.53, w * 0.84, h * 0.5, '#f6f2e6'); });
    // One picture on the back and on both ends of the roof.
    const back = new PlaneGeometry(1.0, 0.3); back.rotateY(Math.PI); back.translate(0, 2.06, -1.86); const sides = [1, -1].map((k) => { const g = new PlaneGeometry(0.84, 0.25); g.rotateY((k * Math.PI) / 2); g.translate(k * 0.65, 0.74, -1.29); return g; }); sign.geometry.dispose(); sign.geometry = mergeGeometries([back, ...sides])!; this.group.add(sign);
    for (const m of [body, sign, ...this.wheels]) m.receiveShadow = true;
  }
  /** `roll` is how far the wheels have turned and `steer` how far the front ones are turned aside, in radians. */
  pose(roll: number, steer: number): void { this.wheels.forEach((w, i) => w.rotation.set(roll, i < 2 ? steer : 0, 0, 'YXZ')); }
}
