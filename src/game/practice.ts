import type { Course } from '../course/course';
import type { Hole } from '../course/hole';
import type { Pin } from '../course/data';
import { rangeLine, type Area, type AreaKind } from '../course/practice';
import { FOOT, YARD } from '../physics/types';
import { box, el } from '../menu/parts';
import type { Spot } from './caddie';
import type { Drill } from './options';

/** Metres from the pin that each drill plays from. */
const PUTTS: Record<Exclude<Drill, 'mixed'>, [number, number]> = { short: [0.9, 2.4], medium: [3, 6.2], long: [7.5, 14] };
const CHIPS: Record<Exclude<Drill, 'mixed'>, [number, number]> = { short: [7, 14], medium: [14, 24], long: [24, 42] };
/** A chip this close ends one spot and starts the next. */
const CLOSE = 6 * FOOT;

interface Struck { club: string; carry: number; total: number; side: number }
/** `tries` counts the balls played from one spot, `left` how far the first of them finished from the hole. */
interface Attempt { tries: number; holed: boolean; left: number }

/** A session on the practice ground: which part, which flag, where the next ball lies, and how it has gone so far. */
export class Practice {
  area: Area; target: Hole; pin: Pin;
  /** Balls hit since arriving at this part. */
  balls = 0;
  private readonly struck: Struck[] = [];
  private readonly attempts: Record<'putting' | 'chipping', Attempt[]> = { putting: [], chipping: [] };
  private now: Attempt = { tries: 0, holed: false, left: 0 };

  constructor(private readonly course: Course, kind: AreaKind, private readonly drill: () => Drill, private readonly random: () => number) {
    this.area = this.find(kind); this.target = this.area.holes[0]; this.pin = this.target.pins[0]; this.go(kind);
  }
  private find(kind: AreaKind): Area { return this.course.areas.find((a) => a.kind === kind) ?? this.course.areas[0]; }
  get kind(): AreaKind { return this.area.kind; }

  /** Moves to another part of the practice ground. */
  go(kind: AreaKind): void {
    this.area = this.find(kind); this.balls = 0; this.now = { tries: 0, holed: false, left: 0 };
    // A middle iron is a good first ball.
    this.aimAt(this.kind === 'range' ? this.area.holes[Math.min(2, this.area.holes.length - 1)] : this.area.holes[0]);
  }
  private aimAt(h: Hole, pin = h.pins[0]): void { this.target = h; this.pin = pin; this.course.practise(h, pin); }
  /** The next flag on the range, or a new spot and pin on a green. */
  change(): void {
    const list = this.area.holes, next = list[(list.indexOf(this.target) + 1) % list.length];
    this.now = { tries: 0, holed: false, left: 0 };
    this.aimAt(next, next.pins[(this.random() * next.pins.length) | 0]);
  }

  /** Where the next ball is played from. */
  spot(): Spot { return this.kind === 'range' ? this.bay() : this.kind === 'putting' ? this.around(PUTTS, (x, z) => this.course.fields.green.bilinear(x, z) > 0.7) : this.around(CHIPS, (x, z) => this.chippable(x, z)); }

  /** Balls work back along short rows, so the divots do too. */
  private bay(): Spot {
    const l = rangeLine(this.course)!, n = this.balls % 40, back = (n % 8) * 0.16, across = Math.floor(n / 8) * 0.24;
    return { x: l.x - l.fx * back - l.fz * across, z: l.z - l.fz * back + l.fx * across };
  }
  private chippable(x: number, z: number): boolean {
    const c = this.course, s = c.surface(x, z);
    return (s === 'rough' || s === 'fairway' || s === 'sand') && c.fields.green.bilinear(x, z) < -2.2 && !c.outOfBounds(x, z) && c.fields.water.bilinear(x, z) < -2 && !c.treesNear(x, z).length && !c.structures.near(x, z)
      && Math.abs(c.height(x, z) - c.height(this.pin.x, this.pin.z)) < 4 && this.open(x, z);
  }
  /** True when no trunk or wall stands between a spot and the pin. */
  private open(x: number, z: number): boolean {
    const c = this.course, d = Math.hypot(this.pin.x - x, this.pin.z - z);
    for (let s = 1.5; s < d; s += 1.5) { const px = x + ((this.pin.x - x) * s) / d, pz = z + ((this.pin.z - z) * s) / d; if (c.treesNear(px, pz).some((t) => Math.hypot(t.x - px, t.z - pz) < t.trunkRadius + 0.8) || c.structures.near(px, pz)) return false; }
    return true;
  }
  private around(drills: typeof PUTTS, good: (x: number, z: number) => boolean): Spot {
    const pick = this.drill(), names = ['short', 'medium', 'long'] as const, [lo, hi] = drills[pick === 'mixed' ? names[(this.random() * 3) | 0] : pick], mid = (lo + hi) / 2;
    let best: Spot | null = null, off = Infinity;
    for (let i = 0; i < 400; i++) {
      // Widens the search when a small green or a crowded one has nothing at the right length.
      const d = i < 160 ? lo + (hi - lo) * this.random() : lo * 0.5 + (hi * 1.3 - lo * 0.5) * this.random(), a = this.random() * 2 * Math.PI, x = this.pin.x + Math.cos(a) * d, z = this.pin.z + Math.sin(a) * d;
      if (!good(x, z)) continue;
      if (i < 160) return { x, z };
      if (Math.abs(d - mid) < off) { off = Math.abs(d - mid); best = { x, z }; }
    }
    return best ?? { x: this.pin.x + lo * 0.6, z: this.pin.z };
  }

  // ----------------------------------------------------------------- results

