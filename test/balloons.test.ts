import { describe, expect, it } from 'vitest';
import { CLEARANCE, flights, fly, parkFrom, type Spot } from '../src/render/balloons';

const SANDIA = { latitude: 35.2084, longitude: -106.5641 }, SOUTH = { latitude: 35.04, longitude: -106.61 };
const at = (): Spot => ({ east: 0, north: 0, up: 0, full: 0 });

describe('balloons', () => {
  it('launch from the real park, southwest of Sandia and north of the south side of town', () => {
    const p = parkFrom(SANDIA); expect(p.east).toBeLessThan(-2000); expect(p.north).toBeLessThan(-500); expect(Math.hypot(p.east, p.north)).toBeLessThan(5000);
    expect(parkFrom(SOUTH).north).toBeGreaterThan(15000);
  });
  it('keep clear of golf shots over the course and never sink into the ground', () => {
    for (const c of [SANDIA, SOUTH]) for (const f of flights(c, 220)) for (let t = 0; t < 5000; t += 50) {
      const s = fly(f, t, at()); expect(s.up).toBeGreaterThanOrEqual(-1e-6); expect(s.full).toBeGreaterThanOrEqual(0);
      if (!f.lands) expect(s.up).toBeGreaterThanOrEqual(CLEARANCE - 1e-6);
      if (Math.hypot(s.east, s.north) < 900 && s.full > 0.5) expect(s.up).toBeGreaterThan(60);
    }
  });
  it('drift, without jumps, and look the same to everyone at one moment', () => {
    const a = flights(SANDIA, 220), b = flights(SANDIA, 220); expect(a).toEqual(b);
    for (const f of a) for (let t = 0; t < f.period; t += 20) { const p = fly(f, t, at()), q = fly(f, t + 1, at()); if (p.full > 0.05 && q.full > 0.05) expect(Math.hypot(p.east - q.east, p.north - q.north, p.up - q.up)).toBeLessThan(20); }
  });
});
