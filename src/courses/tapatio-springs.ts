import { ConeGeometry, Group, IcosahedronGeometry } from 'three';
import type { Course } from '../course/course';
import { rng } from '../physics/types';
import { Kit } from './kit';

const STONE = [0xb59f78, 0xa08a66, 0xc4b08a, 0x8b7a60, 0xb0a288], STUCCO = 0xe2d5b8, CEDAR = 0x7a4128, TILE = 0x9a5638;
/** The pond between the 9th and 18th greens. */
const POND = { level: -25.12, x: 1526.6, z: 1480.2 };

/** The rock waterfall between the practice green and the home greens, the pampas grass round it, and the clubhouse's chimneys and cedar arbour, from photographs. */
export function build(course: Course): Group {
  const group = new Group(), kit = new Kit(), random = rng(1981), pick = () => STONE[(random() * STONE.length) | 0];
  const rock = (x: number, y: number, z: number, w: number, h: number, d: number) => {
    const g = new IcosahedronGeometry(1, 1).toNonIndexed(), p = g.getAttribute('position'), a = random() * 6, b = random() * 6;
    for (let i = 0; i < p.count; i++) { const u = p.getX(i), v = p.getY(i), s = p.getZ(i), k = 1 + 0.16 * Math.sin(u * 4 + a) * Math.cos(s * 5 + b); p.setXYZ(i, u * k * w, Math.max(-0.7, Math.min(0.62, v)) * k * h, s * k * d); }
    g.computeVertexNormals(); g.rotateY(random() * 6.3); g.translate(x, y, z); kit.add(g, pick());
  };

  // Ledges of flat limestone right across the neck of the pond. The water falls toward the practice green, to the south.
  kit.at(POND.x, POND.level, POND.z, 0);
  for (let i = 0; i < 30; i++) { const t = i / 29, x = (t - 0.5) * 14, bow = 2.4 * (2 * t - 1) ** 2, tall = 1.75 * (1 - (2 * t - 1) ** 4) + 0.35; for (let y = 0; y < tall; y += 0.52) rock(x + (random() - 0.5) * 0.4, y, bow + (random() - 0.5) * 0.5 - y * 0.35, 0.75 + random() * 0.4, 0.42, 0.7 + random() * 0.3); }
  for (let i = 0; i < 12; i++) rock((random() - 0.5) * 9, 1.7 + random() * 0.2, -1.4 - random() * 1.4, 1, 0.3, 0.8);
  for (let i = 0; i < 26; i++) { const x = (random() - 0.5) * 7.4, w = 0.12 + random() * 0.32, top = 1.78 - random() * 0.25, z = 0.62 + random() * 0.25; kit.box(x - w / 2, x + w / 2, 0, top, z, z + 0.05, random() < 0.6 ? 0xdfe9ec : 0xb7cbd2, 'glass'); }
  for (let i = 0; i < 22; i++) { const g = new IcosahedronGeometry(0.16 + random() * 0.2, 0); g.scale(1.6, 0.35, 1); g.translate((random() - 0.5) * 7.8, 0.03, 1 + random() * 0.7); kit.add(g, 0xeef3f3); }
  // Boulders round the pool below it.
  for (const [x, z] of [[1520.6, 1484.6], [1518.9, 1485.9], [1516.6, 1486.8], [1514.6, 1488.2], [1513, 1490.4], [1512.9, 1493], [1532.6, 1485], [1532.2, 1487.4], [1533.6, 1489.8], [1534.6, 1492.2]]) { kit.at(x, course.height(x, z), z, 0); rock(0, 0.1, 0, 0.75 + random() * 0.4, 0.55, 0.7); rock(0.9, 0, 0.5, 0.45, 0.35, 0.4); }

  for (const [x, z, s] of [[1536.6, 1478.6, 1.15], [1538.2, 1475.4, 1], [1535.8, 1482, 0.95], [1523.6, 1474.6, 1.1], [1521.2, 1477.4, 0.9], [1555.4, 1443.2, 1.1], [1554.4, 1447.6, 0.9], [1521.6, 1434.4, 1]]) { kit.at(x, course.height(x, z), z, random() * 6); pampas(kit, s, random); }

  const club = course.data.buildings.find((b) => b.kind === 'clubhouse');
  if (club) {
    kit.at(0, club.base, 0, 0);
    for (const [x, z, w, d, top] of [[1518, 1531, 1.3, 0.9, 6.2], [1547, 1529, 1.6, 1.1, 6.9], [1562, 1523, 1.3, 0.9, 6]]) kit.box(x - w, x + w, club.eaves, top, z - d, z + d, STUCCO).box(x - w - 0.14, x + w + 0.14, top, top + 0.22, z - d - 0.14, z + d + 0.14, TILE);
  }
  arbour(kit, course); group.add(kit.build()); return group;
}

