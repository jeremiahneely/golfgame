import { Color, CylinderGeometry, Group, IcosahedronGeometry, Mesh, MeshBasicMaterial, type BufferGeometry, BufferAttribute } from 'three';
import type { Course } from '../course/course';
import { Kit, WHITE } from './kit';
import { seaWall } from './pebble-beach';
import { inset, prism, type Spot } from './plan';
import PLAN from './planting/fantasy-links.json';
import { hotel as slieveDonard } from './royal-county-down';
import { clubhouse, hotel as oldCourseHotel, rubble, type At, type Front } from './st-andrews';

const HARL = 0xeeebe2, SLATE = 0x34383d, FRAME = 0x23282c, STONE = 0x8d8576, OCHRE = 0xc79a45, IRON = 0x2b3032, POST = 0x8a8171;

/**
 * The landmarks that belong to the holes, brought along with them: the Royal and Ancient's clubhouse, which is home here, the Old Course Hotel
 * and its sheds, Carnoustie's hotel with its clock, the lighthouse on the ruins of Turnberry Castle with Ailsa Craig behind it, the Slieve Donard on an
 * isle past the 6th, the sea wall of Pebble Beach, the walls of the 2nd, 16th and 17th, and the fence of Hogan's Alley.
 * tools/courses/fantasy-links.py works out where each one goes; the lighthouse, Carnoustie's hotel and the ruins follow plans and photographs, not surveys.
 */
export function build(course: Course): Group {
  const kit = new Kit(), group = new Group(), fife = carried(PLAN.fife), down = carried(PLAN.down);
  const front = (at: At): Front => (p, q, floor = null) => {
    const [ax, az] = at(...p), [bx, bz] = at(...q);
    kit.at((ax + bx) / 2, floor ?? Math.max(course.height(ax, az), course.height(bx, bz)), (az + bz) / 2, Math.atan2(az - bz, bx - ax)); return Math.hypot(bx - ax, bz - az);
  };
  const [cx, cz, turn] = PLAN.club, a = (turn * Math.PI) / 180;
  clubhouse(kit, () => { const x = cx + Math.sin(a) * 11.2, z = cz + Math.cos(a) * 11.2; kit.at(x, course.height(x, z), z, a); return 32.7; });
  group.add(oldCourseHotel(kit, front(fife)));
  for (const b of course.data.buildings) if (b.kind === 'wall' && !PLAN.walls.some((w) => w.outline[0][0] === b.outline[0][0])) rubble(kit, course, b.outline);
  for (const w of PLAN.walls) rubble(kit, course, w.outline, w.high);
  slieveDonard(kit, course, down); carnoustie(kit, course); lighthouse(kit, course); fence(kit, course); seaWall(kit, course);
  group.add(kit.build(), ailsaCraig(course)); group.userData.painted = 1300;
  return group;
}

/** Turns metres on another course's grid into this frame. */
function carried([a, b, c, d, e, f]: number[]): At { return (u, v) => [a * u + b * v + c, d * u + e * v + f]; }
const lowest = (course: Course, spots: readonly (readonly number[])[]): number => Math.min(...spots.map(([x, z]) => course.height(x, z)));

