import {
  Bone, BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Matrix4, MeshPhysicalMaterial, MeshStandardMaterial, Skeleton, SkinnedMesh, Vector3, type Texture,
} from 'three';

type Slice = [offset: number, length: number];
interface PartData { name: string; position: Slice; normal: Slice; uv: Slice; bone: Slice; weight: Slice; index: Slice }
export interface GolferData {
  bones: [name: string, parent: number, hx: number, hy: number, hz: number, tx: number, ty: number, tz: number][];
  parts: PartData[];
}
export interface GolferAssets {
  data: GolferData; bin: ArrayBuffer;
  tex: Record<'skin' | 'shoes' | 'hair' | 'eyes' | 'brows' | 'lashes' | 'cloth' | 'clothNormal' | 'knit', Texture>;
}

/**
 * The golfer's skinned body. It faces +z with its left hand toward +x, feet on y = 0.
 * Bones carry no rest rotation, so a bone's rotation is simply how far it has turned from the standing pose.
 */
export class Body {
  readonly group = new Group();
  readonly bones: Record<string, Bone> = {};
  readonly rest: Record<string, { head: Vector3; tail: Vector3 }> = {};
  readonly meshes: SkinnedMesh[] = [];
  /** Hidden when the camera sits inside the head. */
  readonly headParts: SkinnedMesh[] = [];

  constructor(assets: GolferAssets) {
    const { data, bin } = assets, list: Bone[] = [];
    data.bones.forEach(([name, parent, hx, hy, hz, tx, ty, tz], i) => {
      const b = new Bone(); b.name = name;
      this.rest[name] = { head: new Vector3(hx, hy, hz), tail: new Vector3(tx, ty, tz) };
      const p = parent >= 0 ? data.bones[parent] : null;
      b.position.set(hx - (p ? p[2] : 0), hy - (p ? p[3] : 0), hz - (p ? p[4] : 0));
      if (p) list[parent].add(b); else this.group.add(b);
      list[i] = b; this.bones[name] = b;
    });
    const inverses = data.bones.map((b) => new Matrix4().makeTranslation(-b[2], -b[3], -b[4]));
    const skeleton = new Skeleton(list, inverses);
    const material = materials(assets);
    for (const p of data.parts) {
      const g = new BufferGeometry(), raw = new Int16Array(bin, p.position[0], p.position[1]), pos = new Float32Array(raw.length);
      for (let i = 0; i < raw.length; i++) pos[i] = raw[i] / 16000;
      g.setAttribute('position', new BufferAttribute(pos, 3));
      g.setAttribute('normal', new BufferAttribute(new Int8Array(bin, p.normal[0], p.normal[1]), 3, true));
      g.setAttribute('uv', new BufferAttribute(new Float32Array(bin, p.uv[0], p.uv[1]), 2));
      g.setAttribute('skinIndex', new BufferAttribute(new Uint8Array(bin, p.bone[0], p.bone[1]), 4));
      g.setAttribute('skinWeight', new BufferAttribute(new Uint8Array(bin, p.weight[0], p.weight[1]), 4, true));
      g.setIndex(new BufferAttribute(new Uint16Array(bin, p.index[0], p.index[1]), 1));
      const m = new SkinnedMesh(g, material[p.name]);
      m.bind(skeleton, new Matrix4()); m.frustumCulled = false; m.name = p.name;
      this.group.add(m); this.meshes.push(m);
      if (['cap', 'hair', 'eyes', 'brows', 'lashes', 'collar'].includes(p.name)) this.headParts.push(m);
    }
  }
}

/** Fine cloth weave over the baked folds, plus the soft edge light that cotton has. */
function cloth(tex: GolferAssets['tex'], color: number, weave: number, sheen: number, folds = true): MeshPhysicalMaterial {
  const m = new MeshPhysicalMaterial({
    color, map: folds ? tex.cloth : null, normalMap: folds ? tex.clothNormal : null, roughness: 0.88, side: DoubleSide,
    sheen, sheenRoughness: 0.55, sheenColor: new Color(color).lerp(new Color(0xffffff), 0.5),
  });
  m.onBeforeCompile = (s) => {
    s.uniforms.uKnit = { value: tex.knit };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vCloth;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvCloth = uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vCloth; uniform sampler2D uKnit;')
      .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
vec2 knit = (texture2D(uKnit, vCloth * ${weave.toFixed(1)}).xy * 2.0 - 1.0) * smoothstep(5.0, 1.0, length(vViewPosition));
normal = normalize(normal + vec3(knit * 0.35, 0.0));`);
  };
  m.customProgramCacheKey = () => `cloth${weave}${folds}`;
  return m;
}

function materials({ tex }: GolferAssets): Record<string, MeshStandardMaterial> {
  const skin = new MeshPhysicalMaterial({ map: tex.skin, roughness: 0.52, color: 0xf0dccf, sheen: 0.25, sheenRoughness: 0.5, sheenColor: new Color(0.9, 0.35, 0.22) });
  return {
    skin,
    glove: new MeshStandardMaterial({ color: 0xe9e8e4, roughness: 0.7 }),
    shoes: new MeshStandardMaterial({ map: tex.shoes, color: 0xffffff, roughness: 0.5 }),
    eyes: new MeshStandardMaterial({ map: tex.eyes, roughness: 0.12, transparent: false }),
    brows: new MeshStandardMaterial({ map: tex.brows, color: 0x8a6a52, transparent: true, depthWrite: false, roughness: 0.9 }),
    lashes: new MeshStandardMaterial({ map: tex.lashes, transparent: true, depthWrite: false, roughness: 0.9, side: DoubleSide }),
    hair: new MeshStandardMaterial({ map: tex.hair, alphaTest: 0.35, alphaToCoverage: true, roughness: 0.62, side: DoubleSide, color: 0xb9a596 }),
    shirt: cloth(tex, 0x1f3f63, 60, 0.35),
    collar: cloth(tex, 0x1f3f63, 24, 0.35, false),
    trousers: cloth(tex, 0xc9bda4, 130, 0.12),
    cap: cloth(tex, 0xf1efe9, 20, 0.15, false),
  };
}
