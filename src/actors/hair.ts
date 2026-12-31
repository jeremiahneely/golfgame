import { BufferAttribute, BufferGeometry, Color, DataTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, MathUtils, Matrix4, Mesh, MeshPhysicalMaterial, type MeshStandardMaterial, Quaternion, RGBAFormat, RepeatWrapping, SRGBColorSpace, Vector3 } from 'three';
import type { Cut, Look } from '../people/look';
import { rng } from '../physics/types';

const { smoothstep, lerp, clamp, degToRad: rad } = MathUtils;

/**
 * Hair, whiskers and knitted hats, grown from the shape of the head itself. Every one is a sheet that starts at the crown,
 * stands off the scalp by as much as the cut is thick, and thins out to nothing along the hairline.
 */

/** What the hair looks like in daylight. The stored colours are a good deal lighter than hair in the sun. */
export const hairColour = (l: Pick<Look, 'hair'>): Color => { const c = new Color(l.hair), y = 0.3 * c.r + 0.59 * c.g + 0.11 * c.b; return c.multiplyScalar(0.4 + 0.32 * y); };

let STRANDS: DataTexture | undefined;
/** Fine strands along the picture's height: brightness in the colour, and gaps between them in the alpha. */
function strands(): DataTexture {
  if (STRANDS) return STRANDS;
  const W = 256, H = 256, r = rng(77), d = new Uint8Array(W * H * 4);
  const layer = (across: number, along: number) => {
    const g = Array.from({ length: across * along }, () => r()), at = (i: number, j: number) => g[((j % along) + along) % along * across + ((i % across) + across) % across];
    return (x: number, y: number) => { const u = (x / W) * across, v = (y / H) * along, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b); return lerp(lerp(at(i, j), at(i + 1, j), s), lerp(at(i, j + 1), at(i + 1, j + 1), s), t); };
  };
  const fine = layer(128, 5), mid = layer(48, 4), wide = layer(12, 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    // The strands lean a little, so that no two rows of them line up.
    const q = x + 7 * Math.sin((y / H) * Math.PI * 2), k = 0.45 * fine(q, y) + 0.35 * mid(q, y) + 0.2 * wide(q, y), i = (y * W + x) * 4, v = Math.round(255 * clamp(0.36 + 0.92 * k, 0, 1));
    d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = Math.round(255 * clamp(0.36 + 0.9 * (0.6 * fine(q + 40, y) + 0.4 * mid(q, y + 30)), 0, 1));
  }
  const t = STRANDS = new DataTexture(d, W, H, RGBAFormat); t.colorSpace = SRGBColorSpace; t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
/** One material serves hair, tail and beard, so changing golfer needs no new shader. */
export function strandMaterial(): MeshStandardMaterial {
  return new MeshPhysicalMaterial({ map: strands(), bumpMap: strands(), bumpScale: 1.1, vertexColors: true, roughness: 0.68, specularIntensity: 0.3, side: DoubleSide, alphaTest: 0.3, alphaToCoverage: true });
}

