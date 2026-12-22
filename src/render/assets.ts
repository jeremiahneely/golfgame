import {
  BufferAttribute, BufferGeometry, LoadingManager, NoColorSpace, RepeatWrapping, SRGBColorSpace, Texture, TextureLoader,
} from 'three';
import { parseHole, type HoleAsset } from '../course/data';

interface Slice { offset: number; length: number }
interface PartMeta { count: number; position: Slice; normal: Slice; uv: Slice; ao: Slice; index: Slice; wide: boolean }
interface TreeMeta { id: string; kind: 'pine' | 'oak'; height: number; bark: PartMeta; leaves: PartMeta }
export interface TreeModel { id: string; kind: 'pine' | 'oak'; height: number; bark: BufferGeometry; leaves: BufferGeometry }

export interface Assets {
  hole: HoleAsset; trees: TreeModel[];
  tex: Record<'sky' | 'turf' | 'turfNormal' | 'sand' | 'sandNormal' | 'duff' | 'dry' | 'leafPine' | 'leafOak' | 'barkPine' | 'barkPineNormal' | 'barkOak' | 'barkOakNormal', Texture>;
}

const url = (name: string) => `./assets/${name}`;

export async function loadAssets(hole: string, sharpSky: boolean, progress: (f: number) => void): Promise<Assets> {
  let done = 0, total = 0;
  const track = <T>(p: Promise<T>): Promise<T> => { total++; return p.then((v) => { progress(++done / total); return v; }); };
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
  const loader = new TextureLoader(new LoadingManager());
  const texture = (name: string, srgb: boolean, repeat = true) => track(loader.loadAsync(url(name)).then((t) => {
    t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
    if (repeat) t.wrapS = t.wrapT = RepeatWrapping;
    t.anisotropy = 8;
    return t;
  }));
  const [json, bin, treeJson, treeBin, ...textures] = await Promise.all([
    track(get(`${hole}.json`).then((r) => r.json())), track(binary(hole)),
    track(get('trees.json').then((r) => r.json() as Promise<TreeMeta[]>)), track(binary('trees')),
    texture(sharpSky ? 'sky-hd.webp' : 'sky.webp', false, false), texture('turf.webp', false), texture('turf-normal.webp', false), texture('sand.webp', false),
    texture('sand-normal.webp', false), texture('duff.webp', false), texture('dry.webp', false),
    texture('leaf-pine.webp', true, false), texture('leaf-oak.webp', true, false), texture('bark-pine-color.webp', true),
    texture('bark-pine-normal.webp', false), texture('bark-oak-color.webp', true), texture('bark-oak-normal.webp', false),
  ]);
  const [sky, turf, turfNormal, sand, sandNormal, duff, dry, leafPine, leafOak, barkPine, barkPineNormal, barkOak, barkOakNormal] = textures;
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
    hole: parseHole(json, bin),
    trees: treeJson.map((t) => ({ id: t.id, kind: t.kind, height: t.height, bark: part(t.bark), leaves: part(t.leaves) })),
    tex: { sky, turf, turfNormal, sand, sandNormal, duff, dry, leafPine, leafOak, barkPine, barkPineNormal, barkOak, barkOakNormal },
  };
}
