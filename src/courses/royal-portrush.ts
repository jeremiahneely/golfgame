import { BufferAttribute, BufferGeometry, Color, CylinderGeometry, Group, IcosahedronGeometry, Mesh, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, TextureLoader, Vector3, type Texture } from 'three';
import type { Course } from '../course/course';
import { GLASS, Kit } from './kit';
import { oblong, prism, type Spot } from './plan';
import COAST from './planting/royal-portrush.json';

/** Cream render, red clay tiles, brick dressings, sandstone sills, and the dark frames of the upper windows. */
const CREAM = 0xdcbf8f, TILE = 0xa24f39, BRICK = 0x94452f, SILL = 0xcdbfa6, FRAME = 0x24272b, GUTTER = 0x2b2c2e, STEEL = 0xaab0b3, RUIN = 0x6d675c, BLACK = 0x1b1c1e, CHALK = 0xf4f4f0;

/**
 * The clubhouse, the lodge by the first tee, the striped poles behind the blind greens, the white stones that mark the line at the 5th and 10th,
 * and the coast beyond the course: the White Rocks, the cliffs that run to Dunluce Castle, and the Skerries. The coast is the survey of 2021, height
 * and colour. The clubhouse stands on its mapped plan, with its fronts and roofs judged from photographs.
 */
export function build(course: Course): Group {
  const kit = new Kit(), group = new Group(), datum = -0.6 - (course.data.sea ?? 0);
  clubhouse(kit, course); lodge(kit, course); poles(kit, course, [10, 17]); stones(kit, course); castle(kit, datum);
  group.add(kit.build(), coastline(datum));
  // Sea air is clear here: beyond half a mile only the coast's own haze lies on it, painted in `coast`.
  group.userData.painted = 800; return group;
}

/** The White Rocks, the cliffs to Dunluce, and the Skerries. */
export const coastline = (datum: number): Group => new Group().add(coast(COAST.whiterocks, datum, 'royal-portrush-coast'), coast(COAST.skerries, datum));

const lowest = (course: Course, spots: readonly Spot[]): number => Math.min(...spots.map(([x, z]) => course.height(x, z)));
/** Turns of the faces of a house: south, east, north and west. */
const FACE = { s: 0, e: Math.PI / 2, n: Math.PI, w: -Math.PI / 2 } as const;

/** A band of dark-framed panes, as wide as the wall allows, over a stone sill. */
function band(kit: Kit, x0: number, x1: number, y: number, h: number, pane = 1.05): void {
  const n = Math.max(1, Math.round((x1 - x0) / pane)); kit.box(x0 - 0.1, x1 + 0.1, y - 0.2, y - 0.04, -0.02, 0.1, SILL).box(x0 - 0.05, x1 + 0.05, y - 0.05, y + h + 0.06, -0.03, 0.03, FRAME).box(x0, x1, y, y + h, 0, 0.045, GLASS, 'glass');
  for (let i = 0; i <= n; i++) { const x = x0 + ((x1 - x0) * i) / n; kit.box(x - 0.045, x + 0.045, y, y + h, 0, 0.09, FRAME); }
}

/** A round-headed opening ringed with brick, with the dark of the porch behind it. */
function arch(kit: Kit, x: number, w: number, spring: number): void {
  const r = w / 2, ring = (a: number, b: number, z: number, colour: number) => {
    const faces: number[][][] = [];
    for (let i = 0; i < 12; i++) { const p = (Math.PI * i) / 12, q = (Math.PI * (i + 1)) / 12, on = (s: number, t: number) => [x + Math.cos(t) * s, spring + Math.sin(t) * s, z]; faces.push(a ? [on(a, p), on(b, p), on(b, q), on(a, q)] : [[x, spring, z], on(b, p), on(b, q)]); }
    kit.faces(faces, colour);
  };
  kit.box(x - r, x + r, 0.05, spring, 0, 0.03, 0x17181a); ring(0, r, 0.03, 0x17181a); ring(r, r + 0.34, 0.09, BRICK);
  for (const s of [-1, 1]) { const a = x + s * r, b = x + s * (r + 0.34); kit.box(Math.min(a, b), Math.max(a, b), 0, spring, 0, 0.09, BRICK); }
}

