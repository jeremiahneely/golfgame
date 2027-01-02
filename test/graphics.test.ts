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

  it('leaves a strong computer and a phone as they were', async () => {
    const strong = await on('NVIDIA GeForce RTX 4070'), a = strong.resolve(strong.loadGraphics(), 'ultra');
    expect(a).toMatchObject({ pixels: Infinity, grass: 1.25, mirror: 1280 });
    const phone = await on('Apple GPU', true);
    expect(phone.resolve(phone.loadGraphics(), 'medium')).toMatchObject({ pixels: Infinity, pixelRatio: 1.7, shadow: 2048 });
  });
});

describe('the sharpest picture on a phone', () => {
  it('draws as many pixels of the scene on a screen of two pixels to a point as before, and no fewer on one of three', async () => {
    const g = await on('Apple GPU', true), sharp = { ...g.loadGraphics(), preset: 'medium' as const, sharp: 'sharp' as const }, points = (device: number) => { vi.stubGlobal('devicePixelRatio', device); const s = g.resolve(sharp, 'high'); return Math.min(device, s.picture) * s.share; };
    expect(points(3)).toBeCloseTo(1.525); expect(points(2)).toBeCloseTo(1.02);
  });
});
