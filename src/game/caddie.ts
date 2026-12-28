import type { Course } from '../course/course';
import { BallSim, stimpDeceleration, type BallMode } from '../physics/ball';
import {
  CLUBS, PERFECT, PUTTER, SHOT_TYPES, deliver, isPutt, launchConditions, puttLaunch, puttScatter, PUTTER_COMFORT, puttSpeed, randomExecution, runToRest, typeBy,
  type Club, type Execution, type Lie, type Setup, type ShotPlan, type ShotType,
} from '../physics/shot';
import { SCRATCH, type Player } from '../physics/player';
import { FOOT, YARD, gaussian, rng, type Conditions, type V3, type World } from '../physics/types';

/** The player's choices for the next shot. */
export interface Decision {
  club: Club; type: ShotType;
  /** How a short shot is set up to. The type's own setup when left out. */
  setup?: Setup;
  /** Compass-free heading in degrees; 0 plays straight down the hole. */
  aim: number;
  /** Fraction of a full swing for this shot type. */
  power: number;
  shape: number;
  /** Putting: how far the ball would roll on a level green, in metres. */
  pace: number;
}
/** Metres, degrees and revolutions a minute. */
export interface Touch { launch: number; spin: number; peak: number; carry: number; roll: number }
export interface Outcome { carry: V3; end: V3; mode: BallMode }
export interface Spot { x: number; z: number; y?: number }

const FLAT: World = {
  height: () => 0, gradient: (_x, _z, o) => { o.x = 0; o.z = 0; }, surface: () => 'fairway', waterLevel: () => -1e3,
  pin: { x: 1e5, z: 1e5 }, treesNear: () => [], outOfBounds: () => false,
};
const LEVEL_GREEN: World = { ...FLAT, surface: () => 'green' };

export class Caddie {
  private readonly chart = new Map<string, number>();
  constructor(private readonly course: Course, public cond: Conditions, private who: Player = SCRATCH) {}

  get player(): Player { return this.who; }
  set player(p: Player) { if (p !== this.who) { this.who = p; this.chart.clear(); } }

  get still(): Conditions { return { ...this.cond, windX: 0, windZ: 0 }; }

  plan(d: Decision, from: Spot, lie: Lie): ShotPlan {
    const g = { x: 0, y: 0, z: 0 };
    this.course.gradient(from.x, from.z, g);
    const a = (d.aim * Math.PI) / 180, fx = Math.sin(a), fz = -Math.cos(a);
    const plan: ShotPlan = {
      player: this.who, club: d.club, type: d.type, setup: d.setup, lie, aim: d.aim, power: d.power, shape: d.type.setup ? 0 : d.shape, shapeOffset: 0,
      slopeAlong: g.x * fx + g.z * fz, slopeAcross: g.x * -fz + g.z * fx,
    };
    if (plan.shape !== 0) {
      // Start the ball far enough offline for the curve to bring it home.
      const sim = new BallSim(FLAT, this.still);
      sim.place(0, 0);
      const { vel, spin } = launchConditions({ ...plan, aim: 0, slopeAcross: 0, slopeAlong: 0 }, PERFECT);
      sim.launch(vel, spin, false);
      const { carry } = runToRest(sim, true);
      plan.shapeOffset = (-Math.atan2(carry.x, -carry.z) * 180) / Math.PI;
    }
    return plan;
  }

  /** Carry on level ground in still air at this altitude. */
  stockCarry(club: Club, type: ShotType, power: number, lie: Lie, setup = type.setup): number {
    const key = `${club.id}|${type.id}|${setup ? `${setup.face},${setup.ball},${setup.hands}` : ''}|${power.toFixed(2)}|${lie.speed}|${lie.spin}`;
    let v = this.chart.get(key);
    if (v === undefined) {
      const sim = new BallSim(FLAT, this.still);
      sim.place(0, 0);
      const { vel, spin } = launchConditions({ player: this.who, club, type, setup, lie, aim: 0, power, shape: 0, shapeOffset: 0, slopeAlong: 0, slopeAcross: 0 }, PERFECT);
      sim.launch(vel, spin, false);
      v = -runToRest(sim, true).carry.z;
      this.chart.set(key, v);
    }
    return v;
  }