// ---------------------------------------------------------------- the head underneath
const MIDDLE = new Vector3(0, 1.735, 0.055), ACROSS = 90, UPWARD = 46, LOW = -50, CROWN = 0.114, STEP_UP = (90 - LOW) / (UPWARD - 1), cross = new Vector3(), edge = new Vector3(), off = new Vector3();
/** How far the scalp is from the middle of the head, all the way round (from the face) and from the nape to the crown. */
export class Skull {
  private readonly r = new Float32Array(ACROSS * UPWARD);
  /** How high the skin goes, in degrees: it is cut away where every cap hides it. */
  private readonly brink = new Float32Array(ACROSS); private readonly paint = new Float32Array(ACROSS * UPWARD * 2);
  constructor(skin: BufferGeometry) {
    const p = skin.attributes.position, idx = skin.index!.array, A = new Vector3(), B = new Vector3(), C = new Vector3(), n = new Vector3(), d = new Vector3(), { r, paint } = this, tex = skin.attributes.uv, STEP = STEP_UP, up = (v: Vector3) => (Math.asin(v.y / v.length()) * 180) / Math.PI, turn = (v: Vector3) => (Math.atan2(v.x, v.z) / (Math.PI * 2)) * ACROSS;
    for (let k = 0; k < idx.length; k += 3) {
      A.fromBufferAttribute(p, idx[k]); B.fromBufferAttribute(p, idx[k + 1]); C.fromBufferAttribute(p, idx[k + 2]);
      // Without the ears, and without the mouth and the eye sockets, which face inward.
      if (Math.min(A.y, B.y, C.y) < 1.6 || [A, B, C].some((v) => Math.abs(v.x) > 0.078 && v.y < 1.768 && v.y > 1.68)) continue;
      for (const v of [A, B, C]) v.sub(MIDDLE); n.crossVectors(B.clone().sub(A), C.clone().sub(A)); const plane = n.dot(A); if (plane <= 0) continue;
      const ups = [up(A), up(B), up(C)], first = turn(A), turns = [first, ...[B, C].map((v) => { const t = turn(v); return t - first > ACROSS / 2 ? t - ACROSS : t - first < -ACROSS / 2 ? t + ACROSS : t; })];
      for (let j = Math.max(0, Math.ceil((Math.min(...ups) - LOW) / STEP - 0.2)); j <= Math.min(UPWARD - 1, (Math.max(...ups) - LOW) / STEP + 0.2); j++) for (let i = Math.ceil(Math.min(...turns) - 0.2); i <= Math.max(...turns) + 0.2; i++) {
        d.copy(way((i / ACROSS) * 360, LOW + j * STEP)); const t = plane / n.dot(d); if (!(t > 0 && t < 0.2)) continue; d.multiplyScalar(t);
        if ([[A, B], [B, C], [C, A]].every(([q, w]) => cross.crossVectors(edge.subVectors(w, q), off.subVectors(d, q)).dot(n) >= -1e-9)) { const at = j * ACROSS + ((i % ACROSS) + ACROSS) % ACROSS; if (t <= r[at]) continue; r[at] = t; const all = n.lengthSq(), wa = cross.crossVectors(edge.subVectors(C, B), off.subVectors(d, B)).dot(n) / all, wb = cross.crossVectors(edge.subVectors(A, C), off.subVectors(d, C)).dot(n) / all, w = [wa, wb, 1 - wa - wb]; for (const c of [0, 1]) paint[at * 2 + c] = w.reduce((s, q, m) => s + q * tex.getComponent(idx[k + m], c), 0); }
      }
    }
    const row = (el: number) => Math.round((el - LOW) / STEP), at = (i: number, j: number) => r[j * ACROSS + ((i % ACROSS) + ACROSS) % ACROSS], good = (i: number, j: number) => at(i, j) > 0.071;
    for (let i = 0; i < ACROSS; i++) {
      let j = row(24); while (j < UPWARD && good(i, j)) j++; const el = LOW + (j - 1) * STEP, reach = at(i, j - 1); this.brink[i] = el;
      // The crown is round: an ellipse that carries on from the last of the skin.
      const h = Math.sin(rad(el)) * reach, wide = (Math.cos(rad(el)) * reach) / Math.sqrt(1 - (h / CROWN) ** 2); for (; j < UPWARD; j++) { const a = rad(LOW + j * STEP); r[j * ACROSS + i] = 1 / Math.hypot(Math.cos(a) / wide, Math.sin(a) / CROWN); }
    }
    // Where an ear was left out, the scalp goes straight across.
    const was = r.slice(); for (let j = 0; j < UPWARD; j++) for (let i = 0; i < ACROSS; i++) if (was[j * ACROSS + i] <= 0.071) {
      const seen = (k: number) => was[j * ACROSS + ((i + k) % ACROSS + ACROSS) % ACROSS]; let a = 1, b = 1; while (a < ACROSS && seen(-a) <= 0.071) a++; while (b < ACROSS && seen(b) <= 0.071) b++; r[j * ACROSS + i] = a < ACROSS ? (seen(-a) * b + seen(b) * a) / (a + b) : 0.09;
    }
    // Soft from one direction to the next above the ears, where hair shows every bump.
    for (let k = 0; k < 3; k++) { const from = r.slice(); for (let j = row(26); j < UPWARD - 1; j++) for (let i = 0; i < ACROSS; i++) { const g = (x: number, y: number) => from[y * ACROSS + ((x % ACROSS) + ACROSS) % ACROSS]; r[j * ACROSS + i] = (g(i, j) * 2 + g(i - 1, j) + g(i + 1, j) + g(i, j - 1) + g(i, j + 1)) / 6; } }
  }
  /** The top of the head, which the skin itself leaves out. It wears the same picture as the rest of the scalp. */
  scalp(): BufferGeometry {
    const at: number[] = [], uv: number[] = [], index: number[] = [], around = 72, rows = 14, d = new Vector3();
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= around; i++) {
      const deg = 180.5 + (i / around) * 359, u = ((deg % 360) / 360) * ACROSS, a = Math.floor(u), brink = lerp(this.brink[a % ACROSS], this.brink[(a + 1) % ACROSS], u - a), el = lerp(90, brink - 9, j / rows); d.copy(way(deg, el)); d.multiplyScalar(this.reach(d) - 0.0014 * (1 - smoothstep(el, brink - 7, brink - 1))).add(MIDDLE);
      at.push(d.x, d.y, d.z); 
      // Its picture is the skin just below, folded over the edge, so that the two meet in the same colour.
      const v = (brink - 5 - Math.max(0, el - brink + 5) * 0.3 + Math.max(0, brink - 5 - el) - LOW) / STEP_UP, c = Math.round(u) % ACROSS, e = Math.floor(v); for (const k of [0, 1]) uv.push(lerp(this.paint[(e * ACROSS + c) * 2 + k], this.paint[((e + 1) * ACROSS + c) * 2 + k], v - e));
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < around; i++) { const a = j * (around + 1) + i, b = a + around + 1; index.push(a, b, a + 1, a + 1, b, b + 1); }
    const g = new BufferGeometry(), pos = new BufferAttribute(new Float32Array(at), 3), nor = new Float32Array(at.length), v = new Vector3(), w = new Vector3(), q = new Vector3();
    // Which way it faces comes from the head's own roundness, so that it meets the skin without a line.
    for (let i = 0; i < pos.count; i++) { q.fromBufferAttribute(pos, i).sub(MIDDLE).normalize(); v.set(-q.z, 0, q.x); if (v.lengthSq() < 1e-4) v.set(1, 0, 0); v.normalize(); w.crossVectors(q, v); const o = (x: Vector3, k: number) => { const e = q.clone().addScaledVector(x, k).normalize(); return e.multiplyScalar(this.reach(e)); }; o(v, 0.12).sub(o(v, -0.12)).cross(o(w, 0.12).sub(o(w, -0.12))).normalize().toArray(nor, i * 3); if (nor[i * 3] * q.x + nor[i * 3 + 1] * q.y + nor[i * 3 + 2] * q.z < 0) for (let k = 0; k < 3; k++) nor[i * 3 + k] *= -1; }
    g.setAttribute('position', pos); g.setAttribute('normal', new BufferAttribute(nor, 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setAttribute('rest', pos.clone()); g.setIndex(index); return g;
  }
  reach(d: Vector3): number {
    const u = ((Math.atan2(d.x, d.z) / (Math.PI * 2) + 1) % 1) * ACROSS, v = clamp(((Math.asin(clamp(d.y, -1, 1)) * 180) / Math.PI - LOW) / (90 - LOW), 0, 1) * (UPWARD - 1), i = Math.floor(u), j = Math.min(UPWARD - 2, Math.floor(v)), a = u - i, b = v - j, at = (x: number, y: number) => this.r[y * ACROSS + (x % ACROSS)];
    return lerp(lerp(at(i, j), at(i + 1, j), a), lerp(at(i, j + 1), at(i + 1, j + 1), a), b);
  }
  /** A point standing off the scalp at a height, `round` degrees from the face. */
  at(round: number, y: number, off: number): Vector3 {
    let el = Math.asin(clamp((y - MIDDLE.y) / 0.1, -0.95, 0.95)); for (let k = 0; k < 5; k++) el = Math.asin(clamp((y - MIDDLE.y) / (this.reach(way(round, (el * 180) / Math.PI)) + off), -0.98, 0.98));
    const d = way(round, (el * 180) / Math.PI); return d.multiplyScalar(this.reach(d) + off).add(MIDDLE);
  }
}
const way = (round: number, up: number): Vector3 => new Vector3(Math.sin(rad(round)) * Math.cos(rad(up)), Math.sin(rad(up)), Math.cos(rad(round)) * Math.cos(rad(up)));

/** Reads a table of [degrees from the face, value] pairs, the same on both sides. */
function round(table: readonly (readonly [number, number])[], deg: number): number {
  const a = Math.abs(((deg + 180) % 360 + 360) % 360 - 180); let i = 1; while (i < table.length - 1 && a > table[i][0]) i++; const [p, q] = table[i - 1], [r, s] = table[i];
  return lerp(q, s, smoothstep(a, p, r));
}
/** Where the hair ends, in degrees above the middle of the head: forehead, temples, in front of the ears, over them and down to the nape. */
const HAIRLINE: readonly (readonly [number, number])[] = [[0, 34], [22, 35], [40, 32], [55, 22], [64, 4], [70, -16], [78, -18], [83, 22], [104, 22], [111, -10], [124, -34], [150, -41], [180, -43]];

/** Turns points into a sheet with normals, strands and a ragged edge. */
class Sheet {
  readonly at: number[] = []; readonly tint: number[] = []; readonly uv: number[] = []; readonly index: number[] = [];
  point(p: Vector3, shade: number, alpha: number, u: number, v: number, colour?: Color): void { this.at.push(p.x, p.y, p.z); this.tint.push(shade * (colour?.r ?? 1), shade * (colour?.g ?? 1), shade * (colour?.b ?? 1), alpha); this.uv.push(u, v); }
  /** Joins the last `rows` rows of `across` points. */
  weave(rows: number, across: number, from: number): void { for (let j = 0; j < rows - 1; j++) for (let i = 0; i < across - 1; i++) { const a = from + j * across + i, b = a + across; this.index.push(a, b, a + 1, a + 1, b, b + 1); } }
  get count(): number { return this.at.length / 3; }
  done(closed?: { rows: number; across: number }): BufferGeometry {
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(this.at), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(this.tint), 4)); g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2)); g.setIndex(this.index); g.computeVertexNormals();
    // No seam where a sheet that goes all the way round meets itself, or at the crown.
    if (closed) {
      const n = g.attributes.normal as BufferAttribute, { rows, across } = closed, a = new Vector3(), b = new Vector3(), sum = new Vector3();
      for (let j = 0; j < rows; j++) { a.fromBufferAttribute(n, j * across).add(b.fromBufferAttribute(n, j * across + across - 1)).normalize(); for (const i of [0, across - 1]) n.setXYZ(j * across + i, a.x, a.y, a.z); }
      for (let i = 0; i < across; i++) sum.add(a.fromBufferAttribute(n, across + i)); sum.normalize(); for (let i = 0; i < across; i++) n.setXYZ(i, sum.x, sum.y, sum.z);
    }
    return g;
  }
}
/** Smooth lumps in space, from -1 to 1. */
function lumps(seed: number): (x: number, y: number, z: number) => number {
  const r = rng(seed), w = Array.from({ length: 9 }, () => [(r() - 0.5) * 2, (r() - 0.5) * 2, (r() - 0.5) * 2, r() * 6.3]);
  return (x, y, z) => w.reduce((s, [a, b, c, d], i) => s + Math.sin((a * x + b * y + c * z) * (1 + i * 0.25) + d), 0) / 4;
}

