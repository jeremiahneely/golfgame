import { describe, expect, it } from 'vitest';
import type { Drill } from '../src/game/options';
import { Practice } from '../src/game/practice';
import { rangeLine } from '../src/course/practice';
import { CLUBS } from '../src/physics/shot';
import { YARD } from '../src/physics/types';
import { COURSES, held, loadCourse, onFoot } from './helpers';

/** The real course has nothing else to practise on. */
const PUTTING_ONLY = ['unm-north', 'kawana-fuji'];
/** Repeatable numbers from 0 to 1. */
const dice = (seed = 7) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

describe.each(COURSES)('practice at %s', (id) => {
  const at = held(() => { const course = loadCourse(id); return { course, kinds: course.areas.map((a) => a.kind) }; });
  it('has every part of a practice ground, or the ones the real course has', () => {
    const { kinds } = at;
    expect(kinds).toEqual(PUTTING_ONLY.includes(id) ? ['putting'] : id === 'arthur-b-sim' ? ['putting', 'chipping'] : ['range', 'putting', 'chipping']);
  });
  it('can be walked to from the first tee', () => {
    const { course } = at;
    const reached = onFoot(course);
    for (const a of course.areas) { const s = new Practice(course, a.kind, () => 'mixed', dice()).spot(); expect(reached(s), a.name).toBe(true); }
  }, 30_000);
  it('has a range to hit from and flags in the open', ({ skip }) => {
    const { course, kinds } = at; skip(!kinds.includes('range'));
    const l = rangeLine(course)!, session = new Practice(course, 'range', () => 'mixed', dice());
    // Westman Islands (about 112 yd) and Carroll National (about 120 yd) have physically short ranges.
    expect(l.reach / YARD).toBeGreaterThan(id === 'westman-islands' || id === 'carroll-national' ? 95 : 200);
    for (let i = 0; i < 40; i++) {
      const s = session.spot(); expect(course.surface(s.x, s.z)).toBe('tee');
      session.finish({ club: CLUBS[0].name, from: s, carry: s, end: s, aim: 0, holed: false, lost: false });
    }
    for (const h of session.area.holes) {
      const p = h.pins[0], out = (p.x - l.x) * l.fx + (p.z - l.z) * l.fz;
      expect(out, h.name).toBeGreaterThan(id === 'westman-islands' ? 20 : 40); expect(out, h.name).toBeLessThan(id === 'westman-islands' ? l.reach + 1e-6 : l.reach);
      expect(course.outOfBounds(p.x, p.z), h.name).toBe(false); expect(course.fields.water.bilinear(p.x, p.z), h.name).toBeLessThan(0);
      expect(course.treesNear(p.x, p.z).some((t) => Math.hypot(t.x - p.x, t.z - p.z) < t.trunkRadius + 1), h.name).toBe(false);
    }
  });
  it.each(['putting', 'chipping'] as const)('gives fair spots for %s', (kind) => {
    const { course, kinds } = at;
    if (!kinds.includes(kind)) return;
    for (const drill of ['short', 'medium', 'long', 'mixed'] satisfies Drill[]) {
      const session = new Practice(course, kind, () => drill, dice());
      for (let i = 0; i < 40; i++) {
        const s = session.spot(), on = course.surface(s.x, s.z), d = Math.hypot(s.x - session.pin.x, s.z - session.pin.z);
        expect(course.surface(session.pin.x, session.pin.z)).toBe('green');
        if (kind === 'putting') expect(on).toBe('green'); else expect(['rough', 'fairway', 'sand']).toContain(on);
        expect(d).toBeGreaterThan(0.4); expect(d).toBeLessThan(60); session.change();
      }
    }
  });
});

describe('a practice session', () => {
  const course = loadCourse(), far = (x: number) => ({ x, z: 0 }), start = (kind: 'putting' | 'chipping') => new Practice(course, kind, () => 'medium', dice());
  it('stays on a putt until it is holed, and counts only first tries', () => {
    const p = start('putting'), s = p.spot(), putt = (holed: boolean) => p.finish({ club: 'Putter', from: s, carry: s, end: holed ? p.pin : { x: p.pin.x + 1, z: p.pin.z }, aim: 0, holed, lost: false }).fresh;
    expect([putt(false), putt(true), putt(true)]).toEqual([false, true, true]);
    expect(p.sub).toBe('1 of 2 holed first time');
  });
  it('moves on from a chip that finishes close', () => {
    const p = start('chipping'), s = p.spot(), chip = (left: number) => p.finish({ club: 'Sand wedge', from: s, carry: s, end: { x: p.pin.x + left, z: p.pin.z }, aim: 0, holed: false, lost: false }).fresh;
    expect([chip(3), chip(1)]).toEqual([false, true]);
  });
  it('reads carry and direction on the range', () => {
    const p = new Practice(course, 'range', () => 'mixed', dice());
    // Aimed along +x, so a ball at positive z is to the right.
    const said = p.finish({ club: '7 iron', from: far(0), carry: far(150 * YARD), end: { x: 160 * YARD, z: 5 * YARD }, aim: 90, holed: false, lost: false });
    expect(said.title).toBe('150 yard carry'); expect(said.body).toContain('5 yards right');
  });
});
