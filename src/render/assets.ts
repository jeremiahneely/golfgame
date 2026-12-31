import {
  BufferAttribute, BufferGeometry, LoadingManager, NoColorSpace, RepeatWrapping, SRGBColorSpace, Texture, TextureLoader,
} from 'three';
import { needsBrush } from './scrub';
import { lightOf } from './sun';
import type { GolferAssets, GolferData } from '../actors/body';
import type { SoundFile } from '../game/audio';
import { parseCourse, type CourseAsset, type CourseData } from '../course/data';
import { unpackGround } from '../course/packing';
import { smoothstep } from '../course/shapes';
import { TREE_SPECS } from '../course/treeSpecs';

interface Slice { offset: number; length: number }
interface PartMeta { count: number; position: Slice; normal: Slice; uv: Slice; ao: Slice; index: Slice; wide: boolean }
export type TreeKind = 'pine' | 'oak' | 'locust';
interface TreeMeta { id: string; kind: TreeKind;
  /** For species with leaves of their own: a picture in public/assets, without .webp, a tint, and which bark it wears. */
  leaf?: string; tint?: [number, number, number]; trunk?: 'pine' | 'oak'; barkTint?: [number, number, number];
  /** A picture for the trunk in place of bark, as a cactus has. */
  skin?: string;
  height: number; bark: PartMeta; sprays: Slice; crown: [middle: number, radius: number, half: number, x?: number, z?: number] }
export interface TreeModel { id: string; kind: TreeKind; trunk: 'pine' | 'oak';
  /** Its own leaf picture; without one the picture for its kind is used. */
  leaf?: Texture; tint?: [number, number, number]; barkTint?: [number, number, number]; skin?: Texture;
  height: number; bark: BufferGeometry; leaves: BufferGeometry }

/** Everything the game needs whichever course is played. */
export interface Shared {
  golfer: GolferAssets;
  tex: Record<'sky' | 'mown' | 'mownNormal' | 'rough' | 'roughNormal' | 'sand' | 'sandNormal' | 'earth' | 'leafPine' | 'leafOak' | 'leafLocust' | 'barkPine' | 'barkPineNormal' | 'barkOak' | 'barkOakNormal' | 'plasterNormal' | 'woodGrain' | 'stoneNormal', Texture>;
}
/** `trees` lines up with TREE_SPECS; species this course does not use are left out. */
export interface Assets extends Shared { course: CourseAsset; trees: (TreeModel | undefined)[];
  /** Slope and shade of a rock face, seen whole and close to, for courses on a rocky coast. */
  rock?: { broad: Texture; close: Texture };
  /** Sprays and massed shoots of gorse: one sheet for the dunes, one with more flowers for the Scottish links, and one of plum and sumac for the prairie's thickets. */
  gorse?: Texture;
  /** Leaves and flowers of the desert's and the sea cliffs' brush. */
  brush?: Texture }

const url = (name: string) => `./assets/${name}`;

