/**
 * Hands a whole frame to the graphics card in one go. Three gives every pass a command buffer of its own and sends every changed number by itself: some twenty hand-overs and over a hundred
 * uploads a frame, whatever the picture's size. In Safari each goes to another process, and the card stops between two command buffers. Here the passes are written down as they come and
 * put into one command buffer at the end of the frame, and all the numbers go over as one piece that is then dealt out on the card.
 */
type Op = [name: string, args: unknown[]];
type Entry = { copy: { to: GPUBuffer; at: number; from: number; size: number } } | { kind: 'render' | 'compute'; what: object; ops: Op[] } | { direct: Op };
interface Written { log: Entry[]; reads: boolean }

const RENDER = ['setPipeline', 'setBindGroup', 'setVertexBuffer', 'setIndexBuffer', 'draw', 'drawIndexed', 'drawIndirect', 'drawIndexedIndirect', 'setViewport', 'setScissorRect', 'setStencilReference', 'setBlendConstant', 'beginOcclusionQuery', 'endOcclusionQuery', 'executeBundles', 'pushDebugGroup', 'popDebugGroup', 'insertDebugMarker'];
const COMPUTE = ['setPipeline', 'setBindGroup', 'dispatchWorkgroups', 'dispatchWorkgroupsIndirect', 'pushDebugGroup', 'popDebugGroup', 'insertDebugMarker'];
const DIRECT = ['copyBufferToBuffer', 'copyTextureToBuffer', 'copyBufferToTexture', 'copyTextureToTexture', 'clearBuffer', 'resolveQuerySet'];
/** GPUBufferUsage.MAP_READ, and COPY_SRC with COPY_DST. */
const MAP_READ = 1, STAGE = 4 | 8;
/** Anything larger than this, in bytes, goes by itself, as it would only be copied twice. */
const LARGE = 1 << 20;

const plain = (c: unknown): unknown => { if (!c || Array.isArray(c)) return (c as unknown[] | undefined)?.slice(); const { r, g, b, a } = c as GPUColorDict; return { r, g, b, a }; };
/** Three fills in one descriptor over and over, so it is copied as it stands. */
const copied = (d: GPURenderPassDescriptor): GPURenderPassDescriptor => ({
  ...d, colorAttachments: [...d.colorAttachments].map((a) => a && ({ ...a, clearValue: plain(a.clearValue) as GPUColor | undefined })), ...(d.depthStencilAttachment && { depthStencilAttachment: { ...d.depthStencilAttachment } }),
});

/** So are the two ends of a copy between pictures. Buffers stay themselves. */
const stood = (v: unknown): unknown => { const t = v as GPUTexelCopyTextureInfo & GPUExtent3DDict; return t?.texture ? { ...t, origin: t.origin && { ...(t.origin as GPUOrigin3DDict) } } : t?.depthOrArrayLayers !== undefined ? { ...t } : v; };

export class Bundle {
  private on = false; private log: Entry[] = []; private bytes = new Uint8Array(1 << 18); private used = 0; private stage: GPUBuffer | null = null;
  private readonly over: (() => void)[] = []; private readonly holds = new WeakMap<object, GPUBuffer[]>(); private readonly real: { encoder: GPUDevice['createCommandEncoder']; submit: GPUQueue['submit']; write: GPUQueue['writeBuffer'] };
  /** How often a frame was handed over, for the tests. */
  sent = 0;

  constructor(private readonly device: GPUDevice) {
    const d = device, q = d.queue, real = this.real = { encoder: d.createCommandEncoder.bind(d), submit: q.submit.bind(q), write: q.writeBuffer.bind(q) as GPUQueue['writeBuffer'] }, group = d.createBindGroup.bind(d);
    d.createCommandEncoder = (o) => (this.on ? this.encoder() : real.encoder(o));
    d.createBindGroup = (o) => { const g = group(o), list: GPUBuffer[] = []; for (const { resource: r } of o.entries) { const b = (r as GPUBufferBinding).buffer; if (b) list.push(b); } this.holds.set(g, list); return g; };
    q.submit = (list) => {
      for (const c of list) { const w = c as unknown as Written; if (!w.log) { this.flush(); real.submit([c]); continue; } this.log.push(...w.log); if (w.reads || !this.on) this.flush(); }
    };
    q.writeBuffer = ((to: GPUBuffer, at: number, data: ArrayBuffer | ArrayBufferView, from = 0, size?: number) => {
      const view = ArrayBuffer.isView(data) ? data : null, each = (view as unknown as { BYTES_PER_ELEMENT?: number } | null)?.BYTES_PER_ELEMENT ?? 1, start = (view?.byteOffset ?? 0) + from * each, long = size === undefined ? data.byteLength - from * each : size * each;
      if (!this.on || long > LARGE) { this.flush(); real.write(to, at, data as ArrayBuffer, from, size); return; } if (!long) return;
      if (this.used + long > this.bytes.length) { const more = new Uint8Array(Math.max(this.bytes.length * 2, this.used + long)); more.set(this.bytes.subarray(0, this.used)); this.bytes = more; }
      this.bytes.set(new Uint8Array(view ? view.buffer as ArrayBuffer : data as ArrayBuffer, start, long), this.used); this.log.push({ copy: { to, at, from: this.used, size: long } }); this.used += long;
    }) as GPUQueue['writeBuffer'];
    // Pictures go over at once, so whatever was to be drawn before them has to go first.
    for (const k of ['writeTexture', 'copyExternalImageToTexture', 'onSubmittedWorkDone'] as const) { const was = (q[k] as (...a: unknown[]) => unknown).bind(q); (q as unknown as Record<string, unknown>)[k] = (...a: unknown[]) => { this.flush(); return was(...a); }; }
  }

