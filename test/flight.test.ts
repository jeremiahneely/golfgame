import { describe, expect, it } from 'vitest';
import { BallSim } from '../src/physics/ball';
import { puttLaunch, puttSpeed, runToRest } from '../src/physics/shot';
import { stimpDeceleration } from '../src/physics/ball';
import { MPH, YARD, airDensity, type Conditions, type SurfaceId, type World } from '../src/physics/types';

const calm: Conditions = { windX: 0, windZ: 0, airDensity: 1.21, stimp: 10, firmness: 0.5 };
/** An endless plane tilted by (sx, sz) with the hole wherever the test wants it. */
export function plane(surface: SurfaceId, sx = 0, sz = 0, pin = { x: 1e4, z: 1e4 }): World {
  return {
    height: (x, z) => sx * x + sz * z,
    gradient: (_x, _z, o) => { o.x = sx; o.z = sz; },
    surface: () => surface, waterLevel: () => -100, pin, treesNear: () => [], outOfBounds: () => false,
  };
}
function strike(mph: number, launch: number, rpm: number, cond = calm, tilt = 0) {
  const sim = new BallSim(plane('fairway'), cond);
  sim.place(0, 0);
  const v = mph * MPH, a = (launch * Math.PI) / 180, w = (rpm * Math.PI) / 30;
  sim.launch({ x: 0, y: v * Math.sin(a), z: -v * Math.cos(a) },
    { x: w * Math.cos(tilt), y: -w * Math.sin(tilt) * Math.cos(a), z: -w * Math.sin(tilt) * Math.sin(a) }, false);
  const { carry, end } = runToRest(sim);
  return { carry: -carry.z / YARD, total: -end.z / YARD, apex: sim.apex / YARD, side: end.x / YARD };
}

describe('ball flight', () => {
  // Trackman PGA Tour averages: ball speed, launch, spin, carry (yd), apex (yd).
  it.each([
    ['driver', 171, 10.4, 2545, 282, 35],
    ['3 wood', 158, 9.2, 3655, 243, 30],
    ['5 wood', 152, 9.4, 4350, 230, 31],
    ['4 iron', 137, 11, 4836, 203, 30],
    ['5 iron', 132, 12.1, 5361, 194, 31],
    ['6 iron', 127, 14.1, 6231, 183, 30],
    ['7 iron', 120, 16.3, 7097, 172, 32],
    ['8 iron', 115, 18.1, 7998, 160, 31],
    ['9 iron', 109, 20.4, 8647, 148, 30],
    ['PW', 102, 24.2, 9304, 136, 29],
  ])('%s matches tour carry and height', (_n, mph, launch, rpm, carry, apex) => {
    const r = strike(mph, launch, rpm);
    expect(Math.abs(r.carry - carry) / carry).toBeLessThan(0.05);
    expect(Math.abs(r.apex - apex)).toBeLessThan(4);
  });

  it('loses more to a headwind than it gains from a tailwind', () => {
    const still = strike(120, 16.3, 7097).carry;
    const into = strike(120, 16.3, 7097, { ...calm, windZ: 6 }).carry;
    const down = strike(120, 16.3, 7097, { ...calm, windZ: -6 }).carry;
    expect(still - into).toBeGreaterThan(8);
    expect(down).toBeGreaterThan(still);
    expect(still - into).toBeGreaterThan(down - still);
  });

  it('flies further in thin mountain air', () => {
    const abq = strike(120, 16.3, 7097, { ...calm, airDensity: airDensity(1630, 22) }).carry;
    const gain = abq / strike(120, 16.3, 7097).carry - 1;
    expect(gain).toBeGreaterThan(0.04);
    expect(gain).toBeLessThan(0.12);
  });

  it('curves toward the tilt of the spin axis', () => {
    expect(strike(120, 16.3, 7097, calm, 0.12).side).toBeGreaterThan(4);
    expect(strike(120, 16.3, 7097, calm, -0.12).side).toBeLessThan(-4);
  });

  it('runs out with a long iron and stops with a wedge', () => {
    const long = strike(137, 11, 4836), short = strike(102, 24.2, 9304);
    expect(long.total - long.carry).toBeGreaterThan(4);
    expect(short.total - short.carry).toBeLessThan(2);
  });
});

function putt(world: World, metres: number, heading = 0, stimp = 10) {
  const sim = new BallSim(world, { ...calm, stimp });
  sim.place(0, 0);
  const { vel, spin } = puttLaunch(puttSpeed(metres, stimpDeceleration(stimp)), heading);
  sim.launch(vel, spin, true);
  return { ...runToRest(sim), sim };
}

describe('putting', () => {
  it.each([1, 3, 8, 15, 25])('rolls %i m on a flat green when asked to', (d) => {
    expect(Math.abs(-putt(plane('green'), d).end.z - d) / d).toBeLessThan(0.05);
  });
  it('rolls further downhill and shorter uphill', () => {
    const flat = -putt(plane('green'), 5).end.z;
    expect(-putt(plane('green', 0, 0.02), 5).end.z).toBeGreaterThan(flat * 1.2);
    expect(-putt(plane('green', 0, -0.02), 5).end.z).toBeLessThan(flat * 0.85);
  });
  it('breaks down the slope, and more on faster greens', () => {
    const slow = putt(plane('green', 0.02), 6, 0, 8).end.x;
    const fast = putt(plane('green', 0.02), 6, 0, 12).end.x;
    expect(slow).toBeLessThan(-0.3);
    expect(fast).toBeLessThan(slow);
  });
  it('drops a centred putt with sensible pace', () => {
    expect(putt(plane('green', 0, 0, { x: 0, z: -3 }), 3.4).sim.mode).toBe('holed');
  });
  it('does not hold a putt hit far too hard', () => {
    expect(putt(plane('green', 0, 0, { x: 0.012, z: -3 }), 14).sim.mode).toBe('rest');
  });
  it('can catch the lip without dropping', () => {
    const r = putt(plane('green', 0, 0, { x: 0.05, z: -3 }), 4.5);
    expect(r.sim.mode).toBe('rest');
    expect(Math.abs(r.end.x)).toBeGreaterThan(0.02);
  });
  it('misses when the line is outside the hole', () => {
    expect(putt(plane('green', 0, 0, { x: 0.12, z: -3 }), 3.4).sim.mode).toBe('rest');
  });
});
