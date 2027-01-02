import { BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DodecahedronGeometry, Group, InstancedMesh, Matrix4, MeshStandardMaterial, Mesh, Quaternion, SphereGeometry, Vector3, type Object3D } from 'three';
import type { Course } from '../course/course';
import { rng } from '../physics/types';
import { createBulkheads } from '../render/bulkhead';
import { createReeds } from '../render/reeds';
import { Scatter } from '../render/scatter';
import { GLASS, Kit } from './kit';
import { along, oblong, prism, type Spot } from './plan';

const FASCIA = 0x3d342d, PALE = 0xd9d6cd, STEEL = 0x9aa0a2, CONCRETE = 0xbdb8ad, VERDIGRIS = 0x7fb3a2;
const UP = new Vector3(0, 1, 0);
/** Metres east and north of UTM 16N (457000, 4612000), as in tools/courses/lost-marsh.py. */
const X = (e: number): number => e - 1250, Z = (n: number): number => 900 - n;

/**
 * What a golfer sees from Lost Marsh: the prairie-style clubhouse on its hill of slag, the oil tanks and the steel pylons along 129th Street, the tent-roofed
 * pavilion and the footbridge at Wolf Lake, the bell tower of Whiting over the trees, the refinery, and on the horizon Chicago. Plans and heights of the
 * clubhouse, tanks and pylons follow the lidar; what was placed by eye is listed in tools/courses/lost-marsh.md.
 */
export function build(course: Course): Object3D {
  const group = new Group(), kit = new Kit();
  clubhouse(kit, course); tanks(kit, course); pylons(kit, course); pavilion(kit, course); footbridge(kit, course); rail(kit, course); posts(kit, course); swans(kit);
  church(kit, course);
  const timber = walls(course);
  group.add(kit.build(), timber, rushes(course, timber), refinery(course), riprap(course), chicago());
  return group;
}

/**
 * The islands' timber walls, bleached paler by the sun than the game's usual planks, as in every photograph of them. There the grass runs up to a narrow top,
 * so the broad capping board of the game is cut down to half a metre and the rest of it turfed over.
 */
function walls(course: Course): Group {
  const group = createBulkheads(course), planks = group.children[0] as Mesh | undefined, turf: number[] = []; if (!planks) return group;
  (planks.material as MeshStandardMaterial).color.setRGB(1.34, 1.3, 1.2);
  // The lake's outline runs the other way round these islands, which leaves the boards facing into the bank: turn each triangle to its own normal.
  const p = [0, 1, 2, 3, 4, 5].map(() => new Vector3()), n = new Vector3(), back = new Vector3(), put = (a: BufferAttribute, i: number, v: Vector3) => a.setXYZ(i, v.x, v.y, v.z);
  for (const mesh of group.children as Mesh[]) {
    const pos = mesh.geometry.getAttribute('position') as BufferAttribute, nor = mesh.geometry.getAttribute('normal');
    for (let i = 0; i < pos.count; i += 6) {
      p.forEach((v, k) => v.fromBufferAttribute(pos, i + k)); n.fromBufferAttribute(nor, i); const [a, b, c, , , d] = p;
      if (n.y > 0.9) {
        back.subVectors(d, a).normalize(); const rear = [a, b, c, d].map((v) => v.clone());
        c.copy(b).addScaledVector(back, 0.5); d.copy(a).addScaledVector(back, 0.5);
        const wide = b.clone().sub(a).multiplyScalar(0.15), e = d.clone().sub(wide), f = c.clone().add(wide), g = rear[2].addScaledVector(back, 0.35).add(wide), h = rear[3].addScaledVector(back, 0.35).sub(wide); e.y -= 0.03; f.y -= 0.03; g.y -= 0.12; h.y -= 0.12;
        for (const v of f.clone().sub(e).cross(g.clone().sub(e)).y > 0 ? [e, f, g, e, g, h] : [e, g, f, e, h, g]) turf.push(v.x, v.y, v.z);
      }
      const turned = back.subVectors(b, a).cross(c.clone().sub(a)).dot(n) < 0;
      (turned ? [a, c, b, a, d, c] : [a, b, c, a, c, d]).forEach((v, k) => put(pos, i + k, v));
    }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(turf), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(turf.map((_, i) => (i % 3 === 1 ? 1 : 0))), 3));
  const grass = new Mesh(g, new MeshStandardMaterial({ color: 0x46602a, roughness: 1 })); grass.receiveShadow = true; group.add(grass);
  return group;
}

