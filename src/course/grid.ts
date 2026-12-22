import { mix } from './shapes';

/** A regular grid read with smooth (cubic B-spline) interpolation. */
export class Grid {
  readonly data: Float32Array | Int16Array;
  /** `scale` keeps values as whole steps of that size in half the memory. */
  constructor(readonly minX: number, readonly minZ: number, readonly cell: number, readonly nx: number, readonly nz: number, readonly scale = 1) {
    this.data = scale === 1 ? new Float32Array(nx * nz) : new Int16Array(nx * nz);
  }
  get(i: number): number { return this.data[i] * this.scale; }
  bilinear(x: number, z: number): number {
    const gx = Math.max(0, Math.min(this.nx - 1.001, (x - this.minX) / this.cell));
    const gz = Math.max(0, Math.min(this.nz - 1.001, (z - this.minZ) / this.cell));
    const ix = gx | 0, iz = gz | 0, fx = gx - ix, fz = gz - iz, i = iz * this.nx + ix, d = this.data;
    return mix(mix(d[i], d[i + 1], fx), mix(d[i + this.nx], d[i + this.nx + 1], fx), fz) * this.scale;
  }
  /** mode 0 is the value, 1 is d/dx, 2 is d/dz. */
  spline(x: number, z: number, mode: 0 | 1 | 2): number {
    const gx = Math.max(1, Math.min(this.nx - 2.001, (x - this.minX) / this.cell));
    const gz = Math.max(1, Math.min(this.nz - 2.001, (z - this.minZ) / this.cell));
    const ix = gx | 0, iz = gz | 0;
    weights(gx - ix, mode === 1, wx); weights(gz - iz, mode === 2, wz);
    let sum = 0;
    for (let j = 0; j < 4; j++) {
      const row = (iz + j - 1) * this.nx + ix - 1, d = this.data;
      sum += wz[j] * (wx[0] * d[row] + wx[1] * d[row + 1] + wx[2] * d[row + 2] + wx[3] * d[row + 3]);
    }
    return (mode === 0 ? sum : sum / this.cell) * this.scale;
  }
}
const wx = new Float64Array(4), wz = new Float64Array(4);
export function weights(t: number, derivative: boolean, w: Float64Array): void {
  const t2 = t * t;
  if (derivative) {
    w[0] = -0.5 * (1 - t) * (1 - t); w[1] = 1.5 * t2 - 2 * t; w[2] = -1.5 * t2 + t + 0.5; w[3] = 0.5 * t2;
  } else {
    const t3 = t2 * t;
    w[0] = (1 - 3 * t + 3 * t2 - t3) / 6; w[1] = (4 - 6 * t2 + 3 * t3) / 6;
    w[2] = (1 + 3 * t + 3 * t2 - 3 * t3) / 6; w[3] = t3 / 6;
  }
}
