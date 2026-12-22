import './game/style.css';
import { Cart } from './actors/cart';
import { Golfer } from './actors/golfer';
import { CARDS } from './course/catalogue';
import { Course } from './course/course';
import { Sound } from './game/audio';
import { Game } from './game/game';
import type { Display } from './game/graphicsMenu';
import { CLUBS } from './physics/shot';
import { loadCourse, loadShared, loadSounds, type Shared } from './render/assets';
import { QUALITIES, detect, loadGraphics, resolve, saveGraphics, type Quality } from './render/graphics';
import { WorldView } from './render/world';
import { Sharpness } from './render/sharpness';

const loading = document.getElementById('loading')!;
const query = new URLSearchParams(location.search);
const LAST = 'veeter-course';

const paint = () => new Promise((r) => setTimeout(r, 30));
const auto = detect(), graphics = loadGraphics(), asked = query.get('q') as Quality | null;
if (asked && QUALITIES.includes(asked)) graphics.preset = asked;
const meter = document.createElement('div'); meter.id = 'meter'; meter.hidden = true; document.body.append(meter);
/** The picture settings, shared by every course; each course says what to do when they change. */
const display: { -readonly [K in keyof Display]: Display[K] } = { graphics, auto, fps: 0, apply: () => {} };
let shared: Promise<Shared> | null = null, sound: Sound | null = null;
/** Ends the course being played and gives its memory back. */
let leave = (): void => {};

function pickCourse(): string {
  let id = query.get('course'); try { id ??= localStorage.getItem(LAST); } catch { /* private windows */ }
  return CARDS.find((c) => c.id === id)?.id ?? CARDS[0].id;
}

/** Loads a course and opens its first screen. Nothing of a course is fetched before it is chosen. */
async function open(id: string): Promise<void> {
  const bar = loading.querySelector('i')!, card = CARDS.find((c) => c.id === id)!;
  loading.querySelector('span')!.textContent = `Loading ${card.name}`; bar.style.width = '0'; loading.hidden = false;
  leave(); await paint();
  const parts = [0, 0], show = (i: number) => (f: number) => { parts[i] = Math.max(parts[i], f); bar.style.width = `${(parts[0] * 0.6 + parts[1] * 0.4) * 80}%`; };
  if (shared) parts[0] = 1;
  shared ??= loadShared(!matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) >= 700, show(0));
  const [base, own] = await Promise.all([shared, loadCourse(id, show(1))]), assets = { ...base, ...own };
  await paint();
  const course = new Course(assets.course);
  bar.style.width = '88%'; await paint();

  // A fresh canvas each time, because a graphics context cannot be handed on once it is let go.
  const old = document.getElementById('view')!, canvas = document.createElement('canvas'); canvas.id = 'view'; old.replaceWith(canvas);
  const view = new WorldView(canvas, course, assets, resolve(graphics, display.auto));
  for (const o of await scenery(id, course)) view.scene.add(o);
  bar.style.width = '96%'; await paint();
  const golfer: Golfer = new Golfer(assets.golfer, { height: (x, z) => course.stand(x, z, golfer.group.position.y) }), cart = new Cart();
  for (const c of CLUBS) golfer.setup(c.id, c.loft);
  view.addActor(golfer.group, 4.6, 0.95); view.addActor(cart.group, 5, 0.95); view.actorsReady(); view.parked = (o) => o === cart.group;

  const over = new AbortController(), { signal } = over;
  const game = new Game(course, view, canvas, golfer, cart, sound ??= new Sound(loadSounds()), { signal, open: (next) => { open(next).catch(failed); }, display });
  const resize = () => view.resize(innerWidth, innerHeight);
  addEventListener('resize', resize, { signal }); resize();
  leave = () => { over.abort(); sound?.engine(null); view.dispose(); leave = () => {}; };

  const steady = () => new Sharpness((k) => { view.scaleResolution(k); resize(); });
  let sharpness = steady();
  display.apply = () => { saveGraphics(graphics); view.apply(resolve(graphics, display.auto)); view.scaleResolution(1); sharpness = steady(); resize(); meter.hidden = !graphics.meter; };
  meter.hidden = !graphics.meter; let shown = 0;
  // Phones take the graphics memory back when they run short, or while the game is in the background. Start again, lighter.
  let lost = false;
  const again = () => { if (lost && !document.hidden) { lost = false; if (graphics.preset === 'auto') display.auto = 'low'; open(id).catch(failed); } };
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; setTimeout(again, 300); }, { signal });
  document.addEventListener('visibilitychange', again, { signal });
  let last = performance.now(), slow = 0;
  const tick = (dt: number) => { game.update(dt); view.render(dt, game.wind); };
  const loop = (t: number) => {
    if (signal.aborted || lost) return;
    const raw = (t - last) / 1000; last = t;
    tick(Math.min(0.05, Math.max(0.001, raw)));
    if (raw < 0.25) {
      if (graphics.sharp === 'auto') sharpness.frame(raw * 1000);
      display.fps = display.fps ? display.fps * 0.96 + 0.04 / Math.max(raw, 1e-3) : 1 / Math.max(raw, 1e-3);
      // Left to choose for itself, the game drops a level when a smaller picture was not enough. Phones saving power run at 30 on purpose.
      slow = display.fps < 27 ? slow + raw : 0;
      if (slow > 6 && graphics.preset === 'auto' && display.auto !== 'low') { slow = 0; display.auto = QUALITIES[QUALITIES.indexOf(display.auto) - 1]; display.apply(); }
      if (graphics.meter && t - shown > 500) { shown = t; meter.textContent = `${Math.round(display.fps)} fps`; }
    }
    requestAnimationFrame(loop);
  };
  tick(0.016);
  loading.hidden = true;
  try { localStorage.setItem(LAST, id); } catch { /* private windows */ }
  if (query.has('manual')) Object.assign(window, { golf: { game, view, course, tick } });
  else requestAnimationFrame(loop);
}

/** Landmarks that only one course has, from src/courses/<id>.ts where there is one. */
async function scenery(id: string, course: Course) {
  const load = LANDMARKS[`./courses/${id}.ts`];
  return load ? [(await load()).build(course)] : [];
}
const LANDMARKS = import.meta.glob<{ build(course: Course): import('three').Object3D }>('./courses/*.ts');

function failed(e: unknown): void {
  console.error(e); loading.hidden = false;
  loading.textContent = e instanceof Error && /WebGL/i.test(e.message)
    ? 'This browser could not start 3D graphics. Try Chrome, Edge or Safari with hardware acceleration on.'
    : 'The course did not load. Check your connection and reload the page.';
}
open(pickCourse()).catch(failed);
