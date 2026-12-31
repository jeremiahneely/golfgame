import { BufferAttribute, BufferGeometry, type Camera, DataTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, MathUtils, Mesh, MeshPhysicalMaterial, type MeshStandardMaterial, RGBAFormat, SRGBColorSpace, Vector3 } from 'three';
import type { GolferData } from './body';
import { port } from '../render/port';
import type { Skull } from './hair';

const { smoothstep, lerp, clamp } = MathUtils;

/**
 * Hair that was grown strand by strand in Blender (`tools/hair`). Some 46,000 hairs are gathered into narrow ribbons that follow them,
 * and each ribbon shows one of a few tufts, drawn here from the very hairs of one of them. A place in it is a direction from
 * the middle of the head and a height above the scalp, so one cut fits every head.
 */
interface Groom { points: number; tufts: number; hairs: number; at: Int16Array; deep: Uint8Array; card: Int8Array; tuft: Int8Array; coat: Uint8Array }
let groom: Groom | undefined, picture: DataTexture | undefined;
export function grown(data: GolferData, bin: ArrayBuffer): void {
  const h = data.hair; if (groom || !h) return;
  groom = { points: h.points, tufts: h.tufts, hairs: h.hairs, at: new Int16Array(bin, h.at[0], h.at[1]), deep: new Uint8Array(bin, h.deep[0], h.deep[1]), card: new Int8Array(bin, h.card[0], h.card[1]), tuft: new Int8Array(bin, h.tuft[0], h.tuft[1]), coat: new Uint8Array(bin, h.coat[0], h.coat[1]) };
}

/** How high the middle of the hair is above the scalp, in metres, `round` degrees from the face and `up` from level. */
export function depth(round: number, up: number): number {
  const g = groom!.coat, u = (((round % 360) + 360) % 360) / 10, v = clamp((up + 50) / 10, 0, 13.999), i = Math.floor(u), j = Math.floor(v), at = (a: number, b: number) => g[b * 36 + (a % 36)] * 1.25e-4;
  return lerp(lerp(at(i, j), at(i + 1, j), u - i), lerp(at(i, j + 1), at(i + 1, j + 1), u - i), v - j);
}

const WIDE = 64, TALL = 256;
/** The tufts side by side, root at the bottom: brightness in the colour and the hairs in the alpha. */
function tufts(): DataTexture {
  if (picture) return picture; const { points: P, tufts: T, hairs: N, tuft } = groom!, W = T * WIDE, a = new Float32Array(W * TALL), c = new Float32Array(W * TALL).fill(0.7);
  for (let t = 0; t < T; t++) for (let n = 0; n < N; n++) {
    const from = (t * N + n) * (P + 1), bright = tuft[from + P] / 127; if (!bright) continue; const end = 0.86 + 0.14 * ((n * 7.31) % 1);
    for (let y = 0; y < TALL; y++) {
      const v = y / (TALL - 1); if (v > end) break; const q = v * (P - 1), i = Math.min(P - 2, Math.floor(q)), f = q - i, at = (k: number) => tuft[from + clamp(k, 0, P - 1)] / 100;
      // A smooth curve through the points, and a hair that gets finer over its last third.
      const [u0, u1, u2, u3] = [at(i - 1), at(i), at(i + 1), at(i + 2)], u = 0.5 * (2 * u1 + (u2 - u0) * f + (2 * u0 - 5 * u1 + 4 * u2 - u3) * f * f + (3 * u1 - u0 - 3 * u2 + u3) * f * f * f), x = (0.5 + clamp(u, -1.1, 1.1) * 0.43) * WIDE, half = lerp(1.9, 0.5, smoothstep(v / end, 0.45, 1));
      for (let k = Math.max(1, Math.floor(x - 3)); k <= Math.min(WIDE - 2, Math.ceil(x + 3)); k++) {
        const d = Math.abs(k + 0.5 - x), cover = clamp(half + 0.5 - d, 0, 1); if (!cover) continue; const o = y * W + t * WIDE + k, lit = bright * (1 - 0.35 * (d / (half + 0.5)) ** 2);
        c[o] = lerp(c[o], lit, cover); a[o] = Math.max(a[o], cover);
      }
    }
  }
  // Smaller copies keep as much hair as the full picture; a plain average would thin it away in the distance.
  const mipmaps: { data: Uint8Array; width: number; height: number }[] = []; let w = W, h = TALL, A = a, C = c; const share = (q: Float32Array, k: number) => q.reduce((s, v) => s + (v * k > 0.5 ? 1 : 0), 0) / q.length, whole = share(a, 1);
  for (;;) {
    let k = 1; if (w < W) { let lo = 0.5, hi = 4; for (let i = 0; i < 12; i++) { k = (lo + hi) / 2; if (share(A, k) < whole) lo = k; else hi = k; } }
    const d = new Uint8Array(w * h * 4); for (let i = 0; i < w * h; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = Math.round(255 * clamp(C[i], 0, 1)); d[i * 4 + 3] = Math.round(255 * clamp(A[i] * k, 0, 1)); } mipmaps.push({ data: d, width: w, height: h });
    if (w === 1 && h === 1) break; const W2 = Math.max(1, w >> 1), H2 = Math.max(1, h >> 1), A2 = new Float32Array(W2 * H2), C2 = new Float32Array(W2 * H2);
    for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) { let s = 0, m = 0, e = 0; for (const j of [0, 1]) for (const i of [0, 1]) { const o = Math.min(h - 1, y * 2 + j) * w + Math.min(w - 1, x * 2 + i), v = A[o] + 0.001; s += A[o]; m += C[o] * v; e += v; } A2[y * W2 + x] = s / 4; C2[y * W2 + x] = m / e; }
    w = W2; h = H2; A = A2; C = C2;
  }
  const t = picture = new DataTexture(mipmaps[0].data, W, TALL, RGBAFormat); t.colorSpace = SRGBColorSpace; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.mipmaps = mipmaps; t.generateMipmaps = false; t.anisotropy = 4; t.needsUpdate = true; return t;
}
/** Light runs along hair as a band across it, which is what the anisotropy is for. Both sides of a ribbon share the normal that points out of the hair. */
export function tressMaterial(): MeshStandardMaterial {
  const m = new MeshPhysicalMaterial({ map: groom ? tufts() : null, vertexColors: true, roughness: 0.55, specularIntensity: 0.1, anisotropy: 0.7, side: DoubleSide, alphaTest: 0.3, alphaToCoverage: true });
  m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);'); }; m.customProgramCacheKey = () => 'tresses';
  return port(m, 'hair');
}

