import { CARDS, type Card } from '../course/catalogue';
import type { Start } from '../game/game';
import { TIERS, eventOf, type TourEvent } from '../tour/events';
import { Field, eventForTour, loadTour, newTour, placed, roundsOf, saveTour, type Format, type Rivals, type Tour, type TourHole } from '../tour/tournament';
import type { Display } from '../game/graphicsMenu';
import { DRILLS, record, saveOptions, type Options } from '../game/options';
import { holesOf, loadRound, overPar, scorecard, type Part, type Round } from '../game/round';
import { TIMES, choiceAt, isTime, timesAt, weatherHint, weatherName, weathersAt } from '../course/weather';
import { GROUNDS, NORMAL_GROUNDS, PINS, isNormalGround, isPins, nth, toPar } from '../game/rules';
import { settingsPages } from '../game/settings';
import { MIC, voicePanel } from '../game/voicePanel';
import { PLAYERS, handicap, levelName, playerBy, type Player } from '../physics/player';
import { Link, REASONS, lastRoom, openRoom, type Why } from '../net/link';
import { CODE, NAME, SEATS, standing, tidyCode, tidyName, type View } from '../net/protocol';
import { CREW_COLOURS } from '../people/look';
import { leaderboard } from './board';
import { trialBoard } from './trials';
import { clock, trialRecord } from '../net/run';
import { courseMap, fetchMaps, practiceMap } from './courseMap';
import type { AreaInfo, CourseInfo, MenuData } from './data';
import { Globe } from './globe';
import { CareerMenu } from './careerMenu';
import { loadCareer } from '../tour/careerState';
import { atlas, type Place } from './places';
import json from './menu-data.json';
import { arrows, box, buttons, el, segment, wordmark, type Choice } from './parts';
import { Backdrop, portrait, thumb } from './pictures';

const DATA = json as unknown as MenuData;
const { parts: PARTS } = atlas(CARDS.map((c) => ({ id: c.id, place: c.place, at: DATA.courses[c.id].at }))), PLACES = PARTS.flatMap((p) => p.regions.flatMap((r) => r.places));
type Screen = 'home' | 'friends' | 'courses' | 'setup' | 'golfer' | 'records' | 'settings' | 'career';
/** Loads a course and starts play, reporting how far it has got from 0 to 1. */
export type Launch = (course: string, start: Start, progress: (f: number) => void) => Promise<void>;

const TIPS = [
  'Every shot has a pattern, not a point. Aim so the whole pattern stays out of trouble.', 'The wind card shows which way the ball will be pushed. A knockdown stays under most of it.',
  'Thin mountain air carries the ball further. Trust the yardage on the club, not the one you know from home.', 'From deep rough, take a lofted club and get back in play.',
  'Open the yardage book before you pick a club. The best miss is easier to see from above.', 'Walk up to the green before a long putt. The slope shows better from the low side.',
  'Leave the cart on the path near greens and bunkers. Ruts stay for the whole round.', 'Pitch marks repair themselves when you walk past them on the green.', 'Middle of the green is never a bad target.',
  'Golf carts tip over. Slow down before a hard turn, and drive straight up or down a steep hill.', 'A creek can be driven through. A pond cannot.', 'A golfer who crashes hits it shorter, and the caddie allows for it.', 'In a tournament, watch the leaderboard before you go for a par 5. Par can be a good score on Sunday.', 'Spectators duck, but they do not move fast. Running one over costs two strokes.', 'With friends, nobody moves on until everybody has holed out. Pick up from the menu if you are holding them up.',
];

/** The name of a tournament, in its own lettering. */
const named = (e: TourEvent): HTMLElement => el('h2', e.name, e.classic ? 'classic' : '');

/** Everything before and after play: the title, choosing a course and setting up, golfers, records and settings. */
export class Menu {
  private readonly root = document.getElementById('menu')!;
  private readonly body = box('screen');
  private readonly backdrop = new Backdrop();
  private readonly careerMenu: CareerMenu;
  private screen: Screen | 'loading' = 'home';
  private card: Card;
  /** The destination whose courses are being looked at; none while the globe is up. */
  private place: Place | null = null;
  private globe: Globe | null = null;
  /** What a course is being chosen for. */
  private mode: 'round' | 'hole' | 'practice' | 'friends' | 'tour' = 'round';
  /** The room of friends the player is in, and what went wrong when there is none. */
  private link: Link | null = null; private trouble = ''; private code = ''; private busy = false;
  private failed = false;
  /** Where choosing a golfer began, and how far down that page was. */
  private asked: { from: Screen; at: number } = { from: 'home', at: 0 };
  private tip = Math.floor(Math.random() * TIPS.length);
  /** Shows the courses again when the kind of play changes. */
  private repaint: () => void = () => {};

