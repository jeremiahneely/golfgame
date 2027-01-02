import { BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, Group, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, SRGBColorSpace, TextureLoader, Vector3, type Material, type Object3D } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Course } from '../course/course';
import { boulder, createCascades, type Fall } from '../render/cascade';
import { rng } from '../physics/types';
import { Scatter } from '../render/scatter';
import { Kit } from './kit';
import { along, oblong, prism, ring, table, windows, type Spot } from './plan';
import THINGS from './planting/shadow-creek-things.json';
import PLANTING from './planting/shadow-creek.json';

/**
 * Shadow Creek's scenery, by day and under lights: the creeks' falls and red stones, the ledges round the 17th and 18th ponds, the fieldstone bridge, log-edged
 * paths to the tees, pampas and bunch grass, the two willows, the red telephone boxes, the gatehouse and the white clubhouse. Drawn from photographs over the
 * survey; what is placed by rule and what is guessed is listed in tools/courses/shadow-creek.md. The models are built by tools/bake-shadow-creek.py.
 */
export function build(course: Course): Object3D {
  const group = new Group(), paint = new MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }), grass = new MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), random = rng(1989);
  const set = (name: Thing, spots: Matrix4[], material: Material = paint, tints?: Color[]) => instanced(group, unpack(name), material, spots, tints);

  const falls = PLANTING.falls.map(([x, z, dx, dz, top, drop]): Fall => { const l = 1 + drop * 0.45; return { from: [x - dx * l, z - dz * l], to: [x + dx * l, z + dz * l], top, foot: top - drop, width: drop > 1 ? 3.6 : 2.3, silky: true }; });
  for (const [ax, az, bx, bz, top, drop, width] of PLANTING.strands) falls.push({ from: [ax, az], to: [bx, bz], top, foot: top - drop, width: width * 1.35, silky: true });
  group.add(createCascades(course, falls, [{ x: 473.4, z: 209.8, level: -11.3, tall: 0.9, wide: 2.6 }]));
  // The wall of wet, dark rock behind the 17th's falls: squarish blocks in courses, each its own shade.
  const wet = new MeshStandardMaterial({ roughness: 0.55, flatShading: true }), darks = ['#665648', '#75624f', '#56493f', '#806b57'];
  instanced(group, blocky(), wet, PLANTING.cliff.map(([x, y, z, w, h, d, turn]) => new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(UP, turn), new Vector3(w, h, d))), PLANTING.cliff.map(() => new Color(darks[(random() * 4) | 0]).multiplyScalar(0.8 + random() * 0.4)));
  // Desert stone, tan to rose, half sunk in the banks and the beds of the creeks.
  const stone = new MeshStandardMaterial({ roughness: 0.95, flatShading: true }), hues = ['#b9a08c', '#b08d7a', '#a8917f', '#9c8375', '#c0ab98', '#a67f6c'];
  group.add(new Scatter([[boulder(1), 45], [boulder(0), 0]], stone, PLANTING.stones.map(([x, z, y, size, turn]) => new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(new Vector3(0.25, 1, 0.1).normalize(), turn), new Vector3(size * 0.72, size * 0.5, size * 0.6))), PLANTING.stones.map(() => new Color(hues[(random() * 6) | 0]).multiplyScalar(0.7 + random() * 0.4)), false));
  set('ledge', PLANTING.ledges.map(([x, z, y, turn, tall]) => place(x, y - 0.1, z, turn, 1, Math.min(1.5, (tall + 0.25) / 1.1))));
  for (const plumes of [0, 1]) {
    const own = PLANTING.clumps.filter((c) => c[4] === plumes), full = unpack(plumes ? 'pampas' : 'tuft');
    group.add(new Scatter([[upright(full), 40], [upright(thinned(full, 2)), 70], [upright(thinned(full, 3)), 140], [upright(thinned(full, 8)), 0]], grass, own.map(([x, z, , size]) => place(x, course.height(x, z) - 0.05, z, random() * 6.28, size)), own.map(() => new Color().setScalar(0.6 + random() * 0.28)), false));
  }
  set('telephone', PLANTING.telephones.map(([x, z, turn]) => place(x, course.height(x, z), z, turn, 1)));
  if (course.data.look?.night) set('light_tower', course.data.lights!.map(([x, z, h, ax_, az_]) => place(x, course.height(x, z) - 0.1, z, Math.atan2(ax_ - x, az_ - z), 1, h / 13)));
  logs(group, course); willows(group, course);
  const kit = new Kit(), { line: [[ax, az], [bx, bz]], top, water } = PLANTING.bridge;
  // One broad arch of fieldstone under the drive, 20 m of wall with a low parapet. The drive itself is the course's own deck.
  kit.at((ax + bx) / 2, top - 0.36, (az + bz) / 2, Math.atan2(az - bz, bx - ax)).bridge(21, 9.9, 0.3, top - 0.3 - water, 1, 0.75, 0x8d8a84, 0, new Color(2.3, 2.05, 1.9));
  const [gx, gz, face] = PLANTING.gate; gatehouse(kit.at(gx, course.height(gx, gz), gz, face));
  clubhouse(kit); group.add(kit.build());
  return group;
}

