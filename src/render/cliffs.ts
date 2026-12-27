import { BufferAttribute, BufferGeometry, Group, IcosahedronGeometry, LOD, Mesh, MeshDepthMaterial, MeshStandardMaterial, Vector3 } from 'three';
import { distances, noise, swell } from '../course/coast';
import type { Course } from '../course/course';
import { smoothstep } from '../course/shapes';
import { rng } from '../physics/types';
import type { Assets } from './assets';
import type { GroundUniforms } from './ground';
import { port } from './port';

/** Metres of coast gathered into one mesh, so that what is out of view costs nothing. */
const BLOCK = 90;
/** A coast of more blocks than this is thinned from so many metres off, its corners gathered every few metres. */
const LONG = 150, AFAR = 450, GATHER = 2.8;
/** How far the ordinary ground is let down where a cliff is drawn over it, so that it never shows through. */
export const LET_DOWN = 1.7;
/** Where the rock begins to be drawn, as a share of `Course.crag`. */
const EDGE = 0.3;
interface V { x: number; y: number; z: number }

/** A spot on the drawn face of the coast: the course's own ground, pushed out into buttresses and back into gullies where it is steep. */
export function face(course: Course, x: number, z: number, out: V): number {
  course.groundGradient(x, z, G); const y = course.ground(x, z), slope = Math.hypot(G.x, G.z), l = Math.hypot(1, slope), crag = course.crag(x, z);
  const upright = smoothstep(0.55, 1.25, slope) * smoothstep(EDGE, 0.95, crag);
  // Creases run up and down the face, as the joints in the real one do, and barely change with height.
  const ribs = 1.75 * swell(x / 8.5, y / 34, z / 8.5) + 0.8 * swell(x / 3.1 + 40, y / 11, z / 3.1), rough = 0.4 * noise(x / 1.2, y / 1.7, z / 1.2) - 0.2;
  // Ledges are chipped into angular blocks, too shallow to hide a ball that lies on them.
  const chips = 0.16 * (Math.abs(noise(x / 0.9, 3, z / 2.1) - 0.5) + Math.abs(noise(x / 2.4 + 9, 4, z / 0.8) - 0.5)) * 2 - 0.1;
  // Its edge dives under the turf or the sand beside it.
  const push = upright * (ribs - 1.15 + rough) + (1 - upright) * (0.03 + chips * smoothstep(0.7, 1, crag)) - 0.5 * smoothstep(EDGE + 0.2, 0.05, crag);
  out.x = x - (G.x / l) * push; out.y = y + push / l; out.z = z - (G.z / l) * push;
  // How deep in a crease this is, for its shade.
  return 1 - upright * smoothstep(1.15, 0.1, ribs) * 0.62;
}
const G = { x: 0, y: 0, z: 0 };

/**
 * The cliffs, ledges, reefs and boulders of a rocky coast, meshed far more finely than the rest of the ground.
 * A ball meets the ground they are drawn on, which plays as rock.
 */