  /** A short shot onto a level green in still air: how it leaves the club, how high it goes, where it lands and how far it runs. */
  touch(d: Decision, lie: Lie): Touch {
    const sim = new BallSim(LEVEL_GREEN, this.still); sim.place(0, 0);
    const { vel, spin } = launchConditions({ player: this.who, club: d.club, type: d.type, setup: d.setup, lie, aim: 0, power: d.power, shape: 0, shapeOffset: 0, slopeAlong: 0, slopeAcross: 0 }, PERFECT);
    sim.launch(vel, spin, false); const { carry, end } = runToRest(sim);
    return { launch: (Math.asin(vel.y / Math.hypot(vel.x, vel.y, vel.z)) * 180) / Math.PI, spin: (Math.hypot(spin.x, spin.y, spin.z) * 30) / Math.PI, peak: sim.apex, carry: -carry.z, roll: carry.z - end.z };
  }
  /** The flight of the planned shot as far as its landing, for drawing in the air. */
  arc(d: Decision, from: Spot, lie: Lie, cond: Conditions): V3[] {
    const sim = new BallSim(this.course, cond); sim.place(from.x, from.z, from.y); this.strike(sim, d, from, lie, PERFECT);
    const out: V3[] = [{ ...sim.pos }]; while (sim.moving && !sim.firstLanding && out.length < 400) { sim.advance(1 / 60); out.push({ ...sim.pos }); }
    return out;
  }
  /** What a good caddie would say about the setup, when something about it matters. */
  advice(d: Decision, lie: Lie, length = 0): string {
    if (d.type.id === 'roll') return 'Swing past the amber line and the ball hops, and gets away from you.';
    if (d.club === PUTTER && lie.surface === 'green' && length > PUTTER_COMFORT) return 'A long way for the putter. A wood covers it with an easier stroke.';
    const setup = d.setup ?? d.type.setup; if (!setup) return '';
    const { sit } = deliver(d.club, lie, setup), gravel = lie.surface === 'waste' && d.type.id === 'splash', sand = lie.surface === 'sand' || gravel;
    if (sand && (lie.quality === 'plugged' || lie.quality === 'buried')) return sit > 0.5 ? 'The ball sits down. An open face will skid into it: square the face and play it further back.' : 'Digging it out. It will come out low and run.';
    if (sit > 0.5) return sand ? `So much bounce can skid off the ${gravel ? 'gravel' : 'sand'} and catch it thin.` : lie.surface === 'rough' ? 'The sole may skid here and catch it thin.' : 'Tight lie. The sole may skid and catch it thin.';
    if (sit < -0.5) return sand ? 'The edge will dig here. Open the face or move the ball forward.' : 'The edge may dig here and catch it fat.';
    if (lie.surface === 'waste' && !sand && lie.spin < 0.75) return 'Gravel will get in the way of spin. A splash shot goes in behind the ball instead.';
    if (!sand && lie.spin < 0.75) return setup.ball > -1 ? 'Grass will get in the way of spin. Further back meets it cleaner.' : 'Meeting it steeply, but expect less spin from the grass.';
    return 'The club suits this lie.';
  }

  simulate(d: Decision, from: Spot, lie: Lie, ex: Execution, cond: Conditions, seed = 1): Outcome {
    const sim = new BallSim(this.course, cond, seed);
    sim.place(from.x, from.z, from.y);
    this.strike(sim, d, from, lie, ex);
    const out = runToRest(sim); return { ...out, mode: sim.mode === 'rest' && this.course.astray(sim.pos) ? 'ob' : sim.mode };
  }

