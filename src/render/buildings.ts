import { BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Mesh, MeshStandardMaterial, ShapeUtils, Vector2 } from 'three';
import type { Course } from '../course/course';
import type { Shared } from './assets';
import type { BuildingData, DeckData } from '../course/data';
import { signedDistance, type Point } from '../course/shapes';
import { Deck } from '../course/structures';
import { rng } from '../physics/types';
import { port } from './port';

/** What a face is made of. The shader draws each from its size in metres. */
const PLAIN = 0, WALL = 1, SHINGLE = 2, GRAVEL = 3, PLANKS = 4, ASPHALT = 5, LAWN = 6, DOOR = 7, STONE = 8;
type P3 = [number, number, number];

/** Collects faces of every material into one mesh. */
class Faces {
  readonly pos: number[] = []; readonly nor: number[] = []; readonly col: number[] = []; readonly uv: number[] = []; readonly info: number[] = [];
  tri(a: P3, b: P3, c: P3, n: P3, color: Color, style: number, uv: [number, number][], length = 0, height = 0): void {
    // Wound to face the way the normal does, or the far side of a double-sided face is lit from below.
    if (dot(cross(sub(b, a), sub(c, a)), n) < 0) { [b, c] = [c, b]; uv = [uv[0], uv[2], uv[1]]; }
    for (const [i, p] of [a, b, c].entries()) { this.pos.push(...p); this.nor.push(...n); this.col.push(color.r, color.g, color.b); this.uv.push(...uv[i]); this.info.push(style, length, height); }
  }
  /** Corners run round the face; `u` metres along the first edge and `v` metres up the second. */
  quad(a: P3, b: P3, c: P3, d: P3, color: Color, style = PLAIN, length = 0, height = 0, v0 = 0): void {
    const e = sub(b, a), f = sub(d, a), n = unit(cross(e, f)), u = len(e), v = len(f), k = dot(f, unit(e));
    this.tri(a, b, c, n, color, style, [[0, v0], [u, v0], [k + len(sub(c, d)), v0 + v]], length, height);
    this.tri(a, c, d, n, color, style, [[0, v0], [k + len(sub(c, d)), v0 + v], [k, v0 + v]], length, height);
  }
  /** A post, rail or kerb: a box `w` wide and `h` tall along a line. */
  beam(a: P3, b: P3, w: number, h: number, color: Color, style = PLAIN): void {
    const e = unit(sub(b, a)), s: P3 = Math.abs(e[1]) > 0.9 ? [w / 2, 0, 0] : scale(unit(cross(e, [0, 1, 0])), w / 2), t: P3 = Math.abs(e[1]) > 0.9 ? [0, 0, h / 2] : scale(unit(cross(s, e)), h / 2);
    const at = (p: P3, i: number, j: number): P3 => [p[0] + s[0] * i + t[0] * j, p[1] + s[1] * i + t[1] * j, p[2] + s[2] * i + t[2] * j];
    for (const [i, j, k, l] of [[-1, 1, 1, 1], [1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1]]) this.quad(at(a, i, j), at(b, i, j), at(b, k, l), at(a, k, l), color, style);
    this.quad(at(a, -1, -1), at(a, -1, 1), at(a, 1, 1), at(a, 1, -1), color, style); this.quad(at(b, -1, 1), at(b, -1, -1), at(b, 1, -1), at(b, 1, 1), color, style);
  }
  geometry(): BufferGeometry {
    const g = new BufferGeometry(), put = (name: string, data: number[], n: number) => g.setAttribute(name, new BufferAttribute(new Float32Array(data), n));
    put('position', this.pos, 3); put('normal', this.nor, 3); put('color', this.col, 3); put('aUv', this.uv, 2); put('aInfo', this.info, 3);
    return g;
  }
}
const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], scale = (a: P3, k: number): P3 => [a[0] * k, a[1] * k, a[2] * k];
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: P3, b: P3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a: P3): number => Math.hypot(...a), unit = (a: P3): P3 => scale(a, 1 / (len(a) || 1));

