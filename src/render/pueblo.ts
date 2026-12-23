import { BufferAttribute, BufferGeometry, Color, Mesh, MeshStandardMaterial, ShapeUtils, Vector2 } from 'three';
import type { Course } from '../course/course';
import type { BuildingData } from '../course/data';
import type { Point } from '../course/shapes';
import { rng } from '../physics/types';
import { port } from './port';

/** What a face is made of, for the shader. */
const STUCCO = 0, STONE = 1, GLASS = 2, WOOD = 3, ROOF = 4, VOID = 5;
type P3 = [number, number, number];

/** How each kind of block is faced. Sizes are in metres; `skip` is the share of windows left out. */
interface Facade { bay: number; storey: number; first: number; wide: number; tall: number; sill: number; deep: number; skip: number; stone: number; vigas: boolean; buttress: number; ears: boolean }
const FACADES: Record<string, Facade> = {
  hotel: { bay: 4.1, storey: 4.6, first: 0.4, wide: 2.3, tall: 2.2, sill: 1.05, deep: 0.34, skip: 0, stone: 0, vigas: false, buttress: 0, ears: true },
  casino: { bay: 9, storey: 60, first: 0, wide: 2.2, tall: 3.1, sill: 0.9, deep: 0.5, skip: 0.45, stone: 1.3, vigas: true, buttress: 18, ears: true },
  lodge: { bay: 4.6, storey: 4.3, first: 0, wide: 2, tall: 2.5, sill: 0.55, deep: 0.45, skip: 0.18, stone: 1, vigas: true, buttress: 0, ears: true },
  wall: { bay: 1e3, storey: 60, first: 0, wide: 0, tall: 0, sill: 0, deep: 0, skip: 1, stone: 0.8, vigas: false, buttress: 0, ears: false },
};

class Faces {
  readonly pos: number[] = []; readonly nor: number[] = []; readonly col: number[] = []; readonly info: number[] = [];
  /** Corners in order; `n` is the way the face looks. `uv` is metres across and up, for stone and wood grain. */
  quad(a: P3, b: P3, c: P3, d: P3, n: P3, color: Color, style: number): void { this.tri(a, b, c, n, color, style); this.tri(a, c, d, n, color, style); }
  tri(a: P3, b: P3, c: P3, n: P3, color: Color, style: number): void {
    // Faces turn to match their normal, so nothing is drawn or lit from behind.
    const gx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), gy = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), gz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    for (const p of gx * n[0] + gy * n[1] + gz * n[2] > 0 ? [a, b, c] : [a, c, b]) { this.pos.push(...p); this.nor.push(...n); this.col.push(color.r, color.g, color.b); this.info.push(style); }
  }
  box(x: number, y: number, z: number, u: Point, along: number, out: number, up: number, color: Color, style: number): void {
    const v: Point = [-u[1], u[0]], at = (i: number, j: number, k: number): P3 => [x + u[0] * along * i + v[0] * out * j, y + up * k, z + u[1] * along * i + v[1] * out * j];
    this.quad(at(-1, -1, 1), at(1, -1, 1), at(1, 1, 1), at(-1, 1, 1), [0, 1, 0], color, style); this.quad(at(-1, -1, -1), at(1, -1, -1), at(1, 1, -1), at(-1, 1, -1), [0, -1, 0], color, style);
    for (const s of [-1, 1]) { this.quad(at(-1, s, -1), at(1, s, -1), at(1, s, 1), at(-1, s, 1), [v[0] * s, 0, v[1] * s], color, style); this.quad(at(s, -1, -1), at(s, 1, -1), at(s, 1, 1), at(s, -1, 1), [u[0] * s, 0, u[1] * s], color, style); }
  }
  mesh(material: MeshStandardMaterial): Mesh {
    const g = new BufferGeometry(); for (const [k, d, n] of [['position', this.pos, 3], ['normal', this.nor, 3], ['color', this.col, 3], ['aStyle', this.info, 1]] as const) g.setAttribute(k, new BufferAttribute(new Float32Array(d), n));
    const m = new Mesh(g, material); m.castShadow = m.receiveShadow = true; return m;
  }
}

