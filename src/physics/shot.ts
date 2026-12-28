import { BALL_RADIUS, MPH, gaussian, type SurfaceId, type V3 } from './types';
import type { BallSim } from './ball';
import type { Player } from './player';

export interface Club {
  id: string; name: string; short: string;
  /** Ball speed (mph), launch (degrees) and spin (rpm) for a full, clean strike. */
  ballSpeed: number; launch: number; spin: number; loft: number;
  /** Ball speed (mph) for today's average tour player, who is longer than `ballSpeed` says. */
  tour: number;
}

/**
 * A Player's `speed` scales these down. `ballSpeed` is what amateurs are scaled from. `tour` follows Trackman's 2023 PGA
 * Tour averages, with the wedges a little over them because the flight model is short on a wedge.
 */
export const CLUBS: readonly Club[] = [
  { id: 'dr', name: 'Driver', short: 'Dr', ballSpeed: 167, launch: 12, spin: 2600, loft: 10, tour: 171 },
  { id: '3w', name: '3 wood', short: '3w', ballSpeed: 158, launch: 9.2, spin: 3655, loft: 15, tour: 162 },
  { id: '5w', name: '5 wood', short: '5w', ballSpeed: 152, launch: 9.4, spin: 4350, loft: 18, tour: 156 },
  { id: 'hy', name: 'Hybrid', short: 'Hy', ballSpeed: 146, launch: 10.2, spin: 4437, loft: 20, tour: 149 },
  { id: '4i', name: '4 iron', short: '4i', ballSpeed: 137, launch: 11, spin: 4836, loft: 22, tour: 140 },
  { id: '5i', name: '5 iron', short: '5i', ballSpeed: 132, launch: 12.1, spin: 5361, loft: 25, tour: 135 },
  { id: '6i', name: '6 iron', short: '6i', ballSpeed: 127, launch: 14.1, spin: 6231, loft: 28, tour: 130 },
  { id: '7i', name: '7 iron', short: '7i', ballSpeed: 120, launch: 16.3, spin: 7097, loft: 32, tour: 123 },
  { id: '8i', name: '8 iron', short: '8i', ballSpeed: 115, launch: 18.1, spin: 7998, loft: 36, tour: 118 },
  { id: '9i', name: '9 iron', short: '9i', ballSpeed: 109, launch: 20.4, spin: 8647, loft: 41, tour: 112 },
  { id: 'pw', name: 'Pitching wedge', short: 'PW', ballSpeed: 102, launch: 24.2, spin: 9304, loft: 46, tour: 108 },
  { id: 'gw', name: 'Gap wedge', short: 'GW', ballSpeed: 96, launch: 26, spin: 9700, loft: 50, tour: 103 },
  { id: 'sw', name: 'Sand wedge', short: 'SW', ballSpeed: 88, launch: 29, spin: 10000, loft: 55, tour: 96 },
  { id: 'lw', name: 'Lob wedge', short: 'LW', ballSpeed: 78, launch: 32, spin: 10200, loft: 60, tour: 86 },
  { id: 'pt', name: 'Putter', short: 'Pt', ballSpeed: 0, launch: 0, spin: 0, loft: 3, tour: 0 },
];
export const PUTTER = CLUBS[CLUBS.length - 1];

const wood = (c: Club): boolean => c.loft <= 18;
/** How widely this golfer scatters with this club. */
const bag = (p: Player, c: Club): number => (wood(c) ? p.driver : c.loft >= 46 ? p.wedges : p.irons);
/** How much of the way from `ballSpeed` to `tour` a golfer goes: all of it at tour level, none from scratch up. */
const touring = (p: Player): number => Math.max(0, Math.min(1, -p.hcp / 5));
/** Ball speed against `Club.ballSpeed`, with this club. */
const pace = (p: Player, c: Club): number => p.speed * (wood(c) ? p.long : 1) * (c.ballSpeed ? 1 + touring(p) * (c.tour / c.ballSpeed - 1) : 1);
/** The extra scatter from where the ball lies, as this golfer feels it. */
const lieSpread = (p: Player, lie: Lie): number => 1 + (lie.spread - 1) * (lie.surface === 'sand' ? p.sand : p.escape);

