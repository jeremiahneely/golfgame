import {
  BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, CylinderGeometry, DoubleSide, ExtrudeGeometry, Group, LatheGeometry, Mesh, MeshPhysicalMaterial, MeshStandardMaterial,
  Shape, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3, type Material, type Object3D,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildClub, clubSpec } from './clubs';
import { fuse } from './fuse';

export const WHEEL = 0.23, AXLE_FRONT = 0.83, AXLE_REAR = -0.83, TRACK = 0.49;
/** Where the driver sits, holds the wheel and rests their feet, in the cart's frame (+z forward, +x left). */
export const SEAT = { hip: new Vector3(0.27, 0.8, -0.2), wheel: new Vector3(0.27, 1.03, 0.2), feet: new Vector3(0.27, 0.34, 0.5), tilt: 0.62 };

/** A copy of a cart that somebody else is in charge of. */
export interface Twin { group: Object3D; pose(roll: number, steer: number): void; dispose(): void }
/** A two-seat golf cart with a bag on the back. */
export class Cart {
  readonly group = new Group();
  /** Leans with the ground and the springs; the wheels stay on `group`. */
  readonly bodywork = new Group();
  readonly steering = new Group();
  private readonly wheels: { spin: Group; turn: Group; front: boolean }[] = [];
  /** The bodywork's shapes as they left the factory, kept from the first dent on. */
  private readonly straight = new Map<BufferGeometry, Float32Array>();
  private screen: Mesh | null = null; private readonly paint: Material;
  /** How far the front wheels lean after a knock, in radians. */
  private bent = 0;

