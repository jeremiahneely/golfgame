import { CARDS } from '../course/catalogue';
import { WEATHER } from '../course/weather';
import { GROUNDS, PINS, dayWords, toPar } from '../game/rules';
import { HELP_NAMES, coursesPlayed, overOf, roundsOn, send, sign, waiting, type Card, type Played } from '../net/board';
import { NAME, tidyName } from '../net/protocol';
import { levelHandicap, levelName } from '../physics/player';
import type { MenuData } from './data';
import { box, el } from './parts';

/** What is being looked at, kept while the game is open. */
const chosen = { course: '', holes: '', golfer: '', weather: '', pins: '', ground: '', help: '' };
const PARTS: Record<Card['part'], string> = { all: '', front: 'Front nine', back: 'Back nine' };
/** 9 and 18 holes, and either nine of an 18, are never ranked against each other. */
const lengthOf = (c: Card): string => PARTS[c.part] || `${c.holes} holes`;

/** The friends' leaderboard, a course at a time. `named` hears a name typed for rounds that were waiting for one. */
export function leaderboard(data: MenuData, named: (name: string) => void): HTMLElement {
  const root = box('leaders'), filters = box('filters'), list = box('ranks'), note = el('p'); note.setAttribute('role', 'status');
  let rounds: Card[] = [], played: Played[] = [], asked = 0;
  const select = (label: string, key: keyof typeof chosen, options: [string, string][], act: () => void) => {
    const s = el('select'), wrap = el('label'); for (const [v, t] of options) { const o = el('option', t); o.value = v; s.append(o); }
    if (!options.some(([v]) => v === chosen[key])) chosen[key] = options[0][0];
    s.value = chosen[key]; s.onchange = () => { chosen[key] = s.value; act(); }; wrap.append(el('span', label), s); return wrap;
  };
  const show = () => {
    const rows = rounds.filter((c) => lengthOf(c) === chosen.holes && (!chosen.golfer || c.golfer === chosen.golfer) && (!chosen.weather || c.weather === chosen.weather) && (!chosen.pins || c.pins === chosen.pins) && (!chosen.ground || c.ground === chosen.ground) && (!chosen.help || c.help === chosen.help));
    note.textContent = rows.length ? '' : 'No rounds match.';
    let rank = 0;
    list.replaceChildren(...rows.map((c, i) => {
      // Level scores share a place.
      if (!i || overOf(c) !== overOf(rows[i - 1])) rank = i + 1;
      const tee = data.courses[c.course]?.tees.find((t) => t.id === c.tee)?.name ?? c.tee;
      const about = [levelName(c.golfer), dayWords(c), `Caddie: ${HELP_NAMES[c.help]}`, `Spent ${c.money}${c.spent % 1 ? c.spent.toFixed(2) : c.spent}`, `${tee} tees`, new Date(c.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })];
      const li = box('rank', el('b', String(rank), 'place num'), box('who', el('b', c.name), el('small', about.join(' · '))), box('total num', el('b', toPar(overOf(c)), overOf(c) < 0 ? 'under' : ''), el('small', String(c.strokes)))); li.setAttribute('role', 'listitem'); return li;
    }));
  };
  const layout = () => {
    const holes = [...new Set(rounds.map(lengthOf))];
    // Only what tells the rounds here apart is worth a list to choose from.
    const some = (label: string, key: 'weather' | 'pins' | 'ground', names: Record<string, { name: string }>) => {
      const seen = Object.keys(names).filter((id) => rounds.some((c) => c[key] === id)); if (seen.length < 2) { chosen[key] = ''; return []; }
      return [select(label, key, [['', 'Any'], ...seen.map((id): [string, string] => [id, names[id].name])], show)];
    };
    filters.replaceChildren(
      select('Course', 'course', played.map((p) => [p.course, CARDS.find((c) => c.id === p.course)?.name ?? p.course]), () => { void open(); }),
      select('Holes', 'holes', holes.map((h) => [h, h]), show),
      select('Handicap', 'golfer', [['', 'Any'], ...[...new Set(rounds.map((c) => c.golfer))].sort((a, b) => levelHandicap(a) - levelHandicap(b)).map((id): [string, string] => [id, levelName(id)])], show),
      ...some('Weather', 'weather', WEATHER), ...some('Pins', 'pins', PINS), ...some('Conditions', 'ground', GROUNDS),
      select('Caddie help', 'help', [['', 'Any'], ...Object.entries(HELP_NAMES)], show));
  };
  const open = async () => {
    const turn = ++asked; note.textContent = 'Fetching the leaderboard.'; list.replaceChildren();
    try {
      played = await coursesPlayed(); if (turn !== asked) return;
      if (!played.length) { filters.replaceChildren(); note.textContent = 'Nothing here yet. Finish a round to put the first score up.'; return; }
      if (!played.some((p) => p.course === chosen.course)) chosen.course = played[0].course;
      const got = await roundsOn(chosen.course); if (turn !== asked) return;
      rounds = got; layout(); show();
    } catch { if (turn === asked) { filters.replaceChildren(); note.textContent = 'The leaderboard could not be reached. It works at the game’s own web address.'; } }
  };
  // Rounds finished while there was no name, or no line, go up now.
  const unnamed = waiting().filter((c) => !c.name).length;
  if (unnamed) {
    const input = el('input'), go = el('button', 'Post'), form = box('slipname', input, go), box_ = box('slip', el('p', unnamed === 1 ? 'One finished round is waiting for your name.' : `${unnamed} finished rounds are waiting for your name.`), form);
    input.maxLength = NAME; input.placeholder = 'Your name'; input.setAttribute('aria-label', 'Your name');
    const post = () => { const name = tidyName(input.value); if (!name) { input.focus(); return; } named(name); sign(name); box_.remove(); void send().then(open); };
    go.onclick = post; input.onkeydown = (e) => { if (e.key === 'Enter') post(); }; root.append(box_);
  }
  list.setAttribute('role', 'list'); root.append(filters, note, list);
  void send().then(open);
  return root;
}