const WALLS = { desert: ['#cbb391', '#c2a27c', '#d6c6a8', '#b8946f', '#d9cdb8', '#c7ab8c', '#bfa58a'], prairie: ['#ece9e0', '#dcd8cc', '#cfc7b4', '#b4b3a6', '#a7805f'], woods: ['#e9e6dc', '#d8d4c6', '#c9bfa8', '#a9a493', '#8d8577'], links: ['#b5a98f', '#a89c85', '#c2b699', '#9b9180', '#cfc7b2', '#e2ddd0'], dunes: ['#a8a294', '#b9b3a4', '#8f897c', '#c8c2b3'] };
const ROOFS = { desert: ['#8a6a55', '#7b6a5e', '#94765c', '#6f6259', '#9a6a50'], prairie: ['#5d5751', '#4e4c4a', '#6b5f54', '#7a7468'], woods: ['#5a5550', '#4b4a49', '#6a5d50', '#59605f'], links: ['#565b63', '#4d525a', '#61656a', '#5a5a5c', '#70493b'], dunes: ['#4b4b4a', '#55534f', '#5f5b55'] };

const BLOCK = 220;
/** Everything built near the holes: houses and clubhouses from their mapped outlines, bridges, and tunnels under roads. */
export function createBuildings(course: Course, { tex }: Shared): Group {
  // Kept in blocks of land, so that what is out of view costs nothing.
  const blocks = new Map<string, Faces>(), block = ([x, z]: Point): Faces => { const k = `${Math.round(x / BLOCK)},${Math.round(z / BLOCK)}`; let f = blocks.get(k); if (!f) blocks.set(k, f = new Faces()); return f; };
  const random = rng(11), region = course.data.look?.region ?? 'desert', pick = (l: string[]) => l[(random() * l.length) | 0];
  for (const b of course.data.buildings) {
    const wall = new Color(b.wall ?? pick(WALLS[region])), roof = new Color(b.roofColour ?? (b.roof === 'flat' ? (region === 'links' || region === 'dunes' ? '#7d7f80' : '#a39a8c') : pick(ROOFS[region]))), trim = new Color(b.trim ?? (region === 'desert' ? '#6d5844' : '#f1efe8'));
    if (!b.hidden) raise(block(b.outline[0]), course, b, wall, roof, trim, random);
  }
  for (const d of course.data.decks) if (!d.hidden) span(block(d.line[0]), course, d);
  const group = new Group(), material = builtMaterial(tex);
  for (const f of blocks.values()) if (f.pos.length) { const mesh = new Mesh(f.geometry(), material); mesh.castShadow = mesh.receiveShadow = true; group.add(mesh); }
  return group;
}

/** Corners in order, turning so that walls face out, with needless points dropped. */
function tidy(outline: readonly Point[]): Point[] {
  let p = outline.slice(); if (p.length > 1 && Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) < 0.05) p = p.slice(0, -1);
  p = p.filter((b, i) => { const a = p[(i + p.length - 1) % p.length], c = p[(i + 1) % p.length]; return Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) > 0.04; });
  let area = 0; p.forEach((a, i) => { const b = p[(i + 1) % p.length]; area += a[0] * b[1] - b[0] * a[1]; });
  return area > 0 ? p.reverse() : p;
}
const inward = (a: Point, b: Point): Point => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; };

