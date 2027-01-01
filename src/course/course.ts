import { rng, type SurfaceId, type TreeCollider, type V3, type World } from '../physics/types';
import type { CourseAsset, CourseData, PathData, Pin, Tee } from './data';
import { carve } from './coast';
import { Grid, weights } from './grid';
import { Hole } from './hole';
import { MiniGolf } from './minigolf';
import { mix, closedCurve, openCurve, fbm, smoothstep, type Point } from './shapes';
import { bayOf, houseOf, placeBars, type Bar } from './bars';
import { practiceAreas, type Area } from './practice';
import { Wear } from './wear';
import { blightAt, lumpTilt } from './blight';
import { Fence, Home } from './homes';
import { grade, Road, Roads, strip } from './roads';
import { Structures } from './structures';
import { Coliseum } from './coliseum';
import { type Stood, makeRoom, pathsNear } from './clearance';
import { TREE_SPECS } from './treeSpecs';

export interface PlacedTree { x: number; y: number; z: number; variant: number; scale: number;
  /** Extra width, so the crown matches the surveyed one. */
  spread: number; rotation: number }

const FRINGE = 1.4;
/** Outline distances are only worked out this far either side of an edge. */
const FAR = 12;
/** Most cells in the ground maps. Half-metre cells fit a nine-hole course; bigger courses get slightly wider ones. */
const MOST_CELLS = 4e6;
const DEFAULT_SPECIES = [['elm-a', 'elm-b', 'cottonwood'], ['pine-a', 'pine-b']];
/** Distances are stored in steps of half a millimetre. */
const FINE = 1 / 2048;

export { Grid };
export type FieldName = 'green' | 'fairway' | 'sand' | 'water' | 'tee' | 'dry' | 'duff' | 'waste' | 'path' | 'tarmac';

export class Course implements World {
  readonly cell: number;
  readonly links: boolean;
  /** Set on a rocky ocean coast. */
  readonly shore: boolean;
  /** True for the links among American coastal dunes: olive fescue, marram and forest behind, in place of Fife. */
  readonly dunes: boolean;
  readonly heights: Grid;
  /** Signed distances in metres, positive inside. `dry`, `duff`, `waste` and `tarmac` are 0 to 1. */
  readonly fields: Record<FieldName, Grid>;
  /** Height of the prairie grass in metres, on the cells of `fields`, for courses that have any. */
  prairie: Grid | null = null;
  /** How far the bare ground is rock and not sand, 0 to 1, for courses on a rocky coast. */
  rock: Grid | null = null;
  readonly trees: PlacedTree[] = [];
  readonly data: CourseData;
  readonly structures: Structures;
  /** Scenery that has something to say about a shot (the Sphere at the Wynn) sets this. `over` counts only for a holed ball. */
  onShot?: (shot: { holed: boolean; lost: boolean; onGreen: boolean; left: number; over: number }) => void;
  /** The stadium round one hole, on the one course that has one. */
  readonly coliseum: Coliseum | null = null;
  /** The public roads through and beside it, with their traffic. */
  readonly roads: Roads | null = null;
  /** Clubhouse doors and serving windows. */
  readonly bars: Bar[];
  /** Everything that has been done to the ground. */
  readonly wear = new Wear(this);
  readonly blight = { at: blightAt, tilt: lumpTilt };
  readonly holes: Hole[];
  /** The mini golf, on the one course that has any. */
  readonly mini: MiniGolf | null = null;
  /** The driving range and practice greens. */
  readonly areas: Area[];
  /** The hole being played, and where its pin is today. */
  hole: Hole; pin: Pin;
  /** Distance inside the stretches of ordinary turf on a links, where it has any. */
  readonly lawn: Grid | null = null;
  /** Distance inside the edge of the golf course. */
  private readonly inside: Grid;
  private readonly pond: Int8Array;
  /** Which bunker each cell is in or beside, while the ground is being shaped. */
  private pit: Int16Array | undefined;
  private readonly buckets = new Map<number, TreeCollider[]>();

