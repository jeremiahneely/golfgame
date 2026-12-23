import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RGBAFormat, RepeatWrapping, UnsignedByteType } from 'three';

/**
 * Four unrelated fields of soft noise that repeat at their edges, for everything that varies over the ground. Each point of the lattice is hashed by where
 * it is. Taking them in turn from a simple generator, as the older picture does, leaves neighbouring rows alike, which shows as slanting streaks in the grass.
 */
export function evenNoise(size: number): DataTexture {
  const out = new Uint8Array(size * size * 4), most = size / 2;
  const hash = (x: number, y: number, s: number): number => { let h = Math.imul(x, 0x9e3779b1) ^ Math.imul(y, 0x85ebca77) ^ Math.imul(s, 0xc2b2ae3d); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };
  for (let c = 0; c < 4; c++) {
    const sum = new Float32Array(size * size);
    for (let cells = 5, amp = 1, o = 0; cells <= most; cells = cells * 2 + (o % 2 ? 1 : -1), amp *= 0.58, o++) {
      const lattice = new Float32Array(cells * cells), k = cells / size; for (let i = 0; i < lattice.length; i++) lattice[i] = hash(i % cells, (i / cells) | 0, c * 31 + o);
      for (let y = 0, i = 0; y < size; y++) {
        const gy = y * k, iy = gy | 0, fy = gy - iy, v = fy * fy * fy * (fy * (fy * 6 - 15) + 10), a = iy * cells, b = ((iy + 1) % cells) * cells;
        for (let x = 0; x < size; x++, i++) { const gx = x * k, ix = gx | 0, fx = gx - ix, u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), jx = (ix + 1) % cells, p = lattice[a + ix] + (lattice[a + jx] - lattice[a + ix]) * u, q = lattice[b + ix] + (lattice[b + jx] - lattice[b + ix]) * u; sum[i] += amp * (p + (q - p) * v); }
      }
    }
    // Spread so that all but one value in a hundred or so fits, with the middle at a half.
    let mean = 0, wide = 0; for (const v of sum) mean += v; mean /= sum.length; for (const v of sum) wide += (v - mean) ** 2; wide = Math.sqrt(wide / sum.length) * 2.9;
    for (let i = 0; i < sum.length; i++) out[i * 4 + c] = Math.max(0, Math.min(255, 127.5 + ((sum[i] - mean) / wide) * 127.5));
  }
  const t = new DataTexture(out, size, size, RGBAFormat, UnsignedByteType); t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.colorSpace = NoColorSpace; t.needsUpdate = true; return t;
}