/**
 * Reeds in the shallows, drawn here and not by the game (`look.reeds` is off): it plants them pond by pond, and the lake is in two dozen overlapping pieces,
 * which put several on every spot and cost 250 draw calls. None stand against the timber, where the real ones are kept clear.
 */
function rushes(course: Course, timber: Group): Object3D {
  const built = new Set<string>(), key = (x: number, z: number, i = 0, j = 0) => `${Math.floor(x / 3) + i},${Math.floor(z / 3) + j}`, all = course.data.water.flatMap((p) => p.outline), xs = all.map((p) => p[0]), zs = all.map((p) => p[1]);
  for (const mesh of timber.children as Mesh[]) { const a = mesh.geometry.getAttribute('position'); for (let i = 0; i < a.count; i += 6) for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) built.add(key(a.getX(i), a.getZ(i), u, v)); }
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), time = { value: 0 };
  const lake = Object.create(course, {
    data: { value: { ...course.data, look: { ...course.data.look, reeds: true }, water: [{ level: 0, outline: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]] }] } },
    surface: { value: (x: number, z: number) => (built.has(key(x, z)) ? 'fairway' : course.surface(x, z)) },
  }) as Course;
  // A clump is sixteen blades of thirty corners each; further off a few of them do, and the whole shore stays cheap.
  const whole = createReeds(lake, 0.45, time), spots: Matrix4[] = [], tints: Color[] = [];
  for (let i = 0; i < whole.count; i++) { const m = new Matrix4(), c = new Color(); whole.getMatrixAt(i, m); whole.getColorAt(i, c); spots.push(m); tints.push(c); }
  const few = (blades: number): BufferGeometry => { const g = whole.geometry.clone(), all = whole.geometry.getIndex()!; g.setIndex(Array.from({ length: blades * 30 }, (_, i) => all.getX(i))); return g; };
  const reeds = new Scatter([[whole.geometry, 45], [few(8), 130], [few(3), Infinity]], whole.material as MeshStandardMaterial, spots, tints, false), sort = reeds.children[0].onBeforeRender;
  reeds.children[0].onBeforeRender = (...a) => { time.value = performance.now() / 1000; sort.apply(reeds.children[0], a); };
  return reeds;
}