interface Style { /** Millimetres on top, at the sides and extra at the front. */ top: number; side: number; front?: number; lumps?: number; /** Curls: how many, how wide in degrees and how tall in millimetres. */ curl?: [n: number, wide: number, tall: number]; line?: readonly (readonly [number, number])[]; /** How far the hair is combed across. */ lean?: number; rows?: number; around?: number }
/** A shorter cut: higher at the temples. */
const SHORT: typeof HAIRLINE = [[0, 36], [16, 37], [32, 40], [45, 34], [56, 20], [65, 4], [70, -10], [78, -12], [83, 24], [104, 24], [111, -6], [124, -30], [150, -38], [180, -40]];
const STYLES: Record<Exclude<Cut, 'shaved'>, Style> = {
  fade: { top: 6, side: 1.2, lumps: 0.5 }, short: { top: 11, side: 4.5, front: 6, lumps: 1.4, line: SHORT, lean: 1.1 }, swept: { top: 13, side: 4, front: 17, lumps: 2, line: SHORT, lean: 1.7 }, messy: { top: 15, side: 8, front: 3, lumps: 5, lean: 0.6 },
  curls: { top: 13, side: 7, front: 5, curl: [300, 9.5, 11], line: SHORT }, mop: { top: 21, side: 14, front: 4, curl: [270, 10.5, 15] }, set: { top: 18, side: 13, curl: [260, 11, 10] }, ring: { top: 5, side: 8, lumps: 2 },
  back: { top: 7, side: 5, lumps: 0.6 }, braids: { top: 7, side: 5 }, bob: { top: 15, side: 11, lumps: 0.8, rows: 44 }, long: { top: 12, side: 9, lumps: 0.8, rows: 48 },
};

