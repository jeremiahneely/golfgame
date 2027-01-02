import { Cart } from './actors/cart';
import { Golfer } from './actors/golfer';
import { loadOptions } from './game/options';
import { GOLFER_LOOKS } from './people/golfers';
import { playerBy } from './physics/player';
import { BACKENDS } from './game/graphicsMenu';
import { TrafficView } from './render/traffic';
import type { Backend } from './render/view';
import { Course } from './course/course';
import type { Sound } from './game/audio';
import { Collectors } from './game/collectors';
import { Game, type Shell, type Start } from './game/game';
import { eventOf } from './tour/events';
import { Others } from './people/others';
import { CLUBS } from './physics/shot';
import { loadCourse, loadShared, type Shared } from './render/assets';
import { QUALITIES, levels, resolve, saveGraphics } from './render/graphics';
import { Unfit, asksSoFar, giveUp, givenUp, hindrance, openView, wanted } from './render/backend';
import { back } from './render/away';
import { Ease } from './render/ease';
import { Sharpness } from './render/sharpness';
import { Rest, spacing } from './render/pace';
import type { Pace } from './render/bench';

export { loadSounds } from './render/assets';

// The 3D game. src/start.ts opens the menus first and brings this in behind them.

const query = new URLSearchParams(location.search);
const paint = () => new Promise((r) => setTimeout(r, 30));
const meter = document.createElement('div'); meter.id = 'meter'; meter.hidden = true; document.body.append(meter);
/** Says that WebGPU went wrong and is not what is drawing, and why. A device that never had it only says so in Settings. A tap puts it away. */
const notice = document.createElement('button'); notice.id = 'notice'; notice.type = 'button'; notice.hidden = true; notice.onclick = () => { notice.hidden = true; }; document.body.append(notice);
let told = '';
function tell(why?: string): void { if (!why || why === told) return; told = why; notice.textContent = `Drawing with WebGL. ${why}`; notice.hidden = false; }
let shared: Promise<Shared> | null = null, heard = (_: number): void => {};
/** The course in memory. It stays there behind the menus, so another round on it starts at once. */
let open: { id: string; asked: Backend; asks: number; begin(start: Start): void; pause(): void; close(): void } | null = null;

/** Fetches what every course needs, ahead of time. */
export function prepare(): Promise<Shared> {
  return shared ??= loadShared(!matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) >= 700, (f) => heard(f)).catch((e: unknown) => { shared = null; throw e; });
}
/** Stops drawing while the menus are up. */
export function pause(): void { open?.pause(); }

/** Loads a course unless it is already in memory, and starts play on it. */
export async function play(id: string, start: Start, shell: Omit<Shell, 'signal'>, sound: Sound, progress: (f: number) => void): Promise<void> {
  if (open?.id !== id || open.asked !== wanted(shell.display.graphics) || open.asks !== asksSoFar()) { open?.close(); open = null; await paint();
    // A device that cannot carry the WebGPU picture says so before play starts, and the course opens once more with WebGL.
    // Where the phone only stopped the graphics because the player had left the game, it tries the same again once they are back.
    for (let excused = false, last = false; !open;) {
      try { open = await load(id, shell, sound, progress); } catch (e) { if (!(e instanceof Unfit) || last) throw e; if (!excused && e.excused) { excused = true; await back(); } else { last = true; giveUp(e.message); } await paint(); }
    }
  }
  open.begin(start);
}

