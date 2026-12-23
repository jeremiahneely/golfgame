import { expect, it } from 'vitest';
import { writePatch } from '../src/render/patchPattern';

it('assigns stable, independently varied phases and orientations to vegetation patches', () => {
  for (const patch of [2, 4, 12]) {
    const row = new Float32Array(4 * 81), later = new Float32Array(4), keys = new Set<string>();
    let i = 0;
    for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++, i++) {
      writePatch(row, i, x * patch, z * patch, patch);
      const a = Array.from(row.slice(i * 4, i * 4 + 4));
      expect(a[0]).toBe(x * patch); expect(a[1]).toBe(z * patch);
      expect(Math.abs(a[2])).toBeLessThanOrEqual(patch); expect(Math.abs(a[3])).toBeLessThanOrEqual(patch);
      expect(Math.min(Math.abs(a[2]), Math.abs(a[3]))).toBeGreaterThan(0);
      writePatch(later, 0, x * patch, z * patch, patch);
      expect(Array.from(later)).toEqual(a);
      keys.add(a.slice(2).join(','));
    }
    expect(keys.size).toBe(81);
  }
});