/** The Carnoustie Golf Hotel behind the 13th green: a long white front of five gables under steep slate, with the clock that drives are aimed at. */
function carnoustie(kit: Kit, course: Course): void {
  const plan = PLAN.hotel as unknown as Spot[], [q, p] = [plan[5], plan[0]], w = Math.hypot(q[0] - p[0], q[1] - p[1]), L = w / 2, D = 17, EAVE = 9.6, RIDGE = 17.2, floor = Math.max(course.height(p[0], p[1]), course.height(q[0], q[1])) + 0.2;
  kit.at((p[0] + q[0]) / 2, floor, (p[1] + q[1]) / 2, Math.atan2(p[1] - q[1], q[0] - p[0]));
  const glass = (x: number, y: number, z: number, wide: number, high: number, bars: [number, number] = [2, 2]) => kit.box(x - wide / 2 - 0.1, x + wide / 2 + 0.1, y - 0.1, y + high + 0.1, z - 0.03, z + 0.05, FRAME).window(x, y, z + 0.03, wide, high, false, bars);
  kit.within(0, 0, -D / 2, 0, () => {
    const F = D / 2, X0 = -L + 14;
    // A low wing with a great roof at one end, then the long block.
    kit.box(-L, X0, -4, 4.4, -F + 1, F - 1, HARL).box(-L - 0.3, X0, 0, 0.7, F - 1.05, F - 0.75, STONE); kit.within((X0 - L) / 2, 0, 0, 0, () => kit.gable(X0 + L, D - 2, 4.4, 13.6, 0.35, SLATE, HARL)); for (let i = 0; i < 4; i++) glass(-L + 2 + i * 3.3, 0.5, F - 1, 2.6, 3, [3, 1]);
    kit.box(X0, L, -4, EAVE, -F, F, HARL).box(X0 - 0.1, L + 0.1, -4, 0.45, -F - 0.12, F + 0.12, STONE);
    kit.within((X0 + L) / 2, 0, 0, 0, () => kit.gable(L - X0, D, EAVE, RIDGE, 0.4, SLATE, HARL));
    const gables = 5, bay = (L - X0) / gables, clock = 3;
    for (const side of [1, -1]) kit.within(0, 0, 0, side > 0 ? 0 : Math.PI, () => {
      const flip = side > 0 ? 1 : -1, x0 = side > 0 ? X0 : -L;
      for (let i = 0; i < gables; i++) {
        const x = x0 + bay * (i + 0.5), g = 3.5;
        kit.box(x - g, x + g, -2, EAVE + 0.6, F - 0.5, F + 1.3, HARL).within(x, 0, F - 1.6, Math.PI / 2, () => kit.gable(5.8, g * 2, EAVE + 0.6, EAVE + 5, 0.3, SLATE, HARL));
        for (let s = 0; s < 3; s++) for (const u of [-1.55, 1.55]) {
          const y = 0.5 + s * 3.25; glass(x + u, y, F + 1.3, 1.7, s ? 2.1 : 2.5, [2, s ? 2 : 1]);
          if (s) kit.box(x + u - 1.15, x + u + 1.15, y - 0.2, y - 0.08, F + 1.3, F + 2.2, 0xd9d6cc).box(x + u - 1.15, x + u + 1.15, y + 0.82, y + 0.9, F + 2.12, F + 2.2, IRON).box(x + u - 1.15, x + u + 1.15, y + 0.4, y + 0.44, F + 2.14, F + 2.18, IRON);
        }
        glass(x, EAVE + 1, F + 1.3, 1.5, 1.7, [2, 2]);
        // Between the gables: three plain windows a floor, and a long dormer in the slates.
        for (const u of [-1, 1]) { const cx = x + (u * (bay + g * 2)) / 4, wide = (bay / 2 - g) * 0.72; for (let s = 0; s < 3; s++) glass(cx, 0.6 + s * 3.25, F, Math.min(1.7, wide), s ? 1.8 : 2.4, [2, s ? 2 : 1]); }
        if (i) { const cx = x - bay / 2; kit.box(cx - 2.5, cx + 2.5, EAVE + 1.1, EAVE + 3.2, F - 3.6, F - 1.1, SLATE).within(cx, 0, 0, 0, () => glass(0, EAVE + 1.5, F - 1.1, 4.4, 1.3, [4, 1])); kit.box(cx - 0.75, cx + 0.75, EAVE + 3, RIDGE + 1.7, -0.6, 0.6, HARL).box(cx - 0.9, cx + 0.9, RIDGE + 1.6, RIDGE + 1.85, -0.75, 0.75, 0xd5d1c5); }
        // The clock stands over the door, on the golf course's side.
        if (flip > 0 && i === clock) {
          const T = 16.6; kit.box(x - 2.1, x + 2.1, 0, T, F + 0.6, F + 2.6, HARL).within(x, 0, F + 1.1, Math.PI / 2, () => kit.gable(3, 4.2, T, T + 1.9, 0.25, SLATE, HARL)); kit.box(x - 3.4, x + 3.4, 3.2, 3.5, F + 1, F + 5.2, 0xd9d6cc); for (const u of [-3.1, 3.1]) kit.pole(x + u, F + 4.9, 0, 3.2, 0.17, WHITE, 8);
          const dial = (r: number, z: number, colour: number) => { const c = new CylinderGeometry(r, r, 0.08, 28); c.rotateX(Math.PI / 2); c.translate(x, 14.2, z); kit.add(c, colour); };
          dial(1.6, F + 2.62, FRAME); dial(1.42, F + 2.67, 0xf6f4ec); for (let k = 0; k < 12; k++) { const t = (k * Math.PI) / 6; kit.box(x + Math.sin(t) * 1.2 - 0.06, x + Math.sin(t) * 1.2 + 0.06, 14.2 + Math.cos(t) * 1.2 - 0.12, 14.2 + Math.cos(t) * 1.2 + 0.12, F + 2.7, F + 2.74, FRAME); }
          kit.box(x - 0.05, x + 0.05, 14.2, 15.25, F + 2.74, F + 2.78, FRAME).box(x, x + 0.75, 14.14, 14.26, F + 2.74, F + 2.78, FRAME); for (let s = 0; s < 3; s++) glass(x, 0.6 + s * 3.4, F + 2.6, 2.4, 2.3, [3, 2]);
          kit.pole(x, F + 1.2, T + 1.8, T + 6.4, 0.06, WHITE, 6).box(x, x + 1.7, T + 5.2, T + 6.3, F + 1.18, F + 1.22, 0x1f4a7d);
        }
      }
    });
    for (const x of [X0 + 0.7, L - 0.7]) kit.box(x - 0.6, x + 0.6, EAVE, RIDGE + 1.9, -0.7, 0.7, HARL);
  });
  // The wing behind, over the road side.
  const back = inset([plan[8], plan[12], plan[13], plan[18], plan[19], [30, 238]] as Spot[], 0.5); kit.at(0, lowest(course, back), 0, 0); prism(kit, back, -2, 9.4, HARL); prism(kit, inset(back, -0.3), 9.4, 9.8, SLATE);
}

