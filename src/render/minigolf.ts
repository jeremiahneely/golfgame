import {
  BufferAttribute, BufferGeometry, CanvasTexture, CylinderGeometry, DataTexture, DodecahedronGeometry, Group, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry,
  RepeatWrapping, RingGeometry, ShapeUtils, SRGBColorSpace, Vector2, type Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { KERB, rockOutline, turned, type Lane, type MiniGolf } from '../course/minigolf';
import type { Point } from '../course/shapes';
import { Kit } from '../courses/kit';
import { HOLE_DEPTH, HOLE_RADIUS, rng } from '../physics/types';
import { port } from './port';

const BRICK = 0x9c5b45, PLASTER = 0xe6dfd0, TILE = 0x8e3b2c, WOOD = 0x6f5238, SIGN = 0x22382b, STONE = 0xd2cabc, BOULDER = 0x857d70;
/** Width of the brick edging round a carpet, and how far away the whole thing stops being drawn, in metres. */
const EDGING = 0.13, RANGE = 260;

/** The mini golf as it looks: one mesh of concrete, one of carpet, and everything standing on them in a couple more. */
export class MiniGolfView {
  readonly group = new Group();
  private readonly at: { x: number; z: number };

  constructor(mini: MiniGolf) {
    this.at = { x: (mini.minX + mini.maxX) / 2, z: (mini.minZ + mini.maxZ) / 2 };
    const kit = new Kit();
    mini.lanes.forEach((l) => { edging(kit, mini, l); cup(kit, l); furnish(kit, l); sign(kit, mini, l); });
    const props = kit.build(); this.group.add(concrete(mini), carpets(mini), props, numbers(mini));
  }
  update(eye: Vector3): void { this.group.visible = Math.hypot(eye.x - this.at.x, eye.z - this.at.z) < RANGE; }
}

/** Points along a closed outline no further apart than `step`. */
function dense(p: readonly Point[], step: number): Point[] {
  return p.flatMap((a, i) => { const b = p[(i + 1) % p.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); return Array.from({ length: n }, (_, k): Point => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); });
}
function mesh(pos: number[], uv: number[], material: MeshStandardMaterial, nor?: number[]): Mesh {
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  if (nor) g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); else g.computeVertexNormals();
  const m = new Mesh(g, material); m.receiveShadow = true; return m;
}
/** A tile of soft specks, lighter and darker than 1 by up to `strength`. */
function specks(strength: number, seed: number, size = 128): DataTexture {
  const random = rng(seed), d = new Uint8Array(size * size * 4), v = Float32Array.from({ length: size * size }, () => random());
  for (let i = 0; i < v.length; i++) { const k = Math.round(255 * (1 - strength + strength * (0.65 * v[i] + 0.35 * v[(i + size) % v.length]))); d.set([k, k, k, 255], i * 4); }
  const t = new DataTexture(d, size, size); t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.colorSpace = SRGBColorSpace; t.needsUpdate = true;
  return t;
}

function concrete(mini: MiniGolf): Mesh {
  const [edge, ...inner] = mini.data.concrete.map((r) => dense(r, 0.6)), holes = [...inner, ...mini.lanes.map((l) => dense(l.data.outline, 0.6))], pos: number[] = [], uv: number[] = [], nor: number[] = [];
  const put = (x: number, y: number, z: number, n: readonly number[] = [0, 1, 0]) => { pos.push(x, y, z); uv.push((x + n[0] * y) / 1.7, (z + n[2] * y) / 1.7); nor.push(...n); };
  const all = [edge, ...holes].flat();
  // Long triangles would cut under the dips and rises between carpets, so each is halved until its sides are short.
  const lay = (a: Point, b: Point, c: Point): void => {
    const e = [[a, b, c], [b, c, a], [c, a, b]].map(([p, q, r]) => ({ p, q, r, l: Math.hypot(p[0] - q[0], p[1] - q[1]) })).sort((x, y) => y.l - x.l)[0];
    if (e.l > 1.4) { const m: Point = [(e.p[0] + e.q[0]) / 2, (e.p[1] + e.q[1]) / 2]; lay(e.p, m, e.r); lay(m, e.q, e.r); } else for (const p of [a, b, c]) put(p[0], mini.pad(...p), p[1]);
  };
  for (const t of ShapeUtils.triangulateShape(edge.map((p) => new Vector2(...p)), holes.map((h) => h.map((p) => new Vector2(...p))))) {
    const [a, b, c] = t.map((i) => all[i]), up = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0;
    if (up) lay(a, b, c); else lay(a, c, b);
  }
  // Its sides, down past the grass.
  for (const ring of [edge, ...inner]) ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; let n = [(b[1] - a[1]) / l, 0, -(b[0] - a[0]) / l];
    const out = mini.slab.bilinear(m[0] + n[0] * 0.2, m[1] + n[2] * 0.2) < mini.slab.bilinear(m[0] - n[0] * 0.2, m[1] - n[2] * 0.2); if (!out) n = n.map((v) => -v);
    const [p, q] = out ? [a, b] : [b, a], P = mini.pad(...p), Q = mini.pad(...q);
    for (const [s, y] of [[p, P - 0.5], [q, Q], [q, Q - 0.5], [p, P - 0.5], [p, P], [q, Q]] as const) put(s[0], y, s[1], n);
  });
  return mesh(pos, uv, new MeshStandardMaterial({ color: 0x8f8a80, roughness: 0.93, map: specks(0.2, 11) }), nor);
}

