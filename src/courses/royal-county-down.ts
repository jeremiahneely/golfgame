import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Group, IcosahedronGeometry, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, SRGBColorSpace, TextureLoader, Vector3, type Camera } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Course } from '../course/course';
import { rng } from '../physics/types';
import { mound } from '../render/gorse';
import { Kit, WHITE } from './kit';
import { prism, type Spot } from './plan';
import HEATHER from './planting/royal-county-down.json';

/** White render, terracotta tiles, lead, Mourne granite, slate, and the red brick of the hotel. */
const RENDER = 0xefece3, TILE = 0x9c5038, LEAD = 0x7f8686, GRANITE = 0x8d8b86, SLATE = 0x565c66, REDBRICK = 0x9a4a38, BAND = 0xc9b79a, BLACK = 0x1c1d1f;

/** Metres east and north of the Irish Grid's (337000, 331000), as in tools/courses/royal-county-down.py. */
type At = (e: number, n: number) => [number, number];
const at: At = (e, n) => [e - 1600, 1500 - n];

/**
 * The clubhouse, the starter's hut, the flags along the terrace, the Slieve Donard hotel, the striped aiming posts of the blind drives, the
 * groynes on the strand and the heather. Plans and heights are measured from the surveys of 2010 and 2021; doors and windows follow photographs.
 */
export function build(course: Course): Group {
  const kit = new Kit(), group = new Group();
  clubhouse(kit, course); hut(kit, course); flags(kit, course); hotel(kit, course); posts(kit, course); groynes(kit, course); granite(group, course);
  group.add(kit.build(), new Heather(course).group);
  // The Mournes stand clear in the washed air off the sea, so only their own haze lies on them.
  group.userData.painted = 1300; return group;
}

const lowest = (course: Course, spots: readonly Spot[]): number => Math.min(...spots.map(([x, z]) => course.height(x, z)));

/** A hipped roof over an oblong, with a flat top `w` by `d`, and eaves that stand `lap` past the walls. */
function hipped(kit: Kit, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, w: number, d: number, colour: number, lap = 0.5, flat = colour): void {
  kit.within((x0 + x1) / 2, 0, (z0 + z1) / 2, 0, () => {
    kit.box(-(x1 - x0) / 2 - lap, (x1 - x0) / 2 + lap, y0 - 0.22, y0 + 0.02, -(z1 - z0) / 2 - lap, (z1 - z0) / 2 + lap, WHITE).hip(x1 - x0 + 2 * lap, z1 - z0 + 2 * lap, y0, y1, w, d, colour);
    if (w * d > 4) kit.box(-w / 2 + 0.1, w / 2 - 0.1, y1 - 0.05, y1 + 0.12, -d / 2 + 0.1, d / 2 - 0.1, flat);
  });
}

