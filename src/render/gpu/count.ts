import type { InstancedBufferGeometry } from 'three';
import { IndirectStorageBufferAttribute, type WebGPURenderer } from 'three/webgpu';

/**
 * Apple's browser engine, which every browser on an iPhone uses. Before Safari 27.3, drawing again and again with a count that the graphics card
 * wrote itself could hang it. There the count is read back and the draw is an ordinary one, a frame or two behind.
 */
const APPLE = typeof navigator !== 'undefined' && !!navigator.vendor?.startsWith('Apple');

/** How many of a shape the graphics card has planted, and so how many it draws. */
export class Count {
  readonly buffer: IndirectStorageBufferAttribute; private asking = false; private again = false;
  constructor(private readonly shape: InstancedBufferGeometry, private readonly room: number) {
    this.buffer = new IndirectStorageBufferAttribute(new Uint32Array([shape.index!.count, 0, 0, 0, 0]), 5);
    if (APPLE) shape.instanceCount = 0; else shape.setIndirect(this.buffer);
  }
  /** Asks how many tufts were planted. Those left over from the frame before stand where grass stood then, so a late answer shows only as a blade or two. */
  read(r: WebGPURenderer): void {
    if (!APPLE) return; if (this.asking) { this.again = true; return; }
    this.asking = true; this.again = false;
    r.getArrayBufferAsync(this.buffer).then((b) => { this.shape.instanceCount = Math.min(this.room, new Uint32Array(b as ArrayBuffer)[1]); }, () => {}).finally(() => { this.asking = false; if (this.again) this.read(r); });
  }
}
