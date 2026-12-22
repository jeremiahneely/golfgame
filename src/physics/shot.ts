import { BALL_RADIUS, MPH, gaussian, type SurfaceId, type V3 } from './types';
import type { BallSim } from './ball';
import type { Player } from './player';

export interface Club {
  id: string; name: string; short: string;
  /** Ball speed (mph), launch (degrees) and spin (rpm) for a full, clean strike. */
  ballSpeed: number; launch: number; spin: number; loft: number;
}

/** Launch figures follow the PGA Tour averages; a Player's `speed` scales them down. */
export const CLUBS: readonly Club[] = [
  { id: 'dr', name: 'Driver', short: 'Dr', ballSpeed: 167, launch: 12, spin: 2600, loft: 10 },
  { id: '3w', name: '3 wood', short: '3w', ballSpeed: 158, launch: 9.2, spin: 3655, loft: 15 },
  { id: '5w', name: '5 wood', short: '5w', ballSpeed: 152, launch: 9.4, spin: 4350, loft: 18 },
  { id: 'hy', name: 'Hybrid', short: 'Hy', ballSpeed: 146, launch: 10.2, spin: 4437, loft: 20 },
  { id: '4i', name: '4 iron', short: '4i', ballSpeed: 137, launch: 11, spin: 4836, loft: 22 },
  { id: '5i', name: '5 iron', short: '5i', ballSpeed: 132, launch: 12.1, spin: 5361, loft: 25 },
  { id: '6i', name: '6 iron', short: '6i', ballSpeed: 127, launch: 14.1, spin: 6231, loft: 28 },
  { id: '7i', name: '7 iron', short: '7i', ballSpeed: 120, launch: 16.3, spin: 7097, loft: 32 },
  { id: '8i', name: '8 iron', short: '8i', ballSpeed: 115, launch: 18.1, spin: 7998, loft: 36 },
  { id: '9i', name: '9 iron', short: '9i', ballSpeed: 109, launch: 20.4, spin: 8647, loft: 41 },
  { id: 'pw', name: 'Pitching wedge', short: 'PW', ballSpeed: 102, launch: 24.2, spin: 9304, loft: 46 },
  { id: 'gw', name: 'Gap wedge', short: 'GW', ballSpeed: 96, launch: 26, spin: 9700, loft: 50 },
  { id: 'sw', name: 'Sand wedge', short: 'SW', ballSpeed: 88, launch: 29, spin: 10000, loft: 55 },
  { id: 'lw', name: 'Lob wedge', short: 'LW', ballSpeed: 78, launch: 32, spin: 10200, loft: 60 },
  { id: 'pt', name: 'Putter', short: 'Pt', ballSpeed: 0, launch: 0, spin: 0, loft: 3 },
];
export const PUTTER = CLUBS[CLUBS.length - 1];

export type ShotTypeId = 'full' | 'knockdown' | 'pitch' | 'chip' | 'flop' | 'splash';
export interface ShotType {
  id: ShotTypeId; name: string; hint: string;
  speed: number; spin: number;
  launch(club: Club): number;
  /** Multiplier on how much mis-hits are punished. */
  risk: number;
  allowed(club: Club, lie: SurfaceId): boolean;
}
const wedge = (c: Club) => c.loft >= 46;

export const SHOT_TYPES: readonly ShotType[] = [
  {
    id: 'full', name: 'Full', hint: 'Stock flight', speed: 1, spin: 1, risk: 1,
    launch: (c) => c.launch, allowed: (c) => c !== PUTTER,
  },
  {
    id: 'knockdown', name: 'Knockdown', hint: 'Lower, less wind, more run', speed: 0.93, spin: 0.78, risk: 0.85,
    launch: (c) => c.launch * 0.7, allowed: (c, l) => c !== PUTTER && c.loft >= 20 && c.loft < 52 && l !== 'sand',
  },
  {
    id: 'pitch', name: 'Pitch', hint: 'Part swing, soft landing', speed: 0.66, spin: 0.72, risk: 0.9,
    launch: (c) => c.launch + 5, allowed: (c, l) => wedge(c) && l !== 'sand',
  },
  {
    id: 'chip', name: 'Chip', hint: 'Low, lands early and runs', speed: 0.42, spin: 0.38, risk: 0.7,
    launch: (c) => c.loft * 0.5, allowed: (c, l) => c.loft >= 32 && l !== 'sand',
  },
  {
    id: 'flop', name: 'Flop', hint: 'High and soft, easy to miss', speed: 0.6, spin: 0.75, risk: 2,
    launch: (c) => c.loft - 6, allowed: (c, l) => c.loft >= 55 && l !== 'sand',
  },
  {
    id: 'splash', name: 'Splash', hint: 'Greenside sand shot', speed: 0.52, spin: 0.6, risk: 1.3,
    launch: (c) => c.loft - 14, allowed: (c, l) => c.loft >= 50 && l === 'sand',
  },
];

