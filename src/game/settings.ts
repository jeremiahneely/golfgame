import { box, el, segment } from '../menu/parts';
import { graphicsMenu, type Display } from './graphicsMenu';
import { STANCES } from './cameras';
import { saveOptions, type Options } from './options';

type Page = 'game' | 'graphics' | 'credits';
const PAGES: [Page, string][] = [['game', 'Game'], ['graphics', 'Graphics'], ['credits', 'Credits']];
const HELP: Record<Options['help'], string> = {
  full: 'Adds the wind to the shot pattern, tells you what the shot plays, and draws the line of a putt.',
  numbers: 'Gives you distances, and leaves the wind and the read to you.', off: 'No numbers and no shot pattern. Just you and the hole.',
};
const SWING: Record<Options['swing'], string> = { drag: 'Pull back to the mark, then push up through the ball.', tap: 'Tap to start, tap at the mark, tap at the ball.' };
let last: Page = 'game';

/** Settings, the same from the menus and during play. `changed` hears which option was set. */
export function settingsPages(shell: { options: Options; display: Display }, courseCredits: string, changed: (k: keyof Options) => void, locked = false): HTMLElement {
  const o = shell.options, page = box('page'), root = box('settings');
  const pick = <K extends 'help' | 'swing' | 'between' | 'sound' | 'others' | 'stockUp' | 'tv' | 'cameras' | 'stance'>(k: K, label: string, choices: [Options[K], string][], hints?: Record<Options[K], string>) => {
    const hint = el('p', hints?.[o[k]] ?? '');
    return [segment<Options[K]>(label, choices, o[k], (v) => { o[k] = v; if (hints) hint.textContent = hints[v]; saveOptions(o); changed(k); }), ...(hints ? [hint] : [])];
  };
  const show = (p: Page) => {
    last = p;
    page.replaceChildren(...(p === 'game' ? [
      ...(locked ? [el('p', 'Help from the caddie is locked until this round ends.')] : pick('help', 'Help from the caddie', [['full', 'Full'], ['numbers', 'Numbers'], ['off', 'None']], HELP)),
      ...pick('swing', 'Swing by', [['drag', 'Dragging'], ['tap', 'Tapping']], SWING),
      ...pick('cameras', 'Cameras on your shots', [['tv', 'Broadcast'], ['own', 'Follow the ball']], { tv: 'Cut like golf on television, with cameras by the green and the fairway.', own: 'One view behind the shot, then one past where it lands.' }),
      ...pick('stance', 'Camera when you step up', STANCES.map(([k, name]) => [k, name]), { tv: 'The director picks a fixed broadcast camera for each shot.', line: 'Low behind the golfer, looking down the line.', face: 'Level with the golfer, from across the ball.', high: 'Up a tower behind the golfer.', own: 'Stays where it was while you planned the shot.' }),
      ...pick('between', 'Between shots', [['walk', 'Walk or drive'], ['skip', 'Skip to the ball']]),
      ...pick('others', 'Other golfers', [['on', 'On'], ['off', 'Off']], { on: 'Groups play ahead of you and behind you. Ask to play through, or hit into them.', off: 'You have the course to yourself.' }),
      ...pick('stockUp', 'Reminder to pack food and drink', [['on', 'On'], ['off', 'Off']], { on: 'On courses without carts, says before you tee off how far the next food and drink is.', off: 'No reminder.' }),
      ...pick('tv', 'Tournaments on television', [['full', 'Full'], ['shots', 'Shots only'], ['off', 'Off']], { full: 'A look at each hole, rivals holing out, and television cameras on your shots.', shots: 'Television cameras on your shots, and nothing in between.', off: 'The usual cameras, with the crowd and the leaderboard.' }),
      ...pick('sound', 'Sound', [['on', 'On'], ['off', 'Off']]),
    ] : p === 'graphics' ? [graphicsMenu(shell.display)] : [
      el('p', courseCredits), el('p', 'Golfer: MakeHuman. Hair: Blender hair nodes.'), el('p', 'Sky, leaves, sand, rock and dry grass: Poly Haven. Tree shapes: EZ-Tree.'), el('p', 'Birdsong: National Park Service and U.S. Fish and Wildlife Service. Other recorded sounds: see the full audio credits.'), audioCredits(),
      el('p', 'Courses are drawn from public surveys and maps. Realm Golf+ is not connected with the clubs shown.'), relayCheck(),
    ]));
  };
  const tabs = segment('Settings', PAGES, last, show); tabs.classList.add('tabs'); root.append(tabs, page); show(last);
  return root;
}

/** Whether voices can be relayed when two phones cannot reach each other. Kept down here because hardly anybody needs it. */
function relayCheck(): HTMLElement {
  const b = el('button', 'Check voice relay'), said = el('p'), root = box('relay', b, said); said.setAttribute('role', 'status');
  b.onclick = async () => {
    b.disabled = true; said.textContent = 'Checking.';
    try { const r = await fetch(new URL('/api/voice', location.href)), text = await r.text(); if (!r.ok || !text.startsWith('Voice relay')) throw new Error(); said.textContent = text; } catch { said.textContent = 'The game’s server could not be reached.'; }
    b.disabled = false;
  };
  return root;
}

/** Recording credits, source links and individual licenses. */
function audioCredits(): HTMLElement { const a = el('a', 'Audio recording sources and licenses'); a.href = './assets/sounds-CREDITS.txt'; a.target = '_blank'; a.rel = 'noopener'; return a; }
