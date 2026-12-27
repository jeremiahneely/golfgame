import type { Player } from './player';

/** What went wrong: the cart rolled over, met a tree or a wall, came down hard or went into the water, or somebody's ball, cart or club found the golfer. */
export type CrashKind = 'roll' | 'hit' | 'fall' | 'sink' | 'ball' | 'run' | 'club';
/** One thing that hurts. `bad` runs from 0, nothing, to 1, the end. */
export interface Injury { kind: CrashKind; bad: number;
  /** Holes before it stops hurting, or null when it lasts the round. */
  holes: number | null }

/** A golf cart at full tilt, in metres a second. */
const FULL = 22;
/** How badly a crash hurts whoever was driving, where 1 is fatal. `speed` is the cart's own for a rollover and the speed of the blow for anything else. */
export function severity(kind: CrashKind, speed: number): number {
  const v = Math.max(0, speed) / FULL;
  // A golf ball hurts whatever its speed, but one alone is seldom the end of anybody.
  if (kind === 'ball') return Math.min(WORST_BALL, 0.08 + 0.0065 * Math.max(0, speed));
  // Being run over is survivable at most speeds. Flat out, it is not.
  if (kind === 'run') return 0.12 + v ** 1.3; if (kind === 'club') return 0.24;
  return kind === 'roll' ? 0.1 + 0.5 * v ** 1.3 : kind === 'hit' ? (v * 1.13) ** 1.6 : kind === 'fall' ? (v * 1.35) ** 1.6 : 0.09 + 0.3 * v ** 1.6;
}

/** The most a golf ball can do when nobody may die of it. */
export const WORST_BALL = 0.7;
/** The most that anybody else's cart can do to a golfer when nobody may die of it. */
export const WORST_FRIEND = 0.88;

const LEVELS = [0.25, 0.5, 0.75];
/** 0 for a knock, up to 3 for something that needs an ambulance. */
export const level = (bad: number): number => LEVELS.filter((l) => bad >= l).length;
const NAMES: Record<CrashKind, [string, string, string, string]> = {
  roll: ['Bruised shoulder', 'Sprained wrist', 'Separated shoulder', 'Broken collarbone'],
  hit: ['Bruised ribs', 'Whiplash', 'Cracked ribs', 'Broken ribs and a concussion'],
  fall: ['Jarred back', 'Twisted knee', 'Slipped disc', 'Broken leg'],
  sink: ['Soaked through', 'Soaked, with a stiff neck', 'Wrenched back', 'Half drowned'],
  ball: ['Bruised arm', 'Lump on the head', 'Cracked elbow', 'Concussion'],
  run: ['Tyre marks', 'Twisted ankle', 'Broken foot', 'Broken pelvis'],
  club: ['Bruised shin', 'Black eye', 'Broken nose', 'Fractured jaw'],
};
export const nameOf = (i: Injury): string => NAMES[i.kind][level(i.bad)];

/** Legs and back drive a golf swing, so losing them costs more than a sore shoulder. Being wet mostly just feels bad. */
const WEIGHT: Record<CrashKind, number> = { roll: 1, hit: 0.95, fall: 1.15, sink: 0.6, ball: 0.85, run: 1.05, club: 0.85 };
/** Share of every distance that an injury takes away. */
export const loss = (i: Injury): number => (0.02 + 0.44 * i.bad) * WEIGHT[i.kind];
/** Share of every distance left with all of these at once. Each takes its cut of what the others leave, so there is no floor, though it never reaches nothing. */
export const left = (all: readonly Injury[]): number => all.reduce((k, i) => k * (1 - loss(i)), 1);

/** Being hurt already makes the next one worse. */
export const worsened = (bad: number, all: readonly Injury[]): number => bad + 0.25 * Math.max(0, ...all.map((i) => i.bad));
/** Whether a crash in the cart, one that would do `bad` to somebody unhurt, finishes off a golfer with all of these. Every injury still hurting counts, and a golfer badly enough hurt can die at half the speed. */
export const fatal = (bad: number, all: readonly Injury[]): boolean => worsened(bad, all) >= 1 || bad * Math.min(2, 1 + 0.5 * all.reduce((n, i) => n + i.bad, 0)) >= 1;
/** Adds an injury. A second one of the same kind makes the first worse instead of standing beside it. */
export function add(all: readonly Injury[], kind: CrashKind, bad: number): Injury[] {
  const old = all.find((i) => i.kind === kind), sum = Math.min(0.99, old ? Math.max(old.bad, bad) + 0.4 * Math.min(old.bad, bad) : bad);
  return [...all.filter((i) => i !== old), { kind, bad: sum, holes: kind === 'sink' && sum < 0.5 ? 1 : [2, 5, null, null][level(sum)] }];
}
/** How bad a ball or a club is for somebody who can die of it: every one counts on top of the last. */
export const piled = (all: readonly Injury[], kind: CrashKind, bad: number): number => bad + (all.find((i) => i.kind === kind)?.bad ?? 0.25 * Math.max(0, ...all.map((i) => i.bad)));
/** What still hurts after another hole. */
export const healed = (all: readonly Injury[]): Injury[] => all.map((i) => ({ ...i, holes: i.holes === null ? null : i.holes - 1 })).filter((i) => i.holes === null || i.holes > 0);

/** Carry grows with the ball speed to about this power, measured across the bag in the flight model. */
const CARRY = 1.85;
/** The same golfer, swinging as well as they still can. */
export function hurt(p: Player, all: readonly Injury[]): Player { return all.length ? { ...p, speed: p.speed * left(all) ** (1 / CARRY) } : p; }

/** Injuries read back from storage, leaving out anything that makes no sense. */
export const injuriesFrom = (v: unknown): Injury[] => Array.isArray(v) ? v.filter((i: Injury | null): i is Injury => !!i && i.kind in NAMES && i.bad > 0 && i.bad < 1 && (i.holes === null || i.holes > 0)) : [];