  /** 0 for a clean strike that finds trees, water or the fence, 1 for one that lands in play, more on the fairway. */
  private safety(d: Decision, from: Spot, lie: Lie): number {
    const sim = new BallSim(this.course, this.still); let hit = false;
    sim.place(from.x, from.z, from.y); sim.onEvent = (e) => { hit ||= e.kind === 'tree'; };
    this.strike(sim, d, from, lie, PERFECT);
    while (sim.moving && !hit && !sim.firstLanding) sim.advance(1 / 30);
    return hit || sim.mode === 'water' || sim.mode === 'ob' || this.course.astray(sim.pos) || this.onShore(sim.pos) ? 0 : { fairway: 1.6, prairie: 0.35 }[this.course.surface(sim.pos.x, sim.pos.z) as string] ?? 1;
  }

  strike(sim: BallSim, d: Decision, from: Spot, lie: Lie, ex: Execution): void {
    if (isPutt(d)) {
      const speed = puttSpeed(d.pace, stimpDeceleration(this.cond.stimp)) * (1 + ex.power) * ex.strike;
      const { vel, spin } = puttLaunch(speed, d.aim + ex.face * 0.85 + ex.path * 0.15, ex.hop);
      sim.launch(vel, spin, !ex.hop);
    } else {
      const { vel, spin } = launchConditions(this.plan(d, from, lie), ex);
      sim.launch(vel, spin, false);
    }
  }

  /** One ball of the shot pattern: a normal swing, not a perfect one. */
  sample(d: Decision, from: Spot, lie: Lie, withWind: boolean, seed: number): Outcome {
    const random = rng(seed * 977 + 3);
    return this.simulate(d, from, lie, this.naturalError(d, from, lie, random, 1), withWind ? this.cond : this.still, seed);
  }

  naturalError(d: Decision, from: Spot, lie: Lie, random: () => number, scale: number): Execution {
    if (isPutt(d)) {
      const pin = this.course.pin, k = scale * this.who.putt * puttScatter(d.club, Math.hypot(pin.x - from.x, pin.z - from.z));
      return { power: gaussian(random) * 0.022 * k, face: gaussian(random) * 0.42 * k, path: 0, strike: 1 };
    }
    const e = randomExecution(this.plan(d, from, lie), random);
    return { power: e.power * scale, face: e.face * scale, path: e.path * scale, strike: 1 - (1 - e.strike) * scale };
  }

  /** Rolling path of a putt as aimed, for the full-help setting. It reads the slopes, but nobody can read the lumps of a poor green. */
  puttPath(d: Decision, from: Spot, lie: Lie): Spot[] {
    const sim = new BallSim(this.course, { ...this.cond, poor: false });
    sim.place(from.x, from.z, from.y);
    this.strike(sim, d, from, lie, PERFECT);
    const out: Spot[] = [{ x: from.x, z: from.z }];
    while (sim.moving && out.length < 400) { sim.advance(1 / 30); out.push({ x: sim.pos.x, z: sim.pos.z }); }
    return out;
  }

  headingTo(from: Spot, to: Spot): number { return (Math.atan2(to.x - from.x, from.z - to.z) * 180) / Math.PI; }

  allowedTypes(club: Club, lie: Lie): ShotType[] { return SHOT_TYPES.filter((t) => (lie.surface !== 'green' || t.id === 'roll') && t.allowed(club, lie.surface)); }

  /** The longest club worth trying from a lie. */
  private longest(lie: Lie): Club {
    if (this.cond.deepRough && ['rough', 'native', 'prairie'].includes(lie.surface) && lie.speed < 0.7) return CLUBS.find((c) => c.id === (lie.speed < 0.5 ? 'gw' : '9i'))!;
    const id = lie.surface === 'tee' ? 'dr' : lie.surface === 'prairie' && lie.speed < 0.75 ? (lie.speed < 0.5 ? 'gw' : '9i') : lie.surface === 'sand' || (lie.surface === 'waste' && lie.speed < 0.85) ? '8i' : lie.surface === 'waste' ? '6i' : lie.speed > 0.97 ? '3w' : lie.speed > 0.9 ? 'hy' : '7i';
    return CLUBS.find((c) => c.id === id)!;
  }
  /** How far a full shot usually runs on down the hole. */
  private run(club: Club): number { const links = this.course.links && !this.course.parkland(this.course.greenCentre.x, this.course.greenCentre.z); return club.loft < 25 ? (links ? 18 : 12) : links ? 8 : 5; }
  /** True when the green is within reach of the longest club worth trying. */
  reaches(from: Spot, lie: Lie): boolean {
    const pin = this.course.pin;
    return lie.surface === 'green' || lie.surface === 'carpet' || Math.hypot(pin.x - from.x, pin.z - from.z) < this.stockCarry(this.longest(lie), SHOT_TYPES[0], 1, lie) + 12;
  }

