import { Group } from 'three';
import type { Course } from '../course/course';
import { Kit } from './kit';

const STONE = [0x776e5f, 0x6b6355, 0x80766a, 0x62594c], CAP = 0x958d7c, TIMBER = 0x6e5f4c, PILE = 0x3f372d, RAIL = 0xd8d4c8;

/**
 * What only Pebble Beach has: the stone sea wall that holds up the left side of the 18th, and the pier below the Beach and Tennis Club.
 * The wall follows the edge of the surveyed shore; its stonework and the pier's are drawn from descriptions.
 */
export function build(course: Course): Group {
  const kit = new Kit(), group = new Group();
  seaWall(kit, course);
  pier(kit, course);
  group.add(kit.build());
  return group;
}

/** Looks left from the line of the 18th for the water, every few metres, and walls the edge found there. */
function seaWall(kit: Kit, course: Course): void {
  const hole = course.holes[17], tide = course.data.sea!, edge: { x: number; z: number; top: number; nx: number; nz: number }[] = [];
  for (let s = 45; s <= hole.total + 22; s += 4) {
    const on = hole.point(Math.min(s, hole.total)), was = hole.point(Math.min(s, hole.total) - 6);
    let fx = on.x - was.x, fz = on.z - was.z; const l = Math.hypot(fx, fz) || 1; fx /= l; fz /= l;
    const past = Math.max(0, s - hole.total), px = on.x + fx * past, pz = on.z + fz * past, lx = fz, lz = -fx;
    // Out to where the ground itself goes under: the wall stands in front of the whole drop.
    let d = 3; while (d < 70 && course.height(px + lx * d, pz + lz * d) > tide - 0.2) d += 0.25;
    if (d >= 70) continue;
    const x = px + lx * d, z = pz + lz * d;
    edge.push({ x, z, nx: lx, nz: lz, top: Math.max(tide + 1.2, course.height(x - lx * 4, z - lz * 4) + 0.12) });
  }
  // The survey's edge is ragged; a mason's is not.
  for (let pass = 0; pass < 3; pass++) for (let i = 1; i < edge.length - 1; i++) for (const k of ['x', 'z', 'top'] as const) edge[i][k] = (edge[i - 1][k] + 2 * edge[i][k] + edge[i + 1][k]) / 4;
  for (let i = 1; i < edge.length; i++) {
    const a = edge[i - 1], b = edge[i]; if (Math.hypot(b.x - a.x, b.z - a.z) > 30) continue;
    const courses = 9, foot = tide - 0.8;
    for (let row = 0; row < courses; row++) {
      const u = row / courses, v = (row + 1) / courses, lean = (k: number) => 0.7 * (1 - k);
      const P = (p: typeof a, k: number) => [p.x + p.nx * lean(k), foot + (p.top - foot) * k, p.z + p.nz * lean(k)];
      kit.faces([[P(a, u), P(b, u), P(b, v), P(a, v)]], STONE[Math.floor(Math.abs(Math.sin(i * 12.9 + row * 78.2)) * 977) % STONE.length]);
      kit.faces([[P(b, u), P(a, u), P(a, v), P(b, v)]], STONE[Math.floor(Math.abs(Math.sin(i * 12.9 + row * 78.2)) * 977) % STONE.length]);
    }
    const lip = (p: typeof a, out: number, up: number) => [p.x + p.nx * out, p.top + up, p.z + p.nz * out];
    kit.faces([[lip(a, 0.25, 0.14), lip(b, 0.25, 0.14), lip(b, -0.45, 0.14), lip(a, -0.45, 0.14)], [lip(a, -0.45, 0.14), lip(b, -0.45, 0.14), lip(b, 0.25, 0.14), lip(a, 0.25, 0.14)]], CAP);
  }
}

function pier(kit: Kit, course: Course): void {
  const tide = course.data.sea!, from = [22, -34], to = [80, -79], dx = to[0] - from[0], dz = to[1] - from[1], long = Math.hypot(dx, dz), deck = tide + 2.6;
  kit.within((from[0] + to[0]) / 2, 0, (from[1] + to[1]) / 2, Math.atan2(-dz, dx), () => {
    kit.box(-long / 2, long / 2, deck - 0.3, deck, -1.7, 1.7, TIMBER);
    for (let x = -long / 2 + 1; x <= long / 2; x += 4.5) for (const z of [-1.5, 1.5]) { kit.pole(x, z, tide - 3, deck, 0.2, PILE, 8); kit.pole(x, z, deck, deck + 1, 0.06, RAIL, 6); }
    for (const z of [-1.5, 1.5]) kit.box(-long / 2, long / 2, deck + 0.9, deck + 0.98, z - 0.04, z + 0.04, RAIL);
    kit.box(long / 2 - 3, long / 2 + 3, deck - 0.3, deck, -3.5, 3.5, TIMBER);
  });
}