function clubhouse(kit: Kit, course: Course): void {
  // Its long side runs fourteen and a half degrees off north. Here x is roughly east and z roughly south, from the middle of the main block.
  const [cx, cz] = at(1125, 945), turn = -14.5 * (Math.PI / 180), y = lowest(course, [at(1118, 934), at(1131, 930), at(1146, 937), at(1112, 960), at(1104, 975), at(1123, 971)]) + 0.35;
  kit.at(cx, y, cz, turn);
  const block = (x0: number, x1: number, z0: number, z1: number, eaves: number, storeys = 2, sides = 'nesw') => {
    kit.box(x0 - 0.12, x1 + 0.12, -1.4, 0.35, z0 - 0.12, z1 + 0.12, GRANITE).box(x0, x1, 0.2, eaves, z0, z1, RENDER);
    const face = (cx_: number, cz_: number, a: number, w: number) => kit.within(cx_, 0, cz_, a, () => {
      const n = Math.max(1, Math.round((w - 1) / 2.9));
      for (let s = 0; s < storeys; s++) for (let i = 0; i < n; i++) kit.window(((i + 0.5) / n - 0.5) * (w - 0.6), s * 3.5 + (s ? 0.75 : 0.65), 0, s ? 1.35 : 1.7, s ? 1.75 : 2.05, false, s ? [2, 2] : [3, 2]);
      kit.box(-w / 2 - 0.03, w / 2 + 0.03, 3.35, 3.5, -0.05, 0.05, 0xd9d4c6);
    });
    if (sides.includes('s')) face((x0 + x1) / 2, z1, 0, x1 - x0); if (sides.includes('n')) face((x0 + x1) / 2, z0, Math.PI, x1 - x0);
    if (sides.includes('e')) face(x1, (z0 + z1) / 2, Math.PI / 2, z1 - z0); if (sides.includes('w')) face(x0, (z0 + z1) / 2, -Math.PI / 2, z1 - z0);
  };
  block(-6.3, 12.3, -10.3, 14.6, 7.4, 2, 'sew'); block(12.3, 21.5, -10.5, 5.9, 8.2, 2, 'nes'); block(-7, 7, -18.5, -10.3, 7.2, 2, 'ne'); block(-28.8, -7, -26.4, -10.4, 7.9, 2, 'nsew');
  hipped(kit, -6.3, 12.3, -10.3, 14.6, 7.4, 11.4, 5.5, 9, TILE, 0.55, LEAD); hipped(kit, 12.3, 21.5, -10.5, 5.9, 8.2, 10, 6, 11.5, TILE, 0.55, 0xd8d8d2); hipped(kit, -7, 7, -18.5, -10.3, 7.2, 10, 8, 0.4, TILE, 0.45);
  hipped(kit, -28.8, -7, -26.4, -10.4, 7.9, 10.6, 12, 7, TILE, 0.55, 0xd8d8d2);
  // The lead-covered lantern in the middle of the main roof.
  kit.within(2.8, 0, 4.4, 0, () => { kit.box(-2.6, 2.6, 11, 12, -2.6, 2.6, RENDER).around(5.2, 5.2, (_, z) => { for (const x of [-1.5, 0, 1.5]) kit.window(x, 11.25, z, 1.1, 0.6, false, [2, 1]); }).hip(5.9, 5.9, 12, 13.1, 0.3, 0.3, LEAD).pole(0, 0, 13, 15.4, 0.035, 0xe8e8e4, 6); });
  // Two gabled bays on the west front, one over the door on the south, dormers to the sea.
  const bay = (x: number, z: number, a: number, w: number, deep: number, eaves: number, ridge: number) => kit.within(x, 0, z, a, () => {
    kit.box(-w / 2, w / 2, 0.2, eaves, -0.5, deep, RENDER).within(0, 0, deep / 2 - 1.4, Math.PI / 2, () => kit.gable(deep + 2.8, w, eaves, ridge, 0.4, TILE, RENDER));
    kit.window(0, 4.3, deep, w * 0.55, 1.75, false, [4, 2]).window(0, 0.8, deep, w * 0.6, 2, false, [4, 2]);
  });
  bay(-6.3, 1.2, -Math.PI / 2, 4.6, 1.2, 6.9, 9.4); bay(-6.3, 8.6, -Math.PI / 2, 4.6, 1.2, 6.9, 9.4); bay(1.4, 14.6, 0, 5.2, 2.6, 6.3, 8.2);
  const dormer = (x: number, z: number, a: number, h: number) => kit.within(x, h, z, a, () => { kit.box(-1.1, 1.1, 0, 1.45, -2.4, 0, RENDER).window(0, 0.3, 0, 1.6, 0.95, false, [3, 1]).within(0, 0, -1.2, Math.PI / 2, () => kit.gable(2.6, 2.2, 1.45, 2.15, 0.2, TILE, RENDER)); });
  dormer(20.4, -6, Math.PI / 2, 8.5); dormer(20.4, 1.4, Math.PI / 2, 8.5); dormer(11, 9.8, Math.PI / 2, 7.9); dormer(-18, -11.6, 0, 8.2); dormer(-12.5, -25.2, Math.PI, 8.2); dormer(-22.5, -25.2, Math.PI, 8.2);
  for (const [x, z, h] of [[9.3, -3.4, 13], [5.4, 12.2, 12.8], [-24, -14.5, 11.9], [-10.5, -22, 11.9]]) kit.box(x - 0.45, x + 0.45, 7.6, h, z - 0.7, z + 0.7, RENDER).box(x - 0.55, x + 0.55, h, h + 0.18, z - 0.8, z + 0.8, TILE).pole(x, z - 0.3, h, h + 0.6, 0.13, TILE, 8).pole(x, z + 0.3, h, h + 0.6, 0.13, TILE, 8);
  // The timber walk to the door, the paved terrace round the south side and its white rail.
  for (let i = 0; i <= 4; i++) for (const x of [-0.6, 3.4]) kit.box(x - 0.09, x + 0.09, 0, 2.7, 17.4 + i * 1.3 - 0.09, 17.4 + i * 1.3 + 0.09, 0x5a3b2a);
  for (let i = 0; i <= 10; i++) kit.box(-1, 3.8, 2.7, 2.86, 17.3 + i * 0.53, 17.4 + i * 0.53, 0x5a3b2a);
  kit.box(5.2, 21, -1.2, 0.12, 5.9, 9.4, 0xcbbd9f, 'stone');
}

