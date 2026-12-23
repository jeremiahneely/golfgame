import type { Material } from 'three';
import { NodeMaterial, type WebGPURenderer } from 'three/webgpu';
import { portOf } from '../port';

/** Makes the WebGPU version of a material. `like` copies everything three can carry over by itself into a node material of the same kind. */
export type Maker = (material: Material, data: Record<string, never>, tools: { like(): NodeMaterial; time: { value: number } }) => NodeMaterial;
const MAKERS: Record<string, Maker> = {};
export const makers = (more: Record<string, Maker>): void => { Object.assign(MAKERS, more); };
export const ported = (): string[] => Object.keys(MAKERS);

/** Hands three the versions made here whenever it meets one of the shared scene's own materials. */
export function dress(renderer: WebGPURenderer, time: { value: number }): void {
  const library = (renderer as unknown as { library: { fromMaterial(m: Material): NodeMaterial | null } }).library, plain = library.fromMaterial.bind(library), warned = new Set<string>();
  library.fromMaterial = (m) => {
    if ((m as NodeMaterial).isNodeMaterial) return m as NodeMaterial;
    const p = portOf(m), make = p && MAKERS[p.name]; if (make) return make(m, p.data as Record<string, never>, { like: () => plain(m)!, time });
    const what = p?.name ?? m.type; if ((p || m.type === 'ShaderMaterial') && !warned.has(what)) { warned.add(what); console.warn(`No WebGPU version of the ${what} material`); }
    return plain(m) ?? hidden();
  };
}
function hidden(): NodeMaterial { const m = new NodeMaterial(); m.visible = false; return m; }
