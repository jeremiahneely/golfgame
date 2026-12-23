import {
  BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, Group, InstancedMesh, Matrix4, Mesh,
  MeshBasicMaterial, MeshLambertMaterial, MeshStandardMaterial, OctahedronGeometry, PlaneGeometry, Quaternion, SRGBColorSpace, Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BALCONY, RAIL, SETBACK, STOREY, TREAD, RISE, type Coliseum, type Run, type Seat } from '../course/coliseum';
import type { Course } from '../course/course';
import { detect, levels, loadGraphics, type Quality } from '../render/graphics';
import { rng } from '../physics/types';
import { port } from '../render/port';

/**
 * TPC Scottsdale's own scenery: the stadium round the 16th with everybody in it, the way in from the 15th and out to the 17th,
 * and the stone edge of the 15th's island.
 */
export function build(course: Course): Group {
  const root = new Group(), arena = course.coliseum;
  if (arena) root.add(stands(arena), crowd(arena), ...portals(course, arena), board(course, arena));
  const edge = stoneEdge(course); if (edge) root.add(edge);
  return root;
}

const SEAM = '#163628', SCRIM = '#1f4a38', WHITE = '#e9e7e0', ALU = '#a9adb0', DECK = '#7c7468', GLASS = '#22313c', TRIM = '#c9a94e';

/** Flat quads with one colour each, gathered into one mesh. */
class Quads {
  private readonly pos: number[] = []; private readonly col: number[] = [];
  add(a: V, b: V, c: V, d: V, colour: string): void {
    const k = new Color(colour);
    for (const p of [a, b, c, a, c, d]) { this.pos.push(...p); this.col.push(k.r, k.g, k.b); }
  }
  /** A block along a run, from `d0` to `d1` back and `y0` to `y1` up, its ends mitred to the runs beside it. */
  slab(run: Run, d0: number, d1: number, y0: number, y1: number, colour: string, u0?: number, u1?: number): void {
    const corner = (u: number, d: number, y: number): V => { const p = run.at(u, d); return [p.x, y, p.z]; };
    const l0 = u0 ?? run.from(d0), r0 = u1 ?? run.to(d0), l1 = u0 ?? run.from(d1), r1 = u1 ?? run.to(d1);
    const a = corner(l0, d0, y0), b = corner(r0, d0, y0), c = corner(r1, d1, y0), d = corner(l1, d1, y0);
    const e = corner(l0, d0, y1), f = corner(r0, d0, y1), g = corner(r1, d1, y1), h = corner(l1, d1, y1);
    this.add(a, b, f, e, colour); this.add(d, c, g, h, colour); this.add(e, f, g, h, colour); this.add(a, b, c, d, colour);
    this.add(a, d, h, e, colour); this.add(b, c, g, f, colour);
  }
  mesh(material: MeshStandardMaterial): Mesh {
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3)); g.computeVertexNormals();
    const m = new Mesh(g, material); m.castShadow = m.receiveShadow = true; return m;
  }
}
type V = [number, number, number];
const painted = () => new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: 0.82 });

