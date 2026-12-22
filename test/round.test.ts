import { describe, expect, it } from 'vitest';
import { Caddie, type Decision } from '../src/game/caddie';
import { CLUBS, PUTTER, SHOT_TYPES, judgeLie, type Lie } from '../src/physics/shot';
import { YARD, airDensity, rng, type Conditions } from '../src/physics/types';
import { PLAYERS, SCRATCH, type Player } from '../src/physics/player';
import type { Course } from '../src/course/course';
import { COURSES, loadCourse } from './helpers';

const conditions = (course: Course): Conditions => ({ windX: 2, windZ: 1, stimp: course.data.stimp ?? 10, firmness: 0.5, airDensity: airDensity(course.data.elevation, 22) });

/** What a person does after two shots in a row find water or trees: the longest shot that stays out of trouble even when missed a little. */
function layUp(caddie: Caddie, course: Course, at: { x: number; z: number }, lie: Lie, cond: Conditions): Decision | null {
  let best: Decision | null = null, least = course.hole.left(at) - 15;
  for (const club of CLUBS.filter((c) => ['hy', '5i', '7i', '9i', 'gw'].includes(c.id) && (c.id !== 'hy' || lie.speed > 0.9))) {
    const line = caddie.headingTo(at, course.hole.toward(at, 140));
    for (const off of [0, 6, -6, 12, -12, 20, -20, 30, -30]) {
      const d: Decision = { club, type: SHOT_TYPES[0], shape: 0, power: 1, pace: 1, aim: line + off };
      const ends = [[0, 0], [-0.12, 0], [-0.06, 3], [0.05, -3]].map(([power, face]) => caddie.simulate(d, at, lie, { power, face, path: 0, strike: 1 }, cond));
      if (ends.some((o) => o.mode !== 'rest' && o.mode !== 'holed')) continue;
      const left = Math.max(...ends.map((o) => course.hole.left(o.end)));
      if (left < least) { least = left; best = d; }
    }
  }
  return best;
}

/** A chip or pitch chosen by where it finishes, for another go at one that keeps coming back down a slope or falling in a creek. */
function wiser(caddie: Caddie, course: Course, at: { x: number; z: number }, lie: Lie, cond: Conditions, d: Decision): Decision {
  let best = d, least = Infinity;
  for (const [id, shot] of [['gw', 'chip'], ['sw', 'pitch'], ['sw', 'full'], ['gw', 'full']]) for (let power = 0.2; power <= 1.001; power += 0.1) {
    const next: Decision = { ...d, club: CLUBS.find((c) => c.id === id)!, type: SHOT_TYPES.find((t) => t.id === shot)!, power }, o = caddie.simulate(next, at, lie, { power: 0, face: 0, path: 0, strike: 1 }, cond);
    const left = Math.hypot(o.end.x - course.pin.x, o.end.z - course.pin.z);
    if ((o.mode === 'rest' || o.mode === 'holed') && left < least) { least = left; best = next; }
  }
  return best;
}

/** Plays a hole by taking the caddie's opening suggestion, with ordinary mis-hits, and thinking again when two go nowhere. */
function play(course: Course, number: number, seed: number, who: Player = SCRATCH): { strokes: number; log: string[] } {
  course.play(number);
  const cond = conditions(course), caddie = new Caddie(course, cond, who), random = rng(seed * 101 + number), log: string[] = [];
  let at = { x: course.hole.tee('middle').x, z: course.hole.tee('middle').z }, lie: Lie = judgeLie('tee', 0, random), strokes = 0, stuck = 0;
  while (strokes < 14) {
    let d = caddie.firstGuess(at, lie); const away = course.hole.left(at);
    if (stuck > 1 && d.club !== PUTTER) d = away > 100 ? layUp(caddie, course, at, lie, cond) ?? d : wiser(caddie, course, at, lie, cond, d);
    if (d.club === PUTTER) {
      // Read the break the way a person would: roll it, see where it goes, allow for it.
      for (let i = 0; i < 4; i++) {
        const o = caddie.simulate(d, at, lie, { power: 0, face: 0, path: 0, strike: 1 }, cond); if (o.mode === 'holed') break;
        const want = Math.hypot(course.pin.x - at.x, course.pin.z - at.z), got = Math.hypot(o.end.x - at.x, o.end.z - at.z);
        const off = caddie.headingTo(at, course.pin) - caddie.headingTo(at, o.end); d.aim += Math.atan2(Math.sin((off * Math.PI) / 180), Math.cos((off * Math.PI) / 180)) * 57.3 * 0.8; d.pace *= Math.max(0.6, Math.min(1.5, (want + 0.35) / got)) ** 0.8;
      }
    }
    const o = caddie.simulate(d, at, lie, caddie.naturalError(d, at, lie, random, 0.7), cond, (random() * 1e9) | 0);
    strokes++; log.push(`${d.club.short} ${lie.surface} ${Math.round(Math.hypot(course.pin.x - at.x, course.pin.z - at.z))}m ${o.mode}`);
    if (o.mode === 'holed') return { strokes, log };
    if (o.mode === 'water' || o.mode === 'ob') { strokes++; stuck++; continue; }
    at = { x: o.end.x, z: o.end.z }; lie = judgeLie(course.surface(at.x, at.z), 5, random); stuck = away - course.hole.left(at) < away * 0.12 ? stuck + 1 : 0;
  }
  return { strokes, log };
}

