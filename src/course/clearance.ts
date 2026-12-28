import type { PathData } from './data';
import { openCurve } from './shapes';
import { LIFTED, TREE_SPECS } from './treeSpecs';

/** How far beside the pavement a crown can still come between the eye and the way ahead, on a bend. */
export const VERGE = 0.8;
/** A crown that starts this high above the path is driven under and looked under. */
export const HEADROOM = 3.2;
/** A young broadleaf tree is let grow by up to this much, so that it can be driven under. */
const GROWTH = 1.6;
/** Anything no taller than this is looked over. Trees that cannot be driven under are cut down to brush of this height. */
export const BRUSH = 1.2;
/** No crown is wider than this from its trunk, so nothing further from a path than this matters. */
const REACH = 18, CELL = 16;

/** The nearest cart path to a spot: how far its pavement's edge is (less than nothing on it) and the closest point of its middle. */
export interface Beside { gap: number; x: number; z: number; half: number }

/** Finds cart paths near a spot. Roads are left out. */
export function pathsNear(paths: readonly PathData[]): (x: number, z: number) => Beside | null {
  const cells = new Map<number, number[][]>(), key = (ix: number, iz: number) => ix * 8192 + iz;
  for (const p of paths) {
    if (p.kind === 'road') continue;
    const line = openCurve(p.line, 3);
    for (let i = 2; i < line.length; i += 2) {
      const s = [line[i - 2], line[i - 1], line[i], line[i + 1], p.width / 2];
      for (let ix = Math.floor((Math.min(s[0], s[2]) - REACH) / CELL); ix <= Math.floor((Math.max(s[0], s[2]) + REACH) / CELL); ix++) {
        for (let iz = Math.floor((Math.min(s[1], s[3]) - REACH) / CELL); iz <= Math.floor((Math.max(s[1], s[3]) + REACH) / CELL); iz++) {
          const list = cells.get(key(ix, iz)); if (list) list.push(s); else cells.set(key(ix, iz), [s]);
        }
      }
    }
  }
  return (x, z) => {
    let best: Beside | null = null;
    for (const [ax, az, bx, bz, half] of cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) {
      const ex = bx - ax, ez = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez + 1e-9))), px = ax + t * ex, pz = az + t * ez, gap = Math.hypot(x - px, z - pz) - half;
      if (!best || gap < best.gap) best = { gap, x: px, z: pz, half };
    }
    return best;
  };
}

/** Whether brush this wide and tall, standing here, would hide the way ahead on a cart path. */
export const overhangs = (near: ReturnType<typeof pathsNear>, x: number, z: number, wide: number, tall: number): Beside | null => {
  const p = tall > BRUSH ? near(x, z) : null;
  return p && p.gap < wide / 2 + VERGE ? p : null;
};

/** A tree as it will stand. `variant` counts into TREE_SPECS; `brush` has no trunk worth hitting and leaves down to the ground. */
export interface Stood { x: number; z: number; height: number; spread: number; variant: number; brush: boolean }

/**
 * Reshapes a tree whose crown would hide the way ahead from someone on a cart path. Desert and seaside growth is cut down to low brush,
 * a tall tree has its crown lifted clear, and only what stands on the pavement itself steps aside, just off it.
 */
export function makeRoom(t: Stood, path: Beside, near: ReturnType<typeof pathsNear>, ground: (x: number, z: number) => number, region?: string): void {
  let s = TREE_SPECS[t.variant], scale = t.height / s.height;
  const wide = s.canopyRadius * scale * t.spread, foot = ground(t.x, t.z) - ground(path.x, path.z), low = foot + s.canopyBottom * scale < HEADROOM;
  const hides = path.gap < wide + VERGE && low && foot + t.height > BRUSH + 0.2;
  if (!hides && path.gap >= s.trunkRadius * scale * t.spread) return;
  if (hides) {
    const scrubby = s.shrub || /^(paloverde|mesquite)/.test(s.id) || (region === 'desert' && s.evergreen) || (region === 'dunes' && s.id === 'cypress-c');
    // A tree standing lower than the path needs its crown that much higher.
    const up = TREE_SPECS.findIndex((o) => o.from === (s.from ?? s.id)), tall = (HEADROOM - foot) / LIFTED;
    if (!scrubby && up >= 0 && t.height * (s.evergreen ? 1 : GROWTH) >= tall) { t.variant = up; t.height = Math.max(t.height, tall); }
    else { t.brush = true; t.height = Math.min(t.height, BRUSH); }
    s = TREE_SPECS[t.variant]; scale = t.height / s.height;
    t.spread = Math.max(0.8, Math.min(1.7, Math.min(wide, t.brush ? 1 : wide) / (s.canopyRadius * scale)));
  }
  const room = t.brush ? s.canopyRadius * scale * t.spread : s.trunkRadius * scale * t.spread + 0.5;
  for (let n = 0, p = path; n < 3 && p.gap < room; n++) {
    const out = Math.hypot(t.x - p.x, t.z - p.z), ux = out > 0.01 ? (t.x - p.x) / out : 1, uz = out > 0.01 ? (t.z - p.z) / out : 0, to = p.half + room + 0.05;
    t.x = p.x + ux * to; t.z = p.z + uz * to; p = near(t.x, t.z) ?? p;
  }
}