/** Stucco buildings in the pueblo manner: blank walls stepping back in blocks, deep-set windows, round roof beams and stone feet. */
export function createPueblo(course: Course, blocks: readonly BuildingData[]): Mesh {
  const f = new Faces(), random = rng(505);
  for (const b of blocks) {
    // Outlines run so that a wall's outside is on its left hand.
    let area = 0; b.outline.forEach((p, i) => { const q = b.outline[(i + 1) % b.outline.length]; area += p[0] * q[1] - q[0] * p[1]; });
    const outline = area > 0 ? b.outline : b.outline.slice().reverse(), wall = new Color(b.wall ?? '#c09369').multiplyScalar(0.94 + random() * 0.12), trim = new Color(b.trim ?? '#805a40');
    if (b.kind === 'porch') porch(f, course, b, outline, wall, trim); else if (b.kind === 'garage') garage(f, course, b, outline, wall); else block(f, course, b, outline, wall, trim, FACADES[b.kind] ?? FACADES.lodge, random);
    cap(f, b, outline, wall, b.kind !== 'garage' && (FACADES[b.kind]?.ears ?? true), random);
  }
  return f.mesh(stucco());
}

const edge = (p: readonly Point[], i: number): { a: Point; b: Point; u: Point; n: Point; l: number } => {
  const a = p[i], b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6, u: Point = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; return { a, b, u, n: [u[1], -u[0]], l };
};
/** Lowest ground along the outline, so walls always reach it. */
const foot = (course: Course, b: BuildingData, p: readonly Point[]): number => Math.min(b.base, ...p.map(([x, z]) => course.height(x, z))) - 0.5;

function block(f: Faces, course: Course, b: BuildingData, p: readonly Point[], wall: Color, trim: Color, k: Facade, random: () => number): void {
  const low = foot(course, b, p), top = b.base + b.eaves, stone = new Color('#a08b72'), glass = new Color('#1b2226'), wood = trim, reveal = wall.clone().multiplyScalar(0.86);
  // An arc is a run of short walls, so bays are counted along the whole outline and windows never straddle a corner.
  p.forEach((_, i) => {
    const { a, u, n, l } = edge(p, i), at = (s: number, y: number, d = 0): P3 => [a[0] + u[0] * s - n[0] * d, y, a[1] + u[1] * s - n[1] * d], out: P3 = [n[0], 0, n[1]];
    const face = (s0: number, s1: number, y0: number, y1: number, color = wall, style = STUCCO, d = 0): void => { if (s1 - s0 > 0.001 && y1 - y0 > 0.001) f.quad(at(s0, y0, d), at(s1, y0, d), at(s1, y1, d), at(s0, y1, d), out, color, style); };
    const bays = l < k.wide + 1.2 ? 0 : Math.max(1, Math.floor(l / k.bay)), bay = bays ? l / bays : l, base = b.base + k.first, rows = Math.max(1, Math.floor((top - 0.9 - base) / k.storey));
    if (k.stone && l > 0.5) { face(-0.12, l + 0.12, low, b.base + k.stone, stone, STONE, -0.12); f.quad(at(0, b.base + k.stone), at(l, b.base + k.stone), at(l, b.base + k.stone, -0.12), at(0, b.base + k.stone, -0.12), [0, 1, 0], stone, STONE); }
    if (!bays || k.skip >= 1) { face(0, l, low, top); return; }
    face(0, l, low, base);
    for (let r = 0; r < rows; r++) {
      const y0 = base + r * k.storey, y1 = r === rows - 1 ? top : y0 + k.storey, sill = y0 + k.sill, head = Math.min(sill + k.tall, y1 - 0.7);
      for (let c = 0; c < bays; c++) {
        const s0 = c * bay, s1 = s0 + bay, m = (s0 + s1) / 2, w = k.wide / 2;
        if (random() < k.skip || head - sill < 0.8) { face(s0, s1, y0, y1); continue; }
        face(s0, m - w, y0, y1); face(m + w, s1, y0, y1); face(m - w, m + w, y0, sill); face(m - w, m + w, head, y1);
        const d = k.deep, side: P3 = [u[0], 0, u[1]], back: P3 = [-u[0], 0, -u[1]];
        f.quad(at(m - w, sill), at(m - w, head), at(m - w, head, d), at(m - w, sill, d), side, reveal, STUCCO); f.quad(at(m + w, sill), at(m + w, head), at(m + w, head, d), at(m + w, sill, d), back, reveal, STUCCO);
        f.quad(at(m - w, head), at(m + w, head), at(m + w, head, d), at(m - w, head, d), [0, -1, 0], reveal, STUCCO); f.quad(at(m - w, sill), at(m + w, sill), at(m + w, sill, d), at(m - w, sill, d), [0, 1, 0], reveal, STUCCO);
        face(m - w, m + w, sill, head, glass, GLASS, d);
        for (const s of [m - w + 0.05, m, m + w - 0.05]) face(s - 0.045, s + 0.045, sill, head, wood, WOOD, d - 0.05);
        face(m - w, m + w, head - 0.1, head, wood, WOOD, d - 0.05); face(m - w, m + w, sill, sill + 0.1, wood, WOOD, d - 0.05);
        if (k.vigas) { const q = at(m, head + 0.13, -0.04); f.box(q[0], q[1], q[2], u, w + 0.35, 0.1, 0.14, wood, WOOD); }
      }
      // Beam ends poke out in a row under the parapet.
      if (k.vigas && r === rows - 1 && l > 2.5) for (let s = 0.8; s < l - 0.4; s += 1.5) { const q = at(s, top - 1.05, -0.32); f.box(q[0], q[1], q[2], u, 0.11, 0.34, 0.11, wood, WOOD); }
    }
    if (k.buttress && l > 8) for (let s = k.buttress / 2; s < l; s += k.buttress) {
      const h = low + (top - low) * 0.82, w = 0.9, d0 = -1.5, d1 = -0.25;
      f.quad(at(s - w, low, d0), at(s + w, low, d0), at(s + w * 0.7, h, d1), at(s - w * 0.7, h, d1), [n[0] * 0.98, 0.2, n[1] * 0.98], wall, STUCCO);
      f.quad(at(s - w, low), at(s - w, low, d0), at(s - w * 0.7, h, d1), at(s - w * 0.7, h), [-u[0], 0, -u[1]], wall, STUCCO); f.quad(at(s + w, low), at(s + w, low, d0), at(s + w * 0.7, h, d1), at(s + w * 0.7, h), [u[0], 0, u[1]], wall, STUCCO);
      f.quad(at(s - w * 0.7, h), at(s + w * 0.7, h), at(s + w * 0.7, h, d1), at(s - w * 0.7, h, d1), [0, 1, 0], wall, STUCCO);
    }
  });
}