  /** `bag` is left off a cart that works for a living. */
  constructor(golfers = true) {
    const paint = this.paint = new MeshPhysicalMaterial({ color: 0xeceae2, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08, side: DoubleSide });
    const black = new MeshStandardMaterial({ color: 0x1b1c1e, roughness: 0.72 }), rubber = new MeshStandardMaterial({ color: 0x141414, roughness: 0.95 });
    const vinyl = new MeshPhysicalMaterial({ color: 0xb59a74, roughness: 0.5, sheen: 0.2, sheenColor: new Color(0xffe8c8) }), piping = new MeshStandardMaterial({ color: 0x6e5a41, roughness: 0.6 });
    const frame = new MeshStandardMaterial({ color: 0x26282b, metalness: 0.6, roughness: 0.42 }), chrome = new MeshStandardMaterial({ color: 0xd8dadc, metalness: 1, roughness: 0.2 });
    const glass = new MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, roughness: 0.03, specularIntensity: 1, depthWrite: false });
    const parts = new Map<Material, BufferGeometry[]>();
    const add = (m: Material, g: BufferGeometry, x = 0, y = 0, z = 0) => {
      let q = g.index ? g.toNonIndexed() : g; q.translate(x, y, z);
      for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(k)) q.deleteAttribute(k);
      if (!parts.has(m)) parts.set(m, []); parts.get(m)!.push(q);
    };
    const tube = (pts: number[][], r: number, seg = 24) => new TubeGeometry(new CatmullRomCurve3(pts.map(([x, y, z]) => new Vector3(x, y, z)), false, 'catmullrom', 0.2), seg, r, 8);
    const box = (w: number, h: number, d: number, r: number) => new RoundedBoxGeometry(w, h, d, r < 0.006 ? 1 : r < 0.02 ? 2 : 4, r);

    // Side view of the bodywork, drawn as z (right is the front) against y, then pulled out to full width.
    const arch = WHEEL + 0.055;
    const front = new Shape();
    front.moveTo(0.5, 0.3); front.lineTo(AXLE_FRONT - arch, 0.3); front.absarc(AXLE_FRONT, WHEEL, arch, Math.PI - 0.25, 0.25, true);
    front.lineTo(1.2, 0.3); front.quadraticCurveTo(1.25, 0.42, 1.2, 0.56); front.bezierCurveTo(1.12, 0.74, 0.86, 0.86, 0.56, 0.93); front.quadraticCurveTo(0.5, 0.94, 0.5, 0.88); front.closePath();
    add(paint, shell(front, 1.16, 0.045, (p) => { const t = smooth(0.62, 1.26, p.z); p.x *= 1 - 0.2 * t * t; p.y -= 0.05 * (Math.abs(p.x) / 0.58) ** 3 * smooth(0.55, 0.8, p.y); }));
    const rear = new Shape();
    rear.moveTo(0.02, 0.3); rear.lineTo(0.02, 0.62); rear.quadraticCurveTo(0.02, 0.66, -0.04, 0.66); rear.lineTo(-0.62, 0.66); rear.bezierCurveTo(-0.75, 0.68, -1.0, 0.68, -1.12, 0.6);
    rear.quadraticCurveTo(-1.22, 0.52, -1.2, 0.36); rear.lineTo(AXLE_REAR - arch, 0.32); rear.absarc(AXLE_REAR, WHEEL, arch, Math.PI - 0.3, 0.25, true); rear.closePath();
    add(paint, shell(rear, 1.18, 0.045, (p) => { p.x *= 1 - 0.1 * smooth(-0.85, -1.22, p.z); }));
    // Arches filled in behind the wheels, floor, bumpers and trim.
    add(black, box(0.74, 0.3, 2.2, 0.03), 0, 0.36, 0);
    add(black, box(1.12, 0.05, 0.62, 0.02), 0, 0.31, 0.27);
    for (let i = -5; i <= 5; i++) add(rubber, box(0.05, 0.012, 0.46, 0.005), i * 0.09, 0.339, 0.27);
    add(black, box(1.0, 0.1, 0.09, 0.04), 0, 0.34, 1.2); add(black, box(1.04, 0.1, 0.08, 0.035), 0, 0.36, -1.2);
    for (const s of [-1, 1]) add(black, box(0.05, 0.07, 1.0, 0.02), s * 0.58, 0.31, 0.0);
    for (const s of [-1, 1]) {
      add(black, tube([[s * 0.6, 0.3, AXLE_FRONT - arch], [s * 0.605, WHEEL + arch * 0.72, AXLE_FRONT - arch * 0.7], [s * 0.6, WHEEL + arch, AXLE_FRONT], [s * 0.57, WHEEL + arch * 0.72, AXLE_FRONT + arch * 0.72], [s * 0.54, 0.3, AXLE_FRONT + arch]], 0.014));
      add(black, tube([[s * 0.61, 0.3, AXLE_REAR + arch], [s * 0.615, WHEEL + arch * 0.72, AXLE_REAR + arch * 0.7], [s * 0.615, WHEEL + arch, AXLE_REAR], [s * 0.61, WHEEL + arch * 0.72, AXLE_REAR - arch * 0.7], [s * 0.6, 0.32, AXLE_REAR - arch]], 0.014));
    }
    // Seats: a bench in two halves with backs, stitched edges and hip rests.
    for (const s of [-1, 1]) {
      add(vinyl, box(0.52, 0.13, 0.5, 0.055), s * 0.27, 0.72, -0.2);
      const back = box(0.52, 0.42, 0.11, 0.05); back.rotateX(-0.2); add(vinyl, back, s * 0.27, 1.03, -0.49);
      add(piping, tube([[s * 0.03, 0.785, 0.02], [s * 0.27, 0.79, 0.045], [s * 0.51, 0.785, 0.02]], 0.007, 12));
      const seam = tube([[s * 0.05, 0.9, -0.408], [s * 0.05, 1.18, -0.465], [s * 0.49, 1.18, -0.465], [s * 0.49, 0.9, -0.408]], 0.005, 40); add(piping, seam);
      add(frame, tube([[s * 0.57, 0.7, 0.0], [s * 0.58, 0.88, -0.03], [s * 0.58, 0.9, -0.3], [s * 0.56, 0.82, -0.46]], 0.014));
    }
    add(black, box(1.1, 0.34, 0.03, 0.012), 0, 1.02, -0.565);
    // Dash with a recessed shelf.
    add(black, box(1.06, 0.2, 0.12, 0.04), 0, 0.85, 0.5); add(black, box(1.0, 0.03, 0.2, 0.012), 0, 0.93, 0.52);
    for (const x of [-0.12, -0.02]) { const cup = new CylinderGeometry(0.043, 0.036, 0.06, 18, 1, true); add(rubber, cup, x, 0.93, 0.45); }
    // Roof, its posts and the windscreen.
    const top = new Shape(), W = 0.6, D = 0.92, r = 0.2;
    top.moveTo(-W + r, -D); top.lineTo(W - r, -D); top.quadraticCurveTo(W, -D, W, -D + r); top.lineTo(W, D - r); top.quadraticCurveTo(W, D, W - r, D); top.lineTo(-W + r, D);
    top.quadraticCurveTo(-W, D, -W, D - r); top.lineTo(-W, -D + r); top.quadraticCurveTo(-W, -D, -W + r, -D);
    const roof = new ExtrudeGeometry(top, { depth: 0.03, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 6, curveSegments: 10 }); roof.rotateX(-Math.PI / 2);
    add(paint, roof, 0, 1.86, -0.03); add(black, box(1.1, 0.02, 1.74, 0.008), 0, 1.835, -0.03);
    for (const s of [-1, 1]) {
      add(frame, tube([[s * 0.52, 0.86, 0.62], [s * 0.53, 1.35, 0.68], [s * 0.53, 1.84, 0.66]], 0.016));
      add(frame, tube([[s * 0.54, 0.62, -0.68], [s * 0.54, 1.3, -0.72], [s * 0.53, 1.84, -0.7]], 0.016));
      add(frame, tube([[s * 0.54, 0.66, -0.7], [s * 0.42, 0.95, -1.02], [s * 0.2, 1.0, -1.06], [0, 1.0, -1.06]], 0.013));
    }
    const pane = box(1.02, 0.9, 0.006, 0.003); pane.rotateX(-0.06); add(glass, pane, 0, 1.38, 0.668);
    add(black, box(1.04, 0.02, 0.02, 0.006), 0, 1.38, 0.68);
    // Lights.
    const lens = new MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.08, clearcoat: 1, emissive: 0xfff3da, emissiveIntensity: 0.25 }), red = new MeshPhysicalMaterial({ color: 0xa31212, roughness: 0.15, clearcoat: 1, emissive: 0x600000, emissiveIntensity: 0.4 });
    for (const s of [-1, 1]) {
      const lamp = new SphereGeometry(1, 20, 12); lamp.scale(0.085, 0.04, 0.035); lamp.rotateY(s * 0.32); lamp.rotateX(-0.35); add(lens, lamp, s * 0.33, 0.61, 1.2);
      const surround = new TorusGeometry(0.07, 0.008, 8, 28); surround.scale(1.25, 0.62, 1); surround.rotateY(s * 0.32); surround.rotateX(-0.35); add(black, surround, s * 0.33, 0.61, 1.205);
      add(red, box(0.05, 0.12, 0.025, 0.01), s * 0.47, 0.52, -1.215);
    }
    add(chrome, box(0.12, 0.035, 0.012, 0.005), 0, 0.7, 1.15);
    add(chrome, box(0.055, 0.1, 0.012, 0.004), 0.4, 0.37, 0.52);           // accelerator and brake
    add(chrome, box(0.075, 0.08, 0.012, 0.004), 0.25, 0.39, 0.52);
    this.collect(parts, this.bodywork); this.screen = this.bodywork.children.find((o) => o instanceof Mesh && o.material === glass) as Mesh;

    // Steering wheel turns on its own axis.
    const rim = new Map<Material, BufferGeometry[]>(); parts.clear();
    add(rubber, new TorusGeometry(0.165, 0.014, 12, 44)); const hub = new CylinderGeometry(0.042, 0.05, 0.03, 24); hub.rotateX(Math.PI / 2); add(black, hub);
    for (const a of [Math.PI / 2, Math.PI * 1.18, -Math.PI * 0.18]) { const spoke = box(0.13, 0.022, 0.012, 0.005); spoke.translate(0.09, 0, 0); spoke.rotateZ(a); add(black, spoke); }
    parts.forEach((v, k) => rim.set(k, v)); this.collect(rim, this.steering);
    const column = new Group(); column.position.copy(SEAT.wheel); column.add(this.steering);
    const post = new Mesh(new CylinderGeometry(0.02, 0.026, 0.42, 14), black); post.rotation.x = Math.PI / 2; post.position.z = -0.21; column.add(post); this.bodywork.add(column);
    column.rotation.set(SEAT.tilt, Math.PI, 0);

    for (const front of [true, false]) for (const s of [-1, 1]) {
      const turn = new Group(), spin = new Group(); turn.position.set(s * TRACK, WHEEL, front ? AXLE_FRONT : AXLE_REAR); turn.add(spin);
      parts.clear();
      const w = 0.095, tyre = new LatheGeometry([[0.128, -w * 0.72], [0.15, -w * 0.95], [0.195, -w], [0.219, -w * 0.82], [0.228, -w * 0.5], [WHEEL, 0], [0.228, w * 0.5], [0.219, w * 0.82], [0.195, w], [0.15, w * 0.95], [0.128, w * 0.72]].map(([a, b]) => new Vector2(a, b)), 44); tyre.rotateZ(-Math.PI / 2);
      add(rubber, tyre);
      for (let i = 0; i < 36; i++) { const lug = box(0.13, 0.008, 0.012, 0.003); lug.rotateY(i % 2 ? 0.35 : -0.35); lug.translate(0, 0.2285, 0); lug.rotateX((i / 36) * Math.PI * 2); add(rubber, lug); }
      const hubcap = new LatheGeometry([[0, 0.05], [0.03, 0.05], [0.036, 0.034], [0.07, 0.03], [0.112, 0.045], [0.13, 0.062], [0.134, 0.05]].map(([a, b]) => new Vector2(a, b)), 36); hubcap.rotateZ(-s * Math.PI / 2); add(chrome, hubcap);
      for (let i = 0; i < 7; i++) { const slot = box(0.006, 0.05, 0.018, 0.003); slot.translate(s * 0.042, 0.085, 0); slot.rotateX((i / 7) * Math.PI * 2); add(black, slot); }
      const drum = new CylinderGeometry(0.128, 0.128, 0.1, 28); drum.rotateZ(Math.PI / 2); add(black, drum, -s * 0.03, 0, 0);
      this.collect(parts, spin); this.group.add(turn); this.wheels.push({ spin, turn, front });
    }
    if (golfers) { const bag = golfBag(); bag.position.set(0.24, 0.6, -0.93); bag.rotation.x = -0.13; this.bodywork.add(bag); }
    this.group.add(this.bodywork);
    this.group.traverse((o) => { if (o instanceof Mesh) { o.castShadow = o.receiveShadow = o.material !== glass; } });
  }

  /** Another cart in a different colour that shares this one's shapes. Dents would show on both, so this one must stay in the barn. */
  twin(colour: number): Twin {
    const group = this.group.clone(), mine: Object3D[] = [], theirs: Object3D[] = [], paint = (this.paint as MeshPhysicalMaterial).clone(); paint.color.set(colour); this.group.traverse((o) => { mine.push(o); }); group.traverse((o) => { theirs.push(o); if (o instanceof Mesh) { if (o.material === this.paint) o.material = paint; o.castShadow = false; } });
    const same = (o: Object3D) => theirs[mine.indexOf(o)], wheels = this.wheels.map((w) => ({ spin: same(w.spin), turn: same(w.turn), front: w.front })), steering = same(this.steering);
    return { group, pose: (roll, steer) => { for (const w of wheels) { w.spin.rotation.x = roll; if (w.front) w.turn.rotation.y = steer; } steering.rotation.z = -steer * 2.6; }, dispose: () => paint.dispose() };
  }
  /** One mesh per material keeps the cart to a handful of draw calls. */
  private collect(parts: Map<Material, BufferGeometry[]>, into: Group): void {
    parts.forEach((list, m) => { const g = mergeGeometries(list.map((q) => { if (!q.getAttribute('uv')) q.setAttribute('uv', new BufferAttribute(new Float32Array(q.getAttribute('position').count * 2), 2)); return q; })); if (g) into.add(new Mesh(g, m)); });
    parts.clear();
  }

  /** `roll` is how far the wheels have turned and `steer` the front wheels' angle, both in radians. */
  pose(roll: number, steer: number): void {
    for (const w of this.wheels) { w.spin.rotation.x = roll; if (w.front) w.turn.rotation.set(0, steer, w.turn.position.x > 0 ? this.bent : this.bent * -0.4); }
    this.steering.rotation.z = -steer * 2.6;
  }

  /** Pushes the bodywork in around `at`, along `push`, by up to `deep` metres. Both are in the cart's own frame. */
  dent(at: Vector3, push: Vector3, deep: number): void {
    const v = new Vector3(), reach = 0.42 + deep * 0.9;
    for (const o of this.bodywork.children) {
      if (!(o instanceof Mesh)) continue;
      const g = o.geometry as BufferGeometry, p = g.getAttribute('position') as BufferAttribute; if (!this.straight.has(g)) this.straight.set(g, Float32Array.from(p.array));
      let moved = false;
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i); const d = v.distanceTo(at); if (d > reach * 1.9) continue;
        // Sheet metal buckles unevenly, but every copy of a corner must go the same way or the panels split.
        const k = deep * Math.exp(-((d / reach) ** 2)) * (0.72 + 0.4 * Math.sin(v.x * 17 + v.y * 11) * Math.sin(v.z * 14 - v.y * 9)); moved = true;
        p.setXYZ(i, v.x + push.x * k, v.y + push.y * k, v.z + push.z * k);
      }
      if (moved) p.needsUpdate = true;
    }
    if (this.screen && deep > 0.07) this.screen.visible = false;
    this.bent = Math.min(0.3, this.bent + deep * 0.5);
  }
  /** Back to the state it left the cart barn in. */
  mend(): void {
    this.straight.forEach((a, g) => { const p = g.getAttribute('position') as BufferAttribute; p.array.set(a); p.needsUpdate = true; });
    if (this.screen) this.screen.visible = true; this.bent = 0;
  }
}