/** The starter's hut beside the first tee, white under a pyramid of red tiles. */
function hut(kit: Kit, course: Course): void {
  const [x, z] = at(1230.7, 869.7), y = Math.max(lowest(course, [at(1234.4, 869.7), at(1230.3, 866), at(1226.9, 869.7), at(1231.1, 873.4)]), course.height(x, z) - 0.6);
  kit.at(x, y, z, 0.82).box(-2.6, 2.6, -1, 0.25, -2.6, 2.6, GRANITE).box(-2.45, 2.45, 0.2, 2.75, -2.45, 2.45, RENDER);
  kit.around(4.9, 4.9, (_, d, side) => { if (side === 3) kit.box(-0.5, 0.5, 0.25, 2.3, d, d + 0.06, 0x6d2a25); else kit.window(0, 0.95, d, 2.6, 1.3, false, [4, 1]); });
  kit.box(-2.85, 2.85, 2.62, 2.8, -2.85, 2.85, WHITE).hip(5.9, 5.9, 2.8, 4.5, 0, 0, TILE).pole(0, 0, 4.45, 4.9, 0.06, LEAD, 6);
}

/** National flags on white poles round the edge of the terrace, and the tall mast by the drive. The photograph of 2021 shows sixteen. */
function flags(kit: Kit, course: Course): void {
  const line: [number, number][] = [[1147, 924.5], [1146.6, 921.6], [1146, 918.7], [1145.3, 915.8], [1144.5, 913], [1143.6, 910.3], [1142.6, 907.6], [1141.5, 905], [1140.3, 902.5], [1139, 900], [1137.6, 897.6], [1136.1, 895.3], [1134.5, 893.1], [1132.8, 891], [1131, 889], [1129.1, 887.2]];
  // Three stripes each, upright or level.
  const cloth: [boolean, number, number, number][] = [[true, 0x1f8a52, 0xf4f4f0, 0xe88a35], [true, 0x23438f, 0xf4f4f0, 0xc8313a], [false, 0x1b1c1e, 0xc8313a, 0xe8c23c], [true, 0x1f8a52, 0xf4f4f0, 0xc8313a], [true, 0x1b1c1e, 0xe8c23c, 0xc8313a], [false, 0xc8313a, 0xf4f4f0, 0x23438f], [false, 0xc8313a, 0xe8c23c, 0xc8313a], [false, 0xc8313a, 0xf4f4f0, 0xc8313a]];
  line.forEach(([e, n], i) => {
    const [x, z] = at(e, n), [up, ...bands] = cloth[i % cloth.length]; kit.at(x, course.height(x, z), z, 0.5).pole(0, 0, -0.3, 5.2, 0.045, 0xf2f2ee, 8, 0.03);
    bands.forEach((c, k) => { if (up) kit.box(0.04 + k * 0.45, 0.04 + (k + 1) * 0.45, 4.2, 5.05, -0.012 - k * 0.03, 0.012 - k * 0.03, c); else kit.box(0.04, 1.39, 5.05 - (k + 1) * 0.283, 5.05 - k * 0.283, -0.012, 0.012, c); });
  });
  const [x, z] = at(1111, 893); kit.at(x, course.height(x, z), z, 0.4).pole(0, 0, -0.3, 13, 0.11, 0xf2f2ee, 10, 0.05).box(-1.8, 1.8, 8.6, 8.7, -0.05, 0.05, 0xf2f2ee).box(0.05, 1.95, 11.6, 12.8, -0.015, 0.015, 0x24344f).box(0.7, 1.3, 11.9, 12.5, -0.025, 0.025, 0xd9b24c);
}