export type ShotTypeId = 'full' | 'roll' | 'knockdown' | 'chip' | 'pitch' | 'flop' | 'splash';
/** How the golfer sets up to a short shot. */
export interface Setup {
  /** Degrees the face is laid open, or shut when negative. */
  face: number;
  /** Inches the ball sits forward of the middle of the stance, or back when negative. */
  ball: number;
  /** Inches the hands are pressed ahead of their usual place, or held back when negative. */
  hands: number;
}
export const SETUP_RANGE = { face: [-15, 45], ball: [-4, 4], hands: [-3, 3] } as const;

export interface ShotType {
  id: ShotTypeId; name: string; hint: string;
  /** Multipliers on a full strike. Short shots take only `speed`, as a share of full wedge clubhead speed; the setup decides the rest. */
  speed: number; spin: number;
  launch(club: Club): number;
  /** Multiplier on how much mis-hits are punished. */
  risk: number;
  allowed(club: Club, lie: SurfaceId): boolean;
  /** Where a short shot's setup starts. Full swings have none. */
  setup?: Setup;
}
const wedge = (c: Club) => c.loft >= 46;
const short = (id: ShotTypeId, name: string, hint: string, speed: number, risk: number, setup: Setup, allowed: ShotType['allowed']): ShotType =>
  ({ id, name, hint, speed, risk, setup, allowed, spin: 1, launch: (c) => c.launch });

export const SHOT_TYPES: readonly ShotType[] = [
  {
    id: 'full', name: 'Full', hint: 'Stock flight', speed: 1, spin: 1, risk: 1,
    launch: (c) => c.launch, allowed: (c) => c !== PUTTER,
  },
  {
    id: 'knockdown', name: 'Knockdown', hint: 'Lower, less wind, more run', speed: 0.93, spin: 0.78, risk: 0.85,
    launch: (c) => c.launch * 0.7, allowed: (c, l) => c !== PUTTER && c.loft >= 20 && c.loft < 52 && l !== 'sand',
  },
  // A wood used as a putter, on the green.
  { id: 'roll', name: 'Putt', hint: 'A putting stroke with a wood', speed: 1, spin: 1, risk: 1, launch: () => 0, allowed: (c, l) => wood(c) && l === 'green' },
  short('chip', 'Chip', 'Low, lands early and runs', 0.44, 0.75, { face: 0, ball: -1.5, hands: 1 }, (c, l) => c.loft >= 32 && l !== 'sand'),
  short('pitch', 'Pitch', 'Part swing, soft landing', 0.86, 0.85, { face: 5, ball: 0, hands: 0 }, (c, l) => wedge(c) && l !== 'sand'),
  short('flop', 'Flop', 'High and soft, easy to miss', 1, 1.2, { face: 25, ball: 1, hands: 0 }, (c, l) => c.loft >= 50 && l !== 'sand'),
  short('splash', 'Splash', 'The sand throws the ball out', 1, 1.05, { face: 25, ball: 2, hands: 0 }, (c, l) => c.loft >= 46 && (l === 'sand' || l === 'waste')),
];
export const typeBy = (id: ShotTypeId): ShotType => SHOT_TYPES.find((t) => t.id === id)!;

/** A putting stroke: the putter, or a wood used as one. */
export const isPutt = (d: { club: Club; type: ShotType }): boolean => d.club === PUTTER || d.type.id === 'roll';
/** Length of putt, in metres, past which a putter stroke is being forced and grows hard to control. */
export const PUTTER_COMFORT = 18;
/** How widely a putt of `length` metres scatters, against a short one with the putter. A wood covers any distance with the same easy stroke. */
export const puttScatter = (club: Club, length: number): number => (club === PUTTER ? 1 + Math.min(1.2, Math.max(0, length - PUTTER_COMFORT) / 20) : 1.25);
/** How far past the mark on the meter a wood can be swung before the ball hops. More loft, less room. */
export const hopRoom = (club: Club): number => 0.12 - (club.loft - 10) * 0.005;
/** How hard the ball hops, from 0 rolling to 1, for a stroke `over` the meter's limit. */
export const hopOf = (over: number): number => (over > 0 ? Math.min(1, 0.35 + over * 6) : 0);