/** A hipped roof over an oblong. Its ridge runs along the longer side. */
function hipped(kit: Kit, x0: number, x1: number, z0: number, z1: number, y0: number, pitch: number, lap = 0.75, colour = TILE): number {
  const w = x1 - x0 + 2 * lap, d = z1 - z0 + 2 * lap, short = Math.min(w, d), top = y0 + (short / 2) * pitch;
  kit.within((x0 + x1) / 2, 0, (z0 + z1) / 2, 0, () => kit.box(-w / 2, w / 2, y0 - 0.2, y0 + 0.02, -d / 2, d / 2, GUTTER).hip(w, d, y0, top, Math.max(0.05, w - short), Math.max(0.05, d - short), colour)); return top;
}

export function clubhouse(kit: Kit, course: Course): void {
  // Here x is roughly east and z roughly south, along the walls of the mapped plan, which lies seven and a half degrees off the grid.
  const cx = -559, cz = 375, turn = -7.6 * (Math.PI / 180), c = Math.cos(turn), s = Math.sin(turn), out = (x: number, z: number): Spot => [cx + x * c + z * s, cz - x * s + z * c];
  const y = lowest(course, [out(-21, -8), out(-21, 13), out(5, -18), out(23, -3), out(23, 14), out(-5, 17)]) + 0.15; kit.at(cx, y, cz, turn);
  const EAVES = 6.5, block = (x0: number, x1: number, z0: number, z1: number, top = EAVES) => kit.box(x0, x1, -1.5, top, z0, z1, CREAM).box(x0 - 0.04, x1 + 0.04, -1.5, 0.25, z0 - 0.04, z1 + 0.04, SILL);
  const on = (side: keyof typeof FACE, at: number, along: number, build: () => void) => kit.within(side === 'n' || side === 's' ? along : at, 0, side === 'n' || side === 's' ? at : along, FACE[side], build);
  block(-14.1, 13.1, -11, 13.9); block(-21.2, -7.5, -8.6, 13.1); block(-4.5, 5.7, -17.8, -10); block(5.7, 13.1, -14, -10, 3.4); block(13, 23.5, -3.2, 14.3); block(-7.5, -4.5, -14, -10);
  block(-8.7, -0.6, 13, 16.6, 3.6); block(-19.2, -12.7, 12.5, 17.6, 3.6);
  // The roofs run into each other: the great one in the middle, and one over each wing.
  const top = hipped(kit, -14.1, 13.1, -11, 13.9, EAVES, 0.62); hipped(kit, -4.5, 5.7, -17.8, 0, EAVES, 0.74); hipped(kit, -21.2, -6, -8.6, 13.1, EAVES, 0.68); hipped(kit, 9, 23.5, -3.2, 14.3, EAVES, 0.6);
  hipped(kit, -7.9, -4.1, -14.4, -9, EAVES, 0.62, 0.4); kit.box(-8.9, -0.4, 3.6, 3.8, 13, 16.8, GUTTER).box(-19.4, -12.5, 3.6, 3.8, 12.5, 17.8, GUTTER);
  // North, toward the putting green: three arches under a long band of glass, a porch in the angle, and a terrace over each end.
  on('n', -17.8, 0.6, () => { band(kit, -4.8, 4.8, 3.95, 2.1); for (const x of [-3.2, 0, 3.2]) arch(kit, x, 1.9, 1.45); });
  on('e', 5.7, -15.9, () => band(kit, -1.6, 1.6, 3.95, 2.1)); on('w', -4.5, -15.9, () => { band(kit, -1.6, 1.6, 3.95, 2.1); arch(kit, 0, 1.5, 1.5); });
  on('n', -14, -6, () => { band(kit, -1.25, 1.25, 3.95, 2.1); band(kit, -1.1, 1.1, 0.7, 1.7, 0.7); kit.box(-1.5, 1.5, 2.6, 2.75, 0, 1.1, GUTTER); });
  on('n', -11, -10.8, () => { band(kit, -3, 3, 3.95, 2.1); band(kit, -2.6, 0.2, 0.9, 1.6); arch(kit, 2, 1, 1.7); });
  on('n', -8.6, -17.7, () => { band(kit, -3, 1.2, 3.95, 1.9); kit.box(1.8, 3.1, 3.5, 5.8, 0, 0.05, GLASS, 'glass'); band(kit, -2.6, -0.8, 1.4, 0.8); arch(kit, 1.4, 1.6, 1.5); });
  on('n', -14, 9.4, () => { band(kit, -2.9, 2.9, 0.9, 1.5); }); on('n', -11, 9.4, () => band(kit, -3, 3, 3.95, 2)); on('n', -3.2, 18.4, () => { band(kit, -4.2, 4.2, 3.95, 1.9); band(kit, -3.6, 3.6, 0.9, 1.5); });
  const rail = (x0: number, x1: number, z0: number, z1: number, floor: number) => {
    const run = (ax: number, az: number, bx: number, bz: number) => { const l = Math.hypot(bx - ax, bz - az); kit.within((ax + bx) / 2, floor, (az + bz) / 2, Math.atan2(-(bz - az), bx - ax), () => { kit.box(-l / 2, l / 2, 1.02, 1.08, -0.03, 0.03, STEEL); for (let i = 0, n = Math.ceil(l / 1.4); i <= n; i++) kit.box(-l / 2 + (l * i) / n - 0.025, -l / 2 + (l * i) / n + 0.025, 0, 1.05, -0.025, 0.025, STEEL); }); };
    run(x0, z0, x1, z0); run(x0, z0, x0, z1); run(x1, z0, x1, z1);
  };
  kit.box(5.7, 13.3, 3.4, 3.55, -14.2, -10.9, SILL); rail(5.9, 13.2, -14.1, -11, 3.5); kit.box(-21.4, -14.1, 3.3, 3.5, -10.6, -8.6, SILL); rail(-21.3, -14.2, -10.5, -8.6, 3.5);
  for (const x of [-20.9, -14.6]) kit.box(x - 0.2, x + 0.2, 0, 3.3, -10.4, -10, CREAM);
  // The other sides follow the same pattern; no photograph found shows them whole.
  on('s', 13.9, 6.2, () => { band(kit, -5.6, 5.6, 3.95, 1.9); band(kit, -5.2, -1, 0.9, 1.5); band(kit, 1, 5.2, 0.9, 1.5); }); on('s', 13.9, -4.6, () => band(kit, -3.4, 3.4, 4.2, 1.7)); on('s', 14.3, 18.3, () => { band(kit, -4, 4, 3.95, 1.9); band(kit, -3.6, 3.6, 0.9, 1.5); });
  on('s', 16.6, -4.6, () => band(kit, -2.8, 2.8, 0.9, 1.5)); on('s', 17.6, -16, () => band(kit, -2.2, 2.2, 0.9, 1.5)); on('s', 13.1, -16.5, () => band(kit, -2.6, 2.6, 4.2, 1.7));
  on('e', 23.5, 5.5, () => { band(kit, -7, 7, 3.95, 1.9); for (const x of [-5, 0, 5]) band(kit, x - 1.2, x + 1.2, 0.9, 1.5); }); on('w', -21.2, 2.3, () => { band(kit, -8.6, 8.6, 3.95, 1.9); for (const x of [-6, -2, 2, 6]) band(kit, x - 1.1, x + 1.1, 0.9, 1.5); });
  for (const [x, z, h] of [[0.6, -11.6, top - 0.6], [10.6, -6.5, top - 0.9], [-9.5, 3, top + 0.9], [6, 9.6, top]]) {
    kit.box(x - 0.85, x + 0.85, EAVES, h, z - 0.6, z + 0.6, CREAM).box(x - 0.95, x + 0.95, h, h + 0.35, z - 0.7, z + 0.7, BRICK).box(x - 1.05, x + 1.05, h + 0.35, h + 0.6, z - 0.8, z + 0.8, BRICK).box(x - 0.9, x + 0.9, h + 0.6, h + 0.85, z - 0.65, z + 0.65, BRICK);
    for (const u of [-0.5, 0, 0.5]) kit.pole(x + u, z, h + 0.85, h + 1.25, 0.15, BRICK, 8);
  }
  kit.pole(17, -9.5, -0.3, 9, 0.07, CHALK, 8, 0.04).box(15.9, 18.1, 6.4, 6.48, -9.54, -9.46, CHALK);
}

