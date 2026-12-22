import { Vector3 } from 'three';
import { Golfer } from '../actors/golfer';
import type { Cart } from '../actors/cart';
import { CARDS } from '../course/catalogue';
import type { Course } from '../course/course';
import type { Hole } from '../course/hole';
import { BallSim, type BallEvent } from '../physics/ball';
import { CLUBS, PUTTER, SHOT_TYPES, judgeLie, type Execution, type Lie } from '../physics/shot';
import { PLAYERS, playerBy } from '../physics/player';
import { BALL_RADIUS, FOOT, YARD, airDensity, rng, type Conditions, type SurfaceId } from '../physics/types';
import type { WorldView } from '../render/world';
import type { Sound } from './audio';
import { Caddie, type Decision, type Spot } from './caddie';
import { CameraRig } from './camera';
import { Explorer } from './explore';
import { graphicsMenu, type Display } from './graphicsMenu';
import { Hud, buttons, el, segment, type Choice } from './hud';
import { YardageMap } from './map';
import { holesOf, loadRound, overPar, saveRound, scorecard, type Part, type Round } from './round';
import { DAYS, expectedStrokes, nth, rollWind, scoreName, toPar, type DayId, type WindPreset } from './rules';
import { Scars } from './scars';
import { SwingPad, type SwingResult, type SwingStyle } from './swing';

type State = 'menu' | 'plan' | 'swing' | 'strike' | 'flight' | 'rest' | 'walk' | 'done';
export type Help = 'full' | 'numbers' | 'off';
interface Options { swing: SwingStyle; between: 'walk' | 'skip'; help: Help; sound: 'on' | 'off'; player: string; part: Part; tee: string; day: DayId; hole: number; pin: string; wind: WindPreset; bests: Record<string, number> }
const DEFAULTS: Options = { swing: 'drag', between: 'walk', help: 'numbers', sound: 'on', player: 'scratch', part: 'all', tee: 'middle', day: 'fair', hole: 1, pin: 'middle', wind: 'breezy', bests: {} };
/** What the game needs from the page around it. */
export interface Shell { signal: AbortSignal; open(course: string): void; display: Display }
interface ShotRecord { club: string; from: string; result: string; gained: number }

const SURFACE_NAMES: Record<SurfaceId, string> = { tee: 'tee', green: 'green', fringe: 'fringe', fairway: 'fairway', rough: 'rough', sand: 'bunker', straw: 'pine straw', native: 'native grass', waste: 'desert', path: 'cart path', roof: 'roof', water: 'water' };
const SAMPLES = 34;
const TEE = judgeLie('tee', 0, () => 0.5);

export class Game {
  private state: State = 'menu';
  private readonly options: Options;
  private readonly pad: SwingPad;
  private readonly hud: Hud;
  private readonly rig: CameraRig;
  private readonly map: YardageMap;
  private readonly caddie: Caddie;
  private random = rng((Date.now() ^ 0x5bd1e995) >>> 0);
  private cond: Conditions;
  private windMph = 0;
  private strokes = 0;
  private records: ShotRecord[] = [];
  /** The round being played, or null for a single hole. */
  private round: Round | null = null;

  private ball: BallSim;
  private lie: Lie;
  private decision!: Decision;
  private pattern: { x: number; z: number; wet: boolean }[] = [];
  private patternNext = 0;
  private patternDue = 0;
  private path: Spot[] | null = null;
  private shotStart: { x: number; y: number; z: number; surface: SurfaceId; expected: number; tee: boolean } = { x: 0, y: 0, z: 0, surface: 'tee', expected: 3, tee: true };
  private landing: Spot = { x: 0, z: 0 };
  private flightTime = 0;
  private reverse = false;
  private fast = false;
  private restAt = 0;
  private comment = '';
  private readonly explorer: Explorer;
  private readonly scars: Scars;
  /** True once the golfer has been far enough from the ball that coming back means playing it. */
  private armed = false;
  private lookX = 0; private lookY = 0;
  private hintUntil = 0;
  /** The golfer's swing runs on its own clock, whatever the player's hand did: how far back it goes, and seconds since it started. */
  private reach = 0; private swung: number | null = null;
  private pending: Execution | null = null;
  private readonly keys = new Set<string>();
  private readonly ndc = new Vector3();
  private bookOpen = false;
  private now = 0;

  constructor(private readonly course: Course, private readonly view: WorldView, private readonly canvas: HTMLCanvasElement, private readonly golfer: Golfer, cart: Cart, private readonly sound: Sound, private readonly shell: Shell) {
    this.options = { ...DEFAULTS, ...load() };
    if (this.options.hole > course.holes.length) this.options.hole = 1;
    this.options.tee = course.holes[0].tee(this.options.tee).id;
    this.cond = { windX: 0, windZ: 0, stimp: 10, firmness: 0.5, airDensity: airDensity(course.data.elevation, 22) };
    this.caddie = new Caddie(course, this.cond, playerBy(this.options.player));
    this.ball = new BallSim(course, this.cond);
    this.lie = judgeLie('tee', 0, this.random);
    this.pad = new SwingPad(this.options.swing, shell.signal);
    this.rig = new CameraRig(view.camera, course);
    this.explorer = new Explorer(course, golfer, cart, this.rig);
    this.scars = new Scars(course, view);
    this.explorer.onStep = (s, run, side) => { this.sound.step(s, run); this.scars.step(this.explorer.at, this.explorer.facing, side, s, run); };
    this.explorer.onWheel = (...w) => this.scars.wheel(...w);
    this.explorer.onBump = (v) => this.sound.bump(v);
    this.explorer.onKeepOff = (s) => { this.hud.toast(s === 'sand' ? 'Ruts in the bunker' : 'Ruts in the green', s === 'sand' ? 'They stay for the round, and a ball can finish in one.' : 'They stay for the round, and putts will feel them.'); this.toastUntil = this.now + 2.5; };
    this.map = new YardageMap(course);
    this.hud = new Hud({
      club: (s) => this.changeClub(s),
      type: (t) => this.decide({ type: t }),
      shape: (v) => this.decide({ shape: v }),
      power: (v) => this.decide({ power: v }),
      pace: (v) => { const [lo, hi] = this.paceRange(); this.decide({ pace: (Math.sqrt(lo) + (v / 1000) * (Math.sqrt(hi) - Math.sqrt(lo))) ** 2 }); },
      nudge: (s) => this.decide({ aim: this.decision.aim + s * (this.putting ? 0.12 : 0.35) }),
      ready: () => this.stepUp(), scout: () => this.startWalk(), back: () => this.startPlan(),
      book: () => this.toggleBook(), menu: () => this.showMenu(), skip: () => this.skipWalk(), cart: () => this.useCart(),
    }, this.pad);
    this.pad.onSwing = (r) => this.swing(r);
    this.map.onPick = (p) => this.pickOnMap(p);
    this.sound.muted = this.options.sound === 'off';
    this.bindInput();
    this.showStart();
  }

  private get putting(): boolean { return this.decision?.club === PUTTER; }
  private get distance(): number { return Math.hypot(this.course.pin.x - this.ball.pos.x, this.course.pin.z - this.ball.pos.z); }
  private save(): void { try { localStorage.setItem('veeter', JSON.stringify(this.options)); } catch { /* private windows */ } }

  // ------------------------------------------------------------------ rounds