  /** Where the usual line is blocked: the shot that stays in play and leaves the least of the hole, however far sideways it goes. */
  private wayOut(from: Spot, lie: Lie, line: number): Decision | null {
    let best: Decision | null = null, least = this.course.hole.left(from) + 5;
    for (const id of ['dr', '3w', '5i', '8i', 'pw']) {
      const club = CLUBS.find((c) => c.id === id)!; if (club.loft < this.longest(lie).loft) continue;
      for (let off = -48; off <= 48; off += 4) {
        const d: Decision = { club, type: SHOT_TYPES[0], shape: 0, power: 1, pace: 1, aim: line + off };
        if (!this.safety(d, from, lie)) continue;
        const { end, mode } = this.simulate(d, from, lie, PERFECT, this.still); if (mode === 'water' || mode === 'ob') continue;
        const left = this.course.hole.left(end) + ({ fairway: 0, prairie: 60 }[this.course.surface(end.x, end.z) as string] ?? 12) + ([-2.5, 2.5].some((miss) => !this.safety({ ...d, aim: d.aim + miss }, from, lie)) ? 25 : 0);
        if (left < least) { least = left; best = d; }
      }
    }
    return best;
  }

  /** A sensible starting point. It reads the yardage and the line of the hole, and nothing else. */
  firstGuess(from: Spot, lie: Lie): Decision {
    const pin = this.course.pin, dist = Math.hypot(pin.x - from.x, pin.z - from.z), aim = this.headingTo(from, pin);
    if (!this.reaches(from, lie)) {
      const club = this.longest(lie), run = this.run(club), line = this.headingTo(from, this.course.hole.toward(from, this.stockCarry(club, SHOT_TYPES[0], 1, lie) + run));
      const plan = (aim: number): Decision => ({ club, type: SHOT_TYPES[0], shape: 0, power: 1, pace: 1, aim });
      // Stay near the line, but lean away from trees and water that a slight miss would find, and toward the fairway.
      let best = line, most = -1;
      for (const off of [0, 1.5, -1.5, 3, -3, 4.5, -4.5, 6, -6, 8, -8]) {
        const worth = [-2.5, 0, 2.5].reduce((n, miss) => n + this.safety(plan(line + off + miss), from, lie), 0) - Math.abs(off) * 0.08;
        if (worth > most) { most = worth; best = line + off; }
      }
      const usual = plan(best);
      return this.prudent(most > 1.2 && !this.clips(usual, from, lie) ? usual : this.wayOut(from, lie, line) ?? usual, from, lie);
    }
    const base = { aim, shape: 0, power: 1, pace: Math.max(1, dist * 1.08) };
    if (lie.surface === 'green' || lie.surface === 'carpet' || (lie.surface === 'fringe' && dist < 14)) return { ...base, club: PUTTER, type: SHOT_TYPES[0] };
    const by = (id: string) => CLUBS.find((c) => c.id === id)!;
    const fit = (club: Club, t: ShotType, goal: number, setup = t.setup): Decision => {
      let best = 1, err = Infinity;
      for (let p = 0.2; p <= 1.001; p += 0.05) { const e = Math.abs(this.stockCarry(club, t, p, lie, setup) - goal); if (e < err) { err = e; best = p; } }
      return { ...base, club, type: t, setup, power: Math.round(best * 20) / 20 };
    };
    if (lie.surface === 'waste' && dist < 45) return this.settle(fit(by('sw'), typeBy('splash'), dist * 0.8, lie.quality === 'buried' ? { face: -5, ball: -2, hands: 1 } : { face: 12, ball: 1, hands: 0 }), from, lie);
    if (lie.surface === 'sand' && dist < 45) return this.settle(fit(by('sw'), typeBy('splash'), dist * 0.8, lie.quality === 'clean' ? undefined : { face: -5, ball: -2, hands: 1 }), from, lie);
    if (dist < 25) return this.settle(fit(by('gw'), typeBy('chip'), dist * 0.5), from, lie);
    if (dist < 62 && this.stockCarry(by('sw'), typeBy('pitch'), 1, lie) > dist * 0.95) return this.settle(fit(by('sw'), typeBy('pitch'), dist * 0.92), from, lie);
    let pick = CLUBS[0], gap = Infinity;
    for (const c of CLUBS) {
      if (c === PUTTER) continue;
      const g = Math.abs(this.stockCarry(c, SHOT_TYPES[0], 1, lie) + (c.loft < 25 ? 15 : 0) - dist);  // the long clubs run on
      if (g < gap) { gap = g; pick = c; }
    }
    const straight: Decision = { ...base, club: pick, type: SHOT_TYPES[0] };
    if (pick.id === 'lw') return this.settle(fit(pick, SHOT_TYPES[0], Math.min(dist, this.stockCarry(pick, SHOT_TYPES[0], 1, lie))), from, lie);
    // Straight over the woods inside a corner, a perfect strike clears what one real one in three hits.
    const bend = this.course.hole.left(from) > dist + 8 && this.clips(straight, from, lie, 2) ? this.round(from, lie) : null;
    const d = bend ?? (this.safety(straight, from, lie) ? straight : this.wayOut(from, lie, aim) ?? straight);
    return this.prudent(d, from, lie);
  }

