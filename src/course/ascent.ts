import type { BallSim } from '../physics/ball';
import { rng } from '../physics/types';
import type { Course } from './course';
import type { Fan } from '../tour/gallery';
import type { Point } from './shapes';

/**
 * A mass ascension on the launch field of Balloon Fiesta Park, for courses with `look.balloons` set to 'ascent'. Balloons are laid out on the lawn, filled, stood up and let
 * go one after another, all by the clock on the wall, so friends on one course see the same ones. A golf ball that meets one pops it.
 */

/** The lawn north of the golf, clockwise from the south-west, in metres on the course's own grid. */
const LAWN: readonly Point[] = [[-22, -225], [75, -468], [110, -560], [132, -600], [180, -628], [265, -641], [345, -638], [420, -622], [460, -595], [502, -578], [470, -430], [420, -300], [345, -80], [310, 28], [232, 44], [175, 160], [205, 90], [180, -80], [100, -180]];
/** Metres between balloons, and the bearing of the rows, which run with the lanes. */
const ROOM = 36, ROW = 0.345;
/** Balloons that leave from one spot, one after another, and the seconds between them. */
const WAVES = 3, TURN = 330; export const PERIOD = WAVES * TURN;
/** Seconds taken to blow one up on its side, and then to stand it up. */
const FILL = 42, STAND = 60;
/** Half the envelope's outline, from the mouth to the crown, for one a metre across: radius and height above the basket's floor. */
export const OUTLINE: readonly [number, number][] = [[0.085, 0.27], [0.15, 0.34], [0.25, 0.455], [0.35, 0.595], [0.435, 0.745], [0.485, 0.88], [0.5, 0.99], [0.485, 1.1], [0.43, 1.205], [0.335, 1.29], [0.2, 1.345], [0.07, 1.366], [0.001, 1.368]];
/** Speed a burst balloon falls at once it has given up, in metres a second, and how long that takes. */
const DROP = 11, GIVE = 1.7;
/** Seconds a burst balloon lies where it fell before its crew has packed it away. */
export const LIES = 40;

export interface Launch { size: number; x: number; z: number;
  /** Seconds into the cycle at which this one is laid out, and seconds from there until it leaves the ground. */
  offset: number; hold: number;
  /** Which way it is laid out and falls, as a turn about the vertical. */
  yaw: number;
  /** The slow air near the ground, which drains down the valley, and the air above, which goes back: metres a second east and south. */
  low: [number, number]; high: [number, number]; turns: number;
  /** Highest it goes. One that `skims` comes down to this many metres over the golf before it climbs away. */
  top: number; climb: number; skims: number | null }
/** How a balloon looks at one moment. `tilt` is from upright, `fill` how wide the cloth is, `sag` how flat it lies, `flap` how much it flutters and `tear` how far it is ripped open. */
export interface Pose { x: number; y: number; z: number; size: number; yaw: number; tilt: number; fill: number; sag: number; flap: number; tear: number; high: number; shown: boolean }
/** A balloon a ball has met: where it was, how fast it was drifting, how far it had to fall, and when it reaches the ground. */
export interface Burst { launch: number; at: number; lands: number; x: number; z: number; from: number; ground: number; vx: number; vz: number; before: Pose }

const smooth = (a: number, b: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** How far something has gone that gathers speed between `a` and `b` and then keeps to one metre a second. */
const run = (a: number, b: number, t: number): number => { const u = Math.max(0, Math.min(1, (t - a) / (b - a))); return (b - a) * (u ** 3 - u ** 4 / 2) + Math.max(0, t - b); };
const dropped = (s: number): number => { const t = Math.max(0, s - 0.35); return DROP * (t - GIVE * (1 - Math.exp(-t / GIVE))); };
/** The tilt at which an envelope this full lies along the ground with its basket on its side. */
const lying = (fill: number): number => Math.acos(-0.033) - Math.atan(0.505 * fill);

function inside(p: readonly Point[], x: number, z: number): boolean {
  let hit = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [ax, az] = p[i], [bx, bz] = p[j]; if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) hit = !hit; } return hit;
}