  private showStart(): void {
    this.state = 'menu'; this.round = null; this.hud.chrome(false); this.hud.show(); this.view.guide.group.visible = false; this.view.beads.mesh.visible = false; this.view.grid = 0;
    const c = this.course, saved = loadRound(c), card = CARDS.find((k) => k.id === c.data.id), show = c.holes.find((h) => h.number === c.data.opening) ?? c.holes[0];
    c.play(show.number); this.view.movePin(); this.placeOnTee(show.tees[0].id);
    this.rig.cut(); this.golfer.cut(); this.swung = null; this.explorer.mode = 'foot'; this.explorer.park(this.ball.pos, this.aim);
    this.hud.home('Veeter Golf+', `${c.data.name}, ${c.data.place}. ${card?.blurb ?? ''}`, buttons([
      ...(saved ? [{ label: 'Continue your round', hint: `${nth(holesOf(c, saved.part)[saved.scores.length].number)} hole, ${toPar(overPar(c, saved))}`, go: true, act: () => this.resume(saved) }] : []),
      { label: saved ? 'New round' : `Play ${c.data.name}`, hint: saved ? undefined : `${c.holes.length} holes, walking or driving between them`, go: !saved, act: () => this.showRoundSetup() },
      { label: 'Play one hole', act: () => this.showSetup() },
      ...(CARDS.length > 1 ? [{ label: 'Choose a course', act: () => this.showCourses() }] : []),
      { label: 'Options', act: () => this.showOptions() },
    ], 'homeacts'));
  }

  private showCourses(): void {
    const list = el('div', '', 'courses');
    for (const c of CARDS) {
      const b = el('button', c.name), here = c.id === this.course.data.id; b.setAttribute('aria-pressed', String(here));
      b.append(el('small', `${c.place}. ${c.holes} holes, par ${c.par}, ${c.yards.toLocaleString('en-US')} yards.`), el('small', c.blurb));
      b.onclick = () => { if (here) this.showStart(); else this.shell.open(c.id); }; list.append(b);
    }
    this.hud.dialog([el('h2', 'Choose a course'), list, buttons([{ label: 'Back', act: () => this.showStart() }])]);
  }

  /** Who is playing, with what they hit it like on this course. */
  private playerChoice(): Node[] {
    const o = this.options, about = el('p'), tell = () => {
      const p = this.caddie.player = playerBy(o.player), drive = this.caddie.stockCarry(CLUBS[0], SHOT_TYPES[0], 1, TEE), iron = this.caddie.stockCarry(CLUBS.find((c) => c.id === '7i')!, SHOT_TYPES[0], 1, TEE);
      about.textContent = `${p.hint} Here a clean drive carries ${Math.round(drive / YARD)} yards and a 7 iron ${Math.round(iron / YARD)}.`;
    };
    tell(); return [segment('Handicap', PLAYERS.map((p) => [p.id, p.name] as [string, string]), o.player, (v) => { o.player = v; tell(); this.save(); }), about];
  }

  private teeChoice(): HTMLElement { return segment('Tees', this.course.holes[0].tees.map((t) => [t.id, t.name] as [string, string]), this.options.tee, (v) => { this.options.tee = v; this.save(); }); }

  private showRoundSetup(): void {
    const o = this.options, hint = el('p', DAYS[o.day].hint);
    const long = this.course.holes.length > 9; if (!long) o.part = 'all';
    const tees = this.teeChoice(), line = el('p'), tell = () => {
      const holes = holesOf(this.course, o.part), best = o.bests[this.record(o)];
      line.textContent = `Par ${holes.reduce((n, h) => n + h.par, 0)}, ${holes.reduce((n, h) => n + Math.round(h.length(o.tee) / YARD), 0).toLocaleString('en-US')} yards.${best === undefined ? '' : ` Your best is ${toPar(best)}.`}`;
    };
    const player = this.playerChoice(), part = segment<Part>('Holes', [['all', 'All 18'], ['front', 'Front nine'], ['back', 'Back nine']], o.part, (v) => { o.part = v; this.save(); });
    for (const e of [tees, player[0], part]) e.addEventListener('click', tell); tell();
    this.hud.dialog([
      el('h2', this.course.data.name), ...player, ...(long ? [part] : []), tees, line,
      segment('Conditions', Object.entries(DAYS).map(([id, d]) => [id, d.name] as [string, string]), o.day, (v) => { o.day = v as DayId; hint.textContent = DAYS[o.day].hint; this.save(); }), hint,
      buttons([{ label: 'Back', act: () => this.showStart() }, { label: 'Tee off', go: true, act: () => this.startRound() }]),
    ]);
  }

  private showOptions(): void {
    const o = this.options;
    this.hud.dialog([
      el('h2', 'Options'),
      segment('Help from the caddie', [['full', 'Full'], ['numbers', 'Numbers'], ['off', 'None']], o.help, (v) => { o.help = v as Help; this.save(); }),
      segment('Swing by', [['drag', 'Dragging'], ['tap', 'Tapping']], o.swing, (v) => { o.swing = v as SwingStyle; this.pad.style = o.swing; this.save(); }),
      el('p', this.course.data.credits + ' Golfer: MakeHuman. Sky, leaves, sand and dry grass: Poly Haven. Tree shapes: EZ-Tree. Swing: MultiSenseGolf motion capture. Birdsong: National Park Service, U.S. Fish and Wildlife Service.', 'credits'),
      buttons([{ label: 'Graphics', act: () => this.showGraphics(() => this.showOptions()) }, { label: 'Done', go: true, act: () => this.showStart() }]),
    ]);
  }
  private showGraphics(back: () => void): void { this.hud.dialog(graphicsMenu(this.shell.display, back)); }

  private showSetup(): void {
    const o = this.options;
    const set = <K extends 'pin' | 'wind'>(k: K) => (v: string) => { o[k] = v as Options[K]; this.save(); };
    const about = el('p'), tell = () => { const h = this.course.holes[o.hole - 1]; about.textContent = `${h.name ? `${h.name}. ` : ''}Par ${h.par}, ${Math.round(h.length(o.tee) / YARD)} yards.`; };
    const holes = segment('Hole', this.course.holes.map((h) => [String(h.number), String(h.number)] as [string, string]), String(o.hole), (v) => { o.hole = Number(v); tell(); this.save(); }), tees = this.teeChoice();
    holes.classList.add('holes'); tees.addEventListener('click', tell); tell();
    this.hud.dialog([
      el('h2', 'Play one hole'), holes, about, tees, ...this.playerChoice(),
      segment('Pin', this.course.holes[0].pins.map((p) => [p.id, p.name] as [string, string]), o.pin, set('pin')),
      segment('Wind', [['calm', 'Calm'], ['breezy', 'Breezy'], ['windy', 'Windy']], o.wind, set('wind')),
      buttons([{ label: 'Back', act: () => this.showStart() }, { label: 'Play', go: true, act: () => this.startSingle() }]),
    ]);
  }

  private startSingle(): void {
    const o = this.options;
    this.round = null; this.setWind(rollWind(o.wind, this.course.data.heading, this.random), this.stimp(10), 0.5); this.caddie.player = playerBy(o.player);
    this.startHole(o.hole, o.pin);
  }
  private startRound(): void {
    const o = this.options, day = DAYS[o.day], turn = (this.random() * day.pins.length) | 0;
    this.scars.clear();
    this.round = { player: o.player, part: o.part, tee: o.tee, day: o.day, pins: holesOf(this.course, o.part).map((_, i) => day.pins[(i + turn) % day.pins.length]), scores: [], ...rollWind(day.wind, this.course.data.heading, this.random) };
    saveRound(this.course, null); this.resume(this.round);
  }
  private resume(r: Round): void {
    this.round = r; this.setWind(r, this.stimp(DAYS[r.day].stimp), DAYS[r.day].firmness); this.caddie.player = playerBy(r.player);
    this.startHole(this.holeAt(r).number, r.pins[r.scores.length]);
  }
  /** The hole a round has reached. */
  private holeAt(r: Round): Hole { return holesOf(this.course, r.part)[r.scores.length]; }
  /** Which best score a round counts towards. */
  private record(r: { player: string; part: Part; tee: string }): string { return [this.course.data.id, r.part, r.tee, r.player].join('|'); }
  /** Green speed for the day on this course, whose greens may run faster or slower than most. */
  private stimp(day: number): number { return day + (this.course.data.stimp ?? 10) - 10; }
  private setWind(w: { mph: number; windX: number; windZ: number }, stimp: number, firmness: number): void {
    this.windMph = w.mph; this.cond = { ...this.cond, windX: w.windX, windZ: w.windZ, stimp, firmness }; this.caddie.cond = this.cond;
  }