/** The long low lodge beside the first tee, hipped and tiled, with a white lantern and a weather vane on its ridge. */
export function lodge(kit: Kit, course: Course): void {
  const b = course.data.buildings.find((o) => o.hidden && Math.hypot(o.outline[0][0] + 538, o.outline[0][1] - 257) < 30); if (!b) return;
  let far = 0, turn = 0; b.outline.forEach((p, i) => { const q = b.outline[(i + 1) % b.outline.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l > far) { far = l; turn = Math.atan2(-(q[1] - p[1]), q[0] - p[0]); } });
  const c = Math.cos(turn), s = Math.sin(turn), us = b.outline.map(([x, z]) => x * c - z * s), vs = b.outline.map(([x, z]) => x * s + z * c), u = (Math.min(...us) + Math.max(...us)) / 2, v = (Math.min(...vs) + Math.max(...vs)) / 2, w = Math.max(...us) - Math.min(...us), d = Math.max(...vs) - Math.min(...vs);
  kit.at(u * c + v * s, lowest(course, b.outline as Spot[]) + 0.1, -u * s + v * c, turn); kit.box(-w / 2, w / 2, -1.2, 2.9, -d / 2, d / 2, CREAM);
  kit.around(w, d, (l, z) => { const n = Math.max(2, Math.round(l / 2.7)); for (let i = 0; i < n; i++) { const x = ((i + 0.5) / n - 0.5) * (l - 0.8); if (i % 3 === 1) kit.box(x - 0.55, x + 0.55, 0.05, 2.2, z, z + 0.05, BRICK); else kit.window(x, 0.95, z, 1.3, 1.2, false, [2, 1]); } });
  const top = hipped(kit, -w / 2, w / 2, -d / 2, d / 2, 2.9, 0.62, 0.7, 0x8f5a42);
  kit.box(-0.7, 0.7, top - 0.5, top + 0.9, -0.7, 0.7, CHALK).hip(1.8, 1.8, top + 0.9, top + 1.6, 0, 0, 0x7f8686).pole(0, 0, top + 1.5, top + 2.3, 0.03, BLACK, 6).box(-0.55, 0.45, top + 2.3, top + 2.35, -0.02, 0.02, BLACK).box(-0.55, -0.25, top + 2.2, top + 2.5, -0.015, 0.015, BLACK);
}