/** How many of the ribbons are drawn from afar, and how much wider those are to cover for the rest. */
const FEW = 3, WIDER = 1.75, AFAR = 2.2;
/**
 * The ribbons on one head. `press` gives how far a place may stand off the scalp, from its height and depth on the head, or null where
 * there is no hair at all. `long` scales how far everything stands off, and `edge` is how far a root is from the hairline in degrees.
 */
export function tresses(skull: Skull, middle: Vector3, press: (y: number, z: number, off: number) => number | null, long: number, edge: (d: Vector3) => number): BufferGeometry {
  const { points: P, tufts: T, at, deep, card } = groom!, total = at.length / 4 / P, pos: number[] = [], nor: number[] = [], uv: number[] = [], tint: number[] = [], index: number[] = [], p = Array.from({ length: P }, () => new Vector3()), out = Array.from({ length: P }, () => new Vector3()), b = new Vector3(), side = new Vector3(), along = new Vector3(), n = new Vector3();
  let near = 0; for (const afar of [false, true]) {
    for (let k = afar ? 1 : 0; k < total; k += afar ? FEW : 1) {
      let gone = false; for (let j = 0; j < P && !gone; j++) {
        const o = (k * P + j) * 4, d = out[j].set(at[o], at[o + 1], at[o + 2]).normalize(), reach = skull.reach(d), off = press(middle.y + d.y * reach, middle.z + d.z * reach, Math.max(0.0004, at[o + 3] * 2e-6 * long)); if (off === null) gone = true; else p[j].copy(d).multiplyScalar(reach + off).add(middle);
      }
      const chance = (k * 0.618034) % 1, rim = smoothstep(edge(out[0]), 0, 7); if (gone || chance > 0.5 + 0.5 * rim) continue;
      const c = k * 5, half = card[c + 3] * 5e-5 * (afar ? WIDER : 1), tile = card[c + 4], shade = lerp(1.2, 1, rim) * (0.84 + 0.32 * ((k * 0.414214) % 1)), from = pos.length / 3, flip = k & 1 ? -1 : 1; b.set(card[c], card[c + 1], card[c + 2]).normalize(); let row = 0;
      for (let j = 0; j < P; j++) {
        // Three places are enough from afar.
        if (afar && j !== 0 && j !== P - 1 && j !== P >> 1) continue;
        const t = j / (P - 1); along.subVectors(p[Math.min(P - 1, j + 1)], p[Math.max(0, j - 1)]).normalize(); side.copy(b).addScaledVector(along, -b.dot(along)).normalize();
        // Lit as the round tuft it is and as part of the head, not as the flat ribbon that carries it.
        n.copy(out[j]).addScaledVector(along, -0.65 * out[j].dot(along)).normalize(); const v = shade * lerp(1.75, 0.85, (deep[k * P + j] / 255) ** 0.8) * lerp(lerp(1, 0.75, rim), 1.08, smoothstep(t, 0, 0.7));
        for (const q of [-1, 1]) { pos.push(p[j].x + side.x * half * q, p[j].y + side.y * half * q, p[j].z + side.z * half * q); const e = 0.4 * q; nor.push(n.x + side.x * e, n.y + side.y * e, n.z + side.z * e); uv.push((tile + 0.5 + 0.485 * q * flip) / T, lerp(0.004, 0.996, t)); tint.push(v, v, v, lerp(0.35, 1, smoothstep(t, 0, 0.3))); }
        if (row++) { const e = from + row * 2 - 2; index.push(e - 2, e - 1, e, e - 1, e + 1, e); }
      }
    }
    if (!afar) near = index.length;
  }
  const g = new BufferGeometry(); for (const [name, list, size] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', tint, 4]] as const) g.setAttribute(name, new BufferAttribute(new Float32Array(list), size)); g.setIndex(index);
  g.setDrawRange(0, near); g.userData.near = near; return g;
}
/** Draws a third of the ribbons, each wider, where a head is only some tens of pixels high. */
export class Tresses extends Mesh<BufferGeometry> {
  onBeforeRender = (_r: unknown, _s: unknown, camera: Camera): void => {
    const g = this.geometry, near = g.userData.near as number, e = this.matrixWorld.elements, c = camera.matrixWorld.elements, afar = Math.hypot(e[12] - c[12], e[13] - c[13], e[14] - c[14]) > AFAR * camera.projectionMatrix.elements[5];
    if (afar) g.setDrawRange(near, Infinity); else g.setDrawRange(0, near);
  };
}