/**
 * A short cut that has been combed: a smooth body of hair that stands off the scalp, covered in long narrow locks that all follow
 * the comb and sink back into it at their tips. `front`, `crown`, `side` and `nape` are how far it stands off the head in millimetres.
 * At the front the locks rise from the hairline and sweep back and `across` toward the golfer's left; `loose` is the share that stray.
 */
interface Crop { front: number; crown: number; side: number; nape: number; across: number; loose: number; line: readonly (readonly [number, number])[] }
const CROPS: Partial<Record<Cut, Crop>> = {
  swept: { front: 30, crown: 16, side: 5, nape: 1.5, across: 0.95, loose: 0.04, line: [[0, 45], [16, 46], [30, 46], [42, 42], [52, 33], [59, 22], [64, 6], [68, -9], [79, -11], [84, 7], [104, 7], [115, -12], [135, -34], [180, -39]] },
};
function cropped(l: Look, skull: Skull, c: Crop, under = false): BufferGeometry {
  const out = new Sheet(), r = rng((l.hair & 4095) + 11), rows = 30, around = 96, pole = way(180, 72), d = new Vector3(), end = new Vector3();
  const line = (deg: number) => round(c.line, deg), azimuth = (v: Vector3) => (Math.atan2(v.x, v.z) * 180) / Math.PI, height = (v: Vector3) => (Math.asin(clamp(v.y, -1, 1)) * 180) / Math.PI;
  const press = (y: number, z: number, off: number) => (l.hat === 'none' ? off : lerp(off, Math.min(off, under ? 0.001 : 0.003), smoothstep(y, rim(z) - 0.012, rim(z) - 0.002) * (under ? 1 : 1 - smoothstep(y, rim(z) + 0.02, rim(z) + 0.034))) - (under ? 0.016 * smoothstep(y, rim(z) - 0.004, rim(z) + 0.022) : 0));
  // How much of the head's top a direction belongs to, and how far the hair stands off there: most above the forehead, a little to the side it is combed.
  const above = (v: Vector3) => smoothstep(height(v), 20 - 6 * v.z, 50 - 6 * v.z), stand = (v: Vector3) => {
    const over = height(v) - line(azimuth(v)), up = above(v), fore = smoothstep(v.z, -0.1, 0.62), low = smoothstep(height(v), -40, 8);
    return (lerp(lerp(c.nape, c.side, low), lerp(c.crown, c.front * (1 + 0.16 * clamp(v.x * 2, -1, 1)), fore), up) * Math.pow(smoothstep(over, -1.5, lerp(26, 13, up)), 0.7)) / 1000;
  };
  // Which way the comb went: up from the forehead, across and back over the top, and down behind and at the sides.
  const comb = (v: Vector3, to: Vector3) => {
    const up = above(v), back = smoothstep(-v.z, 0.2, 0.75), side = Math.sign(v.x) || 1; to.set(lerp(c.across, 0.1, back), lerp(0.25, -0.9, back), -0.62).multiplyScalar(up);
    to.x += 0.12 * side * (1 - up); to.y -= 1 - up; to.z -= 0.5 * (1 - up); return to.addScaledVector(v, -to.dot(v)).normalize();
  };
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= around; i++) {
    const deg = (i / around) * 360, t = j / rows, angle = pole.angleTo(end.copy(way(deg, line(deg) + 2.2 * smoothstep(line(deg), 26, 40)))) * (1 + 0.008 * Math.sin(i * 2.7) + 0.007 * Math.sin(i * 7.1)); d.copy(pole).multiplyScalar(Math.sin((1 - t) * angle) / Math.sin(angle)).addScaledVector(end, Math.sin(t * angle) / Math.sin(angle)).normalize();
    const up = above(d), edge = 1 - t, reach = skull.reach(d); d.multiplyScalar(reach + press(MIDDLE.y + d.y * reach, MIDDLE.z + d.z * reach, 0.8 * stand(d)) + 0.0005).add(MIDDLE);
    out.point(d, lerp(0.72, 0.8, up), lerp(0.24, 1.08, smoothstep(edge, -0.01, lerp(0.24, 0.1, up))), (i / around) * 26, t * 6);
  }
  out.weave(rows + 1, around + 1, 0);
  const g = out.done({ rows: rows + 1, across: around + 1 }); if (under) return g;
  const first = out.count, soft: number[] = [], n = new Vector3(), flow = new Vector3(), wide = new Vector3(), p = new Vector3(), bump = lumps(l.hair & 1023);
  const N = 1900, FRONT = 420, STEPS = 5; for (let k = -FRONT; k < N; k++) {
    // Closer together along the front hairline, where every root shows.
    if (k < 0) { const deg = (r() - 0.5) * 92; d.copy(way(deg, line(deg) - 1.6 + 8 * r() ** 1.4)); } else { const y = 1 - ((k + 0.5) / N) * 1.6, a = k * 2.39996; d.set(Math.cos(a) * Math.sqrt(1 - y * y), y, Math.sin(a) * Math.sqrt(1 - y * y)); }
    const over = height(d) - line(azimuth(d)); const top = above(d); if (over < (k < 0 ? -2 : 0.4) || top < 0.42 + 0.4 * r()) continue;
    const  fore = smoothstep(d.z, 0.1, 0.6) * top, stray = r() < c.loose * top, long = lerp(0.008, 0.032 + 0.012 * fore, top) * (0.75 + 0.5 * r()), w = lerp(0.0014, 0.0021, top) * (0.7 + 0.6 * r()) * (stray ? 0.3 : k < 0 ? 0.5 : 1), layer = 0.86 + 0.2 * r(), tint = lerp(0.76, 1, top) * (0.86 + 0.28 * r()) * (r() < 0.12 * top ? 1.18 : 1), from = out.count, u = r() * 3, v = r(), tilt = (r() - 0.5) * 0.35, sway = bump(d.x * 4, d.y * 4, d.z * 4) * 0.16 + (r() - 0.5) * 0.16;
    for (let j = 0; j <= STEPS; j++) {
      const t = j / STEPS, reach = skull.reach(d); comb(d, flow); wide.crossVectors(flow, n.copy(d)).normalize(); flow.addScaledVector(wide, sway).normalize(); wide.crossVectors(flow, n).normalize();
      // Out of the scalp, up onto the body of the hair, along it, and back in at the tip.
      const off = stand(d) * layer * lerp(0.25, 1, smoothstep(t, 0, 0.42)) * (1 - 0.1 * t * t) + 0.0006 + (stray ? 0.004 * t * t : 0);
      p.copy(d).multiplyScalar(reach + press(MIDDLE.y + d.y * reach, MIDDLE.z + d.z * reach, off)).add(MIDDLE); const half = w * (0.75 + 0.5 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.72)) * (1 - 0.8 * t ** 4);
      for (const q of [-1, 1]) { out.point(p.clone().addScaledVector(wide, q * half).addScaledVector(n, q * half * tilt), tint * lerp(0.72, 1.12, smoothstep(t, 0, 0.7)), j === STEPS ? 0.3 : j === 0 ? lerp(0.45, 1, smoothstep(over, 1, 9)) : 1.08 - 0.25 * t, u + q * half * 24, v + t * long * 9); soft.push(n.x + q * wide.x * 0.3, n.y + q * wide.y * 0.3, n.z + q * wide.z * 0.3); }
      d.addScaledVector(flow, long / STEPS / (reach + off)).normalize();
    }
    for (let j = 0; j < STEPS; j++) { const e = from + j * 2; out.index.push(e, e + 1, e + 2, e + 1, e + 3, e + 2); }
  }
  const all = out.done(), nor = all.attributes.normal as BufferAttribute, flat = g.attributes.normal; for (let i = 0; i < first; i++) nor.setXYZ(i, flat.getX(i), flat.getY(i), flat.getZ(i));
  // A lock is lit like the head it lies on, not like the flat card it is.
  for (let i = first; i < nor.count; i++) { const e = (i - first) * 3; p.set(soft[e], soft[e + 1], soft[e + 2]).normalize(); nor.setXYZ(i, p.x, p.y, p.z); }
  return all;
}