/** The hotel beyond the first tee: brick ranges under steep slate, corner turrets, and the spire that so many shots at the ninth are aimed at. */
/** `at` places it elsewhere for Greatest Hits: Links, which has its 6th hole from here. */
export function hotel(kit: Kit, course: Course, at_: At = at): void {
  const base = lowest(course, [at_(1000, 700), at_(1060, 740), at_(1130, 745), at_(1020, 770)]);
  /** A range between two points of its middle line, `deep` across, with a mansard whose long sides carry dormers. */
  const range = (a: Spot, b: Spot, deep: number, wall: number, top: number, turrets: string) => {
    const [x0, z0] = at_(...a), [x1, z1] = at_(...b), l = Math.hypot(x1 - x0, z1 - z0);
    kit.at((x0 + x1) / 2, base, (z0 + z1) / 2, Math.atan2(-(z1 - z0), x1 - x0));
    kit.box(-l / 2, l / 2, -1, wall, -deep / 2, deep / 2, REDBRICK).box(-l / 2 - 0.12, l / 2 + 0.12, 4.2, 4.5, -deep / 2 - 0.12, deep / 2 + 0.12, BAND).box(-l / 2 - 0.25, l / 2 + 0.25, wall - 0.35, wall, -deep / 2 - 0.25, deep / 2 + 0.25, BAND);
    kit.within(0, 0, 0, 0, () => kit.hip(l + 0.5, deep + 0.5, wall, top, l - 5, deep - 6, SLATE));
    kit.around(l, deep, (w, z) => {
      const n = Math.max(2, Math.round(w / 4)); for (let s = 0; s < Math.floor(wall / 3.7); s++) for (let i = 0; i < n; i++) kit.window(((i + 0.5) / n - 0.5) * w, 0.9 + s * 3.7, z, 1.25, 2, false, [2, 2]);
      for (let i = 0; i < n; i += 2) { const x = ((i + 0.5) / n - 0.5) * w; if (Math.abs(x) < w / 2 - 3.4) kit.box(x - 1, x + 1, wall + 0.3, wall + 2.5, z - 2.6, z - 0.5, WHITE).window(x, wall + 0.7, z - 0.5, 1.2, 1.5, false, [2, 2]).within(x, wall + 2.5, z - 1.7, 0, () => kit.hip(2.5, 2.8, 0, 1.3, 0, 1, SLATE)); }
    });
    for (const c of turrets.split(' ').filter(Boolean)) kit.within(+c.split(',')[0] * l, 0, +c.split(',')[1] * deep, 0, () => kit.box(-2.6, 2.6, -1, wall + 2.2, -2.6, 2.6, REDBRICK).around(5.2, 5.2, (_, z) => { for (let s = 0; s < 4; s++) kit.window(0, 0.9 + s * 3.7, z, 2.1, 2.1, false, [3, 2]); }).box(-2.8, 2.8, wall + 1.9, wall + 2.2, -2.8, 2.8, BAND).hip(6, 6, wall + 2.2, top + 3.2, 0, 0, SLATE));
  };
  range([1056, 723], [1124, 750], 19, 13, 18.6, '-0.2,0.5 0.12,0.5 0.47,0.45 0.47,-0.45 0.12,-0.5 -0.2,-0.5'); range([1026, 728], [1024, 771], 15.5, 13.2, 19, '0.48,0 '); range([999, 706], [1062, 713], 20, 13, 18.8, '-0.47,0.42 -0.2,0.5 0.42,0.5 -0.47,-0.4');
  // The tower, square to the front range, and its spire with four small ones at its feet.
  const [x, z] = at_(1039, 704); const [ax, az] = at_(0, 0), [bx, bz] = at_(1, 0); kit.at(x, base, z, 0.11 + Math.atan2(az - bz, bx - ax)).box(-3.6, 3.6, -1, 22, -3.6, 3.6, REDBRICK).box(-3.85, 3.85, 18.2, 18.6, -3.85, 3.85, BAND).box(-3.9, 3.9, 21.7, 22.2, -3.9, 3.9, BAND);
  kit.around(7.2, 7.2, (_, d) => { for (let s = 0; s < 5; s++) kit.window(0, 1 + s * 3.6, d, 2.2, 2.3, false, [3, 2]); kit.window(-1.4, 19, d, 1.3, 2.3, false, [1, 1]).window(1.4, 19, d, 1.3, 2.3, false, [1, 1]); });
  kit.hip(7.6, 7.6, 22.2, 37.2, 0.1, 0.1, 0x8b4a40).pole(0, 0, 37, 40.4, 0.07, BLACK, 6); for (const a of [-3.3, 3.3]) for (const b of [-3.3, 3.3]) kit.within(a, 0, b, 0, () => kit.box(-0.65, 0.65, 21, 23.4, -0.65, 0.65, REDBRICK).hip(1.6, 1.6, 23.4, 26, 0, 0, 0x8b4a40));
  // Kitchens, pool and ballroom, low and flat, on the town's side.
  kit.at(0, base, 0, 0); const low = (points: [number, number][], h: number, colour: number, roof: number) => { const o = points.map((p) => at_(...p)); prism(kit, o, -1, h, colour); const lid = o.map(([a, b]) => [a, b] as Spot); prism(kit, lid, h, h + 0.12, roof); };
  low([[963, 716], [969.6, 748], [1010, 742], [1004, 709]], 5.2, REDBRICK, SLATE); low([[978, 746], [984, 766], [1016, 760], [1012, 742]], 8.8, REDBRICK, 0xb98f80); low([[1064, 700], [1062, 712], [1088, 724], [1092, 712]], 6.6, REDBRICK, SLATE);
}

