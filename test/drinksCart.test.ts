import { describe, expect, it } from 'vitest';
import { rng } from '../src/physics/types';
import { Trolley, driver, stopBy } from '../src/people/trolley';
import { STEP, loadCourse, sceneAt } from './helpers';

describe('the drinks cart', () => {
  const course = loadCourse('dam9'), h = course.holes[0], at = h.tee('middle'), aim = Math.atan2(h.centre.x - at.x, -(h.centre.z - at.z));
  const called = (seed: number) => { const t = new Trolley(course, seed, rng(4)), w = sceneAt(at.x, at.z, aim); t.send(true); for (let k = 0; k < 90 / STEP && !t.open; k++) t.update(STEP, w); expect(t.open).toBe(true); return { t, w }; };

  it('leaves by itself, but not while somebody is ordering', () => {
    const { t, w } = called(0); w.busy = true; for (let k = 0; k < 200 / STEP; k++) t.update(STEP, w); expect(t.mode).toBe('serving');
    w.busy = false; for (let k = 0; k < 50 / STEP; k++) t.update(STEP, w); expect(t.mode).not.toBe('serving'); w.eye.x += 60; for (let k = 0; k < 160 / STEP; k++) t.update(STEP, w); expect(t.here).toBe(false);
  });
  it('comes back to a customer who has moved on after calling it', () => {
    const { t, w } = called(1), x = at.x + (h.centre.x - at.x) * 0.5, z = at.z + (h.centre.z - at.z) * 0.5; w.goal = { x, z, aim }; w.eye.x = x; w.eye.z = z;
    t.update(STEP, w); expect(t.mode).toBe('coming'); for (let k = 0; k < 90 / STEP && !t.open; k++) t.update(STEP, w); expect(t.open).toBe(true); expect(Math.hypot(t.x - x, t.z - z)).toBeLessThan(30);
  });
  it('stops to the side of the shot', () => { for (const c of course.holes) { const p = c.tee('middle'), a = Math.atan2(c.centre.x - p.x, -(c.centre.z - p.z)), s = stopBy(course, { x: p.x, z: p.z, aim: a }, [])!, off = Math.atan2(s.x - p.x, -(s.z - p.z)) - a; expect(Math.cos(off), `hole ${c.number}`).toBeLessThan(0.65); } });

  it('drives at whoever hits a woman, and lets it go once they are down', () => {
    const { t, w } = called(0); expect(driver(0, 0).woman).toBe(true); expect(t.hit(null)).toBe(true); w.foe = { x: at.x, z: at.z, vx: 0, vz: 0, fair: true, down: false }; let speed = 0, k = 0;
    for (; k < 40 / STEP; k++) { t.update(STEP, w); if (t.mode === 'cross' && t.speed > 2.5 && t.covers(w.foe, 0.3)) { speed = t.speed; break; } }
    expect(speed).toBeGreaterThan(4); w.foe.down = true; t.update(STEP, w); expect(t.mode).toBe('leaving'); expect(t.foe).toBe(null);
  });
  it('waits until the ball has stopped, and gives up in the end', () => {
    const { t, w } = called(0); t.hit(null); w.foe = { x: at.x + 30, z: at.z, vx: 0, vz: 0, fair: false, down: false }; for (let k = 0; k < 30 / STEP; k++) { t.update(STEP, w); expect(t.covers(w.foe, 1)).toBe(false); }
    expect(t.mode).toBe('cross'); for (let k = 0; k < 200 / STEP; k++) t.update(STEP, w); expect(t.mode).not.toBe('cross');
  });
  it('gets nothing at all from a man who is hit', () => { const { t, w } = called(1), was = { x: t.x, z: t.z }; expect(driver(1, 0).woman).toBe(false); expect(t.hit(null)).toBe(false); for (let k = 0; k < 10 / STEP; k++) t.update(STEP, w); expect(t.mode).toBe('serving'); expect(t.x).toBe(was.x); expect(t.z).toBe(was.z); expect(t.out).toBe(true); });
});
