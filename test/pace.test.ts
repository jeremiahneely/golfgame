import { describe, expect, it } from 'vitest';
import { spacing } from '../src/render/pace';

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