function stands(arena: Coliseum): Group {
  const out = new Group(), material = painted();
  // One mesh a stand, so what is behind the eye is not drawn.
  for (const stand of arena.data.stands) {
    const q = new Quads(), runs = arena.runs.filter((r) => r.stand === stand);
    for (const run of runs) {
      const deep = stand.depth, base = run.base, low = run.foot - 0.6;
      if (stand.kind === 'open') {
        q.slab(run, 0, 0.25, low, base + 0.6, SCRIM);
        for (let r = 0; r < run.rows; r++) { const d = 0.6 + r * TREAD, y = base + 0.6 + r * RISE; q.slab(run, d, d + TREAD, y - 0.08, y, ALU); q.slab(run, d + TREAD - 0.04, d + TREAD, y, y + RISE, DECK); }
        const top = base + 0.6 + run.rows * RISE;
        q.slab(run, deep - 0.2, deep, low, top + 0.9, SCRIM); q.slab(run, deep - 0.22, deep + 0.02, top + 0.75, top + 0.9, WHITE);
      } else {
        q.slab(run, 0, 0.25, low, base + RAIL, SCRIM); q.slab(run, -0.04, 0.29, base + RAIL, base + RAIL + 0.08, WHITE);
        for (let u = 0.3; u < run.len - 0.3; u += 3.05) q.slab(run, -0.03, 0, low, base + RAIL, SEAM, u, u + 0.09);
        for (let level = 0; level < stand.levels; level++) {
          const front = level * SETBACK, floor = base + level * STOREY + 0.5, wall = front + 0.7 + BALCONY * TREAD;
          q.slab(run, level ? front : 0.25, Math.min(deep, wall), floor - 0.28, floor - 0.02, DECK);
          if (level) { q.slab(run, front - 0.08, front + 0.08, floor - 0.45, floor + 0.12, WHITE); q.slab(run, front, front + 0.06, floor + 0.12, floor + 0.85, ALU); q.slab(run, front - 0.11, front - 0.06, floor - 0.36, floor - 0.24, TRIM); }
          for (let r = 1; r < BALCONY; r++) q.slab(run, front + 0.7 + r * TREAD, wall, floor + (r - 1) * RISE, floor + r * RISE, DECK);
          // The glass of the boxes, and the frames between one and the next.
          const sill = floor + (BALCONY - 1) * RISE, lintel = floor + STOREY - 0.3;
          q.slab(run, wall, wall + 0.12, sill, lintel, GLASS); q.slab(run, wall - 0.05, wall + 0.14, lintel, floor + STOREY - 0.02, WHITE);
          for (let u = run.from(wall) + 0.1; u < run.to(wall); u += 3.4) q.slab(run, wall - 0.08, wall, floor, lintel, WHITE, u, u + 0.14);
        }
        const roofFront = (stand.levels - 1) * SETBACK - 0.4;
        q.slab(run, roofFront, deep + 0.5, run.roof - 0.25, run.roof, WHITE); q.slab(run, roofFront - 0.05, roofFront + 0.05, run.roof - 0.42, run.roof, SCRIM);
        for (let u = run.from(roofFront + 0.4) + 0.2; u < run.to(roofFront + 0.4); u += 6.8) q.slab(run, roofFront + 0.3, roofFront + 0.44, run.roof - STOREY + 0.6, run.roof - 0.25, ALU, u, u + 0.12);
        q.slab(run, deep - 0.2, deep, low, run.roof - 0.25, SCRIM); q.slab(run, deep - 0.23, deep + 0.05, run.roof - 1.1, run.roof - 0.7, WHITE);
        for (let level = 1; level < stand.levels; level++) q.slab(run, deep, deep + 0.05, base + level * STOREY + 0.2, base + level * STOREY + 0.4, ALU);
        for (let u = run.from(deep) + 0.3; u < run.to(deep) - 0.3; u += 4.6) q.slab(run, deep, deep + 0.09, low, run.roof - 0.25, SEAM, u, u + 0.22);
      }
      // The two ends of the stand, closed in.
      for (const [end, u] of [[run.first, 0], [run.last, 1]] as const) {
        if (!end) continue;
        const steps = stand.kind === 'open' ? run.rows : stand.levels;
        for (let i = 0; i < steps; i++) {
          const d0 = stand.kind === 'open' ? 0.6 + i * TREAD : i * SETBACK, d1 = i === steps - 1 ? deep : stand.kind === 'open' ? d0 + TREAD : (i + 1) * SETBACK;
          const top = stand.kind === 'open' ? base + 0.6 + i * RISE : run.base + (i + 1) * STOREY + 0.4;
          // Just past the floors and rows, so their ends do not show through the wall.
          const at = u ? run.to(d0) - 0.12 : run.from(d0) - 0.08;
          q.slab(run, d0, d1, low, top, SCRIM, at, at + 0.2);
          // A white rail along the top of each step, so the end of a stand reads as storeys and not as one blank wall.
          q.slab(run, d0, d1, top - 0.5, top - 0.2, WHITE, at - 0.03, at + 0.23);
        }
      }
    }
    out.add(q.mesh(material));
  }
  return out;
}

// ---------------------------------------------------------------- the crowd
/** How many are in their seats at each picture level. A phone gets no more than the second. */
const HOUSE: Record<Quality, number> = { low: 1600, medium: 3200, high: 5000, ultra: 7500 };
const SHIRTS = ['#e8e6e0', '#f4f4f0', '#c8102e', '#1d4ed8', '#111827', '#0f766e', '#f59e0b', '#7dd3fc', '#9ca3af', '#dc2626', '#1e3a8a', '#fde68a', '#f9a8d4', '#4d7c0f'];