  /** Notes a finished shot. Returns what to say about it, and whether the next ball is played from somewhere new. */
  finish(shot: { club: string; from: Spot; carry: Spot; end: Spot; aim: number; holed: boolean; lost: boolean }): { title: string; body: string; fresh: boolean } {
    this.balls++;
    const { from, end } = shot, far = (p: Spot) => Math.hypot(p.x - from.x, p.z - from.z), yd = (m: number) => Math.round(m / YARD), left = shot.holed ? 0 : Math.hypot(end.x - this.pin.x, end.z - this.pin.z);
    if (this.kind === 'range') {
      if (shot.holed) return { title: 'Holed it', body: `From ${yd(far(this.pin))} yards.`, fresh: false };
      if (shot.lost) return { title: 'Off the range', body: 'That one is not coming back.', fresh: false };
      const a = (shot.aim * Math.PI) / 180, side = (end.x - from.x) * Math.cos(a) + (end.z - from.z) * Math.sin(a), wide = Math.abs(yd(side));
      this.struck.push({ club: shot.club, carry: far(shot.carry), total: far(end), side });
      return { title: `${yd(far(shot.carry))} yard carry`, body: `${yd(far(end))} in all, ${wide ? `${wide} ${wide === 1 ? 'yard' : 'yards'} ${side > 0 ? 'right' : 'left'} of your line` : 'on your line'}. ${left < 18 ? feet(left) : `${yd(left)} yards`} from the flag.`, fresh: false };
    }
    const now = this.now, kind = this.kind; now.tries++; if (now.tries === 1) { now.left = shot.lost ? far(this.pin) : left; now.holed = shot.holed; this.attempts[kind].push(now); }
    const done = shot.holed || (kind === 'chipping' && !shot.lost && left < CLOSE), from_ = feet(far(this.pin));
    if (done) this.change();
    if (shot.holed) return { title: now.tries === 1 ? `Holed from ${from_}` : 'Holed', body: now.tries === 1 ? '' : `Try ${now.tries} from ${from_}.`, fresh: true };
    if (shot.lost) return { title: 'Lost', body: 'Same spot again.', fresh: false };
    return { title: `${feet(left)} ${kind === 'putting' ? (far(end) > far(this.pin) ? 'past' : 'short') : 'left'}`, body: done ? 'Close enough. On to a new spot.' : 'Same spot again.', fresh: done };
  }

  /** Notes a ball that found a ball collector. It says nothing about the swing, so it stays out of the averages. */
  smacked(boom: boolean): void { this.balls++; if (boom) this.wrecks++; else this.clangs++; }
  /** Notes a ball that burst a balloon. */
  popped(): void { this.balls++; this.pops++; }
  private clangs = 0; private wrecks = 0; private pops = 0;

  /** Short enough for the top of a phone. */
  get title(): string { return { range: 'Range', putting: 'Putting', chipping: 'Chipping' }[this.kind]; }
  get sub(): string {
    if (this.kind === 'range') return `Ball ${this.balls + 1}, ${this.target.name!.replace('yard', 'yd')}`;
    const done = this.attempts[this.kind], n = done.length;
    if (!n) return this.kind === 'putting' ? 'Hole it to move on' : 'Get inside 6 feet';
    return this.kind === 'putting' ? `${done.filter((a) => a.holed).length} of ${n} holed first time` : `${feet(done.reduce((s, a) => s + a.left, 0) / n)} left on average`;
  }
  get hello(): string { return this.kind === 'range' ? `Aiming at the ${this.target.name}. Hit as many as you like.` : this.kind === 'putting' ? 'Hole the putt and you get a new one.' : 'Finish inside 6 feet and you get a new spot.'; }

  /** How the session has gone: every club on the range, and first tries round the greens. */
  summary(): HTMLElement[] {
    const out: HTMLElement[] = [], yd = (m: number) => Math.round(m / YARD), mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
    if (this.struck.length) {
      const table = el('table', '', 'num'), head = el('tr'); head.append(...['Club', 'Balls', 'Carry', 'Total', 'Average miss'].map((t) => el('th', t))); table.append(head);
      for (const club of new Set(this.struck.map((s) => s.club))) {
        const s = this.struck.filter((k) => k.club === club), side = yd(mean(s.map((k) => k.side))), tr = el('tr');
        tr.append(el('td', club), el('td', String(s.length)), el('td', `${yd(mean(s.map((k) => k.carry)))}`), el('td', `${yd(mean(s.map((k) => k.total)))}`), el('td', `${yd(mean(s.map((k) => Math.abs(k.side))))} yd${side ? `, ${side > 0 ? 'right' : 'left'}` : ''}`)); table.append(tr);
      }
      out.push(table);
    }
    const lines: string[] = [], { putting, chipping } = this.attempts;
    if (putting.length) lines.push(`Putting: ${putting.filter((a) => a.holed).length} of ${putting.length} holed first time.`);
    if (chipping.length) lines.push(`Chipping: ${chipping.filter((a) => a.left < CLOSE).length} of ${chipping.length} inside 6 feet first time, ${feet(mean(chipping.map((a) => a.left)))} left on average.`);
    const { clangs, wrecks } = this, hits = [...(clangs ? [`hit ${clangs === 1 ? 'once' : clangs === 2 ? 'twice' : `${clangs} times`}`] : []), ...(wrecks ? [`${wrecks} blown up`] : [])];
    if (hits.length) lines.push(`Ball collectors: ${hits.join(', ')}.`);
    if (this.pops) lines.push(`Balloons brought down: ${this.pops}.`);
    if (lines.length) out.push(box('sofar', ...lines.map((l) => el('p', l))));
    return out;
  }
}

function feet(m: number): string { const f = m / FOOT; return f < 1.5 ? `${Math.round(f * 12)} inches` : `${f.toFixed(f < 10 ? 1 : 0)} feet`; }
