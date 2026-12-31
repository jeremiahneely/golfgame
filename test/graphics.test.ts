import { beforeEach, describe, expect, it, vi } from 'vitest';

/** A browser with this graphics chip, driven by touch or not. */
async function on(chip: string, touch = false) {
  vi.resetModules();
  vi.stubGlobal('matchMedia', () => ({ matches: touch }));
  vi.stubGlobal('screen', { width: 390, height: 844 });
  vi.stubGlobal('navigator', { hardwareConcurrency: 8 });
  vi.stubGlobal('localStorage', { getItem: () => null });
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ getExtension: (n: string) => (n === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 1 } : { loseContext() {} }), getParameter: () => chip }) }) });
  return import('../src/render/graphics');
}

beforeEach(() => vi.unstubAllGlobals());

describe('picture settings on a computer', () => {
  it('starts a plain M chip at High and a fanned one at Ultra', async () => {
    expect((await on('ANGLE (Apple, ANGLE Metal Renderer: Apple M3, Unspecified Version)')).detect()).toBe('high');
    expect((await on('ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Max, Unspecified Version)')).detect()).toBe('ultra');
  });

  it('limits the pixels of a laptop on a large window, unless the sharpest picture is asked for', async () => {
    const g = await on('Apple GPU'), kept = g.loadGraphics(), medium = { ...kept, preset: 'medium' as const };
    const s = g.resolve(medium, 'high'), k = g.drawRatio(s, 2, 1470, 830);
    expect(k * k * 1470 * 830).toBeCloseTo(2.2e6, -3);
    expect(g.drawRatio(g.resolve({ ...medium, sharp: 'sharp' }, 'high'), 2, 1470, 830)).toBe(2);
    // A screen with one pixel to a point keeps every one of them.
    expect(g.drawRatio(s, 1, 2560, 1400)).toBe(1);
  });

  it('blends frames only for whoever asked for it', async () => {
    const g = await on('Apple GPU', true); expect(g.resolve(g.loadGraphics(), 'medium').blend).toBe(false);
    for (const [kept, is] of [[true, true], ['yes', false]] as const) { vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ blend: kept }) }); expect(g.loadGraphics().blend).toBe(is); }
    expect(g.resolve({ ...g.loadGraphics(), blend: true }, 'medium').blend).toBe(true);
  });

  it('leaves a strong computer and a phone as they were', async () => {
    const strong = await on('NVIDIA GeForce RTX 4070'), a = strong.resolve(strong.loadGraphics(), 'ultra');
    expect(a).toMatchObject({ pixels: Infinity, grass: 1.25, mirror: 1280 });
    const phone = await on('Apple GPU', true);
    expect(phone.resolve(phone.loadGraphics(), 'medium')).toMatchObject({ pixels: Infinity, pixelRatio: 1.7, shadow: 2048 });
  });
});
