import { CARDS, type Card } from '../course/catalogue';
import type { Start } from '../game/game';
import type { Display } from '../game/graphicsMenu';
import { loadMini, miniCard, miniOver, miniRecord, type MiniRound } from '../game/minigolf';
import { DRILLS, record, saveOptions, type Options } from '../game/options';
import { holesOf, loadRound, overPar, scorecard, type Part, type Round } from '../game/round';
import { DAYS, nth, toPar, type DayId, type WindPreset } from '../game/rules';
import { settingsPages } from '../game/settings';
import { PLAYERS, playerBy } from '../physics/player';
import { courseMap, miniMap, practiceMap } from './courseMap';
import type { AreaInfo, CourseInfo, MenuData } from './data';
import json from './menu-data.json';
import { arrows, box, buttons, el, segment, wordmark, type Choice } from './parts';
import { Backdrop, thumb } from './pictures';

const DATA = json as unknown as MenuData;
type Screen = 'home' | 'courses' | 'mini' | 'setup' | 'golfer' | 'records' | 'settings';
/** Loads a course and starts play, reporting how far it has got from 0 to 1. */
export type Launch = (course: string, start: Start, progress: (f: number) => void) => Promise<void>;

const TIPS = [
  'Every shot has a pattern, not a point. Aim so the whole pattern stays out of trouble.', 'The wind card shows which way the ball will be pushed. A knockdown stays under most of it.',
  'Thin mountain air carries the ball further. Trust the yardage on the club, not the one you know from home.', 'From deep rough, take a lofted club and get back in play.',
  'Open the yardage book before you pick a club. The best miss is easier to see from above.', 'Walk up to the green before a long putt. The slope shows better from the low side.',
  'Leave the cart on the path near greens and bunkers. Ruts stay for the whole round.', 'Pitch marks repair themselves when you walk past them on the green.', 'Middle of the green is never a bad target.',
];

/** Everything before and after play: the title, choosing a course and setting up, golfers, records and settings. */
export class Menu {
  private readonly root = document.getElementById('menu')!;
  private readonly body = box('screen');
  private readonly backdrop = new Backdrop();
  private screen: Screen | 'loading' = 'home';
  private card: Card;
  /** What a course is being chosen for. */
  private mode: 'round' | 'hole' | 'practice' = 'round';
  private tip = Math.floor(Math.random() * TIPS.length);

  constructor(private readonly shell: { options: Options; display: Display }, private readonly launch: Launch, private readonly mute: (muted: boolean) => void) {
    this.root.replaceChildren(this.backdrop.element, this.body);
    // No course is the default: with nothing played yet, the title picture picks one.
    this.card = this.latest()?.card ?? CARDS[Math.floor(Math.random() * CARDS.length)];
    addEventListener('keydown', (e) => {
      if (this.root.hidden) return;
      if (e.code === 'Escape') { this.back(); return; }
      arrows(this.root, e);
    });
  }

  open(screen: Screen, course?: string): void {
    this.root.hidden = false; this.screen = screen; if (course) this.card = CARDS.find((c) => c.id === course) ?? this.card;
    this.root.dataset.screen = screen;
    if (screen === 'home') this.backdrop.tour(this.card.id); else this.backdrop.show(this.card.id, screen === 'courses' || screen === 'setup' || screen === 'mini' ? 'view' : 'golfer');
    this.body.replaceChildren(...{ home: () => this.home(), courses: () => this.courses(), mini: () => this.mini(), setup: () => this.setup(), golfer: () => this.golfer(), records: () => this.records(), settings: () => this.settings() }[screen]());
    this.body.scrollTop = 0;
    this.body.querySelector<HTMLElement>('[data-first]')?.focus({ preventScroll: true });
  }
  private back(): void { if (this.screen !== 'home' && this.screen !== 'loading') this.open(this.screen === 'setup' ? 'courses' : 'home'); }