  constructor(private readonly shell: { options: Options; display: Display }, private readonly launch: Launch, private readonly mute: (muted: boolean) => void) {
    this.careerMenu = new CareerMenu(this.shell.options, (t) => { void this.play(t.course, t); }, () => this.open('career'));
    this.root.replaceChildren(this.backdrop.element, this.body);
    // No course is the default: with nothing played yet, the title picture picks one.
    this.card = this.latest()?.card ?? CARDS[Math.floor(Math.random() * CARDS.length)];
    addEventListener('keydown', (e) => {
      if (this.root.hidden) return;
      if (e.code === 'Escape') { this.back(); return; }
      arrows(this.root, e);
    });
  }

  /** Whether nothing would be lost by opening the page again: no course being played or loaded, and no room of friends being set up. */
  get idle(): boolean { return !this.root.hidden && (this.screen === 'loading' ? this.failed : !this.link); }

  open(screen: Screen, course?: string): void {
    this.root.hidden = false; this.screen = screen; if (course) { this.card = CARDS.find((c) => c.id === course) ?? this.card; this.place = PLACES.find((p) => p.ids.includes(this.card.id)) ?? null; }
    this.root.dataset.screen = screen === 'courses' && !this.place ? 'globe' : screen;
    if (screen === 'home') this.backdrop.tour(this.card.id); else if (screen === 'courses' && !this.place) this.backdrop.rest(); else this.backdrop.show(this.card.id, ['courses', 'setup', 'friends', 'golfer'].includes(screen) ? 'view' : 'golfer');
    this.body.replaceChildren(...{ home: () => this.home(), friends: () => this.friends(), courses: () => this.courses(), setup: () => this.setup(), golfer: () => this.golfer(), records: () => this.records(), settings: () => this.settings(), career: () => [this.header('Career'), ...this.careerMenu.render()] }[screen]());
    this.body.scrollTop = 0;
    this.body.querySelector<HTMLElement>('[data-first]')?.focus({ preventScroll: true });
  }
  /** Goes to the globe, to choose where to play. */
  private choose(mode: Menu['mode']): void { this.mode = mode; this.place = null; this.open('courses'); }
  private back(): void { if (this.root.dataset.screen === 'globe' && this.globe?.out()) return; if (this.screen === 'courses' && this.place) { this.place = null; this.open('courses'); } else if (this.screen === 'golfer') { const { from, at } = this.asked; this.open(from); this.body.scrollTop = at; } else if (this.screen !== 'home' && this.screen !== 'loading') { if (this.screen === 'friends' && this.link) this.depart(); this.open(this.screen === 'setup' ? 'courses' : this.screen === 'courses' && this.mode === 'friends' ? 'friends' : 'home'); } }