/** Turnberry's lighthouse of 1873 on the rocks beside the 15th, with the keepers' house at its foot and what the sea has left of the castle. */
function lighthouse(kit: Kit, course: Course): void {
  const [x, z] = PLAN.light, y = course.height(x, z);
  kit.at(x, y, z, 0).pole(0, 0, -3, 0.9, 3.6, 0xd9d4c4, 24).pole(0, 0, 0.8, 20, 2.75, 0xf3f1ea, 28, 1.95).pole(0, 0, 19.6, 20.2, 2.1, OCHRE, 28, 2.6).pole(0, 0, 20.2, 20.6, 2.75, OCHRE, 28);
  for (let i = 0; i < 20; i++) { const t = (i * Math.PI) / 10; kit.pole(Math.cos(t) * 2.6, Math.sin(t) * 2.6, 20.6, 21.7, 0.035, IRON, 5); } kit.pole(0, 0, 21.62, 21.7, 2.63, IRON, 28);
  kit.pole(0, 0, 20.6, 21.6, 1.55, 0xf3f1ea, 20).pole(0, 0, 21.6, 23.7, 1.4, 0x9fb4bd, 16); for (let i = 0; i < 8; i++) { const t = (i * Math.PI) / 4; kit.pole(Math.cos(t) * 1.42, Math.sin(t) * 1.42, 21.6, 23.7, 0.05, IRON, 5); } kit.pole(0, 0, 23.7, 25, 1.65, IRON, 20, 0.25).pole(0, 0, 25, 26.2, 0.05, IRON, 5);
  for (let s = 0; s < 4; s++) kit.within(0, 0, 0, s % 2 ? 0.8 : -0.9, () => kit.box(-0.35, 0.35, 3.5 + s * 4.2, 4.7 + s * 4.2, 2, 2.62 - s * 0.17, 0x2a2f33));
  for (const o of PLAN.keepers) {
    const xs = o.map((q) => q[0]), zs = o.map((q) => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), w = z1 - z0, d = Math.max(6.4, x1 - x0);
    kit.at((x0 + x1) / 2, course.height((x0 + x1) / 2, (z0 + z1) / 2) + 0.1, (z0 + z1) / 2, Math.PI / 2).box(-w / 2, w / 2, -3, 3.6, -d / 2, d / 2, 0xf3f1ea).gable(w, d, 3.6, 6.2, 0.3, SLATE, 0xf3f1ea);
    kit.around(w, d, (l, f) => { const n = Math.max(1, Math.round(l / 3.6)); for (let i = 0; i < n; i++) kit.window(((i + 0.5) / n - 0.5) * l, 0.9, f, 1.1, 1.6, false, [2, 2]); }); for (const u of [-w / 2 + 1.2, w / 2 - 1.2]) kit.box(u - 0.45, u + 0.45, 5, 7.6, -0.45, 0.45, OCHRE);
  }
  // Stumps of wall, broken off at any height, following the ruins on the map.
  const ruin = PLAN.castle; for (let i = 1; i < ruin.length; i++) {
    const [ax, az] = ruin[i - 1], [bx, bz] = ruin[i], l = Math.hypot(bx - ax, bz - az); if (l < 1.2) continue;
    const n = Math.ceil(l / 1.6); for (let k = 0; k < n; k++) { const u = (k + 0.5) / n, px = ax + (bx - ax) * u, pz = az + (bz - az) * u, r = Math.abs(Math.sin(i * 12.9 + k * 4.1) * 43758.5) % 1; kit.at(px, course.height(px, pz), pz, Math.atan2(az - bz, bx - ax)).box(-l / n / 2 - 0.05, l / n / 2 + 0.05, -1.2, 0.4 + r * r * 2.3, -0.45, 0.45, new Color(1.5, 1.45, 1.35), 'stone'); }
  }
}