it('gives every golfer a driver pattern like the ones measured for their handicap', () => {
  const course = loadCourse(); course.play(1);
  const calm = { ...conditions(course), windX: 0, windZ: 0 }, tee = course.tees[0], lie = judgeLie('tee', 0, () => 0.5);
  const widths = PLAYERS.map((who) => {
    const caddie = new Caddie(course, calm, who), driver = caddie.firstGuess(tee, lie);
    const shots = Array.from({ length: 160 }, (_, i) => { const o = caddie.sample(driver, tee, lie, false, i).carry; return { off: ((caddie.headingTo(tee, o) - driver.aim) * Math.PI) / 180, far: Math.hypot(o.x - tee.x, o.z - tee.z) }; });
    const m = shots.reduce((a, b) => a + b.off, 0) / shots.length, sd = (Math.sqrt(shots.reduce((a, b) => a + (b.off - m) ** 2, 0) / shots.length) * 180) / Math.PI, far = shots.reduce((a, b) => a + b.far, 0) / shots.length;
    if (process.env.SHOW) console.log(who.name, `${sd.toFixed(1)}°`, `${Math.round(far / YARD)} yd carry`, `two thirds within ${Math.round((far * Math.tan((sd * Math.PI) / 180)) / YARD)} yd`);
    return sd;
  });
  // Broadie's amateurs miss by 4 degrees at tour level and 8 at a high handicap; the player's own swing adds to these.
  expect(widths[1]).toBeGreaterThan(2.2); expect(widths[1]).toBeLessThan(3.6); expect(widths[5]).toBeLessThan(8.5);
  for (let i = 1; i < widths.length; i++) expect(widths[i]).toBeGreaterThan(widths[i - 1]);
}, 30_000);

describe.each(COURSES)('a round of %s', (id) => {
  const course = loadCourse(id);
  it.each(course.holes.map((h) => [h.number, h.par] as const))('hole %i can be played in about par', (number, par) => {
    const cards = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => play(course, number, seed)), mean = cards.reduce((n, c) => n + c.strokes, 0) / cards.length;
    if (process.env.SHOW) console.log(number, par, mean, cards.map((c) => c.strokes).join(' '), '\n  ' + cards.slice(0, 3).map((c) => c.log.join(', ')).join('\n  '));
    for (const c of cards) expect(c.strokes, c.log.join(', ')).toBeLessThan(14);
    // This player reads every putt perfectly, so only the upper end says anything about the hole.
    expect(mean).toBeLessThan(par + 1.5);
  });
});

it('scores worse as the handicap rises', () => {
  const course = loadCourse(), over = PLAYERS.map((who) => { let n = 0; for (const h of course.holes) for (const seed of [1, 2, 3, 4]) n += play(course, h.number, seed, who).strokes - h.par; return n / 4; });
  if (process.env.SHOW) console.log('over par for nine', PLAYERS.map((p, i) => `${p.name} ${over[i]}`).join(', '));
  expect(over[1]).toBeLessThan(over[3]); expect(over[3]).toBeLessThan(over[5]);
}, 60_000);