/** What shows of a man's short hair below a hat: trimmed sides and a tapered nape, pressed flat from the sweatband up. */
export const tucked = (l: Look): boolean => !!l.face && !l.woman && l.cut !== 'shaved' && !['none', 'visor'].includes(l.hat);
export function hatHair(l: Look, skull: Skull): BufferGeometry { const c = CROPS.swept!; return cropped(l, skull, l.cut === 'fade' ? { ...c, side: 1.2, nape: 0.6 } : l.cut === 'messy' ? { ...c, side: 7, nape: 4 } : c, true); }

/** The hair on a head without a hat, or with a visor, whose band presses it down. */
export function hairdo(l: Look, skull: Skull): BufferGeometry | null {
  if (!l.cut || l.cut === 'shaved') return null;
  const crop = CROPS[l.cut]; if (crop) return cropped(l, skull, crop);
  const s = STYLES[l.cut], fall = l.cut === 'bob' || l.cut === 'long', rows = s.rows ?? (s.curl ? 58 : 30), around = s.curl ? 180 : 110, out = new Sheet(), bump = lumps(l.hair & 1023), seed = rng((l.hair & 4095) + 5), pole = way(180, 66);
  const curls = s.curl && Array.from({ length: s.curl[0] }, (_, i) => { const y = 1 - (i + 0.5) / s.curl![0] * 1.62, a = i * 2.39996 + (seed() - 0.5) * 0.5; return { d: new Vector3(Math.cos(a) * Math.sqrt(1 - y * y), y, Math.sin(a) * Math.sqrt(1 - y * y)), k: 0.7 + 0.6 * seed() }; });
  let swirl: { d: Vector3; k: number } | null = null, high = 0;
  const wide = s.curl ? Math.cos(rad(s.curl[1])) : 0, thick = (d: Vector3, t: number): number => {
    const top = smoothstep(d.y, 0.15, 0.75), front = Math.max(0, d.z) * smoothstep(d.y, 0.3, 0.6); let mm = lerp(s.side, s.top, top) + (s.front ?? 0) * front * smoothstep(t, 0.3, 0.8) * (1 + (s.lean ?? 0) * 0.28 * clamp(d.x * 2.5, -1, 1)) + (s.lumps ?? 0) * bump(d.x * 6, d.y * 6, d.z * 6) * (0.4 + 0.6 * top);
    swirl = null; if (l.cut === 'braids') mm += 2.6 * Math.abs(Math.sin(Math.atan2(d.x, d.z + 0.6) * 11));
    if (curls) { let h = 0; for (const c of curls) { const k = c.d.dot(d); if (k > wide) { const q = Math.sqrt((k - wide) / (1 - wide)) * c.k; if (q > h) { h = q; swirl = c; } } } mm += (h - 0.45) * s.curl![2]; high = h; }
    return mm / 1000;
  };
  const press = (y: number, z: number, off: number): number => (l.hat === 'visor' ? lerp(off, Math.min(off, 0.0035), smoothstep(y, rim(z) - 0.012, rim(z) - 0.002) * (1 - smoothstep(y, rim(z) + 0.02, rim(z) + 0.034))) : off);
  const d = new Vector3(), p = new Vector3();
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= around; i++) {
    const deg = (i / around) * 360, side = Math.abs(((deg + 180) % 360) - 180), ragged = 1 + 0.02 * Math.sin(i * 2.7) + 0.015 * Math.sin(i * 7.1), t = j / rows, end = way(deg, round(s.line ?? HAIRLINE, deg)), angle = pole.angleTo(end) * ragged;
    const go = (k: number) => d.copy(pole).multiplyScalar(Math.sin((1 - k) * angle) / Math.sin(angle)).addScaledVector(end, Math.sin(k * angle) / Math.sin(angle)).normalize();
    let shade = 1, alpha = 1;
    if (fall) {
      // Down over the crown first, then straight down: at the sides and back to its full length, and in front to a fringe or the hairline.
      const bob = l.cut === 'bob', open = bob ? 47 : 52, hang = smoothstep(side, open, open + 7), over = 0.52; go(Math.min(1, t / over) * lerp(1, 0.72, hang)); const off = thick(d, 0.4) * lerp(0.75 + 0.25 * (1 - t), 1, hang) + 0.002;
      p.copy(d).multiplyScalar(skull.reach(d) + press(MIDDLE.y + d.y * 0.1, MIDDLE.z + d.z * 0.1, off)).add(MIDDLE);
      if (t > over) {
        const v = (t - over) / (1 - over), foot = bob ? lerp(1.764 + 0.006 * Math.sin(deg * 0.05 + 1), 1.652 - 0.012 * (1 - smoothstep(side, 60, 120)), hang) : lerp(p.y - 0.001, 1.545 - 0.045 * smoothstep(side, 80, 170), hang), y = lerp(p.y, foot, v), swell = hang * (bob ? 0.11 * Math.sin(v * 2.5) - 0.1 * smoothstep(v, 0.75, 1) : 0.07 * Math.sin(v * 3) - 0.04 * v);
        if (hang < 0.5) { const q = bob ? skull.at(deg, y, 0.0105 - 0.002 * v) : p; p.copy(q); } else { p.x *= 1 + swell; p.z = MIDDLE.z + (p.z - MIDDLE.z) * (1 + swell) - 0.012 * v * smoothstep(side, 80, 170); p.y = y; }
        p.x += 0.0014 * Math.sin(i * 1.7) * v; p.z += 0.0014 * Math.sin(i * 2.3) * v; alpha = 1 - 0.75 * smoothstep(v, 0.9, 1);
      }
      shade = 0.9 + 0.16 * Math.sin(i * 1.93);
    } else {
      go(t); const edge = 1 - t, ramp = Math.pow(smoothstep(edge, 0, l.cut === 'fade' ? 0.2 : 0.3), 0.6), off = thick(d, t) * ramp; const r = skull.reach(d), y = MIDDLE.y + d.y * (r + off); p.copy(d).multiplyScalar(r + press(y, MIDDLE.z + d.z * r, off) + 0.0006).add(MIDDLE);
      alpha = l.cut === 'fade' ? lerp(0.62, 1, smoothstep(d.y, -0.1, 0.45)) * smoothstep(edge, -0.02, 0.1) : smoothstep(edge, -0.012, 0.075); shade = 0.88 + 0.12 * smoothstep(edge, 0, 0.25) + (curls ? high * 1.15 - 0.72 : 0.05 * Math.sin(i * 1.9));
      if (l.cut === 'ring') alpha *= smoothstep(side, 60, 74) * (1 - smoothstep(d.y, 0.36, 0.5)); if (l.cut === 'braids') shade *= 0.7 + 0.4 * Math.abs(Math.sin(Math.atan2(d.x, d.z + 0.6) * 11));
    }
    // Strands run down from the crown, across it where the hair is combed over, and round and round in a curl.
    const curl = swirl as { d: Vector3; k: number } | null; if (curl) out.point(p, shade, alpha, curl.k * 3 + curl.d.distanceTo(d) * 1.1, curl.k * 7 + 0.09 * Math.atan2(d.y - curl.d.y, d.x - curl.d.x)); else out.point(p, shade, alpha, (i / around) * 5 + (s.lean ?? 0) * 0.42 * t * (1 + Math.cos(rad(deg))), t * (fall ? 1.6 : 1));
  }
  out.weave(rows + 1, around + 1, 0);
  const g = out.done({ rows: rows + 1, across: around + 1 }); return g;
}
/** The lower edge of a cap, and so the height of a visor's band. */
const rim = (z: number): number => 1.759 - 0.025 * clamp((0.077 - z) / 0.1, 0, 1);