  /** Runs one frame. What is thrown away meanwhile goes only once the frame has been handed over. */
  frame(draw: () => void): void {
    if (this.on) { draw(); return; }
    const { over } = this, kinds = [GPUBuffer.prototype, GPUTexture.prototype] as { destroy(): undefined }[], were = kinds.map((k) => k.destroy);
    kinds.forEach((k, i) => { k.destroy = function () { over.push(() => were[i].call(this)); return undefined; }; }); this.on = true;
    try { draw(); } finally { this.on = false; kinds.forEach((k, i) => { k.destroy = were[i]; }); this.flush(); }
  }

  private encoder(): GPUCommandEncoder {
    const log: Entry[] = [], out: Written = { log, reads: false }, e: Record<string, unknown> = { finish: () => out };
    const pass = (kind: 'render' | 'compute', names: string[], what: object): unknown => {
      const ops: Op[] = [], p: Record<string, unknown> = { end: () => {} }; log.push({ kind, what, ops });
      for (const n of names) p[n] = (...a: unknown[]) => { ops.push([n, a.some(Array.isArray) ? a.map((v) => (Array.isArray(v) ? v.slice() : v)) : a]); }; return p;
    };
    e.beginRenderPass = (d: GPURenderPassDescriptor) => pass('render', RENDER, copied(d)); e.beginComputePass = (d?: object) => pass('compute', COMPUTE, { ...d });
    for (const n of DIRECT) e[n] = (...a: unknown[]) => { if (n === 'copyTextureToBuffer' || a.some((v) => ((v as GPUBuffer | null)?.usage ?? 0) & MAP_READ)) out.reads = true; log.push({ direct: [n, a.map(stood)] }); };
    return e as unknown as GPUCommandEncoder;
  }

  private flush(): void {
    // Taken off the list first: a frame that cannot be handed over is lost, and must not come back with the next one.
    const { log, used } = this; this.log = []; this.used = 0;
    try { if (log.length) this.send(log, used); } finally { if (!this.on) for (const f of this.over.splice(0)) f(); }
  }
  private send(log: Entry[], used: number): void {
    const { real, device } = this;
    const first: Entry[] = [], rest: Entry[] = [], touched = new Set<unknown>();
    // Numbers that no earlier pass of this frame reads go over together before the first of them.
    for (const e of log) {
      if ('copy' in e) { if (touched.has(e.copy.to)) rest.push(e); else first.push(e); continue; } rest.push(e);
      if ('direct' in e) { for (const v of e.direct[1]) touched.add(v); continue; }
      for (const [n, a] of e.ops) { if (n === 'setBindGroup') { for (const b of this.holds.get(a[1] as object) ?? []) touched.add(b); } else for (const v of a) if (v && typeof v === 'object') touched.add(v); }
    }
    if (used) {
      const size = Math.ceil(used / 4) * 4; if (!this.stage || this.stage.size < size) { this.stage?.destroy(); this.stage = device.createBuffer({ label: 'numbers of a frame', size: this.bytes.length, usage: STAGE }); }
      real.write(this.stage, 0, this.bytes as Uint8Array<ArrayBuffer>, 0, size);
    }
    const enc = real.encoder(), call = (o: unknown, [n, a]: Op): void => { (o as Record<string, (...v: unknown[]) => void>)[n](...a); };
    for (const e of [...first, ...rest]) {
      if ('copy' in e) enc.copyBufferToBuffer(this.stage!, e.copy.from, e.copy.to, e.copy.at, e.copy.size);
      else if ('direct' in e) call(enc, e.direct);
      else { const p = e.kind === 'render' ? enc.beginRenderPass(e.what as GPURenderPassDescriptor) : enc.beginComputePass(e.what); for (const o of e.ops) call(p, o); p.end(); }
    }
    real.submit([enc.finish()]); this.sent++;
  }
  dispose(): void { this.stage?.destroy(); this.stage = null; }
}