/** Black and white poles behind the greens that lie below the line of sight. */
export function poles(kit: Kit, course: Course, holes: readonly number[]): void {
  for (const n of holes) {
    const h = course.holes[n - 1], [ax, az] = course.data.holes[n - 1].line.at(-1) ?? course.data.holes[n - 1].tees[0], a = { x: ax, z: az }, l = Math.hypot(h.centre.x - a.x, h.centre.z - a.z), ux = (h.centre.x - a.x) / l, uz = (h.centre.z - a.z) / l;
    let d = 6; while (d < 45 && course.fields.green.bilinear(h.centre.x + ux * d, h.centre.z + uz * d) > -5) d++;
    const x = h.centre.x + ux * d, z = h.centre.z + uz * d; kit.at(x, course.height(x, z), z, 0);
    for (let k = 0; k < 11; k++) kit.pole(0, 0, k ? k * 0.5 : -0.4, (k + 1) * 0.5, 0.07, k % 2 ? CHALK : BLACK, 8);
  }
}

/** Whitewashed stones on the crest to drive over. */
function stones(kit: Kit, course: Course): void {
  for (const n of [5, 10]) {
    const h = course.holes[n - 1], t = h.tees[0], turn = course.data.holes[n - 1].line[0], b = turn ? { x: turn[0], z: turn[1] } : h.centre, l = Math.hypot(b.x - t.x, b.z - t.z), eye = course.height(t.x, t.z) + 1.7; let best = -9, at: Spot | undefined;
    for (let d = 60; d < Math.min(230, l); d += 2) { const x = t.x + ((b.x - t.x) * d) / l, z = t.z + ((b.z - t.z) * d) / l, rise = (course.height(x, z) - eye) / d; if (rise > best && course.fields.fairway.bilinear(x, z) < -3) { best = rise; at = [x, z]; } }
    if (!at) continue;
    const g = new IcosahedronGeometry(0.55, 2); g.scale(1.25, 0.8, 0.9); g.translate(0, 0.3, 0); kit.at(at[0], course.height(...at), at[1], 0.6).add(g, CHALK);
  }
}

