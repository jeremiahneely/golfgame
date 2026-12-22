import { Vector3 } from 'three';
import { Golfer } from '../actors/golfer';
import type { Cart } from '../actors/cart';
import type { Course } from '../course/course';
import { BallSim, type BallEvent } from '../physics/ball';
import { CLUBS, PUTTER, judgeLie, type Execution, type Lie } from '../physics/shot';
import { FOOT, YARD, airDensity, rng, type Conditions, type SurfaceId } from '../physics/types';
import type { WorldView } from '../render/world';
import { Sound, type SoundFile } from './audio';
import { Caddie, type Decision, type Spot } from './caddie';
import { CameraRig } from './camera';
import { Explorer } from './explore';
import { Hud, buttons, el, segment, type Choice } from './hud';
import { YardageMap } from './map';
import { FOUR_DAYS, expectedStrokes, rollWind, scoreName, toPar, type DaySetup, type WindPreset } from './rules';
import { SwingPad, type SwingResult, type SwingStyle } from './swing';

type State = 'menu' | 'plan' | 'swing' | 'strike' | 'flight' | 'rest' | 'walk' | 'done';
export type Help = 'full' | 'numbers' | 'off';
interface Options { swing: SwingStyle; between: 'walk' | 'skip'; help: Help; sound: 'on' | 'off'; tee: string; pin: string; wind: WindPreset; best: number | null }
const DEFAULTS: Options = { swing: 'drag', between: 'walk', help: 'numbers', sound: 'on', tee: 'back', pin: 'middle', wind: 'breezy', best: null };
interface ShotRecord { club: string; from: string; result: string; gained: number }

const SURFACE_NAMES: Record<SurfaceId, string> = { tee: 'tee', green: 'green', fringe: 'fringe', fairway: 'fairway', rough: 'rough', sand: 'bunker', straw: 'pine straw', water: 'water' };
const SAMPLES = 34;

export class Game {
  private state: State = 'menu';
  private readonly options: Options;
  private readonly sound: Sound;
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
  private tournament: { day: number; scores: number[] } | null = null;
  private day: DaySetup | null = null;

  private ball: BallSim;
  private lie: Lie;
  private decision!: Decision;
  private pattern: { x: number; z: number; wet: boolean }[] = [];
  private patternNext = 0;
  private patternDue = 0;
  private path: Spot[] | null = null;
  private shotStart: { x: number; z: number; surface: SurfaceId; expected: number; tee: boolean } = { x: 0, z: 0, surface: 'tee', expected: 3, tee: true };
  private landing: Spot = { x: 0, z: 0 };
  private flightTime = 0;
  private reverse = false;
  private fast = false;
  private restAt = 0;
  private comment = '';
  private readonly explorer: Explorer;
  /** True once the golfer has been far enough from the ball that coming back means playing it. */
  private armed = false;
  private lookX = 0; private lookY = 0;
  private hintUntil = 0;
  /** How far back the club is shown, and seconds since it started down. */
  private back = 0; private down: number | null = null;
  private pending: Execution | null = null; private pendingTop = 0;
  private readonly keys = new Set<string>();
  private readonly ndc = new Vector3();
  private bookOpen = false;
  private now = 0;

  constructor(private readonly course: Course, private readonly view: WorldView, private readonly canvas: HTMLCanvasElement, private readonly golfer: Golfer, cart: Cart, sounds: Promise<SoundFile>) {
    this.sound = new Sound(sounds);
    this.options = { ...DEFAULTS, ...load() };
    this.cond = { windX: 0, windZ: 0, stimp: 10, firmness: 0.5, airDensity: airDensity(course.data.elevation, 22) };
    this.caddie = new Caddie(course, this.cond);
    this.ball = new BallSim(course, this.cond);
    this.lie = judgeLie('tee', 0, this.random);
    this.pad = new SwingPad(this.options.swing);
    this.rig = new CameraRig(view.camera, course);
    this.explorer = new Explorer(course, golfer, cart, this.rig);
    this.explorer.onStep = (s, run) => this.sound.step(s, run);
    this.explorer.onBump = (v) => this.sound.bump(v);
    this.explorer.onKeepOff = (s) => { this.hud.toast(s === 'sand' ? 'Stuck in the sand' : 'Keep the cart off the green', s === 'sand' ? 'Reverse out.' : 'Park beside it and walk on.'); this.toastUntil = this.now + 2.5; };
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
    this.placeOnTee();
    this.showStart();
  }

