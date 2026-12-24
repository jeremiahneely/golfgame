import { Group, IcosahedronGeometry, Vector3 } from 'three';
import type { Course } from '../course/course';
import { rng } from '../physics/types';
import { Kit } from './kit';

const STONE = [0x9c8a69, 0x857458, 0xae9b76, 0x6d604a, 0x796c56, 0xb6a27a], WET = [0x4f4636, 0x5d523d, 0x46452f], LEAF = [0x3f5426, 0x566b30, 0x34461f, 0x6b7a3a], WATER = [0xdfe9ec, 0xc2d6dc, 0xeef4f4];
/** The middle of the 18th green, and the two falls as bearings from it, in degrees from due south toward the east. */
const GREEN = { x: 389.7, z: 237.8 }, FALLS = [-3, 11];

/** The limestone wall behind the 18th green and the two falls over it. The survey places the wall; its ledges and the water are drawn from golfers' photographs. */
export function build(course: Course): Group {
  const kit = new Kit(), random = rng(1998);
  kit.at(0, 0, 0, 0);
  const spot = (bearing: number, r: number) => { const a = (bearing * Math.PI) / 180, x = GREEN.x + Math.sin(a) * r, z = GREEN.z + Math.cos(a) * r; return new Vector3(x, course.height(x, z), z); };
  /** The face along one bearing: how far out it reaches each height, from the bed of the creek up to the rim. */
  const face = (bearing: number) => {
    let low = Infinity, at = 40;
    for (let r = 40; r < 130; r += 1) { const y = spot(bearing, r).y; if (y < low) { low = y; at = r; } else if (y > low + 2) break; }
    const out: { r: number; y: number }[] = [];
    let top = low;
    for (let r = at; r < at + 45; r += 0.5) { const y = spot(bearing, r).y; if (y > top + 0.05) { top = y; out.push({ r, y }); } if (top > low + 4 && spot(bearing, r + 5).y < top + 1) break; }
    return { low, top, out };
  };
  const reach = (f: ReturnType<typeof face>, y: number) => (f.out.find((p) => p.y >= y) ?? f.out[f.out.length - 1]).r;
  const rock = (p: Vector3, w: number, h: number, d: number, turn: number, paint = STONE) => {
    const g = new IcosahedronGeometry(1, 1), q = g.getAttribute('position'), a = random() * 6;
    for (let i = 0; i < q.count; i++) { const u = q.getX(i), v = q.getY(i), s = q.getZ(i), k = 1 + 0.2 * Math.sin(u * 4 + a) * Math.cos(s * 5 + v * 3); q.setXYZ(i, u * k * w, Math.max(-0.65, Math.min(0.65, v)) * k * h, s * k * d); }
    g.computeVertexNormals(); g.rotateY(turn + (random() - 0.5) * 0.35); g.translate(p.x, p.y, p.z); kit.add(g, paint[(random() * paint.length) | 0]);
  };
  /** A tuft of fern or cedar hanging on a ledge. */
  const tuft = (p: Vector3, size: number) => {
    for (let i = 0; i < 5; i++) { const g = new IcosahedronGeometry(size * (0.3 + random() * 0.3), 0); g.scale(1.2, 0.7, 1); g.translate(p.x + (random() - 0.5) * size, p.y + (random() - 0.6) * size * 0.8, p.z + (random() - 0.5) * size * 0.6); kit.add(g, LEAF[(random() * LEAF.length) | 0]); }
  };
  // Beds of limestone, uneven and broken: some ledges jut, some are hollow, and green things hang from them. It is dark and mossy where the water runs.
  for (let bearing = -27; bearing <= 33; bearing += 1.5) {
    const f = face(bearing), turn = (bearing * Math.PI) / 180, end = Math.min(1, (bearing + 29) / 9, (35 - bearing) / 9);
    if (!f.out.length) continue;
    const wet = FALLS.some((b) => Math.abs(bearing - b) < 3);
    for (let y = f.low + 0.2 + random() * 0.6; y < f.low + (f.top - f.low) * end; y += 0.55 + random() * 0.8) {
      const jut = Math.sin(y * 1.7 + bearing * 0.31) * 0.7 + Math.sin(bearing * 0.9) * 0.6;
      const p = spot(bearing + (random() - 0.5) * 1.4, reach(f, y) - 0.2 - jut - random() * 0.9); p.y = y + (random() - 0.5) * 0.4;
      rock(p, 0.8 + random() * 1.7, 0.35 + random() * 0.75, 0.8 + random() * 0.9, turn, wet && random() < 0.75 ? WET : STONE);
      if (random() < 0.14) { p.y += 0.55; p.x -= Math.sin(turn) * 0.8; p.z -= Math.cos(turn) * 0.8; tuft(p, 0.7 + random() * 1.1); }
    }
    if (random() < 0.5) tuft(spot(bearing, reach(f, f.low + (f.top - f.low) * end) - 0.6).setY(f.low + (f.top - f.low) * end + 0.4), 1.2 + random());
  }
  for (const bearing of FALLS) {
    const f = face(bearing), a = (bearing * Math.PI) / 180, side = new Vector3(Math.cos(a), 0, -Math.sin(a));
    if (!f.out.length) continue;
    const lip = f.top - 0.6, pool = f.low + 0.15;
    // Many thin threads of water from an uneven lip, each falling clear of the ledges, breaking and spreading as it goes.
    for (let i = 0; i < 26; i++) {
      const off = (random() - 0.5) * (random() - 0.5) * 9, wide = 0.025 + random() * random() * 0.2, start = lip - random() * 0.5, end = random() < 0.7 ? pool : start - (start - pool) * (0.4 + random() * 0.5), r = reach(f, lip) - 2 - random() * 0.5, quads: number[][][] = [];
      let prev: Vector3[] | null = null;
      for (let k = 0; k <= 10; k++) {
        const t = k / 10, y = start - (start - end) * t, c = spot(bearing, Math.min(r, reach(f, y) - 2) - t * t * 0.9).addScaledVector(side, off * (0.75 + 0.5 * t) + (random() - 0.5) * 0.12); c.y = y;
        const w = wide * (0.7 + 0.9 * t) * (0.6 + random() * 0.8), now = [c.clone().addScaledVector(side, -w), c.clone().addScaledVector(side, w)];
        if (prev && random() < 0.92) quads.push([prev[0].toArray(), now[0].toArray(), now[1].toArray(), prev[1].toArray()]);
        prev = now;
      }
      if (!quads.length) continue;
      kit.faces(quads, WATER[i % WATER.length]); kit.faces(quads.map((q) => [...q].reverse()), WATER[(i + 1) % WATER.length]);
    }
    for (let i = 0; i < 24; i++) { const p = spot(bearing, reach(f, pool + 0.5) - 2.2 - random() * 1.8).addScaledVector(side, (random() - 0.5) * 4.5); p.y = Math.max(p.y, pool) + 0.04; const g = new IcosahedronGeometry(0.18 + random() * 0.3, 0); g.scale(1.6, 0.35, 1); g.translate(p.x, p.y, p.z); kit.add(g, WATER[2]); }
  }
  // Fallen blocks along the foot of the wall.
  for (let bearing = -24; bearing <= 30; bearing += 4.5) { const f = face(bearing); if (!f.out.length) continue; const p = spot(bearing, reach(f, f.low + 0.6) - 2 - random() * 2); p.y += 0.15; rock(p, 0.6 + random() * 0.8, 0.4 + random() * 0.3, 0.6 + random() * 0.5, random() * 6); }
  return kit.build();
}
