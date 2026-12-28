import { describe, expect, test } from 'vitest';
import { Caddie, type Decision } from '../src/game/caddie';
import type { Course } from '../src/course/course';
import { SCRATCH } from '../src/physics/player';
import { CLUBS, PERFECT, PUTTER, SHOT_TYPES, hopOf, isPutt, judgeLie, puttScatter, typeBy } from '../src/physics/shot';

const DRIVER = CLUBS[0], LIE = judgeLie('green', 0, () => 0.5);
const FLAT = {
  height: () => 0, gradient: (_x: number, _z: number, o: { x: number; z: number }) => { o.x = 0; o.z = 0; }, surface: () => 'green', waterLevel: () => -1e3,
  pin: { x: 1e5, z: 1e5 }, treesNear: () => [], outOfBounds: () => false, astray: () => false,
} as unknown as Course;
const caddie = new Caddie(FLAT, { windX: 0, windZ: 0, stimp: 11, firmness: 0.5, airDensity: 1.2 }, SCRATCH);
const putt = (club = DRIVER, pace = 30): Decision => ({ club, type: club === PUTTER ? SHOT_TYPES[0] : typeBy('roll'), aim: 0, power: 1, shape: 0, pace });

describe('putting with a wood', () => {
  test('on the green the woods can putt, and nothing else but the putter', () => {
    const can = CLUBS.filter((c) => c === PUTTER || caddie.allowedTypes(c, LIE).length).map((c) => c.id);
    expect(can).toEqual(['dr', '3w', '5w', 'pt']);
    for (const id of ['dr', '3w', '5w']) expect(caddie.allowedTypes(CLUBS.find((c) => c.id === id)!, LIE).map((t) => t.id)).toEqual(['roll']);
    expect(caddie.allowedTypes(DRIVER, judgeLie('fairway', 0, () => 0.5)).map((t) => t.id)).not.toContain('roll');
    expect(isPutt(putt())).toBe(true);
  });
  test('a clean stroke rolls as the putter does', () => {
    const at = { x: 0, z: 0 };
    for (const pace of [8, 30, 60]) {
      const wood = caddie.simulate(putt(DRIVER, pace), at, LIE, PERFECT, caddie.cond), own = caddie.simulate(putt(PUTTER, pace), at, LIE, PERFECT, caddie.cond);
      expect(wood.end.z).toBeCloseTo(own.end.z, 6);
      expect(-wood.end.z).toBeGreaterThan(pace * 0.93); expect(-wood.end.z).toBeLessThan(pace * 1.07);
    }
  });
  test('swung too hard it leaves the ground', () => {
    const d = putt(DRIVER, 30), at = { x: 0, z: 0 }, hop = hopOf(0.05);
    expect(hopOf(0)).toBe(0);
    const clean = caddie.simulate(d, at, LIE, PERFECT, caddie.cond), jumped = caddie.simulate(d, at, LIE, { ...PERFECT, hop }, caddie.cond);
    expect(-clean.carry.z).toBeCloseTo(-clean.end.z);
    expect(-jumped.carry.z).toBeGreaterThan(1); expect(-jumped.carry.z).toBeLessThan(-jumped.end.z);
    expect(Math.abs(jumped.end.z - clean.end.z)).toBeGreaterThan(1);
  });
  test('the putter is the steadier up close and a wood from very long range', () => {
    expect(puttScatter(PUTTER, 8)).toBeLessThan(puttScatter(DRIVER, 8));
    expect(puttScatter(PUTTER, 35)).toBeGreaterThan(puttScatter(DRIVER, 35));
  });
});
