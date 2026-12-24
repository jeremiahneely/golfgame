/**
 * For `?bench` only: finds out what makes a shader slow to build on the device in hand. It keeps two of the shaders the course needed, a plain lit thing and a golfer's
 * clothes, and builds them again with parts left out. Every try is changed by a hair, because a phone keeps what it has built before and would answer at once.
 */
export interface Probe { run(step: (line: string) => void, helped?: boolean): Promise<void> }
interface Kept { made: GPURenderPipelineDescriptor; vertex: string; fragment: string }

const salt = (): string => (1e-9 + Math.random() * 1e-7).toExponential(8);
/** A main function that does next to nothing, in place of the real one. */
const hollow = (code: string): string => { const at = code.indexOf('{', code.indexOf('OutputStruct', code.indexOf('fn main('))); return `${code.slice(0, at)}{ output.color = vec4<f32>( ${salt()} ); return output; }`; };
const unshadowed = (code: string): string => code.replace(/textureSampleCompare\( [^()]* \)/g, '0.5');
const cloudless = (code: string): string => code.replace(/(fn cloudNoise\s*\([^)]*\)\s*->\s*\w+(?:<f32>)?\s*\{)/, '$1 return p.x; } fn cloudUnused(p: vec2f) -> f32 {');

/** Three clears its lists out after use, so they are copied, two levels down. */
export const copy = <T extends object>(from: T, deep = true): T => Object.fromEntries(Object.entries(from).map(([k, v]) => [k, Array.isArray(v) ? v.map((o) => (o && typeof o === 'object' ? { ...o } : o)) : deep && v && typeof v === 'object' && !Object.prototype.toString.call(v).startsWith('[object GPU') ? copy(v as object, false) : v])) as T;

/** Starts keeping what the device is asked to build. */
export function watch(device: GPUDevice): Probe {
  const codes = new WeakMap<GPUShaderModule, string>(), kept: Record<'thing' | 'clothes', Kept | null> = { thing: null, clothes: null }, module = device.createShaderModule.bind(device), pipeline = device.createRenderPipelineAsync.bind(device);
  device.createShaderModule = (d) => { const m = module(d); codes.set(m, d.code); return m; };
  device.createRenderPipelineAsync = (made) => {
    const vertex = codes.get(made.vertex.module) ?? '', fragment = made.fragment ? codes.get(made.fragment.module) ?? '' : '';
    if (fragment.includes('textureSampleCompare') && fragment.includes('output.color = ')) { const kind = vertex.includes('skinIndex') ? 'clothes' : 'thing', best = kept[kind]; if (kind === 'clothes' ? !best && fragment.includes('shirtFolds') : !best || fragment.length < best.fragment.length) kept[kind] = { made: copy(made), vertex, fragment }; }
    return pipeline(made);
  };
  const descriptor = (k: Kept, change: (code: string) => string, make = module): GPURenderPipelineDescriptor => {
    const vertex = k.vertex.replace(/varyings\.builtinClipSpace = /, `$&vec4<f32>( ${salt()} ) + `), fragment = change(k.fragment).replace(/output\.color = /, `$&vec4<f32>( ${salt()} ) + `);
    return { ...k.made, vertex: { ...k.made.vertex, module: make({ code: vertex }) }, fragment: { ...k.made.fragment!, module: make({ code: fragment }) } };
  };
  const timed = async (work: () => Promise<unknown>): Promise<string> => { const from = performance.now(); await work(); return `${Math.round(performance.now() - from)} ms`; };
  return {
    async run(step, helped) {
      const same = (c: string) => c, build = (k: Kept, change = same) => pipeline(descriptor(k, change));
      for (const [name, k] of [['a lit thing', kept.thing], ['a shirt', kept.clothes]] as const) {
        if (!k) continue;
        step(`Building ${name}: ${await timed(() => build(k))}, again ${await timed(() => build(k))}`);
        step(`no shadows ${await timed(() => build(k, unshadowed))}, no clouds ${await timed(() => build(k, cloudless))}, neither ${await timed(() => build(k, (c) => unshadowed(cloudless(c))))}, only its shape ${await timed(() => build(k, hollow))}`);
      }
      const k = kept.thing; if (!k) return;
      step(`Four at once: ${await timed(() => Promise.all([0, 1, 2, 3].map(() => build(k))))}`);
      // The device's own calls, which go by way of the helpers.
      if (helped) step(`Four at once with helpers: ${await timed(() => Promise.all([0, 1, 2, 3].map(() => device.createRenderPipelineAsync(descriptor(k, same, (d) => device.createShaderModule(d))))))}`);
      step(`One while waiting: ${await timed(async () => { device.pushErrorScope('validation'); device.createRenderPipeline(descriptor(k, same)); const wrong = await device.popErrorScope(); if (wrong) throw new Error(wrong.message); })}`);
    },
  };
}
