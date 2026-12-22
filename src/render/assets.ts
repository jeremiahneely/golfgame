import {
  BufferAttribute, BufferGeometry, LoadingManager, NoColorSpace, RepeatWrapping, SRGBColorSpace, Texture, TextureLoader,
} from 'three';
import type { GolferAssets, GolferData } from '../actors/body';
import type { SoundFile } from '../game/audio';
import { parseCourse, type CourseAsset } from '../course/data';

interface Slice { offset: number; length: number }
interface PartMeta { count: number; position: Slice; normal: Slice; uv: Slice; ao: Slice; index: Slice; wide: boolean }
export type TreeKind = 'pine' | 'oak' | 'locust';
interface TreeMeta { id: string; kind: TreeKind; height: number; bark: PartMeta; sprays: Slice; crown: [middle: number, radius: number, half: number] }
export interface TreeModel { id: string; kind: TreeKind; height: number; bark: BufferGeometry; leaves: BufferGeometry }

export interface Assets {
  course: CourseAsset; trees: TreeModel[]; golfer: GolferAssets;
  tex: Record<'sky' | 'mown' | 'mownNormal' | 'rough' | 'roughNormal' | 'sand' | 'sandNormal' | 'duff' | 'dry' | 'leafPine' | 'leafOak' | 'leafLocust' | 'barkPine' | 'barkPineNormal' | 'barkOak' | 'barkOakNormal', Texture>;
}

const url = (name: string) => `./assets/${name}`;