/** Hair tied behind the head. It lies along the back when the head bends forward over the ball, turning about the knot. */
export class Tail extends Mesh {
  /** Where it is tied, in the space of the head. */
  readonly knot = new Vector3();
  updateMatrixWorld(force?: boolean): void {
    this.matrixWorldNeedsUpdate = true; super.updateMatrixWorld(force); const head = this.parent, chest = head?.parent?.parent; if (!chest) return;
    const a = HANG.set(0, -1, 0).transformDirection(this.matrixWorld), b = BACK.set(0, -1, 0).transformDirection(chest.matrixWorld), at = AT.copy(this.knot).applyMatrix4(this.matrixWorld);
    TURN.identity().slerp(SWING.setFromUnitVectors(a, b), 0.8); ABOUT.makeRotationFromQuaternion(TURN); ABOUT.setPosition(at.x, at.y, at.z); ABOUT.multiply(BACKWARD.makeTranslation(-at.x, -at.y, -at.z)); this.matrixWorld.premultiply(ABOUT);
  }
}
const HANG = new Vector3(), BACK = new Vector3(), AT = new Vector3(), TURN = new Quaternion(), SWING = new Quaternion(), ABOUT = new Matrix4(), BACKWARD = new Matrix4();
/** Long braids, tied together behind the crown and falling down the back. */
export function ropes(n = 15): BufferGeometry {
  const out = new Sheet(), r = rng(9), LONG = 60, ROUND = 7, p = new Vector3(), q = new Vector3(), side = new Vector3(), up = new Vector3();
  for (let k = 0; k < n; k++) {
    const row = k % 3, x = ((k / (n - 1)) * 2 - 1) * 0.058, depth = -0.094 - row * 0.009, foot = 1.4 + 0.05 * r(), sway = (r() - 0.5) * 0.012, from = out.count;
    const path = (t: number, to: Vector3) => { const a = smoothstep(t, 0, 0.3), y = t < 0.18 ? 1.768 + 0.012 * Math.sin((t / 0.18) * Math.PI) : lerp(1.768, foot, (t - 0.18) / 0.82); return to.set(x * a * (1 - 0.2 * smoothstep(t, 0.6, 1)) + sway * Math.sin(t * 5) + x * 0.25 * (1 - a), y, lerp(-0.045, depth, a) + 0.012 * smoothstep(t, 0.55, 1)); };
    for (let j = 0; j <= LONG; j++) {
      const t = j / LONG; path(t, p); path(Math.min(1, t + 0.01), q).sub(path(Math.max(0, t - 0.01), up)).normalize(); side.set(1, 0, 0).addScaledVector(q, -q.x).normalize(); up.crossVectors(q, side); const plait = Math.abs(Math.sin(j * 0.8)), w = (0.0046 + 0.0014 * plait) * (t > 0.96 ? 0.6 : 1);
      for (let i = 0; i <= ROUND; i++) { const a = (i / ROUND) * Math.PI * 2; out.point(p.clone().addScaledVector(side, Math.cos(a) * w).addScaledVector(up, Math.sin(a) * w), 0.6 + 0.6 * plait, 1, i / ROUND * 0.4, t * 5); }
    }
    out.weave(LONG + 1, ROUND + 1, from);
  }
  // The tie that holds them.
  const from = out.count; for (let j = 0; j <= 6; j++) for (let i = 0; i <= 14; i++) { const a = (i / 14) * Math.PI * 2, b = (j / 6) * Math.PI * 2; out.point(new Vector3(Math.cos(a) * (0.02 + 0.005 * Math.cos(b)), 1.77 + Math.sin(a) * (0.012 + 0.005 * Math.cos(b)), -0.058 + 0.005 * Math.sin(b)), 0.5, 1, i / 14, 0); } out.weave(7, 15, from);
  return out.done();
}
/** A ponytail with some life in it. */
export function ponytail(): BufferGeometry {
  const out = new Sheet(), LONG = 26, ROUND = 26;
  for (let j = 0; j <= LONG; j++) for (let i = 0; i <= ROUND; i++) {
    const t = j / LONG, a = (i / ROUND) * Math.PI * 2, w = (0.012 + 0.021 * Math.sin(Math.min(1, t * 1.7) * Math.PI * 0.5) * (1 - 0.75 * smoothstep(t, 0.55, 1))) * (1 + 0.07 * Math.sin(a * 5 + t * 4)), y = 1.735 + 0.012 * Math.sin(Math.min(1, t * 5) * Math.PI) - 0.27 * t, z = -0.044 - 0.05 * Math.sin(Math.min(1, t * 2.2) * Math.PI * 0.5) + 0.02 * smoothstep(t, 0.4, 1);
    out.point(new Vector3(Math.cos(a) * w * 1.05 + 0.006 * Math.sin(t * 5), y, z + Math.sin(a) * w * 0.85), 0.85 + 0.2 * Math.sin(i * 2.1), 1 - 0.7 * smoothstep(t, 0.85, 1), (i / ROUND) * 1.6, t * 1.4);
  }
  out.weave(LONG + 1, ROUND + 1, 0); return out.done();
}
export function join(list: BufferGeometry[]): BufferGeometry {
  const g = new BufferGeometry(), names = Object.keys(list[0].attributes); let base = 0; const index: number[] = [];
  for (const n of names) { const all = list.map((q) => q.attributes[n] as BufferAttribute), size = all[0].itemSize, data = new Float32Array(all.reduce((s, a) => s + a.count * size, 0)); let at = 0; for (const a of all) { data.set(a.array, at); at += a.count * size; } g.setAttribute(n, new BufferAttribute(data, size)); }
  for (const q of list) { for (const i of q.index!.array) index.push(i + base); base += q.attributes.position.count; } g.setIndex(index); return g;
}

