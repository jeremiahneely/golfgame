/** Floodlights: how much of their light reaches each part of the ground. Worked out once as a course opens, so that a night costs the game next to nothing. */

/** One pole: x, z, the height of its lamps above the ground, and the x and z they are aimed at. */
export type Lamp = [number, number, number, number, number];
export interface LampMap { data: Uint8Array; width: number; height: number; minX: number; minZ: number; cell: number }

/** How far from its pole a lamp still adds anything worth counting, in pole heights. */
const REACH = 6;

/**
 * Light on level ground, 0 in the dark to 255 full in the lamps. A lamp throws most toward the spot it is aimed at, some all round, and fades with the
 * slant of the beam as a real point of light does. Several lamps add up and level off, as eyes do. `power` is their strength beside an
 * ordinary park floodlight's, and `spill` the share of it thrown behind them.
 */
export function lampMap(lamps: readonly Lamp[], minX: number, minZ: number, sizeX: number, sizeZ: number, cell = 4, [power, spill]: readonly [number, number] = [1, 0.22]): LampMap {
  const width = Math.ceil(sizeX / cell) + 1, height = Math.ceil(sizeZ / cell) + 1, sum = new Float32Array(width * height);
  for (const [x, z, h, ax, az] of lamps) {
    const reach = h * REACH, aim = Math.hypot(ax - x, az - z) || 1, dx = (ax - x) / aim, dz = (az - z) / aim;
    const i0 = Math.max(0, Math.floor((x - reach - minX) / cell)), i1 = Math.min(width - 1, Math.ceil((x + reach - minX) / cell));
    const j0 = Math.max(0, Math.floor((z - reach - minZ) / cell)), j1 = Math.min(height - 1, Math.ceil((z + reach - minZ) / cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = minX + i * cell - x, pz = minZ + j * cell - z, d = Math.hypot(px, pz); if (d > reach) continue;
      // Aimed forward: ahead of the pole gets the beam, behind it only the spill.
      const ahead = d > 0.01 ? (px * dx + pz * dz) / d : 1, beam = spill + (1 - spill) * Math.max(0, (ahead + 0.25) / 1.25) ** 2;
      const slant = 1 / (1 + (d / (h * 1.5)) ** 2) ** 1.5, edge = Math.min(1, (reach - d) / h);
      sum[j * width + i] += beam * slant * edge;
    }
  }
  const data = new Uint8Array(width * height);
  for (let k = 0; k < sum.length; k++) data[k] = Math.round(255 * (1 - Math.exp(-1.9 * power * sum[k])));
  // Texel centres sit on the samples.
  return { data, width, height, minX: minX - cell / 2, minZ: minZ - cell / 2, cell };
}

/** Light at a spot, 0 to 1. */
export function lampLight(m: LampMap, x: number, z: number): number {
  const i = Math.max(0, Math.min(m.width - 1, Math.floor((x - m.minX) / m.cell))), j = Math.max(0, Math.min(m.height - 1, Math.floor((z - m.minZ) / m.cell)));
  return m.data[j * m.width + i] / 255;
}