const smooth = (a: number, b: number, v: number): number => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

function shell(side: Shape, width: number, bevel: number, bend: (p: Vector3) => void): BufferGeometry {
  const g = new ExtrudeGeometry(side, { depth: width - bevel * 2, steps: 14, bevelEnabled: true, bevelSize: bevel * 0.6, bevelThickness: bevel, bevelSegments: 6, curveSegments: 18, bevelOffset: -bevel * 0.6 });
  g.translate(0, 0, -(width - bevel * 2) / 2); g.rotateY(-Math.PI / 2);
  const p = g.getAttribute('position'), v = new Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); bend(v); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals();
  return crease(g);
}

/** Averages normals between faces that meet at a shallow angle, so curves look smooth and corners stay sharp. */
function crease(g: BufferGeometry, limit = 0.72): BufferGeometry {
  const p = g.getAttribute('position'), n = p.count, face = new Float32Array(n * 3), at = new Map<string, number[]>();
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  for (let i = 0; i < n; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2); b.sub(a); c.sub(a); b.cross(c);
    for (let k = 0; k < 3; k++) { face.set([b.x, b.y, b.z], (i + k) * 3); const key = `${Math.round(p.getX(i + k) * 2e3)},${Math.round(p.getY(i + k) * 2e3)},${Math.round(p.getZ(i + k) * 2e3)}`; const l = at.get(key); if (l) l.push(i + k); else at.set(key, [i + k]); }
  }
  const out = new Float32Array(n * 3);
  at.forEach((list) => { for (const i of list) {
    a.fromArray(face, i * 3); const la = a.length() || 1; c.set(0, 0, 0);
    for (const j of list) { b.fromArray(face, j * 3); if (b.dot(a) > limit * la * b.length()) c.add(b); }
    c.normalize(); out.set([c.x, c.y, c.z], i * 3);
  } });
  g.setAttribute('normal', new BufferAttribute(out, 3));
  return g;
}