/** Spots on the lawn with room for a balloon, clear of the golf, the range, the lanes, the trees and the buildings. */
export function pitches(c: Course): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [], random = rng(1972), fx = Math.sin(ROW), fz = -Math.cos(ROW), f = c.fields;
  const lines = c.holes.flatMap((h) => h.tees.map((t) => [t, h.centre] as const));
  const off = (x: number, z: number, a: { x: number; z: number }, b: { x: number; z: number }) => { const dx = b.x - a.x, dz = b.z - a.z, k = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - a.x - dx * k, z - a.z - dz * k); };
  // The maps of the course say nothing past twelve metres, so mown ground is looked for from all round.
  const mown = (x: number, z: number) => [f.green, f.tee, f.fairway].some((g) => [0, 1, 2, 3, 4, 5, 6].some((k) => g.bilinear(x + (k && Math.cos(k * 1.047) * 8), z + (k && Math.sin(k * 1.047) * 8)) > -11));
  for (let i = -4; i < 26; i++) for (let j = -9; j < 14; j++) {
    const u = i * ROOM + (random() - 0.5) * 5, v = (j + (i % 2 ? 0.5 : 0)) * ROOM + (random() - 0.5) * 5, x = 150 + fx * u - fz * v, z = 60 + fz * u + fx * v;
    if (!inside(LAWN, x, z) || f.path.bilinear(x, z) > -3.5 || mown(x, z) || f.water.bilinear(x, z) > -8 || c.structures.near(x, z)) continue;
    if (lines.some(([t, g]) => off(x, z, t, g) < 24) || c.data.trees.some((t) => Math.hypot(t[0] - x, t[1] - z) < t[3] + 12)) continue;
    out.push({ x, z });
  }
  return out;
}

/** Crews and early risers on the lawn: a few round every balloon, but not where its envelope is laid out, and more of them close to the golf. */
export function visitors(c: Course, spots: readonly { x: number; z: number }[], looks: number): Fan[] {
  const random = rng(88), out: Fan[] = [];
  for (const s of spots) {
    const near = Math.hypot(s.x - 40, s.z + 40), n = 2 + Math.floor(random() * (near < 260 ? 5 : 3));
    for (let i = 0, a = 1.2 + random() * 3.9; i < n; i++) {
      // Laid out toward +x, so nobody stands on that side. They come in twos and threes.
      if (random() < 0.45) a = 1.2 + random() * 3.9; else a += 0.12 + random() * 0.1; const r = 5.5 + random() * 7, x = s.x + Math.cos(a) * r, z = s.z - Math.sin(a) * r; if (c.fields.path.bilinear(x, z) > -0.5 && random() < 0.7) continue;
      out.push({ x, y: c.height(x, z), z, yaw: Math.atan2(s.x - x, s.z - z) + (random() - 0.5) * 0.9, look: (random() * looks) | 0, tall: 0.93 + random() * 0.11, how: 'stands', first: Math.min(0.5, near / 1200) * (0.8 + 0.2 * random()) });
    }
  }
  return out;
}

export class Ascent {
  readonly launches: Launch[] = []; readonly bursts = new Map<number, Burst>();
  /** Seconds by the clock on the wall. Stands still when a picture is taken. */
  clock: () => number = () => Date.now() / 1000;
  private readonly spare = blank();

  constructor(private readonly course: Course, readonly spots = pitches(course)) {
    const random = rng(550);
    for (const s of spots) {
      const phase = random() * TURN;
      for (let k = 0; k < WAVES; k++) {
        // Most of the field drifts together, as the air does. The front rows are the ones that come low over the golf.
        const a = (random() - 0.5) * 0.7 + 0.12, b = (random() - 0.5) * 1.5, v = 2.1 + 0.9 * random(), w = 3 + 3.2 * random(), front = s.z > -330 && random() < 0.42;
        this.launches.push({
          size: 16.5 + 4 * random() ** 1.5, x: s.x, z: s.z, offset: (phase + k * TURN) % PERIOD, hold: 170 + 125 * random(), yaw: Math.PI * 0.5 + 0.3 * (random() - 0.5), low: [-Math.sin(a) * v, Math.cos(a) * v], high: [Math.sin(b) * w, -Math.cos(b) * w],
          turns: front ? 300 + 70 * random() : 90 + 230 * random(), top: 130 + 340 * random() ** 1.3, climb: 2.2 + random(), skims: front ? 9 + 17 * random() : null,
        });
      }
    }
  }

