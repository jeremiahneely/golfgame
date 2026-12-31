import { describe, expect, it } from 'vitest';
import { ballShadow } from '../src/render/props';
import { BALL_RADIUS } from '../src/physics/types';

describe("the ball's painted shadow", () => {
  it('stays under a ball on the ground however low the sun is', () => {
    for (const degrees of [3, 6, 10, 20, 35, 60, 85]) for (const k of [1, 2, 6]) {
      const radius = BALL_RADIUS * k, { long, away } = ballShadow(1 / Math.tan((degrees * Math.PI) / 180), radius * 2.7, radius, 0);
      // The dark part of the picture reaches half way from its middle to its end.
      expect(away - long / 4).toBeLessThanOrEqual(0);
    }
  });
  it('is left behind by a ball in the air', () => {
    const low = ballShadow(3, 0.09, BALL_RADIUS, 0), high = ballShadow(3, 0.12, BALL_RADIUS, 1);
    expect(high.away - low.away).toBeCloseTo(3, 1);
  });
});
