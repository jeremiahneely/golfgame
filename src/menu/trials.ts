import { LASTS, SIZES, coursesDriven, latestRuns, runs, runsOn, type Played } from '../net/board';
import { ENDINGS, bacText, clock, onPath, portion, type RunCard } from '../net/run';
import { WEATHER, weatherName, type WeatherId } from '../course/weather';
import { UNREACHED, courseName, dateOf, nameless } from './board';
import { box, el, segment } from './parts';

type View = 'fastest' | 'recent';
/** What is being looked at, kept while the game is open. */
const chosen = { course: '', only: '', weather: '', last: '10', size: '10' };
let view: View = 'fastest';
const MPH = 2.23694;

/** One run: its time if it got round, and how far it got if it did not. Time on and off the path is a bar as well as words. */
function row(r: RunCard, place: number, about: string[] = []): HTMLElement {
  const whole = r.ending === 'done', share = onPath(r), fill = el('i'), bar = box('track', fill); fill.style.transform = `scaleX(${share.toFixed(3)})`; bar.setAttribute('aria-hidden', 'true');
  const all = [...about, weatherName(r.weather, r.course), ...(r.bac ? [`BAC ${bacText(r)}`] : []), `${Math.round(share * 100)}% on the path`, `${clock(r.path)} on, ${clock(r.off)} off`, `Top ${Math.round((r.top / 10) * MPH)} mph`, ...(whole ? [] : [ENDINGS[r.ending]]), dateOf(r.at)];
  const total = whole ? box('total num', el('b', clock(r.time))) : box('total num', el('b', portion(r)), el('small', `in ${clock(r.time)}`));
  const li = box('rank', el('b', String(place), 'place num'), box('who', el('b', r.name), bar, el('small', all.join(' · '))), total); li.setAttribute('role', 'listitem'); return li;
}

/** The cart path time trials everybody has driven: the quickest on one course and then whoever got furthest, or the latest on any. */
export function trialBoard(named: (name: string) => void): HTMLElement {
  const root = box('leaders trials'), filters = box('filters'), note = el('p'), list = box('ranks'), pages = box('pages'); note.setAttribute('role', 'status'); list.setAttribute('role', 'list');
  let asked = 0, courses: Played[] = [], latest: RunCard[] = [], best: RunCard[] = [], page = 1;
  const select = (label: string, key: keyof typeof chosen, options: [string, string][], act: () => void): HTMLElement => {
    const s = el('select'), wrap = el('label'); for (const [v, t] of options) { const o = el('option', t); o.value = v; s.append(o); } if (!options.some(([v]) => v === chosen[key])) chosen[key] = options[0][0];
    s.value = chosen[key]; s.onchange = () => { chosen[key] = s.value; act(); }; wrap.append(el('span', label), s); return wrap;
  };
  const turnTo = (to: number, held = ''): void => {
    const size = Number(chosen.size), last = Math.max(1, Math.ceil(latest.length / size)); page = Math.min(to, last); note.textContent = latest.length ? '' : 'No time trials match.';
    list.replaceChildren(...latest.slice((page - 1) * size, page * size).map((r, i) => row(r, (page - 1) * size + i + 1, [courseName(r.course)])));
    const turn = (label: string, step: number, can: boolean) => { const b = el('button', label); b.disabled = !can; b.onclick = () => turnTo(page + step, label); return b; };
    pages.replaceChildren(...(last > 1 ? [turn('Previous', -1, page > 1), el('span', `Page ${page} of ${last} · ${latest.length} time trials`), turn('Next', 1, page < last)] : []));
    if (held) [...pages.querySelectorAll('button')].find((b) => b.textContent === held && !b.disabled)?.focus();
  };
  /** The best on one course, in any weather or in one kind: a time in the snow is not to be set beside one in the sun. */
  const rank = (): void => list.replaceChildren(...best.filter((r) => !chosen.weather || r.weather === chosen.weather).map((r, i) => row(r, i + 1)));
  const fill = async (): Promise<void> => {
    const turn = ++asked; note.textContent = 'Fetching the leaderboard.'; list.replaceChildren(); pages.replaceChildren();
    try {
      const got = await (view === 'recent' ? latestRuns(Number(chosen.last), chosen.only) : runsOn(chosen.course)); if (turn !== asked) return; note.textContent = '';
      if (view === 'recent') { latest = got; turnTo(1); } else { best = got; layout(); rank(); }
    } catch { if (turn === asked) note.textContent = UNREACHED; }
  };
  const layout = (): void => {
    const again = () => { void fill(); }, skies = (Object.keys(WEATHER) as WeatherId[]).filter((id) => best.some((r) => r.weather === id)), names = courses.map((c): [string, string] => [c.course, courseName(c.course)]);
    filters.replaceChildren(...(view === 'fastest' ? [select('Course', 'course', names, () => { chosen.weather = ''; again(); }), ...(skies.length > 1 ? [select('Weather', 'weather', [['', 'Any'], ...skies.map((id): [string, string] => [id, WEATHER[id].name])], rank)] : [])]
      : [select('Show last', 'last', LASTS.map((n): [string, string] => [String(n), `${n} time trials`]), again), select('Course', 'only', [['', 'All courses'], ...names], again), select('Per page', 'size', SIZES.map((n): [string, string] => [String(n), String(n)]), () => turnTo(1))]));
  };
  const open = async (): Promise<void> => {
    const turn = ++asked; note.textContent = 'Fetching the leaderboard.';
    try {
      courses = await coursesDriven(); if (turn !== asked) return;
      if (!courses.length) { note.textContent = 'Nobody has driven one yet. Start a round on a course with cart paths, walk to the cart on the first tee and drive off before you hit.'; return; }
      layout(); await fill();
    } catch { if (turn === asked) note.textContent = UNREACHED; }
  };
  const unnamed = runs.waiting.filter((r) => !r.name).length; if (unnamed) root.append(nameless(unnamed === 1 ? 'One time trial is waiting for your name.' : `${unnamed} time trials are waiting for your name.`, named, () => { void runs.send().then(open); }));
  const views = segment<View>('Show', [['fastest', 'Fastest'], ['recent', 'Recent']], view, (v) => { view = v; list.replaceChildren(); pages.replaceChildren(); if (courses.length) { layout(); void fill(); } else void open(); });
  root.append(views, filters, note, list, pages); void runs.send().then(open); return root;
}