  async play(course: string, start: Start): Promise<void> {
    this.card = CARDS.find((c) => c.id === course)!;
    const bar = el('i'), info = this.info, putter = start === 'mini' || (typeof start === 'object' && 'mini' in start), hole = start === 'practice' || start === 'mini' || (typeof start === 'object' && 'mini' in start) ? null : start === 'hole' ? info.holes[this.shell.options.hole - 1] : start === 'round' ? holesOf(info.holes, this.shell.options.part)[0] : holesOf(info.holes, start.part)[start.scores.length];
    this.screen = 'loading'; this.root.hidden = false; this.root.dataset.screen = 'loading'; this.backdrop.show(course, 'view');
    const track = box('progress', bar); track.setAttribute('role', 'progressbar'); track.setAttribute('aria-label', 'Loading the course');
    this.body.replaceChildren(wordmark(), box('lower', el('h2', this.card.name), el('p', hole ? `On the way to the ${nth(hole.number)}${hole.name ? `, ${hole.name}` : ''}. Par ${hole.par}.` : putter ? 'On the way to the mini golf.' : `On the way to the ${this.area.name.toLowerCase()}.`), track, el('p', TIPS[this.tip++ % TIPS.length], 'tip')));
    try {
      await this.launch(course, start, (f) => { bar.style.transform = `scaleX(${f})`; track.setAttribute('aria-valuenow', String(Math.round(f * 100))); });
      this.root.hidden = true; this.backdrop.rest(); this.body.replaceChildren();
    } catch (e) {
      console.error(e);
      const graphics = e instanceof Error && /WebGL/i.test(e.message);
      this.body.replaceChildren(wordmark(), box('lower', el('h2', graphics ? 'No 3D graphics' : 'The course did not load'), el('p', graphics ? 'This browser could not start 3D graphics. Try Chrome, Edge or Safari with hardware acceleration on.' : 'Check your connection and try again.'),
        buttons([{ label: 'Back to the menu', act: () => this.open('home') }, { label: 'Try again', go: true, act: () => { void this.play(course, start); } }])));
    }
  }

  /** The part of the practice ground last chosen, or the first this course has. */
  private get area(): AreaInfo { const { areas } = this.info.practice; return areas.find((a) => a.kind === this.shell.options.area) ?? areas[0]; }
  private get info(): CourseInfo { return DATA.courses[this.card.id]; }
  private saved(card: Card): Round | null { return loadRound(card.id, DATA.courses[card.id].holes); }
  /** The unfinished round played most recently, on any course. */
  private latest(): { card: Card; round: Round } | null {
    return CARDS.flatMap((card) => { const round = this.saved(card); return round ? [{ card, round }] : []; }).sort((a, b) => (b.round.at ?? 0) - (a.round.at ?? 0))[0] ?? null;
  }
  private where(card: Card, r: Round): string { const all = DATA.courses[card.id].holes; const over = overPar(all, r); return `${nth(holesOf(all, r.part)[r.scores.length].number)} hole, ${over ? toPar(over) : 'level par'}`; }
  private header(title: string): HTMLElement {
    const back = el('button', '', 'back'); back.setAttribute('aria-label', 'Back'); back.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>'; back.onclick = () => this.back();
    const h = el('header'); h.append(back, el('h1', title), wordmark()); return h;
  }

  // ------------------------------------------------------------------ screens

  private home(): Node[] {
    const now = this.latest(), who = playerBy(this.shell.options.player);
    const nav = el('nav'), item = (label: string, hint: string, act: () => void) => { const b = el('button', label); if (hint) b.append(el('small', hint)); b.onclick = act; b.onpointerenter = (e) => { if (e.pointerType === 'mouse') b.focus({ preventScroll: true }); }; if (!nav.childElementCount) b.dataset.first = ''; nav.append(b); };
    if (now) item('Continue', `${now.card.name}, ${this.where(now.card, now.round)}`, () => { void this.play(now.card.id, now.round); });
    item('Play a round', `${CARDS.length} real courses`, () => { this.mode = 'round'; this.open('courses'); });
    item('Play one hole', 'Any hole, any pin', () => { this.mode = 'hole'; this.open('courses'); });
    item('Practice', 'Range, putting and chipping', () => { this.mode = 'practice'; this.open('courses'); });
    const putt = this.miniCard, half = putt && this.savedMini(putt);
    if (putt) item('Mini golf', half ? `On the ${nth(half.mini.length + 1)} at ${putt.name}` : `18 holes at ${putt.name}`, () => { this.card = putt; this.open('mini'); });
    item('Golfer', who.label, () => this.open('golfer'));
    item('Records', '', () => this.open('records')); item('Settings', '', () => this.open('settings'));
    return [wordmark('h1'), nav];
  }