  /** Where one is and how it stands, burst or not. */
  pose(i: number, now: number, out: Pose): Pose {
    const b = this.bursts.get(i); if (b) { if (now - b.lands < LIES) return this.wreck(b, now, out); if (now - b.at < this.left(i, b.at)) { out.shown = false; return out; } this.bursts.delete(i); }
    return this.flying(i, now, out);
  }
  /** Seconds until this one's turn comes round again. */
  private left(i: number, now: number): number { return PERIOD - this.age(i, now); }
  private age(i: number, now: number): number { return (((now - this.launches[i].offset) % PERIOD) + PERIOD) % PERIOD; }

  private flying(i: number, now: number, out: Pose): Pose {
    const l = this.launches[i], t = this.age(i, now), s = t - l.hold; out.size = l.size; out.yaw = l.yaw; out.shown = true; out.tear = 0; out.x = l.x; out.z = l.z; out.high = 0;
    if (s <= 0) {
      out.fill = 0.1 + 0.9 * smooth(0, FILL, t) ** 0.8; out.sag = 1 - smooth(4, FILL * 0.7, t); out.tilt = lying(out.fill) * (1 - smooth(FILL, STAND, t)); out.flap = 0.7 * (1 - smooth(FILL * 0.6, STAND, t));
      // A big thing full of hot air is never quite still.
      out.tilt += 0.022 * Math.sin(now * 0.55 + i) * smooth(STAND - 5, STAND + 4, t);
    } else {
      const last = PERIOD - l.hold, D = (l.top * 1.5) / l.climb;
      out.high = l.skims === null ? l.top * smooth(0, D, s) : 46 * smooth(0, 36, s) - (46 - l.skims) * smooth(46, 92, s) + (l.top - l.skims) * smooth(230, 230 + D, s); out.high *= 1 - smooth(last - 170, last - 14, s);
      const low = run(8, 40, s) - run(l.turns, l.turns + 90, s), high = run(l.turns, l.turns + 130, s); out.x += l.low[0] * low + l.high[0] * high; out.z += l.low[1] * low + l.high[1] * high;
      out.fill = 1 - smooth(last - 14, last, s); out.sag = 0; out.flap = 0; out.tilt = 0.02 * Math.sin(now * 0.4 + i) * (1 - smooth(0, 30, s));
    }
    out.y = out.high; return out;
  }
  /** One that has been hit: it gives way, comes down trailing its cloth, and falls over when it lands. */
  private wreck(b: Burst, now: number, out: Pose): Pose {
    const s = now - b.at, q = b.before, down = now - b.lands, drift = 1.6 * (1 - Math.exp(-Math.min(s, b.lands - b.at) / 1.6)); Object.assign(out, q);
    out.x = b.x + b.vx * drift; out.z = b.z + b.vz * drift; out.high = Math.max(0, b.from - dropped(s)); out.tear = smooth(0, 0.6, s);
    const limp = b.from > 2 ? 0.36 : 0.5; out.fill = q.fill * (1 - (1 - limp) * smooth(0.1, b.from > 2 ? 3 : 2.4, s)); out.flap = down < 0 ? Math.min(1, s * 2) : Math.max(0, 1 - down);
    const over = down < 0 ? 0 : Math.min(1, (down / 1.5) ** 2), rest = 1.5; out.tilt = down < 0 ? q.tilt + 0.16 * Math.sin(s * 2.3) * Math.min(1, s) : Math.max(q.tilt, over * rest); out.sag = Math.max(q.sag, smooth(0.7, 2.6, down));
    // The crew bundles it up at the end.
    const away = smooth(LIES - 3, LIES, down); if (away) { out.fill *= 1 - away; out.size *= 1 - 0.9 * away; } out.y = out.high; return out;
  }

  /** Bursts one. Its fall is worked out here once, so everything after follows from the clock alone. */
  burst(i: number, now = this.clock()): Burst {
    const before = { ...this.flying(i, now, this.spare) }, next = this.flying(i, now + 0.5, blank()), ground = this.course.height(before.x, before.z), from = before.high; let a = 0, b = 200;
    for (let k = 0; k < 40; k++) { const m = (a + b) / 2; if (dropped(m) < from) a = m; else b = m; }
    const it = { launch: i, at: now, lands: now + (from > 0.5 ? b : 1.6), x: before.x, z: before.z, from, ground, vx: (next.x - before.x) * 2, vz: (next.z - before.z) * 2, before }; this.bursts.set(i, it); return it;
  }