/** Two storeys of brown brick, buff panels and glass under wide, low roofs edged in dark red, as in the club's own photographs. In its own frame x runs east-south-east along the long side, and +z faces the range. */
function clubhouse(kit: Kit, course: Course): void {
  const STONE = 0x7a614e, BRICK = 0x86705c, BAND = 0xb9a486, FASCIA = 0x66352d, BROWN = 0x6e675d, CEMENT = 0xb3ab9b;
  const floor = Math.max(course.height(X(960), Z(455)), course.height(X(975), Z(480))) + 0.1;
  kit.at(X(942), floor, Z(474), -0.439);
  const block = (x0: number, x1: number, z0: number, z1: number, eave: number, rise: number, flat: number): void => {
    const p = oblong(x0, x1, z0, z1), w = x1 - x0, d = z1 - z0;
    prism(kit, p, -5, 3.6, STONE); prism(kit, oblong(x0 - 0.12, x1 + 0.12, z0 - 0.12, z1 + 0.12), 3.6, 4.5, BAND); prism(kit, p, 4.5, eave, BRICK);
    prism(kit, oblong(x0 - 0.14, x1 + 0.14, z0 - 0.14, z1 + 0.14), eave - 1.1, eave - 0.85, BAND);
    // Long bands of glass between piers, in both storeys.
    for (let i = 0; i < 4; i++) along(kit, p[i], p[(i + 1) % 4], (l) => {
      const n = Math.max(1, Math.round((l - 1.6) / 3.6)), step = (l - 1.6) / n;
      for (let k = 0; k < n; k++) {
        const x = -l / 2 + 0.8 + step * (k + 0.5), h = step / 2 - 0.35;
        kit.box(x - h, x + h, 5.2, eave - 1.15, -0.02, 0.05, GLASS, 'glass').box(x - 0.05, x + 0.05, 5.2, eave - 1.15, 0, 0.1, FASCIA).box(x - h, x + h, eave - 1.9, eave - 1.82, 0, 0.1, FASCIA);
        kit.box(x - h, x + h, 0.9, 3.1, -0.02, 0.05, GLASS, 'glass').box(x - 0.05, x + 0.05, 0.9, 3.1, 0, 0.1, FASCIA);
        kit.box(x - h, x + h, 4.5, 5.2, -0.02, 0.07, BAND).box(x - h, x + h, 0, 0.9, -0.02, 0.07, BAND);
        kit.box(x - step / 2 - 0.3, x - step / 2 + 0.3, -1, eave - 0.9, 0, 0.28, STONE);
      }
    });
    const over = 1.9; kit.within((x0 + x1) / 2, 0, (z0 + z1) / 2, 0, () => { kit.box(-w / 2 - over, w / 2 + over, eave - 0.1, eave + 0.38, -d / 2 - over, d / 2 + over, FASCIA).hip(w + over * 2 + 0.1, d + over * 2 + 0.1, eave + 0.38, eave + 0.38 + rise, w - flat, d - flat, BROWN); });
  };
  block(-18.3, 12.4, -13.5, 23.7, 8.1, 1.9, 6);
  block(12.4, 19.5, -12, 21.5, 7.6, 1.5, 4);
  block(-6, 11.6, -26.7, -11, 8.4, 2.3, 9);
  block(-22.4, -18, 2, 12.2, 6.6, 1.1, 2);
  // White membrane on the flat of the roof, sunk behind its brown skirt, with the machines on it.
  kit.box(-14, 6, 9.9, 10.45, -8, 18, 0xe8e8e4).box(13.6, 17.6, 9.3, 9.75, 2, 19, 0xe8e8e4);
  for (const [x, z] of [[-8, 2], [-3, 9], [1, 1]]) kit.box(x - 1.2, x + 1.2, 10.4, 11.5, z - 0.9, z + 0.9, STEEL);
  // The square lantern over the entrance hall.
  prism(kit, oblong(8, 19, -12, -1), 7, 12.1, STONE);
  const t: Spot[] = oblong(8, 19, -12, -1);
  for (let i = 0; i < 4; i++) along(kit, t[i], t[(i + 1) % 4], () => { for (const x of [-3.2, 0, 3.2]) kit.box(x - 1.25, x + 1.25, 10.1, 11.5, -0.02, 0.06, GLASS, 'glass'); });
  kit.within(13.5, 0, -6.5, 0, () => kit.box(-7.2, 7.2, 12, 12.45, -7.2, 7.2, FASCIA).hip(14.5, 14.5, 12.45, 14, 3, 3, BROWN));
  // The porch where cars set down, on four broad stone piers.
  kit.within(28.5, 0, -10.2, 0, () => {
    kit.box(-9.5, 9.5, 4.4, 4.9, -6.6, 6.6, FASCIA).hip(19.2, 13.4, 4.9, 6.1, 10, 4, BROWN);
    for (const x of [-1, 7.6]) for (const z of [-5, 5]) kit.box(x - 0.6, x + 0.6, -1, 4.4, z - 0.6, z + 0.6, STONE).box(x - 0.75, x + 0.75, 1.4, 1.65, z - 0.75, z + 0.75, BAND);
  });
  // The balcony that looks down the 1st and over the lake, with red umbrellas on it.
  kit.box(-18.5, -6, 4.1, 4.5, -20.5, -13.5, BAND);
  for (const x of [-18, -12.2, -6.6]) kit.box(x - 0.45, x + 0.45, -5, 4.1, -20.3, -19.4, STONE);
  balustrade(kit, [[-18.4, -13.6], [-18.4, -20.4], [-6.1, -20.4]], 4.5);
  for (const [x, z] of [[-16, -16], [-12.4, -17.6], [-8.9, -15.9]]) { kit.pole(x, z, 4.5, 7, 0.03, FASCIA, 6); const top = new CylinderGeometry(0.05, 1.5, 0.5, 8); top.translate(x, 6.9, z); kit.add(top, 0xa12a26); kit.box(x - 0.5, x + 0.5, 5.15, 5.22, z - 0.5, z + 0.5, 0x5a4630); }
  // Two balconies of pale cement hang from the pavilion, and its chimney stands over the ridge with a pair of pots.
  for (const [x0, x1] of [[-5, 1], [5.4, 10.8]]) { kit.box(x0, x1, 3.5, 4.5, -28.3, -26.6, CEMENT); balustrade(kit, [[x0 + 0.1, -26.7], [x0 + 0.1, -28.2], [x1 - 0.1, -28.2], [x1 - 0.1, -26.7]], 4.5); }
  kit.box(-1.2, 1.4, 8.5, 12.4, -19.4, -17.8, STONE).box(-1.35, 1.55, 12.4, 12.65, -19.55, -17.65, BAND); for (const x of [-0.5, 0.7]) kit.box(x - 0.2, x + 0.2, 12.65, 13.3, -18.8, -18.4, BRICK);
  // The terrace round the west end: a wall of buff block with brick piers, each with a cap and a low urn.
  const edge: Spot[] = [[-18.3, -20.6], [-22.6, -20.6], [-22.6, 23.5], [-18.3, 23.5]];
  prism(kit, oblong(-22.6, -18, -20.6, 23.5), -6, 4.1, BAND); kit.box(-22.7, -18, 4.1, 4.4, -20.7, 23.6, CEMENT); balustrade(kit, edge, 4.4);
  for (let i = 0; i < 3; i++) along(kit, edge[i], edge[i + 1], (l) => {
    const n = Math.max(1, Math.round(l / 5.5));
    for (let k = 0; k <= n; k++) { const x = -l / 2 + (l * k) / n; kit.box(x - 0.5, x + 0.5, -6, 6, -0.5, 0.5, STONE).box(x - 0.62, x + 0.62, 6, 6.2, -0.62, 0.62, CEMENT).box(x - 0.4, x + 0.4, 6.2, 6.5, -0.4, 0.4, BRICK); }
  });
  // Doors toward the putting green.
  kit.box(1, 5, 0, 2.7, -26.8, -26.68, GLASS, 'glass').box(0.6, 5.4, 2.7, 3, -28.4, -26.6, FASCIA);
}
function balustrade(kit: Kit, line: readonly Spot[], y: number): void {
  for (let i = 0; i + 1 < line.length; i++) along(kit, line[i], line[i + 1], (l) => {
    kit.box(-l / 2, l / 2, y + 0.98, y + 1.05, -0.04, 0.04, FASCIA).box(-l / 2, l / 2, y + 0.5, y + 0.53, -0.02, 0.02, FASCIA);
    for (let k = 0, n = Math.round(l / 1.5); k <= n; k++) { const x = -l / 2 + (l * k) / n; kit.box(x - 0.03, x + 0.03, y, y + 1, -0.03, 0.03, FASCIA); }
  });
}