/** Unpacks 16-byte sprays into textured cards shaded as parts of one rounded crown. */
function foliage(bin: ArrayBuffer, t: TreeMeta): BufferGeometry {
  const n = t.sprays.length, v = new DataView(bin, t.sprays.offset, n * 16), [middle, radius, half, midX = 0, midZ = 0] = t.crown;
  const pos = new Float32Array(n * 12), nor = new Float32Array(n * 12), uv = new Float32Array(n * 8), ao = new Float32Array(n * 4), index = new Uint32Array(n * 6);
  for (let i = 0, o = 0; i < n; i++, o += 16) {
    const c = [0, 2, 4].map((k) => v.getInt16(o + k, true) / 1000), up = [6, 7, 8].map((k) => v.getInt8(o + k) / 127), side = [9, 10, 11].map((k) => v.getInt8(o + k) / 127);
    const size = v.getUint8(o + 12) / 100, cell = v.getUint8(o + 13), shade = v.getUint8(o + 14) / 255;
    for (let k = 0; k < 4; k++) {
      const x = k === 1 || k === 2 ? 0.5 : -0.5, y = k >= 2 ? 1 : 0, j = i * 4 + k;
      const p = [0, 1, 2].map((a) => c[a] + (side[a] * x + up[a] * (y - 0.4)) * size);
      pos.set(p, j * 3); ao[j] = Math.min(1, shade * (y ? 1.12 : 0.85));
      let nx = (p[0] - midX) / radius, ny = ((p[1] - middle) / half) * 0.75 + 0.4, nz = (p[2] - midZ) / radius; const l = Math.hypot(nx, ny, nz) || 1;
      // Each spray leans its own way, so neighbours never catch the light alike.
      nx = nx / l + up[0] * 0.6 + side[0] * x * 0.9; ny = ny / l + up[1] * 0.45 + side[1] * x * 0.6; nz = nz / l + up[2] * 0.6 + side[2] * x * 0.9; const m = Math.hypot(nx, ny, nz) || 1;
      nor.set([nx / m, ny / m, nz / m], j * 3);
      uv.set([((cell & 1) + 0.004 + (x + 0.5) * 0.992) / 2, 1 - ((cell >> 1) + 0.004 + (1 - y) * 0.992) / 2], j * 2);
    }
    index.set([0, 1, 2, 0, 2, 3].map((k) => i * 4 + k), i * 6);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('normal', new BufferAttribute(nor, 3)); g.setAttribute('uv', new BufferAttribute(uv, 2));
  g.setAttribute('ao', new BufferAttribute(ao, 1)); g.setIndex(new BufferAttribute(index, 1));
  return g;
}

/**
 * A copy of a tree with the foot of its crown, `from` metres up, raised to `to`. The trunk, `thick` metres in radius, stretches below and
 * squeezes above. Boughs that droop past the foot of the crown are gathered up to it, and sprays of leaves keep their own size.
 */
export function lifted(m: TreeModel, id: string, from: number, to: number, thick: number, keep = 1): TreeModel {
  const above = (y: number) => to + ((y - from) * (m.height - to)) / (m.height - from), stem = (y: number) => y <= 0 ? y : y < from ? (y * to) / from : above(y), bough = (y: number) => y < from ? to - (from - y) * 0.15 : above(y);
  const bark = m.bark.clone(), leaves = m.leaves.clone(), b = bark.getAttribute('position'), l = leaves.getAttribute('position');
  for (let i = 0; i < b.count; i++) { const y = b.getY(i); b.setY(i, stem(y) + (bough(y) - stem(y)) * smoothstep(1.5 * thick, 4 * thick, Math.hypot(b.getX(i), b.getZ(i)))); }
  for (let i = 0; i + 3 < l.count; i += 4) {
    const middle = (l.getY(i) + l.getY(i + 1) + l.getY(i + 2) + l.getY(i + 3)) / 4, by = bough(middle) - middle;
    for (let k = i; k < i + 4; k++) l.setY(k, l.getY(k) + by);
  }
  if (keep < 1 && leaves.index) {
    // Six corners draw one spray of leaves. Those kept are spread evenly over the crown.
    const all = leaves.index.array, some: number[] = []; for (let i = 0, n = 0; i + 5 < all.length; i += 6) if ((n += keep) >= 1) { n -= 1; for (let k = i; k < i + 6; k++) some.push(all[k]); }
    leaves.setIndex(some);
  }
  return { ...m, id, bark, leaves };
}

const get = async (name: string) => {
  const r = await fetch(url(name));
  if (!r.ok) throw new Error(`Could not load ${name} (${r.status})`);
  return r;
};
// Binary data travels as base64 text because the host refuses .bin files.
const binary = async (name: string): Promise<ArrayBuffer> => {
  const coded = (await (await get(`${name}.b64.txt`)).text()).trim();
  // Newer browsers do this themselves, many times faster and without a second copy.
  const own = (Uint8Array as { fromBase64?: (text: string) => Uint8Array<ArrayBuffer> }).fromBase64; if (own) return own.call(Uint8Array, coded).buffer;
  const text = atob(coded);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes.buffer;
};

/** Fetched while the game is already running; the first shot can go without it. */
export async function loadSounds(): Promise<SoundFile> {
  const [index, data] = await Promise.all([get('sounds.json').then((r) => r.json() as Promise<SoundFile['index']>), binary('sounds')]);
  return { index, data };
}

const GOLFER_TEXTURES = [['skin', 'skin', true], ['shoes', 'shoes', true], ['hair', 'hair', true], ['eyes', 'eyes', true], ['brows', 'brows', true], ['lashes', 'lashes', true], ['cloth', 'cloth', true], ['clothNormal', 'cloth-normal', false], ['folds', 'folds', false], ['knit', 'knit', false]] as const;

type Progress = (f: number) => void;
function tracker(progress: Progress): <T>(p: Promise<T>) => Promise<T> {
  let done = 0, total = 0;
  return (p) => { total++; return p.then((v) => { progress(++done / total); return v; }); };
}
type Load = (name: string, srgb: boolean, repeat?: boolean) => Promise<Texture>;
function textures(track: <T>(p: Promise<T>) => Promise<T>): Load {
  const loader = new TextureLoader(new LoadingManager()), sharp = matchMedia('(pointer: coarse)').matches ? 2 : 8;
  return (name, srgb, repeat = true) => track(loader.loadAsync(url(name)).then((t) => {
    t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
    if (repeat) t.wrapS = t.wrapT = RepeatWrapping;
    t.anisotropy = sharp;
    return t;
  }));
}

/** Three grey detail pictures in one texture, because a shader can only read sixteen. */
function pack(parts: Texture[], size = 1024): Texture {
  const out = document.createElement('canvas'); out.width = out.height = size;
  const g = out.getContext('2d', { willReadFrequently: true })!, all = new ImageData(size, size);
  parts.forEach((p, c) => {
    g.drawImage(p.image as CanvasImageSource, 0, 0, size, size); const d = g.getImageData(0, 0, size, size).data;
    for (let i = 0; i < d.length; i += 4) all.data[i + c] = (d[i] + d[i + 1] + d[i + 2]) / 3;
    p.dispose();
  });
  for (let i = 3; i < all.data.length; i += 4) all.data[i] = 255;
  g.putImageData(all, 0, 0);
  const t = new Texture(out); t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = 8; t.colorSpace = NoColorSpace; t.needsUpdate = true;
  return t;
}

export async function loadShared(large: boolean, progress: Progress): Promise<Shared> {
  // A phone's screen is too small to show the difference, so it takes the turf at half the size: less to fetch and to hold.
  const track = tracker(progress), texture = textures(track), turf = (name: string) => texture(`${name}${large ? '' : '-phone'}.webp`, false);
  const [golferData, golferBin, golferTex, ...list] = await Promise.all([
    track(get('golfer.json').then((r) => r.json() as Promise<GolferData>)), track(binary('golfer')), Promise.all(GOLFER_TEXTURES.map(([, file, srgb]) => texture(`golfer-${file}.webp`, srgb))),
    texture(large ? 'sky-hd.webp' : 'sky.webp', false, false), turf('mown'), turf('mown-normal'), turf('rough'), turf('rough-normal'), texture('sand.webp', false),
    texture('sand-normal.webp', false), texture('duff.webp', false), texture('dry.webp', false), texture('gravel.webp', false),
    texture('leaf-pine.webp', true, false), texture('leaf-oak.webp', true, false), texture('leaf-locust.webp', true, false), texture('bark-pine-color.webp', true),
    texture('bark-pine-normal.webp', false), texture('bark-oak-color.webp', true), texture('bark-oak-normal.webp', false),
    // Reuse the photographed clubhouse materials outside as well as inside.
    texture('room-plaster-normal.webp', false), texture('room-grain.webp', true), texture('stone-normal.webp', false),
  ]);
  const [sky, mown, mownNormal, rough, roughNormal, sand, sandNormal, duff, dry, gravel, leafPine, leafOak, leafLocust, barkPine, barkPineNormal, barkOak, barkOakNormal, plasterNormal, woodGrain, stoneNormal] = list;
  return {
    golfer: { data: golferData, bin: golferBin, tex: Object.fromEntries(GOLFER_TEXTURES.map(([name], i) => [name, golferTex[i]])) as GolferAssets['tex'] },
    tex: { sky, mown, mownNormal, rough, roughNormal, sand, sandNormal, earth: pack([duff, dry, gravel]), leafPine, leafOak, leafLocust, barkPine, barkPineNormal, barkOak, barkOakNormal, plasterNormal, woodGrain, stoneNormal },
  };
}

function part(bin: ArrayBuffer, m: PartMeta): BufferGeometry {
  const g = new BufferGeometry();
  const p = new Int16Array(bin, m.position.offset, m.position.length), metres = new Float32Array(p.length);
  for (let i = 0; i < p.length; i++) metres[i] = p[i] / 1000;
  g.setAttribute('position', new BufferAttribute(metres, 3));
  g.setAttribute('normal', new BufferAttribute(new Int8Array(bin, m.normal.offset, m.normal.length), 3, true));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(bin, m.uv.offset, m.uv.length), 2));
  g.setAttribute('ao', new BufferAttribute(new Uint8Array(bin, m.ao.offset, m.ao.length), 1, true));
  g.setIndex(new BufferAttribute(m.wide ? new Uint32Array(bin, m.index.offset, m.index.length) : new Uint16Array(bin, m.index.offset, m.index.length), 1));
  return g;
}

