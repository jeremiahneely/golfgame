import { PerspectiveCamera } from 'three';
import { expect, test } from 'vitest';
import { bench, checkup, type Trial } from '../src/render/bench';
import type { View } from '../src/render/view';

test('the speed test tells what a part costs while the device slows down', async () => {
  // A frame costs 2 ms, half of it for the one part, and a little more with every frame drawn.
  let heat = 0, part = 1; const lines: string[] = [], spin = (ms: number): void => { const end = performance.now() + ms; while (performance.now() < end); };
  const trials: Trial[] = [{ name: 'the part', off: () => { part = 0; }, on: () => { part = 1; } }];
  const view = { camera: new PerspectiveCamera(), render: () => { spin(1 + part + heat); heat += 0.005; }, finished: async () => {}, stats: () => ({ calls: 1, triangles: 1000 }), trials: () => trials } as unknown as View;
  await bench(view, { windX: 0, windZ: 0 }, (l) => { lines.push(l); }, 30);
  const cost = Number(/^the part: (-?[\d.]+) ms of/.exec(lines.find((l) => l.startsWith('the part'))!)![1]); expect(cost).toBeGreaterThan(0.7); expect(cost).toBeLessThan(1.3); expect(part).toBe(1);
});

test('the check-up draws in every way, tells the pace of the device and puts everything back', async () => {
  const g = globalThis as { requestAnimationFrame?: unknown }, was = g.requestAnimationFrame; g.requestAnimationFrame = (f: (t: number) => void) => setTimeout(() => f(performance.now()), 2);
  try {
    let off = 0, hidden: string | null = null; const seen: (string | null)[] = [], lines: string[] = [];
    const view = { camera: new PerspectiveCamera(), render: () => {}, finished: () => new Promise<void>((r) => { setTimeout(r, 1); }), gauge: async () => 8, stats: () => ({ calls: 1, triangles: 1 }), trials: () => [{ name: 'frame blending', off: () => { off++; }, on: () => { off--; } }] } as unknown as View;
    await checkup(view, { windX: 0, windZ: 0 }, { processor: 1, chip: 4 }, (w) => { hidden = w; seen.push(w); }, (l) => { lines.push(l); }, 12);
    expect(lines.find((l) => l.startsWith('The graphics chip'))).toContain('2.0 times'); expect(lines.filter((l) => l.startsWith('As in play'))).toHaveLength(2); expect(seen).toContain('controls'); expect(seen).toContain('picture'); expect(hidden).toBeNull(); expect(off).toBe(0);
  } finally { g.requestAnimationFrame = was; }
});