/** East and north of the middle, radius and height over the ground by the lidar; paint by the photograph; `dome` for a geodesic cover. */
const TANKS: readonly (readonly [number, number, number, number, number, boolean])[] = [
  [977.6, 209.8, 21.9, 16.6, 0xdfdeda, false], [1114.2, 212.1, 21.9, 20.6, 0xc9ccca, true], [1387, 214, 21.9, 16.4, 0xb9a88c, false],
  [1505, 214, 19.9, 17, 0xa9a08e, true], [1630, 214, 18.9, 13.6, 0xae9a7d, false], [1720.7, 218.6, 16.7, 16, 0xe0dfda, true],
];
function tanks(kit: Kit, course: Course): void {
  for (const [e, n, r, tall, paint, dome] of TANKS) {
    const y = course.height(X(e), Z(n)) - 0.4, edge = new Color(paint).multiplyScalar(0.82).getHex(); kit.at(X(e), y, Z(n), 0);
    const wall = new CylinderGeometry(r, r, tall, 48, 1, true); wall.translate(0, tall / 2, 0); kit.add(wall, paint);
    for (let k = 1; k < 7; k++) { const seam = new CylinderGeometry(r + 0.03, r + 0.03, 0.06, 48, 1, true); seam.translate(0, (tall * k) / 7, 0); kit.add(seam, edge); }
    const ring = new CylinderGeometry(r + 0.55, r + 0.55, 0.16, 48); ring.translate(0, tall - 1, 0); kit.add(ring, edge);
    if (dome) { const cap = new SphereGeometry(r * 1.66, 24, 4, 0, 6.2832, 0, Math.asin(1 / 1.66)); cap.translate(0, tall - Math.sqrt(1.66 * 1.66 - 1) * r, 0); kit.add(cap, 0xd6d9d8); }
    else { const cap = new CylinderGeometry(0.4, r + 0.1, 2.1, 48, 1, true); cap.translate(0, tall + 1.05, 0); kit.add(cap, new Color(paint).multiplyScalar(0.94).getHex()); }
    // The stair that winds up the side toward the course.
    const steps = 26; for (let i = 0; i < steps; i++) { const a = -2.4 + (i / steps) * 1.5, s = new BoxGeometry(1.6, 0.14, 1); s.rotateY(-a + Math.PI / 2); s.translate(Math.cos(a) * (r + 0.5), ((i + 0.5) / steps) * tall, Math.sin(a) * (r + 0.5)); kit.add(s, edge); }
  }
}

