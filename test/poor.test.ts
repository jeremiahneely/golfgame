import { describe, expect, it } from 'vitest';
import { Caddie } from '../src/game/caddie';
import { GROUNDS, conditionsOn } from '../src/game/rules';
import { BLIGHT_GLSL, BLIGHT_WGSL, blightAt } from '../src/course/blight';
import { rollDay, weatherAt } from '../src/course/weather';
import { BallSim } from '../src/physics/ball';
import { CLUBS, PERFECT, PUTTER, SHOT_TYPES, judgeLie, runToRest } from '../src/physics/shot';
import { rng, type Conditions } from '../src/physics/types';
import { loadCourse } from './helpers';

const course = loadCourse('dam9'), today = { ...weatherAt(course.data, rollDay('dam9', 'afternoon', 'sunny', 9, rng(4))), windX: 0, windZ: 0 };
const poor = conditionsOn(course.data, 'poor', today), fair: Conditions = { ...poor, poor: false };
const spread = (a: { x: number; z: number }[]): number => { const x = a.reduce((s, p) => s + p.x, 0) / a.length, z = a.reduce((s, p) => s + p.z, 0) / a.length; return Math.sqrt(a.reduce((s, p) => s + (p.x - x) ** 2 + (p.z - z) ** 2, 0) / a.length); };

/** Where perfect putts of four metres from all round a green's middle end up under each condition. */
function putts(): { good: { x: number; z: number }; bad: { x: number; z: number }; again: { x: number; z: number } }[] {
  const out = [];
  for (const h of course.holes) { course.play(h.number); for (let k = 0; k < 8; k++) {
    const a = k * 0.785, from = { x: h.centre.x + Math.cos(a) * 2, z: h.centre.z + Math.sin(a) * 2 }; if (course.surface(from.x, from.z) !== 'green') continue;
    const roll = (c: Conditions) => { const s = new BallSim(course, c); s.place(from.x, from.z); s.launch({ x: -1.8 * Math.cos(a), y: 0, z: -1.8 * Math.sin(a) }, { x: (-1.8 * Math.sin(a)) / 0.021335, y: 0, z: (1.8 * Math.cos(a)) / 0.021335 }, true); const { end } = runToRest(s); expect(s.time).toBeLessThan(30); return end; };
    out.push({ good: roll(fair), bad: roll(poor), again: roll(poor) });
  } }
  return out;
}

describe('a course in poor condition', () => {
  it('comes below soft, with slow greens', () => { expect(Object.keys(GROUNDS).slice(0, 2)).toEqual(['poor', 'soft']); expect(poor.poor).toBe(true); expect(poor.stimp).toBeLessThan(conditionsOn(course.data, 'soft', today).stimp); expect(conditionsOn(course.data, 'soft', today).poor).toBe(false); });
  it('is patchy, neither sound nor dead all over', () => {
    let ill = 0, n = 0; const b = { thin: 0, bare: 0, weed: 0 }; for (const h of course.holes) for (let x = -8; x < 8; x += 0.4) for (let z = -8; z < 8; z += 0.4) { blightAt(h.centre.x + x, h.centre.z + z, b); n++; if (b.thin + b.weed > 0.5) ill++; }
    expect(ill / n).toBeGreaterThan(0.2); expect(ill / n).toBeLessThan(0.55);
  });
  it('knocks putts off line, the same way every time', () => {
    const all = putts(), off = all.map((p) => Math.hypot(p.bad.x - p.good.x, p.bad.z - p.good.z)).sort((a, b) => a - b); expect(all.length).toBeGreaterThan(40);
    for (const p of all) expect(p.again).toEqual(p.bad);
    const middle = off[off.length >> 1]; console.info('putts off by', off[off.length >> 2].toFixed(2), middle.toFixed(2), off[Math.floor(off.length * 0.9)].toFixed(2)); expect(middle).toBeGreaterThan(0.15); expect(middle).toBeLessThan(1.2);
  });
  it('sends approaches bouncing anywhere', () => {
    const wide = (c: Conditions) => course.holes.reduce((sum, h) => {
      course.play(h.number); const club = CLUBS.find((k) => k.id === '8i')!, caddie = new Caddie(course, c), lie = judgeLie('fairway', 0, () => 0.5), carry = caddie.stockCarry(club, SHOT_TYPES[0], 1, lie), a = h.heading(h.tees[0]);
      const from = { x: h.centre.x - Math.sin(a) * carry, z: h.centre.z + Math.cos(a) * carry, y: course.height(h.centre.x, h.centre.z) };
      return sum + spread(Array.from({ length: 16 }, (_, seed) => caddie.simulate({ club, type: SHOT_TYPES[0], aim: (a * 180) / Math.PI, power: 1, shape: 0, pace: 1 }, from, lie, PERFECT, c, seed + 1).end));
    }, 0) / course.holes.length;
    const bad = wide(poor), good = wide(fair); console.info('approach spread', good.toFixed(2), bad.toFixed(2)); expect(bad).toBeGreaterThan(good + 1); expect(bad).toBeLessThan(9);
  });
  it('is more than the caddie can read', () => {
    course.play(1); const c = course.hole.centre, lie = judgeLie('green', 0, () => 0.5), d = { club: PUTTER, type: SHOT_TYPES[0], aim: 20, power: 1, shape: 0, pace: 5 };
    expect(new Caddie(course, poor).puttPath(d, c, lie)).toEqual(new Caddie(course, fair).puttPath(d, c, lie));
  });
  it('is drawn with the same numbers by both renderers', () => {
    const numbers = (s: string) => s.replace(/\b(vec|ivec|mat|f|i|u|uint|vec[234][fi])\d*[fi]?\b/g, '').match(/\b0x[0-9a-f]+|\b\d+(\.\d+)?/g); expect(numbers(BLIGHT_GLSL)).toEqual(numbers(BLIGHT_WGSL));
  });
});
