import { describe, expect, it } from 'vitest';
import { ballPixels, pinPixels } from '../src/render/props';
import { BALL_RADIUS, PIN_RADIUS } from '../src/physics/types';

/** The width in screen pixels on a phone held sideways: 390 high, 50 degrees of view. */
const pixel = (2 * Math.tan((50 * Math.PI) / 360)) / 390;
const shown = (d: number, radius: number, floor: (d: number) => number): number => Math.max((2 * radius) / (pixel * d), floor(d));

describe('a pin and a ball seen from far off', () => {
  for (const [name, radius, floor] of [['pin', PIN_RADIUS, pinPixels], ['ball', BALL_RADIUS, ballPixels]] as const) {
    it(`${name} never looks wider farther away, and is never lost`, () => {
      let last = Infinity;
      for (let d = 1; d < 500; d += 1) {
        const w = shown(d, radius, floor);
        expect(w).toBeLessThanOrEqual(last + 1e-9);
        expect(w).toBeGreaterThanOrEqual(0.6);
        last = w;
      }
      expect(shown(200, radius, floor)).toBeLessThan(shown(20, radius, floor) * 0.6);
    });
  }
});