export function createCliffs(course: Course, assets: Assets, uniforms: GroundUniforms, coarse: boolean): Group {
  const group = new Group(), sea = course.data.sea; if (!course.shore || sea === undefined || !assets.rock) return group;
  const h = course.heights, f = course.fields, turf = distances(h, (i) => f.waste.get(i) < 0.35 && f.water.get(i) < 0, 24);
  const step = coarse ? 1.7 : 1.3, half = step / 2, nx = Math.floor(((h.nx - 1) * h.cell - 8) / step), nz = Math.floor(((h.nz - 1) * h.cell - 8) / step), x0 = h.minX + 4, z0 = h.minZ + 4;
  // First which cells are rock at all, and which of those are steep enough to be cut in four.
  const kind = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + (i + 0.5) * step, z = z0 + (j + 0.5) * step; if (course.stony(x, z) === 0) continue;
    if (Math.max(course.crag(x, z), course.crag(x - half, z - half), course.crag(x + half, z - half), course.crag(x - half, z + half), course.crag(x + half, z + half)) < EDGE || course.ground(x, z) < sea - 1.3) continue;
    course.groundGradient(x, z, G); kind[j * nx + i] = Math.hypot(G.x, G.z) > 0.45 ? 2 : 1;
  }
  const pos: number[] = [], tone: number[] = [], index: number[] = [], seen = new Map<number, number>(), p = { x: 0, y: 0, z: 0 }, wide = nx * 2 + 1;
  const vertex = (i: number, j: number): number => {
    const k = j * wide + i; let n = seen.get(k);
    if (n === undefined) {
      const x = x0 + i * half, z = z0 + j * half, ao = face(course, x, z, p), hz = Math.round((z - h.minZ) / h.cell), hx = Math.round((x - h.minX) / h.cell);
      seen.set(k, n = pos.length / 3); pos.push(p.x, p.y, p.z); tone.push(ao * 255, 255 * (1 - turf[hz * h.nx + hx] / 24));
    }
    return n;
  };
  const at = (i: number, j: number) => (i < 0 || j < 0 || i >= nx || j >= nz ? 0 : kind[j * nx + i]), blocks = new Map<number, number[]>();
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = at(i, j); if (!k) continue; const a = i * 2, b = j * 2, start = index.length;
    if (k === 2) for (let v = 0; v < 2; v++) for (let u = 0; u < 2; u++) { const q = vertex(a + u, b + v), r = vertex(a + u + 1, b + v), s = vertex(a + u, b + v + 1), t = vertex(a + u + 1, b + v + 1); if ((u + v) & 1) index.push(q, s, r, r, s, t); else index.push(q, s, t, q, t, r); }
    else {
      // A whole cell takes in the middle of any side it shares with a cut one, so that no crack opens there.
      const rim = [vertex(a, b)]; if (at(i - 1, j) === 2) rim.push(vertex(a, b + 1)); rim.push(vertex(a, b + 2)); if (at(i, j + 1) === 2) rim.push(vertex(a + 1, b + 2));
      rim.push(vertex(a + 2, b + 2)); if (at(i + 1, j) === 2) rim.push(vertex(a + 2, b + 1)); rim.push(vertex(a + 2, b)); if (at(i, j - 1) === 2) rim.push(vertex(a + 1, b));
      if (rim.length === 4) index.push(rim[0], rim[1], rim[2], rim[0], rim[2], rim[3]);
      else { const m = vertex(a + 1, b + 1); rim.forEach((r, n) => index.push(m, r, rim[(n + 1) % rim.length])); }
    }
    const key = Math.floor((i * step) / BLOCK) * 4096 + Math.floor((j * step) / BLOCK); let list = blocks.get(key); if (!list) blocks.set(key, list = []);
    for (let n = start; n < index.length; n++) list.push(index[n]);
  }
  boulders(course, sea, turf, pos, tone, (x, z, list) => { const key = Math.floor((x - x0) / BLOCK) * 4096 + Math.floor((z - z0) / BLOCK), to = blocks.get(key); if (to) for (const n of list) to.push(n); else blocks.set(key, list); });
  const normal = normals(pos, [...blocks.values()]), material = rockMaterial(assets, uniforms, sea, course.data.look?.bareCoast ? 1 : course.data.look?.basalt ? -1 : 0), shade = new MeshDepthMaterial();
  // What casts the shadow lies a little inside what is seen, or rock that the sun only grazes would be flecked with its own shade.
  shade.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed -= normal * 0.18;'); };
  /** One mesh of its own corners from a run of triangles among all of them. */
  const piece = (list: readonly number[]): Mesh => {
    const own = new Map<number, number>(), order = new Uint32Array(list.length);
    list.forEach((v, n) => { let k = own.get(v); if (k === undefined) own.set(v, k = own.size); order[n] = k; });
    const P = new Float32Array(own.size * 3), N = new Int8Array(own.size * 4), T = new Uint8Array(own.size * 4);
    for (const [v, k] of own) { for (let c = 0; c < 3; c++) { P[k * 3 + c] = pos[v * 3 + c]; N[k * 4 + c] = normal[v * 3 + c] * 127; } T[k * 4] = tone[v * 2]; T[k * 4 + 1] = tone[v * 2 + 1]; }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(P, 3)); g.setAttribute('normal', new BufferAttribute(N, 4, true)); g.setAttribute('tone', new BufferAttribute(T, 4, true)); g.setIndex(new BufferAttribute(order, 1)); g.computeBoundingSphere();
    const m = new Mesh(g, material); m.customDepthMaterial = shade; m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; return m;
  };
  if (blocks.size <= LONG) { for (const list of blocks.values()) group.add(piece(list)); return group; }
  // Most of a very long coast is far off at any time. There, nine blocks are drawn as one, from a fraction of their corners.
  const sheets = new Map<number, number[][]>();
  for (const [key, list] of blocks) { const k = Math.floor(key / 4096 / 3) * 4096 + Math.floor((key % 4096) / 3), sheet = sheets.get(k); if (sheet) sheet.push(list); else sheets.set(k, [list]); }
  for (const lists of sheets.values()) {
    const near = new Group(), far = piece(gathered(lists, pos)), { x, y, z } = far.geometry.boundingSphere!.center, lod = new LOD(); for (const list of lists) near.add(piece(list)); far.castShadow = false; lod.position.set(x, y, z);
    for (const [part, from] of [[near, 0], [far, AFAR]] as const) { part.position.set(-x, -y, -z); part.updateMatrix(); part.matrixAutoUpdate = false; lod.addLevel(part, from, 0.04); }
    lod.updateMatrix(); lod.matrixAutoUpdate = false; group.add(lod);
  }
  return group;
}

