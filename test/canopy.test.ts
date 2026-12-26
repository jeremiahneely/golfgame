import { describe, expect, it } from 'vitest';
import { CANOPY_SIZE, CANOPY_TRIANGLES, canopyBands, canopyGeometry, canopyPixels, canopyPicture } from '../src/render/gpu/canopy';
import { LinearMipmapLinearFilter } from 'three';

describe('distant tall-grass canopy', () => {
  it('bakes deterministic fractional coverage, an irregular silhouette and no dark transparent border', () => {
    const a = canopyPixels(); expect(a).toEqual(canopyPixels());
    expect(a.length).toBe(CANOPY_SIZE ** 2 * 4);
    const alpha = a.filter((_, i) => i % 4 === 3);
    expect(alpha.some(x => x > 200)).toBe(true);
    expect(alpha.some(x => x > 0 && x < 128)).toBe(true);
    expect(alpha.slice(0, CANOPY_SIZE).reduce((x, y) => x + y, 0)).toBeGreaterThan(alpha.slice(-CANOPY_SIZE).reduce((x, y) => x + y, 0));
    for (let i = 0; i < a.length; i += 4) if (a[i + 3] === 0) expect(a[i]).toBeGreaterThan(0);
    const texture = canopyPicture(); expect(texture.generateMipmaps).toBe(true);
    expect(texture.minFilter).toBe(LinearMipmapLinearFilter); texture.dispose();
  });
  it('keeps a low triangle count and includes inclined geometry for overhead views', () => {
    const g = canopyGeometry(), a = g.attributes.aCanopy;
    expect(g.index!.count / 3).toBe(CANOPY_TRIANGLES);
    expect(a.count).toBe(12); expect([...Array(a.count).keys()].filter(i => a.getW(i) === 1)).toHaveLength(4);
    for (let i = 0; i < g.index!.count; i++) expect(g.index!.getX(i)).toBeLessThan(a.count);
    g.dispose();
  });
  it('overlaps LODs instead of creating a ring of missing vegetation, and reduces far triangles per square metre', () => {
    for (const [far, density] of [[22, 0.3], [36, 0.55], [55, 0.8], [55, 1.25]]) {
      const [mid, outer] = canopyBands(far, density);
      expect(mid.from).toBeLessThan(20);
      expect(outer.from).toBeLessThan(mid.to);
      expect(outer.to).toBeCloseTo(far * 2.9);
      expect(CANOPY_TRIANGLES / outer.gap ** 2).toBeLessThan((16 / (0.8 * Math.sqrt(0.8 / density)) ** 2) * 0.2);
    }
  });
});
