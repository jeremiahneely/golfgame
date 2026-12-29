import { BallSim } from '../src/physics/ball';
import { FOOT, type World } from '../src/physics/types';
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

describe('one-foot tap-ins', () => {
  const world = (surface: 'green' | 'fairway' = 'green') => ({
    ...FLAT, surface: () => surface, pin: { x: 0, z: 0, bare: false }
  }) as unknown as World;
  test('an eligible resting ball rolls and drops exactly once', () => {
    const b = new BallSim(world(), caddie.cond); b.place(FOOT * .99, 0);
    let holed = 0; b.onEvent = e => { if (e.kind === 'holed') holed++; };
    expect(b.canTapIn).toBe(true); expect(b.tapIn()).toBe(true); expect(b.moving).toBe(true);
    expect(b.tapIn()).toBe(false);
    b.advance(.1); expect(b.pos.x).toBeLessThan(FOOT*.99); expect(b.mode).not.toBe('holed');
    b.advance(1); expect(b.mode).toBe('holed'); expect(holed).toBe(1); expect(b.canTapIn).toBe(false);
    b.advance(1); expect(holed).toBe(1);
  });
  test('not available at a foot or beyond, off the green, or while already moving', () => {
    for (const distance of [FOOT,FOOT+.001,1]) { const b = new BallSim(world(),caddie.cond); b.place(distance,0); expect(b.tapIn()).toBe(false); }
    const b = new BallSim(world('fairway'),caddie.cond); b.place(.1,0); expect(b.tapIn()).toBe(false);
    const moving = new BallSim(world(),caddie.cond); moving.place(.1,0); moving.launch({x:1,y:0,z:0},{x:0,y:0,z:0},true); expect(moving.tapIn()).toBe(false);
  });
});
