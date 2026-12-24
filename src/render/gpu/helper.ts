/** One of the background helpers of crew.ts: builds the shaders it is sent on a graphics device of its own, and says when each is done. */
export interface Job { n: number; plan: string }
/** How long the shader took, in milliseconds, or what went wrong. */
export interface Answer { n: number; took: number; wrong?: string }
export interface Plan { layouts: GPUBindGroupLayoutDescriptor[]; vertex: Stage; fragment?: Stage; rest: object }
export interface Stage { code: string; rest: object }

const port = self as unknown as { onmessage: (e: { data: { features: string[] } | Job | 'end' }) => void; postMessage(m: Answer): void; close(): void };
let device: Promise<GPUDevice> | null = null, last: Promise<void> = Promise.resolve();
const modules = new Map<string, GPUShaderModule>();

async function open(features: string[]): Promise<GPUDevice> {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' }); if (!adapter) throw new Error('no graphics device');
  return adapter.requestDevice({ requiredFeatures: features as GPUFeatureName[] });
}
async function build(d: GPUDevice, { layouts, vertex, fragment, rest }: Plan): Promise<void> {
  const stage = ({ code, rest }: Stage) => { let module = modules.get(code); if (!module) modules.set(code, module = d.createShaderModule({ code })); return { ...rest, module }; };
  const layout = d.createPipelineLayout({ bindGroupLayouts: layouts.map((l) => d.createBindGroupLayout(l)) });
  await d.createRenderPipelineAsync({ ...rest, layout, vertex: stage(vertex), ...(fragment && { fragment: stage(fragment) as GPUFragmentState }) });
}

port.onmessage = ({ data }) => {
  if (data === 'end') { void device?.then((d) => d.destroy(), () => {}); port.close(); return; }
  if ('features' in data) { device = open(data.features); device.catch(() => {}); return; }
  // One after another, which is how the browser does it anyway, so that each can be timed.
  const { n, plan } = data;
  last = last.then(async () => {
    try { const d = await device!, from = performance.now(); await build(d, JSON.parse(plan) as Plan); port.postMessage({ n, took: performance.now() - from }); }
    catch (e) { port.postMessage({ n, took: 0, wrong: e instanceof Error ? e.message : String(e) }); }
  });
};