  /** Cuts straight to the tee of a hole. */
  private startHole(number: number, pin: string): void {
    this.sound.unlock();
    this.teeUp(number, pin);
    this.hud.close(); this.hud.hideToast(); this.hud.chrome(true);
    this.startPlan(true); this.introduce();
    this.rig.cut(); this.golfer.cut(); this.explorer.park(this.ball.pos, this.aim);
  }
  /** Makes a hole the one in play, with a ball waiting on its tee. */
  private teeUp(number: number, pin: string): void {
    this.course.play(number, pin); this.view.movePin();
    this.strokes = 0; this.records = [];
    this.placeOnTee(this.round?.tee ?? this.options.tee);
  }
  private introduce(): void {
    const h = this.course.hole, p = this.course.pin;
    this.hud.toast(h.name ? `${nth(h.number)}, ${h.name}` : `${nth(h.number)} hole, par ${h.par}`, `${Math.round(h.left(this.ball.pos) / YARD)} yards, ${p.name.toLowerCase()} pin. ${p.note}`); this.restAt = this.now + 5;
  }
  /** After holing out in a round: the next tee, on foot or by cart from here unless the player skips that. */
  private nextHole(): void {
    const r = this.round!, c = this.decision.club, from = this.golfer.stance(c.id, c.loft, this.shotStart, this.decision.aim), n = r.scores.length;
    this.teeUp(this.holeAt(r).number, r.pins[n]); this.planned = -1; this.hud.close();
    if (this.options.between === 'walk') this.setOff(from, true);
    else { this.golfer.cut(); this.arrive(true); this.rig.cut(); }
  }
  private get aim(): number { return (this.decision.aim * Math.PI) / 180; }

  private placeOnTee(id: string): void {
    const tee = this.course.hole.tee(id);
    this.ball = new BallSim(this.course, this.cond);
    this.ball.place(tee.x, tee.z);
    this.lie = judgeLie('tee', 0, this.random);
    this.decision = this.caddie.firstGuess(this.ball.pos, this.lie);
  }

  // ---------------------------------------------------------------- planning

  /** `fresh` starts from a new lie; otherwise the last choices are kept. */
  private startPlan(fresh = false): void {
    this.state = 'plan'; this.planned = this.strokes; this.swung = null; this.pending = null; this.pad.stop(); this.rig.pitch = 0;
    if (fresh) this.decision = this.caddie.firstGuess(this.ball.pos, this.lie);
    this.hud.show('plan');
    this.view.tracer.reset();
    this.decide({});
  }

  private paceRange(): [number, number] { return [0.6, Math.max(6, this.distance * 2.2)]; }

  private changeClub(step: number): void {
    let i = CLUBS.indexOf(this.decision.club) + step;
    while (CLUBS[i] && CLUBS[i] !== PUTTER && !this.caddie.allowedTypes(CLUBS[i], this.lie).length) i += step;
    const club = CLUBS[Math.max(0, Math.min(CLUBS.length - 1, i))];
    const types = this.caddie.allowedTypes(club, this.lie);
    this.decide({ club, type: types.includes(this.decision.type) ? this.decision.type : types[0] ?? this.decision.type });
  }

  /** Applies a change to the plan and refreshes everything that depends on it. */
  private decide(change: Partial<Decision>): void {
    Object.assign(this.decision, change);
    const d = this.decision, putt = d.club === PUTTER;
    const target = this.target();
    const carry = putt ? d.pace : this.caddie.stockCarry(d.club, d.type, d.power, this.lie);
    const facts = this.options.help === 'off' ? [] : putt ? this.puttFacts() : this.caddie.numbers(this.ball.pos, d, this.lie).filter((f) => f.label !== 'Pin');
    if (this.options.help === 'full' && !putt) {
      const near = this.caddie.reaches(this.ball.pos, this.lie), m = near ? this.caddie.playsLike(d, this.ball.pos, this.lie) : this.caddie.carryToday(d, this.ball.pos, this.lie);
      facts.unshift({ label: near ? 'Plays' : 'Carries today', value: `${Math.round(m / YARD)}` });
    }
    this.hud.plan(d, this.lie, this.caddie.allowedTypes(d.club, this.lie), carry, facts, this.paceRange());
    this.view.guide.aim(this.ball.pos, target, putt ? 0.09 : Math.max(0.7, this.shotLength() * 0.012), putt ? 0.0022 : 0.0016);
    this.path = putt && this.options.help === 'full' ? this.caddie.puttPath(d, this.ball.pos, this.lie) : null;
    this.view.guide.roll(this.path);
    this.pattern = []; this.view.guide.clearDots();
    this.patternNext = putt || this.options.help === 'off' ? SAMPLES : 0;
    this.patternDue = this.now + 0.12;
    this.refreshHeader();
    this.drawBook();
  }

  private shotLength(): number { const d = this.decision; return d.club === PUTTER ? d.pace : this.caddie.stockCarry(d.club, d.type, d.power, this.lie); }
  private target(): Spot {
    const a = (this.decision.aim * Math.PI) / 180, r = this.shotLength();
    return { x: this.ball.pos.x + Math.sin(a) * r, z: this.ball.pos.z - Math.cos(a) * r };
  }

  private puttFacts(): { label: string; value: string }[] {
    const c = this.course, rise = (c.height(c.pin.x, c.pin.z) - c.height(this.ball.pos.x, this.ball.pos.z)) / 0.0254;
    return [{ label: 'Hole', value: Math.abs(rise) < 0.5 ? 'level' : `${Math.abs(rise).toFixed(0)} in ${rise > 0 ? 'up' : 'down'}` }, { label: 'Green speed', value: String(this.cond.stimp) }];
  }

  private refreshHeader(): void {
    const h = this.course.hole, r = this.round;
    this.hud.header(`${nth(h.number)}, par ${h.par}`, `Stroke ${this.strokes + 1}${r?.scores.length ? `, ${toPar(overPar(this.course, r))}` : ''}`);
  }

  /** Adds a few balls to the shot pattern each frame, so nothing stutters. */
  private growPattern(): void {
    if (this.state !== 'plan' || this.patternNext >= SAMPLES || this.now < this.patternDue) return;
    const until = performance.now() + 5;
    while (this.patternNext < SAMPLES && performance.now() < until) {
      const o = this.caddie.sample(this.decision, this.ball.pos, this.lie, this.options.help === 'full', ++this.patternNext);
      const dot = { x: o.end.x, z: o.end.z, wet: o.mode === 'water' };
      this.pattern.push(dot); this.view.guide.addDot(dot, dot.wet);
    }
    if (this.patternNext >= SAMPLES) this.drawBook();
  }

