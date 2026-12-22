import {
  Bone, BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Matrix4, MeshPhysicalMaterial, MeshStandardMaterial, Skeleton, SkinnedMesh, Vector3, type Texture,
} from 'three';
import { smooth } from './smooth';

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
      if (['shirt', 'trousers', 'collar', 'cap', 'glove'].includes(p.name)) smooth(g);
      const m = new SkinnedMesh(g, material[p.name]);
      m.bind(skeleton, new Matrix4()); m.frustumCulled = false; m.name = p.name;
      this.group.add(m); this.meshes.push(m);
      if (['cap', 'hair', 'eyes', 'brows', 'lashes', 'collar'].includes(p.name)) this.headParts.push(m);
    }
  }
}

/**
 * Creases and seams, worked out from where each point sits on the standing body (metres, y up).
 * `...Height` is how far the cloth stands proud; `...Shade` darkens the bottoms of folds and the stitching.
 */
const CREASES = /* glsl */`
float hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float puff(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
// Ridges with soft crests, bent out of line by slower noise.
float ridge(vec3 p) { p += (puff(p * 0.45) - 0.5) * 1.6; float a = 1.0 - abs(puff(p) * 2.0 - 1.0), b = 1.0 - abs(puff(p * 2.1 + 9.0) * 2.0 - 1.0); return smoothstep(0.1, 1.05, a) * 0.72 + smoothstep(0.1, 1.05, b) * 0.28; }
float line(float d, float w) { return smoothstep(w, 0.0, abs(d)); }
float shirtFolds(vec3 p) {
  float side = abs(p.x) + (puff(p * vec3(5.0, 4.0, 5.0)) - 0.5) * 0.16, waist = smoothstep(1.26, 1.06, p.y), arm = smoothstep(0.19, 0.25, side);
  // Gathered across the waist, pulled from chest to shoulder, bunched in the sleeve.
  float low = ridge(vec3(p.x * 6.0, p.y * 17.0 + side * 9.0, p.z * 6.0)), pull = ridge(vec3(p.x * 7.0 + p.y * 6.0, p.y * 6.0 - side * 13.0, p.z * 7.0));
  return mix(low * waist + pull * 0.55 * (1.0 - waist), ridge(vec3(side * 14.0 - p.y * 9.0, p.y * 9.0, p.z * 9.0)) * 0.8, arm);
}
float shirtHeight(vec3 p) { float side = abs(p.x); return shirtFolds(p) * 0.0085 - 0.0011 * line(p.y - 1.05, 0.004) - 0.001 * line(side * 0.72 + (1.53 - p.y) * 0.7 - 0.2425, 0.003); }
float shirtShade(vec3 p) { return 0.72 + 0.4 * shirtFolds(p) - 0.12 * line(p.y - 1.05, 0.0025); }
float trousersFolds(vec3 p) {
  float leg = abs(p.x), knee = smoothstep(0.2, 0.0, abs(p.y - 0.56)), hem = smoothstep(0.32, 0.1, p.y), seat = smoothstep(0.75, 0.95, p.y);
  float down = ridge(vec3(p.x * 16.0, p.y * 3.2, p.z * 16.0)), across = ridge(vec3(p.x * 7.0, p.y * 21.0 + p.z * 13.0, p.z * 7.0));
  return mix(down * 0.55, across, clamp(knee * 0.8 + hem + seat * 0.65, 0.0, 1.0));
}
float trousersHeight(vec3 p) { return trousersFolds(p) * 0.0085 + 0.0012 * line(abs(p.x) - 0.112, 0.004) * step(0.02, p.z) * step(p.y, 0.86); }
float trousersShade(vec3 p) { return 0.76 + 0.32 * trousersFolds(p) - 0.14 * line(p.z - 0.018, 0.0016) * step(p.y, 1.0); }
float capSeam(vec3 p) { vec2 c = p.xz - vec2(0.0, 0.056); float a = atan(c.x, c.y) / 1.0471976; return line(fract(a + 0.5) - 0.5, 0.0022 / max(length(c), 0.012)) * step(length(c), 0.112) * step(1.752, p.y); }
float capHeight(vec3 p) { return -0.0009 * capSeam(p); }
float capShade(vec3 p) { return 1.0 - 0.22 * capSeam(p) - 0.12 * smoothstep(0.004, 0.0, abs(p.y - 1.75)); }`;

/** Fine cloth weave over the baked folds, plus the soft edge light that cotton has. */
function cloth(tex: GolferAssets['tex'], color: number, weave: number, sheen: number, folds = true, kind: 'shirt' | 'trousers' | 'cap' | 'plain' = 'plain'): MeshPhysicalMaterial {
  const m = new MeshPhysicalMaterial({
    color, map: folds ? tex.cloth : null, normalMap: folds ? tex.clothNormal : null, roughness: 0.88, side: DoubleSide,
    sheen, sheenRoughness: 0.55, sheenColor: new Color(color).lerp(new Color(0xffffff), 0.5),
  });
  m.onBeforeCompile = (s) => {
    s.uniforms.uKnit = { value: tex.knit };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vCloth; varying vec3 vRest;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvCloth = uv; vRest = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vCloth; varying vec3 vRest; uniform sampler2D uKnit;\n${CREASES}`)
      .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
vec2 knit = (texture2D(uKnit, vCloth * ${weave.toFixed(1)}).xy * 2.0 - 1.0) * smoothstep(5.0, 1.0, length(vViewPosition));
normal = normalize(normal + vec3(knit * 0.35, 0.0));
${kind === 'plain' ? '' : `float fold = ${kind}Height(vRest);
vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), rx = cross(py, normal), ry = cross(normal, px); float area = dot(px, rx);
vec3 slope = sign(area) * (dFdx(fold) * rx + dFdy(fold) * ry);
normal = normalize(abs(area) * normal - slope);`}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n${kind === 'plain' ? '' : `diffuseColor.rgb *= ${kind}Shade(vRest);`}`);
  };
  m.customProgramCacheKey = () => `cloth${weave}${folds}${kind}`;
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
    shirt: cloth(tex, 0xb23a34, 60, 0.12, true, 'shirt'),
    collar: cloth(tex, 0xa8342f, 24, 0.12, false),
    trousers: cloth(tex, 0xd3cab6, 130, 0.12, true, 'trousers'),
    cap: cloth(tex, 0xf1efe9, 20, 0.15, false, 'cap'),
  };
}
