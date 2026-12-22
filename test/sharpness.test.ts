import { expect, test } from 'vitest';
import { Sharpness } from '../src/render/sharpness';

/** Runs a device whose frame time depends on the scene size. */
function play(cost: (scale: number) => number, frames = 1500): Sharpness {
  const s = new Sharpness(() => {}); for (let i = 0; i < frames; i++) s.frame(cost(s.scale)); return s;
}
test('a fast device keeps the full size', () => { expect(play(() => 16.7).scale).toBe(1); });
test('a device held to 30 frames a second keeps the full size', () => { expect(play(() => 33.3).scale).toBe(1); });
test('a device that is short of power draws a smaller picture', () => { expect(play((k) => 8 + 26 * k * k).scale).toBeLessThan(0.75); });