  private get putting(): boolean { return this.decision?.club === PUTTER; }
  private get distance(): number { return Math.hypot(this.course.pin.x - this.ball.pos.x, this.course.pin.z - this.ball.pos.z); }
  private save(): void { try { localStorage.setItem('dam9', JSON.stringify(this.options)); } catch { /* private windows */ } }

  // ------------------------------------------------------------------ rounds

  private showStart(): void {
    this.state = 'menu'; this.hud.chrome(false); this.hud.show(); this.view.guide.group.visible = false; this.view.beads.mesh.visible = false; this.view.grid = 0;
    const d = this.course.data, o = this.options;
    const pick = <K extends keyof Options>(k: K) => (v: Options[K] & string) => { o[k] = v; this.save(); };
    this.rig.cut(); this.golfer.cut(); this.back = 0; this.down = null; this.explorer.mode = 'foot'; this.explorer.park(this.ball.pos, this.aim);
    this.hud.dialog([
      el('h1', 'The 6th at Dam 9'),
      el('p', `Par 3, 160 yards from the back, water both sides. Arroyo del Oso, Albuquerque, at ${Math.round(d.elevation / FOOT / 10) * 10} feet, where the ball flies further than your yardages say.`),
      buttons([
        { label: 'Play the four days', hint: o.best === null ? 'Thursday to Sunday. The pin, wind and greens get harder.' : `Thursday to Sunday. Your best is ${toPar(o.best)}.`, go: true, act: () => this.startTournament() },
        { label: 'Play one hole', hint: 'Set the tee, pin and wind yourself.', act: () => this.showSetup() },
      ], 'stack'),
      segment('Help from the caddie', [['full', 'Full'], ['numbers', 'Numbers'], ['off', 'None']], o.help, pick('help')),
      segment('Swing by', [['drag', 'Dragging'], ['tap', 'Tapping']], o.swing, (v) => { o.swing = v; this.pad.style = v; this.save(); }),
      el('p', d.credits + ' Golfer: MakeHuman. Sky, leaves, sand and dry grass: Poly Haven. Tree shapes: EZ-Tree. Birdsong: National Park Service, U.S. Fish and Wildlife Service.', 'credits'),
    ]);
  }

  private showSetup(): void {
    const o = this.options;
    const set = <K extends 'tee' | 'pin' | 'wind'>(k: K) => (v: string) => { o[k] = v as Options[K]; this.save(); };
    this.hud.dialog([
      el('h2', 'Set up the hole'),
      segment('Tee', this.course.tees.map((t) => [t.id, t.name] as [string, string]), o.tee, set('tee')),
      segment('Pin', this.course.pins.map((p) => [p.id, p.name] as [string, string]), o.pin, set('pin')),
      segment('Wind', [['calm', 'Calm'], ['breezy', 'Breezy'], ['windy', 'Windy']], o.wind, set('wind')),
      buttons([{ label: 'Back', act: () => this.showStart() }, { label: 'Play', go: true, act: () => {
        this.tournament = null; this.day = null;
        this.startHole(o.tee, o.pin, o.wind, 10, 0.5);
      } }]),
    ]);
  }

  private startTournament(): void { this.tournament = { day: 0, scores: [] }; this.startDay(); }
  private startDay(): void {
    const d = this.day = FOUR_DAYS[this.tournament!.day];
    this.startHole('back', d.pin, d.wind, d.stimp, d.firmness);
    this.hud.toast(d.name, `${this.course.pin.name} pin, greens at ${d.stimp}. ${this.course.pin.note}`);
    this.restAt = this.now + 4.5;
  }

