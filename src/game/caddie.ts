import type { Course } from '../course/course';
import { BallSim, stimpDeceleration, type BallMode } from '../physics/ball';
import {
  CLUBS, PERFECT, PUTTER, SHOT_TYPES, judgeLie, launchConditions, puttLaunch, puttSpeed, randomExecution, runToRest,
  type Club, type Execution, type Lie, type ShotPlan, type ShotType,
} from '../physics/shot';
import { YARD, gaussian, rng, type Conditions, type V3, type World } from '../physics/types';

/** The player's choices for the next shot. */
export interface Decision {
  club: Club; type: ShotType;
  /** Compass-free heading in degrees; 0 plays straight down the hole. */
  aim: number;
  /** Fraction of a full swing for this shot type. */
  power: number;
  shape: number;
  /** Putting: how far the ball would roll on a level green, in metres. */
  pace: number;
}
export interface Outcome { carry: V3; end: V3; mode: BallMode }
export interface Spot { x: number; z: number }

const FLAT: World = {
  height: () => 0, gradient: (_x, _z, o) => { o.x = 0; o.z = 0; }, surface: () => 'fairway', waterLevel: () => -1e3,
  pin: { x: 1e5, z: 1e5 }, treesNear: () => [], outOfBounds: () => false,
};

export class Caddie {
  private readonly chart = new Map<string, number>();
  constructor(private readonly course: Course, public cond: Conditions) {}

  get still(): Conditions { return { ...this.cond, windX: 0, windZ: 0 }; }

