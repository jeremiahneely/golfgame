import { rng, type SurfaceId, type TreeCollider, type V3, type World } from '../physics/types';
import type { HoleAsset, HoleData, Pin, Tee } from './data';
import { closedCurve, fbm, mix, signedDistance, smoothstep, type Point } from './shapes';
import { TREE_SPECS } from './treeSpecs';

export interface PlacedTree { x: number; y: number; z: number; variant: number; scale: number;
  /** Extra width, so the crown matches the surveyed one. */
  spread: number; rotation: number }

const FRINGE = 1.4;
/** Outline distances are only worked out this far from an edge. */
const FAR = -12;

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

const TEE_NAMES: Record<string, [string, string]> = { blue: ['back', 'Back'], white: ['middle', 'Middle'], red: ['front', 'Front'] };

export class Course implements World {
  readonly cell = 0.5;
  readonly heights: Grid;
  /** Signed distances in metres, positive inside. `dry` and `duff` are 0 to 1. */
  readonly fields: Record<FieldName, Grid>;
  readonly trees: PlacedTree[] = [];
  readonly tees: Tee[];
  readonly pins: Pin[];
  readonly data: HoleData;
  /** Middle of the green being played to. */
  readonly greenCentre: { x: number; z: number };
  readonly greenOutline: readonly Point[];
  pin: Pin;
  private readonly survey: Grid;
  private readonly pond: Int8Array;
  private readonly buckets = new Map<number, TreeCollider[]>();

  constructor(asset: HoleAsset) {
    const d = this.data = asset.data, g = d.grid;
    this.survey = new Grid(g.x, g.z, g.cell, g.nx, g.nz);
    for (let i = 0; i < asset.heights.length; i++) this.survey.data[i] = asset.heights[i] * g.scale;

    const nx = Math.round(((g.nx - 1) * g.cell) / this.cell) + 1, nz = Math.round(((g.nz - 1) * g.cell) / this.cell) + 1;
    const grid = () => new Grid(g.x, g.z, this.cell, nx, nz);
    this.heights = grid();
    this.fields = { green: grid(), fairway: grid(), sand: grid(), water: grid(), tee: grid(), dry: grid(), duff: grid() };
    this.pond = new Int8Array(nx * nz).fill(-1);

    const own = d.greens.find((o) => o.hole === String(d.number)) ?? d.greens[0];
    this.greenOutline = own.outline;
    this.greenCentre = centroid(own.outline);
    this.tees = d.tees.filter((t) => t.hole === String(d.number) && t.colour && TEE_NAMES[t.colour])
      .map((t) => ({ id: TEE_NAMES[t.colour!][0], name: TEE_NAMES[t.colour!][1], ...centroid(t.outline) }))
      .sort((a, b) => b.z - a.z);

    this.bakeFields();
    this.bakeHeights();
    this.plant();
    this.pins = this.cutPins();
    this.pin = this.pins[0];
  }

  private bakeFields(): void {
    const d = this.data, f = this.fields;
    this.rasterise(f.green, d.greens.map((o) => o.outline));
    this.rasterise(f.fairway, d.fairways.map((o) => o.outline));
    this.rasterise(f.sand, d.bunkers.map((o) => o.outline));
    this.rasterise(f.tee, d.tees.map((o) => o.outline));
    this.rasterise(f.water, d.water.map((o) => o.outline), this.pond);
  }

  private rasterise(grid: Grid, outlines: readonly (readonly Point[])[], owner?: Int8Array): void {
    grid.data.fill(FAR);
    outlines.forEach((outline, index) => {
      const poly = closedCurve(outline, 3);
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (let i = 0; i < poly.length; i += 2) {
        x0 = Math.min(x0, poly[i]); x1 = Math.max(x1, poly[i]);
        z0 = Math.min(z0, poly[i + 1]); z1 = Math.max(z1, poly[i + 1]);
      }
      const cx = (v: number) => Math.max(0, Math.min(grid.nx - 1, Math.round((v - grid.minX) / grid.cell)));
      const cz = (v: number) => Math.max(0, Math.min(grid.nz - 1, Math.round((v - grid.minZ) / grid.cell)));
      for (let iz = cz(z0 + FAR); iz <= cz(z1 - FAR); iz++) for (let ix = cx(x0 + FAR); ix <= cx(x1 - FAR); ix++) {
        const i = iz * grid.nx + ix;
        const v = signedDistance(poly, grid.minX + ix * grid.cell, grid.minZ + iz * grid.cell);
        if (v > grid.data[i]) { grid.data[i] = v; if (owner) owner[i] = index; }
      }
    });
  }