/** The steel poles that carry the high line along 129th Street: single tapering masts with three arms a side. Feet and tops by the lidar. */
const POLES: readonly (readonly [number, number, number])[] = [[601, 219, 35.6], [803, 248, 37], [1109, 254, 34], [1416, 259, 35.8], [1723, 264, 37], [2030, 269, 36]];
const ARMS = [[-3.4, -6], [-3.9, -11], [-3.4, -16]];
function pylons(kit: Kit, course: Course): void {
  const turn = (i: number) => { const a = POLES[Math.max(0, i - 1)], b = POLES[Math.min(POLES.length - 1, i + 1)]; return Math.atan2(b[1] - a[1], b[0] - a[0]); }, ends: Vector3[][] = [];
  POLES.forEach(([e, n, tall], i) => {
    const y = course.height(X(e), Z(n)) - 0.3, a = turn(i); kit.at(X(e), y, Z(n), a).pole(0, 0, 0, tall, 0.75, STEEL, 10, 0.28);
    const tips: Vector3[] = [new Vector3(0, tall, 0)];
    for (const [reach, down] of ARMS) for (const s of [-1, 1]) { const z = s * -reach; kit.box(-0.12, 0.12, tall + down, tall + down + 0.28, Math.min(0, z), Math.max(0, z), STEEL).pole(0, z, tall + down - 1.9, tall + down, 0.13, 0x5b4636, 6); tips.push(new Vector3(0, tall + down - 1.9, z)); }
    const m = kit.spot; ends.push(tips.map((t) => t.applyMatrix4(m)));
  });
  // Each wire hangs in a shallow curve of eight straight lengths.
  kit.at(0, 0, 0, 0);
  for (let i = 0; i + 1 < ends.length; i++) ends[i].forEach((a, k) => {
    const b = ends[i + 1][k], at = (t: number) => a.clone().lerp(b, t).setY(a.y + (b.y - a.y) * t - 4 * (k ? 5 : 3.4) * t * (1 - t));
    for (let s = 0; s < 8; s++) { const p = at(s / 8), q = at((s + 1) / 8), d = q.clone().sub(p), g = new BoxGeometry(d.length(), 0.045, 0.045); g.applyMatrix4(new Matrix4().compose(p.add(q).multiplyScalar(0.5), new Quaternion().setFromUnitVectors(new Vector3(1, 0, 0), d.normalize()), new Vector3(1, 1, 1))); kit.add(g, 0x3c4043); }
  });
}

