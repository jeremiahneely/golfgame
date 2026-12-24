import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { MeshStandardMaterial } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { drawnBy } from '../src/game/graphicsMenu';
import { obstacle, openView, wanted } from '../src/render/backend';
import { loadGraphics as fresh, saveGraphics } from '../src/render/graphics';
import { engine, port, portOf } from '../src/render/port';

const gpu = vi.hoisted(() => ({ fail: false }));
vi.mock('../src/render/world', () => ({ WorldView: class { backend = 'webgl'; } }));
vi.mock('../src/render/gpu/world', () => ({ GpuWorldView: { open: async () => { if (gpu.fail) throw new Error('no device'); return { backend: 'webgpu', lost: () => {} }; } } }));

const good = { maxStorageBuffersPerShaderStage: 8, maxSampledTexturesPerShaderStage: 16, maxTextureDimension2D: 8192 }, chip = (limits: object | null) => ({ requestAdapter: async () => limits && { limits } }) as unknown as GPU;

const store = () => { const kept = new Map<string, string>(); vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } }); return kept; };

describe('choosing a renderer', () => {
  it('draws with WebGPU unless the player chose WebGL', () => {
    expect(fresh().renderer).toBe('webgpu'); expect(wanted(fresh(), '')).toBe('webgpu'); expect(wanted({ renderer: 'webgl' }, '')).toBe('webgl');
  });
  it('keeps a choice of WebGL, but not the one every save held before WebGPU was the default', () => {
    const kept = store(); kept.set('veeter-graphics', JSON.stringify({ preset: 'low', renderer: 'webgl' })); expect(fresh()).toMatchObject({ preset: 'low', renderer: 'webgpu' });
    saveGraphics({ ...fresh(), renderer: 'webgl' }); expect(fresh()).toMatchObject({ preset: 'low', renderer: 'webgl' }); vi.unstubAllGlobals();
  });
  it('lets the address decide, and ignores nonsense in it', () => {
    expect(wanted({ renderer: 'webgl' }, '?renderer=webgpu')).toBe('webgpu'); expect(wanted({ renderer: 'webgpu' }, '?q=low&renderer=webgl')).toBe('webgl'); expect(wanted({ renderer: 'webgl' }, '?renderer=vulkan')).toBe('webgl');
  });
  it('says what stands in the way of WebGPU', async () => {
    expect(await obstacle(chip(good), true, 0)).toBeNull();
    expect(await obstacle(undefined, true, 0)).toMatch(/browser/); expect(await obstacle(chip(good), false, 0)).toMatch(/https/); expect(await obstacle(chip(null), true, 0)).toMatch(/no graphics chip/);
    expect(await obstacle(chip({ ...good, maxSampledTexturesPerShaderStage: 8 }), true, 0)).toMatch(/limited/); expect(await obstacle(chip(good), true, 2)).toMatch(/stopped twice/);
  });
});

describe('opening a course', () => {
  const page = (limits: object | null) => {
    vi.stubGlobal('isSecureContext', true); vi.stubGlobal('navigator', { gpu: chip(limits) });
    vi.stubGlobal('document', { getElementById: () => ({ replaceWith: () => {} }), createElement: () => ({ dispatchEvent: () => true }) }); vi.spyOn(console, 'info').mockImplementation(() => {}); vi.spyOn(console, 'warn').mockImplementation(() => {});
  };
  const open = (asked: 'webgl' | 'webgpu') => openView(asked, {} as never, {} as never, {} as never);
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); gpu.fail = false; engine.gpu = false; });
  it('uses WebGPU where it works', async () => { page(good); const r = await open('webgpu'); expect(r.view.backend).toBe('webgpu'); expect(r.why).toBeUndefined(); expect(engine.gpu).toBe(true); });
  it('falls back to WebGL without a graphics chip, and admits it', async () => { page(null); const r = await open('webgpu'); expect(r.view.backend).toBe('webgl'); expect(r.why).toMatch(/no graphics chip/); expect(engine.gpu).toBe(false); });
  it('falls back to WebGL when WebGPU fails to start', async () => { page(good); gpu.fail = true; const r = await open('webgpu'); expect(r.view.backend).toBe('webgl'); expect(r.why).toMatch(/could not start/); expect(engine.gpu).toBe(false); });
  it('stays with WebGL, and says why, once WebGPU has let the player down', async () => {
    page(good); vi.resetModules(); const fresh_ = await import('../src/render/backend'), view = (await fresh_.openView('webgpu', {} as never, {} as never, {} as never)).view as unknown as { lost(why: string): void };
    expect(fresh_.givenUp()).toBe(false); view.lost('The graphics process stopped.'); expect(fresh_.givenUp()).toBe(true);
    const r = await fresh_.openView('webgpu', {} as never, {} as never, {} as never); expect(r.view.backend).toBe('webgl'); expect(r.why).toBe('The graphics process stopped.');
  });
  it('remembers a failure for a day, or until the player asks again', async () => {
    page(good); store(); vi.useFakeTimers(); const again = async () => { vi.resetModules(); const b = await import('../src/render/backend'); return { b, r: await b.openView('webgpu', {} as never, {} as never, {} as never) }; };
    gpu.fail = true; expect((await again()).r).toMatchObject({ news: true }); gpu.fail = false;
    const next = await again(); expect(next.r.view.backend).toBe('webgl'); expect(next.r).toMatchObject({ news: false }); expect(next.r.why).toMatch(/within the last day.*could not start/);
    next.b.tryAgain(); expect((await next.b.openView('webgpu', {} as never, {} as never, {} as never)).view.backend).toBe('webgpu');
    gpu.fail = true; await again(); gpu.fail = false; vi.advanceTimersByTime(25 * 36e5); expect((await again()).r.view.backend).toBe('webgpu'); vi.useRealTimers();
  });
  it('never loads WebGPU for a player who chose WebGL', async () => { page(good); const r = await open('webgl'); expect(r.view.backend).toBe('webgl'); expect(r.why).toBeUndefined(); });
});

