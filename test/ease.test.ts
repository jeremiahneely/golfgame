import { describe, expect, test } from 'vitest';
import { Ease } from '../src/render/ease';

/** A phone with a screen that asks for a picture every `beat` ms and a graphics chip that takes `cost` for each, given the size of the scene and the minutes played. At most three pictures wait. */
function play(cost: (k: number, min: number) => number, { beat = 1000 / 60, mins = 5, hitch = 0, least = 0.75 } = {}) {
  let seed = 7, free = 0, last = 0, changes = 0, late = 0, drawn = 0, low = 1, was = 0; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, out: number[] = [], sizes: number[] = [];
  const e = new Ease((k) => { changes++; low = Math.min(low, k); }, least);
  for (let t = beat; t < mins * 60000; t += beat) {
    if (hitch && Math.floor(t / hitch) > Math.floor(was / hitch)) t += Math.ceil(80 / beat) * beat;
    e.tick(t - was); was = t; while (out.length && out[0] <= t) out.shift(); if (out.length >= 3 || t - last < 10) continue;
    free = Math.max(free, t) + cost(e.scale, t / 60000) * (0.96 + 0.08 * rnd()); out.push(free); const ms = t - last; last = t; drawn++; if (ms > beat * 1.45 && ms > 20) late++; e.frame(ms); sizes.push(e.scale);
  }
  return { changes, late: late / drawn, low, end: e.scale, mean: sizes.reduce((a, b) => a + b, 0) / sizes.length };
}
const hot = (ms: number, pixels = 0.7) => (k: number): number => ms * (1 - pixels + pixels * k * k);

describe('a phone at 60', () => {
  test('keeps its full size where the chip keeps up, on any screen', () => { for (const beat of [1000 / 60, 1000 / 120, 1000 / 90, 20]) expect(play(hot(Math.max(10, beat) * 0.85), { beat }).changes).toBe(0); });
  test('loses no sharpness to a hitch now and then', () => { expect(play(hot(13), { hitch: 5000 }).changes).toBe(0); });
  test('held to 30 by the phone it keeps the full size', () => { expect(play(hot(13), { beat: 1000 / 30 }).changes).toBe(0); });
  test('gives up as much as it takes when the chip is too slow, and then few pictures come late', () => {
    for (const ms of [17.5, 19, 21]) { const p = play(hot(ms)); expect(p.end, `${ms}`).toBeLessThan(1); expect(p.late, `${ms}`).toBeLessThan(0.004); expect(p.changes, `${ms}`).toBeLessThan(25); }
  });
  test('follows a phone that warms up, and comes back as it cools', () => {
    const p = play((k, m) => hot(14 + 7 * Math.min(1, m / 4))(k), { mins: 8 }); expect(p.late).toBeLessThan(0.02); expect(p.end).toBeLessThan(0.9);
    const q = play((k, m) => hot(m < 2 ? 20 : 13)(k), { mins: 8 }); expect(q.low).toBeLessThan(0.9); expect(q.end).toBeGreaterThan(0.97);
  });
  test('keeps its sharpness where the time goes somewhere else', () => { expect(play(hot(26, 0), { mins: 10 }).mean).toBeGreaterThan(0.85); });
  test('never goes below the least size it is given', () => { expect(play(hot(40)).low).toBe(0.75); expect(play(hot(40), { least: 1 }).changes).toBe(0); });
});
