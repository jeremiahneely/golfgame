import { BufferAttribute, DataTexture, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, UnsignedByteType } from 'three';
import { rng } from '../../physics/types';

/** A distant patch represents the volume and projected coverage of many plants, not a giant single blade. */
export const CANOPY_SIZE = 64;
export const CANOPY_TRIANGLES = 6;
const clamp = (n: number) => Math.min(1, Math.max(0, n));
const smooth = (lo: number, hi: number, n: number) => { const t = clamp((n - lo) / (hi - lo)); return t * t * (3 - 2 * t); };

/** A small original, neutral-colour coverage picture of overlapping, softly shaded clumps. Its alpha is fractional
 * coverage, not a cutout of individual blades, so mipmaps can average the mass at a distance. RGB is kept in
 * transparent texels too to avoid black fringes. The course supplies the colour at draw time. */
export function canopyPixels(): Uint8Array {
  const size = CANOPY_SIZE, pixels = new Uint8Array(size * size * 4), random = rng(8127);
  const crowns = Array.from({ length: 11 }, (_, i) => ({ x: (i + 0.5) / 11 + (random() - 0.5) * 0.06, h: 0.48 + random() * 0.46, w: 0.07 + random() * 0.12, bend: (random() - 0.5) * 0.14, tone: 0.76 + random() * 0.24 }));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + 0.5) / size, v = (y + 0.5) / size; let empty = 1, sum = 0, light = 0;
    for (const c of crowns) {
      const rise = v / c.h, centre = c.x + c.bend * rise * rise;
      const width = c.w * (0.62 + 0.52 * Math.sin(Math.PI * clamp(rise)) - 0.43 * clamp(rise) ** 3);
      const edge = smooth(1.12, 0.45, Math.abs(u - centre) / width) * smooth(1.03, 0.70, rise);
      const fill = edge * (0.76 + 0.20 * smooth(0, 0.45, v)); empty *= 1 - fill;
      sum += fill; light += fill * c.tone;
    }
    // Let neighbours overlap without a square base. The upper edge is mottled, not a row of needles.
    const feather = smooth(0.0, 0.12, u) * smooth(1, 0.88, u) * smooth(1, 0.9, v);
    const alpha = (1 - empty) * feather;
    const shade = (0.72 + 0.34 * smooth(0.04, 0.85, v)) * (sum > 0.001 ? light / sum : 0.88);
    const i = (y * size + x) * 4; pixels[i] = pixels[i + 1] = pixels[i + 2] = Math.round(clamp(shade) * 255); pixels[i + 3] = Math.round(clamp(alpha) * 255);
  }
  return pixels;
}

export function canopyPicture(): DataTexture {
  const t = new DataTexture(canopyPixels(), CANOPY_SIZE, CANOPY_SIZE, RGBAFormat, UnsignedByteType);
  t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

/** Two upright intersecting cards and one inclined across their canopy, so coverage remains from above as well as at eye level.
 * The GPU places and colours each patch, on the same deterministic course grid as the detailed grass. */
export function canopyGeometry(): InstancedBufferGeometry {
  const at: number[] = [], index: number[] = [];
  for (let face = 0; face < 3; face++) {
    const turn = face * Math.PI / 3, incline = face === 2 ? 1 : 0, first = at.length / 4;
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) at.push(u, v, turn, incline);
    index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  const g = new InstancedBufferGeometry(), n = at.length / 4;
  g.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('aCanopy', new BufferAttribute(new Float32Array(at), 4)); g.setIndex(index); return g;
}

/** Stable coverage transition distances, in metres. Quality changes density/range but doesn't change the look of far terrain. */
export function canopyBands(far: number, density: number) {
  const k = Math.sqrt(0.8 / density);
  return [{ from: 15, to: far * 1.12, gap: 0.56 * k }, { from: far * 0.88, to: far * 2.9, gap: 1.32 * k }];
}