function raise(f: Faces, course: Course, b: BuildingData, wall: Color, roof: Color, trim: Color, random: () => number): void {
  const p = tidy(b.outline), n = p.length, flat = b.roof === 'flat', eaves = b.base + b.eaves; if (n < 3) return;
  let low = b.base; for (const [x, z] of p) low = Math.min(low, course.height(x, z));
  const top = flat ? eaves + 0.45 : eaves, floor = low - 0.4, longest = Math.max(...p.map((a, i) => Math.hypot(a[0] - p[(i + 1) % n][0], a[1] - p[(i + 1) % n][1])));
  let door = random() < 0.85;
  p.forEach((a, i) => {
    const c = p[(i + 1) % n], l = Math.hypot(c[0] - a[0], c[1] - a[1]), style = b.kind === 'shed' ? PLAIN : door && l === longest ? DOOR : WALL; if (style === DOOR) door = false;
    f.quad([a[0], floor, a[1]], [c[0], floor, c[1]], [c[0], top, c[1]], [a[0], top, a[1]], wall, style, l, b.eaves, floor - b.base);
  });
  const triangles = ShapeUtils.triangulateShape(p.map(([x, z]) => new Vector2(x, z)), []);
  if (flat) {
    const w = 0.28;
    for (const t of triangles) { const q = t.map((i): P3 => [p[i][0], eaves, p[i][1]]); faceUp(f, q, roof, GRAVEL); }
    const inner = inset(p, w);
    p.forEach((a, i) => {
      const j = (i + 1) % n, c = p[j], u = inner[i], v = inner[j];
      f.quad([a[0], top, a[1]], [c[0], top, c[1]], [v[0], top, v[1]], [u[0], top, u[1]], trim);
      f.quad([v[0], eaves, v[1]], [u[0], eaves, u[1]], [u[0], top, u[1]], [v[0], top, v[1]], wall);
    });
    // Plant on the bigger roofs.
    const area = Math.abs(ShapeUtils.area(p.map(([x, z]) => new Vector2(x, z)))); const poly = Float64Array.from(p.flat());
    for (let k = 0; k < Math.min(6, area / 120); k++) {
      const [cx, cz] = p[(random() * n) | 0], [mx, mz] = mean(p), s = 0.2 + random() * 0.8, x = cx + (mx - cx) * s, z = cz + (mz - cz) * s;
      if (signedDistance(poly, x, z) > 1.6) f.beam([x - 0.8, eaves + 0.5, z], [x + 0.8, eaves + 0.5, z], 1.1, 1, new Color('#b9b7b0'));
    }
    return;
  }
  const poly = Float64Array.from(p.flat()); let deep = 0.5; const xs = p.map((q) => q[0]), zs = p.map((q) => q[1]), step = Math.max(0.5, Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) / 16);
  for (let x = Math.min(...xs); x < Math.max(...xs); x += step) for (let z = Math.min(...zs); z < Math.max(...zs); z += step) deep = Math.max(deep, signedDistance(poly, x, z));
  const rise = (b.ridge - b.eaves) / deep, over = 0.45, rim = inset(p, -over), y = (d: number) => eaves + d * rise + 0.12;
  const convex = p.every((a, i) => { const q = p[(i + 1) % n], r = p[(i + 2) % n]; return (q[0] - a[0]) * (r[1] - q[1]) - (q[1] - a[1]) * (r[0] - q[0]) < 0; });
  const normals = p.map((a, i): P3 => { const k = inward(a, p[(i + 1) % n]); return unit([-k[0] * rise, 1, -k[1] * rise]); });
  p.forEach((a, i) => {
    const j = (i + 1) % n, k = inward(a, p[j]), ex = unit([p[j][0] - a[0], 0, p[j][1] - a[1]]), d = (q: Point) => (q[0] - a[0]) * k[0] + (q[1] - a[1]) * k[1];
    const at = (q: Point): P3 => [q[0], y(d(q)), q[1]], uv = (q: Point): [number, number] => [(q[0] - a[0]) * ex[0] + (q[1] - a[1]) * ex[2], d(q)];
    if (convex) {
      // This wall's slope is the part of the roof that lies nearer to it than to any other wall.
      let part = rim.slice();
      for (let m = 0; m < n && part.length; m++) if (m !== i) { const o = p[m], q = inward(o, p[(m + 1) % n]); part = clip(part, (s) => (s[0] - o[0]) * q[0] + (s[1] - o[1]) * q[1] - d(s)); }
      for (let m = 1; m + 1 < part.length; m++) f.tri(at(part[0]), at(part[m]), at(part[m + 1]), normals[i], roof, SHINGLE, [uv(part[0]), uv(part[m]), uv(part[m + 1])]);
    } else {
      const c = p[j], u = rim[i], v = rim[j];
      f.tri(at(u), at(v), at(c), normals[i], roof, SHINGLE, [uv(u), uv(v), uv(c)]); f.tri(at(u), at(c), at(a), normals[i], roof, SHINGLE, [uv(u), uv(c), uv(a)]);
    }
    const u = rim[i], v = rim[j], e = y(-over);
    f.quad([u[0], e - 0.2, u[1]], [v[0], e - 0.2, v[1]], [v[0], e, v[1]], [u[0], e, u[1]], trim);
    f.quad([a[0], e - 0.2, a[1]], [p[j][0], e - 0.2, p[j][1]], [v[0], e - 0.2, v[1]], [u[0], e - 0.2, u[1]], trim);
  });
  if (convex) return;
  // An outline with corners turning in: cut the plan into small pieces, each belonging to its nearest wall.
  const nearest = (q: Point): number => { let best = 0, m = Infinity; p.forEach((a, i) => { const c = p[(i + 1) % n], ex = c[0] - a[0], ez = c[1] - a[1], t = Math.max(0, Math.min(1, ((q[0] - a[0]) * ex + (q[1] - a[1]) * ez) / (ex * ex + ez * ez))), d = Math.hypot(q[0] - a[0] - ex * t, q[1] - a[1] - ez * t); if (d < m) { m = d; best = i; } }); return best; };
  // Pieces grow with the roof, or a clubhouse would take as many as a street of houses.
  const fine = Math.max(0.75, Math.sqrt(Math.abs(ShapeUtils.area(p.map(([x, z]) => new Vector2(x, z))))) / 16);
  const cut = (a: Point, b2: Point, c: Point): void => {
    const e = [dist(a, b2), dist(b2, c), dist(c, a)], long = Math.max(...e);
    if (long > fine) { const m = e.indexOf(long), q = [a, b2, c], s = q[m], t = q[(m + 1) % 3], o = q[(m + 2) % 3], h: Point = [(s[0] + t[0]) / 2, (s[1] + t[1]) / 2]; cut(s, h, o); cut(h, t, o); return; }
    const i = nearest([(a[0] + b2[0] + c[0]) / 3, (a[1] + b2[1] + c[1]) / 3]), o = p[i], k = inward(o, p[(i + 1) % n]), q = [a, b2, c];
    f.tri(...(q.map((s): P3 => [s[0], y(Math.max(0, signedDistance(poly, s[0], s[1]))), s[1]]) as [P3, P3, P3]), normals[i], roof, SHINGLE, q.map((s): [number, number] => [(s[0] - o[0]) * -k[1] + (s[1] - o[1]) * k[0], (s[0] - o[0]) * k[0] + (s[1] - o[1]) * k[1]]));
  };
  for (const t of triangles) cut(p[t[0]], p[t[1]], p[t[2]]);
}
const dist = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const mean = (p: readonly Point[]): Point => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];
function faceUp(f: Faces, q: P3[], color: Color, style: number): void { f.tri(q[0], q[1], q[2], [0, 1, 0], color, style, q.map((s): [number, number] => [s[0], s[2]])); }