  /** The course that has mini golf beside it. */
  private get miniCard(): Card | undefined { return CARDS.find((c) => DATA.courses[c.id].mini); }
  private savedMini(c: Card): MiniRound | null { return loadMini(c.id, DATA.courses[c.id].mini!.holes.length); }
  private mini(): Node[] {
    const c = this.card, m = this.info.mini!, pars = m.holes.map((h) => h.par), saved = this.savedMini(c), best = this.shell.options.bests[miniRecord(c.id)], about = box('about'), sheet = box('sheet');
    about.append(el('h2', 'Eighteen holes, one club'), el('p', 'The carpets beside the clubhouse, measured from a laser survey. Bank it off the kerbs, thread the house and mind the boulders.'), el('p', 'Six strokes is the most a hole can cost. Leaving the carpet costs one.'),
      stats([['Holes', String(pars.length)], ['Par', String(pars.reduce((a, b) => a + b))], ['Your best', best === undefined ? 'None yet' : toPar(best)]]));
    sheet.append(miniMap(m), miniCard(pars, saved?.mini ?? null));
    const start: Choice = { label: saved ? 'Start again' : 'Play', go: !saved, act: () => { void this.play(c.id, 'mini'); } }, over = saved && miniOver(pars, saved.mini);
    const foot = buttons([...(saved ? [{ label: 'Continue', hint: `${nth(saved.mini.length + 1)} hole, ${over ? toPar(over) : 'level par'}`, go: true, act: () => { void this.play(c.id, saved); } }] : []), start]); foot.querySelector('button')!.dataset.first = '';
    return [this.header('Mini golf'), box('split', about, sheet), box('foot', foot)];
  }