/** The stage at Wolf Lake: a broad brick-red tent of a roof hung between four white masts. */
function pavilion(kit: Kit, course: Course): void {
  kit.at(-704, Math.max(0.6, course.height(-655, -457)), -457, 0.25);
  for (const x of [-13, 13]) for (const z of [-9, 9]) kit.pole(x, z, 0, 21, 0.38, 0xe6e6e2, 8, 0.24);
  kit.box(-13, 13, 0, 1.1, -9, 9, CONCRETE).gable(30, 23, 7, 14.5, 0.8, 0xa85a3c, 0xcfc6b8);
}
/** The footbridge over Calumet Avenue, between the earth ramps that the survey shows. */
function footbridge(kit: Kit, course: Course): void {
  const a = course.height(-618, -266), b = course.height(-562, -265), top = Math.max(a, b, 6.2); kit.at(-590, 0, -265.5, 0);
  kit.box(-28, 28, top - 1.3, top, -2.2, 2.2, CONCRETE); for (const z of [-2.2, 2.2]) kit.box(-28, 28, top, top + 1.1, z - 0.05, z + 0.05, 0x7d8a90); for (const x of [-16, 0, 16]) kit.box(x - 0.6, x + 0.6, -1, top - 1.2, -1.8, 1.8, CONCRETE);
}
/** Saint John the Baptist in Whiting, a mile off over the north lake: its bell tower stands clear of the trees behind the 1st green. */
function church(kit: Kit, course: Course): void {
  kit.at(10, course.height(10, -819), -1463, 0).box(-11, 11, 0, 14, 4, 52, 0xa8795c).within(0, 0, 28, Math.PI / 2, () => kit.gable(48, 22, 14, 23, 0.5, 0x6a5f58, 0xa8795c));
  kit.box(-4, 4, 0, 40, -4, 4, 0xc2a48c).box(-4.4, 4.4, 39.4, 40.4, -4.4, 4.4, PALE).box(-3.3, 3.3, 40, 48, -3.3, 3.3, 0xcdb7a2).box(-3.7, 3.7, 47.6, 48.6, -3.7, 3.7, PALE);
  kit.around(6.6, 6.6, (_, z) => kit.box(-1, 1, 41, 46.6, z - 0.02, z + 0.06, 0x2a2624)); kit.around(8, 8, (_, z) => kit.box(-0.9, 0.9, 27, 37, z - 0.02, z + 0.06, 0x4a3a30));
  kit.pole(0, 0, 48.6, 64, 3.3, VERDIGRIS, 8, 0.1).box(-0.08, 0.08, 64, 67, -0.08, 0.08, 0xd8c070).box(-0.7, 0.7, 65.6, 65.8, -0.08, 0.08, 0xd8c070);
}