/** A knitted hat with a turned-up edge. Its vertex colours are the ribs. */
export function beanie(skull: Skull, colour: Color, edge: Color): BufferGeometry {
  const out = new Sheet(), rows = 26, around = 160, pole = way(180, 80), LINE: readonly (readonly [number, number])[] = [[0, 17], [40, 15], [75, 6], [105, 3], [180, -14]], d = new Vector3();
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= around; i++) {
    const deg = (i / around) * 360, t = j / rows, end = way(deg, round(LINE, deg)), angle = pole.angleTo(end); d.copy(pole).multiplyScalar(Math.sin((1 - t) * angle) / Math.sin(angle)).addScaledVector(end, Math.sin(t * angle) / Math.sin(angle)).normalize();
    const cuff = smoothstep(t, 0.62, 0.66), rib = Math.sin((i / around) * Math.PI * 2 * 40) * smoothstep(t, 0.1, 0.5), off = 0.011 + 0.006 * Math.sin(Math.min(1, t * 1.3) * Math.PI) * (1 - cuff) + 0.003 * cuff + 0.0012 * rib - 0.006 * smoothstep(t, 0.96, 1);
    out.point(d.clone().multiplyScalar(skull.reach(d) + off).add(MIDDLE), 0.85 + 0.15 * rib - 0.3 * Math.exp(-(((t - 0.62) / 0.02) ** 2)), 1, i * 0.1, t, cuff > 0.5 ? edge : colour);
  }
  out.weave(rows + 1, around + 1, 0); return out.done({ rows: rows + 1, across: around + 1 });
}
/** The band of a visor. */
export function band(skull: Skull, colour: Color): BufferGeometry {
  const out = new Sheet(), around = 90, rows = [[-0.004, 0.003], [-0.003, 0.0072], [0.012, 0.0075], [0.026, 0.0068], [0.028, 0.0025]];
  rows.forEach(([up, off]) => { for (let i = 0; i <= around; i++) { const deg = (i / around) * 360, z = MIDDLE.z + Math.cos(rad(deg)) * 0.1; out.point(skull.at(deg, rim(z) + up - 0.004 * Math.max(0, Math.cos(rad(deg))), off), 1, 1, i * 0.2, up * 20, colour); } });
  out.weave(rows.length, around + 1, 0); return out.done();
}

