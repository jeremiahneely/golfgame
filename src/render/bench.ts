import type { View } from './view';

/** A part of the picture that can be left out for a moment, to see what it costs. */
export interface Trial { name: string; off(): void; on(): void }

/** The number that `part` of them stay under. */
const among = (all: number[], part = 0.5): number => all.sort((a, b) => a - b)[Math.min(all.length - 1, Math.floor(all.length * part))];
/** Lets the browser see to everything else. A timer would wait four milliseconds. */
const turn = (): Promise<void> => new Promise((done) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); done(); }; c.port2.postMessage(0); });

/** How many frames may wait at the graphics card at once, as in play. */
const AHEAD = 2;

/**
 * Times the picture on the device in hand, whole and with one part left out at a time. A phone slows down by a fifth as it warms up, more than most parts cost, so the whole picture is timed
 * again after every part, and each part is set against the whole just before and just after it. Frames follow each other without a pause, a second or two of them each time: a phone
 * slows its chip down between frames that come one by one, and then everything reads about twice too slow. The eye walks forward and back meanwhile, because some work is done only
 * for a moving eye. At the end it runs and looks about, which is when work comes in bursts, and the slowest frames are told too. Needs a view that can tell when a frame is done.
 */
export async function bench(view: View, wind: { windX: number; windZ: number }, step: (line: string) => void, long = 90): Promise<void> {
  const eye = view.camera.position, home = eye.clone(), facing = view.camera.quaternion.clone(), up = home.clone().set(0, 1, 0), ahead = view.camera.getWorldDirection(home.clone()).setY(0).normalize(); let n = 0;
  const time = async (how: 'walk' | 'stand' | 'run' = 'walk', frames = long): Promise<{ all: number; own: number; slow: number; worst: number; busiest: number }> => {
    const waiting: Promise<void>[] = [], own: number[] = [], gaps: number[] = []; let from = 0, seen = 0;
    for (let i = -Math.round(long / 5); i < frames; i++) {
      if (!i) { await Promise.all(waiting); waiting.length = 0; from = seen = performance.now(); }
      if (how !== 'stand') { const way = n++ / 80, far = how === 'run' ? 12 : 2; eye.copy(home).addScaledVector(ahead, far * (1 - Math.cos(way))); if (how === 'run') view.camera.quaternion.setFromAxisAngle(up, Math.sin(way * 1.7)).multiply(facing); }
      const sent = performance.now(); view.render(1 / 60, wind); if (i >= 0) own.push(performance.now() - sent);
      waiting.push(view.finished!().then(() => { if (i >= 0) { const now = performance.now(); gaps.push(now - seen); seen = now; } })); if (waiting.length >= AHEAD) await waiting.shift(); await turn();
    }
    await Promise.all(waiting); eye.copy(home); view.camera.quaternion.copy(facing); return { all: (performance.now() - from) / frames, own: among(own), slow: among(gaps, 0.95), worst: among(gaps, 1), busiest: among(own, 1) };
  };
  const whole = await time(), size = view.drawn?.(), s = view.stats(); step(`Walking: ${whole.all.toFixed(1)} ms a frame, of which the processor ${whole.own.toFixed(1)} ms`);
  step(`${size ? `${size.x} by ${size.y}, ` : ''}${s.calls} draws, ${Math.round(s.triangles / 1000)}k triangles`);
  step(`Standing: ${(await time('stand')).all.toFixed(1)} ms`);
  const short = Math.ceil(long / 2); let before = (await time('walk', short)).all; step('What each part costs:');
  for (const t of view.trials!()) { t.off(); let n; try { n = (await time('walk', short)).all; } finally { t.on(); } const after = (await time('walk', short)).all; step(`${t.name}: ${((before + after) / 2 - n).toFixed(1)} ms of ${((before + after) / 2).toFixed(1)}`); before = after; }
  step(`Walking again: ${(await time()).all.toFixed(1)} ms`);
  const run = await time('run', long * 3); step(`Running and looking about: ${run.all.toFixed(1)} ms, one in twenty over ${run.slow.toFixed(1)}, the slowest ${run.worst.toFixed(1)}, processor up to ${run.busiest.toFixed(1)}`);
}

