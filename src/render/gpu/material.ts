import type { IUniform } from 'three';
import { MeshStandardNodeMaterial, PhysicalLightingModel } from 'three/webgpu';
import { type Node, dot, normalView, positionViewDirection, pow, reference, renderGroup, saturate, specularColor, specularColorBlended, specularF90 } from './tsl';

/** Reads a uniform that the shared scene code keeps, whatever it holds at the moment of drawing. */
export const live = (u: IUniform, type: string): Node => { const n = reference('value', type, u as object).setGroup(renderGroup); n.updateType = 'render'; return n; };

/** Light that comes through a thin leaf from behind, on top of three's own surface model. */
class LeafLight extends PhysicalLightingModel {
  constructor(private readonly through: Node) { super(); }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  direct(input: any, builder: any): void {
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
  setupSpecular(): void {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (super.setupSpecular as any)();
    if (this.specularNode) { specularColor.mulAssign(this.specularNode); specularColorBlended.mulAssign(this.specularNode); }
    if (this.edgeNode) specularF90.assign(this.edgeNode);
  }
  setupLightingModel(): PhysicalLightingModel { return this.throughNode ? new LeafLight(this.throughNode) : new PhysicalLightingModel(); }
}