async function load(id: string, shell: Omit<Shell, 'signal'>, sound: Sound, progress: (f: number) => void): Promise<NonNullable<typeof open>> {
  const began = performance.now(), stages: string[] = [], stage = (name: string) => { stages.push(`${name} ${((performance.now() - began) / 1000).toFixed(1)} s`); };
  const { display } = shell, { graphics } = display, asks = asksSoFar(), share = wanted(graphics) === 'webgpu' && !(await hindrance()) ? 0.5 : 0.96;
  const parts = [0, 0], show = (i: number) => (f: number) => { parts[i] = Math.max(parts[i], f); progress((parts[0] * 0.6 + parts[1] * 0.4) * share * 0.84); };
  heard = show(0); if (shared) void shared.then(() => heard(1), () => {});
  const [base, own] = await Promise.all([prepare(), loadCourse(id, show(1))]), assets = { ...base, ...own, tex: { ...base.tex, sky: own.sky ?? base.tex.sky } };
  stage('Downloaded'); await paint();
  const course = new Course(assets.course);
  progress(share * 0.92); await paint();

  const asked = wanted(graphics), { view, canvas, why, news } = await openView(asked, course, assets, resolve(graphics, display.auto)); display.drawn = { backend: view.backend, why };
  let landmarks; try { landmarks = await scenery(id, course); } catch (e) { view.dispose(); display.drawn = null; throw e; }
  const traffic = course.roads && new TrafficView(course); if (traffic) { traffic.show(view.camera.position); view.scene.add(traffic.group); }
  for (const o of landmarks) { view.place(o); if (typeof o.userData.painted === 'number') view.painted = o.userData.painted; }
  // Building shaders is most of the wait with WebGPU, and next to none of it with WebGL. The bar is shared out to match.
  stage('course built'); progress(share); await paint();
  const golfer: Golfer = new Golfer(assets.golfer, { height: (x, z) => course.stand(x, z, golfer.group.position.y) }), cart = new Cart();
  // Dressed before the shaders are built, so that they are built for what is worn.
  golfer.become(GOLFER_LOOKS[playerBy(loadOptions().player).id]);
  for (const c of CLUBS) golfer.setup(c.id, c.loft);
  const collectors = new Collectors(course, assets.golfer, golfer, view.debris); view.scene.add(collectors.group);
  const others = new Others(course, assets.golfer, golfer); others.quality = levels(graphics, display.auto).effects; others.dress = (g) => view.join(g.group); view.before = (r) => others.draw(r); view.scene.add(others.group, others.gallery.group); others.gallery.dress = (g) => view.join(g); if (others.gallery.visitors.length) others.gallery.set(null, course, eventOf(course.data.id));
  view.addActor(golfer.group, 4.6, 0.95); view.addActor(cart.group, 5, 0.95);
  try { await view.actorsReady((f) => progress(share + (1 - share) * f), [others.stand]); } catch (e) { others.dispose(); view.dispose(); display.drawn = null; throw e; } others.ready(); stage('shaders and first pictures');
  // Before the first frame of play, or the rounds would queue behind it.
  const fresh: Pace | null = graphics.meter && view.gauge ? await Promise.race([import('./render/bench').then((b) => b.paceOf(view)).catch(() => null), new Promise<null>((r) => { setTimeout(() => r(null), 5000); })]) : null;
  view.parked = (o) => o === cart.group;

  const over = new AbortController(), { signal } = over;
  const game = new Game(course, view, canvas, golfer, cart, collectors, others, sound, { ...shell, signal });
  const resize = () => view.resize(innerWidth, innerHeight);
  addEventListener('resize', resize, { signal }); resize();

  // A phone builds its picture from a smaller scene, whose size can change at any time. It keeps at least 88 in a hundred of the width it starts with at Sharpest, and of the picture's width half at most others, and six tenths at Soft.
  const steady = () => {
    const { share } = resolve(graphics, display.auto), change = (k: number) => { view.scaleResolution(k); resize(); };
    return view.backend === 'webgpu' && share < 1 ? new Ease(change, Math.min(1, { sharp: share * 0.88, soft: 0.6, auto: 0.5, normal: 0.5 }[graphics.sharp] / share)) : graphics.sharp === 'auto' ? new Sharpness(change) : null;
  };
  let sharpness = steady();
  display.apply = () => { saveGraphics(graphics); view.apply(resolve(graphics, display.auto)); others.quality = levels(graphics, display.auto).effects; view.scaleResolution(1); sharpness = steady(); resize(); meter.hidden = !graphics.meter || !running; };
  let shown = 0, last = 0, slow = 0, work = 0, running = false, /** Whether the picture is being timed, and the game stands still meanwhile. */ checking = false, next = 0, missed = 0, tickedAt = 0, behind = false; const beats: number[] = []; const lates: { t: number; chip: boolean }[] = [];
  // Phones take the graphics memory back when they run short, or while the game is in the background. Start again, lighter.
  let lost = false;
  const again = () => {
    if (!lost || document.hidden) return;
    lost = false; if (graphics.preset === 'auto' && !givenUp()) display.auto = 'low';
    const playing = running, start = game.start; close(); open = null; if (playing) shell.restart(id, start);
  };
  // Three passes the loss of a WebGPU device on as the same event.
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; if (running) setTimeout(again, 300); else again(); }, { signal });
  document.addEventListener('visibilitychange', again, { signal });
  let settling = 0;
  const phone = matchMedia('(pointer: coarse)').matches;
  const tick = (dt: number) => { game.update(dt); traffic?.show(view.camera.position); view.render(dt, game.wind); };
  const rest = new Rest(); if (phone) for (const k of ['pointerdown', 'pointermove', 'pointerup', 'keydown'] as const) addEventListener(k, () => { rest.stir(performance.now()); }, { signal, capture: true, passive: true });
  const loop = (t: number) => {
    if (signal.aborted || lost || !running) return;
    if (tickedAt && graphics.meter) beats.push(t - tickedAt);
    if (sharpness instanceof Ease && tickedAt) sharpness.tick(t - tickedAt); tickedAt = t;
    // A frame that would only wait behind others is left out, so what is counted below is what is really drawn.
    if (view.busy?.()) { behind = true; next = requestAnimationFrame(loop); return; }
    const panel = game.covered, calm = phone && !panel && rest.resting(t), least = spacing({ touch: phone, panel, saver: graphics.saver, rest: calm });
    if (t - last < least) { next = requestAnimationFrame(loop); return; }
    // Frames left out behind a panel or at rest say nothing about how fast the device is, and neither do the first ones after them, while its chip speeds up again.
    settling = panel || calm ? 12 : Math.max(0, settling - 1); const timed = !settling;
    const raw = (t - last) / 1000; last = t;
    const from = performance.now(); try { tick(Math.min(0.05, Math.max(0.001, raw))); work += (performance.now() - from - work) * 0.06; missed = 0; if (phone) rest.drawn(t, view.camera, game.moving); } catch (e) {
      // One bad frame is passed over. Only when they keep coming is something really broken.
      if (++missed < 20) { console.error(e); next = requestAnimationFrame(loop); return; }
      const why = e instanceof Error ? e.message : String(e);
      // WebGL has no other renderer to fall back on, so the player is told, and what they see is something to pass on.
      if (!view.fail) { notice.textContent = `The game stopped with an error. Reload to carry on. (${why})`; notice.hidden = false; throw e; }
      view.fail(`Drawing stopped with an error (${why}).`); return;
    }
    if (timed && raw < 0.25 && raw > 0.002) {
      // Held to 30, a smaller picture could not show that it was any faster.
      if (!graphics.saver) sharpness?.frame(raw * 1000);
      display.fps = display.fps ? display.fps * 0.96 + 0.04 / Math.max(raw, 1e-3) : 1 / Math.max(raw, 1e-3);
      // Left to choose for itself, the game drops a level when a smaller picture was not enough. Phones saving power run at 30 on purpose.
      slow = display.fps < 27 ? slow + raw : 0;
      if (slow > 6 && graphics.preset === 'auto' && display.auto !== 'low') { slow = 0; display.auto = QUALITIES[QUALITIES.indexOf(display.auto) - 1]; display.apply(); }
      // The average hides a single late picture, which is what a stutter is, so those of the last ten seconds are told too. Where a picture was left out to wait
      // for the graphics chip, it was the chip; otherwise it may have been the browser, the game itself, or a browser that waits for the chip.
      if (raw > 0.024 && !graphics.saver) lates.push({ t, chip: behind }); while (lates.length && lates[0].t < t - 10000) lates.shift();
    }
    if (graphics.meter && t - shown > 500) { shown = t; meter.textContent = `${Math.round(display.fps)} fps, ${Math.round(work)} ms${view.chip ? ` and ${Math.round(view.chip())} on the chip` : ''}, ${BACKENDS[view.backend]}${graphics.saver ? ', held to 30 by Battery saver' : calm ? ', resting at 30 while nothing moves' : `, ${lates.length} late in 10 s (${lates.filter((l) => l.chip).length} by the chip)${sharpness instanceof Ease ? `, scene ${Math.round(sharpness.scale * 100)}%` : ''}, screen at ${Math.round(1000 / Math.max(1, beats.sort((a, b) => a - b)[beats.length >> 1] ?? 1000))}`}`; beats.length = 0; }
    behind = false;
    next = requestAnimationFrame(loop);
  };
  const close = () => { running = false; cancelAnimationFrame(next); over.abort(); sound.engine(null); others.dispose(); view.dispose(); display.apply = () => saveGraphics(graphics); display.fps = 0; display.drawn = null; };
  // `?bench` times the parts of the picture a few seconds into play and leaves the answer on the screen.
  const measure = async () => {
    if (checking) return; checking = true;
    const lines = [`${course.data.name}, hole ${course.hole.number}, graphics ${graphics.preset}, sharpness ${graphics.sharp}`, `Loading: ${stages.join(', ')}`, ...view.loading ?? []]; cancelAnimationFrame(next); notice.hidden = false; notice.style.whiteSpace = 'pre-line';
    const say = (line: string) => { lines.push(line); notice.textContent = lines.join('\n'); };
    view.scaleResolution(1); sharpness = steady(); resize();
    try { const { bench } = await import('./render/bench'); await bench(view, game.wind, say); say('Done.'); } catch (e) { say(e instanceof Error ? e.message : String(e)); }
    checking = false; if (!running || signal.aborted) return; last = performance.now(); tickedAt = 0; next = requestAnimationFrame(loop);
  };
  // With the frame rate on show, a tap on it finds out why the game is slow while it is.
  const look = async () => {
    if (!running || checking || !view.finished) return; checking = true; cancelAnimationFrame(next); const lines = [`${course.data.name}, hole ${course.hole.number}, graphics ${graphics.preset}, sharpness ${graphics.sharp}`, meter.textContent ?? '']; notice.style.whiteSpace = 'pre-line';
    meter.textContent = 'Checking, some 20 seconds…'; const body = document.body.classList;
    try { const { checkup } = await import('./render/bench'); await checkup(view, game.wind, fresh, (what) => { body.toggle('bare', what === 'controls'); canvas.style.visibility = what === 'picture' ? 'hidden' : ''; }, (line) => { if (!running) throw new Error('Stopped'); lines.push(line); }); } catch (e) { lines.push(e instanceof Error ? e.message : String(e)); }
    checking = false; if (signal.aborted) return; view.scaleResolution(1); sharpness = steady(); resize(); tickedAt = 0; lates.length = 0; if (!running) return;
    notice.textContent = lines.join('\n'); notice.hidden = false; last = performance.now(); next = requestAnimationFrame(loop);
  };
  meter.addEventListener('click', () => { void look(); }, { signal });
  const manual = query.has('manual'); if (manual) Object.assign(window, { golf: { game, view, course, tick } });
  return {
    id, asked, asks,
    begin: (start) => {
      game.begin(start); tell(news || query.get('renderer') === 'webgpu' ? why : undefined); resize(); meter.hidden = !graphics.meter; tick(0.016);
      if (!running) { running = true; last = performance.now(); if (!manual && !checking) next = requestAnimationFrame(loop); if (query.has('bench') && view.trials) setTimeout(() => { if (running) void measure(); }, 9000); }
    },
    pause: () => { running = false; cancelAnimationFrame(next); meter.hidden = true; sound.engine(null); sound.pause(); },
    close,
  };
}

/** Landmarks that only one course has, from src/courses/<id>.ts where there is one. */
async function scenery(id: string, course: Course) {
  const load = LANDMARKS[`./courses/${id}.ts`];
  return load ? [(await load()).build(course)] : [];
}
const LANDMARKS = import.meta.glob<{ build(course: Course): import('three').Object3D }>('./courses/*.ts');
