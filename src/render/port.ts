import type { Material } from 'three';

/**
 * The two renderers share the code that builds the scene, but not their shaders. Every material here that bends three's
 * GLSL also says what it is with `port`, and the WebGPU renderer looks up its own version of it in gpu/ports.ts.
 * Under WebGL this only leaves a note.
 */
export interface Port { name: string; data: Record<string, unknown> }
const PORTS = new WeakMap<Material, Port>();
let made = 0;

/** Which renderer the scene is being built for. Set before the first material is made. */
export const engine = { gpu: false };

export function port<M extends Material>(material: M, name: string, data: Record<string, unknown> = {}): M {
  PORTS.set(material, { name, data });
  // Built shaders are shared by key, and one with another material's textures in it would show the wrong picture.
  const own = material.customProgramCacheKey.bind(material), key = `${name}#${made++}`; material.customProgramCacheKey = () => (engine.gpu ? key : own());
  return material;
}
export const portOf = (material: Material): Port | undefined => PORTS.get(material);