/** Keeps the part of a polygon where `side` is positive. */
function clip(p: readonly Point[], side: (q: Point) => number): Point[] {
  return p.flatMap((a, i) => { const b = p[(i + 1) % p.length], s = side(a), t = side(b), k = s / (s - t), cut: Point[] = s * t < 0 ? [[a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]] : []; return s >= 0 ? [a, ...cut] : cut; });
}
function carpets(mini: MiniGolf): Mesh {
  const pos: number[] = [], uv: number[] = [], nor: number[] = [], cups: number[] = [];
  for (const l of mini.lanes) {
    const way = l.data.outline.map((p) => l.along(...p)), from = Math.min(...way), to = Math.max(...way), n = Math.ceil((to - from) / (l.data.rise.length ? 0.12 : 0.5)), e = 0.03, ends = l.data.rise.map((r) => r[0]);
    const cuts = [...Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n), ...ends].sort((a, b) => a - b);
    for (let i = 1; i < cuts.length; i++) {
      if (cuts[i] - cuts[i - 1] < 1e-3) continue;
      const strip = clip(clip(l.data.outline, (p) => l.along(...p) - cuts[i - 1]), (p) => cuts[i] - l.along(...p)); if (strip.length < 3) continue;
      for (const t of ShapeUtils.triangulateShape(strip.map((p) => new Vector2(...p)), [])) {
        const [a, b, c] = t.map((k) => strip[k]), up = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0;
        for (const [x, z] of up ? [a, b, c] : [a, c, b]) {
          const gx = (l.height(x + e, z) - l.height(x - e, z)) / (2 * e), gz = (l.height(x, z + e) - l.height(x, z - e)) / (2 * e), k = Math.hypot(gx, 1, gz);
          pos.push(x, l.height(x, z), z); uv.push(x / 0.9, z / 0.9); nor.push(-gx / k, 1 / k, -gz / k); cups.push(...l.data.cup);
        }
      }
    }
  }
  const material = new MeshStandardMaterial({ color: 0x2c7a45, roughness: 0.97, map: specks(0.42, 5, 256) });
  // The cups are cut out of the carpet, so a ball can be seen to drop.
  material.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aCup; varying vec2 vCup;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCup = position.xz - aCup;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vCup;').replace('#include <map_fragment>', `if (dot(vCup, vCup) < ${(HOLE_RADIUS * HOLE_RADIUS).toFixed(6)}) discard;\n#include <map_fragment>`);
  };
  port(material, 'carpet', { hole: HOLE_RADIUS });
  const m = mesh(pos, uv, material, nor); m.geometry.setAttribute('aCup', new BufferAttribute(new Float32Array(cups), 2)); return m;
}