/** Black and white striped posts with a disc on top, on the crest that hides each blind fairway from its tee, and whitewashed stones below them. */
function posts(kit: Kit, course: Course): void {
  for (const n of [2, 5, 6, 9, 11, 13, 15]) {
    const hole = course.data.holes[n - 1], [x0, z0] = hole.tees[0], [x1, z1] = hole.line[0], far = Math.hypot(x1 - x0, z1 - z0), eye = course.height(x0, z0) + 1.7; let best = -1, crest = 0;
    for (let d = 45; d < Math.min(210, far); d += 3) { const x = x0 + ((x1 - x0) * d) / far, z = z0 + ((z1 - z0) * d) / far, rise = (course.height(x, z) - eye) / d; if (rise > best && course.fields.fairway.bilinear(x, z) < -3) { best = rise; crest = d; } }
    if (best < -0.012 || !crest) continue;
    const x = x0 + ((x1 - x0) * crest) / far, z = z0 + ((z1 - z0) * crest) / far, y = course.height(x, z); kit.at(x, y, z, Math.atan2(x0 - x, z0 - z));
    for (let k = 0; k < 8; k++) kit.pole(0, 0, k ? k * 0.4 : -0.4, (k + 1) * 0.4, 0.055, k % 2 ? 0xf4f4f0 : BLACK, 8);
    const ball = new IcosahedronGeometry(0.2, 2); ball.translate(0, 3.36, 0); kit.add(ball, 0xf4f4f0);
    const stone = new IcosahedronGeometry(0.42, 1); stone.scale(1.2, 0.7, 1); stone.translate(1.6, 0.12, 0.4); kit.add(stone, 0xf4f4f0);
  }
}

/** Rows of weathered stakes run down the strand, as the photograph shows them. */
function groynes(kit: Kit, course: Course): void {
  const random = rng(17);
  for (const [e, n] of [[1512, 1078], [1566, 1130], [1612, 1184], [1668, 1242], [1748, 1322], [1862, 1436], [1960, 1534]]) for (let i = 0; i < 16; i++) {
    const d = 4 + i * 1.5, [x, z] = at(e + d * 0.75, n - d * 0.66), y = course.height(x, z); if (random() < 0.14) continue;
    kit.at(x, y, z, random()).box(-0.09, 0.09, -0.4, 0.45 + 0.4 * random(), -0.09, 0.09, 0x4b443a);
  }
}