/** The outline moved in by `w` metres, or out when negative. */
function inset(p: readonly Point[], w: number): Point[] {
  return p.map((b, i) => {
    const a = p[(i + p.length - 1) % p.length], c = p[(i + 1) % p.length], u = inward(a, b), v = inward(b, c), k = w / Math.max(0.35, 1 + u[0] * v[0] + u[1] * v[1]);
    return [b[0] + (u[0] + v[0]) * k, b[1] + (u[1] + v[1]) * k];
  });
}
/** Keeps the part of a polygon where `side` is positive. */
function clip(p: readonly Point[], side: (q: Point) => number): Point[] {
  const out: Point[] = [];
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length], s = side(a), t = side(b);
    if (s >= 0) out.push(a);
    if (s * t < 0) { const k = s / (s - t); out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]); }
  });
  return out;
}

const TOPS: Record<DeckData['kind'], [string, number]> = { road: ['#5d5d5f', ASPHALT], grass: ['#5f7738', LAWN], cart: ['#b3a78f', PLAIN], wood: ['#9a7a58', PLANKS], stone: ['#a79c8a', STONE] };

/** A bridge, or a road over a tunnel: top, sides, underside and railings, with walls down to the ground on either hand of a passage. */
function span(f: Faces, course: Course, d: DeckData): void {
  const deck = new Deck(d), [tint, style] = TOPS[d.kind], top = new Color(tint), side = new Color(d.kind === 'wood' ? '#7d6146' : d.kind === 'stone' ? '#9d927f' : '#b5aa97'), face = d.kind === 'wood' ? PLANKS : d.kind === 'stone' ? STONE : PLAIN, half = d.width / 2, below = side.clone().lerp(new Color('#4a4f5c'), 0.7).multiplyScalar(0.35);  // the light off sunny ground is no use under here
  const pass = d.passage, [ax, az] = pass?.line[0] ?? [0, 0], [bx, bz] = pass?.line[1] ?? [1, 0], l = Math.hypot(bx - ax, bz - az), fx = (bx - ax) / l, fz = (bz - az) / l;
  const across = (x: number, z: number) => (x - ax) * -fz + (z - az) * fx, room = (pass?.width ?? 0) / 2;
  // Stations along the deck, with one exactly on each side of the passage where it meets either face.
  for (let i = 1; i < d.line.length; i++) {
    const [px, pz] = d.line[i - 1], [qx, qz] = d.line[i], long = Math.hypot(qx - px, qz - pz), ex = (qx - px) / long, ez = (qz - pz) / long, cuts = new Set<number>([0, long]);
    for (let s = 1; s < long; s++) cuts.add(s);
    if (pass) for (const h of [half, -half]) { const from = across(px - ez * h, pz + ex * h), rate = across(px - ez * h + ex, pz + ex * h + ez) - from; for (const e of [room, -room]) { const s = (e - from) / rate; if (s > 0.02 && s < long - 0.02) cuts.add(s); } }
    const list = [...cuts].sort((a, b) => a - b);
    const at = (s: number, h: number): P3 => { const x = px + ex * s - ez * h, z = pz + ez * s + ex * h; return [x, d.top[i - 1] + ((d.top[i] - d.top[i - 1]) * s) / long, z]; };
    for (let k = 1; k < list.length; k++) {
      const a = list[k - 1], b = list[k], al = at(a, -half), bl = at(b, -half), ar = at(a, half), br = at(b, half), down = (p: P3, y: number): P3 => [p[0], y, p[2]], thin = (p: P3) => p[1] - d.thick;
      f.quad(ar, br, bl, al, top, style, 0, 0, 0);
      for (const [p, q, out] of [[al, bl, -1], [br, ar, 1]] as const) {
        const m = across((p[0] + q[0]) / 2, (p[2] + q[2]) / 2), open = !pass || Math.abs(m) < room, foot = (s: P3) => open ? thin(s) : Math.min(thin(s), course.height(s[0] - ez * out * 0.3, s[2] + ex * out * 0.3) - 0.6);
        f.quad(down(p, foot(p)), down(q, foot(q)), q, p, side, face, 0, 0, 0);
      }
      f.quad(down(al, thin(al)), down(bl, thin(bl)), down(br, thin(br)), down(ar, thin(ar)), below);
    }
    if (d.rail) {
      const metal = new Color('#4c4f4e'), solid = d.kind === 'stone' || d.kind === 'road', wood = d.kind === 'wood', posts = Math.max(1, Math.round(long / 1.8));
      for (const h of [-half + 0.08, half - 0.08]) {
        const lift = (p: P3, y: number): P3 => [p[0], p[1] + y, p[2]];
        if (solid) f.beam(lift(at(0, h), d.rail / 2), lift(at(long, h), d.rail / 2), 0.26, d.rail, side, face);
        else {
          for (const y of [d.rail, d.rail * 0.55, d.rail * 0.2]) f.beam(lift(at(0, h), y - 0.05), lift(at(long, h), y - 0.05), wood ? 0.1 : 0.05, wood ? 0.09 : 0.05, wood ? side : metal);
          for (let k = 0; k <= posts; k++) f.beam(lift(at((long * k) / posts, h), -0.1), lift(at((long * k) / posts, h), d.rail + 0.04), wood ? 0.13 : 0.06, wood ? 0.13 : 0.06, wood ? side : metal);
        }
      }
    }
  }
  if (!pass) return;
  // The two walls of the passage, from one face of the deck to the other.
  const lining = new Color('#a39a89');
  for (const s of [room, -room]) {
    let last: { p: P3; y: number } | null = null;
    // Fine steps, so the wall reaches the face of the deck with no gap to see through.
    const under = (t: number) => deck.top(ax + fx * t - fz * s, az + fz * t + fx * s) !== null;
    for (let t = -d.width; t <= l + d.width; t += under(t) === under(t + 0.25) ? 0.25 : 0.02) {
      const x = ax + fx * t - fz * s, z = az + fz * t + fx * s, h = deck.top(x, z);
      if (h === null) { last = null; continue; }
      const now = { p: [x, course.height(x, z) - 0.6, z] as P3, y: h - d.thick + 0.02 };
      if (last) { const a: P3 = [last.p[0], last.y, last.p[2]], b: P3 = [x, now.y, z]; if (s > 0) f.quad(last.p, now.p, b, a, lining); else f.quad(now.p, last.p, a, b, lining); }
      last = now;
    }
  }
}