const UP = new Vector3(0, 1, 0);
const place = (x: number, y: number, z: number, turn: number, size: number, tall = size): Matrix4 => new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(UP, turn), new Vector3(size, tall, size));

type Thing = keyof typeof THINGS;
/** A model from its packed form: corners in centimetres, then three corners and a colour for each face. */
function unpack(name: Thing): BufferGeometry {
  const t = THINGS[name], bytes = Uint8Array.from(atob(t.data), (c) => c.charCodeAt(0)), view = new DataView(bytes.buffer), pos = new Float32Array(t.triangles * 9), rgb = new Float32Array(t.triangles * 9), palette = t.palette.map((c) => new Color('#' + c));
  for (let i = 0; i < t.triangles; i++) {
    const o = t.corners * 6 + i * 8, c = palette[view.getUint16(o + 6, true)];
    for (let j = 0; j < 3; j++) { const p = view.getUint16(o + j * 2, true) * 6; for (let k = 0; k < 3; k++) pos[i * 9 + j * 3 + k] = view.getInt16(p + k * 2, true) / 100; rgb.set([c.r, c.g, c.b], i * 9 + j * 3); }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('color', new BufferAttribute(rgb, 3)); g.computeVertexNormals(); return g;
}

/** Every blade with a back of its own, both lit from above as thin grass is. */
function upright(g: BufferGeometry): BufferGeometry {
  const back = g.clone(), p = back.getAttribute('position'); for (let i = 0; i < p.count; i += 3) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); p.setXYZ(i, p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1)); p.setXYZ(i + 1, x, y, z); }
  const both = mergeGeometries([g, back]), n = both.getAttribute('normal'); for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0); return both;
}

/** A clump of grass with one blade in `every`, each wider by as much, for further off. Its corners come blade by blade, from the foot up, and then plume by plume, of which more are kept, because they are what shows from afar. */
export function thinned(g: BufferGeometry, every: number): BufferGeometry {
  const p = g.getAttribute('position'), c = g.getAttribute('color'), n = p.count, low = (i: number) => Math.min(p.getY(i), p.getY(i + 1), p.getY(i + 2)) < 0.02, starts: number[] = []; for (let i = 0; i < n; i += 3) if (low(i) && (!i || !low(i - 3))) starts.push(i);
  const pos: number[] = [], rgb: number[] = []; let blades = 0, plumes = 0;
  starts.forEach((from, k) => {
    const to = starts[k + 1] ?? n; let top = 0; for (let i = from; i < to; i++) top = Math.max(top, p.getY(i)); const plume = top > 1.45; if (plume ? plumes++ % (every > 4 ? 2 : 1) : blades++ % every) return;
    const ax = p.getX(from), az = p.getZ(from), dx = p.getX(from + 1) - ax, dz = p.getZ(from + 1) - az, l = Math.hypot(dx, dz) || 1, mx = ax + dx / 2, mz = az + dz / 2, wider = plume ? 0 : Math.min(every, 6) - 1;
    for (let i = from; i < to; i++) { const x = p.getX(i), z = p.getZ(i), off = (((x - mx) * dx + (z - mz) * dz) / l / l) * wider; pos.push(x + dx * off, p.getY(i), z + dz * off); rgb.push(c.getX(i), c.getY(i), c.getZ(i)); }
  });
  const out = new BufferGeometry(); out.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); out.setAttribute('color', new BufferAttribute(new Float32Array(rgb), 3)); out.computeVertexNormals(); return out;
}

