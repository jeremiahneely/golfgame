import type { Course } from '../course/course';
import type { Hole } from '../course/hole';
import type { Push, Solid } from '../course/structures';
import { rng } from '../physics/types';
import type { Tier } from './events';

type Spot = { x: number; z: number };
/** Somebody watching. `first` is from 0 to 1: those with the lowest come whatever happens, the rest only when it gets exciting. */
export interface Fan { x: number; y: number; z: number; yaw: number; look: number; tall: number; first: number;
  /** On their feet, in a folding chair of their own, or in a seat in a stand. */
  how: 'stands' | 'chair' | 'seat' }
export interface Place { x: number; y: number; z: number; yaw: number }
/** Everything put up around one hole for a tournament. */
export interface Ground { fans: Fan[]; stands: Stand[]; ropes: Spot[][]; tower: Place | null; board: Place | null; tent: Place | null; banner: Place | null; tripod: Place | null }

/** How much of everything each size of event has: people behind the tee, along the ropes and round the green, and grandstands on most holes and on the last one. */
const SIZE: Record<Tier, { tee: number; line: number; green: number; stands: number; last: number; wide: number; rows: number }> = {
  major: { tee: 80, line: 430, green: 280, stands: 1, last: 3, wide: 20, rows: 9 }, tour: { tee: 42, line: 170, green: 150, stands: 0, last: 2, wide: 16, rows: 7 },
  regional: { tee: 16, line: 34, green: 52, stands: 0, last: 1, wide: 9, rows: 4 }, local: { tee: 3, line: 0, green: 11, stands: 0, last: 0, wide: 0, rows: 0 },
};
/** Looks in the spectators' own table. */
export const FAN_LOOKS = 64;
const RISE = 0.42, TREAD = 0.82, FRONT = 0.7, SEAT = 0.56;

/** A grandstand: rows of seats climbing away from its front, which looks along `yaw` (sin, cos). */
export class Stand implements Solid {
  readonly kind = 'roof'; readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number; readonly deep: number;
  private readonly fx: number; private readonly fz: number;
  /** `x` and `z` are the middle of the front edge, and `y` the ground there. */
  constructor(readonly x: number, readonly y: number, readonly z: number, readonly yaw: number, readonly wide: number, readonly rows: number) {
    this.fx = Math.sin(yaw); this.fz = Math.cos(yaw); this.deep = rows * TREAD + 0.6; const xs: number[] = [], zs: number[] = [];
    for (const a of [-1, 1]) for (const b of [0, this.deep]) { const p = this.out((a * wide) / 2, b); xs.push(p.x); zs.push(p.z); } this.minX = Math.min(...xs); this.maxX = Math.max(...xs); this.minZ = Math.min(...zs); this.maxZ = Math.max(...zs);
  }
  /** A spot `across` to the left of the middle as seen from its seats, and `back` from the front. */
  out(across: number, back: number): Spot { return { x: this.x - this.fx * back + this.fz * across, z: this.z - this.fz * back - this.fx * across }; }
  private at(x: number, z: number): { across: number; back: number } { const dx = x - this.x, dz = z - this.z; return { across: dx * this.fz - dz * this.fx, back: -(dx * this.fx + dz * this.fz) }; }
  /** Height of the boards under a row. */
  floor(row: number): number { return this.y + FRONT + Math.max(0, Math.min(this.rows - 1, row)) * RISE; }
  top(x: number, z: number): number | null { const { across, back } = this.at(x, z); return Math.abs(across) > this.wide / 2 || back < 0 || back > this.deep ? null : this.floor(Math.floor(back / TREAD)); }
  under(): number { return Infinity; }
  push(x: number, z: number, y: number, r: number, out: Push): boolean {
    const { across, back } = this.at(x, z), side = Math.abs(across) - this.wide / 2, front = -back, rear = back - this.deep, far = Math.max(side, front, rear); if (far > r) return false;
    if (y > this.floor(Math.floor(Math.max(0, back) / TREAD)) - 0.04 || y < this.y - 4) return false;
    const s = Math.sign(across) || 1; if (far === side) { out.x = this.fz * s; out.z = -this.fx * s; } else { const k = far === front ? 1 : -1; out.x = this.fx * k; out.z = this.fz * k; } out.depth = r - far; return true;
  }
}

