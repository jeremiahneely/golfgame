import type { View } from './view';

/** A part of the picture that can be left out for a moment, to see what it costs. */
export interface Trial { name: string; off(): void; on(): void }

const middle = (all: number[]): number => all.sort((a, b) => a - b)[all.length >> 1];
const frame = () => new Promise<void>((done) => { requestAnimationFrame(() => done()); });

/**
 * Times the picture on the device in hand, whole and with one part left out at a time. Each frame is drawn alone and waited for, so that the display's
 * own rhythm does not hide what a part costs. The game stands still meanwhile. Needs a view that can tell when a frame is done.
 */
export async function bench(view: View, wind: { windX: number; windZ: number }, step: (line: string) => void): Promise<void> {
  const time = async (frames = 14): Promise<{ all: number; own: number }> => {
    const all: number[] = [], own: number[] = [];
    for (let i = 0; i < frames + 4; i++) { await frame(); const from = performance.now(); view.render(1 / 60, wind); const sent = performance.now(); await view.finished!(); if (i >= 4) { all.push(performance.now() - from); own.push(sent - from); } }
    return { all: middle(all), own: middle(own) };
  };
  const whole = await time(24), size = view.drawn?.(), s = view.stats(); step(`Whole picture: ${whole.all.toFixed(1)} ms, of which the processor ${whole.own.toFixed(1)} ms`);
  step(`${size ? `${size.x} by ${size.y}, ` : ''}${s.calls} draws, ${Math.round(s.triangles / 1000)}k triangles`);
  for (const t of view.trials!()) { t.off(); let n; try { n = await time(); } finally { t.on(); } step(`Without ${t.name}: ${n.all.toFixed(1)} ms`); }
  const again = await time(24); step(`Whole picture again: ${again.all.toFixed(1)} ms`);
  await view.probe?.(step);
}