  private courses(): Node[] {
    const about = box('about'), strip = box('strip'), act = box('foot');
    const pick = (c: Card) => {
      this.card = c; const d = this.info, r = this.saved(c); this.backdrop.show(c.id, 'view');
      strip.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.id === c.id)));
      about.replaceChildren(el('h2', c.name), el('p', c.place, 'place'), el('p', c.blurb), this.mode === 'practice' ? ground(d) : stats([['Holes', String(c.holes)], ['Par', String(c.par)], ['Yards', c.yards.toLocaleString('en-US')], ['Elevation', `${d.elevation.toLocaleString('en-US')} ft`]]));
      const next: Choice = { label: this.mode === 'practice' ? 'Set up practice' : this.mode === 'hole' ? 'Choose a hole' : r ? 'New round' : 'Set up round', go: this.mode !== 'round' || !r, act: () => { if (this.mode === 'hole') this.shell.options.hole = d.signature; this.open('setup'); } };
      act.replaceChildren(buttons([...(r && this.mode === 'round' ? [{ label: 'Continue', hint: this.where(c, r), go: true, act: () => { void this.play(c.id, r); } }] : []), next]));
    };
    for (const c of CARDS) {
      const b = el('button', '', 'tile'); b.dataset.id = c.id; b.append(thumb(c.id), el('span', c.name)); b.onclick = () => pick(c); if (c === this.card) b.dataset.first = ''; strip.append(b);
    }
    pick(this.card);
    requestAnimationFrame(() => strip.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' }));
    return [this.header('Choose a course'), box('course', about), strip, act];
  }

  private setup(): Node[] {
    const practice = this.mode === 'practice', single = this.mode === 'hole';
    const o = this.options(), d = this.info, long = d.holes.length > 9, form = box('form'), sheet = box('sheet');
    const tell = () => {
      saveOptions(o);
      const tee = d.tees.findIndex((t) => t.id === o.tee), card = d.holes.map((h) => ({ number: h.number, par: h.par, yards: h.yards[tee] }));
      if (practice) {
        const a = this.area; sheet.replaceChildren(practiceMap(d, a.kind, (k) => { o.area = k; draw(); }), el('h2', a.name), el('p', a.hint));
      } else if (single) {
        const h = d.holes[o.hole - 1];
        sheet.replaceChildren(courseMap(d, [h.number], (n) => { o.hole = n; draw(); }), el('h2', h.name ? `${nth(h.number)}, ${h.name}` : `${nth(h.number)} hole`), stats([['Par', String(h.par)], ['Yards', String(h.yards[tee])], ['Difficulty', `${h.index} of ${d.holes.length}`]]));
      } else {
        const holes = holesOf(card, o.part), best = o.bests[record(d.id, o)];
        sheet.replaceChildren(courseMap(d, holes.map((h) => h.number)), scorecard(holes, null), stats([['Par', String(holes.reduce((n, h) => n + h.par, 0))], ['Yards', holes.reduce((n, h) => n + h.yards, 0).toLocaleString('en-US')], ['Your best', best === undefined ? 'None yet' : toPar(best)]]));
      }
    };
    const pick = <K extends keyof Options>(k: K, label: string, choices: readonly (readonly [string, string])[], hint?: () => string) => {
      const p = el('p', hint?.() ?? ''), row = segment(label, choices, String(o[k]), (v) => { (o as unknown as Record<string, unknown>)[k] = k === 'hole' ? Number(v) : v; p.textContent = hint?.() ?? ''; tell(); });
      return hint ? [row, p] : [row];
    };
    const wind = () => pick('wind', 'Wind', [['calm', 'Calm'], ['breezy', 'Breezy'], ['windy', 'Windy']] satisfies [WindPreset, string][]);
    const draw = () => {
      const holes = pick('hole', 'Hole', d.holes.map((h) => [String(h.number), String(h.number)] as const)); holes[0].classList.add('holes');
      const golfers = pick('player', 'Golfer', PLAYERS.map((p) => [p.id, p.name] as const), () => { const [drive, iron] = d.carries[o.player]; return `${playerBy(o.player).label}. Here a clean drive carries ${drive} yards and a 7 iron ${iron}.`; }); golfers[0].classList.add('six');
      if (practice) {
        const areas = segment('Where', d.practice.areas.map((a) => [a.kind, a.name] as const), this.area.kind, (v) => { o.area = v; draw(); }), kind = this.area.kind;
        form.replaceChildren(...(d.practice.areas.length > 1 ? [areas] : []), ...(kind === 'range' ? [] : pick('drill', kind === 'putting' ? 'Putts' : 'Chips', DRILLS)), ...golfers, ...wind()); tell(); return;
      }
      form.replaceChildren(
        ...(single ? holes : long ? pick('part', 'Holes', [['all', 'All 18'], ['front', 'Front nine'], ['back', 'Back nine']] satisfies [Part, string][]) : []),
        ...pick('tee', 'Tees', d.tees.map((t) => [t.id, t.name] as const)).map((r) => { if (d.tees.length > 3) r.classList.add('many'); return r; }), ...golfers,
        ...(single
          ? [...pick('pin', 'Pin', d.pins.map((p) => [p.id, p.name] as const)), ...wind()]
          : pick('day', 'Conditions', Object.entries(DAYS).map(([id, day]) => [id, day.name] as const), () => DAYS[o.day as DayId].hint)));
      tell();
    };
    draw();
    const go = buttons([{ label: practice ? 'Start practice' : 'Tee off', go: true, act: () => { if (practice) o.area = this.area.kind; saveOptions(o); void this.play(d.id, practice ? 'practice' : single ? 'hole' : 'round'); } }]); go.querySelector('button')!.dataset.first = '';
    return [this.header(this.card.name), box('split', form, sheet), box('foot', go)];
  }
  /** The options, with anything this course does not have put right. */
  private options(): Options {
    const o = this.shell.options, d = this.info;
    if (!d.tees.some((t) => t.id === o.tee)) o.tee = d.tees[d.tees.length >> 1].id;
    if (!d.pins.some((p) => p.id === o.pin)) o.pin = 'middle';
    if (o.hole > d.holes.length) o.hole = d.signature;
    if (d.holes.length <= 9) o.part = 'all';
    return o;
  }

  private golfer(): Node[] {
    const o = this.shell.options, list = box('golfers'), about = box('about');
    const pick = (id: string) => {
      o.player = id; saveOptions(o); const p = playerBy(id), g = DATA.golfers[id];
      list.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.id === id)));
      // Bars compare the golfers with each other: full is the best of the six.
      const bar = (label: string, v: number) => { const i = el('i'), row = box('bar', el('span', label), box('track', i)); i.style.transform = `scaleX(${Math.max(0.06, Math.min(1, v))})`; return row; };
      about.replaceChildren(el('h2', p.label), el('p', p.hint), stats([['Driver carry', `${g.drive} yd`], ['7 iron carry', `${g.iron} yd`]]), el('p', 'At sea level. The ball flies further at altitude.', 'small'),
        bar('Power', (p.speed - 0.7) / 0.3), bar('Accuracy', PLAYERS[0].aim / p.aim), bar('Contact', PLAYERS[0].strike / p.strike), bar('Putting', PLAYERS[0].putt / p.putt));
    };
    for (const p of PLAYERS) { const b = el('button', p.label); b.dataset.id = p.id; b.onclick = () => pick(p.id); if (p.id === playerBy(o.player).id) b.dataset.first = ''; list.append(b); }
    pick(playerBy(o.player).id);
    return [this.header('Golfer'), box('split', list, about), box('foot', buttons([{ label: 'Done', go: true, act: () => this.back() }]))];
  }

  private records(): Node[] {
    const { bests } = this.shell.options, list = box('records');
    for (const c of CARDS) {
      const d = DATA.courses[c.id], r = this.saved(c), rows = Object.entries(bests).map(([k, over]) => ({ k: k.split('|'), over })).filter((x) => x.k[0] === c.id && x.k.length > 2).sort((a, b) => a.over - b.over);
      const putts = bests[miniRecord(c.id)]; if (!rows.length && !r && putts === undefined) continue;
      const table = el('table', '', 'num');
      for (const { k: [, part, tee, player], over } of rows) {
        const tr = el('tr'); tr.append(el('td', `${{ all: d.holes.length > 9 ? '18 holes' : '9 holes', front: 'Front nine', back: 'Back nine' }[part as Part] ?? ''}, ${(d.tees.find((t) => t.id === tee)?.name ?? tee).toLowerCase()} tees`), el('td', playerBy(player).label), el('td', toPar(over), over < 0 ? 'under' : '')); table.append(tr);
      }
      if (putts !== undefined) { const tr = el('tr'); tr.append(el('td', 'Mini golf'), el('td', ''), el('td', toPar(putts), putts < 0 ? 'under' : '')); table.append(tr); }
      const side = box('entry', el('h2', c.name)); if (rows.length || putts !== undefined) side.append(table);
      if (r) side.append(buttons([{ label: 'Continue your round', hint: this.where(c, r), act: () => { void this.play(c.id, r); } }], 'stack'));
      list.append(box('course-record', thumb(c.id), side));
    }
    if (!list.childElementCount) list.append(box('empty', el('h2', 'No rounds yet'), el('p', 'Finish a round and your best score for that course, golfer and set of tees is kept here.'), buttons([{ label: 'Play a round', go: true, act: () => { this.mode = 'round'; this.open('courses'); } }])));
    return [this.header('Records'), list];
  }

  private settings(): Node[] {
    const credits = CARDS.map((c) => `${c.name}: ${DATA.courses[c.id].credits}`).join('\n');
    return [this.header('Settings'), settingsPages(this.shell, credits, (k) => { if (k === 'sound') this.mute(this.shell.options.sound === 'off'); })];
  }
}

function stats(list: [string, string][]): HTMLElement { return box('stats num', ...list.map(([k, v]) => box('', el('b', v), el('span', k)))); }
/** What a course has to practise on. */
function ground(d: CourseInfo): HTMLElement { return box('ground', ...d.practice.areas.map((a) => el('span', a.name))); }
