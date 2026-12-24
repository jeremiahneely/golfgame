import { describe, expect, it } from 'vitest';
import { Ascent, LIES, PERIOD, blank, visitors } from '../src/course/ascent';
import { BallSim } from '../src/physics/ball';
import { packed } from '../src/render/balloons';
import { lightOf, sunDirection } from '../src/render/sun';
import { loadCourse } from './helpers';

describe('the mass ascension at Balloon Fiesta Park', () => {
  const course = loadCourse('balloon-fiesta-park'), fresh = () => new Ascent(course), NOW = 5e6, p = blank();

  it('packs the launch field and leaves the golf clear', () => {
    const a = fresh(); expect(a.spots.length).toBeGreaterThan(100); let down = 0, up = 0;
    for (let i = 0; i < a.launches.length; i++) { a.pose(i, NOW, p); if (p.high < 1) down++; else up++; } expect(down).toBeGreaterThan(80); expect(up).toBeGreaterThan(200);
    for (const s of a.spots) {
      for (const h of course.holes) for (const spot of [h.centre, ...h.tees]) expect(Math.hypot(s.x - spot.x, s.z - spot.z)).toBeGreaterThan(20);
      expect(course.fields.path.bilinear(s.x, s.z)).toBeLessThan(0); expect(['green', 'tee', 'fairway', 'sand', 'water']).not.toContain(course.surface(s.x, s.z));
    }
  });
  it('moves every balloon smoothly from the grass to the landing', () => {
    const a = fresh(), q = blank();
    for (const [i, l] of a.launches.entries()) {
      if (i % 9) continue; const start = NOW - ((NOW - l.offset) % PERIOD); let top = 0, golf = Infinity; a.pose(i, start + 0.01, q); expect(q.tilt).toBeGreaterThan(1); expect(q.fill).toBeLessThan(0.2);
      for (let t = 1; t < PERIOD; t += 1) { a.pose(i, start + t, p); expect(Math.hypot(p.x - q.x, p.high - q.high, p.z - q.z)).toBeLessThan(9); expect(Math.abs(p.tilt - q.tilt)).toBeLessThan(0.14); expect(p.high).toBeGreaterThanOrEqual(0); top = Math.max(top, p.high); if (t > l.hold + 90 && t < l.hold + 230) golf = Math.min(golf, p.high); Object.assign(q, p); }
      expect(top).toBeGreaterThan(100); if (l.skims !== null) expect(golf).toBeLessThan(28); expect(p.fill).toBeLessThan(0.05);
    }
  });
  it('is the same for everybody on the course at one moment', () => { const a = fresh(), b = fresh(), q = blank(); for (const i of [0, 77, 200]) expect(a.pose(i, NOW, p)).toEqual(b.pose(i, NOW, q)); });

  it('bursts when a ball meets it, and comes down in a heap', () => {
    const a = fresh(), up = a.launches.findIndex((_, i) => { a.pose(i, NOW, p); return p.high > 25 && p.high < 60; }); a.pose(up, NOW, p); const ground = course.height(p.x, p.z), high = p.high, ball = new BallSim(course, { windX: 0, windZ: 0, stimp: 9, firmness: 0.5, airDensity: 1 }, 1);
    ball.place(0, 0); ball.mode = 'air'; Object.assign(ball.pos, { x: p.x + p.size * 0.6, y: ground + high + p.size, z: p.z }); Object.assign(ball.vel, { x: -40, y: 5, z: 0 }); expect(a.strike(ball, NOW)).toBeNull();
    ball.pos.x = p.x + p.size * 0.45; const b = a.strike(ball, NOW)!; expect(b.launch).toBe(up); expect(ball.speed).toBeLessThan(20); expect(a.strike(Object.assign(ball, { mode: 'air' }), NOW)).toBeNull();
    let last = high + 0.01; for (let t = 0; t < b.lands - NOW; t += 0.1) { a.pose(up, NOW + t, p); expect(p.high).toBeLessThanOrEqual(last + 1e-9); last = p.high; } expect(last).toBeLessThan(1.5); expect(b.lands - NOW).toBeLessThan(9);
    a.pose(up, b.lands + 4, p); expect(p.high).toBe(0); expect(p.tilt).toBeGreaterThan(1.4); expect(p.sag).toBe(1); expect(p.fill).toBeLessThan(0.4); expect(p.tear).toBe(1); expect(a.heart(b, b.lands + 4).y).toBeLessThan(ground + 4);
    // Packed away, and not seen again until its next turn on the grass.
    expect(a.pose(up, b.lands + LIES + 1, p).shown).toBe(false); expect(a.pose(up, NOW + PERIOD, p).shown).toBe(true); expect(p.tear).toBe(0); expect(a.bursts.size).toBe(0);
  });
  it('bursts one that is still standing on the grass', () => {
    const a = fresh(), i = a.launches.findIndex((_, k) => { a.pose(k, NOW, p); return p.high === 0 && p.fill === 1 && p.tilt < 0.05; }); a.pose(i, NOW, p); const b = a.touching({ x: p.x, y: course.height(p.x, p.z) + p.size, z: p.z }, NOW); expect(b).toBe(i); const w = a.burst(i, NOW); a.pose(i, w.lands + 4, p); expect(p.tilt).toBeGreaterThan(1.4); expect(p.high).toBe(0);
  });

  it('has people about, off the holes', () => { const f = visitors(course, fresh().spots, 64); expect(f.length).toBeGreaterThan(200); for (const v of f) expect(['green', 'tee', 'water', 'sand']).not.toContain(course.surface(v.x, v.z)); });
  it('is lit by a low sun in the east-south-east, and only here', () => {
    const s = sunDirection(course.data); expect(s.y).toBeCloseTo(Math.sin((11 * Math.PI) / 180), 5); expect(s.x).toBeGreaterThan(0.9);
    expect(lightOf({ look: { balloons: true } })).toMatchObject({ azimuth: 134, elevation: 38, sky: 'sky-clear.webp', sun: 1, ambient: 1 }); expect(lightOf({}).azimuth).toBe(214);
  });
  it('packs how the cloth flutters and rips into one number', () => { for (const flap of [0, 0.4, 1]) for (const tear of [0, 0.5, 1]) { const w = Math.fround(packed(flap, tear)); expect(Math.floor(w + 0.001) / 20).toBeCloseTo(tear, 5); expect((w % 1) / 0.9).toBeCloseTo(flap, 4); } });
});
