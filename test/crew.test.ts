import { afterEach, describe, expect, it, vi } from 'vitest';
import { Crew } from '../src/render/gpu/crew';

/** A stand-in graphics device that counts what it builds itself, each taking `slow` milliseconds. */
function device(slow = 0) {
  const built: string[] = [];
  const d = {
    features: new Set<string>(), built, createShaderModule: ({ code }: { code: string }) => ({ code }), createBindGroupLayout: () => ({}), createPipelineLayout: () => ({}),
    createRenderPipelineAsync: async (p: { vertex: { module: { code: string } } }) => { built.push(p.vertex.module.code); await new Promise((r) => setTimeout(r, slow)); return {}; },
  };
  return d as unknown as GPUDevice & { built: string[] };
}
/** A helper that answers with `took`, or not at all. */
const helpers = (answer: object | null) => { const sent: number[] = []; vi.stubGlobal('Worker', class { onmessage: ((e: object) => void) | null = null; onerror = null; postMessage(m: { n?: number }) { if (m.n === undefined) return; sent.push(m.n); if (answer) queueMicrotask(() => this.onmessage?.({ data: { n: m.n, ...answer } })); } }); return sent; };
const ask = (d: GPUDevice, code: string) => {
  const layout = d.createPipelineLayout({ bindGroupLayouts: [d.createBindGroupLayout({ entries: [] })] }), p = { layout, vertex: { module: d.createShaderModule({ code }) } }, made = d.createRenderPipelineAsync(p);
  // Three empties its descriptor straight after the call.
  Object.assign(p, { layout: null, vertex: null }); return made;
};
const some = (d: GPUDevice, n: number) => Promise.all(Array.from({ length: n }, (_, i) => ask(d, `shader ${i}`)));

describe('the shader helpers', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
  it('build each shader once, and the real device builds it after them', async () => {
    const sent = helpers({ took: 900 }), d = device(), crew = new Crew(d, 4, false); await some(d, 10); await some(d, 10);
    expect(sent).toHaveLength(10); expect(d.built).toHaveLength(20); expect(crew.working).toBe(true);
  });
  it('go home when they bring nothing', async () => {
    helpers({ took: 160 }); const d = device(1000), crew = new Crew(d, 4, false); vi.useFakeTimers(); for (let i = 0; i < 7; i++) { const one = ask(d, `s${i}`); await vi.advanceTimersByTimeAsync(1100); await one; }
    expect(crew.working).toBe(false); expect(crew.report()).toContain('no faster'); expect(d.built).toHaveLength(7);
  });
  it('leave the work to the real device when one fails, goes quiet or cannot start', async () => {
    helpers({ took: 0, wrong: 'no graphics device' }); const a = device(), first = new Crew(a, 4, false); await some(a, 5); expect(a.built).toHaveLength(5); expect(first.working).toBe(false);
    helpers(null); vi.useFakeTimers(); const b = device(), second = new Crew(b, 4, false), all = some(b, 5); await vi.advanceTimersByTimeAsync(15100); await all; expect(b.built).toHaveLength(5); expect(second.report()).toContain('quiet');
    vi.useRealTimers(); vi.stubGlobal('Worker', undefined); const c = device(), third = new Crew(c, 4, false); await some(c, 5); expect(c.built).toHaveLength(5); expect(third.working).toBe(false);
  });
});
