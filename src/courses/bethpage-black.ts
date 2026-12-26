import { BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Group, IcosahedronGeometry, Mesh, MeshStandardMaterial, type Object3D, PlaneGeometry, SRGBColorSpace } from 'three';
import type { Course } from '../course/course';
import { rng } from '../physics/types';
import { CANVAS, clubhouse, IRON, local, place, STONE, TURN } from './bethpage-clubhouse';
import { Kit } from './kit';
import { ball, prism, ring, type Spot } from './plan';

const ASPHALT = 0x8f8f8c;

/** The clubhouse of 1935 above the 1st tee and the 18th green, and the most photographed sign in golf, on the railing behind the first tee. */
export function build(course: Course): Object3D {
  const kit = new Kit(), group = new Group();
  walk(kit, course, [[-8.4, -30.9], [-9.4, -46]].map(([x, z]) => local(x, z)), 10.6, 0.09);
  clubhouse(kit, course, group); court(kit, course); range(kit, course); railing(kit, course, group);
  group.add(kit.build()); return group;
}

/** The round car court: a kerbed bed of grass and begonias in the middle, with the flag. */
function court(kit: Kit, course: Course): void {
  const [x, z] = local(17.3, 30.2), y = course.height(x, z); kit.at(x, y, z, TURN);
  prism(kit, ring(0, 0, 6.3, 32, 0), -0.6, 0.14, STONE); prism(kit, ring(0, 0, 6.05, 32, 0), 0, 0.17, 0x47702f); prism(kit, ring(0, 0, 2.9, 24, 0), 0, 0.22, 0x3a2a1c);
  const random = rng(35); for (let i = 0; i < 520; i++) { const a = random() * 6.283, r = Math.sqrt(random()) * 2.75; if (r < 0.5) continue; const g = new IcosahedronGeometry(0.11 + random() * 0.08, 0), c = random(); g.translate(Math.cos(a) * r, 0.26 + random() * 0.1, Math.sin(a) * r); kit.add(g, c < 0.3 ? 0x2f5a2a : c < 0.8 ? 0xe07a92 : 0xf5d5da); }
  kit.pole(0, 0, 0, 11.9, 0.09, 0xe6e6e2, 12, 0.045); ball(kit, [0, 12, 0], [0.11, 0.11, 0.11], 0xcaa54a);
  for (let i = 0; i < 13; i++) kit.box(0.06, 2.7, 10 + i * 0.12, 10.12 + i * 0.12, -0.012, 0.012, i % 2 ? 0xece9e2 : 0xa8252f); kit.box(0.06, 1.15, 10.72, 11.56, -0.02, 0.02, 0x1f2d5c);
}

/** The green canopy over the mats at the range, and the ball hut's white tent beyond it. */
function range(kit: Kit, course: Course): void {
  const [x, z] = place(1801, 2016.5), y = course.height(x, z) + 0.05; kit.at(x, y, z, Math.PI / 2 - 0.05);
  // It looks south-east down the range: here x runs along the mats and +z out over the grass.
  kit.box(-11.5, 11.5, -0.6, 0.02, -2, 2, ASPHALT);
  kit.faces([[[-11.6, 2.55, 2], [11.6, 2.55, 2], [11.6, 3.3, -2], [-11.6, 3.3, -2]], [[11.6, 2.52, 2], [-11.6, 2.52, 2], [-11.6, 3.27, -2], [11.6, 3.27, -2]], [[-11.6, 2.25, 2.01], [11.6, 2.25, 2.01], [11.6, 2.55, 2.01], [-11.6, 2.55, 2.01]]], CANVAS);
  for (let i = 0; i <= 8; i++) { const u = -11.4 + i * 2.85; kit.pole(u, 1.9, 0, 2.5, 0.05, 0xd8d6cf, 8).pole(u, -1.9, 0, 3.25, 0.05, 0xd8d6cf, 8); if (i < 8) kit.box(u + 0.65, u + 2.2, 0.02, 0.06, -0.3, 1.5, 0x2f6b3c); }
}

/** Brick laid over the lie of the land, in strips `wide` across along a line. */
function walk(kit: Kit, course: Course, line: Spot[], wide: number, over = 0.035): void {
  const pos: number[] = [], uv: number[] = [], up = (x: number, z: number) => course.height(x, z) + over; let run = 0; kit.at(0, 0, 0, 0);
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i], b = line[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, n = Math.ceil(l), m = Math.max(2, Math.ceil(wide / 1.2));
    const at = (s: number, t: number) => [a[0] + ux * l * s - uz * wide * (t - 0.5), a[1] + uz * l * s + ux * wide * (t - 0.5)];
    for (let j = 0; j < n; j++) for (let k = 0; k < m; k++) for (const [s, t] of [[0, 0], [1, 1], [1, 0], [0, 0], [0, 1], [1, 1]]) { const [x, z] = at((j + s) / n, (k + t) / m); pos.push(x, up(x, z), z); uv.push((run + ((j + s) / n) * l) / 2, ((k + t) / m) * wide / 2); }
    run += l;
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.computeVertexNormals(); kit.add(g, 0x9a6550, 'brick');
}