  private startHole(tee: string, pin: string, wind: WindPreset, stimp: number, firmness: number): void {
    this.sound.unlock();
    this.course.pin = this.course.pins.find((p) => p.id === pin) ?? this.course.pins[0];
    this.view.movePin();
    const w = rollWind(wind, this.course.data.heading, this.random);
    this.windMph = w.mph;
    this.cond = { ...this.cond, windX: w.windX, windZ: w.windZ, stimp, firmness };
    this.caddie.cond = this.cond;
    this.strokes = 0; this.records = [];
    this.placeOnTee(tee);
    this.hud.close(); this.hud.hideToast(); this.hud.chrome(true);
    this.startPlan(true);
    this.rig.cut(); this.golfer.cut(); this.explorer.park(this.ball.pos, this.aim);
  }
  private get aim(): number { return (this.decision.aim * Math.PI) / 180; }

  private placeOnTee(id = this.options.tee): void {
    const tee = this.course.tees.find((t) => t.id === id) ?? this.course.tees[0];
    this.ball = new BallSim(this.course, this.cond);
    this.ball.place(tee.x, tee.z);
    this.lie = judgeLie('tee', 0, this.random);
    this.decision = this.caddie.firstGuess(this.ball.pos, this.lie);
  }

  // ---------------------------------------------------------------- planning