type Piece = typeof COAST.whiterocks;
const bytes = (s: string): Uint8Array => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
/** Whole numbers written seven bits to a byte. */
const long = (s: string): number[] => { const out: number[] = []; let n = 0, shift = 0; for (const b of bytes(s)) { n |= (b & 127) << shift; if (b > 127) shift += 7; else { out.push(n); n = shift = 0; } } return out; };
/** The same, holding the step from each to the next, up or down. */
const steps = (s: string): number[] => { let at = 0; return long(s).map((n) => (at += n & 1 ? -(n + 1) / 2 : n / 2)); };

/** Corners of a piece of the coast in the game's frame, and its faces, the bare rock first. `datum` is how far the game's zero lies above the survey's. */
function unpack(p: Piece, datum: number): { spots: Float32Array; faces: Uint32Array } {
  const c = steps(p.cols), r = steps(p.rows), h = steps(p.high), spots = new Float32Array(p.count * 3); let next = 0;
  for (let i = 0; i < p.count; i++) spots.set([p.x + (c[i] + 0.5) * p.cell, p.low + h[i] / 10 - datum, p.z + (r[i] + 0.5) * p.cell], i * 3);
  return { spots, faces: Uint32Array.from(long(p.faces), (back) => (back ? next - back : next++)) };
}

const AIR = new Color(0xa9bccb), hazy = (x: number, z: number): number => 0.17 * (1 - Math.exp(-Math.hypot(x, z) / 2600));
const picture = (name: string): Texture => { const t = new TextureLoader().load(`${import.meta.env.BASE_URL}assets/${name}.webp`); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; return t; };
/** Sea air is painted on already, so the game's own haze stays off. */
const plain = (map?: Texture): MeshStandardMaterial => { const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.96, fog: false, ...(map && { map }) }); m.userData.far = true; return m; };

/**
 * Cliffs or islands from the survey. Turf carries the survey's photograph. That hardly sees a cliff from above, so bare rock is drawn in flat
 * facets under a tile of joints and ledges, in the colour of its stone: white limestone in the lower part of the first mile, dark basalt over it and beyond.
 */