  constructor(asset: CourseAsset) {
    const d = this.data = asset.data, g = d.grid; this.dunes = d.look?.region === 'dunes'; this.links = this.dunes || d.look?.region === 'links'; this.shore = !!d.look?.shore;
    const survey = new Grid(g.x, g.z, g.cell, g.nx, g.nz);
    for (let i = 0; i < asset.heights.length; i++) survey.data[i] = asset.heights[i] * g.scale;

    this.cell = Math.max(0.5, Math.sqrt(((g.nx - 1) * (g.nz - 1) * g.cell * g.cell) / MOST_CELLS));
    const nx = Math.floor(((g.nx - 1) * g.cell) / this.cell) + 1, nz = Math.floor(((g.nz - 1) * g.cell) / this.cell) + 1;
    const grid = () => new Grid(g.x, g.z, this.cell, nx, nz, FINE);
    this.heights = new Grid(g.x, g.z, this.cell, nx, nz);
    this.fields = { green: grid(), fairway: grid(), sand: grid(), water: grid(), tee: grid(), dry: grid(), duff: grid(), waste: grid(), path: grid(), tarmac: grid() };
    if (d.water.length > 127) throw new Error(`${d.id} has more water than fits one byte a cell`);
    this.pond = new Int8Array(nx * nz).fill(-1); if (d.look?.revetted) this.pit = new Int16Array(nx * nz).fill(-1);

    this.inside = new Grid(g.x, g.z, 2, Math.floor(((g.nx - 1) * g.cell) / 2) + 1, Math.floor(((g.nz - 1) * g.cell) / 2) + 1);
    if (d.look?.lawns) { this.lawn = new Grid(g.x, g.z, 2, this.inside.nx, this.inside.nz); this.rasterise(this.lawn, d.look.lawns); }
    this.bakeFields();
    this.bakeHeights(survey, asset.cover); this.pit = undefined;
    const roads = (d.roads ?? []).map((r) => new Road(r, this)); if (roads.length) { const f = this.fields, over = d.decks.map((k) => strip(k.line, k.width / 2 + 2)); grade(roads, this.heights, (x, z) => f.green.bilinear(x, z) > -5 || f.tee.bilinear(x, z) > -2 || f.sand.bilinear(x, z) > -1 || f.water.bilinear(x, z) > 0 || over.some((o) => o(x, z)), (x, z) => over.some((o) => o(x, z))); }
    if (asset.prairie) this.bakePrairie(asset.prairie);
    if (this.shore) this.bakeRock();
    if (d.mini) { const h = this.heights; this.mini = new MiniGolf(this, d.mini, (x, z) => h.spline(x, z, 0)); this.sink(this.mini); }
    this.plant();
    this.bars = placeBars(this);
    this.structures = new Structures([...d.buildings, ...this.bars.filter((b) => b.kind === 'window').map(bayOf)], d.decks, this.mini);
    for (const h of d.homes ?? []) this.structures.add(new Home(h));
    for (const [ax, az, bx, bz, tall] of d.fences ?? []) this.structures.add(new Fence(ax, az, bx, bz, tall, (x, z) => this.height(x, z)));
    if (d.stadium) { this.coliseum = new Coliseum(d.stadium, (x, z) => this.height(x, z)); for (const s of this.coliseum.solids) this.structures.add(s); }
    if (roads.length) { const verge = new Grid(g.x, g.z, 2, this.inside.nx, this.inside.nz); verge.data.fill(-FAR); this.rasterise(verge, d.verge ?? [], undefined, true); this.roads = new Roads(roads, verge, this, (s) => this.structures.add(s)); }
    this.holes = d.holes.map((h) => new Hole(this, h, d.greens[h.green].outline));
    this.areas = practiceAreas(this);
    this.hole = this.holes[0]; this.pin = this.hole.pins[0];
  }

  /** Moves play to another hole. */
  play(number: number, pin = 'middle'): void {
    this.hole = this.holes.find((h) => h.number === number) ?? this.holes[0];
    this.pin = this.hole.pins.find((p) => p.id === pin) ?? this.hole.pins[1];
  }
  /** Aims play at a flag of the practice ground instead of a hole. */
  practise(target: Hole, pin: Pin): void { this.hole = target; this.pin = pin; }
  get greenCentre(): { x: number; z: number } { return this.hole.centre; }
  get tees(): Tee[] { return this.hole.tees; }
  get pins(): Pin[] { return this.hole.pins; }