export type LieQuality = 'clean' | 'sitting-up' | 'normal' | 'flier' | 'buried' | 'plugged';
export interface Lie {
  surface: SurfaceId; quality: LieQuality; label: string;
  speed: number; spin: number; launch: number;
  /** Multiplier on dispersion. */
  spread: number;
}

/** Judges the lie. `random` decides how the ball has settled in long grass. */
export function judgeLie(surface: SurfaceId, impact: number, random: () => number): Lie {
  const make = (quality: LieQuality, label: string, speed: number, spin: number, launch: number, spread: number): Lie =>
    ({ surface, quality, label, speed, spin, launch, spread });
  switch (surface) {
    case 'tee': return make('clean', 'Tee', 1, 1, 0, 1);
    case 'green': return make('clean', 'Green', 1, 1, 0, 1);
    case 'fringe': return make('clean', 'Fringe', 1, 0.97, 0, 1);
    case 'fairway': return make('clean', 'Fairway', 1, 1, 0, 1);
    case 'straw': return make('normal', 'Pine straw', 0.95, 0.85, 0, 1.35);
    case 'native': return random() < 0.6 ? make('normal', 'Native grass', 0.86, 0.6, 0, 1.55) : make('buried', 'Native grass, deep', 0.7, 0.4, -1, 2);
    case 'waste': return random() < 0.65 ? make('normal', 'Desert sand, firm', 0.95, 0.8, 0, 1.25) : make('buried', 'Desert, loose and scrubby', 0.8, 0.5, 0, 1.7);
    case 'path': return make('clean', 'Cart path', 0.98, 0.9, 0, 1.15);
    case 'sand':
      return impact > 15 && random() < 0.6
        ? make('plugged', 'Sand, plugged', 0.62, 0.35, -4, 2.1)
        : make('clean', 'Sand', 0.94, 0.85, 0, 1.4);
    default: {
      const r = random();
      if (r < 0.2) return make('sitting-up', 'Rough, sitting up', 0.98, 0.85, 1, 1.1);
      if (r < 0.45) return make('flier', 'Rough, flier', 1.01, 0.52, 1, 1.35);
      if (r < 0.8) return make('normal', 'Rough', 0.91, 0.62, 0, 1.4);
      return make('buried', 'Rough, buried', 0.76, 0.42, -1, 1.8);
    }
  }
}

/** Everything decided before the swing. Angles in degrees, right is positive. */
export interface ShotPlan {
  player: Player;
  club: Club; type: ShotType; lie: Lie;
  /** Heading of the target line. */
  aim: number;
  /** Fraction of the shot type's full speed. */
  power: number;
  /** -2 strong draw to 2 strong fade. */
  shape: number;
  /** Start-line offset that brings the curve back to the target. */
  shapeOffset: number;
  /** Ground slope at the ball along and across the target line, as rise over run. */
  slopeAlong: number; slopeAcross: number;
}

/** How the strike differed from the plan. */
export interface Execution {
  /** Added to the planned power. */
  power: number;
  /** Degrees open (right) or closed (left). */
  face: number;
  path: number;
  /** 1 is flush; lower loses speed and spin. */
  strike: number;
}
export const PERFECT: Execution = { power: 0, face: 0, path: 0, strike: 1 };