  async play(course: string, start: Start): Promise<void> {
    this.globe?.dispose(); this.globe = null;
    this.card = CARDS.find((c) => c.id === course)!;
    const bar = el('i'), info = this.info, hole = start === 'practice' ? null : start === 'hole' ? info.holes[this.shell.options.hole - 1] : start === 'round' ? holesOf(info.holes, this.shell.options.part)[0] : start instanceof Link ? holesOf(info.holes, start.view!.setup!.part)[start.view!.hole] : 'rivals' in start ? info.holes[Math.min(info.holes.length - 1, start.round?.scores.length ?? 0)] : holesOf(info.holes, start.part)[start.scores.length];
    this.screen = 'loading'; this.failed = false; this.root.hidden = false; this.root.dataset.screen = 'loading'; this.backdrop.show(course, 'view');
    const track = box('progress', bar); track.setAttribute('role', 'progressbar'); track.setAttribute('aria-label', 'Loading the course');
    this.body.replaceChildren(wordmark(), box('lower', typeof start === 'object' && 'rivals' in start ? named(eventForTour(start)) : el('h2', this.card.name), el('p', hole ? `On the way to the ${nth(hole.number)}${hole.name ? `, ${hole.name}` : ''}. Par ${hole.par}.` : `On the way to the ${this.area.name.toLowerCase()}.`), track, el('p', TIPS[this.tip++ % TIPS.length], 'tip')));
    try {
      await this.launch(course, start, (f) => { bar.style.transform = `scaleX(${f})`; track.setAttribute('aria-valuenow', String(Math.round(f * 100))); });
      this.root.hidden = true; this.backdrop.rest(); this.body.replaceChildren();
    } catch (e) {
      console.error(e); this.failed = true;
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
  /** The holes of a course the way its tournament counts them. */
  private tourHoles(card: Card, tee: string): TourHole[] { const d = DATA.courses[card.id], i = Math.max(0, d.tees.findIndex((t) => t.id === tee)); return d.holes.map((h) => ({ par: h.par, yards: h.yards[i] })); }
  private savedTour(card: Card): Tour | null { return loadTour(card.id, eventOf(card.id), DATA.courses[card.id].holes.length); }
  /** The tournament left unfinished most recently. */
  private latestTour(): { card: Card; tour: Tour } | null { return CARDS.flatMap((card) => { const tour = this.savedTour(card); return tour ? [{ card, tour }] : []; }).sort((a, b) => (b.tour.at ?? 0) - (a.tour.at ?? 0))[0] ?? null; }
  /** Where the player stands in a tournament, and how far it has got. */
  private standing(card: Card, t: Tour): string {
    const e = eventOf(card.id), n = t.round?.scores.length ?? 0, me = new Field(e, this.tourHoles(card, t.tee), t).board(t.round?.scores ?? []).find((r) => r.you)!, total = me.total ? toPar(me.total) : 'level par';
    return t.extra ? 'In a playoff' : `${placed(me)}, ${total}, ${e.rounds > 1 ? (t.day === e.rounds - 1 ? 'final round, ' : `round ${t.day + 1}, `) : ''}${nth(DATA.courses[card.id].holes[Math.min(n, DATA.courses[card.id].holes.length - 1)].number)} hole`;
  }
  private header(title: string, ...tabs: Node[]): HTMLElement {
    const back = el('button', '', 'back'); back.setAttribute('aria-label', 'Back'); back.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>'; back.onclick = () => this.back();
    const h = el('header'); h.append(back, ...(tabs.length ? tabs : [el('h1', title)]), wordmark()); return h;
  }

  // ------------------------------------------------------------------ screens

  /** The title: carry on, choose a round, manage a career, or play with others. */
  private home(): Node[] {
    const now = this.latest(), cup = this.latestTour(), career = loadCareer()?.active;
    const resumable = [...(now ? [{ at: now.round.at ?? 0, act: () => this.play(now.card.id, now.round) }] : []), ...(cup ? [{ at: cup.tour.at ?? 0, act: () => this.play(cup.card.id, cup.tour) }] : []), ...(career ? [{ at: career.at ?? 0, act: () => this.play(career.course, career) }] : [])];
    const last = resumable.sort((a, b) => b.at - a.at)[0]?.act;
    const list = (tag: 'nav' | 'div', ...items: [string, () => void][]) => { const e = el(tag); for (const [label, act] of items) { const b = el('button', label); b.onclick = act; b.onpointerenter = (p) => { if (p.pointerType === 'mouse') b.focus({ preventScroll: true }); }; e.append(b); } return e; };
    const play = list('nav', ...(last ? [['Continue', () => { void last(); }] as [string, () => void]] : []),
      ['Play now', () => this.choose('round')],
      ['Career', () => this.open('career')],
      ['Multiplayer', () => { this.trouble = ''; const again = !this.link && lastRoom(); this.open('friends'); if (again) void this.enter(again); }]);
    play.querySelector('button')!.dataset.first = '';
    const more = list('div', ['Leaderboard', () => this.open('records')], ['Settings', () => this.open('settings')]); more.className = 'more';
    return [wordmark('h1'), play, more];
  }

  /** Somebody has followed a link to a room. */
  invited(code: string): void {
    this.code = code; this.open('friends'); if (this.shell.options.name) void this.enter(code);
    // The code has done its work, and a page loaded again later should not go back to an old room.
    const at = new URL(location.href); at.searchParams.delete('join'); history.replaceState(null, '', at);
  }
  /** Joins a room, or opens one when there is no code yet. */
  private async enter(code: string | null): Promise<void> {
    if (this.busy) return; const o = this.shell.options; this.busy = true; this.trouble = ''; this.refresh();
    try {
      const link = new Link(code ?? await openRoom(), { name: tidyName(o.name), golfer: playerBy(o.player).id }); await link.ready(); this.link = link; this.code = link.code; link.onView = (v) => this.heard(v); link.onChange = () => { if (link.over && this.link === link) { this.link = null; if (link.over !== 'left') this.trouble = REASONS[link.over]; } this.refresh(); };
      // Whoever opens a room starts from the course they played last.
      if (link.host && !link.view!.setup) this.propose();
    } catch (e) { this.trouble = REASONS[(e as Error).message as Why] ?? (code ? REASONS.unreachable : 'Rooms could not be reached. Playing with friends works at the game’s own web address.'); }
    this.busy = false; if (this.link) this.heard(this.link.view!); else this.refresh();
  }
  private depart(): void { const l = this.link; this.link = null; this.code = ''; l?.leave(); }
  private refresh(): void { if (this.root.hidden || this.screen !== 'friends') return; const at = this.body.scrollTop; this.open('friends'); this.body.scrollTop = at; }
  /** The room has news. When play starts, everybody goes to the tee at once. */
  private heard(v: View): void { if (this.root.hidden || this.screen === 'loading') return; if (v.phase === 'play' && v.setup && CARDS.some((c) => c.id === v.setup!.course)) { void this.play(v.setup.course, this.link!); return; } this.refresh(); }
  /** Tells the room what the host has chosen to play. */
  private propose(): void { const o = this.options(), d = this.info; this.link!.send({ k: 'setup', setup: { course: d.id, part: o.part, tee: o.tee, time: o.time, weather: o.weather, pins: o.pins, ground: o.ground, seed: (Math.random() * 2 ** 32) >>> 0, pars: holesOf(d.holes, o.part).map((h) => h.par) } }); }

  private friends(): Node[] {
    const o = this.shell.options, { link } = this, v = link?.view, name = el('input') as HTMLInputElement; name.value = o.name; name.maxLength = NAME; name.placeholder = 'Your name'; name.setAttribute('autocomplete', 'nickname'); name.setAttribute('aria-label', 'Your name'); name.enterKeyHint = 'done';
    name.onkeydown = (e) => { if (e.key === 'Enter') name.blur(); }; const trouble = this.trouble ? [el('p', this.trouble, 'trouble')] : []; for (const p of trouble) p.setAttribute('role', 'alert');
    if (!link || !v) {
      const need = () => { o.name = tidyName(name.value); saveOptions(o); if (o.name) return true; name.focus(); name.classList.add('need'); return false; }, code = el('input', '', 'code') as HTMLInputElement; code.value = this.code; code.placeholder = 'CODE'; code.autocomplete = 'off'; code.setAttribute('autocapitalize', 'characters'); code.spellcheck = false; code.setAttribute('aria-label', 'Room code');
      const join = () => { if (code.value.length === CODE && need()) { this.code = code.value; void this.enter(code.value); } }, go = buttons([{ label: 'Join', act: join }]).querySelector('button')!; const able = () => { go.disabled = code.value.length !== CODE || this.busy; go.classList.toggle('go', !go.disabled); };
      code.oninput = () => { code.value = tidyCode(code.value); this.code = code.value; able(); }; code.onkeydown = (e) => { if (e.key === 'Enter') join(); }; able(); name.oninput = () => { name.classList.remove('need'); o.name = tidyName(name.value); };
      const start = buttons([{ label: this.busy ? 'One moment' : 'Open a room', go: this.code.length !== CODE, act: () => { if (need()) void this.enter(null); } }]).querySelector('button')!; start.disabled = this.busy; if (o.name && !this.code) start.dataset.first = '';
      const field = (label: string, ...inside: Node[]) => box('row', el('span', label), ...inside);
      return [this.header('Multiplayer'), box('split friends', box('form', el('p', 'Up to four of you on the same course at the same time, each on your own phone or computer. You all play at once, and go on to the next hole together.'), field('Your name', name), ...trouble),
        box('form', box('way', el('h2', 'Start a group'), el('p', 'You choose the course and get a code to send to your friends.'), start), box('way', el('h2', 'Join one'), box('joining', code, go))))];
    }
    // Back from a course, where the voices were spread out and the game was listening.
    link.voice.onChange = () => this.refresh(); link.voice.gather();
    const s = v.setup, card = CARDS.find((c) => c.id === s?.course), d = s && DATA.courses[s.course], list = el('ul', '', 'seats'), me = link.mine!, lead = v.members.find((m) => m.seat === v.host)?.name ?? 'The host'; if (card && card !== this.card) { this.card = card; this.backdrop.show(card.id, 'view'); }
    for (const m of v.members) { const li = el('li', '', m.here ? '' : 'away'), dot = el('i'); dot.style.background = `#${CREW_COLOURS[m.seat].toString(16).padStart(6, '0')}`; li.append(dot, el('b', m.name), el('span', [m.seat === link.you ? 'you' : '', m.seat === v.host ? 'host' : '', m.here ? '' : 'reconnecting'].filter(Boolean).join(', ')), this.spoken(link, m.seat), el('em', v.phase === 'done' && s && m.scores.length ? `Finished ${toPar(standing(m, s.pars))}` : playerBy(m.golfer).label)); list.append(li); }
    for (let i = v.members.length; i < SEATS; i++) list.append(el('li', 'Free', 'free'));
    const at = new URL(location.href); at.search = ''; at.hash = ''; at.searchParams.set('join', link.code); const share = async () => {
      const text = `Play golf with me. Room ${link.code}`; try { if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: 'Realm Golf+', text, url: at.href }); else { await navigator.clipboard.writeText(at.href); send.textContent = 'Link copied'; } } catch (e) { if ((e as Error).name !== 'AbortError') send.textContent = at.href; }
    }, send = buttons([{ label: 'Send the link', act: () => { void share(); } }]).querySelector('button')!;
    const golfer = this.playing('You play as', playerBy(me.golfer));
    const what: HTMLElement[] = card && d && s ? [el('h2', card.name), el('p', `${{ all: `${d.holes.length} holes`, front: 'Front nine', back: 'Back nine' }[s.part]}, ${(d.tees.find((t) => t.id === s.tee)?.name ?? s.tee).toLowerCase()} tees. ${((t, w) => `${timesAt(s.course).length ? `${TIMES[t]}, ` : ''}${w === 'forecast' ? 'weather as it comes' : weatherName(w, s.course).toLowerCase()}`)(isTime(s.time) ? s.time : 'morning', choiceAt(s.course, isTime(s.time) ? s.time : 'morning', s.weather))}, ${PINS[isPins(s.pins) ? s.pins : 'fair'].name.toLowerCase()} pins, ${GROUNDS[isNormalGround(s.ground) ? s.ground : 'normal'].name.toLowerCase()} course.`)] : [el('p', card || !s ? `${lead} is choosing a course.` : 'This course is not in your copy of the game. Reload the page.')];
    if (link.host) what.push(buttons([{ label: 'Change course', act: () => this.choose('friends') }])); const alone = v.members.filter((m) => m.here).length < 2;
    const go: HTMLElement = link.host ? buttons([{ label: alone ? 'Tee off alone' : 'Tee off together', go: true, act: () => link.send({ k: 'start' }) }]) : box('waiting', `${lead} says when you tee off.`); if (link.host) { go.querySelector('button')!.disabled = !s; go.querySelector('button')!.dataset.first = ''; }
    return [this.header('Your room'), box('split friends', box('form', box('invite', box('', el('span', 'Room code'), el('b', link.code)), send), list, voicePanel(link.voice, o, v.members.filter((m) => m.seat !== link.you), false), ...(link.on ? [] : [el('p', 'Reconnecting to the room.', 'trouble')]), ...trouble), box('form', box('way', ...what), golfer)), box('foot', go)];
  }

