import { describe, expect, it } from 'vitest';
import { lampLight, lampMap, type Lamp } from '../src/course/lamps';

describe('floodlights', () => {
  const lamp: Lamp = [0, 0, 20, 30, 0], map = lampMap([lamp], -200, -200, 400, 400);
  it('light what they are aimed at, more than what is behind them, and nothing far off', () => {
    expect(lampLight(map, 25, 0)).toBeGreaterThan(lampLight(map, -25, 0) * 1.5); expect(lampLight(map, 60, 0)).toBeLessThan(lampLight(map, 20, 0)); expect(lampLight(map, 180, 180)).toBe(0);
  });
  it('add up where two reach', () => { const both = lampMap([lamp, [50, 0, 20, 20, 0]], -200, -200, 400, 400); expect(lampLight(both, 25, 0)).toBeGreaterThan(lampLight(map, 25, 0)); });
});
