import { describe, expect, it } from 'vitest';
import { Caddie } from '../src/game/caddie';
import { CLUBS, PUTTER, judgeLie, type Lie } from '../src/physics/shot';
import { airDensity, rng, type Conditions } from '../src/physics/types';
import { loadCourse } from './helpers';

const course = loadCourse();
const cond: Conditions = { windX: 2, windZ: 1, stimp: 10, firmness: 0.5, airDensity: airDensity(course.data.elevation, 22) };

/** Plays a hole by taking the caddie's opening suggestion every time, with ordinary mis-hits. */
function play(number: number, seed: number): { strokes: number; log: string[] } {
  course.play(number);
  const caddie = new Caddie(course, cond), random = rng(seed * 101 + number), log: string[] = [];
  let at = { x: course.tees[1].x, z: course.tees[1].z }, lie: Lie = judgeLie('tee', 0, random), strokes = 0;
  while (strokes < 14) {
    const d = caddie.firstGuess(at, lie);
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
    if (o.mode === 'water' || o.mode === 'ob') { strokes++; continue; }
    at = { x: o.end.x, z: o.end.z }; lie = judgeLie(course.surface(at.x, at.z), 5, random);
  }
  return { strokes, log };
}

it('asks more of the driver than of a long iron', () => {
  course.play(1);
  const caddie = new Caddie(course, { ...cond, windX: 0, windZ: 0 }), tee = course.tees[0], lie = judgeLie('tee', 0, () => 0.5), driver = caddie.firstGuess(tee, lie);
  const spread = (id: string) => {
    const d = { ...driver, club: CLUBS.find((c) => c.id === id)! }, off = Array.from({ length: 120 }, (_, i) => { const o = caddie.sample(d, tee, lie, false, i).carry; return ((caddie.headingTo(tee, o) - d.aim) * Math.PI) / 180 * Math.hypot(o.x - tee.x, o.z - tee.z); });
    const m = off.reduce((a, b) => a + b) / off.length; return Math.sqrt(off.reduce((a, b) => a + (b - m) ** 2, 0) / off.length);
  };
  if (process.env.SHOW) console.log('spread', spread('dr'), spread('4i'), spread('8i'));
  expect(spread('dr')).toBeGreaterThan(spread('4i') * 1.7); expect(spread('dr')).toBeLessThan(26);
});

describe('a round of the Dam 9', () => {
  it.each(course.holes.map((h) => [h.number, h.par] as const))('hole %i can be played in about par', (number, par) => {
    const cards = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => play(number, seed)), mean = cards.reduce((n, c) => n + c.strokes, 0) / cards.length;
    if (process.env.SHOW) console.log(number, par, mean, cards.map((c) => c.strokes).join(' '), '\n  ' + cards.slice(0, 3).map((c) => c.log.join(', ')).join('\n  '));
    for (const c of cards) expect(c.strokes, c.log.join(', ')).toBeLessThan(14);
    // This player reads every putt perfectly, so only the upper end says anything about the hole.
    expect(mean).toBeLessThan(par + 1.5);
  });
});