  /** The balloon a spot in the air is inside, if there is one whole there. */
  touching(p: { x: number; y: number; z: number }, now = this.clock()): number | null {
    const q = this.spare;
    for (let i = 0; i < this.launches.length; i++) {
      if (this.bursts.has(i)) continue; const l = this.launches[i], t = this.age(i, now); if (t < 6) continue; this.flying(i, now, q); const dx = p.x - q.x, dz = p.z - q.z, far = l.size * 1.4; if (dx > far || dx < -far || dz > far || dz < -far || q.fill < 0.2) continue;
      const up = p.y - this.course.height(q.x, q.z) - q.high; if (up > far || up < 0) continue;
      // Into its own upright frame, a metre across: it leans toward the way its yaw points.
      const lx = (dx * Math.cos(q.yaw) - dz * Math.sin(q.yaw)) / l.size, lz = (dx * Math.sin(q.yaw) + dz * Math.cos(q.yaw)) / l.size, ly = up / l.size, c = Math.cos(q.tilt), s = Math.sin(q.tilt), x = lx * c - ly * s, y = lx * s + ly * c, r = Math.hypot(x, lz);
      if (y >= 0 && y < 0.07 && r < 0.05) return i; if (y < 0.27 || y > 1.368) continue;
      let k = 1; while (k < OUTLINE.length - 1 && OUTLINE[k][1] < y) k++; const [ra, ya] = OUTLINE[k - 1], [rb, yb] = OUTLINE[k]; if (r < (ra + ((rb - ra) * (y - ya)) / (yb - ya)) * q.fill * (1 - 0.7 * q.sag)) return i;
    }
    return null;
  }
  /** Lets a ball meet the balloons. The cloth takes most of its speed. */
  strike(ball: BallSim, now = this.clock()): Burst | null {
    if (ball.mode !== 'air' || ball.speed < 4) return null; const i = this.touching(ball.pos, now); if (i === null) return null; ball.vel.x *= 0.45; ball.vel.z *= 0.45; ball.vel.y *= 0.45; return this.burst(i, now);
  }

  /** How many balloons on or near the ground stand on or beside the line between two spots. */
  between(a: { x: number; z: number }, b: { x: number; z: number }, but: number, now = this.clock()): number {
    const dx = b.x - a.x, dz = b.z - a.z, l = dx * dx + dz * dz || 1; let n = 0;
    for (let i = 0; i < this.launches.length; i++) { if (i === but) continue; const p = this.pose(i, now, this.spare); if (!p.shown || p.high > 24) continue; const k = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l)); if (Math.hypot(p.x - a.x - dx * k, p.z - a.z - dz * k) < p.size * 0.5 + 2) n += k < 0.12 ? 3 : 1; }
    return n;
  }
  /** Somewhere a burner might be heard from: a balloon that is standing or up, within `r` of the ear. */
  burner(ear: { x: number; z: number }, r: number, random: number, now = this.clock()): { x: number; z: number } | null {
    const near: { x: number; z: number }[] = []; for (let i = 0; i < this.launches.length; i++) { if (this.bursts.has(i)) continue; const p = this.pose(i, now, this.spare); if (p.fill > 0.9 && Math.hypot(p.x - ear.x, p.z - ear.z, p.high) < r) near.push({ x: p.x, z: p.z }); }
    return near.length ? near[(random * near.length) | 0] : null;
  }
  /** The middle of a burst balloon's cloth, for anybody watching it. */
  heart(b: Burst, now = this.clock()): { x: number; y: number; z: number } {
    const p = this.pose(b.launch, now, this.spare), k = p.size * 0.8, lean = Math.sin(p.tilt) * k; return { x: p.x + Math.cos(p.yaw) * lean, y: b.ground + p.high + Math.max(1.2, Math.cos(p.tilt) * k), z: p.z - Math.sin(p.yaw) * lean };
  }
}
export const blank = (): Pose => ({ x: 0, y: 0, z: 0, size: 1, yaw: 0, tilt: 0, fill: 1, sag: 0, flap: 0, tear: 0, high: 0, shown: false });