/** Boulders of Mourne granite along the foot of the bank, where the sea would otherwise take the third hole. */
function granite(group: Group, course: Course): void {
  const random = rng(29), g = new IcosahedronGeometry(1, 1), p = g.getAttribute('position') as BufferAttribute;
  for (let i = 0; i < p.count; i++) { const s = 0.78 + 0.4 * Math.abs(Math.sin(p.getX(i) * 12.9 + p.getY(i) * 78.2 + p.getZ(i) * 37.7)); p.setXYZ(i, p.getX(i) * s, p.getY(i) * s, p.getZ(i) * s); } g.computeVertexNormals();
  const material = new MeshStandardMaterial({ roughness: 0.95, flatShading: true }), up = new Vector3(0, 1, 0), tint = new Color(), PART = 260;
  for (let from = 0; from < 1130; from += PART) {
    const n = Math.round(PART * 1.5), mesh = new InstancedMesh(g, material, n);
    for (let i = 0; i < n; i++) {
      const along = from + (i / n) * PART + random(), out = 1.4 + 4.2 * random(), [x, z] = at(1204 + along * 0.703 + out * 0.711, 775 + along * 0.711 - out * 0.703), r = 0.4 + 0.75 * random() ** 2;
      mesh.setMatrixAt(i, new Matrix4().compose(new Vector3(x, course.height(x, z) + r * 0.15, z), new Quaternion().setFromAxisAngle(up, random() * 6.283), new Vector3(r * (1 + 0.5 * random()), r * (0.6 + 0.3 * random()), r)));
      mesh.setColorAt(i, tint.setHex(GRANITE).multiplyScalar(0.72 + 0.4 * random()));
    }
    mesh.castShadow = mesh.receiveShadow = true; mesh.computeBoundingSphere(); group.add(mesh);
  }
}

/** How many clumps are drawn sprig by sprig, and one that is not there. */
const NEAR = 420, NOTHING = new Matrix4().makeScale(0, 0, 0);
/** Sets a clump on the ground, leaning with the slope. */
function lying(course: Course, x: number, z: number, wide: number, tall: number, deep: number, turn: number): Matrix4 {
  const g = { x: 0, y: 0, z: 0 }; course.groundGradient(x, z, g); const c = Math.cos(turn), s = Math.sin(turn), ax = c * wide, az = -s * wide, bx = s * deep, bz = c * deep;
  return new Matrix4().set(ax, 0, bx, x, ax * g.x + az * g.z, tall, bx * g.x + bz * g.z, course.height(x, z) - 0.04, az, 0, bz, z, 0, 0, 0, 1);
}

/** Ling and bell heather: low russet and purple mounds where the photograph of 2021 shows them. Sprigs stand close by, and only the mounds further off. */
class Heather {
  readonly group = new Group();
  private readonly spots: { x: number; z: number; matrix: Matrix4; tint: Color }[] = []; private readonly cells = new Map<number, number[]>();
  private readonly near: InstancedMesh; private lastX = 1e9; private lastZ = 1e9;

  constructor(course: Course) {
    const random = rng(1889), f = course.fields, tiles = new Map<string, number[]>(), bytes = atob(HEATHER.runs);
    let i = 0, on = false;
    const stand = (x0: number, z0: number) => {
      const x = x0 + (random() - 0.5) * 1.5, z = z0 + (random() - 0.5) * 1.5, r = 1.1 + 0.55 * random(), room = -Math.max(f.fairway.bilinear(x, z), f.green.bilinear(x, z), f.tee.bilinear(x, z), f.sand.bilinear(x, z) + 0.7, f.path.bilinear(x, z)); if (room < 0.8 || random() < 0.26) return;
      const k = this.spots.length, hue = random(), tint = new Color(1, 1, 1).lerp(hue < 0.55 ? new Color(1.75, 0.92, 0.78) : hue < 0.92 ? new Color(1.62, 0.78, 1.05) : new Color(1.5, 1.05, 0.75), 1).multiplyScalar(0.75 + 0.45 * random());
      this.spots.push({ x, z, tint, matrix: lying(course, x, z, r, 0.24 + 0.2 * random(), r * (0.8 + 0.4 * random()), random() * 6.283) });
      const tile = `${Math.floor(x / 260)},${Math.floor(z / 260)}`, l = tiles.get(tile); if (l) l.push(k); else tiles.set(tile, [k]);
      const cell = Heather.key(Math.floor(x / 10), Math.floor(z / 10)), c = this.cells.get(cell); if (c) c.push(k); else this.cells.set(cell, [k]);
    };
    for (let k = 0; k < bytes.length; k++) { const n = bytes.charCodeAt(k); if (on) for (let j = i; j < i + n; j++) stand(HEATHER.x + ((j % HEATHER.nx) + 0.5) * HEATHER.cell, HEATHER.z + (Math.floor(j / HEATHER.nx) + 0.5) * HEATHER.cell); i += n; if (n < 255) on = !on; }
    const map = new TextureLoader().load(`${import.meta.env.BASE_URL}assets/gorse.webp`); map.colorSpace = SRGBColorSpace; map.anisotropy = 4;
    const material = new MeshStandardMaterial({ map, vertexColors: true, roughness: 0.95, alphaTest: 0.4 }), dome = clump(random, 0);
    for (const list of tiles.values()) {
      const mesh = new InstancedMesh(dome, material, list.length); list.forEach((k, j) => { mesh.setMatrixAt(j, this.spots[k].matrix); mesh.setColorAt(j, this.spots[k].tint); });
      mesh.receiveShadow = true; mesh.computeBoundingSphere(); this.group.add(mesh);
    }
    this.near = new InstancedMesh(clump(random, 18), material, NEAR); this.near.instanceMatrix.setUsage(DynamicDrawUsage); this.near.setColorAt(0, new Color()); for (let k = 0; k < NEAR; k++) this.near.setMatrixAt(k, NOTHING); this.near.receiveShadow = true; this.near.frustumCulled = false;
    this.near.onBeforeRender = (_r, _s, camera) => this.follow(camera); this.group.add(this.near);
  }