/** Unpacks 16-byte sprays into textured cards shaded as parts of one rounded crown. */
function foliage(bin: ArrayBuffer, t: TreeMeta): BufferGeometry {
  const n = t.sprays.length, v = new DataView(bin, t.sprays.offset, n * 16), [middle, radius, half] = t.crown;
  const pos = new Float32Array(n * 12), nor = new Float32Array(n * 12), uv = new Float32Array(n * 8), ao = new Float32Array(n * 4), index = new Uint32Array(n * 6);
  for (let i = 0, o = 0; i < n; i++, o += 16) {
    const c = [0, 2, 4].map((k) => v.getInt16(o + k, true) / 1000), up = [6, 7, 8].map((k) => v.getInt8(o + k) / 127), side = [9, 10, 11].map((k) => v.getInt8(o + k) / 127);
    const size = v.getUint8(o + 12) / 100, cell = v.getUint8(o + 13), shade = v.getUint8(o + 14) / 255;
    for (let k = 0; k < 4; k++) {
      const x = k === 1 || k === 2 ? 0.5 : -0.5, y = k >= 2 ? 1 : 0, j = i * 4 + k;
      const p = [0, 1, 2].map((a) => c[a] + (side[a] * x + up[a] * (y - 0.4)) * size);
      pos.set(p, j * 3); ao[j] = Math.min(1, shade * (y ? 1.12 : 0.85));
      let nx = p[0] / radius, ny = ((p[1] - middle) / half) * 0.75 + 0.4, nz = p[2] / radius; const l = Math.hypot(nx, ny, nz) || 1;
      nx = nx / l + up[0] * 0.35 + side[0] * x * 0.5; ny = ny / l + up[1] * 0.2; nz = nz / l + up[2] * 0.35 + side[2] * x * 0.5; const m = Math.hypot(nx, ny, nz) || 1;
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

const get = async (name: string) => {
  const r = await fetch(url(name));
  if (!r.ok) throw new Error(`Could not load ${name} (${r.status})`);
  return r;
};
// Binary data travels as base64 text because the host refuses .bin files.
const binary = async (name: string): Promise<ArrayBuffer> => {
  const text = atob((await (await get(`${name}.b64.txt`)).text()).trim());
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes.buffer;
};

/** Fetched while the game is already running; the first shot can go without it. */
export async function loadSounds(): Promise<SoundFile> {
  const [index, data] = await Promise.all([get('sounds.json').then((r) => r.json() as Promise<SoundFile['index']>), binary('sounds')]);
  return { index, data };
}

const GOLFER_TEXTURES = [['skin', 'skin', true], ['shoes', 'shoes', true], ['hair', 'hair', true], ['eyes', 'eyes', true], ['brows', 'brows', true], ['lashes', 'lashes', true], ['cloth', 'cloth', true], ['clothNormal', 'cloth-normal', false], ['knit', 'knit', false]] as const;

export async function loadAssets(course: string, sharpSky: boolean, progress: (f: number) => void): Promise<Assets> {
  let done = 0, total = 0;
  const track = <T>(p: Promise<T>): Promise<T> => { total++; return p.then((v) => { progress(++done / total); return v; }); };
  const loader = new TextureLoader(new LoadingManager());
  const texture = (name: string, srgb: boolean, repeat = true) => track(loader.loadAsync(url(name)).then((t) => {
    t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
    if (repeat) t.wrapS = t.wrapT = RepeatWrapping;
    t.anisotropy = 8;
    return t;
  }));
  const [json, bin, treeJson, treeBin, golferData, golferBin, golferTex, ...textures] = await Promise.all([
    track(get(`${course}.json`).then((r) => r.json())), track(binary(course)),
    track(get('trees.json').then((r) => r.json() as Promise<TreeMeta[]>)), track(binary('trees')),
    track(get('golfer.json').then((r) => r.json() as Promise<GolferData>)), track(binary('golfer')), Promise.all(GOLFER_TEXTURES.map(([, file, srgb]) => texture(`golfer-${file}.webp`, srgb))),
    texture(sharpSky ? 'sky-hd.webp' : 'sky.webp', false, false), texture('mown.webp', false), texture('mown-normal.webp', false), texture('rough.webp', false), texture('rough-normal.webp', false), texture('sand.webp', false),
    texture('sand-normal.webp', false), texture('duff.webp', false), texture('dry.webp', false),
    texture('leaf-pine.webp', true, false), texture('leaf-oak.webp', true, false), texture('leaf-locust.webp', true, false), texture('bark-pine-color.webp', true),
    texture('bark-pine-normal.webp', false), texture('bark-oak-color.webp', true), texture('bark-oak-normal.webp', false),
  ]);
  const [sky, mown, mownNormal, rough, roughNormal, sand, sandNormal, duff, dry, leafPine, leafOak, leafLocust, barkPine, barkPineNormal, barkOak, barkOakNormal] = textures;
  const part = (m: PartMeta): BufferGeometry => {
    const g = new BufferGeometry();
    const p = new Int16Array(treeBin, m.position.offset, m.position.length), metres = new Float32Array(p.length);
    for (let i = 0; i < p.length; i++) metres[i] = p[i] / 1000;
    g.setAttribute('position', new BufferAttribute(metres, 3));
    g.setAttribute('normal', new BufferAttribute(new Int8Array(treeBin, m.normal.offset, m.normal.length), 3, true));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(treeBin, m.uv.offset, m.uv.length), 2));
    g.setAttribute('ao', new BufferAttribute(new Uint8Array(treeBin, m.ao.offset, m.ao.length), 1, true));
    g.setIndex(new BufferAttribute(m.wide ? new Uint32Array(treeBin, m.index.offset, m.index.length) : new Uint16Array(treeBin, m.index.offset, m.index.length), 1));
    return g;
  };
  return {
    course: parseCourse(json, bin),
    trees: treeJson.map((t) => ({ id: t.id, kind: t.kind, height: t.height, bark: part(t.bark), leaves: foliage(treeBin, t) })),
    golfer: { data: golferData, bin: golferBin, tex: Object.fromEntries(GOLFER_TEXTURES.map(([name], i) => [name, golferTex[i]])) as GolferAssets['tex'] },
    tex: { sky, mown, mownNormal, rough, roughNormal, sand, sandNormal, duff, dry, leafPine, leafOak, leafLocust, barkPine, barkPineNormal, barkOak, barkOakNormal },
  };
}
