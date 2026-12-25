import type { V3 } from '../physics/types';
import type { Course } from './course';
import type { HoleData, Pin, Tee } from './data';
import { closedCurve, signedDistance, type Point } from './shapes';

type Spot = { x: number; z: number };
const TEES = ['Back', 'Middle', 'Front'];

/** One hole: where it starts and ends, the way it is played, and where the pin can go. */
export class Hole {
  readonly number: number; readonly par: number; readonly index: number;
  /** Its own name, on courses that give their holes one. */
  readonly name?: string;
  readonly outline: readonly Point[];
  /** Colour of its flag, where the course does not use one for all. */
  readonly flag?: string;
  /** Middle of the green, or of the hole's own part of a shared one. */
  readonly centre: Spot;
  readonly tees: Tee[];
  /** From the back tee to the middle of the green. */
  private readonly line: Spot[];
  /** Distance along the line at each of its points. */
  private readonly along: number[] = [0];
  private cut: Pin[] | null = null;
  /** The other hole's part of the green. */
  private readonly rivals: readonly Point[];

  /** `pins` fixes where the flag stands, where nobody cuts a new hole for it. */
  constructor(private readonly course: Course, data: HoleData, outline: readonly Point[], pins?: Pin[]) {
    if (pins) this.cut = pins;
    this.number = data.number; this.par = data.par; this.index = data.index; this.name = data.name; this.outline = outline; this.flag = data.flag; this.centre = data.at ? { x: data.at[0], z: data.at[1] } : centroid(outline);
    this.rivals = data.at ? course.data.holes.filter((h) => h.green === data.green && h.number !== data.number && h.at).map((h) => h.at!) : [];
    const names = course.data.teeNames ?? TEES;
    this.tees = data.tees.map(([x, z], i) => ({ id: names[i].toLowerCase(), name: names[i], x, z }));
    this.line = [this.tees[0], ...data.line.map(([x, z]) => ({ x, z })), this.centre];
    for (let i = 1; i < this.line.length; i++) this.along.push(this.along[i - 1] + gap(this.line[i], this.line[i - 1]));
  }

  /** Where the pin can be cut, worked out the first time it is asked for. */
  get pins(): Pin[] { return this.cut ??= this.cutPins(); }