/** Copies of a model in squares of land, so that those out of sight cost nothing. */
function instanced(group: Group, geometry: BufferGeometry, material: Material, spots: Matrix4[], tints?: Color[], shade = true): void {
  const tiles = new Map<string, number[]>();
  spots.forEach((m, i) => { const key = `${Math.floor(m.elements[12] / 400)},${Math.floor(m.elements[14] / 400)}`, l = tiles.get(key); if (l) l.push(i); else tiles.set(key, [i]); });
  for (const list of tiles.values()) {
    const mesh = new InstancedMesh(geometry, material, list.length); list.forEach((i, j) => { mesh.setMatrixAt(j, spots[i]); if (tints) mesh.setColorAt(j, tints[i]); });
    mesh.castShadow = shade; mesh.receiveShadow = true; mesh.computeBoundingSphere(); group.add(mesh);
  }
}

/** A boulder pushed out toward a box, with the cracks and ledges of layered rock. */
function blocky(): BufferGeometry {
  const g = boulder(3), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) { const v = [p.getX(i), p.getY(i), p.getZ(i)], m = Math.max(...v.map(Math.abs)) || 1, k = 0.55 + 0.45 * (Math.hypot(...v) / m), y = v[1] * k, step = 1 + 0.07 * Math.sign(Math.sin(y * 11 + v[0])); p.setXYZ(i, v[0] * k * step, y, v[2] * k * step); }
  g.computeVertexNormals(); return g;
}

/** Peeled logs laid end to end along both sides of the gravel to each tee. */
function logs(group: Group, course: Course): void {
  const random = rng(77), g = new CylinderGeometry(0.13, 0.14, 1, 9, 1).rotateZ(Math.PI / 2), spots: Matrix4[] = [], tints: Color[] = [], x1 = new Vector3(1, 0, 0), dir = new Vector3();
  for (const [[ax, az], [bx, bz]] of PLANTING.logs) {
    const l = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / l, dz = (bz - az) / l;
    for (const side of [-0.95, 0.95]) for (let s = 0; s < l - 0.5;) {
      const w = Math.min(1.5 + random() * 1.6, l - s), at = (t: number) => { const x = ax + dx * t - dz * side, z = az + dz * t + dx * side; return new Vector3(x, course.height(x, z) + 0.07, z); }, p = at(s), q = at(s + w - 0.04);
      dir.subVectors(q, p); const k = 0.85 + random() * 0.35; spots.push(new Matrix4().compose(p.add(q).multiplyScalar(0.5), new Quaternion().setFromUnitVectors(x1, dir.clone().normalize()), new Vector3(dir.length(), k, k)));
      tints.push(new Color(['#7c4630', '#6b3b28', '#8d5538'][(random() * 3) | 0])); s += w;
    }
  }
  instanced(group, g, new MeshStandardMaterial({ roughness: 0.95 }), spots, tints);
}

/** The weeping willows at the bend of the 4th and beside the 18th's falls: a trunk, arching limbs, and curtains of hanging strands. */
function willows(group: Group, course: Course): void {
  const random = rng(4), bark: BufferGeometry[] = [], leaves: BufferGeometry[] = [], limb = (a: Vector3, b: Vector3, r0: number, r1: number) => {
    const d = new Vector3().subVectors(b, a), g = new CylinderGeometry(r1, r0, d.length(), 7); g.applyMatrix4(new Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new Quaternion().setFromUnitVectors(UP, d.normalize()), new Vector3(1, 1, 1))); bark.push(g);
  };
  const pos: number[] = [], uv: number[] = [], normal: number[] = [], rgb: number[] = [], tint = new Color();
  const fork = new Vector3(0, 2.6, 0); limb(new Vector3(0, -0.4, 0), fork, 0.5, 0.36);
  for (let i = 0; i < 9; i++) { const a = i * 0.698 + random() * 0.4, r = 1.6 + random() * 1.8, knee = new Vector3(Math.cos(a) * r * 0.55, 5.4 + random(), Math.sin(a) * r * 0.55), tip = new Vector3(Math.cos(a) * r * 1.5, 7.6 + random() * 1.2, Math.sin(a) * r * 1.5); limb(fork, knee, 0.2, 0.12); limb(knee, tip, 0.12, 0.04); }
  for (let i = 0; i < 300; i++) {  // a strand hangs from somewhere on the dome, outside ones longest
    const a = random() * 6.283, s = Math.sqrt(random()), r = 0.5 + s * 4.3, top = 9.6 - s * s * 2.6 + random() * 0.5, long = (1.8 + s * 4.4) * (0.55 + random() * 0.6), low = Math.max(0.7, top - long), face = a + 1.571 + (random() - 0.5) * 1.6, w = 0.55 + random() * 0.45, cx = Math.cos(a) * r, cz = Math.sin(a) * r, out = 1.08;
    const ux = Math.cos(face) * w, uz = Math.sin(face) * w, u0 = 0.57 + random() * 0.14, u1 = u0 + 0.2, v0 = 0.04, v1 = 0.37, p = [[cx - ux, top, cz - uz, u0, v1], [cx + ux, top, cz + uz, u1, v1], [cx * out + ux, low, cz * out + uz, u1, v0], [cx * out - ux, low, cz * out - uz, u0, v0]];
    tint.set(random() < 0.3 ? '#e3dc5a' : '#b5cf5c').multiplyScalar(3 + random() * 1.6 - (1 - s) * 1.2);
    for (const k of [0, 2, 1, 0, 3, 2]) { pos.push(p[k][0], p[k][1], p[k][2]); uv.push(p[k][3], p[k][4]); const n = new Vector3(Math.cos(a) * s, 0.75, Math.sin(a) * s).normalize(); normal.push(n.x, n.y, n.z); rgb.push(tint.r, tint.g, tint.b); }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(rgb), 3)); leaves.push(g);
  const map = new TextureLoader().load(`${import.meta.env.BASE_URL}assets/leaf-moss.webp`); map.colorSpace = SRGBColorSpace; map.anisotropy = 4;
  const spots = PLANTING.willows.map(([x, z, size], i) => place(x, course.height(x, z), z, i * 2, size));
  instanced(group, mergeGeometries(bark), new MeshStandardMaterial({ color: '#5b4c3d', roughness: 0.95 }), spots);
  instanced(group, g, new MeshStandardMaterial({ map, vertexColors: true, roughness: 0.9, side: DoubleSide, alphaTest: 0.3 }), spots);
}