/** A roof on thick posts, open to the front, with a shaded wall behind. */
function porch(f: Faces, course: Course, b: BuildingData, p: readonly Point[], wall: Color, trim: Color): void {
  const low = foot(course, b, p), top = b.base + b.eaves, beam = top - 1.3, dark = wall.clone().multiplyScalar(0.8);
  p.forEach((_, i) => {
    const { a, u, n, l } = edge(p, i), at = (s: number, y: number, d = 0): P3 => [a[0] + u[0] * s - n[0] * d, y, a[1] + u[1] * s - n[1] * d], out: P3 = [n[0], 0, n[1]];
    f.quad(at(0, beam), at(l, beam), at(l, top), at(0, top), out, wall, STUCCO); f.quad(at(0, low, 1.6), at(l, low, 1.6), at(l, beam, 1.6), at(0, beam, 1.6), out, dark, STUCCO);
    f.quad(at(0, beam), at(l, beam), at(l, beam, 1.6), at(0, beam, 1.6), [0, -1, 0], trim, WOOD);
    const posts = Math.max(1, Math.round(l / 4.5));
    for (let k = 0; k < posts; k++) {
      const q = at(((k + 0.5) * l) / posts, (low + beam) / 2, 0.35); f.box(q[0], q[1], q[2], u, 0.32, 0.32, (beam - low) / 2, wall, STUCCO);
      const c = at(((k + 0.5) * l) / posts, beam - 0.16, 0.35); f.box(c[0], c[1], c[2], u, 0.8, 0.2, 0.16, trim, WOOD);
    }
  });
}