  /** The microphone beside a name in the room. It lights up while they talk. */
  private spoken(link: Link, seat: number): HTMLElement {
    const u = el('u'), t = link.view!.members.find((m) => m.seat === seat)?.voice; if (!t) return u; u.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${MIC}</svg>`; u.setAttribute('aria-label', t.mic ? 'in voice chat' : 'muted'); u.setAttribute('role', 'img'); u.className = t.mic ? 'open' : 'muted';
    if (t.mic) { const timer = setInterval(() => { if (!u.isConnected) { clearInterval(timer); return; } u.className = link.voice.talking(seat === link.you ? undefined : seat) ? 'talking' : 'open'; }, 120); } return u;
  }

  private courses(): Node[] {
    const modes = () => { const m = segment('Play', [['round', 'Round'], ['tour', 'Tournament'], ['hole', 'One hole'], ['practice', 'Practice']] as const, this.mode as Exclude<Menu['mode'], 'friends'>, (v) => { this.mode = v; this.repaint(); }); m.classList.add('tabs'); return m; };
    const head = () => this.mode === 'friends' ? this.header('Choose a course') : this.header('Play', modes());
    const place = this.place;
    this.repaint = () => {};
    if (!place) {
      // One course at a destination needs no list of one.
      // One globe serves every visit, so its picture is only put up once.
      this.globe ??= new Globe(PARTS, (p) => { this.place = p; if (!p.ids.includes(this.card.id)) this.card = CARDS.find((c) => c.id === p.ids[0])!; this.open('courses'); });
      return [head(), this.globe.element];
    }
    const about = box('about'), strip = box('strip'), act = box('foot');
    const pick = (c: Card) => {
      this.card = c; const d = this.info, tour = this.mode === 'tour', e = eventOf(c.id), old = tour ? this.savedTour(c) : null, r = tour ? null : this.saved(c); this.backdrop.show(c.id, 'view'); fetchMaps(c.id).catch(() => { /* asked for again by the map itself */ });
      strip.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.id === c.id)));
      about.replaceChildren(...(tour ? [named(e), el('p', c.name, 'place'), el('p', CROWDS[e.tier]), this.cupLine(c)] : [el('h2', c.name), el('p', c.place, 'place'), el('p', c.blurb)]), tour ? stats([['Event', TIERS[e.tier]], ['Golfers', String(e.field + 1)], ['Rounds', String(e.rounds)], ['Par', String(c.par)]]) : this.mode === 'practice' ? ground(d) : stats([['Holes', String(c.holes)], ['Par', String(c.par)], ['Yards', c.yards.toLocaleString('en-US')], ['Elevation', `${d.elevation.toLocaleString('en-US')} ft`]]));
      const next: Choice = { label: this.mode === 'practice' ? 'Set up practice' : this.mode === 'hole' ? 'Choose a hole' : this.mode === 'friends' ? 'Set it up' : tour ? (old ? 'Enter again' : 'Enter') : r ? 'New round' : 'Set up round', go: tour ? !old : this.mode !== 'round' || !r, act: () => { if (this.mode === 'hole') this.shell.options.hole = d.signature; this.open('setup'); } };
      act.replaceChildren(buttons([...(old ? [{ label: 'Continue', hint: this.standing(c, old), go: true, act: () => { void this.play(c.id, old); } }] : []), ...(r && this.mode === 'round' ? [{ label: 'Continue', hint: this.where(c, r), go: true, act: () => { void this.play(c.id, r); } }] : []), next]));
    };
    for (const c of CARDS.filter((c) => place.ids.includes(c.id))) {
      const b = el('button', '', 'tile'); b.dataset.id = c.id; b.append(thumb(c.id), el('span', c.name)); b.onclick = () => pick(c); if (c === this.card) b.dataset.first = ''; strip.append(b);
    }
    pick(this.card);
    this.repaint = () => pick(this.card);
    requestAnimationFrame(() => strip.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' }));
    return [head(), box('course', about), ...(place.ids.length > 1 ? [strip] : []), act];
  }

  /** How the player has done here before. */
  private cupLine(c: Card): HTMLElement { const k = this.shell.options.cups[c.id]; return el('p', !k ? 'You have not played in it yet.' : k.wins ? `You have won it ${k.wins === 1 ? 'once' : k.wins === 2 ? 'twice' : `${k.wins} times`}.` : k.best < 900 ? `Your best finish is ${nth(k.best)}.` : '', 'place'); }

  private setup(): Node[] {
    const tour = this.mode === 'tour', e = eventOf(this.card.id), practice = this.mode === 'practice', single = this.mode === 'hole';
    const o = this.options(), d = this.info, long = d.holes.length === 18, form = box('form'), sheet = box('sheet');
    const tell = () => {
      saveOptions(o);
      const tee = d.tees.findIndex((t) => t.id === o.tee), card = d.holes.map((h) => ({ number: h.number, par: h.par, yards: h.yards[tee] }));
      if (practice) {
        const a = this.area; sheet.replaceChildren(practiceMap(d, a.kind, (k) => { o.area = k; draw(); }), el('h2', a.name), el('p', a.hint));
      } else if (single) {
        const h = d.holes[o.hole - 1];
        sheet.replaceChildren(courseMap(d, [h.number], (n) => { o.hole = n; draw(); }), el('h2', h.name ? `${nth(h.number)}, ${h.name}` : `${nth(h.number)} hole`), stats([['Par', String(h.par)], ['Yards', String(h.yards[tee])], ['Difficulty', `${h.index} of ${d.holes.length}`]]));
      } else if (tour) {
        const yards = card.reduce((n, h) => n + h.yards, 0); sheet.replaceChildren(courseMap(d, card.map((h) => h.number)), scorecard(card, null), stats([['Golfers', String(e.field + 1)], ['Yards', yards.toLocaleString('en-US')], ['Your rounds', String(roundsOf(e, o.format))]]));
      } else {
        const holes = holesOf(card, o.part), best = o.bests[record(d.id, o)];
        sheet.replaceChildren(courseMap(d, holes.map((h) => h.number)), scorecard(holes, null), stats([['Par', String(holes.reduce((n, h) => n + h.par, 0))], ['Yards', holes.reduce((n, h) => n + h.yards, 0).toLocaleString('en-US')], ['Your best', best === undefined ? 'None yet' : toPar(best)]]));
      }
    };
    const pick = <K extends keyof Options>(k: K, label: string, choices: readonly (readonly [string, string])[], hint?: () => string) => {
      const p = el('p', hint?.() ?? ''), row = segment(label, choices, String(o[k]), (v) => { (o as unknown as Record<string, unknown>)[k] = k === 'hole' ? Number(v) : v; p.textContent = hint?.() ?? ''; tell(); });
      return hint ? [row, p] : [row];
    };
    // Only the weather this course really gets at that time of day, the commonest first.
    const weather = () => {
      const times = timesAt(d.id), when = times.length ? [segment('Time', times.map((t) => [t, TIMES[t]] as const), o.time, (t) => { o.time = t; o.weather = choiceAt(d.id, t, o.weather); draw(); })] : [];
      const rows = pick('weather', 'Weather', [['forecast', 'Forecast'], ...weathersAt(d.id, o.time).map((w) => [w, weatherName(w, d.id)] as const)], () => weatherHint(d.id, o.time, o.weather)); for (const r of [...when, rows[0]]) r.classList.add('many'); return [...when, ...rows];
    };
    const ground = () => pick('ground', 'Conditions', Object.entries(NORMAL_GROUNDS).map(([id, g]) => [id, g.name] as const), () => GROUNDS[o.ground].hint);
    const draw = () => {
      const holes = pick('hole', 'Hole', d.holes.map((h) => [String(h.number), String(h.number)] as const)); holes[0].classList.add('holes');
      const me = playerBy(o.player), [drive, iron] = d.carries[me.id], golfer = [this.playing('Golfer', me), el('p', `Here a clean drive carries ${drive} yards and a 7 iron ${iron}.`)];
      if (practice) {
        const areas = segment('Where', d.practice.areas.map((a) => [a.kind, a.name] as const), this.area.kind, (v) => { o.area = v; draw(); }), kind = this.area.kind;
        form.replaceChildren(...(d.practice.areas.length > 1 ? [areas] : []), ...(kind === 'range' ? [] : pick('drill', kind === 'putting' ? 'Putts' : 'Chips', DRILLS)), ...golfer, ...weather()); tell(); return;
      }
      form.replaceChildren(
        ...(single ? holes : tour ? [] : long ? pick('part', 'Holes', [['all', 'All 18'], ['front', 'Front nine'], ['back', 'Back nine']] satisfies [Part, string][]) : []),
        ...pick('tee', 'Tees', d.tees.map((t) => [t.id, t.name] as const)).map((r) => { if (d.tees.length > 3) r.classList.add('many'); return r; }), ...(this.mode === 'friends' ? [] : golfer),
        ...(single
          ? [...pick('pin', 'Pin', d.pins.map((p) => [p.id, p.name] as const)).map((r) => { r.classList.add('many'); return r; }), ...weather(), ...ground()]
          : tour ? [...(e.rounds > 1 ? pick('format', 'Play', [['final', 'Final round'], ['full', e.rounds === 2 ? 'Both rounds' : 'All four rounds']] satisfies [Format, string][], () => (o.format === 'final' ? 'You start the last day a few strokes behind the leader.' : e.rounds === 4 ? 'Half the field goes home after two rounds. Leave after any hole and come back to it.' : 'Everybody starts level. Leave after any hole and come back to it.')) : []),
            ...pick('rivals', 'Rivals', [['relaxed', 'Relaxed'], ['level', 'Level'], ['fierce', 'Fierce']] satisfies [Rivals, string][], () => RIVALS[o.rivals])]
          : [...weather(), ...pick('pins', 'Pins', Object.entries(PINS).map(([id, p]) => [id, p.name] as const), () => PINS[o.pins].hint), ...ground()]));
      tell();
    };
    draw();
    const go = buttons([{ label: practice ? 'Start practice' : this.mode === 'friends' ? 'Play this' : 'Tee off', go: true, act: () => { if (tour) { saveOptions(o); saveTour(d.id, null); void this.play(d.id, newTour(d.id, e, o, this.tourHoles(this.card, o.tee), (Math.random() * 2 ** 31) >>> 0)); return; } if (this.mode === 'friends') { saveOptions(o); if (this.link) this.propose(); this.open('friends'); return; } if (practice) o.area = this.area.kind; saveOptions(o); void this.play(d.id, practice ? 'practice' : single ? 'hole' : 'round'); } }]); go.querySelector('button')!.dataset.first = '';
    const head = this.header(tour ? e.name : this.card.name); if (tour && e.classic) head.classList.add('classic'); return [head, box('split', form, sheet), box('foot', go)];
  }
  /** The options, with anything this course does not have put right. */
  private options(): Options {
    const o = this.shell.options, d = this.info;
    if (!d.tees.some((t) => t.id === o.tee)) o.tee = d.tees[d.tees.length >> 1].id;
    if (!d.pins.some((p) => p.id === o.pin)) o.pin = 'middle';
    o.weather = choiceAt(d.id, o.time, o.weather);
    if (o.hole > d.holes.length) o.hole = d.signature;
    if (d.holes.length !== 18) o.part = 'all';
    return o;
  }

  /** Goes to choose a golfer, and comes back here afterwards. */
  private who(): void { this.asked = { from: this.screen as Screen, at: this.body.scrollTop }; this.open('golfer'); }
  /** The golfer being played, as a button that goes to choose another. */
  private playing(label: string, p: Player): HTMLElement {
    const b = el('button', '', 'playing'); b.append(portrait(p.id, true), el('b', p.name), el('span', `${handicap(p.hcp)} handicap`)); b.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>');
    b.setAttribute('aria-label', `${label}: ${p.name}, ${handicap(p.hcp)} handicap. Change`); b.onclick = () => this.who(); return box('row', el('span', label), b);
  }
  private golfer(): Node[] {
    const o = this.shell.options, faces = box('faces'), picture = portrait(playerBy(o.player).id), about = box('about'); picture.className = 'portrait';
    const show = (p: Player) => {
      const g = DATA.golfers[p.id], bar = (label: string, v: number) => { const i = el('i'), row = box('bar', el('span', label), box('track', i)); i.style.transform = `scaleX(${v})`; return row; };
      faces.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.id === p.id))); if (!picture.src.endsWith(`/${p.id}.webp`)) picture.src = portrait(p.id).src;
      about.replaceChildren(box('named', el('h2', p.name), el('p', `${p.age}, ${p.left ? 'left' : 'right'}-handed, ${handicap(p.hcp)} handicap`), el('p', p.hint)), stats([['Driver carry', `${g.drive} yd`], ['7 iron carry', `${g.iron} yd`]]),
        box('bars', ...Object.entries(ABILITIES).map(([label, of]) => bar(label, share(of, p)))));
    };
    const choose = (p: Player) => { o.player = p.id; saveOptions(o); if (this.link?.mine) { const { name } = this.link.mine; this.link.me = { name, golfer: p.id }; this.link.send({ k: 'me', name, golfer: p.id }); } show(p); };
    for (const p of PLAYERS) { const b = el('button'); b.append(portrait(p.id, true), el('b', p.name.split(' ')[0]), el('span', handicap(p.hcp))); b.setAttribute('aria-label', `${p.name}, ${handicap(p.hcp)} handicap`); b.dataset.id = p.id; b.onclick = () => choose(p); if (p.id === playerBy(o.player).id) b.dataset.first = ''; faces.append(b); }
    show(playerBy(o.player));
    return [this.header('Golfer'), box('choosing', faces, picture, about), box('foot', buttons([{ label: 'Done', go: true, act: () => this.back() }]))];
  }

  /** The player's own bests, or the board everybody is on. */
  private recordsTab: 'mine' | 'board' | 'trials' = 'board';
  private records(): Node[] {
    const tabs = segment<Menu['recordsTab']>('Leaderboard', [['board', 'Rounds'], ['trials', 'Time trials'], ['mine', 'Your records']], this.recordsTab, (v) => { this.recordsTab = v; this.open('records'); }); tabs.classList.add('tabs');
    const named = (name: string): void => { this.shell.options.name = name; saveOptions(this.shell.options); };
    if (this.recordsTab !== 'mine') return [this.header('Leaderboard', tabs), this.recordsTab === 'board' ? leaderboard(DATA, named) : trialBoard(named)];
    const { bests } = this.shell.options, list = box('records');
    for (const c of CARDS) {
      const d = DATA.courses[c.id], r = this.saved(c), rows = Object.entries(bests).map(([k, over]) => ({ k: k.split('|'), over })).filter((x) => x.k[0] === c.id && x.k.length > 2).sort((a, b) => a.over - b.over);
      const cup = this.shell.options.cups[c.id], trial = bests[trialRecord(c.id)]; if (!rows.length && !r && !cup && trial === undefined) continue;
      const table = el('table', '', 'num');
      for (const { k: [, part, tee, player], over } of rows) {
        const tr = el('tr'); tr.append(el('td', `${{ all: `${d.holes.length} holes`, front: 'Front nine', back: 'Back nine' }[part as Part] ?? ''}, ${(d.tees.find((t) => t.id === tee)?.name ?? tee).toLowerCase()} tees`), el('td', levelName(player)), el('td', toPar(over), over < 0 ? 'under' : '')); table.append(tr);
      }
      const side = box('entry', el('h2', c.name)); if (cup) side.append(el('p', `${eventOf(c.id).name}: ${cup.wins ? `won ${cup.wins === 1 ? 'once' : `${cup.wins} times`}` : cup.best < 900 ? `best finish ${nth(cup.best)}` : 'entered'}, ${cup.played === 1 ? 'one start' : `${cup.played} starts`}.`, cup.wins ? 'cupline won' : 'cupline')); if (trial !== undefined) side.append(el('p', `Cart path time trial: ${clock(trial * 100)}.`, 'num')); if (rows.length) side.append(table);
      if (r) side.append(buttons([{ label: 'Continue your round', hint: this.where(c, r), act: () => { void this.play(c.id, r); } }], 'stack'));
      list.append(box('course-record', thumb(c.id), side));
    }
    if (!list.childElementCount) list.append(box('empty', el('h2', 'No rounds yet'), el('p', 'Finish a round and your best score for that course, handicap and set of tees is kept here.'), buttons([{ label: 'Play a round', go: true, act: () => this.choose('round') }])));
    return [this.header('Leaderboard', tabs), list];
  }

  private settings(): Node[] {
    const credits = CARDS.map((c) => `${c.name}: ${DATA.courses[c.id].credits}`).join('\n');
    return [this.header('Settings'), settingsPages(this.shell, credits, (k) => { if (k === 'sound') this.mute(this.shell.options.sound === 'off'); })];
  }
}

const RIVALS: Record<Rivals, string> = { relaxed: 'They leave the door open.', level: 'As good as the golfer you play as. A steady round keeps you in it.', fierce: 'You will need birdies.' };
/** Who turns up at each size of event, and who shows it. */
const CROWDS = { major: 'Grandstands, ropes ten deep and every shot on national television.', tour: 'A travelling tour, a good crowd and a full television crew.', regional: 'A few hundred locals, one small stand and the regional sports channel.', local: 'Friends in folding chairs, a cooler, and somebody streaming it from their phone.' };

/** What the bars on the golfer screen measure. Each number is better the smaller it is, so distance is turned over. */
const ABILITIES: Record<string, (p: Player) => number> = {
  Power: (p) => 1 / DATA.golfers[p.id].drive, Accuracy: (p) => p.aim * Math.cbrt(p.driver * p.irons * p.wedges) * (1 + p.slice * 0.05), Contact: (p) => p.strike, Putting: (p) => p.putt,
};
/** How full a bar is: the best of all the golfers fills it, and the worst leaves a sliver. */
function share(of: (p: Player) => number, p: Player): number { const all = PLAYERS.map((q) => Math.log(of(q))), best = Math.min(...all), worst = Math.max(...all); return 0.06 + 0.94 * (worst - Math.log(of(p))) / (worst - best); }

function stats(list: [string, string][]): HTMLElement { return box('stats num', ...list.map(([k, v]) => box('', el('b', v), el('span', k)))); }
/** What a course has to practise on. */
function ground(d: CourseInfo): HTMLElement { return box('ground', ...d.practice.areas.map((a) => el('span', a.name))); }