describe('the graphics page', () => {
  const says = (renderer: 'webgl' | 'webgpu', drawn: { backend: 'webgl' | 'webgpu'; why?: string } | null) => drawnBy({ graphics: { ...fresh(), renderer }, drawn });
  it('names the renderer on screen, not the one asked for', () => {
    expect(says('webgpu', { backend: 'webgpu' })).toBe('Drawing with WebGPU.');
    expect(says('webgpu', { backend: 'webgl', why: 'This browser does not have WebGPU.' })).toBe('Drawing with WebGL. This browser does not have WebGPU.');
    expect(says('webgpu', { backend: 'webgl' })).toMatch(/^Drawing with WebGL\. WebGPU takes over when/); expect(says('webgpu', null)).not.toMatch(/Drawing with/);
  });
});

describe('shaders for both renderers', () => {
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(join(dir, f.name)) : f.name.endsWith('.ts') ? [join(dir, f.name)] : []));
  const src = files('src').filter((f) => !f.includes('render/gpu/') && !f.endsWith('render/port.ts')).map((f) => [f, readFileSync(f, 'utf8')] as const), gpuSide = files('src/render/gpu').map((f) => readFileSync(f, 'utf8')).join('\n');
  // These draw something that the WebGPU renderer has a class of its own for.
  const OWN = ['ground', 'terrain', 'grass', 'prairie', 'trees', 'sea', 'water', 'post', 'sky', 'marks', 'actorShadow', 'world'].map((n) => `src/render/${n}.ts`);
  // Its one bent material only casts shade, which the WebGPU version takes from the clothes it dresses the crowd in.
  OWN.push('src/render/gallery.ts');
  it('has a WebGPU version of every material that bends the WebGL ones', () => {
    for (const [f, text] of src) if (/onBeforeCompile =|new ShaderMaterial\(/.test(text) && !OWN.includes(f)) expect(text, `${f} needs port(...)`).toMatch(/\bport\(/);
  });
  it('has a maker for every name a material is given', () => {
    const names = src.flatMap(([, t]) => [...t.matchAll(/\bport\((?:[^;]|;(?!\n))*?, '([a-z-]+)'/g)].map((m) => m[1])); expect(names.length).toBeGreaterThan(15);
    for (const n of names) expect(gpuSide.includes(`  ${n}: (`) || gpuSide.includes(`  '${n}': (`), n).toBe(true);
  });
  it('leaves a material as it was under WebGL, and keeps built shaders apart under WebGPU', () => {
    const plain = new MeshStandardMaterial(), was = plain.customProgramCacheKey(), a = port(new MeshStandardMaterial(), 'reeds', { x: 1 }), b = port(new MeshStandardMaterial(), 'reeds');
    expect(portOf(a)).toEqual({ name: 'reeds', data: { x: 1 } }); expect(portOf(plain)).toBeUndefined(); expect(a.customProgramCacheKey()).toBe(was);
    engine.gpu = true; expect(a.customProgramCacheKey()).not.toBe(b.customProgramCacheKey()); engine.gpu = false;
  });
});

// Both renderers share the placement helper. Remote coastal links have no town to sample.
it('keeps remote links without a mapped town treeless beyond the survey', async () => {
  const { townTrees } = await import('../src/render/trees');
  const data = { look: { region: 'links' }, town: [] };
  const course = { links: true, dunes: false, data, heights: { minX: 0, minZ: 0, nx: 50, nz: 50, cell: 1 } };
  expect(townTrees(course as never, { course: { data } } as never)).toEqual([]);
});