/** Parking decks: a stucco parapet at each level and dark space between. */
function garage(f: Faces, course: Course, b: BuildingData, p: readonly Point[], wall: Color): void {
  const low = foot(course, b, p), top = b.base + b.eaves, levels = Math.round(b.eaves / 3.1), rise = b.eaves / levels, dark = new Color('#2a2724');
  p.forEach((_, i) => {
    const { a, u, n, l } = edge(p, i), at = (s: number, y: number, d = 0): P3 => [a[0] + u[0] * s - n[0] * d, y, a[1] + u[1] * s - n[1] * d], out: P3 = [n[0], 0, n[1]];
    f.quad(at(0, low, 0.7), at(l, low, 0.7), at(l, top, 0.7), at(0, top, 0.7), out, dark, VOID); f.quad(at(0, low), at(l, low), at(l, b.base + 0.9), at(0, b.base + 0.9), out, wall, STUCCO);
    for (let k = 1; k <= levels; k++) {
      const y = b.base + k * rise, hi = Math.min(top, y + 0.95), lo = y - 0.45; f.quad(at(0, lo), at(l, lo), at(l, hi), at(0, hi), out, wall, STUCCO);
      f.quad(at(0, lo), at(l, lo), at(l, lo, 0.7), at(0, lo, 0.7), [0, -1, 0], wall, STUCCO); if (hi < top) f.quad(at(0, hi), at(l, hi), at(l, hi, 0.7), at(0, hi, 0.7), [0, 1, 0], wall, STUCCO);
    }
    const posts = Math.max(1, Math.round(l / 8)); for (let k = 0; k < posts; k++) { const q = at(((k + 0.5) * l) / posts, (low + top) / 2, 0.3); f.box(q[0], q[1], q[2], u, 0.45, 0.32, (top - low) / 2, wall, STUCCO); }
  });
}

/** Flat roof inside a rounded parapet, with raised corners and rooftop plant. */
function cap(f: Faces, b: BuildingData, p: readonly Point[], wall: Color, ears: boolean, random: () => number): void {
  const top = b.base + b.eaves, up = 0.55, w = 0.5, roof = new Color(b.roofColour ?? '#b9b3a6'), n = p.length;
  const inner = p.map((_, i): Point => { const e = edge(p, (i + n - 1) % n), g = edge(p, i), k = w / Math.max(0.35, 1 + e.n[0] * g.n[0] + e.n[1] * g.n[1]); return [p[i][0] - (e.n[0] + g.n[0]) * k, p[i][1] - (e.n[1] + g.n[1]) * k]; });
  for (const t of ShapeUtils.triangulateShape(p.map(([x, z]) => new Vector2(x, z)), [])) { const [a, c, d] = t.map((i): P3 => [p[i][0], top, p[i][1]]); f.tri(a, c, d, [0, 1, 0], roof, ROOF); }
  p.forEach((a, i) => {
    const j = (i + 1) % n, c = p[j], g = edge(p, i), A = inner[i], C = inner[j], mid = (q: Point, r: Point, y: number): P3 => [q[0] * 0.75 + r[0] * 0.25, y, q[1] * 0.75 + r[1] * 0.25], h = top + up;
    f.quad([a[0], top, a[1]], [c[0], top, c[1]], [c[0], h - 0.12, c[1]], [a[0], h - 0.12, a[1]], [g.n[0], 0, g.n[1]], wall, STUCCO);
    f.quad([a[0], h - 0.12, a[1]], [c[0], h - 0.12, c[1]], mid(c, C, h), mid(a, A, h), [g.n[0] * 0.7, 0.7, g.n[1] * 0.7], wall, STUCCO);
    f.quad(mid(a, A, h), mid(c, C, h), [C[0], h - 0.05, C[1]], [A[0], h - 0.05, A[1]], [0, 1, 0], wall, STUCCO);
    f.quad([A[0], top, A[1]], [C[0], top, C[1]], [C[0], h - 0.05, C[1]], [A[0], h - 0.05, A[1]], [-g.n[0], 0, -g.n[1]], wall, STUCCO);
    const last = edge(p, (i + n - 1) % n), turn = last.u[0] * g.u[1] - last.u[1] * g.u[0];
    if (ears && turn > 0.6 && last.l > 5 && g.l > 5) for (const [e, s] of [[g, 1.1], [last, -1.1]] as const) { const x = a[0] + e.u[0] * s - e.n[0] * 0.26, z = a[1] + e.u[1] * s - e.n[1] * 0.26; f.box(x, h + 0.2, z, e.u, 1.1, 0.25, 0.25, wall, STUCCO); }
  });
  const area = Math.abs(ShapeUtils.area(p.map(([x, z]) => new Vector2(x, z)))), metal = new Color('#bdbab2'); if (area < 260 || b.kind === 'wall') return;
  const cx = p.reduce((s, q) => s + q[0], 0) / n, cz = p.reduce((s, q) => s + q[1], 0) / n;
  for (let k = 0; k < Math.min(9, area / 260); k++) {
    const q = p[(random() * n) | 0], r = p[(random() * n) | 0], s = 0.35 + random() * 0.3, x = (q[0] * s + r[0] * (1 - s)) * 0.5 + cx * 0.5, z = (q[1] * s + r[1] * (1 - s)) * 0.5 + cz * 0.5;
    if (inside(p, x, z)) f.box(x, top + 0.7, z, edge(p, 0).u, 0.8 + random() * 1.2, 0.8 + random() * 0.5, 0.65, metal, ROOF);
  }
}
function inside(p: readonly Point[], x: number, z: number): boolean { let odd = false; p.forEach((a, i) => { const c = p[(i + 1) % p.length]; if (a[1] > z !== c[1] > z && x < ((c[0] - a[0]) * (z - a[1])) / (c[1] - a[1]) + a[0]) odd = !odd; }); return odd; }