/** The low white rail beside the cart path below the 1st tees. */
const RAIL: readonly Spot[] = [[-321.6, 260], [-314.2, 254.9], [-308.6, 258.7], [-302, 263.1], [-296.4, 268.9]];
function rail(kit: Kit, course: Course): void {
  for (let i = 1; i + 1 < RAIL.length; i++) {
    const [a, b] = [RAIL[i], RAIL[i + 1]], n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2.4);
    for (let k = 0; k < n; k++) {
      const at = (t: number): [number, number] => [a[0] + (b[0] - a[0]) * t + 2.2, a[1] + (b[1] - a[1]) * t - 2.2], [x, z] = at(k / n), [u, v] = at((k + 1) / n), y = course.height(x, z), w = course.height(u, v), l = Math.hypot(u - x, v - z);
      kit.at(x, y, z, 0).pole(0, 0, -0.1, 0.5, 0.05, 0xf2f1ec, 6);
      const g = new BoxGeometry(Math.hypot(l, w - y), 0.09, 0.05); g.rotateZ(Math.atan2(w - y, l)); g.rotateY(Math.atan2(-(v - z), u - x)); g.translate((u - x) / 2, (w - y) / 2 + 0.42, (v - z) / 2); kit.add(g, 0xf2f1ec);
    }
  }
}
/** A black post in a ring of stones beside the back tee of each hole, as by the 1st. */
function posts(kit: Kit, course: Course): void {
  const random = rng(2003);
  for (const h of course.data.holes) {
    const [tx, tz] = h.tees[0], t = { x: tx, z: tz }, g = h.line?.[0] ?? course.data.greens[h.green].outline[0], to = { x: g[0], z: g[1] }, l = Math.hypot(to.x - t.x, to.z - t.z), fx = (to.x - t.x) / l, fz = (to.z - t.z) / l;
    const spot = [5.5, 7, -5.5, -7, 4.2].map((s) => ({ x: t.x - fx * 1.5 - fz * s, z: t.z - fz * 1.5 + fx * s })).find((p) => /rough/.test(course.surface(p.x, p.z))); if (!spot) continue;
    kit.at(spot.x, course.height(spot.x, spot.z), spot.z, Math.atan2(-fx, -fz)).box(-0.07, 0.07, -0.2, 1.5, -0.07, 0.07, 0x17191a).box(-0.16, 0.16, 1.05, 1.42, 0.06, 0.1, 0x22382c);
    for (let i = 0; i < 9; i++) { const s = new DodecahedronGeometry(0.13 + random() * 0.09, 0); s.scale(1.2, 0.7, 1); s.translate(Math.cos(i * 0.7) * 0.42, 0.04, Math.sin(i * 0.7) * 0.42); kit.add(s, [0xb9b2a6, 0xa79f92, 0xcfc8ba][i % 3]); }
  }
}
/** Mute swans on the lake, two by the 1st green and two off the 4th. */
function swans(kit: Kit): void {
  for (const [x, z, turn] of [[-380, 14, 0.4], [-376.5, 11.5, 0.9], [-268, -96, 2.4], [-272, -99, 2.9]]) {
    kit.at(x, 0, z, turn); const body = new SphereGeometry(0.36, 12, 8); body.scale(1.75, 0.75, 0.9); body.translate(0, 0.16, 0); kit.add(body, 0xf4f3ee);
    const tail = new SphereGeometry(0.2, 8, 6); tail.scale(1.5, 0.7, 0.9); tail.rotateZ(-0.5); tail.translate(-0.6, 0.32, 0); kit.add(tail, 0xf4f3ee);
    for (let i = 0; i < 7; i++) { const s = new SphereGeometry(0.085 - i * 0.004, 8, 6); s.translate(0.5 + Math.sin(i * 0.55) * 0.13, 0.25 + i * 0.1, 0); kit.add(s, 0xf4f3ee); }
    const head = new SphereGeometry(0.09, 8, 6); head.scale(1.4, 0.9, 0.9); head.translate(0.56, 0.9, 0); kit.add(head, 0xf4f3ee); kit.box(0.66, 0.82, 0.85, 0.91, -0.03, 0.03, 0xd9772a);
  }
}

/** Broken limestone along the edge of the pond between the 15th and the 16th. */
function riprap(course: Course): Object3D {
  const pond = course.data.water.find((p) => p.level > 4), spots: Matrix4[] = [], random = rng(15), tints: Color[] = [], shades = ['#c9c5bb', '#b5b0a4', '#d6d2c8', '#a7a296'];
  for (let i = 0; pond && i < pond.outline.length; i++) {
    const [ax, az] = pond.outline[i], [bx, bz] = pond.outline[(i + 1) % pond.outline.length], l = Math.hypot(bx - ax, bz - az);
    for (let d = 0; d < l; d += 0.75) {
      const s = 0.32 + random() * 0.4, x = ax + ((bx - ax) * d) / l + (random() - 0.5) * 1.5, z = az + ((bz - az) * d) / l + (random() - 0.5) * 1.5;
      spots.push(new Matrix4().compose(new Vector3(x, Math.max(course.height(x, z), pond.level - 0.1) + s * 0.12, z), new Quaternion().setFromAxisAngle(new Vector3(0.3, 1, 0.2).normalize(), random() * 6.3), new Vector3(s * 1.25, s * 0.75, s))); tints.push(new Color(shades[(random() * 4) | 0]));
    }
  }
  const mesh = new InstancedMesh(new DodecahedronGeometry(0.62, 0), new MeshStandardMaterial({ roughness: 0.95, flatShading: true }), Math.max(1, spots.length));
  mesh.count = spots.length; spots.forEach((m, i) => { mesh.setMatrixAt(i, m); mesh.setColorAt(i, tints[i]); }); mesh.receiveShadow = true; mesh.computeBoundingSphere(); return mesh;
}