export function randomExecution(plan: ShotPlan, random: () => number): Execution {
  const k = plan.lie.spread * plan.type.risk, p = plan.player;
  // Longer clubs are harder to square up. The driver's low loft then turns the same miss into more curve.
  const length = (0.75 + (60 - plan.club.loft) / 75) * p.aim;
  return {
    power: gaussian(random) * 0.016 * k * p.length,
    face: gaussian(random) * 0.68 * k * length,
    path: gaussian(random) * 0.77 * k * length,
    strike: 1 - Math.abs(gaussian(random)) * 0.02 * k * p.strike,
  };
}

const RAD = Math.PI / 180;

export function launchConditions(plan: ShotPlan, ex: Execution): { vel: V3; spin: V3 } {
  const { club, type, lie } = plan;
  const power = Math.max(0.03, plan.power + ex.power);
  const strike = Math.min(1, Math.max(0.6, ex.strike));
  const speed = club.ballSpeed * MPH * plan.player.speed * type.speed * power * lie.speed * strike;
  // Softer swings launch a touch higher with much less spin.
  const effort = Math.min(1, power);
  const launch = type.launch(club) + lie.launch + (1 - effort) * 3
    + Math.atan(plan.slopeAlong) / RAD * 0.85 - (1 - strike) * 25;
  const rpm = club.spin * type.spin * lie.spin * (0.25 + 0.75 * effort) * (0.5 + 0.5 * strike) * plan.player.speed;
  const spinLoft = Math.max(12, club.loft * 0.95);

  // Ball starts mostly where the face points and curves away from the path.
  const faceToPath = ex.face - ex.path * 0.6 + plan.shape * 2.4;
  const tilt = Math.atan2(Math.sin(faceToPath * RAD), Math.sin(spinLoft * RAD));
  // Ball above the feet (ground rising to the right for a right-hander) goes left.
  const lieKick = -Math.atan(plan.slopeAcross) / RAD * Math.tan(club.loft * RAD) * 0.8;
  const heading = (plan.aim + plan.shapeOffset + lieKick + 0.8 * ex.face + 0.2 * ex.path) * RAD;
  return build(speed, Math.max(2, launch) * RAD, heading, (rpm * Math.PI) / 30, tilt);
}

function build(speed: number, launch: number, heading: number, omega: number, tilt: number): { vel: V3; spin: V3 } {
  const sh = Math.sin(heading), ch = Math.cos(heading);
  const cl = Math.cos(launch), sl = Math.sin(launch);
  const vel = { x: speed * cl * sh, y: speed * sl, z: -speed * cl * ch };
  // Axis perpendicular to flight: right for pure backspin, dipping to curve right.
  const rx = ch, rz = sh;
  const ux = -sl * sh, uy = cl, uz = sl * ch;
  const c = Math.cos(tilt), s = Math.sin(tilt);
  return { vel, spin: { x: omega * (rx * c - ux * s), y: -omega * uy * s, z: omega * (rz * c - uz * s) } };
}

/** Launch speed that rolls a putt `distance` metres on a flat green. */
export function puttSpeed(distance: number, deceleration: number): number {
  // The ball skids first, and reaches a true roll with about 77% of its launch speed.
  return Math.sqrt(2 * deceleration * Math.max(0.05, distance)) * 1.254;
}

export function puttLaunch(speed: number, headingDeg: number): { vel: V3; spin: V3 } {
  const h = headingDeg * RAD;
  const vel = { x: speed * Math.sin(h), y: 0, z: -speed * Math.cos(h) };
  // A good stroke leaves the face with about a fifth of its rolling spin.
  const roll = 0.2 / BALL_RADIUS;
  return { vel, spin: { x: vel.z * roll, y: 0, z: -vel.x * roll } };
}

/** Runs a ball to rest and reports where it went. */
export function runToRest(sim: BallSim, stopAtLanding = false): { carry: V3; end: V3 } {
  while (sim.moving && !(stopAtLanding && sim.firstLanding)) sim.advance(1 / 30);
  const end = { x: sim.pos.x, y: sim.pos.y, z: sim.pos.z };
  return { carry: sim.firstLanding ?? end, end };
}