function stucco(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.94 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aStyle; varying float vStyle; varying vec3 vSpot, vOut;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvStyle = aStyle; vSpot = position; vOut = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */`#include <common>
varying float vStyle; varying vec3 vSpot, vOut; float pRough, pGlass;
float pHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float pNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(pHash(i), pHash(i + vec2(1, 0)), f.x), mix(pHash(i + vec2(0, 1)), pHash(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
int made = int(vStyle + 0.5); pRough = 0.94; pGlass = 0.0;
float close_ = 1.0 - smoothstep(20.0, 110.0, length(vViewPosition));
// Metres across the face and up it.
vec2 q = abs(vOut.y) > 0.6 ? vSpot.xz : vec2(dot(vSpot.xz, normalize(vec2(-vOut.z, vOut.x) + 1e-5)), vSpot.y);
if (made == 0) {
  // Hand-floated stucco: soft patches, faint runs below the parapet, fine grit up close.
  float patchy = pNoise(q * 0.35) * 0.6 + pNoise(q * 1.7 + 9.0) * 0.4, runs = pNoise(vec2(q.x * 2.6, q.y * 0.16));
  diffuseColor.rgb *= 0.86 + 0.2 * patchy + 0.07 * runs + 0.12 * (pNoise(q * 26.0) - 0.5) * close_;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.06, 0.97, 0.88), pNoise(q * 0.12 + 4.0));
} else if (made == 1) {
  float row = floor(q.y / 0.24), shift = pHash(vec2(row, 1.0)); vec2 c = vec2(q.x / (0.42 + 0.2 * shift) + shift * 3.0, q.y / 0.24), e = abs(fract(c) - 0.5);
  diffuseColor.rgb *= mix(1.0, 0.7 + 0.55 * pHash(floor(c)), 0.4 + 0.6 * close_) * (1.0 - 0.5 * smoothstep(0.43, 0.49, max(e.x, e.y)) * close_);
} else if (made == 2) { pRough = 0.08; pGlass = 1.0; diffuseColor.rgb *= 0.7 + 0.9 * step(0.55, pHash(floor(q / vec2(2.05, 4.6)))) * pNoise(vec2(q.x * 9.0, 2.0)); }
else if (made == 3) diffuseColor.rgb *= 0.75 + 0.45 * pNoise(vec2(q.x * 3.0, q.y * 40.0)) * close_ + 0.2 * (1.0 - close_);
else if (made == 4) diffuseColor.rgb *= 0.85 + 0.22 * pNoise(q * 0.4) + 0.1 * pNoise(q * 11.0) * close_;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = pRough;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor = mix(material.specularColor * 0.4, vec3(0.1), pGlass);');
  };
  m.customProgramCacheKey = () => 'pueblo';
  return port(m, 'pueblo');
}