/** Decides where everything goes on a hole. The same hole, tee and seed always come out the same. */
export function layOut(c: Course, h: Hole, tee: Spot, tier: Tier, last: boolean, seed: number): Ground {
  const size = SIZE[tier], r = rng((seed ^ Math.imul(h.number, 0x9e3779b1)) >>> 0), f = c.fields, g = { x: 0, y: 0, z: 0 }, out: Ground = { fans: [], stands: [], ropes: [], tower: null, board: null, tent: null, banner: null, tripod: null };
  const aim = h.heading(tee), fx = Math.sin(aim), fz = -Math.cos(aim), taken = new Map<string, true>();
  /** Room for somebody to stand, out of the way of play. `level` is the steepest they will put up with. `anywhere` takes in mown ground beyond the green or behind the tee, and longer grass. */
  const free = (x: number, z: number, level = 0.42, anywhere = false): boolean => {
    if (c.outOfBounds(x, z) || f.green.bilinear(x, z) > -5 || (!anywhere && f.fairway.bilinear(x, z) > -4) || f.tee.bilinear(x, z) > -2.4 || f.sand.bilinear(x, z) > -1.2 || f.water.bilinear(x, z) > -1.4 || f.path.bilinear(x, z) > -0.5 || c.tall(x, z) > (anywhere ? 0.62 : 0.32) || c.stony(x, z) > 0.4 && f.waste.bilinear(x, z) > 0.4 || c.structures.near(x, z)) return false;
    // The line of the opening shot stays open until the fairway has ropes of its own.
    const on = (x - tee.x) * fx + (z - tee.z) * fz, off = Math.abs((z - tee.z) * fx - (x - tee.x) * fz); if (on > -4.5 && on < 210 && off < 5.5 + Math.max(0, on) * 0.13) return false;
    if (c.treesNear(x, z).some((t) => { const d = Math.hypot(t.x - x, t.z - z); return d < t.trunkRadius + 0.7 || (d < t.canopyRadius && t.canopyBottom < 1.9); })) return false;
    c.gradient(x, z, g); return Math.hypot(g.x, g.z) < level;
  };
  const roomy = (x: number, z: number): boolean => { const k = `${Math.round(x / 0.58)} ${Math.round(z / 0.58)}`; if (taken.has(k)) return false; taken.set(k, true); return true; };
  const person = (x: number, y: number, z: number, yaw: number, how: Fan['how'], first = r()): void => { out.fans.push({ x, y, z, yaw, how, first, look: (r() * FAN_LOOKS) | 0, tall: 0.93 + r() * 0.11 }); };
  const stander = (x: number, z: number, at: Spot, how: Fan['how'] = 'stands', first?: number, anywhere = false): boolean => { if (!free(x, z, anywhere ? 0.5 : 0.42, anywhere) || !roomy(x, z)) return false; person(x, c.height(x, z), z, Math.atan2(at.x - x, at.z - z) + (r() - 0.5) * 0.3, how, first); return true; };

  // ------------------------------------------------------------ round the green
  const mid = h.centre, end = h.total, from = h.point(Math.max(0, end - 45)), into = Math.atan2(mid.x - from.x, mid.z - from.z);
  /** How far out from the middle of the green the grass is `off` metres from its edge, looking along `a`. */
  const edge = (a: number, off: number): number => { let d = 2; while (d < 60 && f.green.bilinear(mid.x + Math.sin(a) * d, mid.z + Math.cos(a) * d) > -off) d += 0.5; return d; };
  const round = (a: number, d: number): Spot => ({ x: mid.x + Math.sin(a) * d, z: mid.z + Math.cos(a) * d });
  // Stands first, because everybody else has to go round them.
  const want = last ? size.last : size.stands;
  const raise = (less: number): void => {
    for (const turn of [0, 0.75, -0.75, 1.35, -1.35, 0.4, -0.4, 1.8, -1.8, 2.2, -2.2, 1.1, -1.1]) for (const more of [6, 9, 13, 19, 27]) {
      if (out.stands.length >= want) return; const a = into + turn, p = round(a, edge(a, 10) + more), n = out.stands.length ? 1 : 0, rows = Math.max(3, size.rows - n * 2 - less * 2), wide = Math.max(7, size.wide - n * 4 - less * 5), s = new Stand(p.x, 0, p.z, a + Math.PI, wide, rows); let lo = Infinity, hi = -Infinity, ok = true;
      for (let u = -wide / 2; ok && u <= wide / 2 + 0.1; u += 2) for (let b = 0; ok && b <= s.deep; b += 1.5) { const q = s.out(u, b); ok = free(q.x, q.z, 0.6, true) && !out.stands.some((o) => Math.hypot(o.x - q.x, o.z - q.z) < o.wide / 2 + 5); const y = c.height(q.x, q.z); lo = Math.min(lo, y); hi = Math.max(hi, y); }
      if (!ok || hi - lo > 3.4) continue; const front = Math.max(...[-0.5, 0, 0.5].map((u) => { const q = s.out(u * wide, 0); return c.height(q.x, q.z); })), y = Math.max(front, hi - rows * RISE); if (y - lo > 3) continue;
      out.stands.push(new Stand(p.x, y, p.z, a + Math.PI, wide, rows)); break;
    }
  };
  for (let less = 0; less < 3; less++) if (out.stands.length < (less ? Math.min(1, want) : want)) raise(less);
  const clear = (x: number, z: number, by = 1.2): boolean => out.stands.every((s) => { const q = Math.hypot(x - s.x, z - s.z); return q > s.wide / 2 + s.deep || (s.top(x, z) === null && [0, 1, 2, 3].every((k) => s.top(x + Math.sin(k * 1.571) * by, z + Math.cos(k * 1.571) * by) === null)); });
  for (const s of out.stands) for (let row = 0; row < s.rows; row++) for (let u = -s.wide / 2 + 0.5; u < s.wide / 2 - 0.4; u += SEAT) {
    // Every seat for the last hole; a few empty ones on the others.
    if (r() > (last ? 0.96 : 0.82) || Math.abs(Math.abs(u) - s.wide * 0.17) < 0.35) continue; const p = s.out(u, row * TREAD + 0.42); person(p.x, s.floor(row), p.z, s.yaw + (r() - 0.5) * 0.2, 'seat', r() * 0.9);
  }
  if (tier === 'local') {
    // Friends and family, in chairs they brought, in one or two bunches.
    const turn = [0.9, -0.9, 0.5, -0.5, 1.5, -1.5, 0, 2, -2].find((t) => { const p = round(into + t, edge(into + t, 8) + 1); return free(p.x, p.z, 0.2); }) ?? 0.9;
    for (let i = 0, n = 0; i < 90 && n < size.green; i++) { const a = into + turn + (n < 7 ? 1 : -1.3) * (0.04 + r() * (0.42 + i * 0.04)), p = round(a, edge(a, 7) + r() * (3.2 + i * 0.15)); if (clear(p.x, p.z) && out.fans.every((q) => Math.hypot(q.x - p.x, q.z - p.z) > 0.95) && stander(p.x, p.z, mid, r() < 0.62 ? 'chair' : 'stands', n / size.green, i > 20)) n++; }
  } else for (let i = 0, n = 0; i < size.green * 7 && n < size.green; i++) {
    // Deepest behind and to the sides. Nobody stands where the approach comes in.
    const a = into + (r() + r() - 1) * 2.35, row = Math.floor(r() ** 1.5 * (tier === 'regional' ? 2 : 5)), 
      // Where the ground right by the green is no good they watch from further back.
      far = i > size.green * 3, p = round(a + (r() - 0.5) * 0.02, edge(a, 7.5) + 0.8 + row * 0.85 + r() * 0.25 + (far ? r() * r() * 26 : 0)); if (clear(p.x, p.z, 1.6) && stander(p.x, p.z, mid, 'stands', undefined, far)) n++;
  }
  if (tier !== 'local') { let run: Spot[] = []; const keep = () => { if (run.length > 2) out.ropes.push(run); run = []; }; for (let k = -24; k <= 24; k++) { const a = into + (k / 24) * 2.35, p = round(a, edge(a, 7.5)); if (free(p.x, p.z, 0.8) && clear(p.x, p.z, 0.3)) run.push(p); else keep(); } keep(); }

  // ------------------------------------------------------------ behind the tee
  for (let i = 0, n = 0; i < size.tee * 7 && n < size.tee; i++) {
    const far = i > size.tee * 3, a = aim + Math.PI + (r() + r() - 1) * (tier === 'local' ? 0.9 : 1.25), d = (tier === 'local' ? 6.5 : 8.6) + Math.floor(r() * (tier === 'major' ? 4 : 2)) * 0.9 + r() * 0.3 + (far ? r() * 14 : 0), p = { x: tee.x + Math.sin(a) * d, z: tee.z - Math.cos(a) * d };
    if (stander(p.x, p.z, { x: tee.x + fx * 6, z: tee.z + fz * 6 }, 'stands', undefined, far)) n++;
  }
  if (tier !== 'local') { let run: Spot[] = []; for (let k = -10; k <= 10; k++) { const a = aim + Math.PI + (k / 10) * 1.3, p = { x: tee.x + Math.sin(a) * 7.8, z: tee.z - Math.cos(a) * 7.8 }; if (free(p.x, p.z, 0.8)) run.push(p); else { if (run.length > 2) out.ropes.push(run); run = []; } } if (run.length > 2) out.ropes.push(run); }

  // ------------------------------------------------------------ along the hole
  if (size.line && h.par > 3) for (const side of [-1, 1]) {
    let run: Spot[] = []; const keep = () => { if (run.length > 2) out.ropes.push(run); run = []; }, line: { p: Spot; s: number; nx: number; nz: number }[] = [];
    for (let s = 60; s < end - 34; s += 7) {
      const p = h.point(s), q = h.point(s + 6), l = Math.hypot(q.x - p.x, q.z - p.z) || 1, nx = (-(q.z - p.z) / l) * side, nz = ((q.x - p.x) / l) * side; let d = 0, wide = 0; for (d = 0; d < 48; d += 2) if (f.fairway.bilinear(p.x + nx * d, p.z + nz * d) > -1) wide = d;
      d = Math.max(20, wide + 8.5); const at = { x: p.x + nx * d, z: p.z + nz * d }; if (!free(at.x, at.z, 0.7) || !clear(at.x, at.z)) { keep(); continue; } run.push(at); line.push({ p: at, s, nx, nz });
    } keep();
    // Thickest where tee shots come down, and near the green.
    const pull = (s: number) => 0.25 + Math.exp(-(((s - Math.min(235, end * 0.6)) / 48) ** 2)) + 0.8 * Math.exp(-(((s - end + 60) / 45) ** 2)), sum = line.reduce((n, l) => n + pull(l.s), 0);
    for (const l of line) { const n = Math.round((pull(l.s) / sum) * (size.line / 2) + r() * 0.6), bunch = (r() - 0.5) * 4; for (let i = 0; i < n; i++) { const along = bunch + (r() - 0.5) * 6.4, back = 0.8 + Math.floor(r() ** 1.6 * 3) * 0.85 + r() * 0.3; stander(l.p.x + l.nx * back + l.nz * along, l.p.z + l.nz * back - l.nx * along, { x: l.p.x - l.nx * 20, z: l.p.z - l.nz * 20 }); } }
  }

  // ------------------------------------------------------------ what else is put up
  const spare = (list: readonly number[], more: number, wide: number): Place | null => {
    for (const add of [0, 4, 8, 14, 20]) for (const turn of list) { const a = into + turn, p = round(a, edge(a, 10) + more + add); let ok = clear(p.x, p.z, wide); for (let k = 0; ok && k < 8; k++) ok = free(p.x + Math.sin(k * 0.785) * wide * 0.8, p.z + Math.cos(k * 0.785) * wide * 0.8, 0.5, add > 0); if (ok) return { x: p.x, y: c.height(p.x, p.z), z: p.z, yaw: a + Math.PI }; } return null;
  };
  const sweep = (list: Place | null, by: number): Place | null => { if (list) out.fans = out.fans.filter((q) => q.how === 'seat' || Math.hypot(q.x - list.x, q.z - list.z) > by); return list; };
  if (tier === 'local') {
    out.tripod = sweep(spare([1.9, -1.9, 1.2, -1.2, 2.4, -2.4], -2, 0.8), 1.2);
    if (last || h.number === 1) { out.tent = sweep(spare([0.2, -0.3, 0.8, -0.8, 1.3, -1.3], 4, 2.6), 3); const t = out.tent; if (t) { const s = Math.sin(t.yaw), k = Math.cos(t.yaw), x = t.x + k * 4.6, z = t.z - s * 4.6; if (free(x, z, 0.4)) out.board = sweep({ x, y: c.height(x, z), z, yaw: t.yaw }, 1.4); } if (last) out.banner = sweep(spare([-0.7, 0.7, 0, 1.2, -1.2], 3, 2.2), 2.4); }
  } else {
    out.tower = sweep(spare([1.7, -1.7, 1.3, -1.3, 2.1, -2.1, 0.9, -0.9], 3, 1.8), 2.6); const off = (p: Place | null) => !p || !out.tower || Math.hypot(p.x - out.tower.x, p.z - out.tower.z) > 9, list = [0.5, -0.5, 1.05, -1.05, 1.5, -1.5, 0.1].filter((t) => { const a = into + t, p = round(a, edge(a, 10) + 5); return off({ ...p, y: 0, yaw: 0 }); });
    if (tier !== 'regional' || last || h.number % 3 === 0) out.board = sweep(spare(list, 5, tier === 'regional' ? 1.8 : 2.8), tier === 'regional' ? 2.2 : 3.2);
  }
  return out;
}
