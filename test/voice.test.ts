import { describe, expect, it } from 'vitest';
import { carry } from '../src/net/voice';

describe('how far a voice carries', () => {
  it('is plain on a tee, fades evenly and is gone across a hole', () => {
    expect(carry(0)).toBe(1); expect(carry(8)).toBe(1); expect(carry(30)).toBeGreaterThan(0.4); expect(carry(80)).toBeLessThan(0.25); expect(carry(80)).toBeGreaterThan(0.05); expect(carry(160)).toBe(0);
    for (let d = 0; d < 200; d++) expect(carry(d + 1)).toBeLessThanOrEqual(carry(d));
  });
});