/** One course and the trees that grow on it. */
export async function loadCourse(id: string, progress: Progress): Promise<Pick<Assets, 'course' | 'trees' | 'rock' | 'gorse' | 'brush'> & { sky?: Texture }> {
  const track = tracker(progress), texture = textures(track), pictures = new Map<string, Promise<Texture>>();
  const picture = (name: string) => { let p = pictures.get(name); if (!p) pictures.set(name, p = texture(`${name}.webp`, true, false)); return p; };
  // The build packs the ground's heights (vite.config.ts); the dev server serves the files as they were fetched.
  const packed = import.meta.env.PROD;
  const [data, bin] = await Promise.all([track(get(`${id}.json`).then((r) => r.json() as Promise<CourseData>)), track(binary(packed ? `${id}.ground` : id))]);
  if (packed) unpackGround(data, bin);
  const sky = data.look?.balloons ? texture(lightOf(data).sky, false, false) : undefined;
  const rock = data.look?.shore ? { broad: texture('rock-broad.webp', false), close: texture('rock-close.webp', false) } : undefined;
  const land = data.look?.region, gorse = data.shrubs?.length && (land === 'dunes' || land === 'links' || land === 'prairie' || data.look?.gorse) ? texture(land === 'dunes' ? 'gorse.webp' : land === 'prairie' ? 'thicket-prairie.webp' : 'gorse-links.webp', true, false) : undefined;
  const brush = needsBrush(data.look) ? texture('brush-desert.webp', true, false) : undefined;
  const trees: (TreeModel | undefined)[] = TREE_SPECS.map(() => undefined);
  await Promise.all((data.treeSets ?? ['trees']).map(async (set) => {
    const [list, models] = await Promise.all([track(get(`${set}.json`).then((r) => r.json() as Promise<TreeMeta[]>)), track(binary(set))]);
    await Promise.all(list.map(async (t) => {
      const i = TREE_SPECS.findIndex((s) => s.id === t.id); if (i < 0) throw new Error(`No tree called ${t.id} in treeSpecs.ts`);
      trees[i] = { id: t.id, kind: t.kind, trunk: t.trunk ?? (t.kind === 'pine' ? 'pine' : 'oak'), leaf: t.leaf ? await picture(t.leaf) : undefined, tint: data.look?.leaf && t.tint ? t.tint.map((v, k) => v * data.look!.leaf![k]) as [number, number, number] : t.tint, barkTint: t.barkTint, skin: t.skin ? await picture(t.skin) : undefined, height: t.height, bark: part(models, t.bark), leaves: foliage(models, t) };
    }));
  }));
  TREE_SPECS.forEach((s, i) => {
    const own = TREE_SPECS.findIndex((o) => o.id === s.from), base = trees[own]; if (base) trees[i] = lifted(base, s.id, TREE_SPECS[own].canopyBottom, s.canopyBottom, s.trunkRadius, s.leaves);
  });
  return { course: parseCourse(data, bin), trees, sky: await sky, gorse: await gorse, brush: await brush, rock: rock && { broad: await rock.broad, close: await rock.close } };
}
