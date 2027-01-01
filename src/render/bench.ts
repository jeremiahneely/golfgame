import type { View } from './view';

/** A part of the picture that can be left out for a moment, to see what it costs. */
export interface Trial { name: string; off(): void; on(): void }

const middle = (all: number[]): number => all.sort((a, b) => a - b)[all.length >> 1];
/** Lets the browser see to everything else. A timer would wait four milliseconds. */
const turn = (): Promise<void> => new Promise((done) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); done(); }; c.port2.postMessage(0); });

/** How many frames may wait at the graphics card at once, as in play. */
const AHEAD = 2;

/**
 * Times the picture on the device in hand, whole and with one part left out at a time. Frames follow each other without a pause, a second or two of them each time: a phone
 * slows its chip down between frames that come one by one, and then everything reads about twice too slow. The eye walks forward and back meanwhile, because some work is done only
 * for a moving eye. Needs a view that can tell when a frame is done.
 */
export async function bench(view: View, wind: { windX: number; windZ: number }, step: (line: string) => void, long = 90): Promise<void> {
  const eye = view.camera.position, home = eye.clone(), ahead = view.camera.getWorldDirection(home.clone()).setY(0).normalize(); let n = 0;
  const time = async (still = false, frames = long): Promise<{ all: number; own: number }> => {
    const waiting: Promise<void>[] = [], own: number[] = []; let from = 0;
    for (let i = -Math.round(long / 5); i < frames; i++) {
      if (!i) { await Promise.all(waiting); waiting.length = 0; from = performance.now(); }
      if (!still) eye.copy(home).addScaledVector(ahead, 2 - 2 * Math.cos(n++ / 80));
      const sent = performance.now(); view.render(1 / 60, wind); if (i >= 0) own.push(performance.now() - sent);
      waiting.push(view.finished!()); if (waiting.length >= AHEAD) await waiting.shift(); await turn();
    }
    await Promise.all(waiting); eye.copy(home); return { all: (performance.now() - from) / frames, own: middle(own) };
  };
  const whole = await time(), size = view.drawn?.(), s = view.stats(); step(`Walking: ${whole.all.toFixed(1)} ms a frame, of which the processor ${whole.own.toFixed(1)} ms`);
  step(`${size ? `${size.x} by ${size.y}, ` : ''}${s.calls} draws, ${Math.round(s.triangles / 1000)}k triangles`);
  step(`Standing: ${(await time(true)).all.toFixed(1)} ms`);
  for (const t of view.trials!()) { t.off(); let n; try { n = await time(false, Math.ceil(long / 1.5)); } finally { t.on(); } step(`Without ${t.name}: ${n.all.toFixed(1)} ms`); }
  step(`Walking again: ${(await time()).all.toFixed(1)} ms`);
}
