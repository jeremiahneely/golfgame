import { CARDS } from '../course/catalogue';
import { WEATHER } from '../course/weather';
import { GROUNDS, PINS, dayWords, toPar } from '../game/rules';
import { HELP_NAMES, LASTS, SIZES, SORTS, browse, coursesPlayed, lengthOf, overOf, roundsOn, send, sign, waiting, type Card, type Page, type Played, type Sort } from '../net/board';
import { NAME, tidyName } from '../net/protocol';
import { cardGolferKey, cardGolferLabel, cardHandicap } from '../net/card';
import type { MenuData } from './data';
import { box, el, segment } from './parts';

/** What is being looked at, kept while the game is open. */
const chosen = { course: '', holes: '', golfer: '', weather: '', pins: '', ground: '', help: '', only: '', length: '', sort: 'best', last: '10', size: '10' };
type View = 'best' | 'recent' | 'all';
export const UNREACHED = 'The leaderboard could not be reached. It works at the game’s own web address.';
let view: View = 'best';
export const courseName = (id: string): string => CARDS.find((c) => c.id === id)?.name ?? id;
const spentOf = (c: Card): string => `${c.money}${c.spent % 1 ? c.spent.toFixed(2) : c.spent}`;
export const dateOf = (at: number): string => new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(new Date(at).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });

/** Asks for a name to put to rounds or runs that were finished without one. `then` follows once it is given. */
export function nameless(said: string, named: (name: string) => void, then: () => void): HTMLElement {
  const input = el('input'), go = el('button', 'Post'), slip = box('slip', el('p', said), box('slipname', input, go));
  input.maxLength = NAME; input.placeholder = 'Your name'; input.setAttribute('aria-label', 'Your name');
  const post = () => { const name = tidyName(input.value); if (!name) { input.focus(); return; } named(name); sign(name); slip.remove(); then(); };
  go.onclick = post; input.onkeydown = (e) => { if (e.key === 'Enter') post(); }; return slip;
}