  private toggleBook(): void {
    if (this.bookOpen) { this.closeBook(); return; }
    if (this.hud.modalOpen || this.state === 'flight') return;
    this.bookOpen = true;
    const shade = el('div', '', 'book'), sheet = el('div', '', 'sheet'), facts = el('div', '', 'facts num');
    if (this.options.help !== 'off') for (const f of this.putting ? this.puttFacts() : this.caddie.numbers(this.ball.pos, this.decision, this.lie)) { const s = el('span', `${f.label} `); s.append(el('b', f.value)); facts.append(s); }
    const note = el('div', this.putting ? 'Contour lines are two inches of height apart. Tap to aim.' : this.options.help === 'off' ? 'Tap the map to aim there.' : this.options.help === 'full' ? 'Dots show where a normal swing finishes, wind included. Tap to aim.' : 'Dots show where a normal swing finishes with no wind. Tap to aim.', 'facts');
    sheet.append(this.map.canvas, facts, note, buttons([{ label: 'Close', go: true, act: () => this.closeBook() }]));
    shade.append(sheet); shade.addEventListener('pointerdown', (e) => { if (e.target === shade) this.closeBook(); });
    this.hud.overlay(shade);
    note.style.maxWidth = facts.style.maxWidth = `${this.bookSize()[0]}px`;
    this.drawBook();
  }
  private closeBook(): void { this.bookOpen = false; this.hud.close(); }
  private bookSize(): [number, number] {
    const close = this.distance < 32 && this.state !== 'walk', h = Math.min(innerHeight - 190, close ? 460 : 640), w = Math.min(innerWidth - 48, close ? h : h * 0.62);
    return [Math.max(180, w), Math.max(160, h)];
  }
  private drawBook(): void { if (this.bookOpen) this.map.draw(...this.bookSize(), { ball: this.ball.pos, target: this.target(), dots: this.pattern, path: this.path, me: this.state === 'walk' ? this.explorer.at : null }); }
  private pickOnMap(p: Spot): void {
    if (this.state !== 'plan') return;
    this.decide({ aim: this.caddie.headingTo(this.ball.pos, p) });
  }

  // ------------------------------------------------------------------- swing

  private stepUp(): void {
    if (this.state !== 'plan') return;
    this.sound.unlock();
    this.state = 'swing'; this.hud.show('swing'); this.distanceAtAddress = this.distance;
    this.hud.swingHint(this.options.swing === 'drag' ? 'Pull back to the mark, then push up through the ball.' : 'Tap to start, tap at the mark, tap at the ball.');
    this.pad.start(this.meterTarget());
    this.pad.element.focus({ preventScroll: true });
  }

  /** Where the planned length sits on the meter. Putts use a scale to suit the distance. */
  private meterTarget(): number {
    if (!this.putting) return this.decision.power;
    return Math.min(1, Math.sqrt(this.decision.pace / Math.max(3, this.distance * 2.2)));
  }

  private swing(r: SwingResult): void {
    const planned = this.meterTarget(), putt = this.putting;
    const miss = (v: number, slack: number) => Math.sign(v) * Math.max(0, Math.abs(v) - slack);
    const natural = this.caddie.naturalError(this.decision, this.ball.pos, this.lie, this.random, 0.55);
    const long = miss(r.length - planned, 0.022), side = miss(r.side, 0.07);
    const hurry = miss(Math.log(r.tempo), 0.55);
    const care = this.lie.spread * this.decision.type.risk;
    const ex: Execution = putt
      ? { power: natural.power + (long / planned) * 0.8, face: natural.face + side * 2.2, path: 0, strike: 1 - Math.min(0.12, Math.abs(hurry) * 0.05) }
      : { power: natural.power + long * 0.75, face: natural.face + side * 5.5 * care, path: natural.path + side * 2.5, strike: natural.strike - Math.min(0.16, Math.abs(hurry) * 0.06 * care + Math.max(0, r.length - 1.02) * 0.4) };
    const notes: string[] = [];
    if (long > 0.03) notes.push('longer than planned'); else if (long < -0.03) notes.push('shorter than planned');
    if (Math.abs(side) > 0.12) notes.push(putt ? (side > 0 ? 'pushed' : 'pulled') : side > 0 ? 'face open' : 'face shut');
    if (hurry < -0.2) notes.push('rushed'); else if (hurry > 0.2) notes.push('decelerated');
    this.comment = notes.length ? `Swing: ${notes.join(', ')}.` : 'Good swing.';
    this.pending = ex; this.swung = 0; this.reach = putt ? Math.min(1, r.length) * this.puttSwing() : fullness(r.length); this.state = 'strike'; this.hud.show(); this.hud.hideToast();
    this.view.guide.group.visible = false;
  }

  private hit(ex: Execution): void {
    const p = this.ball.pos, surface = this.lie.surface;
    this.shotStart = { x: p.x, y: p.y - BALL_RADIUS, z: p.z, surface, expected: expectedStrokes(surface, this.playing(p)), tee: this.strokes === 0 };
    this.strokes++;
    const seed = (this.random() * 1e9) | 0;
    const start = (): BallSim => { const s = new BallSim(this.course, this.cond, seed); s.place(p.x, p.z, p.y); this.caddie.strike(s, this.decision, this.shotStart, this.lie, ex); return s; };
    // Run the shot once in advance so the cameras know where to stand.
    const preview = start();
    while (preview.moving && !preview.firstLanding) preview.advance(1 / 30);
    this.landing = preview.firstLanding ?? { ...preview.pos };
    this.ball = start();
    this.ball.onEvent = (e) => this.onBallEvent(e);
    this.state = 'flight'; this.flightTime = 0; this.reverse = false; this.fast = false; this.hud.show(); this.hud.hideToast();
    this.view.tracer.reset();
    this.view.guide.group.visible = false;
    if (!this.putting) { this.scars.strike(p, this.aim, this.decision.club, this.decision.type, this.decision.power + ex.power, surface); this.footing(); }
    if (this.putting) this.sound.putt(this.ball.speed, p); else this.sound.strike(this.decision.club.id, this.decision.power, surface, ex.strike, p);
  }

  /** The prints a golfer leaves by standing in sand to play. */
  private footing(): void {
    if (this.lie.surface !== 'sand' && this.lie.surface !== 'waste') return;
    const c = this.decision.club, s = this.golfer.stance(c.id, c.loft, this.shotStart, this.decision.aim), yaw = Math.PI / 2 - this.aim + Math.PI / 2;
    for (const side of [1, -1]) this.scars.step({ x: s.x + Math.sin(yaw) * side * 0.21, z: s.z + Math.cos(yaw) * side * 0.21 }, s.yaw, 0, this.lie.surface, true);
  }
  /** Distance left the way the hole is played: straight at the pin once that is on, round the corner before. */
  private playing(p: Spot): number { const c = this.course, d = Math.hypot(c.pin.x - p.x, c.pin.z - p.z); return d < 230 ? d : Math.max(d, c.hole.left(p)); }

  private onBallEvent(e: BallEvent): void {
    const at = { x: this.ball.pos.x, z: this.ball.pos.z };
    switch (e.kind) {
      case 'bounce': this.sound.bounce(e.speed, e.surface, at); this.scars.bounce(this.ball.pos, this.ball.vel, e.speed, e.surface); break;
      case 'tree': if (e.part === 'trunk') this.sound.trunk(at); else this.sound.leaves(at); break;
      case 'wall': this.sound.trunk(at); break;
      case 'pin': this.sound.pin(at); break;
      case 'lip': if (e.speed > 0.3) this.sound.pin(at); break;
      case 'splash': this.sound.splash(at); this.view.water.splash(this.ball.pos.x, this.ball.pos.z, this.view.time); break;
      case 'holed': this.sound.cup(at); break;
    }
  }

