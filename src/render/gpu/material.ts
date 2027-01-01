import { Vector4, type IUniform, type Object3D } from 'three';
import { MeshStandardNodeMaterial, NodeMaterial, PhysicalLightingModel } from 'three/webgpu';
import { dryIn } from '../actorShadow';
import type { Air } from '../sun';
import { type Node, cameraPosition, diffuseColor, dot, exp, float, mix, normalWorld, positionWorld, roughness, vec3, vec4, wgslFn, normalView, positionViewDirection, pow, reference, renderGroup, saturate, specularColor, specularColorBlended, specularF90 } from './tsl';

/** Reads a uniform that the shared scene code keeps, whatever it holds at the moment of drawing. */
export const live = (u: IUniform, type: string): Node => { const n = reference('value', type, u as object).setGroup(renderGroup); n.updateType = 'render'; return n; };

/** What the weather leaves on the ground, and what it puts into the air. The course being shown sets them, and every shader reads them from here. */
const COVER = { value: new Vector4() }, HAZE = { value: new Vector4() }, THICK = { value: 1 };
export function outdoors(a: Air): void { COVER.value = a.cover.value; HAZE.value = a.haze.value; THICK.value = a.thick.value; }

/** Shares of snow, ice and water on a surface, and a pattern that breaks them up. The same as weatherOn in actorShadow.ts. */
const LIES: Node = wgslFn(/* wgsl */`
fn lies(cover: vec4f, world: vec3f, up: f32, swept: f32, turf: f32) -> vec4f {
  if (cover.x + cover.y + cover.z <= 0.0) { return vec4f(0.0); }
  let n = lieNoise(world.xz * 0.9) * 0.6 + lieNoise(world.xz * 3.7 + world.y * 2.0) * 0.4; let level = smoothstep(0.12, 0.75, up);
  return vec4f(cover.x * level * (1.0 - swept) * smoothstep(0.02, 0.42, n + 0.12), clamp(cover.y * level * turf * (0.45 + 0.65 * n) * (1.0 - swept * 0.35), 0.0, 0.68), cover.z * (0.35 + 0.65 * level), n);
}`, [wgslFn(/* wgsl */`
fn lieNoise(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f); let k = vec2f(0.1031, 0.103);
  let a = fract(i * k); let b = fract((i + 1.0) * k); let x = vec4f(a.x, b.x, a.x, b.x); let y = vec4f(a.y, a.y, b.y, b.y);
  let d = x * (y + 33.33) + y * (x + 33.33); let h = fract((x + d + y + d) * (x + d)); let v = mix(h.xy, h.zw, u.y); return mix(v.x, v.y, u.x);
}`)]);

/** Every lit material lies out in the weather, except on people and what they hold. */
type Lit = { sweptNode?: Node; turfNode?: Node; _lies?: Node; setupDiffuseColor(b: unknown): void; setupVariants(b: unknown): void };
{
  const p = MeshStandardNodeMaterial.prototype as unknown as Lit, { setupDiffuseColor: colour, setupVariants: finish } = p;
  p.setupDiffuseColor = function (b) {
    colour.call(this, b); this._lies = undefined; if (dryIn((b as { object: Object3D }).object)) return;
    const l = this._lies = LIES({ cover: live(COVER, 'vec4'), world: positionWorld, up: normalWorld.y, swept: this.sweptNode ?? float(0), turf: this.turfNode ?? float(0.22) }).toVar();
    const c = mix(diffuseColor.rgb.mul(l.z.mul(0.24).oneMinus()), vec3(0.5, 0.54, 0.51), l.y); diffuseColor.rgb.assign(mix(c, vec3(0.8, 0.84, 0.9).mul(l.w.mul(0.16).add(0.88)), l.x));
  };
  p.setupVariants = function (b) {
    finish.call(this, b); const l = this._lies; if (!l) return;
    roughness.assign(mix(mix(roughness, 0.42, l.z.mul(0.65)), 0.85, l.x)); specularF90.assign(mix(specularF90, 1, l.z.mul(0.5)));
  };
  // Distant scenery that carries its own air still goes under in fog, rain and snow.
  const q = NodeMaterial.prototype as unknown as { fog: boolean; userData: { far?: boolean }; setupOutput(b: unknown, o: Node): Node }, output = q.setupOutput;
  q.setupOutput = function (b, o) {
    if (this.fog || !this.userData.far) return output.call(this, b, o); const h = live(HAZE, 'vec4');
    return output.call(this, b, vec4(mix(o.rgb, h.rgb, exp(positionWorld.distance(cameraPosition).mul(-0.0003).mul(live(THICK, 'float'))).oneMinus().mul(h.a)), o.a));
  };
}

/** Light that comes through a thin leaf from behind, on top of three's own surface model. */
class LeafLight extends PhysicalLightingModel {
  constructor(private readonly through: Node, private readonly sun: Node) { super(); }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  direct(input: any, builder: any): void {
    if (this.sun) input = { ...input, lightColor: input.lightColor.mul(this.sun).toVar() };
    (super.direct as (a: unknown, b: unknown) => void)(input, builder);
    const { lightDirection, lightColor, reflectedLight } = input;
    // Mostly forward: a leaf between the eye and the sun glows. A little wraps round the edge of the crown.
    const ahead = pow(saturate(dot(positionViewDirection, lightDirection.negate())), 3).mul(0.75);
    const behind = saturate(dot(normalView, lightDirection).negate().add(0.35)).mul(0.42);
    reflectedLight.directDiffuse.addAssign(lightColor.mul(this.through).mul(ahead.add(behind)).mul(1 / Math.PI));
  }
}

/**
 * Three's standard material with two things plants and earth need: a weaker, tinted reflection, because a field of blades is no
 * smooth surface, and light that shines through.
 */
export class NaturalMaterial extends MeshStandardNodeMaterial {
  /** Share of an ordinary surface's reflection, head on and at a grazing angle. */
  specularNode: Node = null; edgeNode: Node = null;
  /** Colour of the light that passes through. */
  throughNode: Node = null;
  /** Share of the sun that reaches a spot past what the shadow maps know of. */
  sunNode: Node = null;
  /** On the ground: how far the crew has cleared a spot, and how much living turf there is for frost to settle on. */
  sweptNode?: Node; turfNode?: Node; declare _lies?: Node;
  setupSpecular(): void {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (super.setupSpecular as any)();
    if (this.specularNode) { specularColor.mulAssign(this.specularNode); specularColorBlended.mulAssign(this.specularNode); }
    if (this.edgeNode) specularF90.assign(this.edgeNode);
  }
  setupLightingModel(): PhysicalLightingModel { return this.throughNode ? new LeafLight(this._lies ? this.throughNode.mul(this._lies.x.add(this._lies.y).oneMinus().max(0)) : this.throughNode, this.sunNode) : new PhysicalLightingModel(); }
}