/** Brick edging: flush with the concrete, and a low rail where the carpet climbs above it. */
function edging(kit: Kit, mini: MiniGolf, l: Lane): void {
  let area = 0; const o = l.data.outline; o.forEach((a, i) => { const b = o[(i + 1) % o.length]; area += a[0] * b[1] - b[0] * a[1]; });
  const p = area > 0 ? [...o] : [...o].reverse(), n = p.length;
  // Each corner of the outside sits where its two sides, moved out, would meet.
  const out = p.map((b, i): Point => {
    const a = p[(i + n - 1) % n], c = p[(i + 1) % n], u = Math.hypot(b[0] - a[0], b[1] - a[1]), v = Math.hypot(c[0] - b[0], c[1] - b[1]), un = [(b[1] - a[1]) / u, -(b[0] - a[0]) / u], vn = [(c[1] - b[1]) / v, -(c[0] - b[0]) / v], k = EDGING / Math.max(0.4, 1 + un[0] * vn[0] + un[1] * vn[1]);
    return [b[0] + (un[0] + vn[0]) * k, b[1] + (un[1] + vn[1]) * k];
  });
  const top = (q: Point) => Math.max(mini.pad(...q), l.height(...q) + KERB) + 0.006, faces: number[][][] = [];
  p.forEach((a, i) => {
    const j = (i + 1) % n, b = p[j], parts = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (l.data.rise.length ? 0.15 : 0.6)), mid = (s: Point, t: Point, k: number): Point => [s[0] + (t[0] - s[0]) * k, s[1] + (t[1] - s[1]) * k];
    for (let k = 0; k < parts; k++) {
      const s = mid(a, b, k / parts), t = mid(a, b, (k + 1) / parts), so = mid(out[i], out[j], k / parts), to = mid(out[i], out[j], (k + 1) / parts), S = top(s), T = top(t);
      faces.push([[s[0], S, s[1]], [t[0], T, t[1]], [to[0], T, to[1]], [so[0], S, so[1]]], [[t[0], T, t[1]], [s[0], S, s[1]], [s[0], l.height(...s) - 0.02, s[1]], [t[0], l.height(...t) - 0.02, t[1]]], [[so[0], S, so[1]], [to[0], T, to[1]], [to[0], mini.pad(...to) - 0.03, to[1]], [so[0], mini.pad(...so) - 0.03, so[1]]]);
    }
  });
  kit.at(0, 0, 0, 0).faces(faces.map((f) => { const [a, b, c] = f, ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]); return Math.abs(ny) > 1e-4 && ny < 0 ? [...f].reverse() : f; }), BRICK);
}

function cup(kit: Kit, l: Lane): void {
  const [x, z] = l.data.cup, liner = new CylinderGeometry(HOLE_RADIUS, HOLE_RADIUS, HOLE_DEPTH, 20, 1, true), i = liner.index!, n = liner.getAttribute('normal'); liner.translate(0, -HOLE_DEPTH / 2, 0);
  for (let k = 0; k < i.count; k += 3) { const a = i.getX(k); i.setX(k, i.getX(k + 1)); i.setX(k + 1, a); }
  for (let k = 0; k < n.count; k++) n.setXYZ(k, -n.getX(k), 0, -n.getZ(k));
  const rim = new RingGeometry(HOLE_RADIUS, HOLE_RADIUS + 0.008, 20); rim.rotateX(-Math.PI / 2); rim.translate(0, 0.002, 0);
  kit.at(x, l.height(x, z), z, 0).add(liner, 0x6d6a63).add(rim, 0xf4f2ea).pole(0, 0, -HOLE_DEPTH - 0.05, -HOLE_DEPTH, HOLE_RADIUS, 0x14130f, 20);
  // Marks where the ball can be teed.
  for (const s of [-0.26, 0, 0.26]) { const tx = l.data.tee[0] - l.fz * s, tz = l.data.tee[1] + l.fx * s, dot = new RingGeometry(0, 0.018, 10); dot.rotateX(-Math.PI / 2); kit.at(tx, l.height(tx, tz) + 0.003, tz, 0).add(dot, 0xf4f2ea); }
}