/** The friends' leaderboard: the best on one course, the latest rounds, or all of them. `named` hears a name typed for rounds that were waiting for one. */
export function leaderboard(data: MenuData, named: (name: string) => void): HTMLElement {
  const root = box('leaders'), filters = box('filters'), list = box('ranks'), note = el('p'); note.setAttribute('role', 'status');
  const pages = box('pages');
  let rounds: Card[] = [], played: Played[] = [], asked = 0, page = 1;
  const select = (label: string, key: keyof typeof chosen, options: [string, string][], act: () => void) => {
    const s = el('select'), wrap = el('label'); for (const [v, t] of options) { const o = el('option', t); o.value = v; s.append(o); }
    if (!options.some(([v]) => v === chosen[key])) chosen[key] = options[0][0];
    s.value = chosen[key]; s.onchange = () => { chosen[key] = s.value; act(); }; wrap.append(el('span', label), s); return wrap;
  };
  /** One round. `place` is its number on the left, and `money` puts what was spent where the score usually is. */
  const rowOf = (c: Card, place: number, about: string[], money = false) => {
    const tee = data.courses[c.course]?.tees.find((t) => t.id === c.tee)?.name ?? c.tee;
    const all = [...about, cardGolferLabel(c), dayWords(c), `Caddie: ${HELP_NAMES[c.help]}`, ...(money ? [] : [`Spent ${spentOf(c)}`]), `${tee} tees`, dateOf(c.at)];
    const score = el('b', toPar(overOf(c)), overOf(c) < 0 ? 'under' : '');
    const total = money ? box('total num', el('b', spentOf(c)), el('small', `${toPar(overOf(c))} · ${c.strokes}`)) : box('total num', score, el('small', String(c.strokes)));
    const li = box('rank', el('b', String(place), 'place num'), box('who', el('b', c.name), el('small', all.join(' · '))), total); li.setAttribute('role', 'listitem'); return li;
  };
  const show = () => {
    const rows = rounds.filter((c) => lengthOf(c) === chosen.holes && (!chosen.golfer || cardGolferKey(c) === chosen.golfer) && (!chosen.weather || c.weather === chosen.weather) && (!chosen.pins || c.pins === chosen.pins) && (!chosen.ground || c.ground === chosen.ground) && (!chosen.help || c.help === chosen.help));
    note.textContent = rows.length ? '' : 'No rounds match.';
    let rank = 0;
    list.replaceChildren(...rows.map((c, i) => {
      // Level scores share a place.
      if (!i || overOf(c) !== overOf(rows[i - 1])) rank = i + 1;
      return rowOf(c, rank, []);
    }));
  };
  const turnButton = (label: string, to: number, can: boolean) => { const b = el('button', label); b.disabled = !can; b.onclick = () => { page = to; void turnTo(label); }; return b; };
  /** Fetches and shows one page of recent or all rounds. `held` is the button to keep the keyboard on. */
  const turnTo = async (held = '') => {
    const turn = ++asked, recent = view === 'recent', size = Number(chosen.size); note.textContent = 'Fetching the leaderboard.';
    let got: Page;
    try { got = await browse({ sort: recent ? 'new' : chosen.sort as Sort, last: recent ? Number(chosen.last) : 0, size, page, course: chosen.only, length: recent ? '' : chosen.length }); }
    catch { if (turn === asked) { list.replaceChildren(); pages.replaceChildren(); note.textContent = UNREACHED; } return; }
    if (turn !== asked) return;
    // A length that the course just chosen has no rounds of is let go.
    if (!recent && chosen.length && !got.lengths.includes(chosen.length)) { chosen.length = ''; await turnTo(held); return; }
    page = got.page; note.textContent = got.total ? '' : 'No rounds match.';
    if (!recent) narrow(got.lengths);
    list.replaceChildren(...got.rounds.map((c, i) => rowOf(c, (page - 1) * size + i + 1, [courseName(c.course), lengthOf(c)], !recent && (chosen.sort === 'most' || chosen.sort === 'least'))));
    const last = Math.max(1, Math.ceil(got.total / size)), where = el('span', `Page ${page} of ${last} · ${got.total} ${got.total === 1 ? 'round' : 'rounds'}`);
    pages.replaceChildren(...(got.total ? [turnButton('Previous', page - 1, page > 1), where, turnButton('Next', page + 1, page < last)] : []));
    if (held) [...pages.querySelectorAll('button')].find((b) => b.textContent === held && !b.disabled)?.focus();
  };
  /** A change of what is asked for starts again at the first page. */
  const again = () => { page = 1; void turnTo(); };
  const onlyCourse = () => select('Course', 'only', [['', 'All courses'], ...played.map((p): [string, string] => [p.course, courseName(p.course)])], again);
  const perPage = () => select('Per page', 'size', SIZES.map((n): [string, string] => [String(n), String(n)]), again);
  let holesList: HTMLElement | null = null;
  /** The lengths to choose from depend on the course, so this list is rebuilt when they change. */
  const narrow = (lengths: string[]) => {
    if (!holesList) return;
    const next = select('Holes', 'length', [['', 'Any'], ...lengths.map((h): [string, string] => [h, h])], again);
    if (next.textContent !== holesList.textContent) { const focused = holesList.contains(document.activeElement); holesList.replaceWith(next); holesList = next; if (focused) next.querySelector('select')!.focus(); }
  };
  const browsing = () => {
    if (view === 'recent') filters.replaceChildren(select('Show last', 'last', LASTS.map((n): [string, string] => [String(n), `${n} rounds`]), again), onlyCourse(), perPage());
    else {
      // A length chosen earlier stands until the first answer says which there are.
      holesList = select('Holes', 'length', [...new Set(['', chosen.length])].map((h): [string, string] => [h, h || 'Any']), again);
      filters.replaceChildren(select('Sort by', 'sort', Object.entries(SORTS).filter(([k]) => k !== 'new'), again), onlyCourse(), holesList, perPage());
    }
    again();
  };
  const layout = () => {
    const holes = [...new Set(rounds.map(lengthOf))];
    // Only what tells the rounds here apart is worth a list to choose from.
    const some = (label: string, key: 'weather' | 'pins' | 'ground', names: Record<string, { name: string }>) => {
      const seen = Object.keys(names).filter((id) => rounds.some((c) => c[key] === id)); if (seen.length < 2) { chosen[key] = ''; return []; }
      return [select(label, key, [['', 'Any'], ...seen.map((id): [string, string] => [id, names[id].name])], show)];
    };
    filters.replaceChildren(
      select('Course', 'course', played.map((p) => [p.course, courseName(p.course)]), () => { void open(); }),
      select('Holes', 'holes', holes.map((h) => [h, h]), show),
      select('Handicap', 'golfer', [['', 'Any'], ...[...new Map(rounds.map(c => [cardGolferKey(c), c])).values()].sort((a, b) => cardHandicap(a) - cardHandicap(b)).map((c): [string, string] => [cardGolferKey(c), cardGolferLabel(c)])], show),
      ...some('Weather', 'weather', WEATHER), ...some('Pins', 'pins', PINS), ...some('Conditions', 'ground', GROUNDS),
      select('Caddie help', 'help', [['', 'Any'], ...Object.entries(HELP_NAMES)], show));
  };
  const open = async () => {
    const turn = ++asked; note.textContent = 'Fetching the leaderboard.'; list.replaceChildren(); pages.replaceChildren();
    try {
      played = await coursesPlayed(); if (turn !== asked) return;
      if (!played.length) { filters.replaceChildren(); note.textContent = 'Nothing here yet. Finish a round to put the first score up.'; return; }
      if (view !== 'best') { browsing(); return; }
      if (!played.some((p) => p.course === chosen.course)) chosen.course = played[0].course;
      const got = await roundsOn(chosen.course); if (turn !== asked) return;
      rounds = got; layout(); show();
    } catch { if (turn === asked) { filters.replaceChildren(); note.textContent = UNREACHED; } }
  };
  // Rounds finished while there was no name, or no line, go up now.
  const unnamed = waiting().filter((c) => !c.name).length;
  if (unnamed) root.append(nameless(unnamed === 1 ? 'One finished round is waiting for your name.' : `${unnamed} finished rounds are waiting for your name.`, named, () => { void send().then(open); }));
  const views = segment<View>('Show', [['best', 'Best'], ['recent', 'Recent'], ['all', 'All rounds']], view, (v) => { view = v; filters.replaceChildren(); void open(); });
  list.setAttribute('role', 'list'); root.append(views, filters, note, list, pages);
  void send().then(open);
  return root;
}