  private bakeFields(): void {
    const d = this.data, f = this.fields;
    this.rasterise(f.green, d.greens.map((o) => o.outline));
    this.rasterise(f.fairway, d.fairways.map((o) => o.outline));
    this.rasterise(f.sand, d.bunkers.map((o) => o.outline), this.pit);
    this.rasterise(f.tee, d.tees.map((o) => o.outline));
    this.rasterise(f.water, d.water.map((o) => o.outline), this.pond);
    this.rasterise(this.inside, [d.bounds, ...[houseOf(d.id)?.apron ?? []].filter((o) => o.length)]);
    this.strips(f.path, d.paths); if (d.paving) this.rasterise(f.path, d.paving, undefined, true); this.strips(f.tarmac, d.paths.filter((p) => p.kind === 'road'), true);
    if (d.straw.length) { this.rasterise(f.duff, d.straw); for (let i = 0; i < f.duff.data.length; i++) f.duff.data[i] = smoothstep(-0.5, 0.8, f.duff.get(i)) / FINE; }
  }

  /** Distance inside the nearest path. With `flag`, just 1 on it and 0 off it. */
  private strips(grid: Grid, paths: readonly PathData[], flag = false): void {
    const { cell, nx, nz, minX, minZ, data } = grid; data.fill(flag ? 0 : -FAR / grid.scale);
    for (const p of paths) {
      const poly = openCurve(p.line, 3), half = p.width / 2, reach = half + (flag ? 1 : 3);
      for (let i = 2; i < poly.length; i += 2) {
        const ax = poly[i - 2], az = poly[i - 1], ex = poly[i] - ax, ez = poly[i + 1] - az, l = ex * ex + ez * ez + 1e-9;
        const x0 = Math.max(0, Math.ceil((Math.min(ax, ax + ex) - reach - minX) / cell)), x1 = Math.min(nx - 1, Math.floor((Math.max(ax, ax + ex) + reach - minX) / cell));
        const z0 = Math.max(0, Math.ceil((Math.min(az, az + ez) - reach - minZ) / cell)), z1 = Math.min(nz - 1, Math.floor((Math.max(az, az + ez) + reach - minZ) / cell));
        for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) {
          const px = minX + ix * cell - ax, pz = minZ + iz * cell - az, t = Math.max(0, Math.min(1, (px * ex + pz * ez) / l)), d = half - Math.hypot(px - t * ex, pz - t * ez), v = (flag ? (d > -1 ? 1 : 0) : d) / grid.scale, k = iz * nx + ix;
          if (v > data[k]) data[k] = v;
        }
      }
    }
  }

  /** Writes the signed distance to the nearest outline into every cell close to one. With `more`, on top of what is there, and with corners kept square. */
  private rasterise(grid: Grid, outlines: readonly (readonly Point[])[], owner?: Int8Array | Int16Array, more = false): void {
    const { cell, nx, nz, minX, minZ } = grid;
    const unit = 1 / grid.scale; if (!more) grid.data.fill(-FAR * unit);
    outlines.forEach((outline, index) => {
      const poly = more || outline.length > 200 ? Float64Array.from(outline.flat()) : closedCurve(outline, 3), n = poly.length;
      const span = (axis: 0 | 1, min: number, count: number): [number, number] => {
        let lo = Infinity, hi = -Infinity;
        for (let i = axis; i < n; i += 2) { lo = Math.min(lo, poly[i]); hi = Math.max(hi, poly[i]); }
        return [Math.max(0, Math.floor((lo - FAR - min) / cell)), Math.min(count - 1, Math.ceil((hi + FAR - min) / cell))];
      };
      const [x0, x1] = span(0, minX, nx), [z0, z1] = span(1, minZ, nz), w = x1 - x0 + 1, h = z1 - z0 + 1;
      if (w <= 0 || h <= 0) return;
      // A cut run in to an island of grass and back along itself is no edge of anything.
      const cut = new Set<string>(); if (outline.length > 200) { const there = new Set<string>(); for (let i = 0, j = n - 2; i < n; j = i, i += 2) { const back = `${poly[i]},${poly[i + 1]},${poly[j]},${poly[j + 1]}`; if (there.has(back)) cut.add(back).add(`${poly[j]},${poly[j + 1]},${poly[i]},${poly[i + 1]}`); there.add(`${poly[j]},${poly[j + 1]},${poly[i]},${poly[i + 1]}`); } }
      const near = new Float32Array(w * h).fill(FAR * FAR), crossings: number[][] = Array.from({ length: h }, () => []);
      for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
        if (cut.size && cut.has(`${poly[j]},${poly[j + 1]},${poly[i]},${poly[i + 1]}`)) continue;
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
          const d = (c & 1 ? Math.sqrt(near[o]) : -Math.sqrt(near[o])) * unit;
          if (d > grid.data[i]) { grid.data[i] = d; if (owner) owner[i] = index; }
        }
      }
    });
  }

  private bakeHeights(survey: Grid, green8: Uint8Array): void {
    const h = this.heights, f = this.fields, d = this.data, ponds = d.water, { nx, nz } = h;
    upsample(survey, h);
    // How green the ground is comes from photographs taken above it. Outlined desert overrides that.
    const cover = new Grid(d.cover.x, d.cover.z, d.cover.cell, d.cover.nx, d.cover.nz); cover.data.set(green8);
    const bareGround = new Grid(survey.minX, survey.minZ, 2, Math.ceil(((nx - 1) * h.cell) / 2) + 1, Math.ceil(((nz - 1) * h.cell) / 2) + 1); this.rasterise(bareGround, [...d.washes, ...d.waste]);
    // Public roads cross the fairways of a links.
    const links = this.links && !this.dunes, wildBanks = d.look?.native !== false, { data: waste } = f.waste, path = f.path;
    // Broad patches change slowly, so a coarse grid carries them.
    const patches = (at: (x: number, z: number) => number): Grid => {
      const g = new Grid(h.minX, h.minZ, 3, Math.ceil(((nx - 1) * h.cell) / 3) + 2, Math.ceil(((nz - 1) * h.cell) / 3) + 2);
      for (let iz = 0, i = 0; iz < g.nz; iz++) for (let ix = 0; ix < g.nx; ix++, i++) g.data[i] = at(g.minX + ix * 3, g.minZ + iz * 3);
      return g;
    };
    const small = patches((x, z) => fbm(x / 13, z / 13, 3)), large = patches((x, z) => fbm(x / 34 + 9, z / 34, 4));
    const dry = f.dry.data, near = [f.green, f.fairway, f.tee, f.sand, f.water].map((g) => g.data), pondField = f.water.data;
    // The sea comes with its own bed and its own shore.
    const open = ponds.map((p) => !!p.sea), sea = (i: number) => this.pond[i] >= 0 && open[this.pond[i]];
    // Slopes are read from the ground before any of it is reshaped below.
    for (let iz = 0, i = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++, i++) {
      const mown = Math.max(near[0][i], near[1][i], near[2][i], near[3][i], sea(i) ? -FAR / FINE : near[4][i]) * FINE;
      // Paths stop where the mown ground begins.
      if (mown > -0.3 && !(links && f.tarmac.data[i])) path.data[i] = Math.min(path.data[i], (-mown - 0.6) / FINE);
      if (mown > (d.look?.plants === 'wiregrass' ? 0.1 : -0.2)) continue;
      const x = h.minX + ix * h.cell, z = h.minZ + iz * h.cell;
      const bare = bareGround.bilinear(x, z), lawn = cover.bilinear(x, z) / 255 + 0.22 * small.bilinear(x, z), patch = large.bilinear(x, z);
      // By the sea only outlined sand and shore is bare: gardens and yards further in are not beach.
      const desert = Math.max(this.shore || this.dunes ? 0 : smoothstep(0.62, 0.4, lawn), smoothstep(-1.5, 0.5, bare + small.bilinear(x, z))) * (d.look?.plants === 'wiregrass' ? smoothstep(-0.1, 0.25, -mown) : smoothstep(0.2, 1.1, -mown));
      waste[i] = desert / FINE;
      if (mown > -4) continue;
      const l = ix ? 1 : 0, r = ix < nx - 1 ? 1 : 0, u = iz ? nx : 0, b = iz < nz - 1 ? nx : 0;
      const steep = Math.hypot((h.data[i + r] - h.data[i - l]) / ((l + r) * h.cell), (h.data[i + b] - h.data[i - u]) / ((u + b) / nx * h.cell));
      // Irrigated turf thins to dry native grass on steep banks and in patches, and wherever the desert begins.
      const wild = wildBanks ? smoothstep(0.17, 0.3, steep + 0.12 * small.bilinear(x, z)) * smoothstep(5, 11, -mown) : 0, edge = smoothstep(0.95, 0.6, lawn);
      // A coast watered by fog keeps its rough green.
      dry[i] = (this.shore ? 0.35 : 1) * Math.max(wild, edge, wildBanks ? 0.4 * smoothstep(0.12, 0.42, patch) * smoothstep(4, 12, -mown) : 0) / FINE;
    }
    if (d.dryRough?.length) {
      const dormant = new Grid(h.minX, h.minZ, h.cell, nx, nz, FINE);
      this.rasterise(dormant, d.dryRough);
      for (let i = 0; i < h.data.length; i++) {
        const distance = dormant.get(i); if (distance <= -0.25) continue;
        const mown = Math.max(near[0][i], near[1][i], near[2][i], near[3][i], near[4][i]) * FINE;
        const rough = smoothstep(-0.25, 0.65, distance) * smoothstep(0, 0.4, -mown);
        if (rough) { dry[i] = Math.max(dry[i], rough / FINE); waste[i] = Math.min(waste[i], (1 - rough) / FINE); }
      }
    }
    const floors = this.pit && this.floors(this.pit);
    for (let i = 0; i < h.data.length; i++) {
      const sand = near[3][i] * FINE, water = pondField[i] * FINE;
      // The survey softens small, sharp features, so give bunkers back their lip.
      if (floors && sand > -2.5 && !d.bunkers[this.pit![i]]?.soft) {
        // A wall of stacked turf stands straight up from flat sand. The survey, taken from the air, shows it as a slope.
        const floor = floors[this.pit![i]] - 0.12, up = h.data[i] + 0.12 * Math.exp(-((sand + 0.5) ** 2) / 0.6);
        h.data[i] = mix(up, Math.min(up, floor + 0.12 * Math.max(0, h.data[i] - floor)), smoothstep(-0.05, 0.95, sand));
      } else if (sand > -2.5) h.data[i] += 0.1 * Math.exp(-((sand + 0.45) ** 2) / 0.6) - 0.42 * smoothstep(-0.1, 1.6, sand);
      // It also stops at the water surface: shape a bed, and keep banks above it.
      if (water > -3 && this.pond[i] >= 0 && !sea(i)) {
        const level = ponds[this.pond[i]].level;
        h.data[i] = water > 0 ? level - 0.08 - 1.5 * smoothstep(0, 5, water) : Math.max(h.data[i], level - 0.08 + 0.3 * smoothstep(0, 1.2, -water));
      }
    }
  }

  /** Level of the sand in each bunker: a low point of the survey inside it. */
  private floors(pit: Int16Array): Float32Array {
    const inside: number[][] = this.data.bunkers.map(() => []), sand = this.fields.sand.data, h = this.heights.data;
    for (let i = 0; i < pit.length; i++) if (pit[i] >= 0 && sand[i] > 0) inside[pit[i]].push(h[i]);
    return Float32Array.from(inside, (l) => l.sort((a, b) => a - b)[Math.floor(l.length * 0.12)] ?? 0);
  }

  /** Keeps the prairie off everything mown, raked, built or wet, and lets it hang over the edges of bunkers. */
  private bakePrairie(grass: Uint8Array): void {
    const p = this.data.prairie!, f = this.fields, h = this.heights, coarse = new Grid(p.x, p.z, p.cell, p.nx, p.nz), tall = this.prairie = new Grid(h.minX, h.minZ, h.cell, h.nx, h.nz, FINE);
    coarse.data.set(grass);
    for (let iz = 0, i = 0; iz < h.nz; iz++) for (let ix = 0; ix < h.nx; ix++, i++) {
      const mown = Math.max(f.green.get(i), f.fairway.get(i), f.tee.get(i)), room = Math.min(smoothstep(0.8, 2.6, -mown), smoothstep(0, 0.5, -f.sand.get(i)), smoothstep(0.1, 1, -f.path.get(i)), smoothstep(0.3, 1.2, -f.water.get(i)), 1 - f.waste.get(i));
      if (room > 0) tall.data[i] = (coarse.bilinear(h.minX + ix * h.cell, h.minZ + iz * h.cell) * p.scale * room) / FINE;
    }
  }
  /** Bare ground on the coast is rock, but for the beaches, and even there where it is steep. */
  private bakeRock(): void {
    const h = this.heights, waste = this.fields.waste, rock = this.rock = new Grid(h.minX, h.minZ, h.cell, h.nx, h.nz, FINE), sand = new Grid(h.minX, h.minZ, 2, Math.ceil(((h.nx - 1) * h.cell) / 2) + 1, Math.ceil(((h.nz - 1) * h.cell) / 2) + 1, FINE); this.rasterise(sand, this.data.beach ?? []);
    for (let iz = 1; iz < h.nz - 1; iz++) for (let ix = 1; ix < h.nx - 1; ix++) {
      const i = iz * h.nx + ix; if (waste.get(i) < 0.05) continue;
      const steep = Math.hypot(h.data[i + 1] - h.data[i - 1], h.data[i + h.nx] - h.data[i - h.nx]) / (2 * h.cell);
      rock.data[i] = Math.max(smoothstep(1.5, -1.5, sand.bilinear(h.minX + ix * h.cell, h.minZ + iz * h.cell)), smoothstep(0.4, 0.75, steep)) / FINE;
    }
    if (this.data.sea !== undefined) carve({ heights: h, fields: this.fields, rock, sea: this.data.sea });
  }
  /** How far the ground here is the bare rock of a coast, cliff, ledge or reef, 0 to 1. It is drawn by src/render/cliffs.ts. */
  crag(x: number, z: number): number { const r = this.stony(x, z); return r && r * Math.max(this.fields.waste.bilinear(x, z), smoothstep(-0.6, 0.2, this.fields.water.bilinear(x, z))); }
  /** How far bare ground here is rock, 0 to 1. */
  stony(x: number, z: number): number { return this.rock ? this.rock.bilinear(x, z) : 0; }
  /** Whether the turf here is ordinary parkland although the course is a links. */
  parkland(x: number, z: number): boolean { return !!this.lawn && this.lawn.bilinear(x, z) > 0; }
  /** How deep the prairie grass is at a spot, in metres. */
  tall(x: number, z: number): number { return this.prairie ? this.prairie.bilinear(x, z) : 0; }

  /** Lays the mini golf's concrete in the path map, and drops the ground beneath it out of sight. */
  private sink(m: MiniGolf): void {
    const h = this.heights, path = this.fields.path;
    for (let iz = Math.max(0, Math.floor((m.minZ - h.minZ) / h.cell)); iz < h.nz && h.minZ + iz * h.cell < m.maxZ; iz++) for (let ix = Math.max(0, Math.floor((m.minX - h.minX) / h.cell)); ix < h.nx && h.minX + ix * h.cell < m.maxX; ix++) {
      const x = h.minX + ix * h.cell, z = h.minZ + iz * h.cell, d = m.slab.bilinear(x, z), i = iz * h.nx + ix;
      if (d > -2.5) path.data[i] = Math.max(path.data[i], d / FINE);
      if (d > -1.5) h.data[i] = Math.min(h.data[i], m.pad(x, z) - 0.12);
    }
  }

  height(x: number, z: number): number { return (this.mini?.near(x, z) ? this.mini.height(x, z) : null) ?? this.ground(x, z); }
  /** The earth alone, which mini golf concrete covers. */
  ground(x: number, z: number): number { return this.heights.spline(x, z, 0); }
  /** The ground, deck or roof under something at height `y`. */
  stand(x: number, z: number, y: number): number { const ground = this.height(x, z); return Math.max(ground, (this.structures.near(x, z) ? this.structures.floor(x, z, y)?.y : undefined) ?? ground); }
  gradient(x: number, z: number, out: V3): void { if (!this.mini?.near(x, z) || !this.mini.gradient(x, z, out)) this.groundGradient(x, z, out); }
  groundGradient(x: number, z: number, out: V3): void {
    out.x = this.heights.spline(x, z, 1); out.z = this.heights.spline(x, z, 2);
  }

  waterLevel(x: number, z: number): number {
    const h = this.heights;
    const ix = Math.round((x - h.minX) / h.cell), iz = Math.round((z - h.minZ) / h.cell);
    const p = ix >= 0 && iz >= 0 && ix < h.nx && iz < h.nz ? this.pond[iz * h.nx + ix] : -1;
    // The open sea goes on past the edge of the survey.
    if ((this.shore || (this.dunes && p < 0)) && this.data.sea !== undefined && this.fields.water.bilinear(x, z) > 0) return this.data.sea;
    return p < 0 ? -1e3 : this.data.water[p].level;
  }

  surface(x: number, z: number): SurfaceId {
    const f = this.fields, laid = this.mini?.near(x, z) ? this.mini.surface(x, z) : null; if (laid) return laid;
    if (f.sand.bilinear(x, z) > 0) return 'sand';
    if (f.water.bilinear(x, z) > 0) return this.shore && this.stony(x, z) > 0.5 && this.ground(x, z) > this.data.sea! ? 'rock' : 'water';
    const green = f.green.bilinear(x, z);
    if (green > 0) return 'green';
    if (green > -FRINGE) return 'fringe';
    if (f.tee.bilinear(x, z) > 0) return 'tee';
    if (f.tarmac.bilinear(x, z) > 0.5 && f.path.bilinear(x, z) > 0) return 'path';
    if (f.fairway.bilinear(x, z) > 0) return 'fairway';
    if (f.path.bilinear(x, z) > 0) return 'path';
    if (this.tall(x, z) > 0.28) return 'prairie';
    return f.duff.bilinear(x, z) > 0.5 ? 'straw' : f.waste.bilinear(x, z) > 0.5 ? (this.stony(x, z) > 0.5 ? 'rock' : 'waste') : f.dry.bilinear(x, z) > 0.8 ? 'native' : 'rough';
  }

  outOfBounds(x: number, z: number): boolean {
    return this.margin(x, z) || this.inside.bilinear(x, z) < 0;
  }
  /** Where the detailed ground is about to run out. */
  private margin(x: number, z: number): boolean { const h = this.heights; return x < h.minX + 8 || z < h.minZ + 8 || x > h.minX + (h.nx - 1) * h.cell - 8 || z > h.minZ + (h.nz - 1) * h.cell - 8; }

  /** Out of bounds, but nothing stops a ball or a golfer from going there. */
  loose(x: number, z: number): boolean { return !!this.roads?.open(x, z) && !this.margin(x, z); }
  /** Past the edge of the world, for golfers and carts. */
  fenced(x: number, z: number): boolean { return this.outOfBounds(x, z) && !this.loose(x, z); }
  /** Whether a ball at rest lies out of bounds somewhere it could still be played: on a public road, or on the strip beside one. */
  astray(p: V3): boolean { return !!this.roads && this.outOfBounds(p.x, p.z) && this.loose(p.x, p.z); }

  treesNear(x: number, z: number): readonly TreeCollider[] { return this.buckets.get(key(x, z)) ?? NONE; }

  /** Stands a model on every surveyed tree, sized to match the survey. */
  private plant(): void {
    const random = rng(47525);
    const duff = this.fields.duff;
    const lists = (this.data.species ?? DEFAULT_SPECIES).map((ids) => ids.map((id) => { const i = TREE_SPECS.findIndex((s) => s.id === id); if (i < 0) throw new Error(`No tree called ${id} in treeSpecs.ts`); return { s: TREE_SPECS[i], i }; }));
    const slope = { x: 0, y: 0, z: 0 }, pathNear = pathsNear(this.data.paths);
    for (const [atX, atZ, tall, radius, list, turn] of this.data.trees) {
      let x = atX, z = atZ, height = tall;
      const kinds = lists[list];
      const { s: grown, i: own } = kinds[(random() * kinds.length) | 0], scale0 = height / grown.height;
      const path = pathNear(x, z), stood: Stood = { x, z, height, variant: own, brush: false, spread: Math.max(0.8, Math.min(1.7, radius / (grown.canopyRadius * scale0))) };
      if (path) makeRoom(stood, path, pathNear, (px, pz) => this.height(px, pz), this.data.look?.region);
      ({ x, z, height } = stood);
      const { variant: i, spread, brush } = stood, s = TREE_SPECS[i], scale = height / s.height;
      const y = this.height(x, z) - 0.12;
      const any = random() * Math.PI * 2, rotation = turn ?? any, off = (s.lean ?? 0) * scale * spread;
      // The survey takes ledges and brush on a cliff for trees. Few stand there.
      if (this.rock && this.crag(x, z) > 0.3) { this.groundGradient(x, z, slope); if (random() > (Math.hypot(slope.x, slope.z) > 0.5 ? 0.12 : 0.25) || y < this.data.sea! + 3) continue; }
      this.trees.push({ x, y, z, variant: i, scale, spread, rotation });
      const r = s.canopyRadius * scale * spread, shrub = brush || s.shrub;
      this.addCollider({ x, z, base: y, trunkRadius: shrub ? 0 : s.trunkRadius * scale * spread, canopyBottom: brush ? 0 : s.canopyBottom * scale, canopyTop: height, canopyRadius: r, ...(s.lean && !brush ? { trunkTop: s.bole! * scale, leanX: Math.cos(rotation) * off, leanZ: -Math.sin(rotation) * off } : {}) });
      if (!s.evergreen || shrub) continue;
      const reach = Math.ceil((r * 1.15) / duff.cell);
      const cx = Math.round((x - duff.minX) / duff.cell), cz = Math.round((z - duff.minZ) / duff.cell);
      for (let iz = Math.max(0, cz - reach); iz <= Math.min(duff.nz - 1, cz + reach); iz++) {
        for (let ix = Math.max(0, cx - reach); ix <= Math.min(duff.nx - 1, cx + reach); ix++) {
          const d = Math.hypot(duff.minX + ix * duff.cell - x, duff.minZ + iz * duff.cell - z);
          const k = iz * duff.nx + ix;
          duff.data[k] = Math.max(duff.data[k], smoothstep(r * 1.1, r * 0.45, d) / FINE);
        }
      }
    }
  }

  private addCollider(c: TreeCollider): void {
    const r = c.canopyRadius + 0.1 + Math.hypot(c.leanX ?? 0, c.leanZ ?? 0);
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

/** Fills a finer grid from a coarser one that starts at the same corner, by the same smooth curve `Grid.spline` uses. */
function upsample(from: Grid, to: Grid): void {
  const ratio = to.cell / from.cell, rows = new Float32Array(to.nx * from.nz), at = (i: number, n: number) => Math.max(0, Math.min(n - 1, i)), k = new Float64Array(4), src = from.data;
  for (let ix = 0; ix < to.nx; ix++) {
    const c = Math.floor(ix * ratio + 1e-9); weights(ix * ratio - c, false, k);
    const [a, b, d, e] = [c - 1, c, c + 1, c + 2].map((i) => at(i, from.nx));
    for (let iz = 0, o = 0, q = ix; iz < from.nz; iz++, o += from.nx, q += to.nx) rows[q] = (k[0] * src[o + a] + k[1] * src[o + b] + k[2] * src[o + d] + k[3] * src[o + e]) * from.scale;
  }
  for (let iz = 0; iz < to.nz; iz++) {
    const c = Math.floor(iz * ratio + 1e-9); weights(iz * ratio - c, false, k);
    const [a, b, d, e] = [c - 1, c, c + 1, c + 2].map((i) => at(i, from.nz) * to.nx);
    for (let ix = 0; ix < to.nx; ix++) to.data[iz * to.nx + ix] = k[0] * rows[a + ix] + k[1] * rows[b + ix] + k[2] * rows[d + ix] + k[3] * rows[e + ix];
  }
}