  private static key(x: number, z: number): number { return (x + 500) * 1000 + z + 500; }
  /** Keeps sprigs on the mounds within forty metres of the eye. */
  private follow(camera: Camera): void {
    const e = camera.matrixWorld.elements, x = e[12], z = e[14]; if (!(camera as { isPerspectiveCamera?: boolean }).isPerspectiveCamera || Math.hypot(x - this.lastX, z - this.lastZ) < 3) return;
    this.lastX = x; this.lastZ = z; let n = 0; const cx = Math.floor(x / 10), cz = Math.floor(z / 10), m = this.near;
    for (let ring_ = 0; ring_ <= 4; ring_++) for (let i = -ring_; i <= ring_; i++) for (let j = -ring_; j <= ring_; j++) if (Math.max(Math.abs(i), Math.abs(j)) === ring_) for (const k of this.cells.get(Heather.key(cx + i, cz + j)) ?? []) if (n < NEAR) { m.setMatrixAt(n, this.spots[k].matrix); m.setColorAt(n++, this.spots[k].tint); }
    // WebGPU fixes the number of a small set for good, so those to spare are drawn as nothing.
    for (; n < NEAR; n++) m.setMatrixAt(n, NOTHING);
    m.instanceMatrix.needsUpdate = true; m.instanceColor!.needsUpdate = true;
  }
}

/** One clump of heather, about two metres across and one high before it is scaled: several cushions of `cards` sprays each, or with none a single bare one. */
function clump(random: () => number, cards: number): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < (cards ? 7 : 1); i++) {
    const g = mound(random, cards ? 7 : 5, 2, cards, 0.4, 0), a = i * 2.4, d = cards ? 0.34 * Math.sqrt(i) : 0, wide = cards ? 1.15 + 0.3 * random() : 2.5, tall = cards ? 1.5 + 0.5 * random() : 1.75, ao = g.getAttribute('ao'), shade = new Float32Array(ao.count * 3);
    for (let k = 0; k < ao.count; k++) shade.fill(0.25 + 0.85 * ao.getX(k), k * 3, k * 3 + 3);
    g.deleteAttribute('ao'); g.setAttribute('color', new BufferAttribute(shade, 3)); g.applyMatrix4(new Matrix4().makeScale(wide, tall, wide).setPosition(Math.sin(a) * d, 0, Math.cos(a) * d)); parts.push(g);
  }
  const g = mergeGeometries(parts), p = g.getAttribute('position'), normal = g.getAttribute('normal'), v = new Vector3();
  // From afar a clump has a ragged edge, not a round one.
  if (!cards) for (let k = 0; k < p.count; k++) { const a = Math.atan2(p.getZ(k), p.getX(k)), r = 1 + 0.2 * Math.sin(a * 2 + 1) + 0.16 * Math.sin(a * 3); p.setXYZ(k, p.getX(k) * r, p.getY(k), p.getZ(k) * r); }
  // Lit as one soft cushion, not face by face.
  for (let k = 0; k < p.count; k++) { v.set(p.getX(k) * 0.7, 0.8 + p.getY(k) * 0.4, p.getZ(k) * 0.7).normalize(); normal.setXYZ(k, v.x, v.y, v.z); }
  // Sprays are seen from both sides, and as bright from either.
  if (cards) { const index = [...g.index!.array], back = index.flatMap((_, k) => (k % 3 ? [] : [index[k], index[k + 2], index[k + 1]])); g.setIndex([...index, ...back]); }
  return g;
}