export function golfBag(): Group {
  const g = new Group(), fabric = new MeshStandardMaterial({ color: 0x23313f, roughness: 0.85 }), trim = new MeshStandardMaterial({ color: 0xd9d3c4, roughness: 0.7 }), dark = new MeshStandardMaterial({ color: 0x101113, roughness: 0.9 });
  const tube = new CylinderGeometry(0.125, 0.115, 0.84, 28, 8, true), p = tube.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (1 + 0.05 * Math.sin(p.getY(i) * 9)));
  tube.computeVertexNormals(); tube.translate(0, 0.42, 0); g.add(new Mesh(tube, fabric));
  const cuff = (y: number, m: Material, r: number, h: number) => { const c = new Mesh(new CylinderGeometry(r, r, h, 28), m); c.position.y = y; g.add(c); };
  cuff(0.83, trim, 0.131, 0.045); cuff(0.02, dark, 0.122, 0.06); cuff(0.852, dark, 0.118, 0.008);
  const pocket = (w: number, h: number, d: number, x: number, y: number, z: number) => { const b = new Mesh(new RoundedBoxGeometry(w, h, d, 3, 0.025), fabric); b.position.set(x, y, z); g.add(b); const zip = new Mesh(new RoundedBoxGeometry(w * 0.8, 0.008, 0.006, 2, 0.002), trim); zip.position.set(x, y + h * 0.36, z - d / 2); g.add(zip); };
  pocket(0.2, 0.3, 0.09, 0, 0.22, -0.125); pocket(0.17, 0.2, 0.07, 0, 0.52, -0.12);
  const set: [string, number][] = [['dr', 10.5], ['3w', 15], ['hy', 22], ['5i', 27], ['7i', 34], ['9i', 42], ['pw', 46], ['sw', 56]];
  set.forEach(([id, loft], i) => {
    const club = buildClub(clubSpec(id, loft)), a = (i / set.length) * Math.PI * 2, woods = i < 3;
    // Upside down in the bag, heads at the top.
    club.rotation.set(Math.PI + Math.cos(a) * 0.05, a * 1.7, Math.sin(a) * 0.05); club.position.set(Math.cos(a) * 0.055, woods ? 0.08 : 0.04, Math.sin(a) * 0.055);
    g.add(club);
  });
  return fuse(g);
}