/** The refinery at Whiting, two to four kilometres east and north-east: stacks, columns and a flare stack or two over the roofs. Placed by eye. */
function refinery(course: Course): Object3D {
  const random = rng(1889), stack = new CylinderGeometry(0.62, 1, 1, 10).translate(0, 0.5, 0), list: [number, number, number, number, Color][] = [], base = course.height(700, -400) - 1;
  for (let i = 0; i < 44; i++) {
    const x = 1950 + random() * 1700, z = -1750 + random() * 1700, tall = i < 11 ? 62 + random() * 38 : 22 + random() * 26;
    list.push([x, z, tall, i < 11 ? 2.6 + random() * 1.6 : 2.2 + random() * 3.2, new Color(i < 11 ? (i % 3 ? 0xb9b6b0 : 0xa8745e) : 0xa9adab)]);
  }
  const mesh = new InstancedMesh(stack, new MeshStandardMaterial({ roughness: 0.85 }), list.length);
  list.forEach(([x, z, tall, r, c], i) => { mesh.setMatrixAt(i, new Matrix4().compose(new Vector3(x, base, z), new Quaternion(), new Vector3(r, tall, r))); mesh.setColorAt(i, c); });
  mesh.computeBoundingSphere(); return mesh;
}

/** The towers of Chicago that stand over the lakefront: latitude, longitude, height and width in metres. */
const TOWERS: readonly (readonly [number, number, number, number])[] = [
  [41.8789, -87.6359, 442, 58], [41.8889, -87.6264, 357, 45], [41.8853, -87.6215, 346, 58], [41.8988, -87.623, 344, 52], [41.887, -87.6175, 363, 42], [41.8805, -87.6342, 307, 46], [41.885, -87.6229, 303, 34],
  [41.8776, -87.6355, 293, 42], [41.8666, -87.6235, 273, 34], [41.8998, -87.6247, 265, 40], [41.8979, -87.6228, 262, 38], [41.8817, -87.6302, 259, 52], [41.8968, -87.6251, 257, 30], [41.8849, -87.6184, 250, 44], [41.867, -87.6205, 221, 40],
  [41.8779, -87.6258, 183, 52], [41.8921, -87.6119, 196, 44], [41.8731, -87.6268, 176, 46], [41.8826, -87.6247, 178, 48], [41.8713, -87.6262, 150, 60], [41.8905, -87.6178, 205, 42], [41.8837, -87.6333, 222, 48], [41.8619, -87.6217, 150, 46], [41.8935, -87.6205, 190, 40],
];
/** Twenty-six kilometres of air, mixed in here instead of by the fog, which would hide the towers even on a clear day. */
const AIR = new Color(0x9db0c6);
function chicago(): Object3D {
  const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new MeshStandardMaterial({ roughness: 0.9, fog: false }), TOWERS.length + 2); (mesh.material as MeshStandardMaterial).userData.far = true;
  const m = new Matrix4(), q = new Quaternion().setFromAxisAngle(UP, 0.03), c = new Color(), spot = (lat: number, lon: number) => [(lon + 87.5015) * 83130, -(lat - 41.6668) * 111070];
  TOWERS.forEach(([lat, lon, tall, wide], i) => {
    // The ground there lies some forty metres below the level line, by the curve of the earth.
    const [x, z] = spot(lat, lon); mesh.setMatrixAt(i, m.compose(new Vector3(x, -75, z), q, new Vector3(wide, tall + 33, wide))); mesh.setColorAt(i, c.set(i % 3 === 0 ? 0x5f6a76 : i % 3 === 1 ? 0x8d949a : 0x7b838c).lerp(AIR, 0.62).multiplyScalar(0.85));
  });
  // The two masts on the tallest.
  const [x, z] = spot(41.8789, -87.6359); for (const s of [0, 1]) { mesh.setMatrixAt(TOWERS.length + s, m.compose(new Vector3(x - 14 + s * 28, 395, z), q, new Vector3(5, 85, 5))); mesh.setColorAt(TOWERS.length + s, c.set(0xb4bac0).lerp(AIR, 0.6)); }
  mesh.computeBoundingSphere(); return mesh;
}