/** The triangles of some blocks with their corners gathered every few metres, less those that shrink to nothing. */
function gathered(lists: readonly number[][], pos: readonly number[]): number[] {
  const spot = new Map<string, number>(), to = new Map<number, number>(), out: number[] = [];
  const snap = (v: number): number => {
    let k = to.get(v); if (k !== undefined) return k;
    const key = `${Math.round(pos[v * 3] / GATHER)},${Math.round(pos[v * 3 + 1] / GATHER)},${Math.round(pos[v * 3 + 2] / GATHER)}`; k = spot.get(key); if (k === undefined) spot.set(key, k = v); to.set(v, k); return k;
  };
  for (const list of lists) for (let i = 0; i < list.length; i += 3) { const a = snap(list[i]), b = snap(list[i + 1]), c = snap(list[i + 2]); if (a !== b && b !== c && a !== c) out.push(a, b, c); }
  return out;
}

function normals(pos: number[], lists: number[][]): Float32Array {
  const n = new Float32Array(pos.length);
  for (const list of lists) for (let i = 0; i < list.length; i += 3) {
    const a = list[i] * 3, b = list[i + 1] * 3, c = list[i + 2] * 3, ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const k of [a, b, c]) { n[k] += x; n[k + 1] += y; n[k + 2] += z; }
  }
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; }
  return n;
}

/** Blocks fallen from the cliffs: thick at the foot of a face and in the wash, and fewer out along the ledges. */
function boulders(course: Course, sea: number, turf: Float32Array, pos: number[], tone: number[], add: (x: number, z: number, list: number[]) => void): void {
  const h = course.heights, random = rng(1919), STEP = 2, shapes = [1, 1, 2, 2].map((d) => sphere(d)), n = new Vector3(), g = { x: 0, y: 0, z: 0 };
  for (let z0 = h.minZ + 8; z0 < h.minZ + (h.nz - 1) * h.cell - 8; z0 += STEP) for (let x0 = h.minX + 8; x0 < h.minX + (h.nx - 1) * h.cell - 8; x0 += STEP) {
    const x = x0 + random() * STEP, z = z0 + random() * STEP, chance = random(), size = random(), wet = course.fields.water.bilinear(x, z), wall = wet > 0.2 && wet < 4.2 && walled(course, x, z, sea); if (course.stony(x, z) < 0.2 && !wall) continue;
    const crag = wall ? 1 : course.crag(x, z), y = wall ? sea - 0.1 : course.ground(x, z), over = y - sea; if (crag < 0.75 || over < -0.9 || over > 7 || turf[Math.round((z - h.minZ) / h.cell) * h.nx + Math.round((x - h.minX) / h.cell)] < 2.4 && !wall) continue;
    course.groundGradient(x, z, g); const slope = Math.hypot(g.x, g.z); if (slope > 1 && !wall) continue;
    // Is there a cliff to have fallen from?
    let above = 0; for (let a = 0; a < 6; a++) above = Math.max(above, course.ground(x + Math.cos(a * 1.047) * 7, z + Math.sin(a * 1.047) * 7) - y);
    const exposed = course.data.look?.bareCoast === true;
    if (chance > (wall ? 0.85 : exposed ? 0.16 + 0.24 * smoothstep(1, 5, above) : 0.022 + 0.13 * smoothstep(2, 7, above))) continue;
    const r = (wall ? 0.35 : 0) + 0.35 + 1.25 * size ** 3 + 0.35 * smoothstep(3, 9, above) * size, ball = shapes[(size > 0.72 ? 2 : 0) + (random() < 0.5 ? 1 : 0)], base = pos.length / 3, cuts: [Vector3, number][] = [];
    for (let k = 0; k < 9; k++) cuts.push([new Vector3(random() - 0.5, (random() - 0.5) * 0.9, random() - 0.5).normalize(), 0.5 + 0.38 * random()]);
    const wide = 0.85 + 0.6 * random(), flat = 0.55 + 0.35 * random(), turn = random() * 6.283, c = Math.cos(turn), s = Math.sin(turn);
    for (let k = 0; k < ball.points.length; k += 3) {
      n.set(ball.points[k], ball.points[k + 1], ball.points[k + 2]); for (const [d, most] of cuts) { const out = n.dot(d) - most; if (out > 0) n.addScaledVector(d, -out); }
      const px = n.x * wide, pz = n.z; pos.push(x + (px * c - pz * s) * r, y + (n.y * flat + 0.12) * r, z + (px * s + pz * c) * r); tone.push(255 * smoothstep(-0.75, 0.1, n.y), 0);
    }
    add(x, z, ball.index.map((v) => v + base));
  }
}
/** Whether lawn stands straight up out of the water here, on a sea wall. Stone is tipped along the foot of those. */
function walled(course: Course, x: number, z: number, sea: number): boolean {
  for (let a = 0; a < 8; a++) { const px = x + Math.cos(a * 0.785) * 6.5, pz = z + Math.sin(a * 0.785) * 6.5; if (course.ground(px, pz) > sea + 2.6 && course.fields.waste.bilinear(px, pz) < 0.1 && course.fields.water.bilinear(px, pz) < 0) return true; }
  return false;
}
/** A ball of triangles that share their corners. */
function sphere(detail: number): { points: number[]; index: number[] } {
  const g = new IcosahedronGeometry(1, detail), p = g.attributes.position, known = new Map<string, number>(), points: number[] = [], index: number[] = [];
  for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.round(v * 1000)).join(); let n = known.get(k); if (n === undefined) { known.set(k, n = points.length / 3); points.push(p.getX(i), p.getY(i), p.getZ(i)); } index.push(n); }
  g.dispose(); return { points, index };
}