/** Arching leaves with cream plumes above them. */
function pampas(kit: Kit, size: number, random: () => number): void {
  const leaves: number[][][] = [];
  for (let i = 0; i < 150; i++) {
    const a = random() * Math.PI * 2, r = (0.55 + random() * 0.9) * size, h = (1 + random() * 0.7) * size, c = Math.cos(a), s = Math.sin(a), w = 0.022;
    const foot = [c * 0.25, 0, s * 0.25], mid = [c * r * 0.6, h, s * r * 0.6], tip = [c * r * 1.25, h * 0.55, s * r * 1.25], side = (p: number[], k: number) => [p[0] - s * w * k, p[1], p[2] + c * w * k];
    leaves.push([side(foot, 1), side(foot, -1), side(mid, -1), side(mid, 1)], [side(mid, 1), side(mid, -1), tip], [side(mid, 1), side(mid, -1), side(foot, -1), side(foot, 1)], [tip, side(mid, -1), side(mid, 1)]);
  }
  kit.faces(leaves, 0x76804a);
  for (let i = 0; i < 26; i++) {
    const a = random() * Math.PI * 2, r = random() * 0.8 * size, y = (1.55 + random() * 0.75) * size, lean = 0.12 + r * 0.22;
    const g = new ConeGeometry(0.075 * size, 0.62 * size, 5); g.rotateZ(-lean); g.rotateY(-a); g.translate(Math.cos(a) * r, y, Math.sin(a) * r); kit.add(g, i % 3 ? 0xe6d9ba : 0xd3c19c);
    kit.pole(Math.cos(a) * r * 0.85, Math.sin(a) * r * 0.85, 0.5, y - 0.2, 0.012, 0xb9a878, 4);
  }
}

/** The patio: peeled cedar posts on stone piers, a slatted top, and a tall stone fireplace. Its spot by the east wall is a guess. */
function arbour(kit: Kit, course: Course): void {
  const x = 1587.5, z = 1522; kit.at(x, course.height(x, z), z, 0.32);
  kit.box(-6, 6, -1, 0.1, -4.2, 4.2, 0xb3a893);
  for (const px of [-5.4, 0, 5.4]) for (const pz of [-3.7, 3.7]) kit.box(px - 0.36, px + 0.36, 0.1, 1.05, pz - 0.36, pz + 0.36, STONE[(Math.abs(px) + pz) > 3 ? 0 : 1]).pole(px, pz, 1.05, 3.1, 0.13, CEDAR, 8, 0.11);
  for (const pz of [-3.7, 3.7]) kit.box(-6, 6, 3.02, 3.22, pz - 0.1, pz + 0.1, CEDAR);
  for (const px of [-5.4, -2.7, 0, 2.7, 5.4]) kit.box(px - 0.08, px + 0.08, 3.22, 3.38, -4.2, 4.2, CEDAR);
  for (let pz = -4.1; pz <= 4.15; pz += 0.24) kit.box(-6, 6, 3.38, 3.43, pz - 0.035, pz + 0.035, 0x8a5136);
  kit.within(6.1, 0, 0, 0, () => {
    kit.box(-0.55, 0.55, -0.6, 1.9, -1.5, 1.5, STONE[0], 'stone').box(-0.48, 0.48, 1.9, 2.4, -1.05, 1.05, STONE[2], 'stone').box(-0.42, 0.42, 2.4, 4.9, -0.65, 0.65, STONE[0], 'stone').box(-0.56, -0.5, 0.35, 1.25, -0.7, 0.7, 0x1c1815);
  });
}
