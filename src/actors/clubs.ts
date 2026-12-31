import {
  BufferGeometry, CapsuleGeometry, CylinderGeometry, DataTexture, Float32BufferAttribute, Group, LatheGeometry, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshPhysicalMaterial, MeshStandardMaterial,
  NoColorSpace, RepeatWrapping, Vector2, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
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
/** Brushed, a little darker: wedges and the soles of woods. */
const RAW = new MeshStandardMaterial({ color: 0x8d9094, metalness: 1, roughness: 0.36 });
/** The tread of a grip: small diamonds with a plain band now and then. */
function tread(): DataTexture {
  const n = 64, d = new Uint8Array(n * n * 4); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const a = (((x + y) % 8) + 8) % 8, b = (((x - y) % 8) + 8) % 8, v = y < 5 ? 190 : a < 2 || b < 2 ? 70 : 220; d.set([v, v, v, 255], (y * n + x) * 4); }
  const t = new DataTexture(d, n, n); t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.colorSpace = NoColorSpace; t.anisotropy = 4; t.repeat.set(3, 9); t.needsUpdate = true; return t;
}
const TREAD = tread(), RUBBER = new MeshStandardMaterial({ color: 0x1c1d20, roughness: 0.88, bumpMap: TREAD, bumpScale: 0.6 });
const FERRULE = new MeshStandardMaterial({ color: 0x0c0c0e, roughness: 0.35 });
const GLOSS = new MeshPhysicalMaterial({ color: 0x0d1014, metalness: 0.2, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.06 });
const ACCENT = new MeshStandardMaterial({ color: 0x9d2020, roughness: 0.4 });
const WHITE = new MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.4 });

/**
 * A club with the butt of the grip at the origin and the shaft running down -y.
 * The face looks along +x (the target) and the toe points along +z (away from the player).
 */