/** Their mean. Safari tells the time in whole milliseconds, so a middle one would be rounded. */
const mean = (all: number[]): number => all.reduce((a, b) => a + b, 0) / (all.length || 1);

/** How fast the device itself runs just now: milliseconds for a fixed piece of work on the processor and on the graphics chip. */
export interface Pace { processor: number; chip: number | null }
export async function paceOf(view: View): Promise<Pace> {
  const all: number[] = []; for (let k = 0; k < 5; k++) { const from = performance.now(); let v = 1; for (let i = 0; i < 2e6; i++) v = (v * 16807 + i) % 2147483647; all.push(performance.now() - from + (v < 0 ? 1 : 0)); }
  return { processor: mean(all), chip: (await view.gauge?.()) ?? null };
}

/**
 * Looks for what holds up a game that has become slow, while it is slow. The same picture is drawn as in play, one for every time the screen asks, and then in other ways that each leave
 * out one thing that play has and `bench` has not. `fresh` is the pace of the device when play began, `hide` takes the controls off the screen or the whole picture, and puts them back.
 */
export async function checkup(view: View, wind: { windX: number; windZ: number }, fresh: Pace | null, hide: (what: 'controls' | 'picture' | null) => void, step: (line: string) => void, long = 120): Promise<void> {
  const asked = (): Promise<number> => new Promise((done) => { requestAnimationFrame(done); });
  const play = async (name: string, ahead = 3): Promise<void> => {
    let waiting = 0, drawn = 0, late = 0, done = 0, left = 0; const own: number[] = [], chip: number[] = [], beats: number[] = []; let was = await asked(), last = was; const from = was;
    for (let i = 0; i < long; i++) {
      const t = await asked(); beats.push(t - was); was = t; if (t - last < 10) continue; if (waiting >= ahead) { left++; continue; } if (t - last > 24) late++; last = t;
      const sent = performance.now(); view.render(1 / 60, wind); own.push(performance.now() - sent); waiting++; drawn++;
      const over = (): void => { const now = performance.now(); chip.push(now - Math.max(sent, done)); done = now; waiting--; }; view.finished!().then(over, over);
    }
    step(`${name}: ${((drawn * 1000) / (was - from)).toFixed(0)} a second, ${late} late; chip ${mean(chip).toFixed(1)} ms, processor ${mean(own).toFixed(1)} ms, the screen asked every ${among(beats).toFixed(1)} ms, ${left} times for nothing`);
    for (let i = 0; i < 60 && waiting; i++) await asked();
  };
  const now = await paceOf(view), against = (a: number, b: number | null | undefined): string => (b ? `${a.toFixed(1)} ms, ${(a / b).toFixed(1)} times what it took when play began` : `${a.toFixed(1)} ms`);
  step(`The processor by itself: ${against(now.processor, fresh?.processor)}`); if (now.chip !== null) step(`The graphics chip by itself: ${against(now.chip, fresh?.chip)}`);
  try {
    await play('As in play');
    let waiting: Promise<void>[] = []; const from = performance.now(); for (let i = 0; i < long / 2; i++) { view.render(1 / 60, wind); waiting.push(view.finished!()); if (waiting.length >= AHEAD) await waiting.shift(); await turn(); } await Promise.all(waiting); waiting = [];
    step(`One after another: ${((performance.now() - from) / (long / 2)).toFixed(1)} ms a picture`);
    hide('controls'); await play('Without the controls'); hide('picture'); await play('With the picture out of sight'); hide(null);
    await play('One at a time', 1);
    for (const t of view.trials?.().filter((x) => /pixels|blending/.test(x.name)) ?? []) { t.off(); try { await play(`Without ${t.name}`); } finally { t.on(); } }
    await play('As in play again');
  } finally { hide(null); }
}