  /** The swing length that sends this shot `dist` metres on level ground, roll included for a short one. */
  lengthFor(d: Decision, lie: Lie, dist: number): number {
    const reach = (power: number): number => { if (!d.type.setup) return this.stockCarry(d.club, d.type, power, lie); const t = this.touch({ ...d, power }, lie); return t.carry + t.roll; };
    let low = 0.12, high = 1; if (reach(high) <= dist) return high;
    for (let i = 0; i < 7; i++) { const mid = (low + high) / 2; if (reach(mid) < dist) low = mid; else high = mid; }
    return Math.round(high * 50) / 50;
  }

  /** A short shot, or another one when it would roll back off the green, run away past the hole or find water: the one whose ordinary strikes stay closest on average. */
  private settle(d: Decision, from: Spot, lie: Lie): Decision {
    const pin = this.course.pin, dist = Math.hypot(pin.x - from.x, pin.z - from.z);
    const left = (o: Outcome): number => (this.dry(o) ? Math.hypot(pin.x - o.end.x, pin.z - o.end.z) : dist + 20);
    const usual = (d: Decision): number => [1, 2, 3, 4, 5, 6].reduce((sum, seed) => sum + left(this.sample(d, from, lie, false, seed)) / 6, 0);
    let best = d, least = usual(d);
    if (least < Math.max(5, dist * 0.45)) return d;
    const others: { d: Decision; left: number }[] = [];
    for (const club of CLUBS.filter((c) => ['gw', 'sw', 'lw'].includes(c.id))) for (const type of this.allowedTypes(club, lie)) for (let k = 4; k <= 20; k += 2) {
      const carry = this.stockCarry(club, type, k / 20, lie); if (carry < dist * 0.35 || carry > dist * 1.25) continue;
      const other: Decision = { ...d, club, type, setup: type.setup, power: k / 20 }; others.push({ d: other, left: left(this.simulate(other, from, lie, PERFECT, this.still)) });
    }
    for (const o of others.sort((a, b) => a.left - b.left).slice(0, 6)) { const n = usual(o.d); if (n < least - 0.5) { least = n; best = o.d; } }
    return best;
  }

