import { describe, expect, it } from 'vitest';
import { Caddie } from '../src/game/caddie';
import { expectedStrokes, rollWind, scoreName, strokesGained } from '../src/game/rules';
import { CLUBS, PUTTER, SHOT_TYPES, judgeLie, typeBy } from '../src/physics/shot';
import { YARD, airDensity, rng, type Conditions } from '../src/physics/types';
import { loadCourse } from './helpers';

const course = loadCourse(); course.play(6);
course.pin = course.pins[1];
const still: Conditions = { windX: 0, windZ: 0, stimp: 10, firmness: 0.5, airDensity: airDensity(course.data.elevation, 22) };
const tee = course.tees[0], lie = judgeLie('tee', 0, () => 0.5);

describe('caddie', () => {
  it('starts from a club that fits the yardage', () => {
    const d = new Caddie(course, still).firstGuess(tee, lie);
    expect(d.club.id).toBe('8i');
  });
  it('gaps every club and shot type sensibly', () => {
    const c = new Caddie(course, still);
    let last = Infinity;
    for (const club of CLUBS.filter((k) => k !== PUTTER)) {
      const carry = c.stockCarry(club, SHOT_TYPES[0], 1, lie) / YARD;
      expect(carry, club.id).toBeLessThan(last);
      last = carry;
    }
    const wedge = CLUBS.find((k) => k.id === 'lw')!;
    expect(c.stockCarry(wedge, typeBy('flop'), 1, lie)).toBeLessThan(c.stockCarry(wedge, SHOT_TYPES[0], 1, lie));
  });
  it('brings a shaped shot back to the target', () => {
    const c = new Caddie(course, still);
    const d = c.firstGuess(tee, lie);
    const at = (shape: number) => c.simulate({ ...d, shape }, tee, lie, { power: 0, face: 0, path: 0, strike: 1 }, still).carry;
    const straight = at(0);
    for (const s of [-2, 2]) expect(Math.hypot(at(s).x - straight.x, at(s).z - straight.z)).toBeLessThan(6);
  });
  it('plays longer into the wind', () => {
    const into = new Caddie(course, { ...still, windZ: 6 }), calm = new Caddie(course, still);
    const d = calm.firstGuess(tee, lie);
    expect(into.playsLike(d, tee, lie) - calm.playsLike(d, tee, lie)).toBeGreaterThan(8);
  });
  it('spreads shots from the rough wider than from the tee', () => {
    const c = new Caddie(course, still), d = c.firstGuess(tee, lie), rough = judgeLie('rough', 0, () => 0.9);
    const spread = (l: typeof lie) => { const xs = Array.from({ length: 40 }, (_, i) => c.sample(d, tee, l, false, i + 1).carry.x); const m = xs.reduce((a, b) => a + b) / 40; return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / 40); };
    // Compare angles: a buried lie also makes the ball come up short.
    const reach = (l: typeof lie) => c.stockCarry(d.club, d.type, 1, l);
    expect(spread(lie)).toBeGreaterThan(1.5);
    expect(spread(lie)).toBeLessThan(9);
    expect(spread(rough) / reach(rough)).toBeGreaterThan((spread(lie) / reach(lie)) * 1.2);
  });
  it('leaves makeable putts makeable: some line and pace holes one from ten feet', () => {
    const c = new Caddie(course, still), green = judgeLie('green', 0, () => 0.5);
    for (const a of [0, 1.6, 3.1, 4.7]) {
      const from = { x: course.pin.x + Math.cos(a) * 3, z: course.pin.z + Math.sin(a) * 3 };
      const d = c.firstGuess(from, green);
      let holed = false;
      for (let off = -14; off <= 14 && !holed; off += 0.5) for (const pace of [2.2, 2.8, 3.4, 4, 4.8]) {
        if (c.simulate({ ...d, aim: d.aim + off, pace }, from, green, { power: 0, face: 0, path: 0, strike: 1 }, still).mode === 'holed') { holed = true; break; }
      }
      expect(holed, `from ${a}`).toBe(true);
    }
  });
});

describe('rules', () => {
  it('names scores', () => { expect([1, 2, 3, 4, 7].map((n) => scoreName(n, 3))).toEqual(['Hole in one', 'Birdie', 'Par', 'Bogey', '4 over par']); });
  it('expects more strokes from further away and from worse lies', () => {
    expect(expectedStrokes('green', 1)).toBeLessThan(expectedStrokes('green', 10));
    expect(expectedStrokes('fairway', 90)).toBeLessThan(expectedStrokes('rough', 90));
  });
  it('adds the shots of a hole up to the score, penalties included', () => {
    // Off the tee into water and dropped, replayed out of bounds, onto the green, two putts.
    const at = [expectedStrokes('tee', 350), expectedStrokes('fairway', 150), expectedStrokes('fairway', 150), expectedStrokes('green', 8), expectedStrokes('green', 1), 0], used = [2, 2, 1, 1, 1];
    const gained = used.map((n, i) => strokesGained(at[i], at[i + 1], n));
    expect(gained[1]).toBe(-2);
    expect(gained.reduce((a, b) => a + b)).toBeCloseTo(at[0] - 7, 9);
  });
  it('keeps wind within the preset', () => {
    const r = rng(3);
    for (let i = 0; i < 50; i++) { const w = rollWind('windy', 266, r); expect(w.mph).toBeGreaterThanOrEqual(14); expect(Math.hypot(w.windX, w.windZ) / 0.44704).toBeCloseTo(w.mph, 5); }
  });
});