function coast(p: Piece & { paint?: string }, datum: number, turf?: string): Group {
  const { spots, faces } = unpack(p, datum), group = new Group(), bare = p.rock * 3, grass = new BufferGeometry(), tint = new Color();
  const rgb = new Float32Array(p.count * 3).fill(1), uv = new Float32Array(p.count * 2), five = p.paint ? new Uint16Array(bytes(p.paint).buffer) : undefined;
  for (let i = 0; i < p.count; i++) {
    uv.set([(spots[i * 3] - p.x) / (p.nx * p.cell), 1 - (spots[i * 3 + 2] - p.z) / (p.nz * p.cell)], i * 2); if (!five) continue;
    tint.setRGB((five[i] >> 10) / 31, ((five[i] >> 5) & 31) / 31, (five[i] & 31) / 31, 'srgb').multiplyScalar(Math.min(1.15, 0.4 / Math.max(tint.r, tint.g, tint.b, 0.01))); tint.r *= 1.2; tint.g *= 1.06; tint.b *= 0.8;
    tint.lerp(AIR, hazy(spots[i * 3], spots[i * 3 + 2])).toArray(rgb, i * 3);
  }
  grass.setAttribute('position', new BufferAttribute(spots, 3)); grass.setAttribute('color', new BufferAttribute(rgb, 3)); grass.setAttribute('uv', new BufferAttribute(uv, 2)); grass.setIndex(new BufferAttribute(faces.slice(bare), 1)); grass.computeVertexNormals();
  group.add(new Mesh(grass, plain(turf ? picture(turf) : undefined)));
  const pos = new Float32Array(bare * 3), paint = new Float32Array(bare * 3), tile = new Float32Array(bare * 2), pale = new Color(0xe9dec4), dark = new Color(0x796350), moss = new Color(0x8c8058), a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3(), edge = new Vector3();
  for (let f = 0; f < bare; f += 3) {
    [a, b, c].forEach((v, k) => v.fromArray(spots, faces[f + k] * 3)); n.copy(b).sub(a).cross(edge.copy(c).sub(a)).normalize();
    const x = (a.x + b.x + c.x) / 3, z = (a.z + b.z + c.z) / 3, y = (a.y + b.y + c.y) / 3 + datum, wave = Math.sin(x * 0.021 + z * 0.013) + 0.7 * Math.sin(x * 0.067 - z * 0.041) + 0.5 * Math.sin(x * 0.19 + z * 0.11);
    const white = turf ? Math.min(1, Math.max(0, (24 + 10 * wave - y) / 3)) * Math.min(1, Math.max(0, (2150 + 160 * wave - x) / 130)) : 0, chip = Math.sin(x * 12.9898 + z * 78.233 + y * 3.7) * 43758.5453, own = 0.88 + 0.2 * (chip - Math.floor(chip));
    const slope = turf ? Math.min(1, Math.max(0, (y - 34) / 9)) * Math.min(1, Math.max(0, (1750 - x) / 200)) : 0, scar = slope * Math.min(1, Math.max(0, (wave - 1.15) * 5)); // the hill over the beach is grown over, but for a few pale scars
    tint.copy(dark).lerp(pale, Math.max(white, scar)).multiplyScalar(own).lerp(moss, Math.max(0.8 * (slope - scar), Math.min(0.75, Math.max(0, (n.y - 0.46) / 0.22)) * (1 - 0.6 * white))); if (y < 1.6) tint.multiplyScalar(0.55); tint.lerp(AIR, hazy(x, z));
    [a, b, c].forEach((v, k) => { v.toArray(pos, (f + k) * 3); tint.toArray(paint, (f + k) * 3); tile.set([(Math.abs(n.x) > Math.abs(n.z) ? v.z : v.x) / 34, v.y / 30], (f + k) * 2); });
  }
  const rock = new BufferGeometry(); rock.setAttribute('position', new BufferAttribute(pos, 3)); rock.setAttribute('color', new BufferAttribute(paint, 3)); rock.setAttribute('uv', new BufferAttribute(tile, 2)); rock.computeVertexNormals();
  const map = picture('cliff'); map.wrapS = map.wrapT = RepeatWrapping; group.add(new Mesh(rock, plain(map))); return group;
}
/** Dunluce Castle on its stack, a mile and a half along the cliffs: broken walls, gables and two round towers, as far as they can be made out from the links. */
export function castle(kit: Kit, datum: number): void {
  const y = 36 - datum; // surveyed
  kit.at(2995, y - 1, -1005, Math.PI / 2); prism(kit, oblong(-22, 14, -9, -8), 0, 7, RUIN); prism(kit, oblong(-22, -21, -9, 12), 0, 8.5, RUIN); prism(kit, oblong(-12, 16, 11, 12), 0, 6, RUIN); prism(kit, oblong(4, 5, -8, 11), 0, 9.5, RUIN);
  for (const [x, z, h] of [[-21, 11, 11], [15, -8, 12.5]]) { const g = new CylinderGeometry(3.4, 3.7, h, 12); g.translate(x, h / 2, z); kit.add(g, RUIN); }
  for (const x of [-15, -6]) kit.within(x, 0, 0, Math.PI / 2, () => kit.faces([[[-4, 0, 0], [4, 0, 0], [4, 7, 0], [0, 11, 0], [-4, 7, 0]], [[-4, 7, 0], [0, 11, 0], [4, 7, 0], [4, 0, 0], [-4, 0, 0]]], RUIN));
}