  private bakeHeights(): void {
    const h = this.heights, f = this.fields, ponds = this.data.water;
    const slope: V3 = { x: 0, y: 0, z: 0 };
    for (let iz = 0, i = 0; iz < h.nz; iz++) for (let ix = 0; ix < h.nx; ix++, i++) {
      const x = h.minX + ix * h.cell, z = h.minZ + iz * h.cell;
      let y = this.survey.spline(x, z, 0);
      const sand = f.sand.data[i], water = f.water.data[i];
      slope.x = this.survey.spline(x, z, 1); slope.z = this.survey.spline(x, z, 2);
      // The survey softens small, sharp features, so give bunkers back their lip.
      if (sand > -2.5) {
        y += 0.1 * Math.exp(-((sand + 0.45) ** 2) / 0.6);
        y -= 0.42 * smoothstep(-0.1, 1.6, sand);
      }
      // It also stops at the water surface: shape a bed, and keep banks above it.
      if (water > -3 && this.pond[i] >= 0) {
        const level = ponds[this.pond[i]].level;
        y = water > 0 ? level - 0.08 - 1.5 * smoothstep(0, 5, water)
          : Math.max(y, level - 0.08 + 0.3 * smoothstep(0, 1.2, -water));
      }
      h.data[i] = y;
      // Irrigated turf gives way to dry native grass on the dam and steep banks.
      const mown = Math.max(f.green.data[i], f.fairway.data[i], f.tee.data[i], f.sand.data[i], f.water.data[i]);
      const steep = Math.hypot(slope.x, slope.z);
      const wild = smoothstep(0.17, 0.3, steep + 0.12 * fbm(x / 13, z / 13, 3)) * smoothstep(5, 11, -mown);
      f.dry.data[i] = Math.max(wild, 0.55 * smoothstep(0.12, 0.42, fbm(x / 34 + 9, z / 34, 4)) * smoothstep(4, 12, -mown));
    }
  }

  /** Finds fair hole locations: flat enough, clear of the edge, spread around. */
  private cutPins(): Pin[] {
    const c = this.greenCentre, g: V3 = { x: 0, y: 0, z: 0 };
    const spots: { x: number; z: number; slope: number }[] = [];
    for (let x = c.x - 16; x <= c.x + 16; x += 0.5) for (let z = c.z - 16; z <= c.z + 16; z += 0.5) {
      if (signedDistance(closedCurve(this.greenOutline, 3), x, z) < 3.1) continue;
      let worst = 0;
      for (const [ox, oz] of [[0, 0], [0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]]) {
        this.gradient(x + ox, z + oz, g);
        worst = Math.max(worst, Math.hypot(g.x, g.z));
      }
      spots.push({ x, z, slope: worst });
    }
    const pick = (id: string, name: string, note: string, score: (x: number, z: number) => number): Pin => {
      let best = spots[0], top = -Infinity;
      for (const s of spots) {
        const v = score(s.x - c.x, s.z - c.z) - 900 * Math.max(0, s.slope - 0.03);
        if (v > top) { top = v; best = s; }
      }
      return { id, name, note, x: best.x, z: best.z };
    };
    return [
      pick('front', 'Front', 'Short of it feeds back down toward the ponds.', (_x, z) => z),
      pick('middle', 'Middle', 'The friendliest of the four.', (x, z) => -Math.hypot(x, z)),
      pick('left', 'Back left', 'Close to the south pond. Bail right and you putt across the slope.', (x, z) => -x - z * 0.4),
      pick('right', 'Back right', 'The bunker and the north pond guard the right side.', (x, z) => x - z * 0.6),
    ];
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
    return f.duff.bilinear(x, z) > 0.5 ? 'straw' : 'rough';
  }

  outOfBounds(x: number, z: number): boolean {
    const h = this.heights;
    return x < h.minX + 8 || z < h.minZ + 8 || x > h.minX + (h.nx - 1) * h.cell - 8 || z > h.minZ + (h.nz - 1) * h.cell - 8;
  }

  treesNear(x: number, z: number): readonly TreeCollider[] { return this.buckets.get(key(x, z)) ?? NONE; }

  /** Stands a model on every surveyed tree, sized to match the survey. */
  private plant(): void {
    const random = rng(this.data.number * 7919 + 11);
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

function centroid(points: readonly Point[]): { x: number; z: number } {
  let a = 0, x = 0, z = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const c = points[j][0] * points[i][1] - points[i][0] * points[j][1];
    a += c; x += (points[j][0] + points[i][0]) * c; z += (points[j][1] + points[i][1]) * c;
  }
  return { x: x / (3 * a), z: z / (3 * a) };
}
