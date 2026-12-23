import { box, el } from '../menu/parts';
import { toPar } from '../game/rules';
import type { TourEvent } from './events';
import { YOU, placed, type Row } from './tournament';

/** The strip along the bottom of the picture: who is playing, where they stand and what this is. */
export interface Lower { name: string; from?: string; place?: string; total?: number; line: string }

const HANDLES = ['bogeybarb', 'four_putt_phil', 'divotdaddy', 'nm_golf_nut', 'slicequeen', 'range_rat505', 'birdiebuzz', 'cartpathcarl', 'mulliganmike', 'tinacupp', 'shankopotamus', 'greenside_g', 'ricos_putter', 'hosel_rocket', 'lowerbackpain'];
/** What people type under a phone's video of a local event. */
const SAID = {
  hello: ['who’s this up now', 'just got here, what’d I miss', 'love this hole', 'is that the parking lot behind you', 'turn the camera sideways', 'my uncle is playing in this', 'go get em', 'wind sounds rough'],
  swing: ['here we go', 'smooth', 'that sounded good', 'tempo', 'send it', 'fore??', 'wait where did it go', 'zoom in'],
  good: ['LETS GO', 'ohhh my', 'best shot of the day', 'who IS this', 'clip that', 'tour player confirmed', '👏👏👏', 'that’s filthy', 'no way'],
  bad: ['oof', 'been there', 'happens to all of us', 'ouch', 'that’s me every saturday', 'shake it off', 'club’s fault', 'cart path would’ve helped'],
  wet: ['RIP that ball', 'splash', 'somebody get a snorkel', 'nooooo', 'those are $5 each'],
  hit: ['is that guy ok', 'did you SEE that', 'fore!!', 'free golf lesson', 'lawsuit incoming'],
} as const;
export type Mood = keyof typeof SAID;

/** A total the way golf broadcasts write it. */
export const score = (n: number): string => toPar(n).replace('-', '−');
const cell = (tag: 'b' | 'em' | 'span' | 'i', text: string, className = ''): HTMLElement => el(tag, text, className);

/** Everything laid over the picture during a tournament: a network's graphics for a big event, a phone's livestream for a small one. */
export class Broadcast {
  readonly root = box('tv'); private readonly bug = box('bug'); private readonly leaders = el('button', '', 'leaders'); private readonly lower = box('lower3'); private readonly title = box('title'); private readonly chat = box('chat'); private readonly skip = el('p', matchMedia('(pointer: coarse)').matches ? 'Tap to skip' : 'Click to skip', 'skip');
  private readonly local: boolean; private key = ''; private viewers = 9 + Math.floor(Math.random() * 14); private readonly watching = el('span', ''); private next = 0; private readonly queue: { at: number; mood: Mood }[] = []; private time = 0; private readonly recent: string[] = [];

  constructor(event: TourEvent, private readonly me: string, private readonly holes: number, open: () => void) {
    this.local = event.tier === 'local'; const s = this.root.style; s.setProperty('--main', event.main); s.setProperty('--tv', event.ink); s.setProperty('--mark', event.mark); this.root.dataset.tier = event.tier; this.root.classList.toggle('classic', !!event.classic);
    this.bug.append(...(this.local ? [cell('i', 'LIVE'), this.watching, cell('b', event.channel)] : [cell('b', event.channel), cell('i', 'LIVE')]));
    this.leaders.setAttribute('aria-label', 'Leaderboard'); this.leaders.onclick = () => { this.leaders.blur(); open(); }; this.lower.hidden = this.title.hidden = this.skip.hidden = true; this.chat.setAttribute('aria-hidden', 'true');
    this.root.append(this.bug, this.leaders, this.title, this.chat, this.lower, this.skip); this.count();
  }
  private count(): void { this.watching.textContent = `${this.viewers} watching`; }
  private name(r: Row): string { return r.you ? this.me : r.short; }

