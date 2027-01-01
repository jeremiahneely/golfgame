import { beforeAll, describe, expect, it } from 'vitest';
import { Bundle } from '../src/render/gpu/bundle';

/** A graphics card that only writes down what it is asked for, in order. */
function card() {
  const did: string[] = [], pass = (kind: string) => new Proxy({}, { get: (_, n: string) => (...a: { name?: string }[]) => { did.push(`${kind}.${n}${a.length ? ` ${a.map((v) => v?.name ?? v).join(' ')}` : ''}`); } });
  const device = {
    createCommandEncoder: () => ({ copyTextureToTexture: (a: { texture: { name: string } }, b: { texture: { name: string } }, size: { width: number }) => { did.push(`picture ${a.texture.name} ${b.texture.name} ${size.width}`); }, beginRenderPass: (d: { name: string }) => { did.push(`begin ${d.name}`); return pass('draw'); }, beginComputePass: () => { did.push('begin sums'); return pass('sum'); }, copyBufferToBuffer: (_: unknown, from: number, to: { name: string }, at: number, size: number) => { did.push(`copy ${from} ${to.name} ${at} ${size}`); }, finish: () => ({}) }),
    createBindGroup: (o: { name: string }) => ({ name: o.name }), createBuffer: (o: { size: number }) => ({ size: o.size, destroy() {} }),
    queue: { submit: () => { did.push('submit'); }, writeBuffer: (b: { name?: string }, _at: number, _d: unknown, _from: number, size: number) => { did.push(`write ${b.name ?? 'stage'} ${size}`); }, writeTexture: () => { did.push('picture'); }, copyExternalImageToTexture: () => {}, onSubmittedWorkDone: () => Promise.resolve() },
  };
  return { did, device: device as unknown as GPUDevice };
}
const buffer = (name: string, usage = 8) => ({ name, usage }) as unknown as GPUBuffer, four = new Float32Array(4);
const view = (name: string) => ({ name, colorAttachments: [] }) as unknown as GPURenderPassDescriptor;

describe('a frame in one piece', () => {
  beforeAll(() => { Object.assign(globalThis, { GPUBuffer: class { destroy() {} }, GPUTexture: class { destroy() {} } }); });
  it('hands over every pass at once, with the numbers in front', () => {
    const { did, device } = card(), b = new Bundle(device), a = buffer('a'), c = buffer('c'), holds = (name: string, of: GPUBuffer) => device.createBindGroup({ name, entries: [{ resource: { buffer: of } }] } as unknown as GPUBindGroupDescriptor), ga = holds('ga', a), gc = holds('gc', c);
    b.frame(() => {
      const one = device.createCommandEncoder(), p = one.beginRenderPass(view('one')); device.queue.writeBuffer(a, 0, four); p.setBindGroup(0, ga); p.draw(3); p.end(); device.queue.submit([one.finish()]);
      const two = device.createCommandEncoder(), q = two.beginRenderPass(view('two')); device.queue.writeBuffer(c, 16, four, 1, 2); device.queue.writeBuffer(a, 0, four); q.setBindGroup(0, gc); q.draw(6); q.end(); device.queue.submit([two.finish()]);
    });
    expect(did).toEqual(['write stage 40', 'copy 0 a 0 16', 'copy 16 c 16 8', 'begin one', 'draw.setBindGroup 0 ga', 'draw.draw 3', 'draw.end', 'copy 24 a 0 16', 'begin two', 'draw.setBindGroup 0 gc', 'draw.draw 6', 'draw.end', 'submit']);
  });
  it('lets a pass inside another go first', () => {
    const { did, device } = card(), b = new Bundle(device);
    b.frame(() => { const out = device.createCommandEncoder(), p = out.beginRenderPass(view('scene')), shade = device.createCommandEncoder(); shade.beginRenderPass(view('shade')).end(); device.queue.submit([shade.finish()]); p.end(); device.queue.submit([out.finish()]); });
    expect(did.filter((d) => d.startsWith('begin'))).toEqual(['begin shade', 'begin scene']); expect(did.filter((d) => d === 'submit')).toHaveLength(1);
  });
  it('does not wait where an answer or a picture depends on it, or outside a frame', () => {
    const { did, device } = card(), b = new Bundle(device), ask = () => { const e = device.createCommandEncoder(); e.copyBufferToBuffer(buffer('a'), 0, buffer('answer', 1), 0, 4); device.queue.submit([e.finish()]); };
    b.frame(() => { ask(); did.push('asked'); const e = device.createCommandEncoder(); e.beginRenderPass(view('one')).end(); device.queue.submit([e.finish()]); device.queue.writeTexture({} as never, four, {}, [1, 1]); });
    expect(did).toEqual(['copy 0 answer 0 4', 'submit', 'asked', 'begin one', 'draw.end', 'submit', 'picture']);
    did.length = 0; device.queue.writeBuffer(buffer('a'), 0, four, 0, 4); expect(did).toEqual(['write a 4']);
  });
  it('remembers the ends of a copy, which three fills in over and over', () => {
    const { did, device } = card(), b = new Bundle(device), from = { texture: { name: 'a' } as unknown, origin: { x: 0 } }, to = { texture: { name: 'b' } as unknown, origin: { x: 0 } }, size = { width: 8, height: 8, depthOrArrayLayers: 1 };
    b.frame(() => { const e = device.createCommandEncoder(); e.copyTextureToTexture(from as never, to as never, size); from.texture = to.texture = null; size.width = 0; device.queue.submit([e.finish()]); });
    expect(did).toEqual(['picture a b 8', 'submit']);
  });
  it('throws nothing away before the frame that used it is gone', () => {
    const { did, device } = card(), b = new Bundle(device), P = (globalThis as unknown as { GPUBuffer: { prototype: { destroy(): void } } }).GPUBuffer.prototype; P.destroy = () => { did.push('destroy'); };
    b.frame(() => { const e = device.createCommandEncoder(); e.beginRenderPass(view('one')).end(); device.queue.submit([e.finish()]); P.destroy.call({}); });
    expect(did.slice(-2)).toEqual(['submit', 'destroy']);
  });
  it('forgets a frame that could not be handed over', () => {
    const { did, device } = card(), b = new Bundle(device), P = (globalThis as unknown as { GPUBuffer: { prototype: { destroy(): void } } }).GPUBuffer.prototype; P.destroy = () => { did.push('destroy'); };
    const draw = (name: string) => b.frame(() => { device.queue.writeBuffer(buffer('a'), 0, four); const e = device.createCommandEncoder(), p = e.beginRenderPass(view(name)); if (name === 'bad') (p as unknown as { draw(n: unknown): void }).draw({ get name() { throw new TypeError('bad pass'); } }); p.end(); device.queue.submit([e.finish()]); P.destroy.call({}); });
    for (let i = 0; i < 3; i++) expect(() => draw('bad')).toThrow('bad pass');
    expect(did.filter((d) => d === 'destroy')).toHaveLength(3); did.length = 0; draw('good');
    expect(did).toEqual(['write stage 16', 'copy 0 a 0 16', 'begin good', 'draw.end', 'submit', 'destroy']);
  });
});
