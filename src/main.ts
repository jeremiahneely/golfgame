import './game/style.css';
import { Cart } from './actors/cart';
import { Golfer } from './actors/golfer';
import { Course } from './course/course';
import { Game } from './game/game';
import { CLUBS } from './physics/shot';
import { loadAssets, loadSounds } from './render/assets';
import { WorldView, type Quality } from './render/world';

const canvas = document.getElementById('view') as HTMLCanvasElement;
const loading = document.getElementById('loading')!;
const query = new URLSearchParams(location.search);

function pickQuality(): Quality {
  const asked = query.get('q');
  if (asked === 'low' || asked === 'medium' || asked === 'high') return asked;
  const touch = matchMedia('(pointer: coarse)').matches;
  if (touch) return Math.min(screen.width, screen.height) >= 700 ? 'medium' : 'low';
  return (navigator.hardwareConcurrency ?? 4) >= 8 ? 'high' : 'medium';
}
const paint = () => new Promise((r) => setTimeout(r, 30));

async function start(): Promise<void> {
  const quality = pickQuality();
  const bar = loading.querySelector('i')!;
  const assets = await loadAssets('dam9-6', quality !== 'low', (f) => { bar.style.width = `${f * 80}%`; });
  await paint();
  const course = new Course(assets.hole);
  bar.style.width = '88%'; await paint();
  const view = new WorldView(canvas, course, assets, quality);
  bar.style.width = '96%'; await paint();
  const golfer = new Golfer(assets.golfer, course), cart = new Cart();
  for (const c of CLUBS) golfer.setup(c.id, c.loft);
  view.addActor(golfer.group, 4.6, 0.95); view.addActor(cart.group, 5, 0.95); view.actorsReady();
  const game = new Game(course, view, canvas, golfer, cart, loadSounds());
  const resize = () => view.resize(innerWidth, innerHeight);
  addEventListener('resize', resize); resize();

  let last = performance.now(), pace = 16, held = 0, scale = 1, ceiling = 1;
  const tick = (dt: number) => { game.update(dt); view.render(dt, game.wind); };
  const loop = (t: number) => {
    const raw = (t - last) / 1000; last = t;
    tick(Math.min(0.05, Math.max(0.001, raw)));
    // Trade sharpness for smoothness on slower devices, and take it back when there is room.
    if (raw < 0.25) { pace += (raw * 1000 - pace) * 0.05; held++; }
    const resizeTo = (k: number) => { scale = k; held = 0; pace = 16; view.scaleResolution(k); resize(); };
    if (pace > 21 && held > 50 && scale > 0.5) { ceiling = scale * 0.95; resizeTo(Math.max(0.5, scale * 0.85)); }
    else if (pace < 17.5 && held > 400 && scale * 1.1 < ceiling) resizeTo(scale * 1.1);
    requestAnimationFrame(loop);
  };
  tick(0.016);
  loading.remove();
  if (query.has('manual')) Object.assign(window, { golf: { game, view, course, tick } });
  else requestAnimationFrame(loop);
}

start().catch((e: unknown) => {
  console.error(e);
  loading.textContent = e instanceof Error && /WebGL/i.test(e.message)
    ? 'This browser could not start 3D graphics. Try Chrome, Edge or Safari with hardware acceleration on.'
    : 'The hole did not load. Check your connection and reload the page.';
});