/** The boulders, the house, the arch and the post. */
function furnish(kit: Kit, l: Lane): void {
  const d = l.data;
  for (const r of d.rocks) {
    const rim = rockOutline(r), n = rim.length, y = l.height(...r.at) - 0.05, h = r.height + 0.05, random = rng(Math.round(r.height * 991) + n), g = new DodecahedronGeometry(1, 1), p = g.getAttribute('position');
    // A ball of stone, squeezed to the outline that balls bounce off.
    const bumps = Array.from({ length: 24 }, () => 0.94 + 0.1 * random());
    for (let i = 0; i < p.count; i++) {
      const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i), a = ((Math.atan2(Z, X) / (Math.PI * 2)) * n + n * 2) % n, k = Math.floor(a), f = a - k, q = rim[k], s = rim[(k + 1) % n], ex = q[0] + (s[0] - q[0]) * f - r.at[0], ez = q[1] + (s[1] - q[1]) * f - r.at[1];
      const flat = Math.hypot(X, Z), wide = Y < 0 ? 1 : Math.sqrt(Math.max(0, 1 - Y ** 4)), b = bumps[Math.abs(Math.round(X * 7 + Y * 13 + Z * 5)) % 24], w = (flat > 0.02 ? wide : 0) * (Y > 0.15 ? b : 1);
      p.setXYZ(i, r.at[0] + ex * w, y + Math.max(0, Y) * h * (Y > 0.15 ? b : 1), r.at[1] + ez * w);
    }
    g.computeVertexNormals(); kit.at(0, 0, 0, 0).add(g, BOULDER);
  }
  if (d.post) kit.at(d.post[0], l.height(...d.post), d.post[1], Math.atan2(-l.fx, -l.fz)).pole(0, 0, 0, 1.5, 0.05, WOOD, 10).box(-0.2, 0.2, 1.28, 1.6, -0.2, 0.2, TILE).hip(0.56, 0.56, 1.6, 1.82, 0, 0, SIGN);
  const h = d.house; if (!h) return;
  const [L, W] = [h.size[0] / 2, h.size[1] / 2], g = h.gap / 2, y = l.height(...h.at), arch = h.kind === 'arch', wall = arch ? STONE : PLASTER; kit.at(h.at[0], y - 0.02, h.at[1], (h.turn * Math.PI) / 180);
  for (const s of [-1, 1]) kit.box(-L, L, 0, h.eaves, Math.min(s * g, s * W), Math.max(s * g, s * W), wall, arch ? 'stone' : 'matte');
  kit.box(-L, L, 0.36, h.eaves, -g, g, wall, arch ? 'stone' : 'matte');
  if (arch) { kit.box(-L - 0.08, L + 0.08, h.eaves, h.ridge, -W - 0.08, W + 0.08, TILE); return; }
  kit.gable(h.size[0], h.size[1], h.eaves, h.ridge, 0.14, TILE, wall);
  // Trim round the way through, with a window over it, at both ends.
  for (const s of [-1, 1]) for (const [a, b, c, e] of [[-g - 0.06, -g, 0, 0.42], [g, g + 0.06, 0, 0.42], [-g, g, 0.36, 0.42]] as const) kit.box(Math.min(s * L, s * (L + 0.03)), Math.max(s * L, s * (L + 0.03)), c, e, a, b, WOOD);
  for (const s of [0, Math.PI]) kit.within(0, 0, 0, s, () => { kit.within(0, 0, 0, Math.PI / 2, () => { kit.window(-0.38, 0.62, L, 0.3, 0.34, false, [2, 2]).window(0.38, 0.62, L, 0.3, 0.34, false, [2, 2]); }); });
}

/** Where a hole's number stands: behind the tee and to its left. */
function place(mini: MiniGolf, l: Lane): { x: number; y: number; z: number; turn: number } {
  const [x, z] = turned(l.data.tee, (Math.atan2(-l.fz, l.fx) * 180) / Math.PI, -0.1, 1.0); return { x, z, y: mini.pad(x, z), turn: Math.atan2(-l.fx, -l.fz) + 0.35 };
}
function sign(kit: Kit, mini: MiniGolf, l: Lane): void { const p = place(mini, l); kit.at(p.x, p.y, p.z, p.turn).pole(0, -0.03, -0.1, 0.5, 0.022, WOOD, 8).box(-0.17, 0.17, 0.42, 0.68, -0.02, 0, SIGN); }
function numbers(mini: MiniGolf): Mesh {
  const n = mini.lanes.length, across = 6, down = Math.ceil(n / across), c = document.createElement('canvas'); c.width = across * 128; c.height = down * 96;
  const g = c.getContext('2d')!; g.fillStyle = '#22382b'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#f4f3ec'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const faces = mini.lanes.map((l, i) => {
    const u = i % across, v = Math.floor(i / across); g.font = '800 58px "Archivo Variable", system-ui, sans-serif'; g.fillText(String(i + 1), u * 128 + 64, v * 96 + 38); g.font = '600 20px "Archivo Variable", system-ui, sans-serif'; g.fillText(`Par ${l.data.par}`, u * 128 + 64, v * 96 + 78);
    const p = place(mini, l), face = new PlaneGeometry(0.32, 0.24), uv = face.getAttribute('uv'); for (let k = 0; k < uv.count; k++) uv.setXY(k, (u + uv.getX(k)) / across, 1 - (v + 1 - uv.getY(k)) / down);
    face.translate(0, 0.55, 0.006); face.applyMatrix4(new Matrix4().makeRotationY(p.turn).setPosition(p.x, p.y, p.z)); return face;
  });
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
  return new Mesh(mergeGeometries(faces)!, new MeshStandardMaterial({ map: t, roughness: 0.75 }));
}
