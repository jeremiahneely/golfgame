import { smoothstep } from './shapes';
import type { Grid } from './grid';

/** The parts of a course that a rocky coast is made from. */
interface Shore { heights: Grid; fields: { water: Grid; waste: Grid }; rock: Grid; sea: number }

/** How far reefs reach out from the rocks they belong to, in metres. */
const REACH = 38;
/** The beds of rock run out to sea along this direction, in radians from east, and tilt across it. */
const STRIKE = 1.95, CA = Math.cos(STRIKE), SA = Math.sin(STRIKE);

const hash = (x: number, y: number, z: number): number => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483629); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const ease = (t: number): number => t * t * (3 - 2 * t);
/** Smooth noise from 0 to 1, about one hill a unit. */
export function noise(x: number, y: number, z: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), u = ease(x - ix), v = ease(y - iy), w = ease(z - iz); let sum = 0;
  for (let k = 0; k < 8; k++) { const a = k & 1, b = (k >> 1) & 1, c = k >> 2; sum += (a ? u : 1 - u) * (b ? v : 1 - v) * (c ? w : 1 - w) * hash(ix + a, iy + b, iz + c); }
  return sum;
}
/** Rounded swellings that meet in sharp creases, 0 in the crease to 1. */
export const swell = (x: number, y: number, z: number): number => Math.min(1, Math.abs(noise(x, y, z) - 0.5) * 3.2);

/** Height of tilted, broken beds above their lowest creases, in metres: steps along the strike with a steep side and a long one. */
function beds(x: number, z: number): number {
  const along = x * CA + z * SA, across = -x * SA + z * CA, bent = across + 3.4 * noise(along / 19, 7, across / 23);
  // Each bed ends in a broken edge, and no two stand to the same height.
  const saw = (w: number, seed: number) => { const t = bent / w + 0.7 * noise(along / (w * 3.2), seed, across / (w * 2)); const f = t - Math.floor(t); return (f < 0.78 ? f / 0.78 : (1 - f) / 0.22) * (0.35 + 0.65 * hash(Math.floor(t), seed, Math.floor(along / (w * 2.6) + 0.5 * Math.floor(t)))); };
  return 1.25 * saw(5.2, 3) + 0.6 * saw(2.3, 5) + 0.35 * noise(x / 1.5, 11, z / 1.5);
}

/** Metres to the nearest cell that `from` accepts, up to `most`, by two sweeps over the grid. */
export function distances(like: Grid, from: (i: number) => boolean, most: number): Float32Array {
  const { nx, nz, cell } = like, d = new Float32Array(nx * nz), diagonal = cell * Math.SQRT2;
  for (let i = 0; i < d.length; i++) d[i] = from(i) ? 0 : most;
  for (let z = 1, i; z < nz; z++) for (let x = 1; x < nx - 1; x++) { i = z * nx + x; d[i] = Math.min(d[i], d[i - 1] + cell, d[i - nx] + cell, d[i - nx - 1] + diagonal, d[i - nx + 1] + diagonal); }
  for (let z = nz - 2, i; z >= 0; z--) for (let x = nx - 2; x > 0; x--) { i = z * nx + x; d[i] = Math.min(d[i], d[i + 1] + cell, d[i + nx] + cell, d[i + nx + 1] + diagonal, d[i + nx - 1] + diagonal); }
  return d;
}

/**
 * Gives the rocks of a coast the shape that a survey from the air smooths away: broken beds along the foot of the cliffs, and reefs
 * and stacks standing out of the shallows. What is drawn, what the surf breaks on and what a ball meets are all this same ground.
 */
export function carve({ heights: h, fields: f, rock, sea }: Shore): void {
  const hard = distances(h, (i) => f.waste.get(i) > 0.5 && rock.get(i) > 0.5, REACH);
  for (let iz = 2; iz < h.nz - 2; iz++) for (let ix = 2; ix < h.nx - 2; ix++) {
    const i = iz * h.nx + ix, d = hard[i]; if (d >= REACH) continue;
    const x = h.minX + ix * h.cell, z = h.minZ + iz * h.cell, wet = f.water.get(i);
    if (wet > 0) {
      // Thick near the shore and thinning outward, in groups with open water between them.
      const group = noise(x / 34, 1, z / 34) * 0.65 + noise(x / 13, 2, z / 13) * 0.35, out = d / REACH, body = smoothstep(0.35 + 0.26 * out, 0.55 + 0.26 * out, group);
      const stack = smoothstep(0.7, 0.8, noise(x / 11, 21, z / 11)) * smoothstep(0.5, 0.62, noise(x / 60, 22, z / 60)) * smoothstep(REACH, REACH * 0.5, d);
      const top = sea - 1.5 + body * (0.95 + 1.15 * beds(x, z)) + stack * (2.4 + 1.6 * beds(x, z)) + (0.5 + 0.7 * beds(x, z)) * smoothstep(6, 0, d);
      if (top > h.data[i] && top > sea - 1) { h.data[i] = top; rock.data[i] = 1 / rock.scale; }
    } else {
      const land = f.waste.get(i) * rock.get(i); if (land < 0.05) continue;
      const steep = Math.hypot(h.data[i + 1] - h.data[i - 1], h.data[i + h.nx] - h.data[i - h.nx]) / (2 * h.cell);
      h.data[i] = Math.max(sea + 0.1, h.data[i] + land * smoothstep(1.1, 0.4, steep) * smoothstep(7, 3, h.data[i] - sea) * (1.1 * beds(x, z) - 0.6));
    }
  }
}