function builtMaterial(tex: Shared['tex']): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.bPlaster = { value: tex.plasterNormal }; s.uniforms.bWood = { value: tex.woodGrain };
    s.uniforms.bStone = { value: tex.stoneNormal }; s.uniforms.bGround = { value: tex.earth };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aUv; attribute vec3 aInfo; varying vec2 vFace; flat varying vec3 vInfo; varying vec3 vSpot;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFace = aUv; vInfo = aInfo; vSpot = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */`#include <common>
varying vec2 vFace; flat varying vec3 vInfo; varying vec3 vSpot;
uniform sampler2D bPlaster, bWood, bStone, bGround;
float bRough; float bGlass; float bRelief; vec2 bMap;
// Derivative tangent frame: each face has metre UVs already, including the roof slopes.
mat3 bFrame(vec3 point, vec3 n, vec2 uv) {
  vec3 v0 = dFdx(point), v1 = dFdy(point); vec2 s0 = dFdx(uv), s1 = dFdy(uv);
  vec3 a = cross(v1, n), b = cross(n, v0);
  vec3 t = a * s0.x + b * s1.x, u = a * s0.y + b * s1.y;
  float k = inversesqrt(max(1e-12, max(dot(t,t),dot(u,u))));
  return mat3(t*k,u*k,n);
}
float bHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float bNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(bHash(i), bHash(i + vec2(1, 0)), f.x), mix(bHash(i + vec2(0, 1)), bHash(i + vec2(1, 1)), f.x), f.y); }
// 1 inside a box, with edges that soften as they shrink to a pixel.
float bBox(vec2 p, vec2 a, vec2 b) { vec2 w = max(fwidth(p), 1e-4), q = smoothstep(a - w, a + w, p) * (1.0 - smoothstep(b - w, b + w, p)); return q.x * q.y; }
float bLine(float v, float half_) { float w = fwidth(v); return (1.0 - smoothstep(half_, half_ + w, abs(v))) * clamp(half_ * 3.0 / max(w, 1e-5), 0.0, 1.0); }`)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
bRough = 0.92; bGlass = 0.0; bRelief = 0.0; bMap = vec2(0.0);
int kind = int(vInfo.x + 0.5);
vec2 q = vFace; float near_ = 1.0 - smoothstep(25.0, 90.0, length(vViewPosition));
vec3 at = vSpot; float grit = mix(1.0, 0.9 + 0.2 * bNoise((at.xz + at.y * 1.7) * 9.0), near_), stain = 0.92 + 0.14 * bNoise((at.xz + at.y) * 0.5);
vec3 paint = diffuseColor.rgb * grit * stain;
float detail = 1.0 - smoothstep(22.0, 75.0, length(vViewPosition));
// All detail is on the painted surface, not the course geometry. Natural material variation is low
// contrast and fades before it becomes subpixel noise; the base colour of each building still wins.
if (detail > 0.0) {
  if (kind == 1 || kind == 7 || kind == 0) {
    bMap = (texture2D(bPlaster, q / 0.95).xy * 2.0 - 1.0) * 0.40 * detail;
    bRough = 0.89;
  } else if (kind == 8) {
    bMap = (texture2D(bStone, q / 1.5).xy * 2.0 - 1.0) * 0.35 * detail;
  } else if (kind == 2 || kind == 3 || kind == 5) {
    float gritPhoto = texture2D(bGround, q / 0.65).b;
    paint *= mix(1.0, 0.82 + 0.36 * gritPhoto, detail);
    bRelief += (gritPhoto-0.5) * 0.0025 * detail;
  } else if (kind == 4) {
    float wood = dot(texture2D(bWood, vec2(q.y/1.8,q.x/0.55)).rgb,vec3(0.2126,0.7152,0.0722));
    paint *= mix(1.0,0.77+0.70*wood,detail);
    bRelief += (wood-0.48)*0.002*detail;
    bRough = 0.75;
  }
}
if (kind == 1 || kind == 7) {
  // Splash and dust along the foot of the wall, and shade under the eaves.
  paint *= mix(0.74, 1.0, smoothstep(-0.1, 0.55, q.y)) * mix(1.0, 0.78, smoothstep(vInfo.z - 0.55, vInfo.z, q.y));
  float bays = max(1.0, floor(vInfo.y / 3.6)), bay = vInfo.y / bays, storeys = max(1.0, floor(vInfo.z / 2.7 + 0.2)), tall = vInfo.z / storeys;
  vec2 id = floor(vec2(q.x / bay, q.y / tall)), r = vec2(q.x - (id.x + 0.5) * bay, q.y - id.y * tall);
  bool entry = kind == 7 && id.y < 0.5 && abs(id.x - floor(bays * 0.5)) < 0.5;
  float seed = bHash(id + vInfo.yz), wide = min(bay * 0.36, 0.55 + 0.5 * step(0.45, seed));
  if (id.y >= 0.0 && id.y < storeys && vInfo.y > 2.2 && (entry || seed > 0.16)) {
    vec2 lo = entry ? vec2(-0.55, 0.0) : vec2(-wide, 0.95), hi = entry ? vec2(0.55, 2.1) : vec2(wide, min(2.15, tall - 0.35));
    float frame = bBox(r, lo - 0.1, hi + 0.1), pane = bBox(r, lo, hi);
    vec3 trim = mix(vec3(0.72, 0.69, 0.62), diffuseColor.rgb * 0.6, step(0.5, bHash(vInfo.yz)));
    paint = mix(paint, trim, frame);
    bMap *= 1.0 - frame; bRelief += detail * (0.009 * frame - 0.017 * pane);
    if (entry) paint = mix(paint, vec3(0.16, 0.10, 0.07) * (0.85 + 0.3 * bNoise(r * vec2(30.0, 2.0))) * (1.0 - 0.4 * bBox(r, vec2(-0.36, 1.2), vec2(0.36, 1.9))), pane);
    else {
      float bars = max(bLine(r.x, 0.022), bLine(r.y - (lo.y + hi.y) * 0.5, 0.018) * step(0.5, seed));
      float curtain = smoothstep(0.35, 0.95, abs(r.x) / wide + 0.25 * bNoise(vec2(r.x * 22.0, 1.0)));
      vec3 inside = mix(vec3(0.020, 0.024, 0.028), vec3(0.20, 0.19, 0.17), curtain * step(0.35, fract(seed * 7.0)));
      // The reveal throws a shadow along the top of the glass.
      inside *= 1.0 - 0.6 * smoothstep(hi.y - 0.22, hi.y - 0.05, r.y);
      paint = mix(paint, mix(inside, trim, bars), pane);
      bGlass = pane * (1.0 - bars); bRough = mix(bRough, 0.12, bGlass); bRelief += detail * 0.012 * pane * bars;
    }
    paint *= 1.0 - 0.45 * bBox(r, vec2(lo.x - 0.1, lo.y - 0.2), vec2(hi.x + 0.1, lo.y - 0.12)) * (entry ? 0.0 : 1.0);
  }
} else if (kind == 2) {
  float row = floor(q.y / 0.19), tab = floor(q.x / 0.31 + 0.5 * mod(row, 2.0));
  bRelief -= 0.006 * detail * bLine(fract(q.y / 0.19) - 0.06, 0.09);
  paint *= mix(1.0, 0.8 + 0.42 * bHash(vec2(row, tab)), 0.85 * near_ + 0.1) * (1.0 - 0.4 * bLine(fract(q.y / 0.19) - 0.06, 0.07)) * (1.0 - 0.25 * bLine(fract(q.x / 0.31 + 0.5 * mod(row, 2.0)) - 0.5, 0.04));
} else if (kind == 3) paint *= 0.85 + 0.3 * bNoise(q * 14.0) * near_;
else if (kind == 4) { bRelief -= 0.003 * detail * bLine(fract(q.x / 0.15) - 0.5, 0.06); float board = floor(q.x / 0.15); paint *= (0.78 + 0.4 * bHash(vec2(board, 3.0))) * (0.9 + 0.2 * bNoise(vec2(q.x * 60.0, q.y * 3.0)) * near_) * (1.0 - 0.7 * bLine(fract(q.x / 0.15) - 0.5, 0.05)); }
else if (kind == 5) paint *= 0.82 + 0.36 * bHash(floor(q * 60.0)) * near_ + 0.18 * (1.0 - near_);
else if (kind == 6) paint *= 0.7 + 0.6 * bNoise(q * 23.0) * bNoise(q * 3.0 + 4.0) + 0.2;
else if (kind == 8) {
  float row = floor(q.y / 0.28), shift = bHash(vec2(row, 1.0)) * 0.5; vec2 c = vec2(q.x / 0.55 + shift, q.y / 0.28);
  bRelief -= 0.008*detail*max(bLine(fract(c.x)-0.03,0.04),bLine(fract(c.y)-0.05,0.06));
  paint *= (0.75 + 0.45 * bHash(floor(c))) * (1.0 - 0.5 * max(bLine(fract(c.x) - 0.03, 0.03), bLine(fract(c.y) - 0.05, 0.05)));
}
diffuseColor.rgb = paint;`)
      .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
vec3 dp0 = dFdx(-vViewPosition), dp1 = dFdy(-vViewPosition);
vec3 r0 = cross(dp1, normal), r1 = cross(normal, dp0);
float det = dot(dp0,r0);
vec3 grad = sign(det) * (dFdx(bRelief)*r0 + dFdy(bRelief)*r1);
if (abs(det) > 1e-10) normal = normalize(abs(det)*normal - grad);
vec3 tangentNormal = normalize(vec3(bMap,1.0));
normal = normalize(bFrame(-vViewPosition,normal,vFace)*tangentNormal);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = bRough;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor = mix(material.specularColor * 0.5, vec3(0.055), bGlass); material.specularF90 = mix(0.12, 1.0, bGlass);');
  };
  return port(m, 'built', { plaster: tex.plasterNormal, wood: tex.woodGrain, stone: tex.stoneNormal, earth: tex.earth });
}