/** The black railing along the back of the 1st tee, with the warning everybody comes to be photographed beside. */
function railing(kit: Kit, course: Course, group: Group): void {
  walk(kit, course, [place(1862.9, 1830.2), place(1891.2, 1855.8)], 8.5);
  const posts: Spot[] = [[1857, 1822.5], [1866, 1829.8], [1875, 1837.4], [1888.5, 1849]].map(([x, y]) => place(x, y));
  for (let i = 0; i < 3; i++) {
    const [a, b] = [posts[i], posts[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(l / 1.8), turn = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
    for (let k = 0; k < n; k++) {
      const s = l / n, p = [a[0] + ((b[0] - a[0]) * (k + 0.5)) / n, a[1] + ((b[1] - a[1]) * (k + 0.5)) / n], y = course.height(p[0], p[1]); kit.at(p[0], y, p[1], turn);
      kit.box(-s / 2 - 0.03, -s / 2 + 0.03, -0.4, 1.12, -0.03, 0.03, IRON).box(-s / 2, s / 2, 1.0, 1.045, -0.02, 0.02, IRON).box(-s / 2, s / 2, 0.12, 0.155, -0.02, 0.02, IRON); ball(kit, [-s / 2, 1.15, 0], [0.045, 0.045, 0.045], IRON);
      for (let q = 1; q < 14; q++) kit.box(-s / 2 + (q * s) / 14 - 0.008, -s / 2 + (q * s) / 14 + 0.008, 0.14, 1.02, -0.008, 0.008, IRON);
    }
  }
  const [x, z] = place(1870.2, 1833.35), a = posts[1], b = posts[2], turn = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
  kit.at(x, course.height(x, z) + 0.08, z, turn).box(-0.605, 0.605, 0.04, 0.82, 0.025, 0.05, 0xdadad6);
  const face = new Mesh(new PlaneGeometry(1.2, 0.774), new MeshStandardMaterial({ map: warning(), roughness: 0.55 })); face.applyMatrix4(kit.spot); face.translateY(0.43); face.translateZ(0.058); group.add(face);
  // Benches on the brick, where the first groups wait for their time.
  for (const [u, v] of [[1877, 1841.5], [1881.5, 1845.3]]) { const [bx, bz] = place(u, v); kit.at(bx, course.height(bx, bz), bz, turn); for (const h of [-0.18, 0, 0.18]) kit.add(new BoxGeometry(1.7, 0.035, 0.13).translate(0, 0.45, h), 0x6f4b2c); for (const h of [0.62, 0.79]) kit.box(-0.85, 0.85, h - 0.06, h + 0.06, 0.26, 0.295, 0x6f4b2c); for (const s of [-0.7, 0.7]) kit.box(s - 0.03, s + 0.03, 0, 0.44, -0.22, 0.24, IRON).box(s - 0.03, s + 0.03, 0.4, 0.86, 0.23, 0.265, IRON); }
  // The starter's lectern.
  const [lx, lz] = place(1884.6, 1840); kit.at(lx, course.height(lx, lz), lz, turn + Math.PI).box(-0.4, 0.4, -0.2, 1.05, -0.25, 0.25, 0x1f3d2c).box(-0.46, 0.46, 1.05, 1.1, -0.32, 0.32, 0x6f4b2c);
}
function warning(): CanvasTexture {
  const c = document.createElement('canvas'); c.width = 1240; c.height = 800; const g = c.getContext('2d')!;
  g.fillStyle = '#f2f2ef'; g.fillRect(0, 0, 1240, 800); g.strokeStyle = '#1b1b1d'; g.lineWidth = 9; g.strokeRect(26, 26, 1188, 748); g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#d0353b'; g.font = '700 150px Arial, Helvetica, sans-serif'; g.fillText('-WARNING-', 620, 145);
  g.fillStyle = '#1b1b1d'; g.font = '400 92px Arial, Helvetica, sans-serif';
  ['The Black Course Is An', 'Extremely Difficult Course', 'Which We Recommend Only', 'For Highly Skilled Golfers'].forEach((t, i) => g.fillText(t, 620, 300 + i * 124, 1120));
  for (const [x, y] of [[90, 52], [1150, 52], [90, 748], [1150, 748]]) { g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill(); }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; return t;
}
