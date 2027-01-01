import { coursesDriven, runs, runsOn } from '../net/board';
import { ENDINGS, clock, onPath, portion, type RunCard } from '../net/run';
import { UNREACHED, courseName, dateOf, nameless } from './board';
import { box, el } from './parts';

/** The course being looked at, kept while the game is open. */
let chosen = '';
const MPH = 2.23694;

/** One run: its time if it got round, and how far it got if it did not. Time on and off the path is a bar as well as words. */
function row(r: RunCard, place: string): HTMLElement {
  const whole = r.ending === 'done', share = onPath(r), fill = el('i'), bar = box('track', fill); fill.style.transform = `scaleX(${share.toFixed(3)})`; bar.setAttribute('aria-hidden', 'true');
  const about = [`${Math.round(share * 100)}% on the path`, `${clock(r.path)} on, ${clock(r.off)} off`, `Top ${Math.round((r.top / 10) * MPH)} mph`, ...(whole ? [] : [ENDINGS[r.ending]]), dateOf(r.at)];
  const total = whole ? box('total num', el('b', clock(r.time))) : box('total num', el('b', portion(r)), el('small', `in ${clock(r.time)}`));
  const li = box('rank', el('b', place, 'place num'), box('who', el('b', r.name), bar, el('small', about.join(' · '))), total); li.setAttribute('role', 'listitem'); return li;
}

/** The cart path time trials everybody has driven on one course, the quickest first and then whoever got furthest. */
export function trialBoard(named: (name: string) => void): HTMLElement {
  const root = box('leaders trials'), filters = box('filters'), note = el('p'), list = box('ranks'); note.setAttribute('role', 'status'); list.setAttribute('role', 'list'); let asked = 0;
  const fill = async (): Promise<void> => {
    const turn = ++asked; note.textContent = 'Fetching the leaderboard.'; list.replaceChildren();
    try { const got = await runsOn(chosen); if (turn !== asked) return; note.textContent = ''; list.replaceChildren(...got.map((r, i) => row(r, String(i + 1)))); } catch { if (turn === asked) note.textContent = UNREACHED; }
  };
  const open = async (): Promise<void> => {
    const turn = ++asked; note.textContent = 'Fetching the leaderboard.';
    try {
      const courses = await coursesDriven(); if (turn !== asked) return;
      if (!courses.length) { note.textContent = 'Nobody has driven one yet. Start a round on a course with cart paths, walk to the cart on the first tee and drive off before you hit.'; return; }
      if (!courses.some((c) => c.course === chosen)) chosen = courses[0].course;
      const s = el('select'), wrap = el('label', ''); for (const c of courses) { const o = el('option', courseName(c.course)); o.value = c.course; s.append(o); } s.value = chosen; s.onchange = () => { chosen = s.value; void fill(); }; wrap.append(el('span', 'Course'), s); filters.replaceChildren(wrap);
      await fill();
    } catch { if (turn === asked) note.textContent = UNREACHED; }
  };
  const unnamed = runs.waiting.filter((r) => !r.name).length; if (unnamed) root.append(nameless(unnamed === 1 ? 'One time trial is waiting for your name.' : `${unnamed} time trials are waiting for your name.`, named, () => { void runs.send().then(open); }));
  root.append(filters, note, list); void runs.send().then(open); return root;
}