/** The post and wire fence down the left of Hogan's Alley. */
function fence(kit: Kit, course: Course): void {
  for (const line of PLAN.fence) for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i], l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(l / 3)), a = Math.atan2(az - bz, bx - ax);
    for (let k = 0; k < n; k++) {
      const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n, y = course.height(x, z), up = course.height(x + (bx - ax) / n, z + (bz - az) / n) - y, s = l / n; if (course.fields.path.bilinear(x, z) > -1.5) continue;
      kit.at(x, y, z, a).box(-0.05, 0.05, -0.3, 1.1, -0.05, 0.05, POST); for (const h of [0.35, 0.7, 1.02]) kit.faces([[[0, h, 0.01], [s, h + up, 0.01], [s, h + up + 0.022, 0.01], [0, h + 0.022, 0.01]], [[s, h + up, -0.01], [0, h, -0.01], [0, h + 0.022, -0.01], [s, h + up + 0.022, -0.01]]], 0x6b7073);
    }
  }
}

/** Ailsa Craig, the granite dome ten miles off Turnberry, a third of its size at a third of the way. It stands to the right of the light from the 15th's tee, as there. */
function ailsaCraig(course: Course): Mesh {
  const g: BufferGeometry = new IcosahedronGeometry(1, 5), p = g.getAttribute('position'), rgb = new Float32Array(p.count * 3), grass = new Color(0x74806a), rock = new Color(0x8e8b88), haze = new Color(0x9db4c6), c = new Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = Math.max(-0.05, p.getY(i)), z = p.getZ(i), bump = Math.sin(x * 9 + z * 5) * 0.035 + Math.sin(z * 17 - x * 11) * 0.02, r = 1 + bump; p.setXYZ(i, x * r * 215, Math.pow(Math.max(0, y), 0.82) * 118 * r - 3, z * r * 165);
    c.copy(rock).lerp(grass, Math.min(1, Math.max(0, (y - 0.55) * 3 + bump * 8))).multiplyScalar(0.9 + bump * 4).lerp(haze, 0.62); rgb.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new BufferAttribute(rgb, 3)); g.computeVertexNormals();
  const tee = course.data.holes[14].tees[0], [lx, lz] = PLAN.light, a = Math.atan2(lz - tee[1], lx - tee[0]) + 0.2, m = new Mesh(g, new MeshBasicMaterial({ vertexColors: true, fog: false }));
  m.position.set(tee[0] + Math.cos(a) * 5200, course.data.sea ?? 0, tee[1] + Math.sin(a) * 5200); m.userData.far = true; m.material.userData.far = true; m.matrixAutoUpdate = false; m.updateMatrix(); return m;
}
