import { describe, expect, it } from 'vitest';
import { rng } from '../src/physics/types';
import { Trolley, driver, stopBy, type Scene } from '../src/people/trolley';
import { drivable } from '../src/people/way';
import { COURSES, loadCourse } from './helpers';

const DT = 1 / 30;
const scene = (x: number, z: number, aim: number | null): Scene => ({ goal: { x, z, aim }, foe: null, busy: false, about: [], eye: { x: x - Math.sin(aim ?? 0) * 5, z: z + Math.cos(aim ?? 0) * 5, fx: Math.sin(aim ?? 0), fz: -Math.cos(aim ?? 0) } });

describe('the drinks cart', () => {
  it.each(COURSES)('finds a customer anywhere on %s and keeps to where it may go', (id) => {
    const c = loadCourse(id), late: string[] = [], bad: string[] = []; let slow = 0, n = 0;
    for (const h of c.holes) {
      const tee = h.tee('middle'), pin = h.centre, spots = [[tee.x, tee.z], [tee.x + (pin.x - tee.x) * 0.55, tee.z + (pin.z - tee.z) * 0.55], [pin.x + 6, pin.z]] as const;
      for (const [k, [x, z]] of spots.entries()) {
        if (c.outOfBounds(x, z) || c.fields.water.bilinear(x, z) > 0) continue; n++;
        const aim = Math.atan2(pin.x - x, -(pin.z - z)), t = new Trolley(c, 0, rng(h.number * 10 + k)), w = scene(x, z, aim); t.send(true); let time = 0;
        for (; time < 90 && !t.open; time += DT) { t.update(DT, w); if (t.speed > 0) { const s = c.surface(t.x, t.z); if (['green', 'sand', 'tee', 'water'].includes(s) || !drivable(c, t.x, t.z, 0.6, 2)) bad.push(`${h.number}/${k} ${s} ${t.x.toFixed()} ${t.z.toFixed()}`); } }
        slow = Math.max(slow, time); if (!t.open) late.push(`${h.number}/${k} ${t.mode} left ${t.left.toFixed(0)}`);
        else { const d = Math.hypot(t.x - x, t.z - z); if (d > 60) late.push(`${h.number}/${k} far ${d.toFixed(0)}`); }
      }
    }
    console.log(id, n, 'slowest', slow.toFixed(0), late, [...new Set(bad)].slice(0, 6), bad.length);
    expect(late).toEqual([]); expect(bad).toEqual([]);
  }, 60000);

  const course = loadCourse('dam9'), h = course.holes[0], at = h.tee('middle'), aim = Math.atan2(h.centre.x - at.x, -(h.centre.z - at.z));
  const called = (seed: number) => { const t = new Trolley(course, seed, rng(4)), w = scene(at.x, at.z, aim); t.send(true); for (let k = 0; k < 90 / DT && !t.open; k++) t.update(DT, w); expect(t.open).toBe(true); return { t, w }; };

  it('leaves by itself, but not while somebody is ordering', () => {
    const { t, w } = called(0); w.busy = true; for (let k = 0; k < 200 / DT; k++) t.update(DT, w); expect(t.mode).toBe('serving');
    w.busy = false; for (let k = 0; k < 50 / DT; k++) t.update(DT, w); expect(t.mode).not.toBe('serving'); w.eye.x += 60; for (let k = 0; k < 160 / DT; k++) t.update(DT, w); expect(t.here).toBe(false);
  });
  it('comes back to a customer who has moved on after calling it', () => {
    const { t, w } = called(1), x = at.x + (h.centre.x - at.x) * 0.5, z = at.z + (h.centre.z - at.z) * 0.5; w.goal = { x, z, aim }; w.eye.x = x; w.eye.z = z;
    t.update(DT, w); expect(t.mode).toBe('coming'); for (let k = 0; k < 90 / DT && !t.open; k++) t.update(DT, w); expect(t.open).toBe(true); expect(Math.hypot(t.x - x, t.z - z)).toBeLessThan(30);
  });
  it('stops to the side of the shot', () => { for (const c of course.holes) { const p = c.tee('middle'), a = Math.atan2(c.centre.x - p.x, -(c.centre.z - p.z)), s = stopBy(course, { x: p.x, z: p.z, aim: a }, [])!, off = Math.atan2(s.x - p.x, -(s.z - p.z)) - a; expect(Math.cos(off), `hole ${c.number}`).toBeLessThan(0.65); } });

  it('drives at whoever hits a woman, and lets it go once they are down', () => {
    const { t, w } = called(0); expect(driver(0, 0).woman).toBe(true); expect(t.hit(null)).toBe(true); w.foe = { x: at.x, z: at.z, vx: 0, vz: 0, fair: true, down: false }; let speed = 0, k = 0;
    for (; k < 40 / DT; k++) { t.update(DT, w); if (t.mode === 'cross' && t.speed > 2.5 && t.covers(w.foe, 0.3)) { speed = t.speed; break; } }
    console.log('caught after', (k * DT).toFixed(1), 'at', speed.toFixed(1)); expect(speed).toBeGreaterThan(4); w.foe.down = true; t.update(DT, w); expect(t.mode).toBe('leaving'); expect(t.foe).toBe(null);
  });
  it.each(COURSES)('gets hold of somebody who stands still, from any side, on %s', (id) => {
    const c = loadCourse(id), missed: string[] = []; let n = 0;
    for (const h of c.holes.slice(0, 9)) for (let k = 0; k < 3; k++) {
      const p = h.tee('middle'), x = p.x + (h.centre.x - p.x) * (0.3 + 0.2 * k), z = p.z + (h.centre.z - p.z) * (0.3 + 0.2 * k); if (!drivable(c, x, z)) continue; const w = scene(x, z, 1), t = new Trolley(c, 0, rng(h.number * 3 + k)); t.send(true); for (let j = 0; j < 60 / DT && !t.open; j++) t.update(DT, w); if (!t.open) continue; n++;
      const a = k * 2 + h.number, foe = { x: t.x + Math.sin(a) * 2.2, z: t.z + Math.cos(a) * 2.2, vx: 0, vz: 0, fair: true, down: false }; if (!drivable(c, foe.x, foe.z, 0.9)) continue; w.foe = foe; t.hit(null); let time = 0; for (; time < 45; time += DT) { t.update(DT, w); if (t.mode === 'cross' && t.speed > 2.2 && t.covers(foe, 0.3)) break; } if (time >= 45) missed.push(`${h.number}/${k}`);
    }
    expect(n).toBeGreaterThan(8); expect(missed.length, missed.join()).toBeLessThanOrEqual(n * 0.1);
  });
  it('waits until the ball has stopped, and gives up in the end', () => {
    const { t, w } = called(0); t.hit(null); w.foe = { x: at.x + 30, z: at.z, vx: 0, vz: 0, fair: false, down: false }; for (let k = 0; k < 30 / DT; k++) { t.update(DT, w); expect(t.covers(w.foe, 1)).toBe(false); }
    expect(t.mode).toBe('cross'); for (let k = 0; k < 200 / DT; k++) t.update(DT, w); expect(t.mode).not.toBe('cross');
  });
  it('gets nothing at all from a man who is hit', () => { const { t, w } = called(1), was = { x: t.x, z: t.z }; expect(driver(1, 0).woman).toBe(false); expect(t.hit(null)).toBe(false); for (let k = 0; k < 10 / DT; k++) t.update(DT, w); expect(t.mode).toBe('serving'); expect(t.x).toBe(was.x); expect(t.z).toBe(was.z); expect(t.out).toBe(true); });
});
