import { rng, type SurfaceId, type TreeCollider, type V3, type World } from '../physics/types';
import type { CourseAsset, CourseData, Pin, Tee } from './data';
import { Hole } from './hole';
import { closedCurve, fbm, mix, smoothstep, type Point } from './shapes';
import { TREE_SPECS } from './treeSpecs';

export interface PlacedTree { x: number; y: number; z: number; variant: number; scale: number;
  /** Extra width, so the crown matches the surveyed one. */
  spread: number; rotation: number }

const FRINGE = 1.4;
/** Outline distances are only worked out this far either side of an edge. */
const FAR = 12;

/** A regular grid read with smooth (cubic B-spline) interpolation. */
export class Grid {
  readonly data: Float32Array;
  constructor(readonly minX: number, readonly minZ: number, readonly cell: number, readonly nx: number, readonly nz: number) {
    this.data = new Float32Array(nx * nz);
  }
  bilinear(x: number, z: number): number {
    const gx = Math.max(0, Math.min(this.nx - 1.001, (x - this.minX) / this.cell));
    const gz = Math.max(0, Math.min(this.nz - 1.001, (z - this.minZ) / this.cell));
    const ix = gx | 0, iz = gz | 0, fx = gx - ix, fz = gz - iz, i = iz * this.nx + ix, d = this.data;
    return mix(mix(d[i], d[i + 1], fx), mix(d[i + this.nx], d[i + this.nx + 1], fx), fz);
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
    return mode === 0 ? sum : sum / this.cell;
  }
}
const wx = new Float64Array(4), wz = new Float64Array(4);
function weights(t: number, derivative: boolean, w: Float64Array): void {
  const t2 = t * t;
  if (derivative) {
    w[0] = -0.5 * (1 - t) * (1 - t); w[1] = 1.5 * t2 - 2 * t; w[2] = -1.5 * t2 + t + 0.5; w[3] = 0.5 * t2;
  } else {
    const t3 = t2 * t;
    w[0] = (1 - 3 * t + 3 * t2 - t3) / 6; w[1] = (4 - 6 * t2 + 3 * t3) / 6;
    w[2] = (1 + 3 * t + 3 * t2 - 3 * t3) / 6; w[3] = t3 / 6;
  }
}

export type FieldName = 'green' | 'fairway' | 'sand' | 'water' | 'tee' | 'dry' | 'duff';

export class Course implements World {
  readonly cell = 0.5;
  readonly heights: Grid;
  /** Signed distances in metres, positive inside. `dry` and `duff` are 0 to 1. */
  readonly fields: Record<FieldName, Grid>;
  readonly trees: PlacedTree[] = [];
  readonly data: CourseData;
  readonly holes: Hole[];
  /** The hole being played, and where its pin is today. */
  hole: Hole; pin: Pin;
  /** Distance inside the edge of the golf course. */
  private readonly inside: Grid;
  private readonly pond: Int8Array;
  private readonly buckets = new Map<number, TreeCollider[]>();

  constructor(asset: CourseAsset) {
    const d = this.data = asset.data, g = d.grid;
    const survey = new Grid(g.x, g.z, g.cell, g.nx, g.nz);
    for (let i = 0; i < asset.heights.length; i++) survey.data[i] = asset.heights[i] * g.scale;

    const nx = Math.round(((g.nx - 1) * g.cell) / this.cell) + 1, nz = Math.round(((g.nz - 1) * g.cell) / this.cell) + 1;
    const grid = () => new Grid(g.x, g.z, this.cell, nx, nz);
    this.heights = grid();
    this.fields = { green: grid(), fairway: grid(), sand: grid(), water: grid(), tee: grid(), dry: grid(), duff: grid() };
    this.pond = new Int8Array(nx * nz).fill(-1);

    this.inside = new Grid(g.x, g.z, 2, Math.floor((g.nx - 1) / 2) + 1, Math.floor((g.nz - 1) / 2) + 1);
    this.bakeFields();
    this.bakeHeights(survey);
    this.plant();
    this.holes = d.holes.map((h) => new Hole(this, h, d.greens[h.green].outline));
    this.hole = this.holes[0]; this.pin = this.hole.pins[0];
  }