/** Somebody in a seat, facing +z: `part` 0 is the body, 1 the head and 3 an arm. */
function person(): BufferGeometry {
  const piece = (g: BufferGeometry, part: number): BufferGeometry => {
    const flat = g.index ? g.toNonIndexed() : g; flat.deleteAttribute('uv');
    flat.setAttribute('part', new BufferAttribute(new Float32Array(flat.getAttribute('position').count).fill(part), 1)); return flat;
  };
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, part: number) => { const g = new BoxGeometry(w, h, d); g.translate(x, y, z); return piece(g, part); };
  // Forty-four triangles: there are thousands of them.
  const head = new OctahedronGeometry(0.14, 0); head.translate(0, 0.8, 0);
  return mergeGeometries([box(0.42, 0.62, 0.24, 0, 0.33, 0, 0), piece(head, 1), box(0.09, 0.44, 0.1, -0.27, 0.37, 0.02, 3), box(0.09, 0.44, 0.1, 0.27, 0.37, 0.02, 3)]);
}

/** Front rows and the open bleachers fill first. */
const keenness = (s: Seat): number => (s.row === 0 ? 1.6 : s.run.stand.kind === 'open' ? 1.4 : 0.7);

function crowd(arena: Coliseum): Group {
  const graphics = loadGraphics(), level = levels(graphics, graphics.preset === 'auto' || graphics.preset === 'custom' ? detect() : graphics.preset).trees;
  const phone = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches, most = HOUSE[phone && (level === 'high' || level === 'ultra') ? 'medium' : level];
  const seats = arena.seats(), random = rng(1609), share = Math.min(0.97, most / seats.reduce((n, s) => n + keenness(s), 0));
  const time = { value: 0 }, cheer = { value: 0 }, boo = { value: 0 }, material = new MeshLambertMaterial();
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uTime: time, uCheer: cheer, uBoo: boo });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float part; uniform float uTime, uCheer, uBoo;')
      .replace('#include <color_vertex>', /* glsl */`#include <color_vertex>
float own = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
if (part == 1.0) vColor.rgb = mix(vec3(0.55, 0.3, 0.18), vec3(0.19, 0.08, 0.04), step(0.72, fract(own * 7.0)));
`)
      .replace('#include <begin_vertex>', /* glsl */`#include <begin_vertex>
float up = max(uCheer, uBoo), keen = smoothstep(0.0, 0.25, up - fract(own * 3.7) * 0.75);
if (part == 3.0) {
  // Arms go up over the head to cheer, and out in front to boo. Now and then somebody waves anyway.
  float idle = step(0.985, fract(own * 5.0 + uTime * 0.05)) * 2.4;
  float a = max(idle, keen * (uBoo > uCheer ? 1.5 : 2.75 + 0.3 * sin(uTime * 9.0 + own * 40.0)));
  vec2 p = vec2(transformed.y - 0.56, transformed.z);
  transformed.y = 0.56 + p.x * cos(a) + p.y * sin(a); transformed.z = p.y * cos(a) - p.x * sin(a);
}
transformed.y += keen * (0.34 + 0.06 * max(0.0, sin(uTime * 8.0 + own * 30.0)) * uCheer) + 0.012 * sin(uTime * 1.3 + own * 20.0);`);
  };
  material.customProgramCacheKey = () => 'arena-crowd';
  port(material, 'stands-crowd', { time, cheer, boo });
  const shape = person(), out = new Group(), turn = new Quaternion(), UP = new Vector3(0, 1, 0), colour = new Color();
  for (const stand of arena.data.stands) {
    const here: Seat[] = seats.filter((s) => s.run.stand === stand && random() < share * keenness(s)); if (!here.length) continue;
    const mesh = new InstancedMesh(shape, material, here.length);
    here.forEach((s, i) => {
      mesh.setMatrixAt(i, new Matrix4().compose(new Vector3(s.x, s.y, s.z), turn.setFromAxisAngle(UP, s.yaw + (random() - 0.5) * 0.4), new Vector3().setScalar(0.93 + random() * 0.12)));
      mesh.setColorAt(i, colour.set(SHIRTS[(random() * SHIRTS.length) | 0]));
    });
    mesh.computeBoundingSphere(); mesh.receiveShadow = true;
    mesh.onBeforeRender = () => {
      const now = performance.now() / 1000, m = arena.mood; time.value = now % 1000; cheer.value = boo.value = 0; if (!m) return;
      const age = now - m.at, k = age < 0.25 ? age * 4 : Math.max(0, 1 - (age - 0.25 - 2 * m.size) / 2.5); (m.kind === 'cheer' ? cheer : boo).value = Math.min(1, k) * m.size;
    };
    out.add(mesh);
  }
  return out;
}