  /** Distance along the line level with `p`. */
  progress(p: Spot): number {
    let best = Infinity, at = 0;
    for (let i = 1; i < this.line.length; i++) {
      const a = this.line[i - 1], b = this.line[i], l = this.along[i] - this.along[i - 1];
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / (l * l)));
      const d = Math.hypot(a.x + (b.x - a.x) * t - p.x, a.z + (b.z - a.z) * t - p.z);
      if (d < best) { best = d; at = this.along[i - 1] + l * t; }
    }
    return at;
  }
  /** A spot on the line of play, `s` metres from the back tee, and how long that line is. */
  get total(): number { return this.along[this.along.length - 1]; }
  point(s: number): Spot {
    let i = 1; while (i < this.line.length - 1 && this.along[i] < s) i++;
    const a = this.line[i - 1], b = this.line[i], t = Math.max(0, Math.min(1, (s - this.along[i - 1]) / (this.along[i] - this.along[i - 1])));
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
  }

  /** How far the hole still plays from `p`, going round its corners. */
  left(p: Spot): number {
    const s = this.progress(p), end = this.along.length - 1;
    let i = 1; while (i < end && this.along[i] <= s + 1) i++;
    return gap(p, this.line[i]) + this.along[end] - this.along[i];
  }
  /** The next corner of the hole ahead of `p`, or the green after the last one. */
  corner(p: Spot): Spot { const s = this.progress(p), end = this.along.length - 1; let i = 1; while (i < end && this.along[i] <= s + 1) i++; return this.line[i]; }
  /** The furthest spot on the line within `reach` of `p`. */
  toward(p: Spot, reach: number): Spot {
    const end = this.along[this.along.length - 1];
    let best = this.point(Math.min(end, this.progress(p) + 5));
    for (let s = this.progress(p) + 5; s <= end; s += 2) { const q = this.point(s); if (gap(p, q) <= reach) best = q; }
    return best;
  }
  /** The tee with this name, or the middle one when the course has none by it. */
  tee(id: string): Tee { return this.tees.find((t) => t.id === id) ?? this.tees[this.tees.length >> 1]; }
  length(tee: string): number { return this.left(this.tee(tee)); }
  /** Heading of the opening shot in radians, 0 toward -z. */
  heading(tee: Spot): number { const q = this.par === 3 ? this.centre : this.toward(tee, 210); return Math.atan2(q.x - tee.x, tee.z - q.z); }

  /** Finds fair hole locations: flat enough, clear of the edge, spread around. */
  private cutPins(): Pin[] {
    const c = this.centre, g: V3 = { x: 0, y: 0, z: 0 }, edge = closedCurve(this.outline, 3), from = this.line[this.line.length - 2], d = gap(from, c);
    const fx = (c.x - from.x) / d, fz = (c.z - from.z) / d;
    const spots: { x: number; z: number; right: number; on: number; slope: number; edge: number }[] = [];
    for (let x = c.x - 18; x <= c.x + 18; x += 0.5) for (let z = c.z - 18; z <= c.z + 18; z += 0.5) {
      const inside = signedDistance(edge, x, z); if (inside < 3.1 || this.rivals.some(([rx, rz]) => Math.hypot(x - rx, z - rz) < Math.hypot(x - c.x, z - c.z) + 5)) continue;
      let worst = 0;
      for (const [ox, oz] of [[0, 0], [0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]]) {
        this.course.gradient(x + ox, z + oz, g);
        worst = Math.max(worst, Math.hypot(g.x, g.z));
      }
      const dx = x - c.x, dz = z - c.z;
      spots.push({ x, z, right: -dx * fz + dz * fx, on: dx * fx + dz * fz, slope: worst, edge: inside });
    }
    const pick = (id: string, name: string, score: (s: (typeof spots)[number]) => number, third: Pin['third']): Pin => {
      let best = spots[0], top = -Infinity;
      for (const s of spots) {
        const v = score(s) - 900 * Math.max(0, s.slope - 0.03);
        if (v > top) { top = v; best = s; }
      }
      // Close to the edge, close to sand or water, and on a slope are what make a pin hard.
      return { id, name, note: this.trouble(best, fx, fz), x: best.x, z: best.z, third, hard: Math.max(0, 9 - best.edge) + 0.7 * Math.max(0, 14 - this.danger(best)) + 100 * best.slope };
    };
    const pins = [
      pick('front', 'Front', ({ on }) => -on, 0), pick('middle', 'Middle', ({ right, on }) => -Math.hypot(right, on), 1),
      pick('left', 'Back left', ({ right, on }) => -right + on * 0.4, 2), pick('right', 'Back right', ({ right, on }) => right + on * 0.6, 2),
    ];
    // One more where the trouble is: hard by the sand or water, away from the others as far as the green allows.
    const tucked = pick('tucked', 'Tucked', (s) => -this.danger(s) - 0.4 * s.edge - 3 * Math.max(0, 6 - Math.min(...pins.map((p) => gap(p, s)))), 1), reach = Math.max(1, ...spots.map((s) => Math.abs(s.on)));
    const on = ((tucked.x - c.x) * fx + (tucked.z - c.z) * fz) / reach; tucked.third = on < -0.33 ? 0 : on > 0.33 ? 2 : 1;
    return [...pins, tucked];
  }
  /** Metres to the nearest sand or water, as far as 14. */
  private danger(p: Spot): number {
    const f = this.course.fields; for (let r = 2; r < 14; r += 1.5) for (let a = 0; a < 16; a++) { const x = p.x + Math.sin(a * 0.3927) * r, z = p.z + Math.cos(a * 0.3927) * r; if (f.sand.bilinear(x, z) > 0 || f.water.bilinear(x, z) > 0) return r; } return 14;
  }
  /** Its pins from the easiest to the hardest. */
  get ranked(): Pin[] { return [...this.pins].sort((a, b) => (a.hard ?? 0) - (b.hard ?? 0)); }

  /** Names the nearest hazard on each side of a pin, for a player facing `fx, fz`. */
  private trouble(p: Spot, fx: number, fz: number): string {
    const f = this.course.fields, found: Record<string, string[]> = { Water: [], Sand: [] };
    // A pot bunker is small enough to sit between the four lines, so look to both sides of them.
    const fan = this.course.data.look?.revetted ? [0, -0.3, 0.3, -0.6, 0.6] : [0];
    for (const [side, dx, dz] of [['short', -fx, -fz], ['left', fz, -fx], ['right', -fz, fx], ['long', fx, fz]] as const) {
      look: for (let r = 4; r < 20; r++) for (const a of fan) {
        const c = Math.cos(a) * r, s = Math.sin(a) * r, x = p.x + dx * c - dz * s, z = p.z + dz * c + dx * s, kind = f.water.bilinear(x, z) > 0 ? 'Water' : f.sand.bilinear(x, z) > 0 ? 'Sand' : '';
        if (kind) { found[kind].push(side); break look; }
      }
    }
    const say = Object.entries(found).filter(([, sides]) => sides.length).map(([kind, sides]) => `${kind} ${sides.join(' and ')}.`);
    return say.length ? say.join(' ') : 'No hazard close to it.';
  }
}

const gap = (a: Spot, b: Spot): number => Math.hypot(a.x - b.x, a.z - b.z);

function centroid(points: readonly Point[]): Spot {
  let a = 0, x = 0, z = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const c = points[j][0] * points[i][1] - points[i][0] * points[j][1];
    a += c; x += (points[j][0] + points[i][0]) * c; z += (points[j][1] + points[i][1]) * c;
  }
  return { x: x / (3 * a), z: z / (3 * a) };
}