  plan(d: Decision, from: Spot, lie: Lie): ShotPlan {
    const g = { x: 0, y: 0, z: 0 };
    this.course.gradient(from.x, from.z, g);
    const a = (d.aim * Math.PI) / 180, fx = Math.sin(a), fz = -Math.cos(a);
    const plan: ShotPlan = {
      club: d.club, type: d.type, lie, aim: d.aim, power: d.power, shape: d.shape, shapeOffset: 0,
      slopeAlong: g.x * fx + g.z * fz, slopeAcross: g.x * -fz + g.z * fx,
    };
    if (d.shape !== 0) {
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
  stockCarry(club: Club, type: ShotType, power: number, lie: Lie): number {
    const key = `${club.id}|${type.id}|${power.toFixed(2)}|${lie.speed}|${lie.spin}`;
    let v = this.chart.get(key);
    if (v === undefined) {
      const sim = new BallSim(FLAT, this.still);
      sim.place(0, 0);
      const { vel, spin } = launchConditions({ club, type, lie, aim: 0, power, shape: 0, shapeOffset: 0, slopeAlong: 0, slopeAcross: 0 }, PERFECT);
      sim.launch(vel, spin, false);
      v = -runToRest(sim, true).carry.z;
      this.chart.set(key, v);
    }
    return v;
  }

  simulate(d: Decision, from: Spot, lie: Lie, ex: Execution, cond: Conditions, seed = 1): Outcome {
    const sim = new BallSim(this.course, cond, seed);
    sim.place(from.x, from.z);
    this.strike(sim, d, from, lie, ex);
    return { ...runToRest(sim), mode: sim.mode };
  }

  strike(sim: BallSim, d: Decision, from: Spot, lie: Lie, ex: Execution): void {
    if (d.club === PUTTER) {
      const speed = puttSpeed(d.pace, stimpDeceleration(this.cond.stimp)) * (1 + ex.power) * ex.strike;
      const { vel, spin } = puttLaunch(speed, d.aim + ex.face * 0.85 + ex.path * 0.15);
      sim.launch(vel, spin, true);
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
    if (d.club === PUTTER) {
      return { power: gaussian(random) * 0.022 * scale, face: gaussian(random) * 0.42 * scale, path: 0, strike: 1 };
    }
    const e = randomExecution(this.plan(d, from, lie), random);
    return { power: e.power * scale, face: e.face * scale, path: e.path * scale, strike: 1 - (1 - e.strike) * scale };
  }

  /** Rolling path of a putt as aimed, for the full-help setting. */
  puttPath(d: Decision, from: Spot, lie: Lie): Spot[] {
    const sim = new BallSim(this.course, this.cond);
    sim.place(from.x, from.z);
    this.strike(sim, d, from, lie, PERFECT);
    const out: Spot[] = [{ x: from.x, z: from.z }];
    while (sim.moving && out.length < 400) { sim.advance(1 / 30); out.push({ x: sim.pos.x, z: sim.pos.z }); }
    return out;
  }

  headingTo(from: Spot, to: Spot): number { return (Math.atan2(to.x - from.x, from.z - to.z) * 180) / Math.PI; }

  allowedTypes(club: Club, lie: Lie): ShotType[] { return SHOT_TYPES.filter((t) => t.allowed(club, lie.surface)); }

  /** A sensible starting point. It reads the yardage and nothing else. */
  firstGuess(from: Spot, lie: Lie): Decision {
    const pin = this.course.pin, dist = Math.hypot(pin.x - from.x, pin.z - from.z), aim = this.headingTo(from, pin);
    const base = { aim, shape: 0, power: 1, pace: Math.max(1, dist * 1.08) };
    if (lie.surface === 'green' || (lie.surface === 'fringe' && dist < 14)) return { ...base, club: PUTTER, type: SHOT_TYPES[0] };
    const by = (id: string) => CLUBS.find((c) => c.id === id)!, type = (id: string) => SHOT_TYPES.find((t) => t.id === id)!;
    const fit = (club: Club, t: ShotType, goal: number): Decision => {
      let best = 1, err = Infinity;
      for (let p = 0.2; p <= 1.001; p += 0.05) { const e = Math.abs(this.stockCarry(club, t, p, lie) - goal); if (e < err) { err = e; best = p; } }
      return { ...base, club, type: t, power: Math.round(best * 20) / 20 };
    };
    if (lie.surface === 'sand' && dist < 45) return fit(by('sw'), type('splash'), dist * 0.85);
    if (dist < 25) return fit(by('gw'), type('chip'), dist * 0.5);
    if (dist < 62) return fit(by('sw'), type('pitch'), dist * 0.92);
    let pick = CLUBS[0], gap = Infinity;
    for (const c of CLUBS) {
      if (c === PUTTER) continue;
      const g = Math.abs(this.stockCarry(c, SHOT_TYPES[0], 1, lie) - dist);
      if (g < gap) { gap = g; pick = c; }
    }
    return { ...base, club: pick, type: SHOT_TYPES[0] };
  }

  /** What a rangefinder and a yardage book would tell you. */
  numbers(from: Spot): { label: string; value: string }[] {
    const c = this.course, pin = c.pin, dist = Math.hypot(pin.x - from.x, pin.z - from.z);
    const fx = (pin.x - from.x) / dist, fz = (pin.z - from.z) / dist, yd = (m: number) => `${Math.round(m / YARD)}`;
    let front = 0, back = 0, wetEnd = 0;
    for (let s = 0.5; s < dist + 45; s += 0.5) {
      const x = from.x + fx * s, z = from.z + fz * s;
      if (c.fields.green.bilinear(x, z) > 0 && Math.hypot(x - c.greenCentre.x, z - c.greenCentre.z) < 25) { if (!front) front = s; back = s; }
      if (s < dist && c.fields.water.bilinear(x, z) > 0) wetEnd = s;
    }
    const rise = (c.height(pin.x, pin.z) - c.height(from.x, from.z)) / 0.3048;
    const out = [{ label: 'Pin', value: yd(dist) }];
    if (front) out.push({ label: 'Front', value: yd(front) }, { label: 'Back', value: yd(back) });
    if (wetEnd) out.push({ label: 'Clear water', value: yd(wetEnd) });
    out.push({ label: 'Height', value: Math.abs(rise) < 0.5 ? 'level' : `${Math.abs(rise).toFixed(0)} ft ${rise > 0 ? 'up' : 'down'}` });
    return out;
  }

  /** The level, windless distance this shot plays. */
  playsLike(d: Decision, from: Spot, lie: Lie): number {
    const pin = this.course.pin, dist = Math.hypot(pin.x - from.x, pin.z - from.z);
    const o = this.simulate({ ...d, aim: this.headingTo(from, pin), shape: 0 }, from, lie, PERFECT, this.cond);
    return dist + this.stockCarry(d.club, d.type, d.power, lie) - Math.hypot(o.carry.x - from.x, o.carry.z - from.z);
  }
}
export { judgeLie };
