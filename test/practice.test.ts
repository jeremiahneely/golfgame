import { describe, expect, it } from 'vitest';
import { Practice } from '../src/game/practice';
import { YARD, rng } from '../src/physics/types';
import { loadCourse } from './helpers';

describe('a practice session', () => {
  const course = loadCourse(), far = (x: number) => ({ x, z: 0 }), start = (kind: 'putting' | 'chipping') => new Practice(course, kind, () => 'medium', rng(7));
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
    const p = new Practice(course, 'range', () => 'mixed', rng(7));
    // Aimed along +x, so a ball at positive z is to the right.
    const said = p.finish({ club: '7 iron', from: far(0), carry: far(150 * YARD), end: { x: 160 * YARD, z: 5 * YARD }, aim: 90, holed: false, lost: false });
    expect(said.title).toBe('150 yard carry'); expect(said.body).toContain('5 yards right');
  });
});