const WALL = 0xf3f2ec, GREEN = 0x0e7a58, SLATE = 0xbdbab0, FLOOR = -2.75, EAVE = 3.05;

/** The long low clubhouse: white boards, green awnings and shutters, and pale hipped roofs with dormers. Its plan is from the air, its faces from three photographs. */
function clubhouse(kit: Kit): void {
  kit.at(0, FLOOR, 0, 0); kit.shutter = GREEN;
  const MAIN = oblong(80.5, 98, -17, 39), NORTH = oblong(61, 82, -17, -4.5), SOUTH = oblong(67.5, 90, 30.5, 46);
  for (const o of [MAIN, NORTH, SOUTH]) { prism(kit, o, -1.6, 0.25, 0xa9a59b); prism(kit, o, 0.25, EAVE, WALL); }
  hip(kit, 89.2, 11, 18.9, 57.6, EAVE, 8.3); hip(kit, 73.6, -10.75, 26.8, 13.9, EAVE, 7.4); hip(kit, 79.5, 38.25, 25.4, 16.9, EAVE, 7.5);
  // West front, round the drive: windows between green shutters under one long awning, broken by the porch.
  for (const [a, b] of [[[80.5, -4.3], [80.5, 5.2]], [[80.5, 15], [80.5, 30.3]], [[67.5, 31], [67.5, 45.6]], [[61, -16.6], [61, -4.8]]] as [Spot, Spot][]) front(kit, a, b);
  front(kit, [61.4, -4.5], [80.3, -4.5]); front(kit, [80.3, 30.5], [67.8, 30.5], false); front(kit, [67.9, 46], [89.6, 46]); front(kit, [97.8, -17], [61.3, -17], false);
  // East face, over the lawn: the dining room's bay, the awning and a white balustrade.
  front(kit, [98, 28.6], [98, 14.5]); front(kit, [98, 3.5], [98, -16.6]);
  prism(kit, ring(98.6, 9, 5.2), -1.8, EAVE, WALL); cone(kit, 98.6, 9, 5.9, EAVE, 5.9);
  const bay = ring(98.6, 9, 5.2); for (const i of [6, 7, 0, 1]) { const a = bay[i], b = bay[(i + 1) % 8]; along(kit, b, a, (l) => { kit.window(0, 0.75, 0, l * 0.74, 1.9, false, [3, 2]); awning(kit, l + 0.5); }); }
  rail(kit, [101.2, -16.5], [101.2, 2.4]); rail(kit, [101.2, 15.6], [101.2, 28.5]);
  // The terrace's broad green canopy round the south-east corner, on white posts.
  for (const [x0, x1, z0, z1] of [[98, 105, 29, 43.5], [90, 98, 39, 43.5]]) { kit.box(x0, x1, 2.75, 2.95, z0, z1, GREEN).box(x0, x1, -0.3, 0.16, z0, z1, 0xb9b0a0).box(x0, x1, -1.8, -0.3, z0 + 0.1, z1 - 0.1, 0xa9a59b); }
  for (const [x, z] of [[104.8, 29.2], [104.8, 33.9], [104.8, 38.6], [104.8, 43.3], [99.9, 43.3], [95, 43.3], [90.2, 43.3]]) kit.box(x - 0.1, x + 0.1, 0, 2.8, z - 0.1, z + 0.1, WALL);
  front(kit, [90.3, 39], [97.8, 39], false); front(kit, [90, 45.8], [90, 39.2], false);
  kit.within(0, 0.16, 0, 0, () => { for (const [x, z] of [[93.2, 41.6], [97.4, 41.5], [102.2, 40.6]]) table(kit, x, z, GREEN); });
  rail(kit, [104.8, 29.2], [104.8, 31.8]); rail(kit, [104.8, 36.4], [104.8, 43.3]); rail(kit, [90.2, 43.3], [104.8, 43.3]);
  // The porch: a many-sided roof on square piers, and the double doors.
  prism(kit, ring(79.2, 10, 5.3), EAVE - 0.55, EAVE + 0.02, WALL); cone(kit, 79.2, 10, 6, EAVE, 6.1);
  kit.box(74, 80.5, -0.3, 0.06, 5.2, 14.8, 0xb5ab9a).box(74, 80.5, -1.8, -0.3, 5.3, 14.7, 0xa9a59b);
  for (const z of [6.9, 8.6, 11.4, 13.1]) kit.box(74.3, 75.1, 0, EAVE - 0.5, z - 0.4, z + 0.4, WALL);
  along(kit, [80.5, 6], [80.5, 14], () => { for (const x of [-0.8, 0.8]) kit.box(x - 0.72, x + 0.72, 0.05, 2.35, 0, 0.07, 0xfbfaf4).box(x - 0.45, x + 0.45, 0.9, 2.05, 0.05, 0.09, 0x18212a, 'glass'); kit.window(-3, 0.6, 0, 1, 1.7).window(3, 0.6, 0, 1, 1.7); });
  along(kit, [73.9, 6.5], [73.9, 13.5], (l) => awning(kit, l));
  // Dormers, five along the front and two over each wing.
  for (const z of [-0.5, 3.4, 17.5, 22.2, 26.9]) dormer(kit, 83.4, 4.75, z, -Math.PI / 2); for (const z of [-9, -2, 20, 26]) dormer(kit, 95.2, 4.75, z, Math.PI / 2);
  for (const x of [68, 75]) dormer(kit, x, 4.8, -7.1, 0); for (const x of [74, 81]) dormer(kit, x, 4.8, 42.9, 0);
  kit.box(91.9, 94.3, 5, 9.6, 11.3, 12.9, 0x8f5443, 'brick').box(91.75, 94.45, 9.6, 9.85, 11.15, 13.05, 0x7b4536);
  // The starter's hut at the edge of the lawn, green band and all.
  prism(kit, oblong(112.5, 119.5, 27, 31), -0.6 + HUT, 2.5 + HUT, WALL); kit.box(112.1, 119.9, 2.5 + HUT, 3.1 + HUT, 26.6, 31.4, GREEN); along(kit, [119.5, 31], [119.5, 27], () => kit.window(0, 1 + HUT, 0, 2.2, 1.2, false));
}
/** The guard's white booth by the drive, under a broad hipped roof with a green band. */
function gatehouse(kit: Kit): void {
  kit.box(-1.7, 1.7, -0.6, 3.1, -1.6, 1.6, WALL).window(0, 1.05, 1.6, 2, 1.35, false).box(-2.6, 2.6, -0.6, 0.12, -2.5, 2.5, 0xb5ab9a); for (const s of [-1, 1]) kit.within(0, 0, 0, (s * Math.PI) / 2, () => kit.window(0, 1.05, 1.7, 1.5, 1.35, false));
  for (const x of [-2.35, 2.35]) for (const z of [-2.25, 2.25]) kit.box(x - 0.2, x + 0.2, 0, 3.1, z - 0.2, z + 0.2, WALL);
  kit.box(-2.9, 2.9, 3.1, 3.6, -2.8, 2.8, GREEN).box(-2.95, 2.95, 3.6, 3.95, -2.85, 2.85, WALL); hip(kit, 0, 0, 6.3, 6.1, 3.98, 5.9);
}
/** The hut's floor beside the clubhouse's. */
const HUT = PLANTING.hut - FLOOR;