/** Dark shale and granite below, ochre soil and rotten rock above, scrub over the brow, and weed and wet at the foot. */
function rockMaterial({ rock, tex }: Assets, ground: GroundUniforms, sea: number, bareCoast: number): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ roughness: 1, metalness: 0 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uBroad: { value: rock!.broad }, uClose: { value: rock!.close }, uTurf: { value: tex.rough }, uNoise: ground.uNoise, uSea: { value: sea }, uBareCoast: { value: bareCoast } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 tone; varying vec3 vRock, vOut; varying vec2 vTone;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRock = position; vOut = normal; vTone = tone.xy;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */`#include <common>
uniform sampler2D uBroad, uClose, uNoise, uTurf; uniform float uSea, uBareCoast; varying vec3 vRock, vOut; varying vec2 vTone;
vec3 tint(float r, float g, float b) { vec3 c = vec3(r, g, b) / 255.0; return c * c * (c * 0.305306011 + 0.682171111) + c * 0.012522878; }
/** Slope and shade read from the three sides, weighted by which way the rock faces. */
vec4 sides(sampler2D t, vec3 p, vec3 w) {
  vec3 x = texture2D(t, p.zy).rgb, y = texture2D(t, p.xz).rgb, z = texture2D(t, p.xy).rgb;
  vec2 a = x.rg * 2.0 - 1.0, b = y.rg * 2.0 - 1.0, c = z.rg * 2.0 - 1.0;
  return vec4(vec3(0.0, a.y, a.x) * w.x + vec3(b.x, 0.0, b.y) * w.y + vec3(c.x, c.y, 0.0) * w.z, dot(vec3(x.b, y.b, z.b), w));
}`)
      .replace('#include <map_fragment>', /* glsl */`
vec3 N = normalize(vOut), w = pow(abs(N), vec3(3.0)); w /= w.x + w.y + w.z;
vec4 broad = sides(uBroad, vRock / 17.0, w), near_ = sides(uClose, vRock / 3.1, w);
float up = N.y, over = vRock.y - uSea, far = length(vViewPosition), shade = broad.w * 0.55 + near_.w * 0.45, ao = vTone.x;
vec2 q = vec2(vRock.x * 0.8 + vRock.z * 0.6, vRock.z * 0.8 - vRock.x * 0.6);
vec4 n1 = texture2D(uNoise, q / 71.0), n2 = texture2D(uNoise, vec2(q.x + q.y, vRock.y * 0.9) / 19.0), n3 = texture2D(uNoise, vRock.xz / 5.3), n4 = texture2D(uNoise, vec2(vRock.x + vRock.z, vRock.y * 0.35) / 4.1);
// Rock: near black in the joints, brown and grey on the ribs, with paler streaks run down it.
vec3 dark = mix(tint(50., 44., 39.), tint(124., 110., 94.), smoothstep(0.18, 0.78, shade * 0.75 + n2.g * 0.25)); dark = mix(dark, tint(112., 106., 101.), smoothstep(0.55, 0.75, n4.r) * 0.5);
vec3 ochre = mix(tint(104., 78., 52.), tint(190., 155., 112.), smoothstep(0.15, 0.85, shade * 0.7 + n4.g * 0.3)); ochre = mix(ochre, tint(152., 100., 68.), smoothstep(0.5, 0.75, n2.b) * 0.4);
float soil = smoothstep(0.53, 0.7, n1.r * 0.62 + n2.r * 0.22 + clamp(over / 15.0, 0.0, 1.0) * 0.36 - (1.0 - ao) * 0.25) * smoothstep(2.8, 7.0, over + (n2.g - 0.5) * 3.0);
vec3 c = mix(dark * mix(0.72, 1.0, smoothstep(1.5, 7.0, over)), ochre, soil);
// Birds whiten the tops of what stands in the sea.
c = mix(c, tint(206., 200., 184.), smoothstep(0.62, 0.74, n3.g * 0.6 + near_.w * 0.4) * smoothstep(0.55, 0.85, up) * smoothstep(1.4, 2.4, over) * (1.0 - smoothstep(5.0, 7.0, over)) * step(vTone.y, 0.5) * 0.7);
// Scrub, ice plant and dry grass hang over the brow and hold wherever it is not too steep.
float brow = vTone.y, hold = smoothstep(0.22, 0.62, up + (n3.r - 0.5) * 0.55 + (n2.b - 0.5) * 0.5) * smoothstep(0.42, 0.93, brow + (n2.g - 0.5) * 0.35) * smoothstep(2.6, 4.6, over);
hold = max(hold, smoothstep(0.93, 1.0, brow) * smoothstep(1.8, 3.0, over));
vec3 leaf = mix(mix(tint(70., 76., 44.), tint(116., 112., 70.), n3.b), mix(tint(150., 132., 84.), tint(186., 166., 112.), n3.g), smoothstep(0.42, 0.62, n2.r * 0.6 + n3.r * 0.4)) * (0.55 + 0.6 * near_.w);
if (hold > 0.0) leaf *= 2.0 * mix(texture2D(uTurf, q / 1.3).g, texture2D(uTurf, q.yx / 3.7).g, 0.4);
// Exposed glacial rock is cooler grey, with low lichen instead of sheets of dry turf.
c = mix(c, mix(tint(54., 58., 58.), tint(140., 144., 138.), smoothstep(0.15, 0.82, shade * 0.75 + n2.g * 0.25)), max(uBareCoast, 0.0) * 0.82);
// Volcanic rock is near black, with moss rather than straw on its ledges.
float basalt = max(-uBareCoast, 0.0); c = mix(c, vec3(dot(c, vec3(0.3, 0.6, 0.1))) * vec3(0.42, 0.45, 0.48), basalt * 0.9); leaf *= mix(vec3(1.0), vec3(0.5, 0.66, 0.5), basalt);
hold *= mix(1.0, 0.16, max(uBareCoast, 0.0));
c = mix(c, leaf, hold);
// The tide keeps the foot black and wet, with weed on the ledges.
float wet = smoothstep(1.7, 0.4, over + (n3.a - 0.5) * 1.1), weed = wet * smoothstep(0.4, 0.62, n3.r) * smoothstep(0.35, 0.8, up);
c *= mix(1.0, 0.42, wet); c = mix(c, tint(74., 66., 34.) * (0.5 + shade), weed * 0.75);
c *= mix(1.0, ao, 0.9) * (0.55 + 0.9 * near_.w);
diffuseColor.rgb = c;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.96, 0.5, wet * (1.0 - hold));')
      .replace('#include <normal_fragment_maps>', 'vec3 bent = normalize(N + (broad.xyz * 1.5 + near_.xyz * 1.5 * (1.0 - 0.6 * smoothstep(30.0, 200.0, far))) * (1.0 - 0.5 * hold)); normal = normalize((viewMatrix * vec4(bent, 0.0)).xyz);');
  };
  m.customProgramCacheKey = () => 'cliffs'; return port(m, 'cliffs', { rock, ground, sea, turf: tex.rough, bareCoast });
}
