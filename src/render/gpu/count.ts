import type { InstancedBufferGeometry } from 'three';
import { IndirectStorageBufferAttribute, type WebGPURenderer } from 'three/webgpu';

/**
 * Apple's browser engine, which every browser on an iPhone uses. Before Safari 27.3, drawing again and again with a count that the graphics card
 * wrote itself could hang it. There the count is read back and the draw is an ordinary one, a frame or two behind.
 */
const APPLE = typeof navigator !== 'undefined' && !!navigator.vendor?.startsWith('Apple');

/** How many of a shape the graphics card has planted, and so how many it draws. */
export class Count {
  readonly buffer: IndirectStorageBufferAttribute;
  constructor(private readonly shape: InstancedBufferGeometry, private readonly room: number) {
    this.buffer = new IndirectStorageBufferAttribute(new Uint32Array([shape.index!.count, 0, 0, 0, 0]), 5);
    if (APPLE) shape.instanceCount = 0; else shape.setIndirect(this.buffer);
  }
  /** Asks how many tufts were planted, once the frame is drawn. Those left over from the frame before stand where grass stood then, so a late answer shows only as a blade or two. */
  read(): void { if (APPLE) DUE.add(this); }
  take(n: number): void { this.shape.instanceCount = Math.min(this.room, n); }
}
const DUE = new Set<Count>(), SPARE = new WeakMap<GPUDevice, GPUBuffer[]>();
/** The most counts asked for at once. */
const MOST = 16;
/** Asks for every count that is due in one go, with a buffer that is used again: each question to the graphics card costs a browser far more than its four bytes. */
export function readCounts(r: WebGPURenderer): void {
  if (!DUE.size) return; const backend = r.backend as unknown as { device: GPUDevice; get(o: object): { buffer?: GPUBuffer } }, { device } = backend, all = [...DUE].map((c) => ({ c, from: backend.get(c.buffer).buffer })).filter((q) => q.from).slice(0, MOST); if (!all.length) return;
  let spare = SPARE.get(device); if (!spare) SPARE.set(device, spare = Array.from({ length: 3 }, () => device.createBuffer({ size: MOST * 4, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST })));
  // With three answers still on the way the question waits for the next frame.
  const to = spare.pop(); if (!to) return; DUE.clear(); const e = device.createCommandEncoder(); all.forEach(({ from }, i) => { e.copyBufferToBuffer(from!, 4, to, i * 4, 4); }); device.queue.submit([e.finish()]);
  const back = spare; to.mapAsync(GPUMapMode.READ).then(() => { const n = new Uint32Array(to.getMappedRange()); all.forEach(({ c }, i) => { c.take(n[i]); }); to.unmap(); back.push(to); }, () => {});
}
