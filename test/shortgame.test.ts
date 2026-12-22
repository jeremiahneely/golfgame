import { describe, expect, it } from 'vitest';
import { Golfer } from '../src/actors/golfer';
import { Caddie, type Decision } from '../src/game/caddie';
import { CLUBS, judgeLie, launchConditions, PERFECT, type Execution, type Lie, type Setup, type ShotTypeId, typeBy } from '../src/physics/shot';
import { YARD, airDensity, type Conditions } from '../src/physics/types';
import { loadCourse } from './helpers';

const course = loadCourse(), still: Conditions = { windX: 0, windZ: 0, stimp: 10, firmness: 0.5, airDensity: airDensity(course.data.elevation, 22) };
const caddie = new Caddie(course, still), club = (id: string) => CLUBS.find((c) => c.id === id)!;
const fairway = judgeLie('fairway', 0, () => 0.6), rough = judgeLie('rough', 0, () => 0.6), sand = judgeLie('sand', 0, () => 0.6);
const shot = (setup: Partial<Setup> = {}, type: ShotTypeId = 'pitch', id = 'sw', power = 0.6): Decision => ({ club: club(id), type: typeBy(type), setup: { ...typeBy(type).setup!, ...setup }, shape: 0, power, pace: 1, aim: 0 });
const touch = (d: Decision, lie: Lie = fairway) => caddie.touch(d, lie);

describe('the setup to a short shot', () => {
  it('goes higher and stops sooner as the face opens', () => {
    const shut = touch(shot({ face: -10 })), square = touch(shot({ face: 0 })), open = touch(shot({ face: 30 }));
    expect(shut.launch).toBeLessThan(square.launch); expect(square.launch).toBeLessThan(open.launch);
    expect(open.carry).toBeLessThan(square.carry); expect(open.roll).toBeLessThan(shut.roll);
  });
  it('comes out lower with the ball back or the hands ahead', () => {
    expect(touch(shot({ ball: -3 })).launch).toBeLessThan(touch(shot({ ball: 1 })).launch - 4);
    expect(touch(shot({ hands: 2 })).launch).toBeLessThan(touch(shot({ hands: -2 })).launch - 3);
  });
  it('loses spin to the grass', () => { expect(touch(shot(), rough).spin).toBeLessThan(touch(shot(), fairway).spin * 0.8); });
  it('runs a chip further than it flies, and a flop the other way', () => {
    const chip = touch(shot({}, 'chip', 'gw')), flop = touch(shot({}, 'flop', 'lw', 1));
    expect(chip.roll).toBeGreaterThan(chip.carry); expect(flop.roll).toBeLessThan(flop.carry * 0.5);
  });
  it('splashes out of sand with a full swing that goes only a short way', () => {
    const carry = touch(shot({}, 'splash', 'sw', 1), sand).carry / YARD; expect(carry).toBeGreaterThan(18); expect(carry).toBeLessThan(38);
  });
  it('sends a longer swing further', () => { let last = 0; for (const p of [0.2, 0.4, 0.6, 0.8, 1]) { const c = touch(shot({}, 'pitch', 'sw', p)).carry; expect(c).toBeGreaterThan(last); last = c; } });
  it('leaves full swings alone', () => {
    const plan = { player: caddie.player, club: club('sw'), type: typeBy('full'), lie: fairway, aim: 0, power: 1, shape: 0, shapeOffset: 0, slopeAlong: 0, slopeAcross: 0 };
    expect(launchConditions({ ...plan, setup: undefined }, PERFECT)).toEqual(launchConditions(plan, PERFECT));
  });
  it('never sends a ball off with impossible numbers, however odd the setup', () => {
    const bad: Execution = { power: 0.1, face: 6, path: -6, strike: 0.6 };
    for (const lie of [fairway, rough, sand]) for (const face of [-15, 45]) for (const ball of [-4, 4]) for (const hands of [-3, 3]) for (const ex of [PERFECT, bad]) {
      const { vel, spin } = launchConditions({ player: caddie.player, club: club('lw'), type: typeBy(lie === sand ? 'splash' : 'flop'), setup: { face, ball, hands }, lie, aim: 0, power: 1, shape: 0, shapeOffset: 0, slopeAlong: 0, slopeAcross: 0 }, ex);
      expect(Object.values({ ...vel }).every(Number.isFinite) && Object.values({ ...spin }).every(Number.isFinite)).toBe(true); expect(vel.y).toBeGreaterThan(0); expect(Math.hypot(vel.x, vel.y, vel.z)).toBeLessThan(55);
    }
  });
  it('picks a swing length that gets the ball to the hole', () => {
    for (const type of ['chip', 'pitch', 'flop'] as const) { const d = shot({}, type), t = touch({ ...d, power: caddie.lengthFor(d, fairway, 14) }); expect(Math.abs(t.carry + t.roll - 14), type).toBeLessThan(1.2); }
  });
});

describe('the swing to a short shot', () => {
  it('meets the ball sooner than a full swing does', () => {
    for (const kind of ['chip', 'pitch', 'flop', 'splash'] as const) expect(Golfer.impact(false, 0.5, { kind, face: 0, ball: 0, hands: 0 })).toBeLessThan(Golfer.impact(false, 1));
  });
});