export function buildClub(spec: ClubSpec, plain = false): Group {
  const g = new Group(), L = spec.length, putter = spec.kind === 'putter';
  const grip = new Mesh<BufferGeometry>(new LatheGeometry([[0, 0], [0.0125, 0.001], [0.0135, 0.004], [0.0132, 0.02], [0.0118, 0.13], [0.0102, 0.262], [0.0088, 0.268], [0, 0.268]].map(([r, y]) => new Vector2(r, -y)).reverse(), 14), RUBBER);
  if (putter) { grip.geometry.dispose(); grip.geometry = paddle(); }
  // Woods have a smooth dark shaft with a band below the grip. A steel one narrows in steps, a hand's width apart.
  const wood = spec.kind === 'driver' || spec.kind === 'wood' || spec.kind === 'hybrid', END = -(L - 0.062), r = (y: number) => mix(0.0074, putter ? 0.0060 : 0.0047, Math.min(1, Math.max(0, (-0.26 - y) / (L - 0.34)))), rod: Vector2[] = [];
  if (wood || putter || plain) rod.push(new Vector2(r(END), END), new Vector2(r(-0.24), -0.24)); else { rod.push(new Vector2(r(END), END)); for (let y = END + 0.14; y < -0.32; y += 0.042) rod.push(new Vector2(r(y - 0.042), y), new Vector2(r(y), y + 0.0012)); rod.push(new Vector2(0.0074, -0.24)); }
  g.add(grip, new Mesh(new LatheGeometry(rod, 12), wood ? GLOSS : STEEL));
  const ring = (y: number, long: number, wide: number, m: MeshStandardMaterial) => { const c = new Mesh(new CylinderGeometry(r(y) + wide, r(y) + wide, long, 14, 1, true), m); c.position.y = y; g.add(c); };
  if (wood && !plain) { ring(-0.33, 0.05, 0.00012, WHITE); ring(-0.366, 0.006, 0.00012, ACCENT); ring(-0.378, 0.003, 0.00012, WHITE); }
  if (!plain) { const cap = new Mesh(new CylinderGeometry(0.0062, 0.0062, 0.0006, 16), ACCENT); cap.position.y = 0.0004; g.add(cap); }
  const collar = new Mesh(new LatheGeometry([[0.0066, -0.012], [0.0067, -0.006], [0.0063, 0.004], [r(END) + 0.0002, 0.014]].map(([a, y]) => new Vector2(a, y)), 14), FERRULE); collar.position.y = -(L - 0.066) + 0.004; g.add(collar);
  const head = headFor(spec, plain);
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

/** Skins a row of rings that all have the same number of points, sharp where `crease` degrees or more meet. Each ring may close on itself. */
function skin(rings: Vector3[][], crease: number, caps: [boolean, boolean], pick: (ring: number, point: number) => boolean = () => true): BufferGeometry {
  const at: number[] = [], n = rings[0].length, tri = (a: Vector3, b: Vector3, c: Vector3) => at.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < n; i++) { if (!pick(j, i)) continue; const k = (i + 1) % n, [a, b, c, d] = [rings[j][i], rings[j][k], rings[j + 1][k], rings[j + 1][i]]; if (a.distanceToSquared(b) > 1e-14) tri(a, b, c); if (c.distanceToSquared(d) > 1e-14) tri(a, c, d); }
  [rings[0], rings[rings.length - 1]].forEach((r, e) => { if (!caps[e]) return; const m = r.reduce((s, p) => s.add(p), new Vector3()).divideScalar(n); for (let i = 0; i < n; i++) if (e) tri(m, r[i], r[(i + 1) % n]); else tri(m, r[(i + 1) % n], r[i]); });
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(at, 3)); return toCreasedNormals(g, (crease * Math.PI) / 180);
}
/** Thin dark lines and marks a hair above a flat face, each two triangles: middle, half its width along z and half its height along y. */
function marks(list: [x: number, y: number, z: number, half: number, tall: number][], up: boolean, turn = 0): BufferGeometry {
  const at: number[] = [], nor: number[] = [], c = Math.cos(turn), s = Math.sin(turn);
  for (const [x, y, z, w, h] of list) { const q = [[-w, -h], [w, -h], [w, h], [-w, h]].map(([a, b]) => (up ? [x - b, y, z + a] : [x * c - (y + b) * s, x * s + (y + b) * c, z + a])); for (const i of [0, 2, 1, 0, 3, 2]) { at.push(...q[i]); nor.push(...(up ? [0, 1, 0] : [c, s, 0])); } }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(at, 3)); g.setAttribute('normal', new Float32BufferAttribute(nor, 3)); return g;
}
const ease = (a: number, b: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, mix = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Reads a curve given as a few [place, value] pairs. */
const along = (list: readonly (readonly [number, number])[], x: number): number => { let i = 1; while (i < list.length - 1 && x > list[i][0]) i++; const [a, p] = list[i - 1], [b, q] = list[i]; return mix(p, q, ease(a, b, x)); };

/** Heads are drawn with the sole at y = 0, the heel at z = 0 and the toe toward +z. */
function headFor(spec: ClubSpec, plain: boolean): Group {
  const g = new Group(), loft = (spec.loft * Math.PI) / 180, put = (geo: BufferGeometry, m: MeshStandardMaterial) => g.add(new Mesh(geo, m));
  const lean = ((90 - spec.lie) * Math.PI) / 180, up = new Vector3(0, Math.cos(lean), -Math.sin(lean)), over = new Vector3(0, Math.sin(lean), Math.cos(lean));
  if (spec.kind === 'iron' || spec.kind === 'wedge') {
    /*
     * One skin from the neck to the toe. Seen from the front it has a low heel and a high toe; cut across, a thin top line, a wide
     * sole that is round from front to back, and behind the face a hollow with a rim round it. A wedge is taller and solid.
     */
    const wedge = spec.kind === 'wedge', N = 26, HEEL = 0.013, TOE = 0.0805, high = wedge ? 0.057 : mix(0.052, 0.056, ease(20, 44, spec.loft)), sole = wedge ? 0.022 : mix(0.0165, 0.0195, ease(20, 44, spec.loft));
    const cut = (z: number): Vector3[] => {
      const t = (z - HEEL) / (TOE - HEEL), end = Math.sqrt(1 - 0.985 * Math.max(0, (t - (wedge ? 0.64 : 0.72)) / (wedge ? 0.36 : 0.28)) ** 2.4), top = mix(0.0285, high, Math.min(1, t / 0.86)) + 0.0012 * Math.sin(Math.min(1, t / 0.86) * Math.PI), low = 0.0045 * ((t - 0.5) / 0.5) ** 2, mid = mix(low, top, 0.44), b = mid - (mid - low) * end, h = mid + (top - mid) * end;
      const thick = along([[0, 0.0085], [0.2, 0.0052], [1, 0.0046]], t) * mix(0.6, 1, end), deep = sole * along([[0, 0.72], [0.35, 1], [1, 0.9]], t) * mix(0.35, 1, end), hollow = wedge ? 0 : 0.0042 * ease(0.1, 0.22, t) * (1 - ease(0.84, 0.95, t)), rim = 0.0065, back = (y: number) => mix(deep, thick, Math.min(1, Math.max(0, (y - b) / (h - b) / (wedge ? 0.86 : 0.62)) ** (wedge ? 0.75 : 0.5)));
      // Round from the leading edge, up the face, over the top line, down the back and along the sole. Depths are behind the face.
      const p: [number, number][] = [[0.0010, b + 0.0022], [0, b + 0.0040], [0, mix(b, h, 0.3)], [0, mix(b, h, 0.6)], [0, h - 0.0022], [0.0004, h - 0.0008], [0.0014, h - 0.0001], [thick - 0.0014, h - 0.0001], [thick - 0.0003, h - 0.0009]];
      const floor = b + 0.0135 * mix(0.6, 1, end), roof = h - rim; p.push([back(roof + 0.001), roof + 0.001], [back(roof) - hollow, roof - 0.0006], [back(mix(floor, roof, 0.75)) - hollow, mix(floor, roof, 0.75)], [back(mix(floor, roof, 0.5)) - hollow, mix(floor, roof, 0.5)], [back(mix(floor, roof, 0.25)) - hollow * 1.2, mix(floor, roof, 0.25)], [back(floor) - hollow * 1.4, floor + 0.0006], [back(floor), floor - 0.001]);
      p.push([mix(back(floor), deep, 0.7), mix(floor, b + 0.007, 0.6)], [deep - 0.0002, b + 0.0072], [deep - 0.0003, b + 0.0055], [deep - 0.0016, b + 0.0034], [deep * 0.78, b + 0.0016], [deep * 0.6, b + 0.0005], [deep * 0.42, b], [deep * 0.24, b + 0.0002], [0.0030, b + 0.0006], [0.0018, b + 0.0012]);
      return p.map(([x, y]) => new Vector3(0.004 - x - y * Math.tan(loft) * 1 + 0.004 * Math.tan(loft), y, z));
    };
    const heel = cut(HEEL), way = heel.map(() => 0); let whole = 0; heel.forEach((p, i) => { way[i] = whole; whole += p.distanceTo(heel[(i + 1) % N]); });
    const ring = (h: number, r: number): Vector3[] => Array.from({ length: N }, (_, i) => { const a = -Math.PI / 2 + (way[i] / whole) * Math.PI * 2, c = up.clone().multiplyScalar(h); return c.addScaledVector(over, Math.sin(a) * r).add(new Vector3(Math.cos(a) * r - 0.001, 0, 0)); });
    const neck = ring(0.034, 0.0066), rings: Vector3[][] = [ring(0.059, 0.0063), ring(0.045, 0.0064), neck];
    for (const t of plain ? [0.5] : [0.15, 0.32, 0.5, 0.68, 0.85]) { const k = ease(0, 1, t); rings.push(neck.map((p, i) => { const q = p.clone().lerp(heel[i], k); q.y -= 0.003 * Math.sin(t * Math.PI); return q; })); }
    const steps = plain ? 5 : 24; for (let k = 0; k <= steps; k++) { const t = k / steps; rings.push(cut(mix(HEEL, TOE, t < 0.5 ? t * 1.44 : 0.72 + 0.28 * Math.sin(((t - 0.5) * Math.PI))))); }
    put(skin(rings, 34, [false, true]), wedge ? RAW : SATIN);
    if (plain) return g;
    const face = (y: number): number => 0.00415 - y * Math.tan(loft) + 0.004 * Math.tan(loft), line = (y: number, z: number, w: number): [number, number, number, number, number] => { const x = face(y); return [x * Math.cos(loft) + y * Math.sin(loft), -x * Math.sin(loft) + y * Math.cos(loft), z, w, 0.00036]; };
    put(marks(Array.from({ length: wedge ? 12 : 10 }, (_, i) => { const y = 0.0062 + i * 0.0034, from = Math.max(0.018, HEEL + (TOE - HEEL) * 0.86 * ((y + 0.0045 - 0.0285) / (high - 0.0285))), to = 0.062; return line(y, (from + to) / 2, (to - from) / 2); }), false, loft), FERRULE);
    if (!wedge) {
      // The badge in the hollow.
      const at = cut(0.046), low = at[13], high_ = at[11], turn = Math.atan2(low.x - high_.x, high_.y - low.y), bar = (tall: number, long: number, out: number, m: MeshStandardMaterial) => { const b = new RoundedBoxGeometry(0.0014, tall, long, 2, 0.0005); b.rotateZ(turn); b.translate((low.x + high_.x) / 2 - out, (low.y + high_.y) / 2, 0.046); put(b, m); };
      bar(0.0085, 0.028, 0, GLOSS); bar(0.0014, 0.02, 0.0002, ACCENT);
    }
  } else if (spec.kind === 'putter') {
    // A milled blade: a thick face, a low flange with a line on it, and weight at the heel and the toe.
    const FROM = -0.037, TO = 0.077, TALL = 0.0255, DEEP = 0.029, X = 0.004, cut = (z: number): Vector3[] => {
      const e = Math.min(z - FROM, TO - z), r = Math.sqrt(Math.max(0, 1 - (1 - Math.min(1, e / 0.005)) ** 2)), bump = 1 - ease(0.0185, 0.0225, e), h = mix(TALL * 0.6, TALL - 0.0035 * ease(0.05, 0.0, z - FROM), mix(0.55, 1, r)), b = 0.0016 * (1 - r) + 0.0012 * Math.abs((z - 0.02) / 0.057) ** 2, deep = mix(DEEP * 0.7, DEEP, r), floor = mix(0.0068, 0.0165, bump), wall = mix(0.0095, 0.0175, bump);
      const p: [number, number][] = [[0.0008, b + 0.0008], [0, b + 0.002], [0, h * 0.5], [0, h - 0.0012], [0.0005, h - 0.0003], [0.0014, h], [0.0068, h], [0.0078, h - 0.0004], [0.0083, h - 0.0014], [mix(0.0084, wall, bump), mix(floor + 0.002, h - 0.004, bump * 0.6)], [mix(0.0088, wall + 0.001, bump), floor + 0.0005], [mix(0.0100, wall + 0.002, bump), floor], [deep - 0.0014, floor - 0.0006], [deep - 0.0003, floor - 0.0014], [deep, floor - 0.0026], [deep - 0.0008, b + 0.0022], [deep - 0.0045, b + 0.0006], [deep * 0.55, b], [0.004, b + 0.0002]];
      return p.map(([x, y]) => new Vector3(X - x - y * Math.tan(loft), y, z));
    };
    const list = plain ? [FROM, FROM + 0.004, TO - 0.004, TO] : [0, 0.0006, 0.0017, 0.0033, 0.005, 0.012, 0.0185, 0.0198, 0.0212, 0.0225].map((e) => FROM + e).concat([0.0, 0.02, 0.04], [0.0225, 0.0212, 0.0198, 0.0185, 0.012, 0.005, 0.0033, 0.0017, 0.0006, 0].map((e) => TO - e));
    put(skin(list.map(cut), 32, [true, true]), SATIN);
    // The bent neck, from the shaft down into the heel.
    const neck = [[0.059, 0.0062], [0.052, 0.0062], [0.050, 0.0066], [0.036, 0.0068]].map(([h, r]) => Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * Math.PI * 2; return up.clone().multiplyScalar(h).addScaledVector(over, Math.sin(a) * r).add(new Vector3(Math.cos(a) * r, 0, 0)); }));
    const post = (y: number, x: number, w: number, d: number) => Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), k = 1 / Math.max(Math.abs(c), Math.abs(s)) ** 0.75; return new Vector3(x + c * k * w, y, -up.y * 0 + s * k * d - 0.0085); });
    neck.push(post(0.031, -0.0005, 0.0058, 0.0062), post(0.0245, -0.003, 0.0052, 0.0070), post(0.018, -0.003, 0.0052, 0.0070)); put(skin(neck, 32, [true, false]), SATIN);
    if (!plain) { put(marks([[-0.0155, 0.0066, 0.02, 0.0007, 0.0085]], true), WHITE); put(marks(Array.from({ length: 6 }, (_, i): [number, number, number, number, number] => { const y = 0.0055 + i * 0.0028, x = X + 0.00012 - y * Math.tan(loft); return [x * Math.cos(loft) + y * Math.sin(loft), -x * Math.sin(loft) + y * Math.cos(loft), 0.02, 0.018, 0.0002]; }), false, loft), FERRULE); }
  } else {
    /*
     * Woods, cut across from the face to the back: wide and tall just behind the face, then round at the rear with the crown coming
     * down to a skirt. The crown is gloss, and the sole metal.
     */
    const driver = spec.kind === 'driver', hybrid = spec.kind === 'hybrid', W = driver ? 0.121 : hybrid ? 0.098 : 0.104, D = driver ? 0.112 : hybrid ? 0.062 : 0.086, H = driver ? 0.062 : hybrid ? 0.038 : 0.041, N = plain ? 16 : 40, mid = driver ? 0.0455 : hybrid ? 0.036 : 0.0385, X = 0.006;
    const cut = (s: number, inset = 0): Vector3[] => {
      const wide = (W / 2) * (s < 0.36 ? mix(0.845, 1, Math.sin((s / 0.36) * Math.PI * 0.5)) : Math.max(0, 1 - ((s - 0.36) / 0.64) ** 2.3) ** 0.44) - inset, crown = H * (s < 0.2 ? mix(0.93, 1, Math.sin((s / 0.2) * Math.PI * 0.5)) : 1 - 0.60 * ((s - 0.2) / 0.8) ** 2.1), sole = H * (0.03 * (1 - ease(0, 0.16, s)) + 0.27 * ease(0.35, 1, s) ** 1.6), seam = mix(H * 0.40, mix(crown, sole, 0.55), ease(0, 0.4, s)), shift = mid + 0.004 * ease(0.1, 0.8, s) * (driver ? 1 : 0.5);
      return Array.from({ length: N }, (_, i) => {
        const a = (i / N) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), top = q >= 0, e = top ? 0.86 : 0.78, z = Math.sign(c) * Math.abs(c) ** (top ? 0.9 : 0.72) * wide, y = seam + (top ? (crown - seam - inset) * q ** e : -(seam - sole - inset) * (-q) ** e);
        // The toe stands a little higher than the heel, and the face is round from side to side and from top to bottom.
        const tilt = 1 + 0.07 * (z / (W / 2)) * (top ? 1 : 0), yy = y * tilt, front = 1 - ease(0, 0.5, s), roll = (yy - H * 0.45) / (H * 0.5), bulge = z / (W * 0.42);
        return new Vector3(X - s * D - front * (0.0034 * bulge * bulge + 0.0014 * roll * roll + (yy - 0.018) * Math.tan(loft)), yy, z + shift);
      });
    };
    const steps = plain ? 6 : 20, row = [cut(0, 0.0014), cut(0.004, 0.0004), ...Array.from({ length: steps }, (_, k) => cut(0.016 + 0.984 * Math.sin((((k + 1) / steps) * Math.PI) / 2) ** (driver ? 1.15 : 1.25)))];
    row[row.length - 1] = row[row.length - 1].map((p) => p.clone().setZ(mid + (p.z - mid) * 0.05));
    const crown = (_: number, i: number) => i < N / 2;
    put(skin(row.slice(1), 40, [false, false], crown), GLOSS); put(skin(row.slice(1), 40, [false, false], (j, i) => !crown(j, i)), RAW);
    // The face is its own plate: rings shrink toward the middle, so it keeps its roll and bulge.
    const plate = [0.02, 0.35, 0.7, 1].map((k) => row[0].map((p) => { const y = mix(H * 0.45, p.y, k), z = mix(mid, p.z, k), roll = (y - H * 0.45) / (H * 0.5), bulge = (z - mid) / (W * 0.42); return new Vector3(X - (0.0034 * bulge * bulge + 0.0014 * roll * roll + (y - 0.018) * Math.tan(loft)), y, z); }));
    put(skin([...plate, row[1]], 30, [true, false]), SATIN);
    if (!plain) {
      const on = (y: number, z: number, w: number): [number, number, number, number, number] => { const roll = (y - H * 0.45) / (H * 0.5), x = X + 0.00025 - (0.0014 * roll * roll + (y - 0.018) * Math.tan(loft)) - 0.0034 * ((z - mid) / (W * 0.42)) ** 2 + 0.0004; return [x * Math.cos(loft) + y * Math.sin(loft), -x * Math.sin(loft) + y * Math.cos(loft), z, w, 0.0004]; }, rows = driver ? 8 : 6, gap = (H * 0.62) / rows;
      put(marks(Array.from({ length: rows }, (_, i) => i).flatMap((i) => (driver ? [on(H * 0.17 + i * gap, mid - 0.027, 0.0085), on(H * 0.17 + i * gap, mid + 0.027, 0.0085)] : [on(H * 0.17 + i * gap, mid, 0.024)])), false, loft), FERRULE);
      // A mark on the crown to aim with, and weights in the sole.
      const top = row[2][Math.round(N / 4)]; const aim = new CapsuleGeometry(0.0009, 0.007, 2, 6); aim.rotateZ(Math.PI / 2); aim.translate(top.x - 0.006, top.y + 0.0004, mid); put(aim, WHITE);
      for (const j of driver ? [6, 15] : [6]) { const [a, q, b] = [row[j - 1], row[j], row[j + 1]].map((c) => c[Math.round(N * 0.75)]), w = new CylinderGeometry(0.0068, 0.0068, 0.0012, 20); w.rotateZ(Math.atan2(a.y - b.y, a.x - b.x)); w.translate(q.x, q.y, q.z); put(w, ACCENT); }
    }
    const neck = [[0.059, 0.0064], [0.045, 0.0066], [0.03, 0.0072], [0.018, 0.0082], [0.006, 0.0088]].map(([h, r]) => Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * Math.PI * 2; return up.clone().multiplyScalar(h).addScaledVector(over, Math.sin(a) * r).add(new Vector3(Math.cos(a) * r - 0.010 * ease(0.05, 0.02, h), 0, 0.013 * ease(0.034, 0.006, h))); }));
    put(skin(neck, 40, [false, false]), GLOSS);
  }
  return g;
}