  /** Moves play to another hole. */
  play(number: number, pin = 'middle'): void {
    this.hole = this.holes.find((h) => h.number === number) ?? this.holes[0];
    this.pin = this.hole.pins.find((p) => p.id === pin) ?? this.hole.pins[1];
  }
  get greenCentre(): { x: number; z: number } { return this.hole.centre; }
  get tees(): Tee[] { return this.hole.tees; }
  get pins(): Pin[] { return this.hole.pins; }

  private bakeFields(): void {
    const d = this.data, f = this.fields;
    this.rasterise(f.green, d.greens.map((o) => o.outline));
    this.rasterise(f.fairway, d.fairways.map((o) => o.outline));
    this.rasterise(f.sand, d.bunkers.map((o) => o.outline));
    this.rasterise(f.tee, d.tees.map((o) => o.outline));
    this.rasterise(f.water, d.water.map((o) => o.outline), this.pond);
    this.rasterise(this.inside, [d.bounds]);
  }

  /** Writes the signed distance to the nearest outline into every cell close to one. */
  private rasterise(grid: Grid, outlines: readonly (readonly Point[])[], owner?: Int8Array): void {
    const { cell, nx, nz, minX, minZ } = grid;
    grid.data.fill(-FAR);
    outlines.forEach((outline, index) => {
      const poly = outline.length > 200 ? Float64Array.from(outline.flat()) : closedCurve(outline, 3), n = poly.length;
      const span = (axis: 0 | 1, min: number, count: number): [number, number] => {
        let lo = Infinity, hi = -Infinity;
        for (let i = axis; i < n; i += 2) { lo = Math.min(lo, poly[i]); hi = Math.max(hi, poly[i]); }
        return [Math.max(0, Math.floor((lo - FAR - min) / cell)), Math.min(count - 1, Math.ceil((hi + FAR - min) / cell))];
      };
      const [x0, x1] = span(0, minX, nx), [z0, z1] = span(1, minZ, nz), w = x1 - x0 + 1, h = z1 - z0 + 1;
      if (w <= 0 || h <= 0) return;
      const near = new Float32Array(w * h).fill(FAR * FAR), crossings: number[][] = Array.from({ length: h }, () => []);
      for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
        const ax = (poly[j] - minX) / cell - x0, az = (poly[j + 1] - minZ) / cell - z0, ex = (poly[i] - minX) / cell - x0 - ax, ez = (poly[i + 1] - minZ) / cell - z0 - az;
        const reach = FAR / cell, l = ex * ex + ez * ez + 1e-12, k = cell * cell;
        const u0 = Math.max(0, Math.ceil(Math.min(ax, ax + ex) - reach)), u1 = Math.min(w - 1, Math.floor(Math.max(ax, ax + ex) + reach));
        const v0 = Math.max(0, Math.ceil(Math.min(az, az + ez) - reach)), v1 = Math.min(h - 1, Math.floor(Math.max(az, az + ez) + reach));
        for (let v = v0; v <= v1; v++) for (let u = u0, o = v * w + u0; u <= u1; u++, o++) {
          const px = u - ax, pz = v - az, t = Math.max(0, Math.min(1, (px * ex + pz * ez) / l)), dx = px - t * ex, dz = pz - t * ez, d = (dx * dx + dz * dz) * k;
          if (d < near[o]) near[o] = d;
        }
        const top = Math.min(az, az + ez), bottom = Math.max(az, az + ez);
        for (let v = Math.max(0, Math.ceil(top)); v < bottom && v < h; v++) crossings[v].push(ax + (ex * (v - az)) / ez);
      }
      for (let v = 0, o = 0; v < h; v++) {
        const row = crossings[v].sort((a, b) => a - b);
        for (let u = 0, c = 0, i = (v + z0) * nx + x0; u < w; u++, o++, i++) {
          while (c < row.length && row[c] <= u) c++;
          const d = c & 1 ? Math.sqrt(near[o]) : -Math.sqrt(near[o]);
          if (d > grid.data[i]) { grid.data[i] = d; if (owner) owner[i] = index; }
        }
      }
    });
  }

  private bakeHeights(survey: Grid): void {
    const h = this.heights, f = this.fields, d = this.data, ponds = d.water, { nx, nz } = h;
    upsample(survey, h);
    const wash = new Grid(survey.minX, survey.minZ, 1, survey.nx, survey.nz); this.rasterise(wash, d.washes);
    // Broad patches change slowly, so a coarse grid carries them.
    const patches = (at: (x: number, z: number) => number): Grid => {
      const g = new Grid(h.minX, h.minZ, 3, Math.ceil(((nx - 1) * h.cell) / 3) + 2, Math.ceil(((nz - 1) * h.cell) / 3) + 2);
      for (let iz = 0, i = 0; iz < g.nz; iz++) for (let ix = 0; ix < g.nx; ix++, i++) g.data[i] = at(g.minX + ix * 3, g.minZ + iz * 3);
      return g;
    };
    const small = patches((x, z) => fbm(x / 13, z / 13, 3)), large = patches((x, z) => fbm(x / 34 + 9, z / 34, 4));
    const { data: green } = f.green, { data: fairway } = f.fairway, { data: tee } = f.tee, { data: sands } = f.sand, { data: waters } = f.water, dry = f.dry.data;
    // Slopes are read from the ground before any of it is reshaped below.
    for (let iz = 0, i = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++, i++) {
      const mown = Math.max(green[i], fairway[i], tee[i], sands[i], waters[i]);
      if (mown > -4) continue;
      const x = h.minX + ix * h.cell, z = h.minZ + iz * h.cell, l = ix ? 1 : 0, r = ix < nx - 1 ? 1 : 0, u = iz ? nx : 0, b = iz < nz - 1 ? nx : 0;
      const steep = Math.hypot((h.data[i + r] - h.data[i - l]) / ((l + r) * h.cell), (h.data[i + b] - h.data[i - u]) / ((u + b) / nx * h.cell));
      // Irrigated turf gives way to dry native grass on the dam and steep banks, in the arroyo and past the course fence.
      const wild = smoothstep(0.17, 0.3, steep + 0.12 * small.bilinear(x, z)) * smoothstep(5, 11, -mown);
      const bare = Math.max(smoothstep(-2, 1.5, wash.bilinear(x, z)), smoothstep(1, -3, this.inside.bilinear(x, z))) * smoothstep(4, 6, -mown);
      dry[i] = Math.max(wild, bare, 0.55 * smoothstep(0.12, 0.42, large.bilinear(x, z)) * smoothstep(4, 12, -mown));
    }
    for (let i = 0; i < h.data.length; i++) {
      const sand = sands[i], water = waters[i];
      // The survey softens small, sharp features, so give bunkers back their lip.
      if (sand > -2.5) h.data[i] += 0.1 * Math.exp(-((sand + 0.45) ** 2) / 0.6) - 0.42 * smoothstep(-0.1, 1.6, sand);
      // It also stops at the water surface: shape a bed, and keep banks above it.
      if (water > -3 && this.pond[i] >= 0) {
        const level = ponds[this.pond[i]].level;
        h.data[i] = water > 0 ? level - 0.08 - 1.5 * smoothstep(0, 5, water) : Math.max(h.data[i], level - 0.08 + 0.3 * smoothstep(0, 1.2, -water));
      }
    }
  }

  height(x: number, z: number): number { return this.heights.spline(x, z, 0); }
  gradient(x: number, z: number, out: V3): void {
    out.x = this.heights.spline(x, z, 1); out.z = this.heights.spline(x, z, 2);
  }

  waterLevel(x: number, z: number): number {
    const h = this.heights;
    const ix = Math.round((x - h.minX) / h.cell), iz = Math.round((z - h.minZ) / h.cell);
    const p = ix >= 0 && iz >= 0 && ix < h.nx && iz < h.nz ? this.pond[iz * h.nx + ix] : -1;
    return p < 0 ? -1e3 : this.data.water[p].level;
  }

  surface(x: number, z: number): SurfaceId {
    const f = this.fields;
    if (f.sand.bilinear(x, z) > 0) return 'sand';
    if (f.water.bilinear(x, z) > 0) return 'water';
    const green = f.green.bilinear(x, z);
    if (green > 0) return 'green';
    if (green > -FRINGE) return 'fringe';
    if (f.tee.bilinear(x, z) > 0) return 'tee';
    if (f.fairway.bilinear(x, z) > 0) return 'fairway';
    return f.duff.bilinear(x, z) > 0.5 ? 'straw' : f.dry.bilinear(x, z) > 0.8 ? 'native' : 'rough';
  }

  outOfBounds(x: number, z: number): boolean {
    const h = this.heights;
    return x < h.minX + 8 || z < h.minZ + 8 || x > h.minX + (h.nx - 1) * h.cell - 8 || z > h.minZ + (h.nz - 1) * h.cell - 8 || this.inside.bilinear(x, z) < 0;
  }

  treesNear(x: number, z: number): readonly TreeCollider[] { return this.buckets.get(key(x, z)) ?? NONE; }

  /** Stands a model on every surveyed tree, sized to match the survey. */
  private plant(): void {
    const random = rng(47525);
    const duff = this.fields.duff;
    for (const [x, z, height, radius, evergreen] of this.data.trees) {
      const kinds = TREE_SPECS.map((s, i) => ({ s, i })).filter(({ s }) => s.evergreen === !!evergreen);
      const { s, i } = kinds[(random() * kinds.length) | 0];
      const scale = height / s.height;
      const spread = Math.max(0.8, Math.min(1.7, radius / (s.canopyRadius * scale)));
      const y = this.height(x, z) - 0.12;
      this.trees.push({ x, y, z, variant: i, scale, spread, rotation: random() * Math.PI * 2 });
      const r = s.canopyRadius * scale * spread;
      this.addCollider({ x, z, base: y, trunkRadius: s.trunkRadius * scale * spread, canopyBottom: s.canopyBottom * scale, canopyTop: height, canopyRadius: r });
      if (!evergreen) continue;
      const reach = Math.ceil((r * 1.15) / duff.cell);
      const cx = Math.round((x - duff.minX) / duff.cell), cz = Math.round((z - duff.minZ) / duff.cell);
      for (let iz = Math.max(0, cz - reach); iz <= Math.min(duff.nz - 1, cz + reach); iz++) {
        for (let ix = Math.max(0, cx - reach); ix <= Math.min(duff.nx - 1, cx + reach); ix++) {
          const d = Math.hypot(duff.minX + ix * duff.cell - x, duff.minZ + iz * duff.cell - z);
          const k = iz * duff.nx + ix;
          duff.data[k] = Math.max(duff.data[k], smoothstep(r * 1.1, r * 0.45, d));
        }
      }
    }
  }

  private addCollider(c: TreeCollider): void {
    const r = c.canopyRadius + 0.1;
    for (let ix = Math.floor((c.x - r) / BUCKET); ix <= Math.floor((c.x + r) / BUCKET); ix++) {
      for (let iz = Math.floor((c.z - r) / BUCKET); iz <= Math.floor((c.z + r) / BUCKET); iz++) {
        const k = ix * 4096 + iz;
        const list = this.buckets.get(k);
        if (list) list.push(c); else this.buckets.set(k, [c]);
      }
    }
  }
}
const BUCKET = 6;
const NONE: readonly TreeCollider[] = [];
const key = (x: number, z: number) => Math.floor(x / BUCKET) * 4096 + Math.floor(z / BUCKET);

/** Fills a grid with half the spacing from a coarser one, by the same smooth curve `Grid.spline` uses. */
function upsample(from: Grid, to: Grid): void {
  const w = [new Float64Array(4), new Float64Array(4)]; weights(0, false, w[0]); weights(0.5, false, w[1]);
  const rows = new Float32Array(to.nx * from.nz), at = (i: number, n: number) => Math.max(0, Math.min(n - 1, i));
  for (let iz = 0; iz < from.nz; iz++) for (let ix = 0; ix < to.nx; ix++) {
    const k = w[ix & 1], c = ix >> 1; let sum = 0;
    for (let j = 0; j < 4; j++) sum += k[j] * from.data[iz * from.nx + at(c + j - 1, from.nx)];
    rows[iz * to.nx + ix] = sum;
  }
  for (let iz = 0; iz < to.nz; iz++) {
    const k = w[iz & 1], c = iz >> 1, [a, b, d, e] = [0, 1, 2, 3].map((j) => at(c + j - 1, from.nz) * to.nx);
    for (let ix = 0; ix < to.nx; ix++) to.data[iz * to.nx + ix] = k[0] * rows[a + ix] + k[1] * rows[b + ix] + k[2] * rows[d + ix] + k[3] * rows[e + ix];
  }
}
