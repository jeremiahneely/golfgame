import { expect, test } from 'vitest';
import { Sharpness } from '../src/render/sharpness';

/** Runs a device whose frame time depends on the scene size. */
function play(cost: (scale: number) => number, frames = 1500): Sharpness {
  const s = new Sharpness(() => {}); for (let i = 0; i < frames; i++) s.frame(cost(s.scale)); return s;
}
test('a fast device keeps the full size', () => { expect(play(() => 16.7).scale).toBe(1); });
test('a device held to 30 frames a second keeps the full size', () => { expect(play(() => 33.3).scale).toBe(1); });
test('a device that is short of power draws a smaller picture', () => { expect(play((k) => 8 + 26 * k * k).scale).toBeLessThan(0.75); });
test('a phone keeps the least size it is given', () => { const s = new Sharpness(() => {}, 0.5 / 0.6); for (let i = 0; i < 1500; i++) s.frame(8 + 40 * s.scale ** 2); expect(s.scale).toBe(0.85); });
test('one bad spell does not cost sharpness for good', () => {
  const s = new Sharpness(() => {}); for (let i = 0; i < 200; i++) s.frame(40 * s.scale ** 2); expect(s.scale).toBeLessThan(1);
  for (let i = 0; i < 4000; i++) s.frame(16.7); expect(s.scale).toBe(1);
});
test('a size that is too slow is tried again less and less often', () => {
  let tries = 0, was = 1; const s = new Sharpness((k) => { if (k > was) tries++; was = k; }); for (let i = 0; i < 40000; i++) s.frame(s.scale > 0.75 ? 25 : 16.7); expect(s.scale).toBe(0.7); expect(tries).toBeLessThan(8);
});
test('a phone that slips a little as it warms up gives a little, and no more', () => {
  // What it takes, seen on a screen that waits for the next of its 60 pictures a second with part of the frames that are late.
  const warm = (k: number): number => { const t = 3 + 15 * k ** 2; return t > 16.7 ? 16.7 + (t - 16.7) * 1.2 : 16.7; }, s = new Sharpness(() => {}, 0.5 / 0.6);
  for (let i = 0; i < 300; i++) s.frame(warm(s.scale)); expect(s.scale).toBe(0.92);
});
test('a phone goes on to the next size where one step was not enough', () => {
  const s = new Sharpness(() => {}, 0.5 / 0.6); for (let i = 0; i < 400; i++) s.frame(Math.max(16.7, 3 + 19 * s.scale ** 2)); expect(s.scale).toBe(0.85);
});
test('a phone whose time does not go into the picture keeps it sharp', () => { const s = new Sharpness(() => {}, 0.5 / 0.6); for (let i = 0; i < 600; i++) s.frame(19 + s.scale * 0.5); expect(s.scale).toBe(1); });
test('at a small picture there is nothing to give', () => { const s = new Sharpness(() => {}, 0.599 / 0.6); for (let i = 0; i < 600; i++) s.frame(8 + 20 * s.scale ** 2); expect(s.scale).toBe(1); });