/** Beards and moustaches: the skin of the jaw, copied a few times over, each copy further out and thinner. `skin` is in metres with its final shape, `rest` the shape the picture was painted on. */
export function whiskers(l: Look, skin: BufferGeometry): BufferGeometry | null {
  const beard = l.whiskers ?? 0, lip = l.moustache ?? 0; if (!beard && !lip) return null;
  const p = skin.attributes.position, rest = skin.attributes.rest ?? p, nor = skin.attributes.normal, idx = skin.index!.array, front = new Map<string, number>(), cell = (x: number, y: number) => `${Math.round(x / 5)},${Math.round(y / 5)}`;
  for (let i = 0; i < rest.count; i++) { const x = rest.getX(i) * 1000, y = rest.getY(i) * 1000, z = rest.getZ(i) * 1000; if (y > 1600 && y < 1720 && z > 20) { const k = cell(x, y); front.set(k, Math.max(front.get(k) ?? -1, z)); } }
  const cover = (x: number, y: number, z: number): [number, number] => {
    const a = Math.abs(x), top = 1662 + 0.72 * Math.max(0, a - 24), jaw = (1 - smoothstep(y, top - 7, top + 5)) * smoothstep(y, 1614, 1630) * smoothstep(z - 1.8 * Math.max(0, 1642 - y), 52, 76), mouth = 1 - smoothstep((a / 28) ** 2 + ((y - 1668.5) / 11.5) ** 2, 0.72, 1.2);
    const over = (1 - smoothstep(a, 24, 33)) * smoothstep(y, 1675, 1680) * (1 - smoothstep(y + 0.4 * Math.max(0, a - 7), 1688, 1694)) * smoothstep(z, 120, 140), corner = (1 - smoothstep(Math.abs(a - 30), 3, 8)) * smoothstep(y, 1660, 1668) * (1 - smoothstep(y + 0.9 * Math.max(0, a - 27), 1679, 1686)) * smoothstep(z, 110, 125);
    return [beard ? Math.max(jaw * (1 - mouth), over * 0.9, corner) : 0, lip ? Math.max(over, corner * 0.8) : 0];
  };
  const out = new Sheet(), LAYERS = 5, P = new Vector3(), N = new Vector3(), R = new Vector3();
  // Two rounds of halving make the skin's triangles fine enough for a soft edge.
  type V = { p: Vector3; n: Vector3; r: Vector3 }; const mid = (a: V, b: V): V => ({ p: a.p.clone().add(b.p).multiplyScalar(0.5), n: a.n.clone().add(b.n).normalize(), r: a.r.clone().add(b.r).multiplyScalar(0.5) });
  const tris: [V, V, V][] = [], seen = (i: number): V | null => {
    R.fromBufferAttribute(rest, i).multiplyScalar(1000); if (R.y < 1600 || R.y > 1722 || R.z < 40 || Math.abs(R.x) > 78 || R.z < (front.get(cell(R.x, R.y)) ?? 0) - (R.y > 1674 && Math.abs(R.x) < 26 ? 24 : R.z > 110 ? 6 : 16)) return null;
    return { p: P.fromBufferAttribute(p, i).clone(), n: N.fromBufferAttribute(nor, i).normalize().multiplyScalar(0.35).add(new Vector3(R.x, (R.y - 1660) * 0.35, R.z - 62).normalize()).normalize(), r: R.clone() };
  };
  const split = (a: V, b: V, c: V, k: number) => { if (!k) { tris.push([a, b, c]); return; } const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); split(a, ab, ca, k - 1); split(ab, b, bc, k - 1); split(ca, bc, c, k - 1); split(ab, bc, ca, k - 1); };
  for (let i = 0; i < idx.length; i += 3) { const [a, b, c] = [seen(idx[i]), seen(idx[i + 1]), seen(idx[i + 2])]; if (a && b && c && [a, b, c].some((v) => cover(v.r.x, v.r.y, v.r.z).some((k) => k > 0.02))) split(a, b, c, [a, b, c].some((v) => Math.abs(v.r.x) < 42 && v.r.y > 1648 && v.r.z > 105) ? 2 : 1); }
  for (let layer = 1; layer <= LAYERS; layer++) {
    const k = layer / LAYERS;
    for (const t of tris) {
      const from = out.count, c = t.map((v) => cover(v.r.x, v.r.y, v.r.z)); if (!c.some(([a, b]) => Math.max(a, b) > 0.12)) continue;
      t.forEach((v, i) => { const [a, b] = c[i], mm = Math.max(a * beard * (1 + 0.7 * (1 - smoothstep(v.r.y, 1622, 1650))), b * lip), m = Math.max(a, b); P.copy(v.p).addScaledVector(v.n, (mm * k * smoothstep(m, 0, 0.7)) / 1000); P.y -= (mm * k * k * 0.55) / 1000; out.point(P, 0.72 + 0.34 * k, m * (1.05 - 0.55 * k), v.r.x / 46, v.r.y / 90); });
      out.index.push(from, from + 1, from + 2);
    }
  }
  const g = out.done(), n = g.attributes.normal as BufferAttribute; let q = 0; for (let layer = 1; layer <= LAYERS; layer++) for (const t of tris) { const c = t.map((v) => cover(v.r.x, v.r.y, v.r.z)); if (!c.some(([a, b]) => Math.max(a, b) > 0.12)) continue; for (const v of t) { n.setXYZ(q++, v.n.x, v.n.y - 0.1, v.n.z); } } return g;
}
