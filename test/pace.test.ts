import { describe, expect, it } from 'vitest';
import { Backlog, PATIENCE, Rest, spacing } from '../src/render/pace';

/** Frames a second drawn on a screen of `hz`, when every refresh closer than `least` milliseconds to the last drawn one is skipped. */
function drawn(hz: number, least: number): number {
  let last = 0, n = 0;
  for (let i = 1; i <= hz * 10; i++) { const t = (i * 1000) / hz; if (t - last >= least) { last = t; n++; } }
  return Math.round(n / 10);
}
const at = { touch: true, panel: false, saver: false };

describe('frame pacing', () => {
  it('draws every refresh of a 60 or 90 Hz phone in play, and 60 of 120', () => {
    expect([60, 90, 120].map((hz) => drawn(hz, spacing(at)))).toEqual([60, 90, 60]);
  });
  it('leaves computers alone', () => { expect(drawn(144, spacing({ ...at, touch: false }))).toBe(144); });
  it('halves behind a panel', () => { expect([60, 90, 120].map((hz) => drawn(hz, spacing({ ...at, panel: true })))).toEqual([30, 30, 30]); });
  it('holds 30 everywhere with battery saver on', () => {
    for (const touch of [true, false]) expect([60, 90, 120].map((hz) => drawn(hz, spacing({ ...at, touch, saver: true })))).toEqual([30, 30, 30]);
  });
});

describe('holding frames back for the graphics card', () => {
  const never = new Promise<void>(() => {});
  it('waits for a card that is three frames behind', async () => {
    let drawn = () => {}; const slow = new Promise<void>((r) => { drawn = r; }), b = new Backlog(() => 0);
    for (let i = 0; i < 3; i++) b.sent(slow);
    expect(b.busy()).toBe(true);
    drawn(); await slow; expect(b.busy()).toBe(false);
  });
  it('tells how long the card works on a frame, not how long the frame waited', async () => {
    let t = 0; const ends: (() => void)[] = [], b = new Backlog(() => t); for (let i = 0; i < 2; i++) b.sent(new Promise<void>((r) => { ends.push(r); }));
    for (const end of ends) { t += 20; end(); await Promise.resolve(); await Promise.resolve(); } expect(b.took).toBeCloseTo(20);
  });
  it('does not stand still for good when the reports never come', () => {
    let t = 0; const b = new Backlog(() => t);
    for (let i = 0; i < 3; i++) b.sent(never);
    t = PATIENCE; expect(b.busy()).toBe(true);
    t = PATIENCE + 1; expect(b.busy()).toBe(false);
  });
});

describe('resting while nothing moves', () => {
  const eye = (x = 0, turn = 0, fov = 50) => ({ fov, position: { x, y: 0, z: 0 }, quaternion: { x: 0, y: Math.sin(turn / 2), z: 0, w: Math.cos(turn / 2) } });
  /** Draws on from `t` for two seconds. */
  const watch = (r: Rest, t: number, at: (k: number) => ReturnType<typeof eye>, moving = false): number => { for (let i = 1; i <= 120; i++) r.drawn(t += 1000 / 60, at(i), moving); return t; };
  it('begins a second after everything has come to a stop, and ends at the first touch', () => {
    const r = new Rest(), t = watch(r, 0, () => eye()); expect(r.resting(t)).toBe(true); r.stir(t); expect(r.resting(t + 1)).toBe(false);
  });
  it('never begins while the eye walks, turns or zooms, or something else moves', () => {
    for (const [at, moving] of [[(k: number) => eye(k * 0.02)], [(k: number) => eye(0, k * 0.002)], [(k: number) => eye(0, 0, 50 + k * 0.05)], [() => eye(), true]] as const) { const r = new Rest(); expect(r.resting(watch(r, 0, at, moving))).toBe(false); }
  });
  it('halves a phone and leaves a computer alone', () => {
    expect([60, 90, 120].map((hz) => drawn(hz, spacing({ ...at, rest: true })))).toEqual([30, 30, 30]); expect(drawn(144, spacing({ ...at, touch: false, rest: true }))).toBe(144);
  });
});