  /** The top of the leaderboard and the player, who may be further down it. */
  board(rows: readonly Row[]): void {
    const me = rows.find((r) => r.you)!, top = rows.slice(0, 5), list = top.includes(me) ? top : [...top.slice(0, 4), me], key = JSON.stringify(list.map((r) => [r.id, r.place, r.total, r.thru])); if (key === this.key) return; this.key = key;
    const lead = rows.find((r) => !r.you)!, behind = me.total - Math.min(...rows.map((r) => r.total)), short = el('p', '', 'brief');
    // Phones have room for one line.
    short.append(cell('b', placed(me)), cell('em', score(me.total), me.total < 0 ? 'under' : ''), cell('span', me.place === 1 ? (me.tied ? 'Tied for the lead' : `${lead.total - me.total} ahead`) : `${behind} back`));
    const table = el('ol'); for (const r of list) { const li = el('li', '', r.id === YOU ? 'you' : ''); li.append(cell('i', placed(r)), cell('b', this.name(r)), cell('em', score(r.total), r.total < 0 ? 'under' : ''), cell('span', r.thru ? (r.thru >= this.holes ? 'F' : String(r.thru)) : '–')); table.append(li); }
    this.leaders.replaceChildren(cell('b', this.local ? 'Scores' : 'Leaders', 'head'), table, short);
  }
  /** Shows the strip, or takes it away. */
  strip(l: Lower | null): void {
    this.lower.hidden = !l; if (!l) return; const who = box('who', cell('b', l.name)); if (l.from) who.append(cell('span', l.from)); const right = box('at'); if (l.place) right.append(cell('i', l.place)); if (l.total !== undefined) right.append(cell('em', score(l.total), l.total < 0 ? 'under' : ''));
    this.lower.replaceChildren(who, right, el('p', l.line));
  }
  /** A card across the picture at the start of a hole. */
  card(t: { over: string; title: string; facts: string[] } | null): void { this.title.hidden = !t; if (t) this.title.replaceChildren(el('p', t.over, 'over'), cell('b', t.title), box('facts', ...t.facts.map((f) => cell('span', f)))); }
  /** While a camera other than the player's own is on, the usual controls make way. `skip` offers the way past it. */
  filming(on: boolean, skip = false): void { this.root.classList.toggle('on', on); document.getElementById('ui')?.classList.toggle('filming', on); this.skip.hidden = !skip; if (!on) { this.strip(null); this.card(null); } }

  /** Something happened that people under a livestream will have a view on. */
  stir(mood: Mood, n = 2): void { if (!this.local) return; for (let i = 0; i < n; i++) this.queue.push({ at: this.time + 0.3 + i * (0.5 + Math.random() * 0.8), mood }); this.viewers = Math.max(6, this.viewers + (mood === 'good' || mood === 'hit' ? 2 + Math.floor(Math.random() * 6) : Math.floor(Math.random() * 4) - 2)); this.count(); }
  update(dt: number): void {
    if (!this.local) return; this.time += dt; this.next -= dt; if (this.next < 0) { this.next = 7 + Math.random() * 12; this.queue.push({ at: this.time, mood: 'hello' }); }
    while (this.queue.length && this.queue[0].at <= this.time) { const { mood } = this.queue.shift()!, list = SAID[mood].filter((s) => !this.recent.includes(s)), said = list[Math.floor(Math.random() * list.length)] ?? SAID[mood][0]; this.recent.push(said); if (this.recent.length > 6) this.recent.shift(); const p = el('p'); p.append(cell('b', HANDLES[Math.floor(Math.random() * HANDLES.length)]), said); this.chat.append(p); while (this.chat.childElementCount > 4) this.chat.firstElementChild!.remove(); }
  }
  close(): void { this.filming(false); this.root.remove(); }
}

/** The leaderboard in full, or its top `n` with the player's own neighbourhood. */
export function leaderboard(rows: readonly Row[], me: string, event: TourEvent, n = Infinity, line: number | null = null, holes = 18): HTMLElement {
  const table = el('table', '', 'leaderboard num'), at = rows.findIndex((r) => r.you), show = rows.map((r, i) => ({ r, i })).filter(({ i }) => i < n || Math.abs(i - at) < 2), head = el('tr'); for (const h of ['', 'Player', 'Total', 'Today', 'Thru']) head.append(el('th', h)); table.append(head); let last = -1, cut = false;
  for (const { r, i } of show) {
    if (i > last + 1) { const gap = el('tr', '', 'gap'), d = el('td', '···'); d.colSpan = 5; gap.append(d); table.append(gap); } last = i;
    if (line !== null && !cut && r.total > line) { cut = true; const tr = el('tr', '', 'cut'), d = el('td', `Cut at ${score(line)}`); d.colSpan = 5; tr.append(d); table.append(tr); }
    const tr = el('tr', '', r.you ? 'you' : ''), who = el('td', r.you ? me : r.name); if (!r.you && r.from) who.append(el('small', r.from)); tr.append(el('td', placed(r)), who, el('td', score(r.total), r.total < 0 ? 'under' : ''), el('td', r.thru ? score(r.today) : '–'), el('td', r.thru >= holes ? 'F' : r.thru ? String(r.thru) : '–')); table.append(tr);
  }
  const out = box('boardbox', table); out.style.setProperty('--main', event.tier === 'local' ? '#2b2f36' : event.main); return out;
}
