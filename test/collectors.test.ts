import { describe, expect, it } from 'vitest';
import { drivable, laps } from '../src/course/collecting';
import { rangeLine } from '../src/course/practice';
import { Golfer } from '../src/actors/golfer';
import { Collectors, FULL, blowsUp, type Noise } from '../src/game/collectors';
import { mood } from '../src/game/operators';
import { BallSim } from '../src/physics/ball';
import { airDensity, MPH } from '../src/physics/types';
import { golferAssets } from './golferFixture';
import { COURSES, held, loadCourse } from './helpers';

describe.each(COURSES)('ball collectors at %s', (id) => {
  const at = held(() => { const course = loadCourse(id); return { course, line: rangeLine(course), routes: laps(course) }; });
  it('drive wherever there is a range, one on each side', () => { expect(at.routes.length).toBe(at.line ? 2 : 0); });
  it('have a long clear route in front of the tee', ({ skip }) => {
    const { course, line, routes } = at; skip(!line);
    for (const r of routes) {
      // A short range only has room for a short lap.
      expect(r.length).toBeGreaterThan(Math.min(250, line!.reach * 2));
      for (let s = 0; s < r.length; s += 0.5) {
        const p = r.at(s), out = (p.x - line!.x) * line!.fx + (p.z - line!.z) * line!.fz;
        expect(drivable(course, p.x, p.z, 1.6), `${s.toFixed(1)} m round`).toBe(true); expect(out).toBeGreaterThan(44); expect(out).toBeLessThan(line!.reach);
      }
    }
  });
  it('never meet', ({ skip }) => {
    const { line, routes } = at; skip(!line);
    const [a, b] = routes.map((r) => Array.from({ length: Math.floor(r.length / 2) }, (_, i) => r.at(i * 2)));
    expect(Math.min(...a.map((p) => Math.min(...b.map((q) => Math.hypot(p.x - q.x, p.z - q.z)))))).toBeGreaterThan(4.5);
  });
});

describe('hitting a ball collector', () => {
  const course = loadCourse('dam9'), assets = golferAssets(), like = new Golfer(assets, { height: (x, z) => course.height(x, z) }), all = new Collectors(course, assets, like, null), c = all.list[0], heard: Noise[] = [];
  all.onNoise = (n) => heard.push(n);
  const line = rangeLine(course)!, run = (s: number, people: { x: number; z: number }[] = []) => { for (let t = 0; t < s; t += 1 / 60) all.update(1 / 60, line, people); };
  const fresh = () => { all.reset(); heard.length = 0; run(1); };
  /** Sends a ball at the side of the cage and reports what the first touch did. */
  const shot = (launch: number, arriving: number) => {
    const b = new BallSim(course, { airDensity: airDensity(1600, 20), stimp: 10, windX: 0, windZ: 0, firmness: 0.5 }), sx = Math.cos(c.yaw), sz = -Math.sin(c.yaw); Object.assign(b.pos, { x: c.at.x + sx * 5, y: c.at.y + 1.3, z: c.at.z + sz * 5 }); b.launch({ x: -sx * arriving, y: 1, z: -sz * arriving }, { x: 0, y: 0, z: 0 }, false);
    for (let i = 0; i < 480; i++) { b.advance(1 / 240); const hit = all.strike(b, launch, true); if (hit) return { ...hit, ball: b, away: b.vel.x * sx + b.vel.z * sz }; }
    return null;
  };
  it('counts 100 mph off the club as a full shot', () => {
    expect(blowsUp(100 * MPH, 25)).toBe(true); expect(blowsUp(99.9 * MPH, 25)).toBe(false); expect(blowsUp(FULL * 1.5, 2)).toBe(false);
  });
  it('clangs off for a slow shot, and the ball bounces away', () => {
    fresh(); const hit = shot(60 * MPH, 15)!; expect(hit.boom).toBe(false); expect(hit.away).toBeGreaterThan(1); expect(heard).toContain('clang'); expect(heard).not.toContain('boom'); expect(c.blown).toBeNull(); expect(c.hits).toBe(1);
  });
  it('stops, then carries on collecting', () => { fresh(); shot(60 * MPH, 15); run(1.5); expect(c.speed).toBe(0); run(6); expect(c.speed).toBeGreaterThan(1.5); });
  it('makes the driver crosser each time', () => { fresh(); const moods = [1, 2, 3, 4].map(() => { shot(60 * MPH, 15); run(12); return mood(c.hits); }); expect(moods).toEqual([0, 1, 1, 2]); });
  it('blows up for a full shot, and a new one turns up with a clean slate', () => {
    fresh(); shot(60 * MPH, 15); expect(shot(120 * MPH, 27)!.boom).toBe(true); expect(heard).toContain('boom'); expect(c.blown).toBe(0); expect(all.list[1].blown).toBeNull();
    run(10); const p = c.driver.group.position; expect(Math.abs(p.y - course.height(p.x, p.z))).toBeLessThan(0.3); expect(c.blown).toBeGreaterThan(9);
    run(24); expect(c.blown).toBeNull(); expect(c.hits).toBe(0); expect(c.speed).toBeGreaterThan(1.5); expect(c.model.blown).toBeFalsy();
  });
  it('is only a wreck once it has blown up', () => { fresh(); shot(120 * MPH, 27); run(1); const was = c.blown; shot(120 * MPH, 27); expect(c.blown).toBe(was); });
  it('waits for anyone in its way', () => { fresh(); run(3); const who = { x: c.at.x + Math.sin(c.yaw) * 7, z: c.at.z + Math.cos(c.yaw) * 7 }; run(5, [who]); expect(c.speed).toBe(0); expect(Math.hypot(who.x - c.at.x, who.z - c.at.z)).toBeGreaterThan(3); expect(heard).toContain('honk'); });
});
