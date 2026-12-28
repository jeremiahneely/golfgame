// First, so that saves brought from the old address are in place before anything reads them.
import { leaving } from './move';
import './style.css';
import { installNoTapZoom } from './noTapZoom';
import type { Start } from './game/game';
import type { Display } from './game/graphicsMenu';
import { Sound } from './game/audio';
import { loadOptions } from './game/options';
import { CARDS } from './course/catalogue';
import { Menu } from './menu/menu';
import { fetchEarth } from './menu/globe';
import { CODE, tidyCode } from './net/protocol';
import { QUALITIES, detect, loadGraphics, saveGraphics, type Quality } from './render/graphics';

// Opens the menus at once. The 3D game is fetched behind them, and a course only when one is chosen.

// All iOS browsers use WebKit, including iPadOS when it presents a desktop UA.
if (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) installNoTapZoom(document);

const query = new URLSearchParams(location.search), asked = query.get('q') as Quality | null, course = CARDS.find((c) => c.id === query.get('course'));
const graphics = loadGraphics(), options = loadOptions();
if (asked && QUALITIES.includes(asked)) graphics.preset = asked;
const display: Display = { graphics, auto: detect(), fps: 0, drawn: null, apply: () => saveGraphics(graphics) };

const engine = () => import('./main');
// The game's files are large. They wait for the small pictures of the earth, so the globe is not stuck behind them.
const behind = fetchEarth().then(engine);
const sound = new Sound(behind.then((e) => e.loadSounds())); sound.muted = options.sound === 'off';

const menu = new Menu({ options, display }, async (id, start, progress) => {
  // Browsers only let sound start from a tap, so this comes before anything slow.
  sound.unlock();
  const { play, pause } = await engine();
  await play(id, start, { options, display, leave: (to) => { pause(); menu.open(to === 'setup' ? 'setup' : to === 'room' ? 'friends' : to === 'career' ? 'career' : 'home'); }, restart: (again, from) => { void menu.play(again, from); } }, sound, progress);
}, (muted) => sound.setMuted(muted));

// Every update gives the game's files new names, so a page left open across one can ask for a file that is gone. Only the new page can go on.
const renew = async (): Promise<void> => {
  const script = document.querySelector<HTMLScriptElement>('script[type=module][src]')?.getAttribute('src'); if (!script) return;
  const page = await fetch(location.href, { cache: 'no-store' }).then((r) => (r.ok ? r.text() : '')).catch(() => ''); if (!page.includes('<script') || page.includes(script)) return;
  if (menu.idle) location.reload();
};
addEventListener('vite:preloadError', () => { void renew(); });

const code = tidyCode(query.get('join') ?? '');
// On the way to the new address there is nothing to open here.
if (leaving) { /* gone */ }
else if (code.length === CODE) menu.invited(code);
else if (course && query.has('manual')) {
  // Straight to a tee, for scripted play.
  const hole = Number(query.get('hole')); if (hole) options.hole = hole;
  void menu.play(course.id, (hole ? 'hole' : 'round') satisfies Start);
} else {
  menu.open(course ? 'courses' : 'home', course?.id);
  behind.then((e) => e.prepare()).catch(() => { /* asked for again, and reported, when play starts */ });
}