  private finishShot(): void {
    const b = this.ball, s = this.shotStart, from = SURFACE_NAMES[s.surface], club = this.decision.club.name;
    this.state = 'rest'; this.restAt = this.now + 2.6;
    const log = (result: string, after: number, penalty = 0) => { const gained = s.expected - after - 1 - penalty; this.records.push({ club, from, result, gained }); return gained; };
    if (b.mode === 'holed') {
      log('holed', 0); this.hud.toast(scoreName(this.strokes, this.course.hole.par), this.comment); return;
    }
    if (b.mode === 'water' || b.mode === 'ob') {
      this.strokes++;
      const drop = b.mode === 'water' ? this.dropSpot() : s, left = this.playing(drop);
      log(b.mode === 'water' ? 'water' : 'out of bounds', expectedStrokes(b.mode === 'water' ? 'rough' : s.surface, left), 1);
      this.hud.toast(b.mode === 'water' ? 'In the water' : 'Out of bounds', this.comment); return;
    }
    const free = b.resting === 'path', to = free ? this.relief() : b.pos, surface = free ? 'rough' : b.resting, left = Math.hypot(this.course.pin.x - to.x, this.course.pin.z - to.z);
    if (free) b.place(to.x, to.z);
    this.lie = free ? { ...judgeLie(this.course.surface(to.x, to.z), 0, () => 0.6), label: 'Free drop' } : this.scars.spoil(judgeLie(surface, b.lastImpact, this.random), to);
    const gained = log(SURFACE_NAMES[surface], expectedStrokes(surface, this.playing(b.pos)));
    const away = surface === 'green' || left < 15 ? `${(left / FOOT).toFixed(left < 3 ? 1 : 0)} feet` : `${Math.round(left / YARD)} yards`;
    const title = free ? `Free drop off the path, ${away} left` : surface === 'green' ? `${away} left` : `${this.lie.label}, ${away} left`;
    this.hud.toast(title, `${this.comment} ${gained >= 0 ? 'Gained' : 'Lost'} ${Math.abs(gained).toFixed(2)} strokes on a tour player.`);
  }

  /** After the pause at the end of a shot. */
  private moveOn(): void {
    this.hud.hideToast();
    const mode = this.ball.mode;
    if (mode === 'holed') { this.showScore(); return; }
    if (mode === 'water' || mode === 'ob') { this.showPenalty(mode); return; }
    this.goToBall();
  }
  private goToBall(): void {
    const s = this.shotStart, far = Math.hypot(this.ball.pos.x - s.x, this.ball.pos.z - s.z);
    if (this.options.between === 'walk' && far > 7) this.startWalk(true);
    else { this.startPlan(true); this.explorer.tidy(this.ball.pos, this.aim, 45); if (far > 7) this.golfer.cut(); this.rig.cut(); }
  }

  /** The nearest spot off the cart path that is no closer to the hole. */
  private relief(): Spot {
    const c = this.course, b = this.ball.pos, pin = c.pin, limit = Math.hypot(b.x - pin.x, b.z - pin.z);
    for (let r = 0.6; r < 15; r += 0.3) for (let a = 0; a < 24; a++) {
      const x = b.x + Math.cos((a / 24) * 2 * Math.PI) * r, z = b.z + Math.sin((a / 24) * 2 * Math.PI) * r;
      if (c.fields.path.bilinear(x, z) < -0.4 && Math.hypot(x - pin.x, z - pin.z) >= limit - 0.05 && !['sand', 'water', 'green'].includes(c.surface(x, z)) && !c.outOfBounds(x, z) && !c.structures.near(x, z)) return { x, z };
    }
    return b;
  }
  /** Dry ground near where the ball crossed into the hazard, no closer to the hole. */
  private dropSpot(): Spot {
    const c = this.course, dry = this.ball.lastDry, pin = c.pin, limit = Math.hypot(dry.x - pin.x, dry.z - pin.z);
    for (let r = 0.5; r < 30; r += 0.5) for (let a = 0; a < 24; a++) {
      const x = dry.x + Math.cos((a / 24) * 2 * Math.PI) * r, z = dry.z + Math.sin((a / 24) * 2 * Math.PI) * r;
      if (c.fields.water.bilinear(x, z) < -1.8 && Math.hypot(x - pin.x, z - pin.z) >= limit - 0.2 && c.surface(x, z) !== 'sand') return { x, z };
    }
    return this.shotStart;
  }

  private showPenalty(mode: 'water' | 'ob'): void {
    const s = this.shotStart, pin = this.course.pin, yd = (p: Spot) => Math.round(Math.hypot(pin.x - p.x, pin.z - p.z) / YARD);
    const to = (p: Spot, surface: SurfaceId) => {
      this.hud.close();
      const origin = s; this.ball = new BallSim(this.course, this.cond); this.ball.place(p.x, p.z, p.y);
      this.lie = surface === 'rough' ? { ...judgeLie('rough', 0, () => 0.6), label: 'Rough, dropped' } : judgeLie(surface, 0, () => 0.6);
      this.shotStart = origin; this.goToBall();
    };
    const choices: Choice[] = [];
    if (mode === 'water') {
      const d = this.dropSpot(), surface = this.course.surface(d.x, d.z);
      choices.push({ label: 'Drop by the water', hint: `${yd(d)} yards left, from the ${SURFACE_NAMES[surface]}`, go: true, act: () => to(d, surface) });
    }
    choices.push({ label: 'Go back and replay the shot', hint: `${yd(s)} yards, from the ${s.tee ? 'tee' : 'same spot'}`, go: mode === 'ob', act: () => to(s, s.surface) });
    this.hud.dialog([el('h2', mode === 'water' ? 'In the water' : 'Out of bounds'), el('p', `One penalty stroke. You will be playing stroke ${this.strokes + 1}.`), buttons(choices, 'stack')]);
  }

  // ----------------------------------------------------------------- walking

  /** Sets off after a shot, or steps away from the ball to look around. */
  private startWalk(after = false): void {
    const c = this.decision.club;
    this.setOff(this.golfer.stance(c.id, c.loft, after ? this.shotStart : this.ball.pos, this.decision.aim), after);
  }
  private setOff(from: { x: number; z: number; yaw: number }, after: boolean): void {
    this.state = 'walk'; this.hud.show('walk'); this.hud.hideToast(); this.refreshHeader();
    this.armed = after; this.explorer.start(from.x, after ? this.shotStart.y : this.ball.pos.y, from.z, from.yaw, after ? Math.atan2(this.ball.pos.x - from.x, from.z - this.ball.pos.z) : this.aim);
    this.explorer.club = this.decision.club.id; this.explorer.easeIn = after ? 0 : 0.8; if (after) this.rig.cut();
    this.lookX = this.lookY = 0; this.hintUntil = this.walks++ < 2 ? this.now + 9 : 0;
    this.view.guide.group.visible = false;
  }
  private walks = 0;
  private toastUntil = 0;
  private useCart(): void {
    if (this.state !== 'walk') return;
    const e = this.explorer;
    if (e.driving) { if (e.exit()) { this.sound.seat(); e.club = this.freshLie() ? this.caddie.firstGuess(this.ball.pos, this.lie).club.id : this.decision.club.id; } }
    else if (e.nearCart) { e.enter(); this.sound.seat(); }
  }
  private skipWalk(): void { if (this.state !== 'walk') return; this.explorer.mode = 'foot'; this.golfer.cut(); this.arrive(this.freshLie()); this.rig.cut(); }
  /** True when the ball has moved since the last plan, so the plan must start over. */
  private freshLie(): boolean { return this.planned !== this.strokes; }
  private planned = 0;
  private arrive(fresh: boolean): void { this.startPlan(fresh); if (fresh && !this.strokes) this.introduce(); this.explorer.tidy(this.ball.pos, this.aim, 45); this.settle = 1.1; this.sound.engine(null); }
  /** Seconds of gentler camera movement after walking up to the ball. */
  private settle = 0;