  /** True when half of a player's ordinary swings would catch a tree on the way out, though a perfect one slips past. */
  private clips(d: Decision, from: Spot, lie: Lie, often = 3): boolean {
    let hits = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const sim = new BallSim(this.course, this.still, seed); let hit = false;
      sim.place(from.x, from.z, from.y); sim.onEvent = (e) => { hit ||= e.kind === 'tree'; };
      this.strike(sim, d, from, lie, this.naturalError(d, from, lie, rng(seed * 977 + 3), 1));
      while (sim.moving && !hit && !sim.firstLanding && Math.hypot(sim.pos.x - from.x, sim.pos.z - from.z) < 130) sim.advance(1 / 30);
      if (hit) hits++;
    }
    return hits >= often;
  }

  /** The shot itself, or a shorter one when it finds water at least as often as not. */
  private prudent(d: Decision, from: Spot, lie: Lie): Decision {
    const wet = [1, 2, 3, 4, 5, 6].filter((seed) => !this.dry(this.sample(d, from, lie, false, seed))).length;
    return wet >= 3 ? this.layUp(from, lie, d.club) ?? (lie.surface === 'rock' ? this.wayOut(from, lie, d.aim) : null) ?? d : d;
  }

  /** The full shot that comes to rest nearest the next corner, for a player who won't go over the trees inside it. */
  private round(from: Spot, lie: Lie): Decision | null {
    const at = this.course.hole.corner(from), far = Math.hypot(at.x - from.x, at.z - from.z); let best: Decision | null = null, least = 25;
    for (const club of CLUBS) {
      if (club === PUTTER || club.loft < this.longest(lie).loft) continue;
      const d: Decision = { club, type: SHOT_TYPES[0], shape: 0, power: 1, pace: 1, aim: this.headingTo(from, at) }, off = Math.abs(this.stockCarry(club, SHOT_TYPES[0], 1, lie) + this.run(club) - far);
      if (off < least && [-2.5, 0, 2.5].every((miss) => this.safety({ ...d, aim: d.aim + miss }, from, lie) > 0)) { least = off; best = d; }
    }
    return best;
  }

  /** The longest shot down the line of the hole that stays dry and in play on a slight miss either way. */
  private layUp(from: Spot, lie: Lie, below: Club): Decision | null {
    for (const club of CLUBS.slice(CLUBS.indexOf(below) + 1)) {
      if (club === PUTTER || club.loft > 50) break;
      const carry = this.stockCarry(club, SHOT_TYPES[0], 1, lie), run = this.run(club);
      const d: Decision = { club, type: SHOT_TYPES[0], shape: 0, power: 1, pace: 1, aim: this.headingTo(from, this.course.hole.toward(from, carry + run)) };
      if ([-2.5, 0, 2.5].every((miss) => this.safety({ ...d, aim: d.aim + miss }, from, lie) > 0 && this.dry(this.simulate({ ...d, aim: d.aim + miss }, from, lie, PERFECT, this.still)))) return d;
    }
    return null;
  }
  private dry(o: Outcome): boolean { return o.mode !== 'water' && o.mode !== 'ob' && !this.onShore(o.end); }
  /** Down on the beach or the rocks of a sea coast, which is as good as lost. */
  private onShore(p: Spot): boolean { return (this.course.shore || this.course.dunes) && ['rock', 'waste'].includes(this.course.surface(p.x, p.z)); }

  /** What a rangefinder and a yardage book would tell you about the shot being planned. */
  numbers(from: Spot, d: Decision, lie: Lie): { label: string; value: string }[] {
    const c = this.course, pin = c.pin, dist = Math.hypot(pin.x - from.x, pin.z - from.z), yd = (m: number) => `${Math.round(m / YARD)}`;
    const rise = (c.height(pin.x, pin.z) - c.height(from.x, from.z)) / FOOT, height = { label: 'Green', value: Math.abs(rise) < 0.5 ? 'level' : `${Math.abs(rise).toFixed(0)} ft ${rise > 0 ? 'up' : 'down'}` };
    if (!this.reaches(from, lie)) return this.positional(from, d, lie, yd);
    const fx = (pin.x - from.x) / dist, fz = (pin.z - from.z) / dist;
    let front = 0, back = 0, wetEnd = 0;
    for (let s = 0.5; s < dist + 45; s += 0.5) {
      const x = from.x + fx * s, z = from.z + fz * s;
      if (c.fields.green.bilinear(x, z) > 0 && Math.hypot(x - c.greenCentre.x, z - c.greenCentre.z) < 25) { if (!front) front = s; back = s; }
      if (s < dist && c.fields.water.bilinear(x, z) > 0) wetEnd = s;
    }
    const out = [{ label: 'Pin', value: yd(dist) }];
    if (front) out.push({ label: 'Front', value: yd(front) }, { label: 'Back', value: yd(back) });
    if (wetEnd) out.push({ label: 'Clear water', value: yd(wetEnd) });
    out.push(height);
    return out;
  }

  /** For a shot that cannot reach the green: what lies along the line it is aimed on, and what it would leave. */
  private positional(from: Spot, d: Decision, lie: Lie, yd: (m: number) => string): { label: string; value: string }[] {
    const c = this.course, a = (d.aim * Math.PI) / 180, fx = Math.sin(a), fz = -Math.cos(a), carry = this.stockCarry(d.club, d.type, d.power, lie, d.setup), limit = Math.max(carry + 45, 200);
    let fairwayEnd = 0; const water = [0, 0], sand = [0, 0];
    for (let s = 10; s < limit; s++) {
      const x = from.x + fx * s, z = from.z + fz * s;
      if (c.fields.fairway.bilinear(x, z) > 0) fairwayEnd = s;
      for (const [f, span] of [[c.fields.water, water], [c.fields.sand, sand]] as const) if (f.bilinear(x, z) > 0) { if (!span[0]) span[0] = s; if (s - span[1] < 25 || !span[1]) span[1] = s; }
    }
    const rise = (c.height(c.pin.x, c.pin.z) - c.height(from.x, from.z)) / FOOT;
    const rest = { x: from.x + fx * (carry + 10), z: from.z + fz * (carry + 10) };
    const out = [{ label: 'Pin', value: yd(c.hole.left(from)) }, { label: 'Leaves', value: yd(Math.hypot(c.pin.x - rest.x, c.pin.z - rest.z)) }];
    if (Math.abs(rise) >= 3) out.push({ label: 'Green', value: `${Math.abs(rise).toFixed(0)} ft ${rise > 0 ? 'up' : 'down'}` });
    if (water[0]) out.push({ label: 'Water', value: `${yd(water[0])} to ${yd(water[1])}` });
    if (sand[0]) out.push({ label: 'Bunker', value: `${yd(sand[0])} to ${yd(sand[1])}` });
    if (fairwayEnd && fairwayEnd < limit - 2) out.push({ label: 'Fairway ends', value: yd(fairwayEnd) });
    return out;
  }

  /** The level, windless distance this shot plays. */
  playsLike(d: Decision, from: Spot, lie: Lie): number {
    const pin = this.course.pin, dist = Math.hypot(pin.x - from.x, pin.z - from.z);
    const o = this.simulate({ ...d, aim: this.headingTo(from, pin), shape: 0 }, from, lie, PERFECT, this.cond);
    return dist + this.stockCarry(d.club, d.type, d.power, lie, d.setup) - Math.hypot(o.carry.x - from.x, o.carry.z - from.z);
  }
  /** How far the planned shot carries in today's wind over this ground. */
  carryToday(d: Decision, from: Spot, lie: Lie): number {
    const o = this.simulate(d, from, lie, PERFECT, this.cond);
    return Math.hypot(o.carry.x - from.x, o.carry.z - from.z);
  }
}