  /** `fresh` starts from a new lie; otherwise the last choices are kept. */
  private startPlan(fresh = false): void {
    this.state = 'plan'; this.planned = this.strokes; this.back = 0; this.down = null; this.pending = null; this.pad.stop(); this.rig.pitch = 0;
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
    const facts = this.options.help === 'off' ? [] : putt ? this.puttFacts() : this.caddie.numbers(this.ball.pos).filter((f) => f.label !== 'Pin');
    if (this.options.help === 'full' && !putt) facts.unshift({ label: 'Plays', value: `${Math.round(this.caddie.playsLike(d, this.ball.pos, this.lie) / YARD)}` });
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
    const where = this.day ? `${this.day.name}, ` : '';
    this.hud.header(`Stroke ${this.strokes + 1}`, `${where}par ${this.course.data.par}`);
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
    if (this.options.help !== 'off') for (const f of this.putting ? this.puttFacts() : this.caddie.numbers(this.ball.pos)) { const s = el('span', `${f.label} `); s.append(el('b', f.value)); facts.append(s); }
    const note = el('div', this.putting ? 'Contour lines are two inches of height apart. Tap to aim.' : this.options.help === 'off' ? 'Tap the map to aim there.' : this.options.help === 'full' ? 'Dots show where a normal swing finishes, wind included. Tap to aim.' : 'Dots show where a normal swing finishes with no wind. Tap to aim.', 'facts');
    sheet.append(this.map.canvas, facts, note, buttons([{ label: 'Close', go: true, act: () => this.closeBook() }]));
    shade.append(sheet); shade.addEventListener('pointerdown', (e) => { if (e.target === shade) this.closeBook(); });
    this.hud.overlay(shade);
    note.style.maxWidth = facts.style.maxWidth = `${this.bookSize()[0]}px`;
    this.drawBook();
  }
  private closeBook(): void { this.bookOpen = false; this.hud.close(); }
  private bookSize(): [number, number] {
    const close = this.distance < 32, h = Math.min(innerHeight - 190, close ? 460 : 640), w = Math.min(innerWidth - 48, close ? h : h * 0.62);
    return [Math.max(180, w), Math.max(160, h)];
  }
  private drawBook(): void { if (this.bookOpen) this.map.draw(...this.bookSize(), this.ball.pos, this.target(), this.pattern, this.path); }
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
    this.pending = ex; this.pendingTop = Math.min(1, putt ? r.length : Math.max(0.16, r.length)); this.state = 'strike'; this.hud.show(); this.hud.hideToast();
    this.view.guide.group.visible = false;
  }

  private hit(ex: Execution): void {
    const p = this.ball.pos, surface = this.lie.surface;
    this.shotStart = { x: p.x, z: p.z, surface, expected: expectedStrokes(surface, this.distance), tee: this.strokes === 0 };
    this.strokes++;
    const seed = (this.random() * 1e9) | 0;
    const start = (): BallSim => { const s = new BallSim(this.course, this.cond, seed); s.place(p.x, p.z); this.caddie.strike(s, this.decision, this.shotStart, this.lie, ex); return s; };
    // Run the shot once in advance so the cameras know where to stand.
    const preview = start();
    while (preview.moving && !preview.firstLanding) preview.advance(1 / 30);
    this.landing = preview.firstLanding ?? { ...preview.pos };
    this.ball = start();
    this.ball.onEvent = (e) => this.onBallEvent(e);
    this.state = 'flight'; this.flightTime = 0; this.reverse = false; this.fast = false; this.hud.show(); this.hud.hideToast();
    this.view.tracer.reset();
    this.view.guide.group.visible = false;
    if (this.putting) this.sound.putt(this.ball.speed, p); else this.sound.strike(this.decision.club.id, this.decision.power, surface, ex.strike, p);
  }

  private onBallEvent(e: BallEvent): void {
    const at = { x: this.ball.pos.x, z: this.ball.pos.z };
    switch (e.kind) {
      case 'bounce': this.sound.bounce(e.speed, e.surface, at); break;
      case 'tree': if (e.part === 'trunk') this.sound.trunk(at); else this.sound.leaves(at); break;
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
      log('holed', 0); this.hud.toast(scoreName(this.strokes, this.course.data.par), this.comment); return;
    }
    if (b.mode === 'water' || b.mode === 'ob') {
      this.strokes++;
      const drop = b.mode === 'water' ? this.dropSpot() : s, left = Math.hypot(this.course.pin.x - drop.x, this.course.pin.z - drop.z);
      log(b.mode === 'water' ? 'water' : 'out of bounds', expectedStrokes(b.mode === 'water' ? 'rough' : s.surface, left), 1);
      this.hud.toast(b.mode === 'water' ? 'In the water' : 'Out of bounds', this.comment); return;
    }
    const surface = this.course.surface(b.pos.x, b.pos.z), left = this.distance;
    this.lie = judgeLie(surface, b.lastImpact, this.random);
    const gained = log(SURFACE_NAMES[surface], expectedStrokes(surface, left));
    const away = surface === 'green' || left < 15 ? `${(left / FOOT).toFixed(left < 3 ? 1 : 0)} feet` : `${Math.round(left / YARD)} yards`;
    const title = surface === 'green' ? `${away} left` : `${this.lie.label}, ${away} left`;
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
      const origin = s; this.ball = new BallSim(this.course, this.cond); this.ball.place(p.x, p.z);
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
    const c = this.decision.club, from = this.golfer.stance(c.id, c.loft, after ? { ...this.shotStart, y: 0 } : this.ball.pos, this.decision.aim);
    this.state = 'walk'; this.hud.show('walk'); this.hud.hideToast(); this.refreshHeader();
    this.armed = after; this.explorer.start(from.x, from.z, from.yaw, after ? Math.atan2(this.ball.pos.x - from.x, from.z - this.ball.pos.z) : this.aim);
    this.explorer.club = c.id; this.explorer.easeIn = after ? 0 : 0.8; if (after) this.rig.cut();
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
  private freshLie(): boolean { return this.strokes > 0 && this.planned !== this.strokes; }
  private planned = 0;
  private arrive(fresh: boolean): void { this.startPlan(fresh); this.explorer.tidy(this.ball.pos, this.aim, 45); this.settle = 1.1; this.sound.engine(null); }
  /** Seconds of gentler camera movement after walking up to the ball. */
  private settle = 0;

  private walk(dt: number): void {
    const k = this.keys, c = this.course, e = this.explorer, stick = this.hud.stick, idle = this.hud.modalOpen;
    let ahead = -stick.y, right = stick.x;
    if (k.has('KeyW') || k.has('ArrowUp')) ahead += 1; if (k.has('KeyS') || k.has('ArrowDown')) ahead -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) right += 1; if (k.has('KeyA') || k.has('ArrowLeft')) right -= 1;
    const sprint = k.has('ShiftLeft') || k.has('ShiftRight') || Math.hypot(stick.x, stick.y) > 0.94;
    e.update(dt, idle ? { ahead: 0, right: 0, sprint: false, lookX: 0, lookY: 0 } : { ahead: Math.max(-1, Math.min(1, ahead)), right: Math.max(-1, Math.min(1, right)), sprint, lookX: this.lookX, lookY: this.lookY });
    this.lookX = this.lookY = 0;
    this.sound.engine(e.driving ? e.speed : null, Math.max(0, ahead), c.surface(e.at.x, e.at.z));
    if (this.toastUntil && this.now > this.toastUntil) { this.toastUntil = 0; this.hud.hideToast(); }
    const b = this.ball.pos, d = Math.hypot(b.x - e.at.x, b.z - e.at.z);
    if (d > 6) this.armed = true;
    if (this.armed && !e.driving && d < 1.7) { this.arrive(this.freshLie()); return; }
    const pin = Math.hypot(c.pin.x - e.at.x, c.pin.z - e.at.z), touch = matchMedia('(pointer: coarse)').matches;
    const hint = this.now > this.hintUntil ? '' : touch ? 'The stick moves you, and pushing it all the way sprints. Drag anywhere else to look.' : e.driving ? 'W and S drive, A and D steer. Drag to look around.' : 'WASD to move, Shift to sprint. Drag to look around.';
    const arriving = e.driving && d < 14 ? 'Your ball is close. Get out and walk to it.' : hint;
    this.hud.walkInfo(d > 12 ? `Ball ${Math.round(d / YARD)} yd, pin ${Math.round(pin / YARD)} yd` : `Ball ${(d / FOOT).toFixed(0)} ft away`, this.freshLie() ? 'Skip' : 'Go back', e.driving ? 'Get out' : e.nearCart ? 'Drive' : null, arriving);
  }

  // ----------------------------------------------------------------- scoring

  private showScore(): void {
    this.state = 'done'; this.hud.show(); this.view.beads.mesh.visible = false; this.view.grid = 0;
    const par = this.course.data.par, table = el('table'), head = el('tr');
    head.append(el('th', 'Shot'), el('th', 'Finished'), el('th', 'Strokes gained')); table.append(head);
    this.records.forEach((r) => {
      const tr = el('tr'); tr.append(el('td', `${r.club} from the ${r.from}`), el('td', r.result), el('td', `${r.gained >= 0 ? '+' : '−'}${Math.abs(r.gained).toFixed(2)}`, `num ${r.gained >= 0 ? 'good' : 'bad'}`)); table.append(tr);
    });
    const worst = [...this.records].sort((a, b) => a.gained - b.gained)[0];
    const lesson = worst && worst.gained < -0.15 ? `The ${worst.club.toLowerCase()} from the ${worst.from} cost you most.` : 'No shot cost you much. That is how par threes are played.';
    const content: Node[] = [el('h1', scoreName(this.strokes, par)), el('p', `${this.strokes} ${this.strokes === 1 ? 'stroke' : 'strokes'}. ${lesson}`), table];
    const t = this.tournament;
    if (t) {
      t.scores.push(this.strokes);
      const total = t.scores.reduce((a, b) => a + b - par, 0);
      content.push(el('p', `${t.scores.map((s, i) => `${FOUR_DAYS[i].name} ${s}`).join(', ')}. ${t.day < 3 ? 'So far' : 'Final score'}: ${toPar(total)}.`));
      if (t.day < 3) { t.day++; content.push(buttons([{ label: 'Quit', act: () => this.quit() }, { label: `On to ${FOUR_DAYS[t.day].name}`, go: true, act: () => this.startDay() }])); }
      else {
        const best = this.options.best === null || total < this.options.best;
        if (best) { this.options.best = total; this.save(); }
        content.push(el('p', best ? 'Your best four days yet.' : `Your best is ${toPar(this.options.best!)}.`), buttons([{ label: 'Done', act: () => this.quit() }, { label: 'Play again', go: true, act: () => this.startTournament() }]));
      }
    } else content.push(buttons([{ label: 'Change setup', act: () => this.showSetup() }, { label: 'Play it again', go: true, act: () => this.startHole(this.options.tee, this.options.pin, this.options.wind, 10, 0.5) }]));
    this.hud.dialog(content);
  }
  private quit(): void { this.tournament = null; this.day = null; this.placeOnTee('back'); this.showStart(); }

  private showMenu(): void {
    if (this.hud.modalOpen) { this.bookOpen = false; if (this.state !== 'done') this.hud.close(); return; }
    if (this.state === 'flight' || this.state === 'rest') return;
    const o = this.options;
    this.hud.dialog([
      el('h2', 'Settings'),
      segment('Between shots', [['walk', 'Walk'], ['skip', 'Skip to the ball']], o.between, (v) => { o.between = v; this.save(); }),
      segment('Help from the caddie', [['full', 'Full'], ['numbers', 'Numbers'], ['off', 'None']], o.help, (v) => { o.help = v; this.save(); if (this.state === 'plan') this.decide({}); }),
      segment('Swing by', [['drag', 'Dragging'], ['tap', 'Tapping']], o.swing, (v) => { o.swing = v; this.pad.style = v; this.save(); }),
      segment('Sound', [['on', 'On'], ['off', 'Off']], o.sound, (v) => { o.sound = v; this.sound.setMuted(v === 'off'); this.save(); }),
      el('p', 'Full help adds the wind to the shot pattern, tells you what the shot plays, and draws the line of a putt. Numbers gives you distances and leaves the wind and the read to you.'),
      buttons([{ label: 'Quit hole', act: () => this.quit() }, { label: 'Resume', go: true, act: () => { this.hud.close(); if (this.state === 'swing') this.startPlan(); } }]),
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
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    addEventListener('resize', () => { this.drawBook(); });
  }

  // -------------------------------------------------------------- frame loop

  update(dt: number): void {
    this.now += dt;
    this.pad.update();
    const b = this.ball, before = { x: b.pos.x, z: b.pos.z };
    switch (this.state) {
      case 'menu': {
        // Drift slowly round the golfer on the tee, with the hole beyond.
        const a = this.aim - 0.1 + Math.sin(this.now * 0.09) * 0.32, r = 5.6, fx = Math.sin(a), fz = -Math.cos(a), wide = innerWidth > 900 ? -2.6 : 0;
        this.rig.want(b.pos.x - fx * r, 1.35, b.pos.z - fz * r, { x: b.pos.x + fx * 6 - fz * wide, y: this.course.height(b.pos.x, b.pos.z) + 1.1, z: b.pos.z + fz * 6 + fx * wide }, 44);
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
        b.advance(dt * speed); this.flightTime += dt * speed; this.showGolfer(dt);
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

  /** Moves the club with the player's pull, brings it down when they do, and strikes the ball at the bottom. */
  private swingClub(dt: number): void {
    const s = this.pad.stroke, putt = this.putting, contact = Golfer.impact(putt), ready = this.pending;
    if (this.down === null) {
      const to = ready ? this.pendingTop : s.down !== null ? s.top : s.position, rate = ready ? 3.4 : 2.6;
      this.back += Math.max(-rate * dt, Math.min(rate * dt, (to - this.back) * Math.min(1, dt * 16)));
      const soon = s.down === 0 || (s.down !== null && s.down <= contact);
      if ((ready || (this.state === 'swing' && soon)) && this.back > to - 0.05) { this.down = 0; if (!putt) this.sound.whoosh(this.back); }
    } else {
      if (!ready && this.state === 'swing' && s.down === null) { this.down = null; this.golfer.ease(); this.showGolfer(0); return; }
      this.down += dt;
      // Wait just above the ball until the player has pushed through it.
      if (!ready) this.down = Math.min(this.down, contact - 0.05);
      else if (this.down >= contact) { this.pending = null; this.hit(ready); }
    }
    if (this.state !== 'flight') this.showGolfer(dt);
  }
  /** Stands the golfer over the shot being played, or the one just hit. */
  private showGolfer(dt: number): void {
    const playing = this.state === 'plan' || this.state === 'swing' || this.state === 'strike', c = this.decision.club;
    if (!playing && this.down !== null) this.down += dt;
    this.golfer.play(dt, c.id, c.loft, playing ? this.ball.pos : { ...this.shotStart, y: this.course.height(this.shotStart.x, this.shotStart.z) }, this.decision.aim, this.back * (this.putting ? this.puttSwing() : 1), this.down, this.state === 'plan' ? 1 : 0);
  }
  /** Long putts take a longer stroke. */
  private puttSwing(): number { return 0.35 + 0.65 * Math.min(1, this.distanceAtAddress / 18); }
  private distanceAtAddress = 5;

  private follow(dt: number): void {
    const b = this.ball, s = this.shotStart, p = b.pos;
    const total = Math.hypot(this.landing.x - s.x, this.landing.z - s.z), gone = Math.hypot(p.x - s.x, p.z - s.z);
    const dir = total > 0.5 ? { x: (this.landing.x - s.x) / total, z: (this.landing.z - s.z) / total } : { x: 0, z: -1 };
    if (this.putting || total < 45) {
      const lag = this.putting ? 2.6 : 5.5, up = this.putting ? 1.15 : 1.9;
      const h = (this.decision.aim * Math.PI) / 180, k = Math.max(0, gone - 1.5) * 0.75;
      this.rig.want(s.x + Math.sin(h) * k - Math.sin(h) * lag, up, s.z - Math.cos(h) * k + Math.cos(h) * lag, { x: p.x, y: p.y + 0.1, z: p.z }, this.putting ? 44 : 46);
      this.rig.update(dt, 2.4, 6);
      return;
    }
    if (!this.reverse && gone > total * 0.52) {
      // Cut to a camera past the landing spot, looking back up the hole.
      this.reverse = true;
      const side = this.landing.x > this.course.greenCentre.x ? -1 : 1;
      this.rig.want(this.landing.x + dir.x * 21 - dir.z * 8 * side, 2.6, this.landing.z + dir.z * 21 + dir.x * 8 * side, p, 40);
      this.reverseAt = { x: this.landing.x + dir.x * 21 - dir.z * 8 * side, z: this.landing.z + dir.z * 21 + dir.x * 8 * side };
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
      const tagged = planning || this.state === 'walk';
      const from = this.state === 'walk' ? this.explorer.at : b.pos, d = Math.hypot(pin.x - from.x, pin.z - from.z);
      this.hud.tag(((this.ndc.x + 1) / 2) * innerWidth, ((1 - this.ndc.y) / 2) * innerHeight, visible && tagged && this.ndc.y < 1 - 190 / innerHeight && this.options.help !== 'off' ? (d < 25 ? `${(d / FOOT).toFixed(0)} ft` : `${Math.round(d / YARD)} yd`) : null);
    }
    const e = cam.matrixWorld.elements; this.sound.listen(cam.position.x, cam.position.z, e[0], e[2]); this.sound.ambience(this.windMph, this.now, dt);
  }

  /** For automated play-throughs. */
  get debug() {
    return {
      state: this.state, strokes: this.strokes, ball: { ...this.ball.pos, mode: this.ball.mode }, lie: this.lie, decision: this.decision, wind: this.cond, distance: this.distance,
      decide: (c: Partial<Decision>) => this.decide(c), stepUp: () => this.stepUp(), swing: (r: SwingResult) => { this.pad.stop(); this.swing(r); }, target: () => this.meterTarget(), pattern: this.pattern,
      place: (x: number, z: number) => { this.ball.place(x, z); this.lie = judgeLie(this.course.surface(x, z), 0, () => 0.6); this.startPlan(true); this.rig.cut(); this.golfer.cut(); },
      clubs: CLUBS, records: this.records,
    };
  }
  get wind(): Conditions { return this.cond; }
}

function load(): Partial<Options> { try { return JSON.parse(localStorage.getItem('dam9') ?? '{}') as Partial<Options>; } catch { return {}; } }