export type LieQuality = 'clean' | 'sitting-up' | 'normal' | 'flier' | 'buried' | 'plugged';
export interface Lie {
  surface: SurfaceId; quality: LieQuality; label: string;
  speed: number; spin: number; launch: number;
  /** Multiplier on dispersion. */
  spread: number;
}

/** Judges the lie. `random` decides how the ball has settled in long grass. */
export function judgeLie(surface: SurfaceId, impact: number, random: () => number, deepRough = false): Lie {
  const make = (quality: LieQuality, label: string, speed: number, spin: number, launch: number, spread: number): Lie =>
    deepRough && (surface === 'native' || surface === 'prairie')
      ? { surface, quality, label, speed: speed * 0.87, spin: spin * 0.8, launch: launch - 0.5, spread: spread * 1.18 }
      : { surface, quality, label, speed, spin, launch, spread };
  if (deepRough && surface === 'rough') {
    const r = random();
    if (r < 0.1) return make('sitting-up', 'Championship rough, sitting up', 0.87, 0.60, 0.5, 1.5);
    if (r < 0.18) return make('flier', 'Championship rough, flier', 0.94, 0.38, 1, 1.75);
    if (r < 0.45) return make('normal', 'Heavy championship rough', 0.74, 0.42, 0, 1.9);
    return make('buried', 'Championship rough, buried', 0.58, 0.25, -2, 2.4);
  }
  switch (surface) {
    case 'tee': return make('clean', 'Tee', 1, 1, 0, 1);
    case 'carpet': return make('clean', 'Carpet', 1, 1, 0, 1);
    case 'green': return make('clean', 'Green', 1, 1, 0, 1);
    case 'fringe': return make('clean', 'Fringe', 1, 0.97, 0, 1);
    case 'fairway': return make('clean', 'Fairway', 1, 1, 0, 1);
    case 'straw': return make('normal', 'Pine straw', 0.95, 0.85, 0, 1.35);
    case 'native': return random() < 0.6 ? make('normal', 'Native grass', 0.86, 0.6, 0, 1.55) : make('buried', 'Native grass, deep', 0.7, 0.4, -1, 2);
    case 'prairie': {
      const r = random();
      if (r < 0.28) return make('normal', 'Prairie grass, held up', 0.82, 0.45, 1, 1.75);
      if (r < 0.7) return make('buried', 'Deep in prairie grass', 0.6, 0.32, 0, 2.2);
      return make('buried', 'Tangled in prairie grass', 0.42, 0.22, 0, 2.6);
    }
    // Fine gravel, which gives like sand but lies thinner and gets between club and ball.
    case 'waste': return random() < (impact > 15 ? 0.35 : 0.65) ? make('normal', 'Desert gravel', 0.92, 0.72, 0, 1.45) : make('buried', 'Desert gravel, sitting down', 0.78, 0.45, -1, 1.85);
    case 'rock': return random() < 0.55 ? make('normal', 'On the rocks', 0.82, 0.6, 0, 1.9) : make('buried', 'Down among the rocks', 0.55, 0.35, 0, 2.6);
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
  /** Short shots only. The type's own setup when left out. */
  setup?: Setup;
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
  /** A wood putt swung too hard, from 0 to 1. */
  hop?: number;
}
export const PERFECT: Execution = { power: 0, face: 0, path: 0, strike: 1 };

export function randomExecution(plan: ShotPlan, random: () => number): Execution {
  const p = plan.player, k = lieSpread(p, plan.lie) * riskOf(plan), own = bag(p, plan.club);
  // Longer clubs are harder to square up. The driver's low loft then turns the same miss into more curve.
  const length = (0.75 + (60 - plan.club.loft) / 75) * p.aim * own;
  // A slice grows with the length of the club, and a short shot has none.
  const slice = (plan.type.setup || plan.club === PUTTER ? 0 : p.slice * Math.max(0.2, (50 - plan.club.loft) / 40)) * (p.left ? -1 : 1);
  // Jittery hands matter where the swing is small.
  const shake = plan.type.setup ? 1 + 1.3 * (p.jitter ?? 0) : 1;
  return {
    power: gaussian(random) * 0.016 * k * p.length * (plan.club.loft >= 46 ? p.wedges : 1) * shake,
    face: gaussian(random) * 0.68 * k * length * shake + slice * 0.35,
    path: gaussian(random) * 0.77 * k * length * shake - slice,
    strike: 1 - Math.abs(gaussian(random)) * 0.02 * k * p.strike * shake,
  };
}

const RAD = Math.PI / 180;

// ---------------------------------------------------------------- short game

/** What a setup does to the clubhead as it meets the ball. Angles in degrees. */
export interface Delivery {
  /** Loft on the face at impact, and how steeply the head comes down. */
  loft: number; descent: number;
  /** How the sole suits the ground: below 0 it digs, above 0 it skids, and past half way either is trouble. */
  sit: number;
  /** Grip of face on ball: about 0.29 from a clean lie, less with grass or sand between. */
  grip: number;
  /** Share of the clubhead's speed that survives the lie. */
  through: number;
}
/** From the clubhead up to the hands, in inches. */
const HANDS_UP = 34;
/** The bounce that suits each kind of ground, and how far from it still works. */
function sole(lie: Lie): [suits: number, slack: number] {
  switch (lie.surface) {
    case 'sand': return lie.quality === 'clean' ? [19, 15] : [3, 12];
    case 'rough': case 'native': case 'prairie': case 'straw': return lie.quality === 'buried' ? [7, 13] : [12, 15];
    case 'waste': return lie.quality === 'buried' ? [7, 13] : [14, 14];
    case 'rock': return [8, 10];
    case 'path': return [3, 11];
    default: return [8, 12];
  }
}

export function deliver(club: Club, lie: Lie, setup: Setup): Delivery {
  const { face, ball, hands } = setup, open = face * RAD, loft = club.loft * RAD, lay = 64 * RAD;
  // The face turns about the shaft, which leans at the lie angle, so opening it adds a little under half a degree of loft for each degree.
  const up = Math.sin(loft) * (Math.cos(open) + Math.sin(lay) ** 2 * (1 - Math.cos(open))) + Math.cos(lay) * Math.cos(loft) * Math.sin(open);
  const lean = Math.atan((hands - ball) / HANDS_UP) / RAD, descent = Math.min(16, Math.max(0, 6.5 - 1.4 * ball + 0.5 * hands));
  const steep = descent - 6.5, grass = 1 - lie.spin, [suits, slack] = sole(lie);
  return {
    loft: Math.max(8, Math.asin(Math.min(1, up)) / RAD - 5 - lean), descent,
    sit: Math.max(-1.6, Math.min(1.6, (10 + 0.35 * face - lean - suits) / slack)),
    // Coming down steeply leaves less grass between face and ball.
    grip: Math.min(0.29, 0.285 * lie.spin ** 1.2 * (1 + steep * 0.09 * grass)),
    through: Math.min(1.02, 1 - (1 - lie.speed) * (1 - steep * 0.07)),
  };
}

/** How much a miss is punished: for a short shot, the setup decides. */
export function riskOf(plan: Pick<ShotPlan, 'club' | 'type' | 'lie' | 'setup'>): number {
  const setup = plan.setup ?? plan.type.setup; if (!setup) return plan.type.risk;
  const { sit } = deliver(plan.club, plan.lie, setup);
  return plan.type.risk * (0.85 + (Math.abs(setup.face) / 45) * 0.55 + (Math.abs(setup.ball - setup.hands) / 7) * 0.25 + Math.max(0, Math.abs(sit) - 0.5));
}

/** Clubhead speed of a full wedge swing by a tour player, in m/s. */
const WEDGE_SPEED = 36;
/** Bounce between a wedge face and a ball, and the share of the head's momentum the ball takes. */
const SPRING = 1.78 * 0.867;

/**
 * A wedge meeting the ball, as an impact between a lofted face and a ball that it grips or slips on. With a face that
 * grips well this gives the launch and spin of the 30 yard pitches in golf.com's launch monitor study: 49 degrees of loft
 * coming down at 8 sends the ball off at 33 degrees with about 4,700 rpm.
 */
function touch(plan: ShotPlan, setup: Setup, ex: Execution): { speed: number; launch: number; omega: number; tilt: number } {
  const { lie } = plan, d = deliver(plan.club, lie, setup), miss = 1 - Math.min(1, Math.max(0.6, ex.strike)), thin = d.sit > 0;
  // A sole that digs hits it fat and short. One that skids catches it thin: low, hot and with little spin.
  let head = WEDGE_SPEED * plan.type.speed * Math.max(0.03, plan.power + ex.power) * pace(plan.player, plan.club) * d.through * (thin ? 1 + miss * 0.4 : 1 - miss * 2);
  let normal: number, along: number, launch: number;
  if (lie.surface === 'sand' || (lie.surface === 'waste' && plan.type.id === 'splash')) {
    // The club never touches the ball: it goes in behind, and a cushion of sand carries the ball out. More sand is softer and spins less.
    const dug = lie.quality === 'plugged' || lie.quality === 'buried', cushion = Math.max(0.35, 1 + 0.13 * setup.ball - 0.008 * setup.face), stuck = dug ? Math.max(0, d.sit) : 0;
    head *= (0.86 - 0.2 * cushion) * (1 - 0.35 * Math.min(1, stuck)) * (1 - 0.011 * Math.max(0, d.loft - 45));
    launch = d.loft * 0.78 - 4 * cushion; normal = head; along = head * Math.max(0.05, 0.42 - 0.2 * cushion) * (dug ? 0.4 : 1);
  } else {
    const across = (d.loft + d.descent) * RAD; normal = head * Math.cos(across) * SPRING;
    const stick = 0.364 * head * Math.sin(across), slip = d.grip * normal; along = (stick ** -4 + slip ** -4) ** -0.25;
    launch = d.loft - Math.atan(along / normal) / RAD;
  }
  if (thin) { launch -= miss * 130; along *= 1 - miss * 1.5; }
  // The body lines up left of the target to let an open face point at it, so the club cuts across the ball.
  return { speed: Math.hypot(normal, along), launch, omega: (2.2 * along) / BALL_RADIUS, tilt: Math.atan(Math.sin((setup.face * 0.4 * (plan.player.left ? -1 : 1) + ex.face - ex.path * 0.6) * RAD)) };
}

export function launchConditions(plan: ShotPlan, ex: Execution): { vel: V3; spin: V3 } {
  const { club, type, lie } = plan, setup = plan.setup ?? type.setup;
  // Ball above the feet (ground rising to the right for a right-hander) goes left.
  const lieKick = -Math.atan(plan.slopeAcross) / RAD * Math.tan(Math.min(60, club.loft) * RAD) * 0.8;
  const heading = (plan.aim + plan.shapeOffset + lieKick + 0.8 * ex.face + 0.2 * ex.path) * RAD, uphill = Math.atan(plan.slopeAlong) / RAD * 0.85;
  if (setup) { const t = touch(plan, setup, ex); return build(t.speed, Math.max(2, t.launch + lie.launch + uphill) * RAD, heading, t.omega, t.tilt); }
  const power = Math.max(0.03, plan.power + ex.power);
  const strike = Math.min(1, Math.max(0.6, ex.strike));
  const speed = club.ballSpeed * MPH * pace(plan.player, club) * type.speed * power * lie.speed * strike;
  // Softer swings launch a touch higher with much less spin.
  const effort = Math.min(1, power);
  const launch = type.launch(club) * plan.player.flight + lie.launch + (1 - effort) * 3
    + uphill - (1 - strike) * 25;
  const rpm = club.spin * type.spin * lie.spin * (0.25 + 0.75 * effort) * (0.5 + 0.5 * strike) * pace(plan.player, club);
  const spinLoft = Math.max(12, club.loft * 0.95);

  // Ball starts mostly where the face points and curves away from the path.
  const faceToPath = ex.face - ex.path * 0.6 + plan.shape * 2.4;
  const tilt = Math.atan2(Math.sin(faceToPath * RAD), Math.sin(spinLoft * RAD));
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

/** `hop` sends the ball off the face into the air instead of along the grass. */
export function puttLaunch(speed: number, headingDeg: number, hop = 0): { vel: V3; spin: V3 } {
  const h = headingDeg * RAD, up = hop ? (10 + 12 * hop) * RAD : 0, along = speed * Math.cos(up);
  const vel = { x: along * Math.sin(h), y: speed * Math.sin(up), z: -along * Math.cos(h) };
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