/** A wall's windows with shutters, its awning and the clipped hedge under it. */
function front(kit: Kit, a: Spot, b: Spot, shade = true): void {
  windows(kit, a, b, 0.7, 1.55, 1.15, 1.75, true); along(kit, a, b, (l) => { if (shade) awning(kit, l); kit.box(-l / 2 + 0.3, l / 2 - 0.3, -0.5, 0.5, 0.25, 0.95, 0x2f5a2a); });
}
/** A sloped green awning over the wall in hand, with a straight valance. */
function awning(kit: Kit, l: number): void {
  const h = l / 2, t = EAVE - 0.08, y = EAVE - 0.62, o = 1.35;
  kit.faces([[[-h, y, o], [h, y, o], [h, t, 0.03], [-h, t, 0.03]], [[-h, y - 0.24, o], [h, y - 0.24, o], [h, y, o], [-h, y, o]], [[h, y - 0.24, o], [h, y - 0.24, 0.03], [h, t, 0.03], [h, y, o]], [[-h, y - 0.24, 0.03], [-h, y - 0.24, o], [-h, y, o], [-h, t, 0.03]], [[h, y, o], [-h, y, o], [-h, t, 0.03], [h, t, 0.03]].map(([x, v, z]) => [x, v - 0.02, z])], GREEN);
}
/** A white balustrade on posts. */
function rail(kit: Kit, a: Spot, b: Spot): void {
  along(kit, a, b, (l) => {
    kit.box(-l / 2, l / 2, 0.92, 1, -0.05, 0.05, WALL).box(-l / 2, l / 2, 0.14, 0.2, -0.04, 0.04, WALL); const n = Math.round(l / 0.24), posts = Math.max(1, Math.round(l / 2.4));
    for (let i = 1; i < n; i++) { const x = -l / 2 + (l * i) / n; kit.box(x - 0.02, x + 0.02, 0.2, 0.92, -0.02, 0.02, WALL); }
    for (let i = 0; i <= posts; i++) { const x = -l / 2 + (l * i) / posts; kit.box(x - 0.07, x + 0.07, -1.5, 1.08, -0.07, 0.07, WALL); }
  });
}
/** A hipped roof of pale shingles over a `w` by `d` plan, its ridge along the longer side. */
function hip(kit: Kit, x: number, z: number, w: number, d: number, y0: number, y1: number): void {
  const a = w / 2, b = d / 2, p = Math.max(0.01, a - Math.min(a, b) * 1.05), q = Math.max(0.01, b - Math.min(a, b) * 1.05), f = (l: number[][]) => l.map(([u, y, v]) => [x + u, y, z + v]);
  kit.clad([[[-a, y0, b], [a, y0, b], [p, y1, q], [-p, y1, q]], [[a, y0, b], [a, y0, -b], [p, y1, -q], [p, y1, q]], [[a, y0, -b], [-a, y0, -b], [-p, y1, -q], [p, y1, -q]], [[-a, y0, -b], [-a, y0, b], [-p, y1, q], [-p, y1, -q]]].map(f), SLATE, 'shingle');
  kit.box(x - a, x + a, y0 - 0.16, y0 + 0.01, z - b, z + b, WALL);
}
/** A many-sided roof coming to a point. */
function cone(kit: Kit, x: number, z: number, r: number, y0: number, y1: number): void {
  const o = ring(x, z, r); kit.clad(o.map((p, i) => { const q = o[(i + 1) % 8]; return [[q[0], y0, q[1]], [p[0], y0, p[1]], [x, y1, z]]; }), SLATE, 'shingle'); prism(kit, o, y0 - 0.12, y0 + 0.005, WALL);
}
/** A little white gable with one window, standing out of a roof. */
function dormer(kit: Kit, x: number, y: number, z: number, turn: number): void {
  kit.within(x, y, z, turn, () => { kit.box(-0.85, 0.85, -0.5, 1.45, -3, 0, WALL).window(0, 0.05, 0, 0.8, 1.15, true, [2, 2]); kit.within(0, 0, -1.5, Math.PI / 2, () => kit.gable(3, 1.7, 1.45, 2.3, 0.18, SLATE, WALL)); });
}