// ---------------------------------------------------------------- what is written
function lettering(width: number, height: number, lines: [string, number, string][], ground: string): MeshBasicMaterial {
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
  const g = canvas.getContext('2d')!; g.fillStyle = ground; g.fillRect(0, 0, width, height); g.textAlign = 'center'; g.textBaseline = 'middle';
  const total = lines.reduce((n, l) => n + l[1] * 1.25, 0); let y = (height - total) / 2;
  for (const [text, size, colour] of lines) { g.fillStyle = colour; g.font = `800 ${size}px Archivo, "Arial Narrow", sans-serif`; g.fillText(text, width / 2, y + size * 0.62, width * 0.94); y += size * 1.25; }
  const map = new CanvasTexture(canvas); map.colorSpace = SRGBColorSpace; map.anisotropy = 4;
  return new MeshBasicMaterial({ map });
}

/** A banner on two posts over the way in from the 15th, and another over the way out. */
function portals(course: Course, arena: Coliseum): Mesh[] {
  const out: Mesh[] = [], post = new MeshStandardMaterial({ color: SCRIM, roughness: 0.8 });
  const raise = ([a, b]: [[number, number], [number, number]], words: [string, number, string][], tall: number) => {
    const wide = Math.hypot(b[0] - a[0], b[1] - a[1]), x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2, yaw = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
    const floor = course.height(x, z);
    for (const [px, pz] of [a, b]) { const m = new Mesh(new BoxGeometry(0.5, tall + 1.6, 0.5), post); m.position.set(px, course.height(px, pz) + (tall + 1.6) / 2 - 0.1, pz); m.castShadow = true; out.push(m); }
    const face = new PlaneGeometry(wide, 1.5), paint = lettering(1024, Math.round((1024 * 1.5) / wide), words, SCRIM);
    // Two faces back to back, so it reads the right way from either side.
    for (const turn of [0, Math.PI]) { const banner = new Mesh(face, paint); banner.position.set(x + Math.sin(yaw + turn) * 0.03, floor + tall + 0.75, z + Math.cos(yaw + turn) * 0.03); banner.rotation.y = yaw + turn; banner.castShadow = !turn; out.push(banner); }
  };
  raise(arena.data.tunnel, [['16', 92, '#ffffff']], 3.4);
  raise(arena.data.gate, [['TPC SCOTTSDALE', 44, '#ffffff']], 3.6);
  return out;
}

/** The big screen on the roof behind the green. */
function board(course: Course, arena: Coliseum): Mesh {
  const h = course.holes[arena.hole - 1], green = h.centre, tee = h.tees[0];
  // On whichever roof lies furthest beyond the green, looking back at the tee.
  const ux = green.x - tee.x, uz = green.z - tee.z, l = Math.hypot(ux, uz) || 1;
  let best = arena.runs[0], far = -Infinity;
  for (const r of arena.runs) { if (r.stand.kind !== 'suites') continue; const p = r.at(r.len / 2, r.stand.depth / 2), on = ((p.x - green.x) * ux + (p.z - green.z) * uz) / l; if (on > far) { far = on; best = r; } }
  const at = best.at(best.len / 2, best.stand.depth * 0.55), w = 11, tall = 4.6;
  const mesh = new Mesh(new PlaneGeometry(w, tall), lettering(1024, Math.round((1024 * tall) / w), [['16', 190, '#ffffff'], [`PAR ${h.par} · ${Math.round(l / 0.9144)} YARDS`, 74, '#ffd666']], '#0b1f33'));
  mesh.position.set(at.x, best.roof + tall / 2 + 0.3, at.z); mesh.rotation.y = Math.atan2(tee.x - at.x, tee.z - at.z); mesh.castShadow = true; return mesh;
}

/** The pale stone that walls the water round the island green of the 15th. */
function stoneEdge(course: Course): Mesh | null {
  const hole = course.holes[14]; if (!hole) return null; const c = hole.centre, q = new Quads();
  for (const water of course.data.water) {
    const ring = water.outline;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length], mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      if (Math.hypot(mx - c.x, mz - c.z) > 34) continue;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (-(b[1] - a[1]) / len) * 0.22, nz = ((b[0] - a[0]) / len) * 0.22;
      const top = water.level + 0.42, low = water.level - 0.5, colour = i % 2 ? '#c9bda6' : '#bfb29b';
      const p = (x: number, z: number, y: number): V => [x, y, z];
      q.add(p(a[0] + nx, a[1] + nz, top), p(b[0] + nx, b[1] + nz, top), p(b[0] - nx, b[1] - nz, top), p(a[0] - nx, a[1] - nz, top), colour);
      for (const s of [1, -1]) q.add(p(a[0] + nx * s, a[1] + nz * s, low), p(b[0] + nx * s, b[1] + nz * s, low), p(b[0] + nx * s, b[1] + nz * s, top), p(a[0] + nx * s, a[1] + nz * s, top), colour);
    }
  }
  return q.mesh(painted());
}