  private walk(dt: number): void {
    const k = this.keys, c = this.course, e = this.explorer, stick = this.hud.stick, idle = this.hud.modalOpen;
    let ahead = -stick.y, right = stick.x;
    if (k.has('KeyW') || k.has('ArrowUp')) ahead += 1; if (k.has('KeyS') || k.has('ArrowDown')) ahead -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) right += 1; if (k.has('KeyA') || k.has('ArrowLeft')) right -= 1;
    const sprint = k.has('ShiftLeft') || k.has('ShiftRight') || Math.hypot(stick.x, stick.y) > 0.94;
    e.update(dt, idle ? { ahead: 0, right: 0, sprint: false, lookX: 0, lookY: 0 } : { ahead: Math.max(-1, Math.min(1, ahead)), right: Math.max(-1, Math.min(1, right)), sprint, lookX: this.lookX, lookY: this.lookY });
    this.lookX = this.lookY = 0; if (e.stopped) this.useCart();
    this.sound.engine(e.driving ? e.speed : null, Math.max(0, ahead), e.ground);
    if (this.toastUntil && this.now > this.toastUntil) { this.toastUntil = 0; this.hud.hideToast(); }
    const b = this.ball.pos, d = Math.hypot(b.x - e.at.x, b.z - e.at.z);
    if (!e.driving && this.scars.repair(e.at, 1.6)) { this.hud.toast('Pitch mark repaired'); this.toastUntil = this.now + 1.8; }
    if (d > 6) this.armed = true;
    if (this.armed && !e.driving && d < 1.7) { this.arrive(this.freshLie()); return; }
    const pin = Math.hypot(c.pin.x - e.at.x, c.pin.z - e.at.z), touch = matchMedia('(pointer: coarse)').matches;
    const hint = this.now > this.hintUntil ? '' : touch ? 'The stick moves you, and pushing it all the way sprints. Drag anywhere else to look.' : e.driving ? 'W and S drive, A and D steer. Drag to look around.' : 'WASD to move, Shift to jog. Drag to look around.';
    const teeing = !this.strokes, name = teeing ? `${nth(c.hole.number)} tee` : 'Ball';
    const arriving = e.driving && d < 14 ? (teeing ? 'The tee is close. Get out and walk to your ball.' : 'Your ball is close. Get out and walk to it.') : hint;
    this.hud.walkInfo(d <= 12 ? `Ball ${(d / FOOT).toFixed(0)} ft away` : teeing ? `${name} ${Math.round(d / YARD)} yd` : `Ball ${Math.round(d / YARD)} yd, pin ${Math.round(pin / YARD)} yd`, this.freshLie() ? 'Skip' : 'Go back', e.driving ? 'Get out' : e.nearCart ? 'Drive' : null, arriving);
  }

  // ----------------------------------------------------------------- scoring

  private showScore(): void {
    this.state = 'done'; this.hud.show(); this.view.beads.mesh.visible = false; this.view.grid = 0;
    const c = this.course, table = el('table'), head = el('tr'), r = this.round;
    head.append(el('th', 'Shot'), el('th', 'Finished'), el('th', 'Strokes gained')); table.append(head);
    this.records.forEach((k) => {
      const tr = el('tr'); tr.append(el('td', `${k.club} from the ${k.from}`), el('td', k.result), el('td', `${k.gained >= 0 ? '+' : '−'}${Math.abs(k.gained).toFixed(2)}`, `num ${k.gained >= 0 ? 'good' : 'bad'}`)); table.append(tr);
    });
    const worst = [...this.records].sort((a, b) => a.gained - b.gained)[0];
    const lesson = worst && worst.gained < -0.15 ? `The ${worst.club.toLowerCase()} from the ${worst.from} cost you most.` : 'No shot cost you much.';
    const content: Node[] = [el('h1', scoreName(this.strokes, c.hole.par)), el('p', `${this.strokes} ${this.strokes === 1 ? 'stroke' : 'strokes'}. ${lesson}`)];
    if (r) {
      r.scores.push(this.strokes); const n = r.scores.length;
      content.push(scorecard(c, r), table);
      if (n < holesOf(c, r.part).length) {
        saveRound(c, r);
        content.push(buttons([{ label: 'Quit', act: () => this.quit() }, { label: `On to the ${nth(this.holeAt(r).number)}`, go: true, act: () => this.nextHole() }]));
      } else {
        const total = overPar(c, r), key = this.record(r), old = this.options.bests[key], best = old === undefined || total < old;
        saveRound(c, null); if (best) { this.options.bests = { ...this.options.bests, [key]: total }; this.save(); }
        content.splice(2, 0, el('p', `You played ${c.data.name} in ${r.scores.reduce((a, b) => a + b)}, ${total === 0 ? 'level par' : total > 0 ? `${total} over par` : `${-total} under par`}. ${best ? (old === undefined ? '' : 'Your best yet with this golfer and these tees.') : `Your best with this golfer and these tees is ${toPar(old)}.`}`));
        content.push(buttons([{ label: 'Done', act: () => this.quit() }, { label: 'Play again', go: true, act: () => this.startRound() }]));
      }
    } else content.push(table, buttons([{ label: 'Change setup', act: () => this.showSetup() }, { label: 'Play it again', go: true, act: () => this.startSingle() }]));
    this.hud.dialog(content);
  }
  private quit(): void { this.showStart(); }

  private showMenu(): void {
    if (this.hud.modalOpen) { this.bookOpen = false; if (this.state !== 'done') this.hud.close(); return; }
    if (this.state === 'flight' || this.state === 'rest') return;
    const o = this.options;
    this.hud.dialog([
      ...(this.round ? [scorecard(this.course, this.round)] : []),
      el('h2', 'Settings'),
      segment('Between shots', [['walk', 'Walk'], ['skip', 'Skip to the ball']], o.between, (v) => { o.between = v; this.save(); }),
      segment('Help from the caddie', [['full', 'Full'], ['numbers', 'Numbers'], ['off', 'None']], o.help, (v) => { o.help = v; this.save(); if (this.state === 'plan') this.decide({}); }),
      segment('Swing by', [['drag', 'Dragging'], ['tap', 'Tapping']], o.swing, (v) => { o.swing = v; this.pad.style = v; this.save(); }),
      segment('Sound', [['on', 'On'], ['off', 'Off']], o.sound, (v) => { o.sound = v; this.sound.setMuted(v === 'off'); this.save(); }),
      el('p', 'Full help adds the wind to the shot pattern, tells you what the shot plays, and draws the line of a putt. Numbers gives you distances and leaves the wind and the read to you.'),
      buttons([{ label: 'Graphics', act: () => this.showGraphics(() => { this.hud.close(); this.showMenu(); }) }]),
      buttons([{ label: this.round ? 'Leave round' : 'Quit hole', act: () => this.quit() }, { label: 'Resume', go: true, act: () => { this.hud.close(); if (this.state === 'swing') this.startPlan(); } }]),
    ]);
  }

  // ------------------------------------------------------------------- input

  private bindInput(): void {
    let drag: { id: number; x: number; y: number } | null = null;
    this.canvas.addEventListener('pointerdown', (e) => {
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; this.canvas.setPointerCapture(e.pointerId);
      if (this.state === 'flight') this.fast = true;
      if (this.state === 'rest') this.restAt = Math.min(this.restAt, this.now + 0.05);
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (!drag || drag.id !== e.pointerId) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
      if (this.state === 'plan') {
        this.rig.pitch = Math.max(-0.3, Math.min(0.35, this.rig.pitch + dy * 0.0006));
        if (dx) this.decide({ aim: this.decision.aim - dx * (this.putting ? 0.03 : 0.045) });
      } else if (this.state === 'walk') {
        this.lookX += dx * 0.0052; this.lookY += dy * 0.0036;
      }
    });
    for (const t of ['pointerup', 'pointercancel'] as const) this.canvas.addEventListener(t, () => { drag = null; this.fast = false; });
    const { signal } = this.shell;
    addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      if (this.hud.modalOpen) { if (e.code === 'Escape' || e.code === 'KeyM') { if (this.bookOpen) this.closeBook(); } return; }
      const typing = (e.target as HTMLElement).tagName === 'INPUT';
      if (this.state === 'plan' && !typing) {
        const step = (e.shiftKey ? 4 : 1) * (this.putting ? 0.12 : 0.35);
        if (e.code === 'ArrowLeft') this.decide({ aim: this.decision.aim - step });
        else if (e.code === 'ArrowRight') this.decide({ aim: this.decision.aim + step });
        else if (e.code === 'ArrowUp') this.changeClub(-1);
        else if (e.code === 'ArrowDown') this.changeClub(1);
        else if (e.code === 'Space' || (e.code === 'Enter' && (e.target as HTMLElement).tagName !== 'BUTTON')) { e.preventDefault(); this.stepUp(); }
      } else if (this.state === 'swing' && e.code === 'Escape') this.startPlan();
      if (this.state === 'walk') { if (e.code === 'KeyE' || e.code === 'KeyF') this.useCart(); if (e.code.startsWith('Arrow')) e.preventDefault(); }
      if (e.code === 'KeyM') this.toggleBook();
    }, { signal });
    addEventListener('keyup', (e) => this.keys.delete(e.code), { signal });
    addEventListener('blur', () => this.keys.clear(), { signal });
    addEventListener('resize', () => { this.drawBook(); }, { signal });
  }

  // -------------------------------------------------------------- frame loop

  update(dt: number): void {
    this.now += dt;
    this.pad.update();
    const b = this.ball, before = { x: b.pos.x, z: b.pos.z };
    switch (this.state) {
      case 'menu': {
        // Drift slowly round the golfer on the tee, with the hole beyond.
        const a = this.aim - 0.1 + Math.sin(this.now * 0.09) * 0.32, r = innerWidth < innerHeight ? 5.2 : 4.6, fx = Math.sin(a), fz = -Math.cos(a), wide = innerWidth > innerHeight ? -2.6 : 1.35;
        this.rig.want(b.pos.x - fx * r, 1.25, b.pos.z - fz * r, { x: b.pos.x + fx * 6 - fz * wide, y: b.pos.y + 1.1, z: b.pos.z + fz * 6 + fx * wide }, 44);
        this.rig.update(dt, 3, 3); this.showGolfer(dt);
        break;
      }
      case 'plan': case 'swing':
        if (this.restAt && this.now > this.restAt) { this.hud.hideToast(); this.restAt = 0; }
        this.growPattern();
        this.rig.address(b.pos, this.decision.aim, this.distance, this.putting);
        this.settle -= dt; this.rig.update(dt, this.settle > 0 ? 3.2 : 9, this.settle > 0 ? 3.8 : 12);
        this.swingClub(dt);
        break;
      case 'strike':
        this.rig.address(b.pos, this.decision.aim, this.distance, this.putting); this.rig.update(dt, 9, 12);
        this.swingClub(dt);
        break;
      case 'flight': {
        const speed = this.fast ? 4 : 1;
        b.advance(dt * speed); if (b.mode === 'ground') this.scars.roll(b.pos, b.resting);
        this.flightTime += dt * speed; this.showGolfer(dt);
        this.follow(dt);
        if (!b.moving) this.finishShot();
        break;
      }
      case 'rest':
        this.follow(dt); this.showGolfer(dt);
        if (this.now > this.restAt) { this.restAt = 0; this.moveOn(); }
        break;
      case 'walk': this.walk(dt); break;
      case 'done': this.follow(dt); this.showGolfer(dt); break;
    }
    if (this.state !== 'walk') this.explorer.rest(dt);
    this.frame(dt, before);
  }

  /** Plays the swing at a golfer's tempo once the player has finished theirs, and strikes the ball at the bottom. */
  private swingClub(dt: number): void {
    const ready = this.pending;
    if (ready && this.swung !== null) {
      const contact = Golfer.impact(this.putting, this.reach), before = this.swung, whoosh = contact - 0.27;
      this.swung += dt;
      if (!this.putting && before < whoosh && this.swung >= whoosh) this.sound.whoosh(this.reach);
      if (this.swung >= contact) { this.pending = null; this.hit(ready); return; }
    }
    this.showGolfer(dt);
  }
  /** Stands the golfer over the shot being played, or the one just hit. */
  private showGolfer(dt: number): void {
    const playing = this.state === 'menu' || this.state === 'plan' || this.state === 'swing' || this.state === 'strike', c = this.decision.club;
    if (!playing && this.swung !== null) this.swung += dt;
    this.golfer.play(dt, c.id, c.loft, playing ? this.ball.pos : { ...this.shotStart, y: this.shotStart.y }, this.decision.aim, this.reach, this.swung, this.state === 'plan' ? 1 : 0);
  }
  /** Long putts take a longer stroke. */
  private puttSwing(): number { return 0.35 + 0.65 * Math.min(1, this.distanceAtAddress / 18); }
  private distanceAtAddress = 5;

  private follow(dt: number): void {
    const b = this.ball, s = this.shotStart, p = b.pos;
    const total = Math.hypot(this.landing.x - s.x, this.landing.z - s.z), gone = Math.hypot(p.x - s.x, p.z - s.z);
    const dir = total > 0.5 ? { x: (this.landing.x - s.x) / total, z: (this.landing.z - s.z) / total } : { x: 0, z: -1 };
    if (this.putting || total < 45) {
      const lag = this.putting ? 3 : 5.5, up = this.putting ? 1.5 : 1.9, side = this.putting ? 0.75 : 0.6;
      const h = (this.decision.aim * Math.PI) / 180, k = Math.max(0, gone - 1.5) * 0.75;
      this.rig.want(s.x + Math.sin(h) * (k - lag) + Math.cos(h) * side, up, s.z - Math.cos(h) * (k - lag) + Math.sin(h) * side, { x: p.x, y: p.y + 0.1, z: p.z }, this.putting ? 44 : 46);
      this.rig.update(dt, 2.4, 6);
      return;
    }
    if (!this.reverse && gone > total * 0.52) {
      // Cut to a camera past the landing spot, looking back up the hole.
      this.reverse = true;
      const right = (this.landing.x - this.course.greenCentre.x) * -dir.z + (this.landing.z - this.course.greenCentre.z) * dir.x, first = right > 0 ? -1 : 1;
      const spots = [21, 27, 15].flatMap((on) => [first, -first].map((side) => ({ x: this.landing.x + dir.x * on - dir.z * 8 * side, z: this.landing.z + dir.z * on + dir.x * 8 * side })));
      this.reverseAt = spots.find((q) => !this.course.data.trees.some((t) => Math.hypot(t[0] - q.x, t[1] - q.z) < t[3] + 2)) ?? spots[0];
      this.rig.want(this.reverseAt.x, 2.6, this.reverseAt.z, p, 40);
      this.rig.cut();
    }
    if (this.reverse) {
      const d = Math.hypot(p.x - this.reverseAt.x, p.z - this.reverseAt.z);
      this.rig.want(this.reverseAt.x, 2.6, this.reverseAt.z, p, d > 30 ? 34 : 40);
      this.rig.update(dt, 2, 14);
    } else {
      const tall = innerWidth < innerHeight, back = tall ? 5.4 : 4.7, over = tall ? -0.42 : 0.25;
      this.rig.want(s.x - dir.x * back - dir.z * over, 1.85, s.z - dir.z * back + dir.x * over, p, 46);
      this.rig.update(dt, 2, this.flightTime < 0.5 ? 5 : 10);
    }
  }
  private reverseAt: Spot = { x: 0, z: 0 };

  /** Screen height hidden by a panel, eased so the view glides when panels change. */
  private cover = 0; private aside = 0;

  private frame(dt: number, before: Spot): void {
    const v = this.view, cam = v.camera, b = this.ball, onGreen = this.putting && (this.state === 'plan' || this.state === 'swing');
    const planning = this.state === 'plan' || this.state === 'swing';
    v.guide.group.visible = planning;
    // Quiet moments get a shallow lens: the menu picture, and a putt once the eye is down on the green.
    v.focus(this.state === 'menu' ? Math.hypot(b.pos.x - cam.position.x, b.pos.z - cam.position.z) + 2 : onGreen ? this.distance + 9 : null, 0.005);
    const read = (onGreen || (this.state === 'walk' && this.lie.surface === 'green')) && this.options.help !== 'off';
    v.beads.mesh.visible = read; v.grid = read ? 1 : 0;
    const step = dt > 0 ? 1 / dt : 0;
    v.ball.update(b.pos, { x: (b.pos.x - before.x) * step, z: (b.pos.z - before.z) * step }, dt, cam.position, cam.fov, innerHeight);
    if (this.state === 'flight' && !this.putting) v.tracer.add(b.pos);
    if ((this.state === 'flight' || this.state === 'rest') && !this.putting) { v.tracer.opacity = this.state === 'rest' ? Math.max(0, (this.restAt - this.now) / 2.6) : 1; v.tracer.update(cam.position, 0.0011); }
    else v.tracer.reset();

    // Keep the target clear of the planning panel on tall screens.
    const small = innerWidth < 900 && innerHeight > 480, want = !small ? 0 : this.state === 'plan' || this.state === 'swing' ? this.hud.panelHeight() : this.state === 'strike' ? this.cover : 0;
    this.cover = this.state === 'plan' && !this.cover ? want : Math.abs(want - this.cover) < 1 ? want : this.cover + (want - this.cover) * Math.min(1, dt * 5);
    // On a sideways phone the panel sits at the left instead, so the view slides right.
    const aside = innerHeight <= 480 && this.state === 'plan' ? this.hud.panelWidth() * 0.45 : 0;
    this.aside = Math.abs(aside - this.aside) < 1 ? aside : this.aside + (aside - this.aside) * Math.min(1, dt * 5);
    const cover = this.cover; if (cover || this.aside) cam.setViewOffset(innerWidth, innerHeight, -this.aside, cover * 0.74, innerWidth, innerHeight); else if (cam.view?.enabled) cam.clearViewOffset();
    cam.updateMatrixWorld();

    if (this.state !== 'menu') {
      const heading = Math.atan2(cam.matrixWorld.elements[8] * -1, cam.matrixWorld.elements[10]);
      const toward = Math.atan2(this.cond.windX, -this.cond.windZ);
      this.hud.wind(this.windMph, ((toward - heading) * 180) / Math.PI);
      const pin = this.course.pin;
      this.ndc.set(pin.x, this.course.height(pin.x, pin.z) + 2.75, pin.z).project(cam);
      const visible = this.ndc.z < 1 && this.ndc.z > 0 && Math.abs(this.ndc.x) < 0.95 && this.ndc.y < 0.95 && this.ndc.y > -0.9;
      const tagged = planning || (this.state === 'walk' && this.strokes > 0);
      const from = this.state === 'walk' ? this.explorer.at : b.pos, d = Math.hypot(pin.x - from.x, pin.z - from.z);
      this.hud.tag(((this.ndc.x + 1) / 2) * innerWidth, ((1 - this.ndc.y) / 2) * innerHeight, visible && tagged && this.ndc.y < 1 - 190 / innerHeight && this.options.help !== 'off' ? (d < 25 ? `${(d / FOOT).toFixed(0)} ft` : `${Math.round(d / YARD)} yd`) : null);
      this.pointTheWay();
    }
    const e = cam.matrixWorld.elements; this.sound.listen(cam.position.x, cam.position.z, e[0], e[2]); this.sound.ambience(this.windMph, this.now, dt);
  }

  /** Marks the ball or the next tee while the golfer is on the way to it. */
  private pointTheWay(): void {
    const b = this.ball.pos, a = this.explorer.at, d = Math.hypot(b.x - a.x, b.z - a.z);
    if (this.state !== 'walk' || d < 9 || this.hud.modalOpen) { this.hud.mark(0, 0, null); return; }
    const q = this.ndc.set(b.x, b.y + 1.2, b.z).applyMatrix4(this.view.camera.matrixWorldInverse), behind = q.z > 0; q.applyMatrix4(this.view.camera.projectionMatrix);
    const x = behind ? (q.x > 0 ? -9 : 9) : q.x;
    this.hud.mark(((x + 1) / 2) * innerWidth, ((1 - (behind ? 0 : q.y)) / 2) * innerHeight, `${this.strokes ? 'Ball' : `${nth(this.course.hole.number)} tee`} ${Math.round(d / YARD)} yd`);
  }

  /** For automated play-throughs. */
  get debug() {
    return {
      explorer: this.explorer, options: this.options,
      state: this.state, strokes: this.strokes, ball: { ...this.ball.pos, mode: this.ball.mode }, lie: this.lie, decision: this.decision, wind: this.cond, distance: this.distance,
      decide: (c: Partial<Decision>) => this.decide(c), stepUp: () => this.stepUp(), swing: (r: SwingResult) => { this.pad.stop(); this.swing(r); }, target: () => this.meterTarget(), pattern: this.pattern,
      place: (x: number, z: number) => { this.ball.place(x, z); this.lie = judgeLie(this.course.surface(x, z), 0, () => 0.6); this.startPlan(true); this.rig.cut(); this.golfer.cut(); },
      clubs: CLUBS, records: this.records, round: this.round,
    };
  }
  get wind(): Conditions { return this.cond; }
}

/** How far back the golfer goes for a length on the meter. Tour players barely shorten a full shot, so the upper half fills out. */
function fullness(length: number): number { const l = Math.max(0.16, Math.min(1, length)); return l * (1 - l) + l * (1 - (1 - l) ** 1.5); }

function load(): Partial<Options> {
  try {
    const now = localStorage.getItem('veeter'); if (now) return JSON.parse(now) as Partial<Options>;
    // Settings from when the Dam 9 was the only course, with best scores kept by tee alone.
    const old = JSON.parse(localStorage.getItem('dam9') ?? '{}') as Partial<Options>;
    return { ...old, bests: Object.fromEntries(Object.entries(old.bests ?? {}).map(([tee, n]) => [`dam9|all|${tee}|scratch`, n])) };
  } catch { return {}; }
}
