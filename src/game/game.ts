import { clearSpot } from './drops';
import { Mesh, Vector3 } from 'three';
import { Golfer, type Short } from '../actors/golfer';
import type { Cart } from '../actors/cart';
import type { Course } from '../course/course';
import type { Hole } from '../course/hole';
import { choiceAt, clockAt, clockHour, flying, isTime, rollDay, weatherAt, weatherNow, type Day, type Weather } from '../course/weather';
import { BallSim, type BallEvent } from '../physics/ball';
import { CLUBS, PERFECT, PUTTER, SETUP_RANGE, SHOT_TYPES, hopOf, hopRoom, isPutt, judgeLie, puttScatter, riskOf, typeBy, type Execution, type Lie, type Setup, type Club } from '../physics/shot';
import { WORST_BALL, WORST_FRIEND, add, healed, hurt, left, level, nameOf, piled, severity, fatal, worsened, type Injury } from '../physics/injury';
import { playerBy } from '../physics/player';
import { GOLFER_LOOKS } from '../people/golfers';
import { BALL_RADIUS, FOOT, MPH, YARD, rng, type Conditions, type SurfaceId, gaussian } from '../physics/types';
import type { View as WorldView } from '../render/view';
import type { Sound } from './audio';
import { Caddie, type Decision, type Spot } from './caddie';
import { CameraRig } from './camera';
import { Director, STANCES, type Setting } from './cameras';
import { BUSY, CHARGE, GOT, HERE, NOBODY, RILED, SERENE, SPILT, greeting, onTheWay } from './drinkWords';
import { Drinks, type Stall } from './drinks';
import { MODES } from '../net/friend';
import type { Scene, Told } from '../people/trolley';
import { type Collector, type Collectors, type Noise } from './collectors';
import { CARTS, cause, delivery, describe, lucky, opening, taunt } from './crashes';
import { Explorer, type Crash, type Steering } from './explore';
import { Fare, stumbled, whiffed, type Coming } from './fare';
import type { Display } from './graphicsMenu';
import { type ClubChoice, Hud, sideways } from './hud';
import { YardageMap } from './map';
import { CourseMap } from './overview';
import { MiniGame, loadMini, miniRecord, saveMini } from './minigolf';
import { STROKES } from '../people/acts';
import type { Group, News, Person, You } from '../people/field';
import type { Others } from '../people/others';
import { CAR, GOT as RAN, IRATE, LOOSE, YARDS, trespass, type Told as CarTold } from '../people/neighbour';
import { Driveway } from './driveway';
import type { Kind as OnRoad, Vehicle } from '../course/roads';
import { HAUNTS, SAYS, visit } from '../people/heckler';
import { Link, REASONS } from '../net/link';
import { DEATH, pickedUp, standing, type Blow, type Member } from '../net/protocol';
import * as words from '../people/words';
import { DOWN, popped } from './ballooning';
import { grumble, mood, uproar } from './operators';
import { DRILLS, record, saveOptions, type Options, type Help } from './options';
import { Party, cartMove, colourOf, shade, teeSpots, SHEET, type Doing } from './party';
import { Practice } from './practice';
import { trialRecap } from './recap';
import { Race, runSlip, runTable, runTitle } from './race';
import { gateName } from './trialPanel';
import { holesOf, overPar, saveRound, scorecard, type Round } from './round';
import { finishSlip } from './finish';
import { HELP_NAMES, runs } from '../net/board';
import { clock, portion, trialRecord, type RunCard } from '../net/run';
import { settingsPages } from './settings';
import { voicePanel } from './voicePanel';
import { box, buttons, el, segment, type Choice } from '../menu/parts';
import type { AreaKind } from '../course/practice';
import { Staff } from './staff';
import { Visit } from './visit';
import { Sip } from '../actors/sip';
import { caddieLook, stops } from '../course/walking';
import { Looper } from './looper';
import type { Ragdoll } from '../actors/ragdoll';
import { cartPrice } from '../net/card';
import { doorstep, houseOf, type Bar } from '../course/bars';
import type { Verdict } from '../course/coliseum';
import { affected, airshot, bloodAlcohol, conditionFrom, COOLER, fresh, hunger, impaired, luck, mood as feeling, stuffed, tiredness, wearOff, type Condition } from '../physics/refreshment';
import { Room } from '../render/room';
import { GROUNDS, PINS, conditionsOn, dealPins, expectedStrokes, isNormalGround, isPins, nth, scoreName, toPar, type GroundId } from './rules';
import { Scars } from './scars';
import { SwingPad, type SwingResult } from './swing';
import { Show } from '../tour/show';
import { careerLeaderboard, finishCareerTour } from '../tour/career';
import { loadCareer, saveCareerTour } from '../tour/careerState';
import { careerCash, dollars, recordRefreshment, refreshmentQuote, ROUND_ALLOWANCE, roundSpending, upgradedPlayer, upgradeTotal } from '../tour/careerSpending';
import { Field, endDay, saveTour, suddenDeath, type Outcome, type Tour } from '../tour/tournament';
import type { Ascent, Burst } from '../course/ascent';
import type { Fan } from '../tour/gallery';

/** `tv` is something the television is showing before a tee shot. */
/** Radians a second across the view from which on 30 pictures a second show as steps: some two points of a phone's screen from one to the next. */
const SWEEP = 0.08, AHEAD = new Vector3();
type State = 'tv' | 'plan' | 'swing' | 'strike' | 'flight' | 'rest' | 'walk' | 'inside' | 'done' | 'dead';
/** What the game needs from the page around it. */
export interface Shell { signal: AbortSignal; options: Options; display: Display;
  /** Goes back to the menus. `setup` opens them where a hole is chosen. */
  leave(to: 'home' | 'setup' | 'room' | 'career'): void;
  /** Loads the course afresh and carries on, after the device took the graphics away. */
  restart(course: string, start: Start): void }
/** The air before any day has been drawn. */
const STILL: Weather = { id: 'sunny', hour: 9, much: 1, mph: 0, from: 0, windX: 0, windZ: 0, f: 72 };
/** How loud each kind of rain is. */
const RAINFALL: Partial<Record<Weather['id'], number>> = { drizzle: 0.18, rain: 0.42, storm: 0.6 };
/** Said under a card with holes slept through. */
const BLACKED = 'Holes you slept through keep this card out of your records and off the leaderboard.';
/** What somebody who was out cold is found to have taken on a hole: anything from twice par to three times par. */
const lostHole = (par: number, random: () => number): number => 2 * par + Math.floor(random() * (par + 1));
/** What to play: a new round, one left unfinished, a single hole, practice, a tournament, or the round in a room of friends. Tees, golfer and conditions come from the options. */
export type Start = 'round' | 'hole' | 'practice' | Round | Tour | Link;
export const isTour = (s: Start): s is Tour => typeof s === 'object' && 'rivals' in s;
interface ShotRecord { club: string; from: string; result: string }

const SURFACE_NAMES: Record<SurfaceId, string> = { tee: 'tee', green: 'green', fringe: 'fringe', fairway: 'fairway', rough: 'rough', sand: 'bunker', straw: 'pine straw', native: 'native grass', prairie: 'prairie grass', waste: 'desert', rock: 'rocks', path: 'cart path', carpet: 'carpet', roof: 'roof', water: 'water' };
/** What the long grass is called on this course. */
const grassNames = (c: Course): void => {
  const links = c.links || c.shore, forest = c.data.look?.forest;
  SURFACE_NAMES.prairie = c.data.look?.fescue ? 'fescue' : links || forest ? 'long grass' : 'prairie grass'; SURFACE_NAMES.waste = c.data.look?.plants === 'wiregrass' ? 'native sand' : c.dunes ? 'open sand' : links ? 'beach' : forest ? 'bare ground' : 'desert'; SURFACE_NAMES.straw = forest === true ? 'fallen leaves' : c.data.look?.shore ? 'needles' : 'pine straw';
};
/** On a links or among dunes the deep stuff is gorse or fescue. In oak woods the ground is leaves, or rock and dirt. */
const local = (c: Course, lie: Lie, at: Spot): Lie => lie.surface === 'waste' && c.data.look?.plants === 'wiregrass' ? { ...lie, label: lie.quality === 'buried' ? 'Native sand, up against wiregrass' : 'Native sand' } : c.data.look?.forest ? { ...lie, label: lie.label.replace('Pine straw', c.data.look.forest === 'pine' ? 'Pine straw' : 'Fallen leaves').replace('Desert gravel', 'Bare ground') } : c.data.look?.shore ? { ...lie, label: lie.label.replace('Pine straw', 'Cypress needles').replace('Desert gravel', 'Beach sand') } : c.dunes && lie.surface === 'waste' ? { ...lie, label: lie.label.replace('Desert gravel', 'Open sand') } : lie.surface === 'prairie' && (c.links || c.dunes) ? { ...lie, label: lie.label.replace(/prairie grass/i, (w) => { const s = c.tall(at.x, at.z) > 0.8 ? 'gorse' : 'fescue'; return w[0] === 'P' ? s[0].toUpperCase() + s.slice(1) : s; }) } : lie;
const SAMPLES = 34;
/** Keys that work a short shot's setup, and how far one press moves it. */
const LEVERS: Record<string, [keyof Setup | 'power', number]> = { KeyQ: ['face', -3], KeyE: ['face', 3], KeyA: ['ball', -0.5], KeyD: ['ball', 0.5], KeyZ: ['hands', -0.5], KeyC: ['hands', 0.5], KeyS: ['power', -0.02], KeyW: ['power', 0.02] };

/** What is on the roads, in words. */
const ROAD: Record<OnRoad, string> = { car: 'a car', van: 'a delivery van', truck: 'a tractor-trailer' }, CAPITAL = (w: string): string => w[0].toUpperCase() + w.slice(1);

export class Game {
  private state: State = 'plan';
  private readonly options: Options;
  private readonly pad: SwingPad;
  private readonly hud: Hud;
  private readonly rig: CameraRig;
  private readonly director: Director;
  private readonly map: YardageMap;
  private overview: CourseMap | null = null;
  private readonly caddie: Caddie;
  private random = rng((Date.now() ^ 0x5bd1e995) >>> 0);
  private cond: Conditions;
  /** Today's weather, which also decides the wind. */
  private weather: Weather;
  private strokes = 0;
  /** Penalties for dying on this hole. They stay apart from the strokes, because no strokes is what makes a tee shot a tee shot. */
  private fines = 0;
  private get taken(): number { return this.strokes + this.fines; }
  private records: ShotRecord[] = [];
  /** The round being played, or null for a single hole. */
  private round: Round | null = null;
  /** The practice session, and the round waiting for it to finish. */
  private practice: Practice | null = null; private waiting: Round | null = null;
  /** The mini golf, which no menu mentions: it is found by walking up to it. `outside` is what was being played before, and puts it back. */
  private mini: MiniGame | null = null; private outside: { start: Start; back: string; leave: () => void } | null = null;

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

  constructor(private readonly course: Course, private readonly view: WorldView, private readonly canvas: HTMLCanvasElement, private readonly golfer: Golfer, cart: Cart, private readonly collectors: Collectors, private readonly others: Others, private readonly sound: Sound, private readonly shell: Shell) {
    this.options = shell.options; grassNames(course);
    this.weather = STILL; this.cond = conditionsOn(course.data, 'normal', STILL);
    this.caddie = new Caddie(course, this.cond, playerBy(this.options.player));
    this.ball = new BallSim(course, this.cond);
    this.lie = judgeLie('tee', 0, this.random, this.cond.deepRough);
    this.pad = new SwingPad(this.options.swing, shell.signal);
    this.rig = new CameraRig(view.camera, course); this.director = new Director(course, this.rig);
    this.explorer = new Explorer(course, golfer, cart, this.rig);
    this.scars = new Scars(course, view);
    this.explorer.onStep = (s, run, side) => { if (this.state === 'inside') { this.sound.step('path', false); return; } this.sound.step(s, run); this.scars.step(this.explorer.at, this.explorer.facing, side, s, run); };
    this.explorer.onWheel = (...w) => this.scars.wheel(...w);
    this.explorer.onBump = (v) => this.sound.bump(v);
    this.explorer.onKeepOff = (s) => { this.hud.toast(s === 'sand' ? 'Ruts in the bunker' : 'Ruts in the green', s === 'sand' ? 'They stay for the round, and a ball can finish in one.' : 'They stay for the round, and putts will feel them.'); this.toastUntil = this.now + 2.5; };
    this.explorer.onCrash = () => { this.hud.show(); this.hud.hideToast(); this.toastUntil = 0; this.hud.find(null); this.closeBook(); this.sound.engine(null); this.report = null; };
    this.explorer.onKnock = (v, at, solid) => this.wreckage(v, at, solid);
    this.explorer.onSplash = (x, y, z, v) => this.plunge(x, y, z, v);
    this.explorer.onFume = (x, y, z, wet) => { if (wet) { this.sound.bubble({ x, z }); view.debris.spray('water', { x, y, z }, Math.random() - 0.5, Math.random() - 0.5, 4, 0.3, 0.8, 3, 0.012); view.water.splash(x, z, view.time); } else view.debris.puff('smoke', { x, y, z }, (Math.random() - 0.5) * 0.3, 1.1, (Math.random() - 0.5) * 0.3, 0.3, 0.3, 2.2); };
    this.explorer.others = () => [...collectors.solids, ...(this.driveway && !this.driveway.car.hunting ? this.driveway.car.rounds : []), ...(others.gallery.visitors.length ? others.gallery.about(this.explorer.at.x, this.explorer.at.z, 3).map((f) => ({ x: f.x, z: f.z, r: 0.3 })) : []), ...(this.party?.solids() ?? []), ...this.drinks.solids((s) => this.hunted(s), (s, v) => { if (v > 1.5 && this.explorer.cartSpeed > 1.5) this.spite(s, false, v, true); })]; this.explorer.onSwipe = (yaw) => this.clout(yaw);
    collectors.onNoise = (n, at, c) => { this.unheard.push([n, at, c]); }; collectors.onSweep = (...a) => { view.practice.sweep(...a); };
    this.explorer.folk = () => { const about: readonly Spot[] = this.party ? this.others.field.people.filter((p) => p.act !== 'ride' && p.act !== 'fall') : this.show ? this.show.near(this.explorer.at, 3) : this.others.field.people; return this.looper?.person.group.visible ? [...about, this.looper.at] : about; }; others.field.onNews = (n) => this.news(n);
    this.explorer.sky = () => this.cond;
    this.explorer.onDown = (c) => this.injure(c);
    this.explorer.onUp = () => this.getUp();
    this.explorer.onWrecked = () => this.wrecked();
    this.map = new YardageMap(course);
    this.hud = new Hud({
      club: (s) => this.changeClub(s), clubs: () => this.clubChoices(), pick: (id) => { const c = CLUBS.find((k) => k.id === id); if (c && this.state === 'plan' && this.playable(c)) this.pickClub(c); },
      type: (t) => this.decide(this.fitted({ type: t, setup: undefined })),
      setup: (c) => this.adjust(c),
      shape: (v) => this.decide({ shape: v }),
      power: (v) => this.decide({ power: v }),
      pace: (v) => { const [lo, hi] = this.paceRange(); this.decide({ pace: (Math.sqrt(lo) + (v / 1000) * (Math.sqrt(hi) - Math.sqrt(lo))) ** 2 }); },
      nudge: (s) => this.decide({ aim: this.decision.aim + s * (this.putting ? 0.12 : 0.35) }),
      ready: () => this.stepUp(), scout: () => { if (this.mini) this.shiftTee(); else if (this.practice) this.nextTarget(); else this.startWalk(); }, back: () => this.startPlan(),
      book: () => this.toggleBook(), menu: () => this.showMenu(), skip: () => this.skipWalk(), swipe: () => this.swipe(), cart: () => this.useCart(), find: () => this.take(), ask: () => this.askThrough(), hold: () => this.holdOn(), mic: () => this.speak(), camera: () => this.changeCamera(),
    }, this.pad);
    this.fare = new Fare(course.data.id, {
      changed: () => { this.feel(); if (this.state === 'plan') this.decide({}); },
      budget: () => {
        const t = this.show?.tour, c = loadCareer();
        if (!t?.career || c?.id !== t.career.id || c.active?.seed !== t.seed) return null;
        return `Discretionary ${dollars(careerCash(c))} · essentials allowance ${dollars(ROUND_ALLOWANCE - roundSpending(t.career, t.day).allowanceUsed)} left`;
      },
      quote: (item, price, currency) => {
        const t = this.show?.tour, c = loadCareer();
        if (!t?.career || c?.id !== t.career.id || c.active?.seed !== t.seed) return null;
        const q = refreshmentQuote(t.career, t.day, item, price, currency), affordable = q.charge === 0 || q.charge <= careerCash(c);
        return { text: q.charge ? `${dollars(q.charge)}${affordable ? '' : ' · over budget'}` : 'Included', affordable };
      },
      purchased: (item, price, currency) => {
        const t = this.show?.tour, c = loadCareer();
        if (!t?.career || c?.id !== t.career.id || c.active?.seed !== t.seed) return;
        recordRefreshment(t.career, t.day, item, price, currency);
        // Save purchases immediately, not just after finishing the next hole.
        saveCareerTour(t);
      },
      had: (i, said) => { this.sound.unlock(); this.sound.sip(i.kind); this.sip.take(i.id); this.hud.toast(said.title, said.body); this.linger(4); },
      sold: (i, to) => { this.sound.unlock(); this.sound.till(); if (this.state === 'inside') this.room?.put(i.id, to === 'hand' ? 0.5 : 1.6); if (this.stall) { this.stall.sold = 0; if (this.stall.seat === null) this.drinks.own.sold(); } if (to === 'cart') { this.hud.toast(i.name, this.explorer.walkingOnly ? 'Your caddie has it in the bag.' : 'In the cooler on your cart.'); this.linger(2.5); } },
      closed: () => { this.hud.root.classList.remove('serving'); this.hud.find(null); this.offered = null; this.stall = null; }, call: () => this.callCart(),
    });
    this.hud.serve(this.fare.root, this.fare.button); this.sip = new Sip(golfer.group); golfer.gesture = (p, rig) => { if (this.state !== 'plan' && this.state !== 'swing' && this.state !== 'strike') this.sip.pose(p, rig); };
    this.visit = new Visit(golfer, this.rig, this.explorer.stagger); this.staff = new Staff((look) => others.person(look), view.scene, course.data.id.length); shell.signal.addEventListener('abort', () => { this.sound.crowd(0, 0); this.staff.dispose(); this.room?.dispose(); this.drinks.dispose(); });
    this.drinks = new Drinks(course, (look) => others.person(look)); view.scene.add(this.drinks.group); this.drinks.onTell = (t) => this.cartSays(t);
    const yard = YARDS[course.data.id]; if (yard) { const d = this.driveway = new Driveway(course, yard); view.scene.add(d.group); d.car.onTell = (t, at) => this.carSays(t, at); shell.signal.addEventListener('abort', () => d.dispose()); }
    if (this.explorer.walkingOnly) {
      const person = others.person(caddieLook(course.data.id)); person.group.traverse((o) => { o.layers.set(1); o.castShadow = false; });
      this.looper = new Looper(course, person); this.looperShade = new Mesh(SHEET, shade()); this.looperShade.renderOrder = -1; this.looperShade.layers.set(1); view.scene.add(person.group, this.looperShade); view.join(person.group);
    }
    this.pad.onSwing = (r) => this.swing(r);
    this.map.onPick = (p) => this.pickOnMap(p);
    this.bindInput();
  }

  private get putting(): boolean { return !!this.decision && isPutt(this.decision); }
  /** The club in the golfer's hands. A wood used to putt is held like a putter, which `~` asks for. */
  private get gripped(): string { const d = this.decision; return d.type.id === 'roll' ? `${d.club.id}~` : d.club.id; }
  private get distance(): number { return Math.hypot(this.course.pin.x - this.ball.pos.x, this.course.pin.z - this.ball.pos.z); }

  // ------------------------------------------------------------------ rounds

  /** True while the menus are up and the keys belong to them. */
  private away = true;
  /** The round whose card the player is on, not a warm-up or a game of mini golf. */
  private get playing18(): Round | null { return this.practice || this.mini ? null : this.round; }
  /** How much the caddie says: what the round was started with, once a shot has been played. */
  private get help(): Help { return this.playing18?.help ?? this.options.help; }
  /** Fixes the caddie's help for the rest of the round. With friends it is also kept for coming back to the room. */
  private lockHelp(): void {
    const r = this.playing18; if (!r || r.help) return; r.help = this.options.help;
    if (this.party) try { localStorage.setItem(LOCKED, JSON.stringify({ room: `${this.party.link.code} ${this.party.round}`, help: r.help })); } catch { /* private windows */ }
  }
  /** What goes on the leaderboard for a card with every hole filled in. */
  private slipFor(r: Round, scores: readonly number[], id: string, counts = true, name?: string): HTMLElement {
    const c = this.course, holes = holesOf(c.holes, r.part), pars = holes.map((h) => h.par), career = this.show ? careerLeaderboard(this.show.tour) : null;
    return finishSlip({ card: { id, name: name ?? this.options.name, ...(career ?? {}), course: c.data.id, part: r.part, holes: holes.length, tee: r.tee, weather: r.day.id, pins: r.level, ground: r.ground, golfer: playerBy(r.player).level, help: r.help ?? this.options.help, strokes: scores.reduce((a, b) => a + b, 0), par: pars.reduce((a, b) => a + b, 0), spent: this.fare.state.tab, money: houseOf(c.data.id)?.currency ?? '$', at: Date.now() },
      course: c.data.name, scores, pars, counts, optionalPost: !!career, named: (n) => { this.options.name = n; saveOptions(this.options); } });
  }
  /** The same slip for as long as the group's card is on screen, which is redrawn as friends finish. */
  private slip: { id: string; node: HTMLElement } | null = null;

  /** What would bring play back to the tee of this hole. */
  get start(): Start { if (this.party) return this.party.link; if (this.show && this.state !== 'dead') return this.show.tour; if (this.state === 'dead') return this.after; if (this.outside) return this.outside.start; if (this.practice) { this.options.area = this.practice.kind; return this.waiting ?? 'practice'; } return this.round ? (this.round.scores.length < this.round.pins.length ? this.round : 'round') : 'hole'; }
  /** Starts play from the menus. */
  begin(start: Start): void {
    this.away = false; this.endRace(); this.show?.close(); this.show = null; document.getElementById('ui')?.classList.remove('classic'); this.party?.close(); this.party = null; this.explorer.slot = 0; this.hud.crew([]); this.hud.labels([]); this.owed = null; this.safe = 0; this.finished = false;
    const o = this.options; if (o.hole > this.course.holes.length) o.hole = 1; o.tee = this.course.holes[0].tee(o.tee).id;
    if (this.course.holes.length <= 9) o.part = 'all';
    this.pad.style = o.swing; this.swung = null; this.pending = null; this.explorer.reset(); this.comeOut(); const old = typeof start === 'object' && !(start instanceof Link) ? (isTour(start) ? start.round : start) : null; this.hurts = old?.hurts ?? []; this.tally(old?.carts ?? 0); this.fare.set(old?.fare ?? fresh()); this.tumble = null; this.fate = null; this.practice = this.waiting = this.mini = this.outside = null; this.hud.mini(false); this.view.practice.clear(); this.collectors.reset(); this.smack = null; this.drinks.clear(); this.spat = null;
    if (start === 'practice') this.startPractice(); else if (start === 'round') this.startRound(); else if (start === 'hole') this.startSingle(); else if (start instanceof Link) this.joinIn(start); else if (isTour(start)) this.enter(start); else this.resume(start);
  }

  private startSingle(): void {
    const o = this.options;
    this.round = null; this.setDay(rollDay(this.course.data.id, o.time, choiceAt(this.course.data.id, o.time, o.weather), 1, this.random), o.ground); this.feel();
    this.startHole(o.hole, o.pin);
  }
  private startRound(): void { this.hurts = []; this.tally(0); this.fare.set(fresh()); this.explorer.reset(); this.resume(this.newRound()); }
  private newRound(): Round {
    const o = this.options;
    this.scars.clear(); if (this.race) this.race.declined = false;
    saveRound(this.course.data.id, null);
    return { player: o.player, part: o.part, tee: o.tee, scores: [], ...this.deal(o, this.random) };
  }
  /** Everything about a round that is left to chance. The same numbers give the same day, which is how friends come to share one. */
  private deal(o: { part: Round['part']; time: unknown; weather: unknown; pins: unknown; ground: unknown }, random: () => number): Pick<Round, 'day' | 'ground' | 'level' | 'pins'> {
    const { id } = this.course.data, holes = holesOf(this.course.holes, o.part), level = isPins(o.pins) ? o.pins : 'fair', time = isTime(o.time) ? o.time : 'morning', day = rollDay(id, time, choiceAt(id, time, o.weather), holes.length, random);
    return { day, ground: isNormalGround(o.ground) ? o.ground : 'normal', level, pins: dealPins(holes, level, random) };
  }
  private resume(r: Round): void {
    this.round = r; this.setDay(r.day, r.ground, r.scores.length); this.feel();
    this.startHole(this.holeAt(r).number, r.pins[r.scores.length]);
  }
  // ------------------------------------------------------------- tournaments

  /** The tournament being played, with its crowd and its cameras. */
  private show: Show | null = null;
  /** The same, while it is what the player is really doing rather than warming up for it. */
  private get live(): Show | null { return this.practice || this.mini ? null : this.show; }
  private enter(t: Tour): void {
    this.scars.clear(); const s = this.show = new Show(t, this.course, this.view, this.others, this.sound, this.rig, () => this.caddie, this.options, () => this.weather, () => this.showLeaders()), r = this.round = s.round, { holes } = this.course; this.hud.layer(s.air.root); document.getElementById('ui')?.classList.toggle('classic', !!s.event.classic);
    this.setDay(r.day, r.ground, r.scores.length); this.feel(); const at = Math.min(r.scores.length, holes.length - 1); this.startHole(holes[at].number, r.pins[at]);
  }
  /** Hands over from the television to the player. */
  private onAir(): void { this.show!.skip(); this.state = 'plan'; this.hud.show('plan'); this.rig.cut(); this.golfer.cut(); }
  /** The leaderboard, from the button on screen. */
  private showLeaders(): void {
    const s = this.live; if (!s || this.hud.modalOpen || !['plan', 'swing', 'walk'].includes(this.state)) return; s.post();
    this.hud.dialog([box('heading', el('p', s.heading), el('h2', 'Leaderboard')), s.table(), buttons([{ label: 'Back to your round', go: true, act: () => this.unpause() }])]).classList.add('pause', 'wide');
  }
  /** Two strokes for what a player did to somebody who only came to watch. */
  private conduct(f: Fan, what: { title: string; body: string }): void {
    this.fines += 2; this.sound.ow({ x: f.x, z: f.z }, 0.96); this.refreshHeader(); this.hud.toast(what.title, `${what.body} Two penalty strokes for conduct.`, true); this.toastUntil = this.now + 5;
  }
  /** What a finished hole does to a tournament. */
  private tourScore(): void {
    const s = this.show!, t = s.tour, r = this.round!, c = this.course, { hole } = c, strokes = this.taken, again = (x: Tour) => { this.hud.close(); this.begin(x); }; s.air.filming(false);
    const content: Node[] = [el('h1', scoreName(strokes, hole.par))], leave: Choice = { label: 'Save and quit', act: () => this.quit() };
    if (t.extra) {
      const x = suddenDeath(t, s.field, strokes), made = x.scores.map((m) => `${m.name} made ${m.strokes}`); if (x.what !== 'again') { this.crowned(x.what === 'won', { place: x.what === 'won' ? 1 : 2, winner: x.winner, rows: s.settled(x), detail: `You made ${strokes}. ${and(made)}.` }); return; }
      saveTour(c.data.id, t); content.push(el('p', `You made ${strokes}. ${and(made)}. Nobody has won it yet, so you go back to the ${nth(hole.number)} tee.`), buttons([leave, { label: 'Play it again', go: true, act: () => again(t) }])); this.hud.dialog(content); return;
    }
    r.scores.push(strokes); const left = r.scores.length < c.holes.length; content.push(el('p', `${strokes} ${strokes === 1 ? 'stroke' : 'strokes'}.`), ...this.recover(left));
    if (!left) { this.dayOver(); return; }
    const was = s.place; s.post(); saveTour(c.data.id, t); const me = s.place, tee = this.holeAt(r).tee(r.tee), stop = this.closest(r.scores.length === 9 ? 600 : 130, this.ball.pos, tee), moved = was.place - me.place;
    content.push(el('p', `${s.summary}${moved > 0 ? ` Up ${moved}.` : moved < 0 ? ` Down ${-moved}.` : ''}`, 'standing'), s.table(5), this.card(r), this.shots());
    content.push(buttons([leave, ...(stop && !this.explorer.barred ? [{ label: `Eat at ${called(stop.bar)}`, act: () => this.nextHole(stop.bar) }] : []), { label: `On to the ${nth(this.holeAt(r).number)}`, go: true, act: () => this.nextHole() }])); this.hud.dialog(content);
  }
  /** The last card of a tournament day is in. */
  private dayOver(lead: Node[] = []): void {
    const s = this.show!, t = s.tour, e = s.event, r = this.round!, c = this.course, { hole } = c, again = (x: Tour) => { this.hud.close(); this.begin(x); }, leave: Choice = { label: 'Save and quit', act: () => this.quit() };
    const slip = r.blacked ? [el('p', BLACKED)] : [this.slipFor(r, r.scores, crypto.randomUUID())];
    const day = t.day, o = endDay(t, s.field, e), me = o.place, stands = `You are ${me.tied ? 'tied for' : ''} ${nth(me.place)}, on ${against(me.total)}.`.replace('  ', ' '); if (!r.blacked && !upgradeTotal(t.career?.upgrades)) this.keepBest(r);
    if (o.what === 'won' || o.what === 'over') { this.crowned(o.what === 'won', { place: me.place, winner: o.winner, rows: o.rows, detail: `You finished on ${against(me.total)}${o.what === 'over' ? `, ${me.tied ? 'tied for ' : ''}${nth(me.place)}` : ''}.` }, [...lead, ...slip]); return; }
    if (o.what === 'cut') { if (t.career) finishCareerTour(t, 'cut', o.rows); else { saveTour(c.data.id, null); this.count(false, me.place); } this.hud.dialog([...lead, el('h1', 'Missed the cut'), el('p', `The cut fell at ${against(o.line!)}, and you are on ${against(me.total)}. Your week ends here.`), s.table(10, o.line, o.rows), this.card(r), ...slip, buttons(t.career ? [{ label: 'Back to career', go: true, act: () => this.quit() }] : [{ label: 'Leave', act: () => this.quit() }, { label: 'Enter again', go: true, act: () => again(s.again(fate())) }])]).classList.add('wide'); return; }
    saveTour(c.data.id, t);
    if (o.what === 'playoff') { this.hud.dialog([...lead, el('h1', 'Playoff'), el('p', `You are level with ${and(o.rows.filter((q) => q.place === 1 && !q.you).map((q) => q.name))}. Sudden death: the ${nth(hole.number)} again, until somebody wins it.`), s.table(8, null, o.rows), ...slip, buttons([leave, { label: `Back to the ${nth(hole.number)} tee`, go: true, act: () => again(t) }])]).classList.add('wide'); return; }
    this.hud.dialog([...lead, el('h1', `Round ${day + 1} is in`), el('p', `${stands}${o.line !== undefined ? ` You made the cut, which fell at ${against(o.line)}.` : ''} Tomorrow you go off at ${clockAt(c.data.id, new Field(e, s.holes, t).tee)}${t.day > 1 || t.day === e.rounds - 1 ? ', with the leaders last' : ''}.`), s.table(10, o.line ?? null, o.rows), this.card(r), ...slip, buttons([leave, { label: t.day === e.rounds - 1 ? 'On to the final round' : `On to round ${t.day + 1}`, go: true, act: () => again(t) }])]).classList.add('wide');
  }
  /** The end of a tournament, one way or the other. */
  private crowned(won: boolean, o: { place: number; winner: string; rows: Outcome['rows']; detail: string }, slip: Node[] = []): void {
    const s = this.show!, e = s.event, r = this.round!; if (s.tour.career) finishCareerTour(s.tour, 'played', o.rows, { place: o.place, won }); else { saveTour(this.course.data.id, null); this.count(won, o.place); } if (won) { this.sound.applause(1, 1); this.others.gallery.applaud(1, 0.7, 14); }
    const cup = box('cup'); cup.innerHTML = CUP; cup.style.setProperty('--mark', e.mark);
    this.hud.dialog([...(won ? [cup] : []), el('h1', won ? 'You win' : o.place <= 3 ? `${nth(o.place)} place` : `Finished ${nth(o.place)}`), el('p', `${o.detail} ${won ? `${e.name} is yours.` : `${o.winner} wins ${e.name.replace(/^The/, 'the')}.`}`), s.table(10, null, o.rows), this.card(r), ...slip, buttons(s.tour.career ? [{ label: 'Back to career', go: true, act: () => this.quit() }] : [{ label: 'Done', act: () => this.quit() }, { label: won ? 'Defend it' : 'Enter again', go: true, act: () => { this.hud.close(); this.begin(s.again(fate())); } }])]).classList.add('wide', ...(won ? ['won'] : []));
  }
  /** Keeps how tournaments on this course have gone. */
  private count(won: boolean, place: number): void { const id = this.course.data.id, old = this.options.cups[id]; this.options.cups = { ...this.options.cups, [id]: { played: (old?.played ?? 0) + 1, wins: (old?.wins ?? 0) + (won ? 1 : 0), best: Math.min(old?.best ?? 999, place) } }; saveOptions(this.options); }
  /** A full card counts for the records, whatever it was played in. */
  private keepBest(r: Round): void { const k = record(this.course.data.id, r), total = overPar(this.course.holes, r), old = this.options.bests[k]; if (old !== undefined && old <= total) return; this.options.bests = { ...this.options.bests, [k]: total }; saveOptions(this.options); }

  // ----------------------------------------------------------------- crashes

  /** What hurts at the moment. A round keeps its own copy, so coming back to it later hurts just as much. */
  private hurts: readonly Injury[] = [];
  /** Carts written off since the round began. */
  private carts = 0;
  /** What the pro shop has to say about the cart just written off, until the golfer is up to hear it. */
  private billed = '';
  /** Sets how many carts have been written off, and with it whether there is another to be had. */
  private tally(n: number): void {
    const e = this.explorer, was = e.barred; this.carts = n; e.barred = n >= CARTS; this.billed = ''; if (e.barred || was) e.reset();
  }
  /** A cart is scrap. The first goes on the tab, and after the second the golfer walks. */
  private wrecked(): void {
    const e = this.explorer; if (this.race?.running) { this.race.trial!.stop('wreck'); return; }
    this.carts++;
    if (this.carts === 1) { const cost = cartPrice(houseOf(this.course.data.id)?.currency ?? '$'); this.fare.charge(cost); this.billed = `Replacing it has gone on your tab: ${this.fare.price(cost)}.`; }
    else { e.barred = true; this.billed = 'The pro shop will not send another. You walk from here.'; }
    this.feel(); if (!e.crashing) { this.hud.toast('Cart written off', this.billed); this.toastUntil = this.now + 5; this.billed = ''; }
  }
  /** How the player gets on to the next shot. Without a cart to be had there is no skipping the walk. */
  private get between(): 'walk' | 'skip' { return this.explorer.barred ? 'walk' : this.options.between; }
  /** How the last crash went, until the golfer is up and can hear about it. */
  private report: { crash: Crash; injury: Injury | null; before: readonly Injury[] } | null = null;
  /** The fatal crash, when it happened, and what to play next. */
  private end: { crash: Crash; at: number; shown: 0 | 1 | 2 } | null = null; private after: Start = 'round';

  /** How much of an early start is still on the golfer, and the day it is being worked out from. */
  private tired = 0; private day: Day | null = null; /** Blood alcohol in percent. */ private bac = 0;
  /** Makes every distance follow from who is playing and what hurts. */
  private feel(): void {
    const r = this.round ?? this.waiting, f = this.fare.state; if (r) { r.hurts = [...this.hurts]; r.carts = this.carts; r.fare = f; }
    const who = upgradedPlayer(playerBy(this.round?.player ?? this.options.player), this.show?.tour.career?.upgrades), day = (this.round ?? this.waiting)?.day ?? this.day, tired = day ? tiredness(f, who, clockHour(this.course.data.id, day.start), clockHour(this.course.data.id, this.weather.hour)) : 0; this.explorer.pace = who.run * (1 - 0.3 * stuffed(f)); this.fare.weight = who.weight;
    if (this.golfer.become(GOLFER_LOOKS[who.id])) this.view.join(this.golfer.group); this.hud.hand(who.left);
    this.tired = tired; this.caddie.player = affected(hurt(who, this.hurts), f, tired); this.explorer.stagger.sway = this.fare.tipsy; this.bac = bloodAlcohol(f, !!GOLFER_LOOKS[who.id]?.woman); this.explorer.stagger.wheel = impaired(this.bac); this.hud.mood(feeling(f, tired));
    const n = this.hurts.length; this.hud.hurt(n ? `${n > 1 ? `${n} injuries` : nameOf(this.hurts[0])}, ${Math.round((1 - left(this.hurts)) * 100)}% shorter` : '');
  }
  private wreckage(v: number, at: Vector3, solid: boolean): void {
    const d = this.view.debris, k = Math.min(1, v / 16), a = Math.random() * 6.28;
    if (v < 3) { this.sound.bump(v); return; }
    const tree = solid && this.course.treesNear(at.x, at.z).some((t) => Math.hypot(t.x - at.x, t.z - at.z) < t.trunkRadius + 0.9);
    this.sound.crunch(v, at, tree ? 'tree' : solid ? 'wall' : 'ground', solid && v > 7);
    for (let i = 0; i < 3; i++) d.spray(i ? 'paint' : 'glass', at, Math.cos(a + i * 2.1), Math.sin(a + i * 2.1), Math.round(6 + 26 * k), 1.5 + 4 * k, 2 + 3 * k, 1.3, i ? 0.016 : 0.009);
    if (!solid) { const s = this.course.surface(at.x, at.z); d.spray(s === 'sand' ? 'sand' : 'soil', at, Math.cos(a), Math.sin(a), Math.round(24 * k) + 6, 2 + 3 * k, 2.5, 3, 0.011); if (s !== 'water') d.puff('dust', at, 0, 0.5, 0, 0.5 + k, 0.25); }
    else if (tree && v > 5) this.sound.leaves(at);
  }
  private plunge(x: number, y: number, z: number, v: number): void {
    const d = this.view.debris, k = Math.min(1, v / 14); this.view.water.splash(x, z, this.view.time); this.sound.plunge(v, { x, z });
    for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; d.spray('water', { x: x + Math.cos(a) * 0.7, y, z: z + Math.sin(a) * 0.7 }, Math.cos(a), Math.sin(a), 10 + Math.round(26 * k), 1.5 + 4 * k, 2 + 4.5 * k, 0.6, 0.01); if (k > 0.2) d.puff('water', { x, y: y + 0.2, z }, Math.cos(a) * 2, 1 + 2 * k, Math.sin(a) * 2, 0.5 + k, 0.2, 0.9); }
  }
  /** Finds out what a crash did to the golfer. True when it was the last thing they did. */
  private injure(c: Crash): boolean {
    if (c.trip) { this.report = null; return false; }
    if (this.race?.running) return this.spill(c);
    // Friends can finish somebody off. In a round alone, only the player's own driving can.
    if (this.party && (c.kind === 'ball' || c.kind === 'club')) {
      const was = this.hurts, bad = piled(was, c.kind, c.bad); if (bad >= 1) { this.die(c); return true; }
      this.hurts = add(was.filter((i) => i.kind !== c.kind), c.kind, bad); this.report = { crash: c, injury: this.hurts[this.hurts.length - 1], before: this.felt }; this.feel(); return false;
    }
    if (c.kind === 'ball' || c.kind === 'club') { this.hurts = add(this.hurts, c.kind, Math.min(WORST_BALL, c.bad)); this.report = { crash: c, injury: this.hurts[this.hurts.length - 1], before: this.felt }; this.feel(); return false; }
    const before = this.hurts, bad = worsened(c.bad * (0.87 + 0.26 * this.random()), before);
    const deadly = c.kind === 'run' ? bad >= 1 : fatal(bad - worsened(0, before), before);
    if (deadly && (this.party || !c.mercy)) { this.die(c); return true; }
    let all = before, injury: Injury | null = null; const put = (kind: Crash['kind'], b: number) => { all = add(all, kind, c.mercy ? Math.min(WORST_FRIEND, b) : b); injury = all[all.length - 1]; };
    if (c.swam && c.kind !== 'sink') put('sink', 0.1); if (bad > 0.08) put(c.kind, bad);
    this.hurts = all; this.report = { crash: c, injury, before }; this.feel(); return false;
  }
  /** Back on two feet: say what hurts, and what it does to the clubs. */
  private getUp(): void {
    if (this.state !== 'walk') return; if (this.race?.trial?.over) { this.raceOver(); return; }
    this.hud.show('walk'); this.lookX = this.lookY = 0; this.safe = this.now + 4; const r = this.report; this.report = null; if (!r) return;
    const e = this.explorer, cart = ['ball', 'run', 'club'].includes(r.crash.kind) ? this.blame : e.cartState === 'gone' ? (e.sunk ? 'The cart is at the bottom.' : 'The cart is finished.') : e.cartState === 'over' ? 'The cart can be tipped back up.' : 'The cart still runs.', i = r.injury, news = this.billed ? `${cart} ${this.billed}` : cart; this.billed = '';
    if (!i || level(i.bad) === 0) { this.hud.toast(i ? opening(i) : lucky(), i ? `${describe(i)} ${news}` : news); this.toastUntil = this.now + 5; return; }
    const table = el('table'), head = el('tr'), lie = judgeLie('fairway', 0, () => 0.5, this.cond.deepRough), was = this.caddie.player, whole = upgradedPlayer(playerBy(this.round?.player ?? this.options.player), this.show?.tour.career?.upgrades);
    const carries = (all: readonly Injury[]) => { this.caddie.player = hurt(whole, all); return ['dr', '7i', 'pw'].map((id) => Math.round(this.caddie.stockCarry(CLUBS.find((c) => c.id === id)!, typeBy('full'), 1, lie) / YARD)); };
    const old = carries(r.before), now = carries(this.hurts); this.caddie.player = was;
    head.append(el('th', 'Carry in yards'), el('th', 'Before'), el('th', 'Now')); table.append(head);
    ['Driver', '7 iron', 'Pitching wedge'].forEach((name, k) => { const tr = el('tr'); tr.append(el('td', name), el('td', String(old[k]), 'num'), el('td', String(now[k]), 'num bad')); table.append(tr); });
    this.hud.dialog([el('h2', opening(i)), el('p', `${cause(r.crash)} ${news}`), ...this.hurts.map((h) => el('p', describe(h))), table, buttons([{ label: 'Play on', go: true, act: () => this.hud.close() }])]);
  }
  private die(c: Crash): void {
    this.hud.ahead(null); this.rush = null;
    // Whatever was being played is over, including a round saved at the last tee.
    this.after = this.show ? this.show.again(fate()) : this.outside ? (typeof this.outside.start === 'object' ? 'round' : this.outside.start) : this.practice && !this.waiting ? 'practice' : this.round || this.waiting ? 'round' : 'hole';
    if (this.practice) this.options.area = this.practice.kind; if (this.show?.tour.career) finishCareerTour(this.show.tour, 'withdrawn'); else if (this.show) saveTour(this.course.data.id, null); else if (this.after === 'round' && !this.party) saveRound(this.course.data.id, null); this.show?.hand();
    this.fare.close(); this.keys.clear(); this.hud.close(); this.hud.hideToast(); this.hud.chrome(false); this.end = { crash: c, at: this.now, shown: 0 }; this.state = 'dead';
  }
  /** Lets it sink in, then the word, then the bill. */
  private passing(): void {
    const e = this.end!, t = this.now - e.at;
    if (e.shown === 0 && t > 0.5) { e.shown = 1; this.hud.wasted(taunt(e.crash)); this.sound.wasted(); }
    if (e.shown !== 1 || t < 5.2) return;
    e.shown = 2; if (this.race?.running) { this.raceOver(); return; } if (this.party) { this.revive(e.crash); return; } const r = this.round, n = r?.scores.length ?? 0, who = playerBy(r?.player ?? this.options.player), over = r ? overPar(this.course.holes, r) : 0, score = !n ? '' : ` They were ${over === 0 ? 'level par' : over > 0 ? `${over} over` : `${-over} under`} after ${n === 1 ? 'one hole' : `${n} holes`}. It does not count.`;
    this.hud.dialog([el('h1', this.show ? 'Withdrawn' : 'Did not finish'), el('p', `${who.label}, on the ${this.practice ? 'practice ground' : nth(this.course.hole.number)}. ${cause(e.crash)}${score}`), ...(r && n ? [this.card(r)] : []),
      buttons(this.show?.tour.career ? [{ label: 'Back to career', go: true, act: () => this.quit() }] : [{ label: 'Leave', act: () => this.quit() }, { label: this.show ? 'Enter again' : this.after === 'round' ? 'Start a new round' : 'Try again', go: true, act: () => { this.hud.close(); this.begin(this.after); } }])]);
    document.body.classList.add('dead');
  }

  // ------------------------------------------------------- cart path time trial

  /** The trial of this course, worked out the first time somebody walks off the first tee with their ball still on it. */
  private race: Race | null = null;
  /** Whether driving off now would be a time trial: on the first tee of a round played alone, before any shot. */
  private get raceable(): boolean {
    const r = this.round, e = this.explorer; return !!r && !r.scores.length && !this.strokes && !this.show && !this.party && !this.practice && !this.mini && !this.outside && !e.barred && e.cartState === 'fine' && this.course.hole === this.course.holes[0] && Race.on(this.course);
  }
  /** Offers the trial to whoever drives off, and keeps its time. True when it has the screen to itself. */
  private racing(dt: number): boolean {
    const e = this.explorer;
    if (!this.race?.trial) {
      if (this.race?.declined || !this.raceable) return false; this.race ??= new Race(this.course, this.view.scene, (n) => this.hud.layer(n), () => this.cond);
      if (!this.race.ready(e.driving) || !e.driving || e.speed < 1) return false; this.race.offer(() => { this.endRace(); this.race!.declined = true; }); this.hud.root.classList.add('racing');
    }
    const r = this.race, t = r.trial!;
    // Out of the cart before the clock starts: back to golf, until they drive off again.
    if (!t.started && !e.driving) { this.endRace(); return false; }
    if (e.driving) t.drank(this.bac);
    if (r.update(dt, e.body, e.body.yaw, e.driving, e.beneath === 'path', e.speed)) { this.sound.gate(t.over || t.next === 1); if (t.next === 1) this.hud.hideToast(); }
    if (t.over && !e.crashing) { this.raceOver(); return true; }
    if (e.crashing) return true; if (this.offered) { this.offered = null; this.hud.find(null); }
    this.hud.walkInfo(e.health < 0.95 ? `Cart ${Math.round(e.health * 100)}%` : '', null, e.driving ? 'Get out' : !e.nearCart ? null : e.cartState === 'over' ? 'Tip it up' : 'Drive', e.driving ? '' : e.cartState === 'over' ? 'The clock is running. Tip the cart up and drive on.' : 'The clock is running. Get back in the cart.');
    return true;
  }
  /** A crash in a trial hurts nobody for the round to come. True when the driver did not live through it. */
  private spill(c: Crash): boolean {
    this.report = null; if (c.kind === 'ball' || c.kind === 'club' || c.mercy) return false; const bad = c.bad * (0.87 + 0.26 * this.random()); if (c.kind === 'run' ? bad < 1 : !fatal(bad, [])) return false;
    this.race!.trial!.ending = 'dead'; this.die(c); return true;
  }
  /** Takes the gates and the clock away. */
  private endRace(): void { this.race?.clear(); this.hud.root.classList.remove('racing'); }
  /** The run so far as a card, or null when it never got anywhere. */
  private runCard(): RunCard | null { const t = this.race?.trial; return t && t.next > 1 ? t.card(crypto.randomUUID(), this.options.name, this.course.data.id, this.course.holes.length, Date.now(), this.weather.id) : null; }
  private raceOver(): void {
    const t = this.race!.trial!, c = this.runCard(), key = trialRecord(this.course.data.id), old = this.options.bests[key], tenths = Math.floor(t.time * 10), best = t.ending === 'done' && (old === undefined || tenths < old);
    if (best) { this.options.bests = { ...this.options.bests, [key]: tenths }; saveOptions(this.options); }
    this.sound.engine(null); this.hud.show(); this.hud.hideToast(); this.hud.mark(0, 0, null); this.race!.hide(true); this.keys.clear();
    const said = t.ending === 'done' ? (best ? (old === undefined ? 'Your first time round this course.' : `Your best yet, by ${clock((old - tenths) * 100)}.`) : `Your best is ${clock(old * 100)}.`) : c ? `You got ${portion(c)} of the way round.` : 'You had hardly set off, so this run is not kept.';
    this.hud.dialog([box('heading', el('p', `${this.course.data.name}, cart path time trial`), el('h1', c ? runTitle(c) : t.ending === 'dead' ? 'Did not survive' : 'Wrecked the cart')), el('p', said), ...(c ? [runTable(c), runSlip(c, () => trialRecap(c, this.course.data.name, t.holes, t.hole), (n) => { this.options.name = n; saveOptions(this.options); })] : []),
      buttons([{ label: 'Leave', act: () => this.quit() }, { label: 'Back to the tee', act: () => this.leaveRace() }, { label: 'Run it again', go: true, act: () => this.raceAgain() }])]);
  }
  /** Puts everything back as it was before the trial, with a cart in one piece. */
  private leaveRace(): void { this.endRace(); this.hud.close(); this.hud.chrome(true); this.end = null; this.explorer.reset(); this.golfer.cut(); this.arrive(true); this.explorer.park(this.ball.pos, this.aim); this.rig.cut(); }
  private raceAgain(): void {
    const e = this.explorer, r = this.race!, g = r.grid; this.hud.close(); this.hud.chrome(true); this.end = null; e.reset(); this.golfer.cut(); e.seat(g.x, g.z, g.yaw); this.rig.cut(); this.keys.clear();
    this.state = 'walk'; this.armed = true; this.hud.show('walk'); r.offer(() => { this.endRace(); r.declined = true; }); this.hud.root.classList.add('racing');
  }

  // ----------------------------------------------------------------- friends

  /** The friends in this round, when it is an online one. */
  private party: Party | null = null;
  /** True once the player is done with the hole and waits for the others. */
  private finished = false;
  /** A blow that arrived while the player was in the middle of a shot. */
  private owed: { from: number; b: Blow } | null = null;
  /** Nobody can knock the player down again before this. */
  private safe = 0;

  /** Goes to wherever the room's round has got to. */
  private joinIn(link: Link): void {
    const v = link.view!, s = v.setup!, me = link.mine!, n = v.hole, party = this.party = new Party(link, this.course, this.view, this.others, this.sound);
    this.explorer.slot = link.you; link.voice.onChange = () => this.spoken(link); this.scars.clear(); link.onBlow = (from, b) => this.blow(from, b);
    party.onSpite = (seat) => { this.drinks.own.hit(seat); };
    party.onDeath = (name) => { if (this.hud.modalOpen || this.state === 'dead' || this.state === 'swing' || this.state === 'strike') return; const w = words.DEAD(name); this.hud.toast(w.title, w.body); if (this.state === 'plan') this.restAt = this.now + 3.5; else this.toastUntil = this.now + 3.5; };
    this.round = { player: me.golfer, part: s.part, tee: s.tee, scores: known(me, n), ...this.deal(s, rng(s.seed)) };
    try { const k = JSON.parse(localStorage.getItem(PACKED) ?? 'null') as { room: string; fare: unknown; carts?: unknown } | null; if (k?.room === `${link.code} ${party.round}`) { this.fare.set(conditionFrom(k.fare)); this.tally(Number(k.carts) || 0); } } catch { /* nothing kept */ }
    try { const k = JSON.parse(localStorage.getItem(LOCKED) ?? 'null') as { room: string; help: Help } | null; if (k?.room === `${link.code} ${party.round}` && k.help in HELP_NAMES) this.round.help = k.help; } catch { /* nothing kept */ }
    this.setDay(this.round.day, this.round.ground, n); this.feel(); this.startHole(this.holeAt(this.round).number, this.round.pins[n]); party.fresh();
    // Back from a lost connection: the ball is where it was left.
    if (me.scores.length > n) { this.round.scores = known(me, n + 1); this.ball.place(this.course.pin.x, this.course.pin.z); this.startWalk(); this.finished = true; this.hud.hideToast(); }
    else if (me.place && me.place.hole === n && me.place.strokes === (me.place.fines ?? 0) && me.place.strokes) { this.fines = me.place.strokes; this.refreshHeader(); }
    else if (me.place && me.place.hole === n && me.place.strokes) { const p = me.place, on = this.course.surface(p.x, p.z); this.fines = p.fines ?? 0; this.strokes = p.strokes - this.fines; this.ball.place(p.x, p.z); this.lie = local(this.course, judgeLie(on, 0, () => 0.6, this.cond.deepRough), p); this.startPlan(true); this.explorer.park(this.ball.pos, this.aim); this.golfer.cut(); this.rig.cut(); this.hud.toast('Back in the round', `Stroke ${p.strokes + 1}.`); this.restAt = this.now + 3; }
  }
  /** What the friends see of the player. */
  private get doing(): [Doing, string] {
    const e = this.explorer, m = e.machine, b = this.ball, c = cartMove(m.place, m.roll, m.steer), g = this.golfer.group.position, r2 = (v: number) => Math.round(v * 100) / 100, gone = b.mode === 'holed' || b.mode === 'water' || b.mode === 'ob' || this.finished;
    const ball: Doing['b'] = gone ? null : [b.pos.x, b.pos.y, b.pos.z, b.vel.x, b.vel.y, b.vel.z];
    const f = this.fare, d: Doing['d'] = [r2(f.tipsy), this.sip.id ?? '', this.state === 'inside' ? 1 : 0], had = this.sip.id ?? '', o = this.drinks.own, v: Doing['v'] = o.here ? [r2(o.x), r2(o.y), r2(o.z), r2(o.yaw), r2(o.speed), r2(o.steer), MODES.indexOf(o.mode), o.seed, o.out ? 1 : 0, o.mode === 'cross' ? o.foe ?? this.party!.link.you : -1] : null, h = this.spited ? { v, h: this.spited } : { v };
    if (this.state === 'inside') return [{ ...h, a: 'foot', n: 0, p: [r2(e.at.x), r2(e.at.y), r2(e.at.z), r2(e.facing), 0], c, b: ball, d }, 'inside'];
    if (this.state === 'walk' || this.state === 'dead') {
      const k = e.down, t = e.swiping, a: Doing['a'] = k ? (k.aboard ? 'ride' : k.up ? 'rise' : 'fall') : e.driving ? 'ride' : t !== null ? 'swipe' : 'foot';
      return [{ ...h, a, n: r2(k?.time ?? t ?? 0), p: [r2(e.at.x), r2(e.at.y), r2(e.at.z), r2(e.facing), r2(e.speed)], c, b: ball, d, s: { c: e.club ?? '7i', b: [0, 0, 0], h: 0, r: 0 }, ...(a === 'fall' ? { f: [r2(e.thrown.x), r2(e.thrown.y), r2(e.thrown.z)] as [number, number, number] } : {}) }, `${a}${e.club}${had}`];
    }
    const playing = this.state === 'plan' || this.state === 'swing' || this.state === 'strike', at = playing ? b.pos : { ...this.shotStart, y: this.shotStart.y + BALL_RADIUS }, u = this.short, swinging = this.swung !== null, plan = this.decision;
    return [{ ...h, a: swinging ? 'swing' : 'address', n: r2(this.swung ?? 0), p: [r2(g.x), r2(g.y), r2(g.z), r2(this.golfer.stance(this.gripped, plan.club.loft, at, plan.aim, u).yaw), 0], c, b: ball, d, s: { c: this.gripped, b: [r2(at.x), r2(at.y), r2(at.z)], h: r2(plan.aim), r: r2(this.reach), ...(u ? { u: [u.kind, u.ball, u.hands, u.face] } : {}) } }, swinging ? `swing${this.strokes}${this.state === 'strike'}` : `address${plan.club.id}`];
  }
  /** Keeps step with the room: tells it what happened here, and does what it says. */
  private keepUp(): void {
    const p = this.party!, { link } = p, v = link.view!, me = link.mine, r = this.round!, e = this.explorer; if (link.over || !me) { this.parted(); return; }
    p.sync(v); const [d, key] = this.doing; p.tell(d, key); if (v.round !== p.round) { this.shell.restart(v.setup!.course, link); return; }
    if (this.state === 'walk' && e.driving) { const m = p.runOver({ x: e.at.x, z: e.at.z, ...e.velocity }); if (m) { const s = words.FRIEND('cart', m.name); this.sound.crunch(5, m.person, 'ground', false); this.sound.ow(m.person, 0.95); this.hud.toast(s.title, s.body); this.toastUntil = this.now + 3.5; } }
    // Everybody's cart is sent to the same good spot by the tee, so whoever sits further down the list moves theirs along.
    if (this.state === 'plan' && e.cartState === 'fine' && p.crowded(e.cartAt)) e.park(this.ball.pos, this.aim);
    if (this.owed) { const o = this.owed; this.owed = null; this.blow(o.from, o.b); }
    const calm = (this.state === 'plan' || this.state === 'swing' || this.state === 'walk' || this.state === 'done') && !e.crashing && !this.door && !this.fare.showing; this.hud.crew([...(link.on ? [] : [{ name: 'Reconnecting', colour: '#ff9f87', note: 'You can play on', score: '', away: true }]), ...p.rows()]);
    const at = r.scores.length - (this.finished ? 1 : 0); if (!this.finished && this.taken && (this.state === 'plan' || this.state === 'walk')) p.lies(at, this.taken, this.fines, this.ball.pos, this.distance);
    if (this.finished) p.score(at, r.scores[at], this.gaveUp); p.settle(); this.keepFare(); if (!calm) return;
    // The others went on without the player.
    if (!this.finished && me.scores.length > at) { this.gaveUp = true; r.scores = known(me, at + 1); this.fare.state = wearOff(this.fare.state); this.feel(); this.finished = true; if (this.state !== 'walk') { this.pad.stop(); this.startWalk(); } this.hud.toast('The group moved on', `You picked up, for ${me.scores[at]}.`); this.toastUntil = this.now + 4; }
    if (!this.finished) return;
    if (v.phase === 'done') { if (!this.shownEnd) { this.shownEnd = true; this.showGroup(); } return; }
    if (v.hole > at && this.state === 'walk' && !this.hud.modalOpen) this.together(); else if (this.hud.modalOpen && this.board && this.board !== this.boardKey) this.showGroup();
  }
  /** Lunch survives a lost connection or a page that was closed: it is kept on this device for as long as the room plays the same round. */
  private keepFare(): void { const p = this.party!, f = this.fare.state; if (f === this.kept) return; this.kept = f; try { localStorage.setItem(PACKED, JSON.stringify({ room: `${p.link.code} ${p.round}`, fare: f, carts: this.carts })); } catch { /* private windows */ } }
  private kept: Condition | null = null;
  private gaveUp = false; private shownEnd = false; private board = '';
  /** Everything the group's card depends on. */
  private get boardKey(): string { const v = this.party!.link.view!; return JSON.stringify([v.phase, v.hole, v.host, v.members.map((m) => [m.scores, m.counts, m.name])]); }

  /** The player has finished the hole, or given it up. */
  private handIn(strokes: number, gaveUp: boolean): void {
    const r = this.round!; r.scores.push(strokes); this.hurts = healed(this.hurts); this.fare.state = wearOff(this.fare.state); this.feel(); this.finished = true; this.gaveUp = gaveUp; this.party!.fresh(); this.party!.score(r.scores.length - 1, strokes, gaveUp); this.view.beads.mesh.visible = false; this.view.grid = 0;
    if (this.state !== 'walk') { this.state = 'done'; this.hud.show(); } this.showGroup();
  }
  private pickUp(): void { this.hud.close(); if (this.finished) return; if (this.state === 'swing') this.startPlan(); this.handIn(pickedUp(this.course.hole.par) + this.fines, true); }
  /** Among friends death costs two strokes and no more. The player is back beside the ball in one piece, with a new cart. */
  private revive(c: Crash): void {
    const p = this.party!, r = this.round!; this.end = null; document.body.classList.remove('dead'); this.hud.close(); this.hud.chrome(true); this.explorer.reset(); this.hurts = []; this.feel(); this.swung = null; this.owed = null; this.golfer.cut(); this.safe = this.now + 6;
    if (this.finished) {
      const at = r.scores.length - 1; r.scores[at] += DEATH; p.owe(at, r.scores[at]); this.state = 'done'; this.hud.show(); this.explorer.park(this.shotStart, this.aim); this.fatal = `${cause(c)} That costs ${DEATH} penalty strokes.`; this.showGroup(); return;
    }
    this.fines += DEATH; this.arrive(this.freshLie()); this.explorer.park(this.ball.pos, this.aim); this.rig.cut(); this.refreshHeader();
    this.hud.toast('Back from the dead', `${DEATH} penalty strokes. You are playing stroke ${this.taken + 1}.`); this.restAt = this.now + 5;
  }
  private fatal = '';

  /** The card for the whole group, with who is still out and the way on. It keeps itself up to date while it is open. */
  private showGroup(): void {
    const p = this.party!, { link } = p, v = link.view!, pars = v.setup!.pars, r = this.round!, at = r.scores.length - (this.finished ? 1 : 0), par = pars[at], over = v.phase === 'done', on = this.finished && !over && v.hole > at, out = p.waitingFor(), s = r.scores[at], names = and(out.map((m) => m.name));
    const ranks = [...v.members].filter((m) => m.scores.some((x) => x !== null)).sort((a, b) => standing(a, pars) - standing(b, pars)), best = ranks[0], tied = ranks.filter((m) => standing(m, pars) === standing(best, pars)), content: Node[] = [];
    if (over) content.push(el('h1', tied.length > 1 ? `${and(tied.map((m) => (m.seat === link.you ? 'You' : m.name)))} tie` : best.seat === link.you ? 'You win' : `${best.name} wins`), el('p', this.myRecord()));
    else if (this.finished) content.push(el('h1', this.gaveUp ? 'Picked up' : scoreName(s, par)), el('p', `${this.fatal ? `${this.fatal} ` : ''}${s} ${s === 1 ? 'stroke' : 'strokes'}. ${on ? 'Everyone is in.' : out.length ? `Waiting for ${names}.` : 'Adding up the scores.'}`));
    else content.push(el('h2', 'The group'));
    const next = holesOf(this.course.holes, r.part)[at + 1], stop = this.finished && !over && next ? this.closest(at === 8 ? 600 : 130, this.ball.pos, next.tee(r.tee)) : null;
    content.push(this.groupCard()); const mine = over ? this.groupSlip() : null; if (mine) content.push(mine); const choices: Choice[] = [], slow = this.finished && !on && !over ? out : [];
    if (over) { choices.push({ label: 'Leave', act: () => this.part() }, link.host ? { label: 'Play again', go: true, act: () => { link.send({ k: 'setup', setup: { ...v.setup!, seed: (Math.random() * 2 ** 32) >>> 0 } }); link.send({ k: 'start' }); } } : { label: 'Back to the room', go: true, act: () => this.quit('room') }); if (link.host) choices.splice(1, 0, { label: 'Change course', act: () => this.quit('room') }); }
    else if (on) { if (stop && !this.explorer.barred) choices.push({ label: `Eat at ${called(stop.bar)}`, act: () => { this.nextUp(); this.planned = -1; this.goTo(stop.bar); } }); choices.push({ label: `On to the ${nth(holesOf(this.course.holes, r.part)[v.hole].number)}`, go: true, act: () => { if (this.state === 'walk') { this.hud.close(); this.together(); } else this.onward(); } }); }
    else { if (stop && !this.explorer.barred) choices.push({ label: `Eat at ${called(stop.bar)}`, act: () => this.goTo(stop.bar) }); choices.push({ label: this.finished ? 'Walk about' : 'Resume', hint: this.finished ? 'Watch them finish, or get in their way.' : undefined, go: true, act: () => { this.hud.close(); if (this.finished && this.state !== 'walk') this.stroll(); } }); }
    for (const m of slow) choices.push({ label: `Go on without ${m.name}`, hint: 'They pick up on this hole.', act: () => { link.send({ k: 'without', seat: m.seat, hole: v.hole }); } });
    content.push(buttons(choices, slow.length ? 'stack' : 'buttons')); this.hud.dialog(content).classList.add('group'); this.board = this.boardKey;
  }
  /** The player's own card from a round with friends. Holes picked up are shown, and keep it off the leaderboard. */
  private groupSlip(): HTMLElement | null {
    const { link } = this.party!, me = link.mine!, v = link.view!, pars = v.setup!.pars, r = this.round!;
    if (me.scores.length < pars.length || me.scores.some((s) => s === null)) return null;
    const id = `${link.code}-${this.party!.round}-${v.setup!.seed}-${me.seat}`;
    if (this.slip?.id !== id) this.slip = { id, node: this.slipFor(r, me.scores as number[], id, !me.picked.length, me.name) };
    return this.slip.node;
  }
  /** Keeps the player's best score when they played every hole out. */
  private myRecord(): string {
    const { link } = this.party!, me = link.mine!, pars = link.view!.setup!.pars, r = this.round!, over = standing(me, pars), said = `You played ${this.course.data.name} in ${me.scores.reduce((n: number, s) => n + (s ?? 0), 0)}, ${over === 0 ? 'level par' : over > 0 ? `${over} over par` : `${-over} under par`}.`;
    if (me.picked.length || me.scores.some((s) => s === null)) return said; const key = record(this.course.data.id, r), old = this.options.bests[key]; if (old !== undefined && old <= over) return said; this.options.bests = { ...this.options.bests, [key]: over }; saveOptions(this.options); return `${said} Your best yet with this golfer and these tees.`;
  }
  /** Everybody's scores, nine holes to a table. */
  private groupCard(): HTMLElement {
    const { link } = this.party!, v = link.view!, pars = v.setup!.pars, holes = holesOf(this.course.holes, this.round!.part), out = box('cardbox');
    const from = v.phase === 'done' ? Array.from({ length: Math.ceil(pars.length / 9) }, (_, i) => i * 9) : [Math.floor(v.hole / 9) * 9];
    for (const k of from) {
      const part = holes.slice(k, k + 9), table = el('table', '', 'scorecard crewcard num'), row = (head: Node | string, cells: (Node | string)[], end: string, cls = '') => { const tr = el('tr', '', cls), th = el('th'); th.append(head); tr.append(th); for (const c of cells) { const d = el('td'); d.append(c); tr.append(d); } tr.append(el('td', end)); table.append(tr); };
      row('Hole', part.map((h) => String(h.number)), 'Tot', 'hole'); row('Par', part.map((h) => String(h.par)), String(part.reduce((n, h) => n + h.par, 0)));
      for (const m of v.members) {
        const dot = el('i', '', 'dot'), name = el('span', m.seat === link.you ? 'You' : m.name); dot.style.background = colourOf(m.seat); const who = box('who', dot, name);
        row(who, part.map((h, i) => { const s = m.scores[k + i]; if (s === undefined) return ''; if (s === null) return '–'; const d = s - h.par; return el('i', String(s), m.picked.includes(k + i) ? 'gave' : d < 0 ? 'under' : d > 0 ? 'over' : ''); }), m.scores.some((s) => s !== null) ? toPar(standing(m, pars)) : '', m.counts ? '' : 'left');
      }
      out.append(table);
    } return out;
  }
  private showGroupMenu(): void {
    const h = this.course.hole, p = this.party!, food = !this.finished && !this.strokes && (this.state === 'plan' || this.state === 'swing') ? this.closest(250, this.ball.pos) : null; this.board = '';
    this.hud.dialog([box('heading', el('p', `${this.course.data.name}, room ${p.link.code}`), el('h2', h.name ? `${nth(h.number)}, ${h.name}` : `${nth(h.number)} hole, par ${h.par}`)), this.groupCard(), buttons([
      { label: 'Resume', go: true, act: () => this.unpause() },
      ...(food && !this.explorer.barred ? [{ label: `Stop at ${called(food.bar)}`, hint: 'Something to eat or drink before you play.', act: () => this.goTo(food.bar) }] : []),
      ...(this.finished || this.state === 'inside' ? [] : [{ label: 'Pick up on this hole', hint: `Counts as ${pickedUp(h.par) + this.fines}, twice par${this.fines ? ` and ${this.fines} penalty strokes` : ''}. For when the others are waiting.`, act: () => this.pickUp() }]),
      ...(this.canCall ? [{ label: 'Call the drinks cart', hint: 'Food and cold drinks, brought to you.', act: () => { this.unpause(); this.callCart(); } }] : []),
      { label: 'Voice chat', hint: { off: 'Off', listen: 'Listening, with your microphone off', talk: 'On' }[p.link.voice.mode], act: () => this.showVoice() },
      { label: 'Settings', act: () => this.showSettings() }, { label: 'Leave the group', hint: 'The others play on without you.', act: () => this.part() }], 'stack')]).classList.add('pause');
  }
  private showVoice(): void {
    const p = this.party!, { voice, view } = p.link; this.hud.dialog([el('h2', 'Voice chat'), voicePanel(voice, this.options, view!.members.filter((m) => m.seat !== p.link.you), true), buttons([{ label: 'Done', go: true, act: () => this.showPause() }])]);
  }
  /** The microphone button and its key. */
  private speak(): void {
    const v = this.party?.link.voice; if (!v) return; if (v.mode === 'off' && !this.greeted) { this.greeted = true; this.greeting = true; } v.toggle();
  }
  private greeted = false; private greeting = false; private grumbled = '';
  /** Says once how voice chat works, and why it does not when it does not. */
  private spoken(link: Link): void {
    const v = link.voice; if (this.party?.link !== link || v.asking || this.away) return; if (!v.trouble) this.grumbled = ''; const say = (title: string, body: string, s: number) => { if (this.hud.modalOpen) return; this.hud.toast(title, body); if (this.state === 'plan') this.restAt = this.now + s; else this.toastUntil = this.now + s; };
    if (v.trouble && v.trouble !== this.grumbled) { this.grumbled = v.trouble; this.greeting = false; say('You can listen, but not talk', v.trouble, 6); }
    else if (this.greeting && v.card?.mic) { this.greeting = false; say('You are in voice chat', this.options.voices === 'near' ? 'Friends near you hear you best. Tap the microphone to mute.' : 'Tap the microphone to mute.', 4.5); }
  }
  private part(): void { this.party?.link.leave(); this.party?.close(); this.party = null; this.finished = false; this.hud.crew([]); this.hud.labels([]); this.round = null; this.quit(); }
  /** The room is gone, or somebody else has the player's seat. */
  private parted(): void { const why = this.party!.link.over; this.party!.close(); this.party = null; this.comeOut(); this.fare.close(); this.finished = false; this.hud.crew([]); this.hud.labels([]); this.round = null; this.pad.stop(); this.state = 'done'; this.hud.show(); this.hud.dialog([el('h2', 'You are out of the room'), el('p', why && why !== 'left' ? REASONS[why] : 'You left the room.'), buttons([{ label: 'Back to the menu', go: true, act: () => this.quit() }])]); }

  /** On foot from the last shot, while the others finish. */
  private stroll(): void { const c = this.decision.club, s = this.golfer.stance(this.gripped, c.loft, this.shotStart, this.decision.aim, this.short); this.setOff(s, true); }
  private wander(hint: string): void {
    const p = this.party!, out = p.waitingFor(), e = this.explorer; this.hud.walkInfo(out.length ? `Waiting for ${and(out.map((m) => m.name))}` : 'Everyone is in', 'Card', e.driving ? 'Get out' : e.cartState === 'gone' ? (e.barred ? null : 'New cart') : !e.nearCart ? null : e.cartState === 'over' ? 'Tip it up' : 'Drive', hint);
  }
  /** Everybody is in: the next tee is where to go now, from wherever the player is. */
  private together(): void {
    this.nextUp(); this.armed = true; this.planned = -1; this.refreshHeader(); const h = this.course.hole; this.hud.toast(`On to the ${nth(h.number)}`, `Everyone is in. Par ${h.par}, ${Math.round(h.left(this.ball.pos) / YARD)} yards.`); this.toastUntil = this.now + 4;
  }
  private nextUp(): void { const p = this.party!, v = p.link.view!, r = this.round!; r.scores = known(p.link.mine!, v.hole); this.finished = this.gaveUp = false; this.board = this.fatal = ''; this.passTime(r); this.teeUp(this.holeAt(r).number, r.pins[v.hole]); this.decision = this.caddie.firstGuess(this.ball.pos, this.lie); p.fresh(); }
  /** The same from the card, starting where the last shot was played. */
  private onward(): void {
    const c = this.decision.club, from = this.golfer.stance(this.gripped, c.loft, this.shotStart, this.decision.aim, this.short); this.hud.close(); this.nextUp(); this.planned = -1;
    if (this.between === 'walk') this.setOff(from, true); else { this.golfer.cut(); this.arrive(true); this.rig.cut(); }
  }

  /** The player's ball has met a friend. Their own game decides how much it hurts. */
  private found(hit: NonNullable<ReturnType<Others['field']['meet']>>): void {
    const b = this.ball, p = this.party!, seat = p.seatOf(hit.who); if (seat === null) return; const roof = hit.who.act === 'ride', v = Math.hypot(b.vel.x, b.vel.z) || 1, n = { x: -b.vel.x / v, y: roof ? 0.5 : 0.15, z: -b.vel.z / v }, at = { x: hit.x, z: hit.z };
    p.hurt(seat, 'ball', b.vel.x, b.vel.z, hit.speed); b.pos.x = hit.x + n.x * 0.05; b.pos.y = hit.y; b.pos.z = hit.z + n.z * 0.05; b.ricochet(n, 0.02, roof ? 0.35 : 0.12); if (roof) this.sound.cage(hit.speed, at); else this.sound.smack(hit.speed, at);
    if (!hit.hard && !roof) return; const s = words.FRIEND(roof ? 'roof' : 'ball', hit.who.look.name); this.hud.toast(s.title, s.body, true);
  }
  /** Something a friend did to the player. */
  private blow(from: number, b: Blow): void {
    const p = this.party, e = this.explorer; if (!p) return; const who = p.nameOf(from), mid = this.state === 'strike' || this.state === 'flight' || this.state === 'rest';
    if (b.what === 'ram') { if (p.collided(from) && b.v < 60) { this.sound.crunch(b.v, e.cartAt, 'wall', b.v > 7); e.rammed(b.v, b.vx, b.vz); if (e.driving || e.crashing) { this.blame = words.BLAME('cart', who); this.hud.toast(`${who} hit your cart`); this.toastUntil = this.now + 2.5; } } return; }
    if (this.state === 'dead' || this.state === 'done' || this.state === 'inside' || this.door || e.crashing || this.now < this.safe) return; if (mid) { this.owed = { from, b }; return; }
    if (this.state === 'walk' && e.driving) { if (b.what === 'ball') { const w = words.ROOF(who); this.sound.cage(b.v, e.at); this.hud.toast(w.title, w.body); this.toastUntil = this.now + 3; } return; }
    if (b.what === 'ball' && b.v < 11) { this.sound.ow(e.at, 0.97); this.hud.toast(`${who}’s ball rolled into you`); this.toastUntil = this.restAt = this.now + 2.5; return; }
    this.floor(b.what === 'cart' ? 'run' : b.what, b.vx, b.vz, Math.min(100, b.v), words.BLAME(b.what, who));
  }
  /** Puts friends' names over their heads. */
  private nameThem(): void {
    const cam = this.view.camera, quiet = this.hud.modalOpen || this.state === 'inside' || this.state === 'dead' || this.state === 'swing' || this.state === 'strike';
    this.hud.labels(quiet ? [] : this.party!.labels().flatMap((l) => { const far = Math.hypot(l.x - cam.position.x, l.z - cam.position.z); this.ndc.set(l.x, l.y, l.z).project(cam); return far > 420 || this.ndc.z > 1 || this.ndc.z < 0 || Math.abs(this.ndc.x) > 1 || Math.abs(this.ndc.y) > 1 ? [] : [{ name: l.name, colour: l.colour, far, x: ((this.ndc.x + 1) / 2) * innerWidth, y: ((1 - this.ndc.y) / 2) * innerHeight }]; }));
  }

  // --------------------------------------------------------------- mini golf

  /** True when the golfer is standing at the mini golf, or has walked onto it. */
  private get atMini(): boolean { const m = this.course.mini, e = this.explorer.at; return !!m && !this.mini && this.state === 'walk' && !this.explorer.crashing && m.near(e.x, e.z) && m.slab.bilinear(e.x, e.z) > -2.5; }
  /** Leaves whatever is being played where it stands, and goes on with the mini golf or starts it. */
  private enterMini(): void {
    if (!this.atMini || this.explorer.driving) return;
    const c = this.course, { hole, pin } = c, place = this.explorer.save(); this.explorer.leave = this.explorer.cartState !== 'fine';
    const { round, practice, waiting, strokes, records, ball, lie, decision, shotStart, landing, planned, armed, comment, cond, weather, balloonsUp } = this;
    const kept = { round, practice, waiting, strokes, records, ball, lie, decision, shotStart, landing, planned, armed, comment, cond, weather, balloonsUp };
    this.outside = { start: this.start, back: practice ? 'Back to practice' : round ? 'Back to your round' : 'Back to the hole', leave: () => {
      Object.assign(this, kept); this.caddie.cond = this.cond; this.view.weather(this.weather, this.balloonsUp); c.practise(hole, pin); this.view.movePin();
      this.mini = this.outside = null; this.swung = null; this.again = null; this.hud.mini(false); this.hud.close(); this.hud.hideToast();
      this.explorer.leave = false; this.explorer.restore(place); this.feel(); if (!this.others.field.groups.some((g) => g.phase !== 'practice' && g.phase !== 'heckle')) this.gather(); this.hud.find(null); this.state = 'walk'; this.hud.show('walk'); this.refreshHeader(); this.lookX = this.lookY = 0; this.golfer.cut(); this.rig.cut();
    } };
    this.hud.ahead(null); this.rush = null; this.practice = this.waiting = null; this.startMini(loadMini(c.data.id, c.mini!.holes.length)?.mini ?? []);
  }
  private startMini(scores: readonly number[]): void {
    this.round = null; this.weather = { ...this.weather, mph: 0, windX: 0, windZ: 0 }; this.cond = { ...conditionsOn(this.course.data, 'normal', STILL), windX: 0, windZ: 0 }; this.caddie.cond = this.cond; this.neglect(); this.feel();
    this.mini = new MiniGame(this.course.mini!, scores); if (!scores.length) saveMini(this.course.data.id, null);
    this.sound.unlock(); this.hud.close(); this.hud.hideToast(); this.hud.mini(true); this.hud.chrome(true);
    this.nextCarpet(); this.startPlan(true); this.introduce(); this.rig.cut(); this.golfer.cut(); this.explorer.park(this.ball.pos, this.aim);
  }
  /** Puts the ball on the tee of the next carpet. */
  private nextCarpet(): void {
    const m = this.mini!; m.next(); this.course.practise(m.hole, m.hole.pins[0]); this.view.movePin();
    this.strokes = 0; this.records = []; this.planned = -1; this.dropBall(m.spot());
  }
  private shiftTee(): void { if (this.strokes) { this.startWalk(); return; } this.mini!.shift(); this.dropBall(this.mini!.spot()); this.startPlan(true); }
  private afterPutt(): void {
    const m = this.mini!, b = this.ball, was = m.settle({ x: b.pos.x, z: b.pos.z, holed: b.mode === 'holed' }, this.strokes), left = this.distance; this.strokes = was.strokes;
    if (was.done) { m.finish(was.strokes); saveMini(this.course.data.id, m.finished ? null : m.scores); }
    else this.again = was.off ? this.shotStart : was.to;
    this.hud.toast(was.title || `${(left / FOOT).toFixed(left < 3 ? 1 : 0)} feet left`, was.body || (was.done ? '' : this.comment)); this.restAt = this.now + (was.title ? 2.4 : 1.5);
  }
  /** Where a ball that left the carpet or stopped in a tunnel is put back, once that has been seen. */
  private again: Spot | null = null;
  /** After the last putt on a carpet: straight on to the next, or the card at the turn and the end. */
  private afterCarpet(): void {
    const m = this.mini!, n = m.scores.length; if (!m.finished && n !== 9) { this.toNextCarpet(); return; }
    this.state = 'done'; this.hud.show(); this.view.beads.mesh.visible = false; this.view.grid = 0;
    if (!m.finished) { this.hud.dialog([el('h1', 'Halfway'), m.card(), buttons([{ label: this.outside!.back, act: () => this.outside!.leave() }, { label: 'On to the 10th', go: true, act: () => { this.hud.close(); this.toNextCarpet(); } }])]); return; }
    const k = miniRecord(this.course.data.id), old = this.options.bests[k], total = m.over, best = old === undefined || total < old;
    if (best) { this.options.bests = { ...this.options.bests, [k]: total }; saveOptions(this.options); }
    this.hud.dialog([el('h1', `${m.scores.reduce((a, b) => a + b)} strokes`), el('p', `${total === 0 ? 'Level par' : total > 0 ? `${total} over par` : `${-total} under par`} for the mini golf. ${best ? (old === undefined ? '' : 'Your best yet.') : `Your best is ${toPar(old)}.`}`), m.card(),
      buttons([{ label: this.outside!.back, go: true, act: () => this.outside!.leave() }, { label: 'Play again', act: () => this.startMini([]) }])]);
  }
  private toNextCarpet(): void {
    const c = this.decision.club, from = this.golfer.stance(this.gripped, c.loft, this.shotStart, this.decision.aim); this.nextCarpet();
    if (this.between === 'walk') { this.decision = this.guess(); this.setOff(from, true); } else { this.golfer.cut(); this.arrive(true); this.rig.cut(); }
  }
  /** Where planning starts from. On the mini golf that is a putt at the cup, or at the next corner. */
  private guess(): Decision {
    const d = this.caddie.firstGuess(this.ball.pos, this.lie); if (!this.mini) return d;
    return { ...d, club: PUTTER, type: SHOT_TYPES[0], aim: this.caddie.headingTo(this.ball.pos, this.mini.target(this.ball.pos)), pace: Math.max(0.6, this.distance * 1.15) };
  }
  private showMiniMenu(): void {
    const m = this.mini!, h = m.hole;
    this.hud.dialog([box('heading', el('p', `${this.course.data.name} mini golf`), el('h2', h.name ? `${nth(h.number)}, ${h.name}` : `${nth(h.number)} hole, par ${h.par}`)), m.card(), buttons([
      { label: 'Resume', go: true, act: () => this.unpause() }, { label: 'Start again', act: () => this.startMini([]) }, { label: 'Settings', act: () => this.showSettings() },
      { label: this.outside!.back, hint: m.scores.length ? 'Your mini golf is kept for when you walk over again.' : undefined, act: () => this.outside!.leave() }], 'stack')]).classList.add('pause');
  }

  // ---------------------------------------------------------------- practice

  private startPractice(): void {
    const o = this.options;
    this.round = null; this.setDay(rollDay(this.course.data.id, o.time, choiceAt(this.course.data.id, o.time, o.weather), 1, this.random), 'normal'); this.feel();
    this.practise(o.area);
    this.hud.close(); this.hud.hideToast(); this.hud.chrome(true);
    this.startPlan(true); this.introduce(); this.rig.cut(); this.golfer.cut(); this.explorer.park(this.ball.pos, this.aim); this.gather();
  }
  /** Puts the next ball down in a part of the practice ground. */
  private practise(kind: AreaKind): void {
    this.show?.strike();
    if (this.practice) this.practice.go(kind); else this.practice = new Practice(this.course, kind, () => this.options.drill, () => this.random());
    this.view.movePin(); this.strokes = 0; this.records = []; this.dropBall(this.practice.spot());
  }
  private dropBall(at: Spot): void {
    const surface = this.course.surface(at.x, at.z);
    this.ball = new BallSim(this.course, this.cond); this.ball.place(at.x, at.z); this.lie = judgeLie(surface, 0, () => 0.6, this.cond.deepRough);
  }
  /** Another flag on the range, or another spot by a green. */
  private nextTarget(): void {
    const p = this.practice!; p.change(); this.view.movePin();
    if (p.kind !== 'range') { this.dropBall(p.spot()); this.golfer.cut(); }
    this.startPlan(true); this.introduce(); this.rig.cut();
  }
  /** Another ball: from the same spot with the same plan, unless the last one earned a new one. */
  private nextBall(): void {
    const p = this.practice!, s = this.shotStart;
    this.strokes = 0; this.hud.hideToast(); if (this.fresh) this.view.movePin();
    this.dropBall(p.kind === 'range' || this.fresh ? p.spot() : { x: s.x, z: s.z });
    if (this.fresh) this.golfer.cut();
    this.startPlan(this.fresh); this.explorer.tidy(this.ball.pos, this.aim, 60); this.rig.cut();
  }
  private fresh = false;
  /** Leaves for another part of the practice ground, or for the course, on foot or by cart unless the player skips that. */
  private moveTo(place: AreaKind | Round): void {
    const going = this.state === 'walk';
    const c = this.decision.club, p = this.ball.pos, from = this.golfer.stance(this.gripped, c.loft, { ...p, y: p.y - BALL_RADIUS }, this.decision.aim, this.short);
    this.shotStart = { ...this.shotStart, x: p.x, y: p.y - BALL_RADIUS, z: p.z }; this.hud.close(); this.hud.hideToast();
    if (typeof place === 'string') this.practise(place);
    else {
      if (place !== this.waiting) { this.hurts = []; this.tally(0); this.fare.state = { ...this.fare.state, tab: 0, empty: 0 };  } this.practice = this.waiting = null; this.round = place; this.setDay(place.day, place.ground, place.scores.length); this.feel();
      this.teeUp(this.holeAt(place).number, place.pins[place.scores.length]); if (this.gathered === 'practice') this.gather(true);
    }
    this.planned = -1; this.decision = this.caddie.firstGuess(this.ball.pos, this.lie);
    if (going) { this.armed = true; this.refreshHeader(); } else if (this.between === 'walk') this.setOff(from, true); else { this.golfer.cut(); this.arrive(true); this.rig.cut(); }
  }
  /** Warms up before the first shot of a round, which waits. */
  private warmUp(kind: AreaKind): void { this.waiting = this.round; this.round = null; this.moveTo(kind); }
  private areaButtons(go: (kind: AreaKind) => void): Choice[] {
    const HINTS: Record<AreaKind, string> = { range: 'Any club, as many balls as you like.', putting: 'Hole one to get the next.', chipping: 'Get up close from round the green.' };
    return this.course.areas.filter((a) => a.kind !== this.practice?.kind).map((a) => ({ label: a.name, hint: HINTS[a.kind], act: () => go(a.kind) }));
  }
  private showPracticeMenu(): void {
    const p = this.practice!, o = this.options;
    this.hud.dialog([
      box('heading', el('p', this.course.data.name), el('h2', p.area.name)), ...p.summary(),
      ...(p.kind === 'range' ? [] : [segment(p.kind === 'putting' ? 'Putts' : 'Chips', DRILLS, o.drill, (v) => { o.drill = v; saveOptions(o); this.hud.close(); this.nextTarget(); })]),
      buttons([
        { label: 'Resume', go: true, act: () => this.unpause() }, ...this.areaButtons((k) => this.moveTo(k)),
        { label: this.waiting ? `Go to the ${nth(this.holeAt(this.waiting).number)} tee` : 'Play a round', hint: this.waiting ? 'Your round is waiting.' : `From here to the ${nth(holesOf(this.course.holes, o.part)[0].number)} tee, with the tees you last chose.`, act: () => this.moveTo(this.waiting ?? this.newRound()) },
        ...(this.canCall ? [{ label: 'Call the drinks cart', hint: 'Food and cold drinks, brought to you.', act: () => { this.unpause(); this.callCart(); } }] : []),
        { label: 'Settings', act: () => this.showSettings() }, { label: 'Leave practice', act: () => this.quit() },
      ], 'stack'),
    ]).classList.add('pause');
  }

  /** The hole a round has reached. */
  private holeAt(r: Round): Hole { return holesOf(this.course.holes, r.part)[r.scores.length]; }
  /** The scorecard of the round so far. */
  private card(r: Round): HTMLElement { return scorecard(holesOf(this.course.holes, r.part).map((h) => ({ number: h.number, par: h.par, yards: Math.round(h.length(r.tee) / YARD) })), r.scores); }
  /** Sets the weather, and how the course plays in it. */
  private setDay(d: Day, ground: GroundId, hole = 0): void {
    const w = this.weather = weatherAt(this.course.data, d, hole); this.day = d; this.balloonsUp = flying(d); this.cond = conditionsOn(this.course.data, ground, w); this.caddie.cond = this.cond; this.view.weather(w, this.balloonsUp); this.neglect();
  }
  /** Shows the course in the condition it plays in. */
  private neglect(): void { this.course.wear.poor = !!this.cond.poor; this.view.condition(!!this.cond.poor); }
  private balloonsUp = true;
  /** Moves the day on to the hole about to be played. */
  private passTime(r: Round): void { this.setDay(r.day, r.ground, Math.min(r.scores.length, r.pins.length - 1)); this.feel(); }
  /** Today's weather and how the course is playing, in a line or two. */
  private get today(): string { const r = this.playing18; return `${this.course.data.look?.night ? '' : `${clockAt(this.course.data.id, this.weather.hour)}. `}${weatherNow(this.weather, this.course.data.id)}. ${r ? `${PINS[r.level].name} pins, ${GROUNDS[r.ground].name.toLowerCase()} course, greens` : 'Greens'} running ${this.cond.stimp.toFixed(1)}.`; }

  /** Cuts straight to the tee of a hole. */
  private startHole(number: number, pin: string): void {
    this.sound.unlock();
    this.teeUp(number, pin);
    this.hud.close(); this.hud.hideToast(); this.hud.chrome(true);
    this.startPlan(true); this.introduce();
    this.rig.cut(); this.golfer.cut(); this.explorer.park(this.ball.pos, this.aim); this.gather();
  }
  /** Makes a hole the one in play, with a ball waiting on its tee. */
  private teeUp(number: number, pin: string): void {
    this.course.play(number, pin); this.view.movePin();
    this.strokes = this.fines = 0; this.records = [];
    this.placeOnTee(this.round?.tee ?? this.options.tee); this.live?.hole();
    this.drinks.hole(hunger(this.fare.state), !this.explorer.walkingOnly && !!this.round && (this.party ? this.party.host : this.options.others !== 'off'));
  }
  private introduce(): void {
    if (this.mini) { const h = this.mini.hole; this.hud.toast(h.name ? `${nth(h.number)}, ${h.name}` : `${nth(h.number)} hole`, `Par ${h.par}. ${(this.distance / FOOT).toFixed(0)} feet to the cup.`); this.restAt = this.now + 3; return; }
    if (this.practice) { this.hud.toast(this.practice.area.name, this.practice.hello); this.restAt = this.now + 4; return; }
    const h = this.course.hole, p = this.course.pin;
    this.hud.toast(h.name ? `${nth(h.number)}, ${h.name}` : `${nth(h.number)} hole, par ${h.par}`, `${Math.round(h.left(this.ball.pos) / YARD)} yards, ${p.name.toLowerCase()} pin. ${this.round?.scores.length ? p.note : this.show ? `Your tee time is ${this.show.teeTime}. ${weatherNow(this.weather, this.course.data.id, false)}.` : `${weatherNow(this.weather, this.course.data.id, false)}.`}`); this.restAt = this.now + 5;
    if (this.tired > 0.5 && !this.round?.scores.length) this.hud.toast(h.name ? `${nth(h.number)}, ${h.name}` : `${nth(h.number)} hole, par ${h.par}`, 'An early start, and you are not awake yet. Coffee would help.');
    if (this.live?.open(this.ball.pos)) { this.hud.hideToast(); this.restAt = 0; this.state = 'tv'; this.hud.show(); }
  }
  /** After holing out in a round: the next tee, on foot or by cart from here unless the player skips that. */
  private nextHole(stop: Bar | null = null): void {
    const r = this.round!, c = this.decision.club, from = this.golfer.stance(this.gripped, c.loft, this.shotStart, this.decision.aim, this.short), n = r.scores.length;
    this.passTime(r); this.teeUp(this.holeAt(r).number, r.pins[n]); this.planned = -1; this.hud.close();
    if (stop) this.goTo(stop); else if (this.between === 'walk') this.setOff(from, true);
    else { this.pass(Math.hypot(this.ball.pos.x - from.x, this.ball.pos.z - from.z) / 3.5); this.golfer.cut(); this.arrive(true); this.rig.cut(); }
  }
  private get aim(): number { return (this.decision.aim * Math.PI) / 180; }

  private placeOnTee(id: string): void {
    const tee = this.party ? teeSpots(this.course, this.course.hole, id, 4)[this.party.link.you] : this.course.hole.tee(id);
    this.ball = new BallSim(this.course, this.cond);
    this.ball.place(tee.x, tee.z);
    this.lie = judgeLie('tee', 0, this.random, this.cond.deepRough);
    this.decision = this.caddie.firstGuess(this.ball.pos, this.lie);
  }

  // ---------------------------------------------------------------- planning

  /** `fresh` starts from a new lie; otherwise the last choices are kept. */
  private tapping = false;
  private get canTapIn(): boolean { return !this.practice && !this.mini && !this.finished && this.lie.surface === 'green' && this.ball.canTapIn; }
  private startPlan(fresh = false): void {
    this.tapping = false;
    if (this.director.on) this.rig.cut(); this.director.clear(); this.hud.flight(null);
    this.state = 'plan'; this.planned = this.strokes; this.swung = null; this.pending = null; this.pad.stop(); this.rig.pitch = 0;
    if (fresh) this.decision = this.guess();
    this.hud.aside(this.mini && !this.strokes ? 'Move tee' : !this.practice ? 'Walk' : this.practice.kind === 'range' ? 'Next flag' : 'New spot'); this.hud.show('plan');
    this.view.tracer.reset();
    this.decide({}); const s = this.live; if (s) { s.hand(); s.room(this.ball.pos, this.aim, this.explorer.cartAt); }
  }

  private paceRange(): [number, number] { return [0.6, Math.max(6, this.distance * 2.2)]; }

  private playable(club: Club): boolean { return club === PUTTER || this.caddie.allowedTypes(club, this.lie).length > 0; }
  private changeClub(step: number): void {
    if (this.mini) return;
    let i = CLUBS.indexOf(this.decision.club) + step;
    while (CLUBS[i] && !this.playable(CLUBS[i])) i += step;
    if (CLUBS[i]) this.pickClub(CLUBS[i]);
  }
  private pickClub(club: Club): void {
    const types = this.caddie.allowedTypes(club, this.lie);
    const type = types.includes(this.decision.type) ? this.decision.type : types[0] ?? SHOT_TYPES[0];
    this.decide(this.fitted({ club, type, setup: type === this.decision.type ? this.decision.setup : undefined }));
  }
  /** Every club that can be played from this lie, with how far a full one flies. */
  private clubChoices(): ClubChoice[] {
    if (this.mini || this.state !== 'plan') return [];
    return CLUBS.filter((c) => this.playable(c)).map((c) => {
      const types = this.caddie.allowedTypes(c, this.lie), full = types.find((t) => t.id === 'full') ?? types[0];
      return { id: c.id, name: c.name, note: c === PUTTER ? '' : full.id === 'roll' ? 'Putt' : `${Math.round(this.caddie.stockCarry(c, full, 1, this.lie) / YARD)} yd`, chosen: c === this.decision.club };
    });
  }
  /** A change of club or shot, with a swing long enough for the hole where a short shot is involved. Full swings keep their length. */
  private fitted(change: Partial<Decision>): Partial<Decision> {
    const next = { ...this.decision, ...change };
    return isPutt(next) || (!next.type.setup && !this.setup) ? change : { ...change, power: this.caddie.lengthFor(next, this.lie, this.distance) };
  }
  /** The setup to a short shot, or null for a full swing or a putt. */
  private get setup(): Setup | null { const d = this.decision; return isPutt(d) ? null : d.setup ?? d.type.setup ?? null; }
  private get short(): Short | undefined { const s = this.setup; return s ? { kind: this.decision.type.id as Short['kind'], ...s } : undefined; }
  private adjust(change: Partial<Setup>): void {
    const s = this.setup; if (!s) return;
    const next = { ...s, ...change }; for (const k of ['face', 'ball', 'hands'] as const) next[k] = Math.max(SETUP_RANGE[k][0], Math.min(SETUP_RANGE[k][1], next[k]));
    this.decide({ setup: next });
  }

  /** Applies a change to the plan and refreshes everything that depends on it. */
  private decide(change: Partial<Decision>): void {
    Object.assign(this.decision, change);
    const d = this.decision, putt = isPutt(d);
    const touch = this.setup ? this.caddie.touch(d, this.lie) : null, arc = touch && this.help !== 'off' ? this.caddie.arc(d, this.ball.pos, this.lie, this.help === 'full' ? this.caddie.cond : this.caddie.still) : null;
    const target = arc ? arc[arc.length - 1] : this.target();
    const carry = putt ? d.pace : this.caddie.stockCarry(d.club, d.type, d.power, this.lie, d.setup);
    const facts = this.help === 'off' ? [] : putt ? this.puttFacts() : this.caddie.numbers(this.ball.pos, d, this.lie).filter((f) => (touch ? f.label === 'Green' : f.label !== 'Pin'));
    if (touch && this.help !== 'off') facts.unshift({ label: 'Launch', value: `${Math.round(touch.launch)}°` }, { label: 'Spin', value: (Math.round(touch.spin / 100) * 100).toLocaleString('en-US') });
    else if (this.help === 'full' && !putt) {
      const near = this.caddie.reaches(this.ball.pos, this.lie), m = near ? this.caddie.playsLike(d, this.ball.pos, this.lie) : this.caddie.carryToday(d, this.ball.pos, this.lie);
      facts.unshift({ label: near ? 'Plays' : 'Carries today', value: `${Math.round(m / YARD)}` });
    }
    this.hud.tapIn(this.canTapIn);
    this.hud.plan(d, this.lie, this.caddie.allowedTypes(d.club, this.lie), carry, facts, this.paceRange(), touch, this.help === 'off' ? '' : this.caddie.advice(d, this.lie, this.distance));
    this.view.guide.aim(this.ball.pos, target, putt ? 0.09 : touch ? 0.35 + this.shotLength() * 0.008 : Math.max(0.7, this.shotLength() * 0.012), putt ? 0.0022 : 0.0016);
    this.path = putt && this.help === 'full' ? this.caddie.puttPath(d, this.ball.pos, this.lie) : null;
    this.view.guide.roll(this.path); this.view.guide.arc(arc);
    this.pattern = []; this.view.guide.clearDots();
    this.patternNext = putt || this.help === 'off' ? SAMPLES : 0;
    this.patternDue = this.now + 0.12;
    this.refreshHeader();
    this.drawBook();
  }

  private shotLength(): number { const d = this.decision; return isPutt(d) ? d.pace : this.caddie.stockCarry(d.club, d.type, d.power, this.lie, d.setup); }
  private target(): Spot {
    const a = (this.decision.aim * Math.PI) / 180, r = this.shotLength();
    return { x: this.ball.pos.x + Math.sin(a) * r, z: this.ball.pos.z - Math.cos(a) * r };
  }

  private puttFacts(): { label: string; value: string }[] {
    const c = this.course, rise = (c.height(c.pin.x, c.pin.z) - c.height(this.ball.pos.x, this.ball.pos.z)) / 0.0254;
    return [{ label: 'Hole', value: Math.abs(rise) < 0.5 ? 'level' : `${Math.abs(rise).toFixed(0)} in ${rise > 0 ? 'up' : 'down'}` }, { label: this.mini ? 'Carpet speed' : 'Green speed', value: String(this.cond.stimp) }];
  }

  private refreshHeader(): void {
    if (this.mini) { this.hud.header(this.mini.title, this.mini.sub(this.strokes)); return; }
    if (this.practice) { this.hud.header(this.practice.title, this.practice.sub); return; }
    const h = this.course.hole, r = this.round;
    this.hud.header(`${nth(h.number)}, par ${h.par}`, `Stroke ${this.taken + 1}${r?.scores.length && !this.show ? `, ${toPar(this.party ? standing(this.party.me, this.party.link.view!.setup!.pars) : overPar(this.course.holes, r))}` : ''}`);
  }

  /** Adds a few balls to the shot pattern each frame, so nothing stutters. */
  private growPattern(): void {
    if (this.state !== 'plan' || this.patternNext >= SAMPLES || this.now < this.patternDue) return;
    const until = performance.now() + 5;
    while (this.patternNext < SAMPLES && performance.now() < until) {
      const o = this.caddie.sample(this.decision, this.ball.pos, this.lie, this.help === 'full', ++this.patternNext);
      const dot = { x: o.end.x, z: o.end.z, wet: o.mode === 'water' };
      this.pattern.push(dot); this.view.guide.addDot(dot, dot.wet);
    }
    if (this.patternNext >= SAMPLES) this.drawBook();
  }

  private toggleBook(): void {
    if (this.mini) return;
    if (this.bookOpen) { this.closeBook(); return; }
    if (this.hud.modalOpen || this.state === 'flight') return;
    this.bookOpen = true;
    // On foot or in the cart there is no shot to plan, so the book opens on the whole course.
    if (this.state === 'walk' || this.state === 'inside') { this.showCourseMap(); return; }
    const shade = el('div', '', 'book yardage'), sheet = el('div', '', 'sheet'), facts = el('div', '', 'facts num');
    if (this.help !== 'off') for (const f of this.putting ? this.puttFacts() : this.caddie.numbers(this.ball.pos, this.decision, this.lie)) { const s = el('span', `${f.label} `); s.append(el('b', f.value)); facts.append(s); }
    const note = el('div', sideways() ? 'Tap the map to aim.' : this.putting ? 'Contour lines are two inches of height apart. Tap to aim.' : this.help === 'off' ? 'Tap the map to aim there.' : this.help === 'full' ? 'Dots show where a normal swing finishes, wind included. Tap to aim.' : 'Dots show where a normal swing finishes with no wind. Tap to aim.', 'facts');
    sheet.append(this.map.canvas, facts, note, buttons([{ label: 'Close', go: true, act: () => this.closeBook() }]));
    shade.append(sheet); shade.addEventListener('pointerdown', (e) => { if (e.target === shade) this.closeBook(); });
    this.hud.overlay(shade);
    if (!sideways()) note.style.maxWidth = facts.style.maxWidth = `${this.bookSize()[0]}px`;
    this.drawBook();
  }
  private closeBook(): void { this.bookOpen = false; this.overview?.close(); this.hud.close(); }
  private showCourseMap(): void {
    const e = this.explorer, c = this.course, map = this.overview ??= new CourseMap(c);
    const carts = this.drinks.all.filter((s) => s.at.out && s.at.mode !== 'away').map((s) => ({ x: s.at.x, z: s.at.z }));
    const shade = el('div', '', 'book overview'), sheet = el('div', '', 'sheet');
    sheet.append(map.canvas, map.controls(() => this.closeBook()));
    shade.append(sheet); this.hud.overlay(shade);
    map.open({
      tee: this.round?.tee ?? c.hole.tees[c.hole.tees.length >> 1].id, hole: this.practice || !this.round ? null : c.hole.number,
      me: { x: e.at.x, z: e.at.z, facing: e.facing }, ball: this.finished ? null : this.ball.pos,
      cart: e.walkingOnly || e.driving || e.cartState === 'gone' ? null : e.cartAt, drinks: carts,
      friends: this.party ? this.party.labels().map((l) => ({ x: l.x, z: l.z, name: l.name, colour: l.colour })) : [],
    });
  }
  private bookSize(): [number, number] {
    const close = this.distance < 32 && this.state !== 'walk';
    // Sideways, the map has the whole screen but for the column beside it, whose width and gaps are in style.css.
    if (sideways()) { const { paddingLeft, paddingRight } = getComputedStyle(this.hud.root), h = innerHeight - 16, w = innerWidth - parseFloat(paddingLeft) - parseFloat(paddingRight) - 176; return [close ? Math.min(w, h * 1.4) : w, h]; }
    const h = Math.min(innerHeight - 190, close ? 460 : 640), w = Math.min(innerWidth - 48, close ? h : h * 0.62);
    return [Math.max(180, w), Math.max(160, h)];
  }
  private drawBook(): void { if (this.bookOpen && this.overview?.canvas.isConnected) this.overview.resize(); else if (this.bookOpen) this.map.draw(...this.bookSize(), { ball: this.ball.pos, target: this.target(), dots: this.pattern, path: this.path, me: this.state === 'walk' ? this.explorer.at : null }, sideways()); }
  private pickOnMap(p: Spot): void {
    if (this.state !== 'plan') return;
    this.decide({ aim: this.caddie.headingTo(this.ball.pos, p) });
  }

  // ------------------------------------------------------------------- swing

  private stepUp(): void {
    if (this.state !== 'plan') return;
    this.sound.unlock(); this.fare.close(); this.rush = null; this.hud.ahead(null);
    if (this.canTapIn) {
      if (this.hud.modalOpen) return;
      this.lockHelp();
      this.tapping = true; this.distanceAtAddress = this.distance;
      this.decision = { ...this.decision, club: PUTTER, type: SHOT_TYPES[0], setup: undefined, aim: this.caddie.headingTo(this.ball.pos, this.course.pin) };
      this.pending = { ...PERFECT }; this.whiff = false; this.swung = 0; this.reach = .22; this.comment = 'Tap in';
      this.state = 'strike'; this.hud.show(); this.hud.hideToast(); this.view.guide.group.visible = false;
      return;
    }
    this.state = 'swing'; this.hud.show('swing'); this.distanceAtAddress = this.distance;
    this.hud.swingHint((this.options.swing === 'drag' ? 'Pull back to the mark, then push up through the ball.' : 'Tap to start, tap at the mark, tap at the ball.') + (this.woodPutt ? ' Past the amber line it hops.' : ''));
    this.pad.start(this.meterTarget(), this.woodPutt ? this.hopLimit() : undefined);
    this.pad.element.focus({ preventScroll: true }); this.film();
  }

  // ------------------------------------------------------------------- cameras

  /** Puts a camera on the golfer who has stepped up, the one the player asked for or one the director likes for this hole and shot. */
  private film(): void {
    const o = this.options, may = !this.mini, b = this.ball.pos, { hole } = this.course; this.hud.camera(may ? STANCES.find(([k]) => k === o.stance)![1] : null);
    const things = [this.explorer.cartAt, ...(this.looper ? [this.looper.person.group.position] : []), ...this.others.field.people.filter((p) => Math.hypot(p.x - b.x, p.z - b.z) < 40), ...(this.live?.near(b, 18) ?? [])];
    const s: Setting = { ball: { ...b }, aim: this.aim, left: this.golfer.left, putting: this.putting, tee: !this.strokes && !this.practice, par: hole.par, seed: hole.number * 31 + this.strokes * 7 + (this.round?.day.start ?? 0), things };
    this.rig.cut(); if (this.director.stepUp(may ? o.stance : 'own', s)) { this.hud.hideToast(); this.restAt = 0; }
  }
  private changeCamera(): void {
    if (this.state !== 'swing' || this.mini) return; const o = this.options, i = STANCES.findIndex(([k]) => k === o.stance); o.stance = STANCES[(i + 1) % STANCES.length][0]; saveOptions(o); this.film(); this.pad.element.focus({ preventScroll: true });
  }
  /** Whether the shot is filmed the way television would. */
  private get televised(): boolean { const s = this.live; return !this.mini && this.practice?.kind !== 'range' && (s ? s.broadcast : this.options.cameras === 'tv'); }
  /** Ball speed, height and distance, for a shot on television. A player who wants no numbers gets none. */
  private stats: { mph: number; from: number; top: number } | null = null;
  private tell(): void {
    const k = this.stats; if (!k || this.live || this.smack || this.floored || this.fallen) { this.hud.flight(null); return; } const b = this.ball, s = this.shotStart, to = b.firstLanding ?? b.pos; k.top = Math.max(k.top, b.pos.y - k.from);
    this.hud.flight([['Ball speed', `${k.mph} mph`], ['Height', `${Math.round(k.top / FOOT)} ft`], ['Carry', `${Math.round(Math.hypot(to.x - s.x, to.z - s.z) / YARD)} yd`]]);
  }

  private get woodPutt(): boolean { return this.decision.type.id === 'roll'; }
  /** Where on the meter a wood putt stops rolling and starts to hop. */
  private hopLimit(): number { return Math.min(1.07, this.meterTarget() + hopRoom(this.decision.club)); }

  /** Where the planned length sits on the meter. Putts use a scale to suit the distance. */
  private meterTarget(): number {
    if (!this.putting) return this.decision.power;
    return Math.min(1, Math.sqrt(this.decision.pace / Math.max(3, this.distance * 2.2)));
  }

  private swing(r: SwingResult): void {
    this.lockHelp();
    const planned = this.meterTarget(), putt = this.putting;
    const miss = (v: number, slack: number) => Math.sign(v) * Math.max(0, Math.abs(v) - slack);
    const natural = this.caddie.naturalError(this.decision, this.ball.pos, this.lie, this.random, 0.55);
    const long = miss(r.length - planned, 0.022), side = miss(r.side, 0.07);
    const hurry = miss(Math.log(r.tempo), 0.55);
    const care = this.lie.spread * riskOf({ ...this.decision, lie: this.lie }), short = this.short;
    // A forced putter stroke makes more of every mistake.
    const forced = putt ? puttScatter(this.decision.club, this.distanceAtAddress) : 1, hop = this.woodPutt ? hopOf(r.length - this.hopLimit()) : 0;
    const ex: Execution = putt
      ? { power: natural.power + (long / planned) * 0.8 * forced, face: natural.face + side * 2.2 * forced, path: 0, strike: 1 - Math.min(0.12, Math.abs(hurry) * 0.05) }
      : { power: natural.power + long * 0.75, face: natural.face + side * 5.5 * care, path: natural.path + side * 2.5, strike: natural.strike - Math.min(0.16, Math.abs(hurry) * 0.06 * care + Math.max(0, r.length - 1.02) * 0.4) };
    // A hop takes the line and the pace with it.
    if (hop) { ex.hop = hop; ex.face += gaussian(this.random) * (2 + 4 * hop); ex.power += gaussian(this.random) * 0.14 * hop; }
    this.comment = hop ? 'Too hard. It hopped.' : '';
    this.pending = this.birdieJuice(ex, natural); this.whiff = !putt && this.random() < airshot(this.fare.state); this.swung = 0; this.reach = putt ? Math.min(1, r.length) * this.puttSwing() * (this.woodPutt ? 0.75 : 1) : short ? Math.min(1, r.length) : fullness(r.length); this.state = 'strike'; this.hud.show(); this.hud.hideToast();
    this.view.guide.group.visible = false;
  }

  private hit(ex: Execution): void {
    const p = this.ball.pos, surface = this.lie.surface, tap = this.tapping; this.tapping = false;
    this.shotStart = { x: p.x, y: p.y - BALL_RADIUS, z: p.z, surface, expected: expectedStrokes(surface, this.playing(p)), tee: this.strokes === 0 };
    this.strokes++; this.live?.strikes(this.taken, this.distance, surface, { putting: this.putting });
    const seed = this.fate ?? (this.random() * 1e9) | 0; this.fate = null;
    const start = (): BallSim => { const s = new BallSim(this.course, this.cond, seed); s.place(p.x, p.z, p.y); if (!tap || !s.tapIn()) this.caddie.strike(s, this.decision, this.shotStart, this.lie, ex); return s; };
    // Run the shot once in advance so the cameras know where to stand.
    const preview = start(), path = [{ ...preview.pos }], televised = this.televised && !tap; let hang = 0;
    while (preview.moving && (!preview.firstLanding || televised) && path.length < 900) { preview.advance(1 / 30); path.push({ ...preview.pos }); if (preview.firstLanding && !hang) hang = path.length / 30; }
    this.landing = tap ? { x: this.course.pin.x, z: this.course.pin.z } : preview.firstLanding ?? { ...preview.pos };
    this.ball = start();
    this.ball.onEvent = (e) => this.onBallEvent(e);
    const show = this.live; if (televised) this.director.launch({ path, landing: this.landing, hang: hang || path.length / 30, posts: show?.posts, taken: show ? (q) => show.near(q, 1.6).length > 0 : undefined }); else this.director.clear();
    this.stats = televised && !this.putting && this.help !== 'off' && Math.hypot(this.landing.x - p.x, this.landing.z - p.z) >= 45 ? { mph: Math.round(this.ball.speed / MPH), from: p.y, top: 0 } : null;
    this.launch = this.ball.speed; this.trodden = false; this.smack = null; this.fallen = null; this.floored = null; this.others.field.freshBall(); this.hud.ahead(null); this.rush = null;
    this.state = 'flight'; this.flightTime = 0; this.reverse = false; this.fast = false; this.hud.show(); this.hud.hideToast();
    this.view.tracer.reset();
    this.view.guide.group.visible = false;
    if (!this.putting) { this.scars.strike(p, this.aim, this.decision.club, this.decision.type, this.decision.power + ex.power, surface); this.footing(); }
    if (this.putting) this.sound.putt(this.ball.speed, p); else this.sound.strike(this.decision.club.id, this.decision.power * (this.setup ? this.decision.type.speed : 1), surface, ex.strike, p);
  }

  // --------------------------------------------------------- food and drink

  private readonly fare: Fare; private readonly sip: Sip; private readonly visit: Visit; private readonly staff: Staff; private room: Room | null = null;
  /** The way the ball will bounce when luck has chosen it. */
  private fate: number | null = null; private whiff = false;
  /** The golfer on the ground after missing the ball, until they get up. */
  private tumble: { body: Ragdoll; up: number } | null = null;
  /** A lucky golfer gets the best of five fates, and in some of them a poor swing comes out better than it deserved. */
  private birdieJuice(ex: Execution, natural: Execution): Execution {
    this.fate = null; if (this.random() >= luck(this.fare.state)) return ex;
    const p = this.ball.pos, worth = (e: Execution, seed: number): number => { const o = this.caddie.simulate(this.decision, p, this.lie, e, this.cond, seed); return o.mode === 'holed' ? 0 : o.mode === 'water' || o.mode === 'ob' ? expectedStrokes('rough', this.playing(p)) + 1 : expectedStrokes(this.course.surface(o.end.x, o.end.z), this.playing(o.end)); };
    let best = ex, seed = (this.random() * 1e9) | 0; const plain = worth(ex, seed); let least = plain;
    for (let k = 0; k < 4; k++) { const own = 0.25 + 0.75 * this.random(), n = this.caddie.naturalError(this.decision, p, this.lie, this.random, 0.55), e: Execution = { power: (ex.power - natural.power) * own + n.power, face: (ex.face - natural.face) * own + n.face, path: (ex.path - natural.path) * own + n.path, strike: (ex.strike - natural.strike) * own + n.strike, hop: ex.hop }, s = (this.random() * 1e9) | 0, v = worth(e, s); if (v < least) { least = v; best = e; seed = s; } }
    this.fate = seed; if (plain - least > 0.22) this.comment = 'Birdie juice did the rest.'; return best;
  }
  /** When the lights go out, or zero while they are on. */
  private keel = 0;
  /** Drink past the limit catches up once there is a quiet moment for it. Friends also sleep through holes here, one at a time as the group gets to them. */
  private reckon(): void {
    const f = this.fare.state, dozing = f.asleep > 0 && !!this.party && !this.finished;
    if (this.mini || (!f.due && !dozing)) { this.keel = 0; return; }
    const calm = (this.state === 'plan' || this.state === 'walk' || this.state === 'inside' || this.state === 'done') && !this.hud.modalOpen && !this.door && !this.explorer.crashing && !this.away && !this.rush && !this.restAt;
    if (!calm) return;
    if (!this.keel) { this.keel = this.now + (f.due ? 2.5 : 1.5); if (f.due) { this.fare.close(); this.hud.fade(true); } return; }
    if (this.now < this.keel) return; this.keel = 0; this.hud.fade(false);
    if (f.due) this.passOut(); else this.sleepOn();
  }
  /** Knocks the golfer out wherever they are, and works out what happened while they were. */
  private passOut(): void {
    let done = this.fare.state.due === 2;
    this.fare.state = { ...this.fare.state, due: 0 }; this.fare.close(); this.pad.stop(); this.keys.clear(); this.hud.ahead(null); this.hud.hideToast(); this.comeOut(); this.tumble = null; this.swung = null; this.pending = null; this.restAt = this.toastUntil = 0;
    if (this.party) {
      this.fare.state = { ...this.fare.state, asleep: done ? 99 : this.random() < 0.5 ? 1 : 2 };
      const s = done ? { title: 'That is your round', body: 'You are in no state to go on. The rest of your holes are picked up.' } : { title: 'Out cold', body: 'The group plays on without you for a while.' };
      this.hud.toast(s.title, s.body, true); this.toastUntil = this.now + 4; this.feel(); return;
    }
    // A warm-up is part of the round that is waiting for it.
    if (this.waiting) { this.round = this.waiting; this.practice = this.waiting = null; this.view.practice.clear(); }
    const c = this.course, r = this.round, s = this.show;
    if (!r) {
      const single = !this.practice; this.state = 'done'; this.hud.show(); this.feel();
      this.hud.dialog([el('h1', done ? 'Done for the day' : 'You passed out'), el('p', done ? 'Somebody has called you a ride.' : 'You wake up some time later, flat on your back, with no idea what happened.'),
        buttons([{ label: 'Leave', act: () => this.quit() }, { label: 'Start over', go: true, act: () => { this.hud.close(); this.begin(single ? 'hole' : 'practice'); } }])]);
      return;
    }
    const holes = holesOf(c.holes, r.part);
    // There is nothing to sleep through in sudden death, or after the last hole.
    if (s?.tour.extra || r.scores.length >= holes.length) done = true;
    if (done) {
      const n = r.scores.length, over = overPar(c.holes, r); this.state = 'done'; this.hud.show(); if (s?.tour.career) finishCareerTour(s.tour, 'withdrawn'); else if (s) saveTour(c.data.id, null); else saveRound(c.data.id, null);
      this.hud.dialog([el('h1', s ? 'Withdrawn' : 'Did not finish'), el('p', `You drank far too much and could not be woken.${n ? ` You were ${over === 0 ? 'level par' : over > 0 ? `${over} over` : `${-over} under`} after ${n === 1 ? 'one hole' : `${n} holes`}. It does not count.` : ''}`), ...(n ? [this.card(r)] : []),
        buttons(s?.tour.career ? [{ label: 'Back to career', go: true, act: () => this.quit() }] : [{ label: 'Leave', act: () => { this.round = null; this.quit(); } }, { label: s ? 'Enter again' : 'Start a new round', go: true, act: () => { this.hud.close(); this.begin(s ? s.again(fate()) : 'round'); } }])]);
      return;
    }
    const lost = Math.min(holes.length - r.scores.length, this.random() < 0.5 ? 1 : 2), said: Node[] = [];
    let underway = this.taken > 0 && this.state !== 'done';
    for (let k = 0; k < lost; k++) {
      const h = holes[r.scores.length], strokes = Math.max(underway ? this.taken + 1 : 0, lostHole(h.par, this.random)); underway = false;
      r.scores.push(strokes); r.blacked = true; this.hurts = healed(this.hurts); this.fare.state = wearOff(this.fare.state);
      said.push(el('p', `${nth(h.number)} hole, par ${h.par}: ${strokes} strokes, none of which you remember.`));
    }
    for (let k = 0; k < lost; k++) said.push(el('p', this.bruise()));
    this.strokes = this.fines = 0; this.explorer.reset(); this.feel();
    const more = r.scores.length < holes.length, content = [el('h1', 'You passed out'), el('p', `You wake up ${lost === 1 ? 'a hole' : 'two holes'} later.`), ...said];
    this.state = 'done'; this.hud.show();
    if (s && !more) { this.dayOver(content); return; }
    content.push(this.card(r));
    if (more) {
      if (s) { s.post(); saveTour(c.data.id, s.tour); } else saveRound(c.data.id, r);
      content.push(buttons([{ label: 'Save and quit', act: () => this.quit() }, { label: 'Get up', go: true, act: () => { this.passTime(r); this.startHole(this.holeAt(r).number, r.pins[r.scores.length]); } }]));
    } else {
      saveRound(c.data.id, null);
      content.push(el('p', BLACKED), buttons([{ label: 'Done', act: () => this.quit() }, { label: 'Play again', go: true, act: () => this.startRound() }]));
    }
    this.hud.dialog(content);
  }
  /** A friend's game goes on hole by hole: hands in this one without the golfer having played it. */
  private sleepOn(): void {
    const f = this.fare.state, done = f.asleep > 50, h = this.course.hole, strokes = done ? pickedUp(h.par) + this.fines : Math.max(this.taken ? this.taken + 1 : 0, lostHole(h.par, this.random));
    this.fare.state = { ...f, asleep: done ? f.asleep : f.asleep - 1 }; const what = done ? '' : ` ${this.bruise()}`; this.explorer.reset(); this.handIn(strokes, true);
    this.hud.toast(done ? 'Still out' : 'Slept through it', `${strokes} strokes on the ${nth(h.number)}.${what}`);
  }
  /** Something that happened while out. Returns what to say about it. */
  private bruise(): string {
    const kinds: readonly Crash['kind'][] = ['fall', 'club', 'ball', 'run'], kind = kinds[(this.random() * kinds.length) | 0];
    this.hurts = add(this.hurts, kind, 0.1 + 0.45 * this.random()); const i = this.hurts[this.hurts.length - 1]; return `You have come to with something new: ${nameOf(i).toLowerCase()}.`;
  }
  /** All that swing, and nothing in the way of it. */
  private missed(): void {
    const p = this.ball.pos, surface = this.lie.surface, at = this.golfer.group.position; this.fate = null; this.whiff = false;
    this.shotStart = { x: p.x, y: p.y - BALL_RADIUS, z: p.z, surface, expected: expectedStrokes(surface, this.playing(p)), tee: this.strokes === 0 }; this.strokes++; this.landing = { x: p.x, z: p.z }; this.flightTime = 0; this.reverse = false; this.floored = null; this.smack = null; this.fallen = null;
    if (!this.practice) this.records.push({ club: this.decision.club.name, from: SURFACE_NAMES[surface], result: 'air shot' });
    const falls = this.random() < 0.65, said = whiffed(); this.state = 'rest'; this.restAt = this.now + (falls ? 5.4 : 2.8); this.fresh = false; this.hud.show(); this.hud.toast(said.title, said.body, true); this.view.guide.group.visible = false;
    if (falls) { const yaw = this.golfer.group.rotation.y; this.tumble = { body: this.golfer.fling(this.explorer.round, new Vector3(Math.sin(this.aim) * 1.5, 1.1, -Math.cos(this.aim) * 1.5), new Vector3(Math.cos(this.aim) * 1.2, 3.2, Math.sin(this.aim) * 1.2)), up: this.restAt - 1.1 }; this.fell = { x: at.x, y: at.y, z: at.z, yaw }; }
  }
  private fell = { x: 0, y: 0, z: 0, yaw: 0 };
  /** Keeps a message up for a while, whatever is going on. */
  private linger(seconds: number): void { if (this.state === 'walk' || this.state === 'inside') this.toastUntil = this.now + seconds; else if (this.state === 'plan') this.restAt = this.now + seconds; }

  /** The bar within reach of somebody on foot, or the drinks cart, which will also serve somebody who pulls up beside it. */
  private get atBar(): Bar | null {
    const e = this.explorer; if (this.state !== 'walk' || e.crashing || this.mini) return null; if (this.drinks.bar && e.speed < (e.driving ? 1 : 9) && this.drinks.near(e.at, e.driving ? 6.5 : 4.2)) return this.drinks.bar; if (e.driving) return null; return this.course.bars.find((b) => { const d = doorstep(b); return Math.hypot(d.x - e.at.x, d.z - e.at.z) < 1.9 && Math.abs(e.at.y - b.y) < 2.5; }) ?? null;
  }
  /** Takes up whatever is being offered. */
  private take(): void {
    if (this.state === 'inside') { if (this.visit.atDoor) this.goOut(); else if (this.visit.atBar) this.order(this.inside!); return; }
    if (this.atMini) { this.enterMini(); return; } const b = this.atBar; if (!b || this.fare.showing === 'bar') return; this.sound.unlock(); if (b.kind === 'room') this.goInside(b); else this.order(b);
  }
  private order(b: Bar): void { if (b === this.drinks.bar) this.stall = this.serving; this.hud.find(null); this.hud.ahead(null); this.fare.order(b); this.hud.root.classList.add('serving'); }
  private inside: Bar | null = null;
  /** A door being gone through: when it is dark enough to change the scene, and what then. */
  private door: { at: number; then: () => void; light: number; last: number } | null = null;
  private through(then: () => void): void { if (this.door) return; this.fare.close(); this.hud.find(null); this.sound.latch(); this.hud.fade(true); this.door = { at: this.now + 0.3, then, light: 0, last: 0 }; }
  private goInside(b: Bar): void {
    this.through(() => {
      this.room ??= new Room((stage) => this.view.roomLight(stage), this.course.data.id, b, houseOf(this.course.data.id)!); this.view.lookOut(this.room, b); this.view.goIn(this.room, this.golfer.group); this.view.beads.mesh.visible = false; this.view.grid = 0;
      this.inside = b; this.state = 'inside'; this.visit.club = null; this.visit.enter(); this.hud.show('walk'); this.hud.swipe(false); this.hud.hideToast(); this.hud.chrome(true); this.hud.mark(0, 0, null); this.lookX = this.lookY = 0; this.sound.engine(null);
    });
  }
  private goOut(): void { this.through(() => { const b = this.inside!; this.comeOut(); const o = 2.6 + (b.stand ?? 0), d = { x: b.x + b.out[0] * o, z: b.z + b.out[1] * o }; this.explorer.start(d.x, b.y, d.z, b.yaw, Math.PI - b.yaw); this.state = 'walk'; this.hud.show('walk'); this.golfer.cut(); this.rig.cut(); }); }
  /** Puts the golfer back in the open air, if they were not there already. */
  private comeOut(): void { this.door = null; this.hud.fade(false); if (!this.inside) return; this.inside = null; this.fare.close(); this.visit.leave(); this.golfer.faceless = false; this.view.goIn(null, this.golfer.group); }
  /** Straight to a bar, with the cart parked nearby, for somebody who has asked for that. */
  private goTo(b: Bar): void {
    const d = doorstep(b); this.hud.close(); this.golfer.cut(); if (this.decision.club) this.setOff({ x: d.x, z: d.z, yaw: b.yaw + Math.PI }, true); this.explorer.start(d.x, b.y, d.z, b.yaw + Math.PI, -b.yaw); this.explorer.tidy(d, Math.PI - b.yaw, 30); this.armed = true; this.rig.cut();
    if (b.kind === 'room') this.goInside(b); else this.order(b);
  }
  /** The nearest place to eat to any of these spots. */
  private closest(within: number, ...spots: Spot[]): { bar: Bar; far: number } | null { let best: { bar: Bar; far: number } | null = null; for (const bar of this.course.bars) for (const s of spots) { const far = Math.hypot(bar.x - s.x, bar.z - s.z); if (far < within && (!best || far < best.far)) best = { bar, far }; } return best; }
  /** Walking about indoors. */
  private indoors(dt: number): void {
    this.visit.update(dt, this.steering()); this.lookX = this.lookY = 0; if (this.toastUntil && this.now > this.toastUntil) { this.toastUntil = 0; this.hud.hideToast(); }
    if (this.fare.showing === 'bar' && !this.visit.atBar) this.fare.close(); this.offer(); this.hud.walkInfo(this.inside!.name, 'Go outside', null, this.party && this.finished && this.party.link.view!.hole >= this.round!.scores.length ? 'Everyone is in. They are off to the next tee.' : this.now > this.hintUntil ? '' : 'Walk up to the bar to order.');
  }
  /** Things that go on wherever the golfer is. */
  private digest(dt: number): void {
    const e = this.explorer, d = this.door; this.sip.update(dt); if (d && this.now > d.at) { if (!d.light) { d.then(); d.light = this.now + 0.2; d.last = this.now + 60; if (this.door === null) this.door = d; } else if (this.now > d.light && (this.state !== 'inside' || (this.view.indoorsReady?.() ?? this.room?.ready) || this.now > d.last)) { this.door = null; this.hud.fade(false); } }
    const fit = e.cartState !== 'gone', near = fit && !this.mini && (this.state === 'walk' ? e.driving || Math.hypot(e.cartAt.x - e.at.x, e.cartAt.z - e.at.z) < (e.walkingOnly ? 7 : 4) : this.state === 'plan' && Math.hypot(e.cartAt.x - this.ball.pos.x, e.cartAt.z - this.ball.pos.z) < 18) && !e.crashing && !this.hud.modalOpen, out = !this.mini && !e.crashing && !this.hud.modalOpen && !this.finished && (this.state === 'plan' || this.state === 'walk'); this.fare.reach(out, near, fit, this.coming);
    if (!fit && this.fare.state.cooler.length) this.lost = Math.max(this.lost, this.fare.lose());
    const s = e.stagger, calm = STILL_EYES.matches ? 0.25 : 1; if (this.state !== 'walk') s.update(dt); this.rig.roll = s.roll * calm; this.rig.nod = s.nod * calm; this.view.double = this.state === 'dead' ? 0 : s.double * calm;
    this.hic -= dt * (this.fare.tipsy > 0.25 ? 1 : 0); if (this.hic < 0) { this.hic = 9 + Math.random() * 16; if (!this.hud.modalOpen) this.sound.hiccup(this.view.camera.position); }
    if (!this.away) this.staff.update(dt, this.course.bars, this.view.camera.position, this.state === 'inside' ? this.room : null, this.visit.at);
  }
  private hic = 6; /** How much was in the cooler of a cart that is no more. */ private lost = 0;

  // -------------------------------------------------------- ball collectors

  /** How fast the ball left the club, and the collector it has hit since. */
  private launch = 0; private smack: { collector: Collector; boom: boolean; at: number; until: number; eye: Spot; aside: number } | null = null;
  /** Noises kept until the ears are where the eye has cut to. */
  private readonly unheard: [Noise, Spot, Collector][] = [];
  /** Moves the ball in steps too short to pass through a collector. */
  private fly(dt: number): void {
    const b = this.ball, picking = this.collectors.list.length > 0 && this.collectors.group.visible; if ((!picking && !this.drinks.all.length && !this.morning) || this.putting) { this.among(() => { b.advance(dt); this.bodywork(); }); return; }
    this.among(() => { for (let left = dt; left > 1e-6 && b.moving; left -= 1 / 240) {
      b.advance(Math.min(left, 1 / 240)); this.bodywork(); const met = this.drinks.strike(b, !this.spat); if (met) this.spite(met.stall, met.person, met.speed, false); const cloth = this.morning?.strike(b); if (cloth) this.pop(cloth); const hit = picking ? this.collectors.strike(b, this.launch, !this.smack) : null; if (!hit) continue;
      const c = hit.collector, said = hit.boom ? uproar() : grumble(c.hits), long = hit.boom ? 9.5 : [3.4, 5, 7.6][mood(c.hits)], s = this.shotStart, cross = mood(c.hits);
      // From the tee's side, unless that would show only the back of a driver who stays in the seat.
      const tee = Math.atan2(s.x - c.at.x, s.z - c.at.z), off = Math.atan2(Math.sin(tee - c.yaw), Math.cos(tee - c.yaw)), from = hit.boom || cross === 2 ? tee : c.yaw + Math.max(-0.95, Math.min(0.95, off));
      this.smack = { ...hit, at: this.now, until: this.now + long, eye: { x: Math.sin(from), z: Math.cos(from) }, aside: from === tee ? (Math.random() < 0.5 ? 0.45 : -0.45) : 0 };
      this.hud.toast(said.title, said.body, true); this.view.tracer.reset(); this.rig.cut();
    } });
  }
  /** Watches what a hit has done from close by, on the tee's side, where the driver's anger is aimed. */
  private watch(dt: number): boolean {
    const k = this.smack; if (!k || this.now > k.until) return false;
    const tall = innerWidth < innerHeight, t = this.now - k.at, c = k.collector, a = k.aside + t * 0.02, back = k.boom ? 15 - 6.5 * Math.min(1, Math.max(0, (t - 3.4) / 2.2)) : tall ? 9.4 : 7.4, dx = k.eye.x * Math.cos(a) - k.eye.z * Math.sin(a), dz = k.eye.x * Math.sin(a) + k.eye.z * Math.cos(a);
    const face = c.face, lean = tall ? 0.6 : 0.3, close = k.boom && t > 3.4, look = close ? face : { x: c.at.x + (face.x - c.at.x) * lean, y: c.at.y + (k.boom ? Math.max(1.1, 1 + (face.y - c.at.y) * 0.45) : 1.1), z: c.at.z + (face.z - c.at.z) * lean }, from = close ? face : c.at;
    this.rig.want(from.x + dx * back, k.boom ? 2 : 1.7, from.z + dz * back, look, tall ? 38 : 40); this.rig.update(dt, 2.2, 5); return true;
  }

  // --------------------------------------------------------------- balloons

  private get morning(): Ascent | null { return this.view.ascent?.morning ?? null; }
  /** The balloon this shot has burst, while the eye is on it, and how many the player has burst since they came. */
  private fallen: { burst: Burst; at: number; until: number; eye: Spot; told: boolean } | null = null; private pops = 0;
  /** Burst balloons that have not come down yet, whoever hit them. */
  private falling: Burst[] = []; private burnt = 0;
  private pop(b: Burst): void {
    this.sound.pop(b); this.falling.push(b); this.pops++; const said = popped(b, this.pops); this.hud.toast(said.title, said.body, true); this.others.gallery.scatter(b.x + b.vx * 1.6, b.z + b.vz * 1.6, 24);
    if (this.fallen || this.smack || this.floored) return;
    // From the ground on the player's side, wherever the fewest other balloons stand in the way.
    const x = b.x + b.vx * 1.6, z = b.z + b.vz * 1.6, s = this.shotStart, to = Math.atan2(s.x - x, s.z - z), back = 34 + b.from * 0.42, eye = (t: number) => ({ x: x + Math.sin(to + t) * back, z: z + Math.cos(to + t) * back }), m = this.morning!, seen = (t: number) => { const e = eye(t); return m.between(e, { x, z }, b.launch) + (this.course.structures.near(e.x, e.z) ? 3 : 0) + this.course.treesNear(e.x, e.z).length * 0.5 + Math.abs(t) * 0.3; };
    const a = [0.25, -0.25, 0.6, -0.6, 1, -1, 1.5, -1.5, 2.1, -2.1, 2.8].reduce((best, t) => (seen(t) < seen(best) - 0.01 ? t : best));
    this.fallen = { burst: b, at: this.now, until: this.now + b.lands - b.at + 4.2, eye: eye(a), told: false }; this.view.tracer.reset(); this.rig.cut();
  }
  /** Follows a burst balloon down. */
  private mourn(dt: number): boolean {
    const k = this.fallen; if (!k || this.now > k.until) return false; const h = this.morning!.heart(k.burst), tall = innerWidth < innerHeight; if (!k.told && this.now > k.at + k.burst.lands - k.burst.at + 0.5) { k.told = true; this.hud.toast(DOWN.title, DOWN.body, true); }
    const near = Math.min(1, (this.now - k.at) / 6) * 6, dx = h.x - k.eye.x, dz = h.z - k.eye.z, l = Math.hypot(dx, dz) || 1; this.rig.want(k.eye.x + (dx / l) * near, 2.1, k.eye.z + (dz / l) * near, h, tall ? 58 : 48); this.rig.update(dt, 2.2, 5); return true;
  }
  /** Noises off, crashes, and balloons that friends have hit. */
  private skies(): void {
    const m = this.morning; if (!m) return; const now = m.clock(), cam = this.view.camera.position;
    for (const mate of this.party?.mates.values() ?? []) { const b = mate.shown?.ball; if (!b || b.y - this.course.height(b.x, b.z) < 1) continue; const i = m.touching(b, now); if (i === null) continue; const it = m.burst(i, now); this.sound.pop(it); this.falling.push(it); }
    this.falling = this.falling.filter((b) => {
      if (now < b.lands) return true; const p = m.heart(b, now), at = { x: p.x, y: b.ground + 0.4, z: p.z }; if (b.from > 2) { this.sound.crash(at); for (let i = 0; i < 16; i++) { const a = i * 0.393, r = 1 + Math.random() * 2; this.view.debris.puff('dust', { x: at.x + Math.cos(a) * r, y: at.y, z: at.z + Math.sin(a) * r }, Math.cos(a) * 5, 0.8 + Math.random(), Math.sin(a) * 5, 0.9 + Math.random() * 0.8, 0.5, 2.2); } } return false;
    });
    if (now > this.burnt || this.burnt - now > 10) { this.burnt = now + 1.6 + Math.random() * 3.6; if (this.state !== 'inside' && !this.away) { const at = m.burner(cam, 170, Math.random(), now); if (at) this.sound.burner(at); } }
  }
  /** People about on the launch field, who look up at the balloons. */
  private onlookers(dt: number): void {
    const { gallery } = this.others; if (this.live || !gallery.visitors.length) return; const b = this.fallen && this.now < this.fallen.until ? this.morning!.heart(this.fallen.burst) : this.ball.pos; gallery.update(dt, b, !!this.fallen, this.view.camera);
  }

  // ---------------------------------------------------------- the drinks cart

  private readonly drinks: Drinks;
  /** The cart being ordered from, the one offered while a shot is planned, and one the player has waved on. */
  private stall: Stall | null = null; private beside: Stall | null = null; private waved: Stall | null = null; private hello: [Stall, number, string] | null = null;
  /** The friend whose cart this player last hit, and how many times that has happened. */
  private spited: [number, number] | null = null;
  /** The eye on a drinks cart that a ball has just hit. */
  private spat: { stall: Stall; at: number; until: number; eye: Spot } | null = null;
  /** The cart that would serve the player where they are. */
  private get serving(): Stall | null { const e = this.explorer; return this.state === 'walk' ? this.drinks.near(e.at, e.driving ? 6.5 : 4.2) : this.state === 'plan' ? this.drinks.near(this.ball.pos, 60) : null; }
  private get coming(): Coming { const o = this.drinks.own; return o.mode === 'cross' ? 'cross' : this.serving ? 'here' : o.mode === 'coming' || o.mode === 'serving' ? 'coming' : null; }
  private greet(s: Stall): string { if (this.hello?.[0] !== s || this.hello[1] !== s.at.seed) this.hello = [s, s.at.seed, greeting(s.look.name)]; return this.hello[2]; }
  private get canCall(): boolean { return !this.explorer.walkingOnly && !this.mini && !this.finished && !this.coming && this.state !== 'inside'; }
  private callCart(): void {
    this.sound.unlock(); const d = this.drinks; this.waved = null; const ok = d.call(), s = ok ? onTheWay(d.name) : BUSY(d.name); if (ok) this.fare.close(); this.hud.toast(s.title, s.body); this.linger(4);
  }
  /** Whether the driver of this one is out to get the player. */
  private hunted(s: Stall): boolean { return s.at.mode === 'cross' && (s.seat === null ? this.drinks.own.foe === null : s.at.foe === this.party?.link.you); }
  /** Where things stand around the player's own cart. */
  private scenery(): Scene {
    const e = this.explorer, d = this.drinks, o = d.own, you = this.you, cam = this.view.camera, m = cam.matrixWorld.elements, flat = Math.hypot(m[8], m[10]) || 1, walking = this.state === 'walk', over = !walking && this.state !== 'inside', b = this.ball.pos, moving = walking && (e.driving || e.speed > 0.5) && !this.finished && Math.hypot(b.x - e.at.x, b.z - e.at.z) > 8, p = over ? (this.state === 'plan' || this.state === 'swing' || this.state === 'strike' ? b : this.shotStart) : moving ? b : e.at;
    const mates = this.party ? [...this.party.mates.values()].filter((q) => q.shown && !q.shown.inside) : [], close = (q: Spot) => Math.hypot(q.x - o.x, q.z - o.z) < 13; let foe: Scene['foe'] = null;
    if (o.mode === 'cross') {
      if (o.foe === null) { const v = walking && e.driving ? e.velocity : { vx: walking ? Math.sin(e.facing) * e.speed : 0, vz: walking ? Math.cos(e.facing) * e.speed : 0 }; foe = { x: you.x, z: you.z, ...v, fair: !this.mini && !this.hud.modalOpen && (this.state === 'plan' || this.state === 'swing' || walking), down: walking && e.crashing }; }
      else { const s = this.party?.mates.get(o.foe)?.shown; if (s) foe = { x: s.x, z: s.z, vx: Math.sin(s.yaw) * s.speed, vz: Math.cos(s.yaw) * s.speed, fair: !s.inside && s.act !== 'swing', down: s.act === 'fall' || s.act === 'rise' }; }
    }
    return { goal: { x: p.x, z: p.z, aim: over ? this.aim : null }, foe, busy: (this.fare.showing === 'bar' && this.stall?.seat === null) || (walking && !e.crashing && close(e.at)) || mates.some((q) => q.shown!.act === 'foot' && close(q.shown!)), about: [e.cartAt, ...(walking && !e.driving ? [e.at] : [this.golfer.group.position]), ...mates.flatMap((q) => [q.shown!, ...(q.shown!.cart ? [q.shown!.cart] : [])]), ...this.others.field.people.filter((q) => Math.hypot(q.x - o.x, q.z - o.z) < 12)], eye: { x: cam.position.x, z: cam.position.z, fx: -m[8] / flat, fz: -m[10] / flat } };
  }
  /** Moves the drinks carts on, offers what they sell and finds out whether an angry driver has caught up. */
  private attend(dt: number): void {
    const d = this.drinks, e = this.explorer; if (this.mini) { if (d.own.here) d.clear(); this.beside = null; }
    d.update(dt * (this.state === 'flight' && this.fast ? 4 : 1), this.scenery(), this.you, this.party?.vans ?? null); d.seenFrom(this.view.camera);
    if (this.stall && this.fare.showing === 'bar' && !this.stall.open) this.fare.close();
    const s = this.state === 'plan' && !this.fare.showing && !this.hud.modalOpen && !this.mini && !this.rush ? this.serving : null, now = s && s !== this.waved ? s : null; if (this.waved && !this.waved.open) this.waved = null;
    if (now) this.hud.ahead({ title: 'Drinks cart', body: this.greet(now), hold: 'No thanks', ask: 'Order' }); else if (this.beside) this.hud.ahead(null); this.beside = now;
    if (this.hud.modalOpen || this.mini || !(this.state === 'plan' || this.state === 'swing' || (this.state === 'walk' && !e.crashing))) return;
    const mad = d.all.find((c) => this.hunted(c) && c.at.speed > 0.8); if (!mad) { if (!d.all.some((c) => this.hunted(c))) this.warned = false; } else if (!this.warned) { this.warned = true; const w = CHARGE(mad.look.name); this.hud.toast(w.title, w.body); this.linger(4); }
    for (const c of d.all) {
      if (!this.hunted(c) || c.at.speed < 2.2) continue; const riding = this.state === 'walk' && e.driving, at = this.you, vx = Math.sin(c.at.yaw) * c.at.speed, vz = Math.cos(c.at.yaw) * c.at.speed; if (!c.covers(at, riding ? 0.95 : 0.3)) continue;
      if (c.seat === null) d.own.met(); if (this.now < this.spared) continue; this.spared = this.now + 3; const said = GOT(c.look.name);
      if (riding) { const v = e.velocity, hard = Math.max(3, Math.hypot(vx - v.vx, vz - v.vz)); this.sound.crunch(hard, e.cartAt, 'wall', hard > 7); this.blame = said; e.rammed(hard, vx / c.at.speed, vz / c.at.speed); } else this.floor('run', vx, vz, c.at.speed, said);
      return;
    }
  }
  /** Until when an angry driver cannot hurt the player again. */
  private spared = 0; private warned = false;
  /** The player has hit a drinks cart or its driver, with a ball, a club or their own cart. */
  private spite(s: Stall, person: boolean, speed: number, cart: boolean): void {
    const { look } = s, at = s.face, fresh = s.sore > 1.2 || !look.woman; if (cart && s.sore < 1.2) return; s.sore = 0; if (person) { this.sound.smack(speed, at); if (look.woman) this.sound.ow(at, 1.3); } else if (!cart) this.sound.cage(Math.max(9, speed), at);
    if (s.seat !== null) this.spited = [s.seat, (this.spited?.[1] ?? (Date.now() % 1e6)) + 1]; else this.drinks.own.hit(null); if (this.fare.showing === 'bar') this.fare.close(); if (!fresh) return;
    const said = (look.woman ? RILED : SERENE)(look.name, person); this.hud.toast(said.title, said.body, this.state !== 'walk'); if (this.state === 'walk') this.toastUntil = this.now + 4;
    if (this.state === 'flight' && !this.floored && !this.smack) { const from = this.shotStart, dx = from.x - at.x, dz = from.z - at.z, l = Math.hypot(dx, dz) || 1, a = 0.5; this.spat = { stall: s, at: this.now, until: this.now + (look.woman ? 5.2 : 3.6), eye: { x: (dx * Math.cos(a) - dz * Math.sin(a)) / l, z: (dx * Math.sin(a) + dz * Math.cos(a)) / l } }; this.view.tracer.reset(); this.rig.cut(); }
  }
  /** Watches how the driver takes it. */
  private gape(dt: number): boolean {
    const k = this.spat; if (!k || this.now > k.until) { this.spat = null; return false; } const f = k.stall.face, a = (this.now - k.at) * 0.03, dx = k.eye.x * Math.cos(a) - k.eye.z * Math.sin(a), dz = k.eye.x * Math.sin(a) + k.eye.z * Math.cos(a);
    this.rig.want(f.x + dx * 6.4, 1.7, f.z + dz * 6.4, f, 42); this.rig.update(dt, 2.2, 5); return true;
  }
  /** Looks over at the drinks cart while something is being ordered from it. */
  private browse(dt: number): boolean {
    const s = this.stall; if (!s || this.fare.showing !== 'bar') return false; const f = s.face, c = s.at, mx = (f.x * 2 + c.x) / 3, mz = (f.z * 2 + c.z) / 3, b = this.ball.pos, a = Math.atan2(b.x - mx, b.z - mz) + 0.25, aside = innerWidth > 640 ? 1.05 : 0;
    this.rig.want(mx + Math.sin(a) * 4.6, 1.65, mz + Math.cos(a) * 4.6, { x: mx + Math.cos(a) * aside, y: f.y + (aside ? -0.05 : 0.3), z: mz - Math.sin(a) * aside }, 44); this.rig.update(dt, 4, 6); return true;
  }
  private cartSays(t: Told): void {
    const n = this.drinks.name, o = this.drinks.own, mine = o.foe === null, say = (s: { title: string; body: string }, seconds: number) => { if (this.hud.modalOpen || this.state === 'inside' || this.state === 'flight' || this.state === 'rest' || this.state === 'swing' || this.state === 'strike') return; this.hud.toast(s.title, s.body); this.linger(seconds); };
    switch (t) {
      case 'came': this.sound.honk(o); if (this.state === 'walk' && !this.atBar) say(HERE, 4); break;
      case 'lost': say(NOBODY, 4); break;
      case 'honk': this.sound.honk(o); break;
      case 'rant': this.sound.shout(2, o, 1.3); break;
      case 'charge': this.sound.honk(o); break;
      case 'over': if (mine && !this.explorer.crashing) say(SPILT(n), 3.5); break;
    }
  }

  // ---------------------------------------------------------- the homeowner

  /** The car of somebody whose yard has had enough balls in it, on the courses that have one. */
  private driveway: Driveway | null = null; private trodden = false; private readonly provoked = new WeakSet<Round>(); private peek = 0;
  /** Whether the hole and the round are ones in which the homeowner can lose their temper: alone, and once. */
  private get touchy(): boolean { const r = this.round; return !!this.driveway && !!r && !this.party && !this.live && !this.practice && !this.mini && this.course.hole.number === this.driveway.car.yard.hole && !this.provoked.has(r); }
  /** A ball has touched the ground, or a roof, here. */
  private touchDown(p: Spot): void { if (this.touchy && trespass(this.driveway!.car.yard, p.x, p.z)) this.trodden = true; }
  /** The shot is over. If it came down in the wrong yard, it is not over. */
  private provoke(): void {
    this.touchDown(this.ball.pos); if (!this.trodden) return; this.trodden = false; if (!this.touchy) return; const { car } = this.driveway!; this.provoked.add(this.round!); car.anger();
    const s = IRATE(); this.sound.shout(2, car, 1); this.hud.toast(s.title, s.body, true); this.restAt = this.peek = this.now + 5; this.view.tracer.reset(); this.rig.cut();
  }
  /** Watches the car come through the garden. */
  private gawk(dt: number): boolean {
    if (this.now > this.peek || !this.driveway) return false; const { car } = this.driveway, [x, z] = car.yard.eye, tall = innerWidth < innerHeight, near = Math.hypot(car.x - x, car.z - z); if (car.mode === 'out') this.restAt = this.peek = Math.max(this.peek, this.now + 1.4);
    this.rig.want(x, 1.9, z, { x: car.x, y: this.course.height(car.x, car.z) + 0.9, z: car.z }, Math.min(tall ? 56 : 44, Math.max(tall ? 26 : 17, 560 / Math.max(8, near)))); this.rig.update(dt, 3, 9); return true;
  }
  private carSays(t: CarTold, at: Spot): void {
    const say = (s: { title: string; body: string }, seconds: number) => { if (this.hud.modalOpen || this.state === 'inside' || this.state === 'flight' || this.state === 'swing' || this.state === 'strike') return; this.hud.toast(s.title, s.body, this.state === 'rest'); if (this.state !== 'rest') this.linger(seconds); };
    switch (t) {
      case 'fence': { this.sound.splinter(at); this.driveway!.breach(this.view.scene, at); const y = this.course.height(at.x, at.z) + 0.6; for (let i = 0; i < 6; i++) { const a = i * 1.05; this.view.debris.spray('soil', { x: at.x, y, z: at.z }, Math.cos(a), Math.sin(a), 9, 5, 3.4, 2, 0.05); } this.view.debris.puff('dust', { x: at.x, y, z: at.z }, 2, 1, 0, 0.5, 0.4, 1.4); break; }
      case 'start': case 'honk': this.sound.blare(at); break;
      case 'charge': say(LOOSE(), 4); break;
      case 'home': break;
    }
  }
  /** Moves the homeowner's car on, and finds out whether it has caught up with the player. */
  private neighbourly(dt: number): void {
    const w = this.driveway; if (!w) return; const { car } = w, e = this.explorer, walking = this.state === 'walk', you = this.you;
    if (car.mode !== 'parked' && (this.party || this.live || this.practice || this.mini || !this.round || this.course.hole.number !== car.yard.hole)) { car.park(); this.peek = 0; }
    const v = walking && e.driving ? e.velocity : { vx: walking ? Math.sin(e.facing) * e.speed : 0, vz: walking ? Math.cos(e.facing) * e.speed : 0 }, fair = !this.hud.modalOpen && !e.crashing && (walking || this.state === 'plan' || this.state === 'swing');
    car.update(dt * (this.state === 'flight' && this.fast ? 4 : 1), { x: you.x, z: you.z, ...v, fair }); w.show(dt, this.view.camera.position); if (car.mode === 'parked') return;
    if (car.speed && !this.hud.modalOpen) this.sound.motorcar(car.speed, car);
    if (car.mode !== 'chase' || !fair || car.speed < 3) return; const riding = walking && e.driving; if (!car.covers(you, riding ? 0.95 : 0.3 + car.speed * 0.02)) return;
    const ux = Math.sin(car.yaw), uz = Math.cos(car.yaw), said = RAN(), speed = car.speed; car.met(riding); this.sound.blare(car);
    if (riding) { const hard = Math.max(9, Math.hypot(ux * speed - v.vx, uz * speed - v.vz)); this.sound.crunch(hard, e.cartAt, 'wall', true); this.blame = said; e.rammed(hard, ux, uz, CAR); } else { this.floor('run', ux * speed, uz * speed, speed, said, CAR); e.fend((q, r) => car.shove(q, r)); }
  }

  /** Until when the traffic goes round the player: while they read something, and for a moment after. */
  private mercyUntil = 0; private hooted: { v: Vehicle; at: number } | null = null; private smashed = 0;
  /** Moves the traffic on, and finds out whether any of it has met the player or the cart. */
  private motoring(): void {
    const roads = this.course.roads; if (!roads) return; const t = roads.traffic, e = this.explorer, walking = this.state === 'walk', you = this.you, quiet = this.state === 'inside' || this.state === 'done' || this.state === 'tv';
    t.closed = !!this.live || !!this.mini;
    // Drivers go round somebody who is lining up a shot, reading, or lying in the road. Once the swing starts, only those who had already seen the player still do.
    const busy = this.hud.modalOpen || !(walking || this.state === 'swing') || e.crashing; if (busy) this.mercyUntil = this.now + (this.state === 'plan' ? 0 : 2.5); const spared = this.now < this.mercyUntil;
    t.care = !quiet && (busy || spared) && !(walking && e.driving) ? { x: you.x, y: you.y, z: you.z } : null; t.update();
    if (quiet) return; const riding = walking && e.driving, { closest, far, coming } = t.near(you.x, you.z, 2.8), on = roads.at(you.x, you.y, you.z, 0.3);
    if (closest && far < 70 && !this.hud.modalOpen && !(this.driveway && this.driveway.car.speed)) this.sound.motorcar(Math.min(17, closest.speed * (closest.kind === 'truck' ? 0.6 : 0.8)), closest);
    if (coming && on && !e.crashing && !this.hud.modalOpen && !(this.hooted?.v === coming && this.now < this.hooted.at + 6)) { this.hooted = { v: coming, at: this.now }; this.sound.blare(coming); }
    // A cart left standing on the road.
    if (!riding && !e.crashing && !e.walkingOnly && e.cartState === 'fine' && this.now > this.smashed) { const c = e.cartAt, hit = t.hits({ x: c.x, y: this.course.stand(c.x, c.z, you.y + 1), z: c.z }, 0.75); if (hit) { this.smashed = this.now + 3; this.sound.crunch(Math.max(9, hit.v.speed), c, 'wall', true); e.rammed(Math.max(9, hit.v.speed), hit.v.ux, hit.v.uz, ROAD[hit.v.kind], false); } }
    if (spared || busy || this.now < this.safe) return; const hit = t.hits(you, riding ? 0.85 : 0.3); if (!hit) return;
    const { v, clip } = hit, said = `${CAPITAL(ROAD[v.kind])} did not stop.`, v0 = riding ? e.velocity : { vx: 0, vz: 0 }, hard = Math.hypot(v.ux * v.speed - v0.vx, v.uz * v.speed - v0.vz);
    if (riding) { if (this.now < this.smashed) return; this.smashed = this.now + 1.2; this.sound.crunch(Math.max(4, hard), e.cartAt, 'wall', true); this.blame = said; e.rammed(hard, v.ux, v.uz, ROAD[v.kind], false); return; }
    // Caught by the mirror, or by the front of it. Either way the body goes out to the side and not under the wheels.
    const side = Math.sign((you.x - v.x) * v.uz - (you.z - v.z) * v.ux) || 1, k = clip ? 0.42 : 1, speed = v.speed * k; this.floor('run', v.ux * speed + v.uz * side * speed * 0.35, v.uz * speed - v.ux * side * speed * 0.35, speed, said, ROAD[v.kind], false); e.fend((q, r) => t.shove(v, q, r));
  }
  /** Bounces the ball off whatever is passing. True when it hit something. */
  private bodywork(): boolean {
    const b = this.ball, t = this.course.roads?.traffic; if (!t || !b.moving) return false; const hit = t.strike(b.pos); if (!hit) return false;
    const { v, n, deep } = hit, vx = v.ux * v.speed, vz = v.uz * v.speed; b.vel.x -= vx; b.vel.z -= vz; const speed = Math.hypot(b.vel.x, b.vel.y, b.vel.z); b.ricochet(n, deep + 0.02, 0.4);
    // Only the front carries it along; the sides and the roof slide by.
    const share = Math.abs(n.x * v.ux + n.z * v.uz) > 0.5 ? 1 : 0.15; b.vel.x += vx * share; b.vel.z += vz * share; this.sound.cage(Math.min(45, speed), b.pos); if (this.hooted?.v !== v) { this.hooted = { v, at: this.now }; this.sound.honk(v); } return true;
  }

  private hear(): void {
    for (const [n, at, c] of this.unheard.splice(0)) switch (n) {
      case 'clang': this.sound.cage(this.ball.speed, at); break; case 'boom': this.sound.explode(at); break; case 'honk': this.sound.honk(at); break; case 'land': this.sound.scrap(at); break;
      case 'shout': this.sound.shout(c.blown !== null ? 2 : mood(c.hits), at, c === this.collectors.list[0] ? 1 : 0.9); break;
    }
  }

  // ---------------------------------------------------------- other golfers

  private gathered: 'practice' | 'course' = 'course';
  /** Fills the course around the hole in play, or only the practice ground, unless the player would rather be alone. `keep` leaves whoever is practising where they are. */
  private gather(keep = false): void {
    if (this.party) return; this.gathered = this.practice ? 'practice' : 'course'; this.rush = null; this.hud.ahead(null); this.floored = null;
    if (this.options.others === 'off' || this.live) this.others.clear(); else this.others.populate(this.practice || this.mini ? null : this.course.hole.number, keep);
  }
  /** When, if at all, the heckler turns up in each round. */
  private readonly visits = new WeakMap<Round, ReturnType<typeof visit>>();
  /** Brings him out once the player is on a tee that is his, and sends him home when they move on past the last of them. */
  private haunting(): void {
    const r = this.round, { field } = this.others; if (!r || this.practice || this.mini || this.live || this.options.others === 'off' || !HAUNTS.has(this.course.data.id)) return;
    const holes = holesOf(this.course.holes, r.part); let v = this.visits.get(r); if (v === undefined) { v = visit(holes.length); this.visits.set(r, v); }
    const at = v ? holes.indexOf(this.course.hole) - v.from : -1;
    if (!v || at < 0 || at >= v.holes) field.dismiss(); else if (!field.haunted && this.state === 'plan') this.heckle();
  }
  private heckle(): void { this.others.field.heckle(this.ball.pos, this.course.hole.heading(this.ball.pos)); }
  private get you(): You {
    const e = this.explorer, walking = this.state === 'walk' || this.state === 'dead' || this.state === 'inside', b = this.ball.pos, play = this.state === 'plan' || this.state === 'swing' || this.state === 'strike', at = walking ? e.at : play ? this.golfer.group.position : this.shotStart;
    return { x: at.x, y: at.y, z: at.z, hole: this.practice || this.mini ? null : this.course.hole.number, open: !this.mini && !this.rush && !this.hud.modalOpen && (this.state === 'plan' || (this.state === 'walk' && !e.crashing)), aiming: play && !this.mini ? { x: b.x, z: b.z, aim: this.aim } : null, cart: walking && e.driving && this.state !== 'inside' ? { x: e.at.x, z: e.at.z, ...e.velocity } : null };
  }
  /** Moves everyone else on, and says what comes of it. */
  private company(dt: number): void {
    const o = this.others; if (!this.party) this.haunting(); if (!o.out) { if (!this.beside) this.hud.ahead(null); return; }
    if (this.party) { if (this.state !== 'inside') o.update(dt, this.you, this.view.camera); return; }
    const you = this.you, quick = this.state === 'flight' && this.fast ? 4 : 1; this.lookout -= dt;
    if (this.state === 'inside') { o.field.update(dt, you); return; }
    if (this.rush) { this.rush.t += dt; for (let k = 0; k < 5; k++) o.field.update(dt * 5, you); o.update(0, you, this.view.camera); for (const g of o.field.groups) g.held = 0; } else for (let k = 0; k < quick; k++) { if (k < quick - 1) o.field.update(dt, you); else o.update(dt, you, this.view.camera); }
    const ran = o.field.ran; if (ran) { o.field.ran = null; const s = ran.group.phase === 'heckle' ? SAYS(ran.look.name, 'club') : words.RAN(ran.look.name); this.sound.crunch(5, { x: ran.x, z: ran.z }, 'ground', false); this.hud.toast(s.title, s.body); this.toastUntil = this.now + 4; }
    if (this.lookout > 0) return; this.lookout = 0.4; this.lookAhead();
  }
  private lookout = 0;
  /** Set while time runs quickly until the way is clear. */
  private rush: { t: number } | null = null;
  /** The group in the way of the shot being planned. */
  private inFront(): Group | null { return this.state !== 'plan' || this.putting || this.practice || this.mini ? null : this.others.field.ahead(this.ball.pos, this.course.hole.number, this.aim, this.shotLength() * 1.12); }
  private lookAhead(): void {
    const g = this.inFront();
    if (this.rush) { if (!g) { this.rush = null; this.hud.toast(words.CLEAR.title, words.CLEAR.body); this.restAt = this.now + 2.2; } else if (this.rush.t > 14) { this.rush = null; this.hud.toast('They are taking their time', 'You could ask to play through.'); this.restAt = this.now + 3; } }
    if (this.beside) return; if (!g || this.hud.modalOpen || this.fare.showing) { this.hud.ahead(null); return; }
    const n = g.people.length, d = Math.min(...g.people.map((p) => Math.hypot(p.x - this.ball.pos.x, p.z - this.ball.pos.z)));
    this.hud.ahead({ title: this.rush ? 'Waiting for the group ahead' : 'Group in range', body: `${n === 1 ? 'One golfer' : `${n} golfers`}, ${Math.round(d / YARD)} yards away`, hold: this.rush ? 'Stop waiting' : 'Wait', ask: this.rush ? '' : 'Ask to play through' });
  }
  private askThrough(): void {
    if (this.beside && this.drinks.bar) { this.sound.unlock(); this.order(this.drinks.bar); return; }
    const g = this.inFront(); if (!g) { this.hud.ahead(null); return; } this.sound.unlock(); const said = this.others.field.ask(g), who = g.people[0].look, s = (said === 'yes' ? words.YES : said === 'no' ? words.NO : words.AGAIN)(who.name);
    if (said === 'yes') this.sound.thanks(this.ball.pos, who.woman); else if (said === 'no') this.sound.shout(0, g.people[0], who.woman ? 1.25 : 1);
    this.hud.toast(s.title, s.body); this.restAt = this.now + 4; this.lookAhead();
  }
  private holdOn(): void { if (this.beside) { this.waved = this.beside; this.beside = null; this.hud.ahead(null); return; } this.rush = this.rush ? null : { t: 0 }; this.lookAhead(); }
  /** Everyone else gets on with it while the player skips a walk. */
  private pass(seconds: number): void { const o = this.others; if (!o.out) return; const you = { ...this.you, open: false, aiming: null, cart: null }; this.quiet = true; for (let t = 0; t < Math.min(150, seconds); t += 0.2) o.field.update(0.2, you); this.quiet = false; }
  private quiet = false;

  /** Somebody the ball has knocked down, while the eye is on them. */
  private floored: { who: Person; at: number; until: number; eye: Spot } | null = null;
  /** Runs `move` and finds out who the ball met on the way. */
  private among(move: () => void): void {
    const b = this.ball, was = { ...b.pos }, { field } = this.others; move(); if (this.live) this.jostled(was); if (!this.others.out || this.mini || b.mode === 'holed') return;
    const hit = field.meet(was, b.pos, b.vel);
    if (hit && this.party) { this.found(hit); return; }
    if (field.close && !this.floored) { const s = words.CLOSE(field.close.look.name); field.close = null; if (!hit) { this.hud.toast(s.title, s.body, true); } }
    if (!hit) return; const v = Math.hypot(b.vel.x, b.vel.z) || 1, n = { x: -b.vel.x / v, y: 0.15, z: -b.vel.z / v }, { who } = hit, s = who.group.phase === 'heckle' ? SAYS(who.look.name, 'ball') : (hit.hard ? words.HIT : words.BONK)(who.look.name);
    b.pos.x = hit.x + n.x * 0.05; b.pos.y = hit.y; b.pos.z = hit.z + n.z * 0.05; b.ricochet(n, 0.02, 0.12); this.sound.smack(hit.speed, { x: hit.x, z: hit.z });
    if (this.floored) return; this.hud.toast(s.title, s.body, true); if (!hit.hard) return;
    // From the player's side, with nobody else in the way.
    const from = this.shotStart, to = Math.atan2(from.x - who.x, from.z - who.z), clear = (t: number) => Math.min(3, ...this.others.field.people.filter((p) => p !== who).map((p) => { const dx = p.x - who.x, dz = p.z - who.z, on = dx * Math.sin(t) + dz * Math.cos(t); return on < 0.3 || on > 7 ? 3 : Math.abs(dx * Math.cos(t) - dz * Math.sin(t)); }));
    const a = [0.55, -0.55, 1.1, -1.1, 1.7, -1.7, 2.4, -2.4, Math.PI].map((t) => to + t).reduce((best, t) => (clear(t) > clear(best) + 0.4 ? t : best)); this.others.star = who; this.floored = { who, at: this.now, until: this.now + 6.4, eye: { x: Math.sin(a), z: Math.cos(a) } }; this.view.tracer.reset(); this.rig.cut();
  }
  /** Finds out whether the ball has met one of the crowd. */
  private jostled(was: { x: number; y: number; z: number }): void {
    const b = this.ball, f = b.mode === 'holed' ? null : this.show!.meet(was, b.pos); if (!f) return; const v = Math.hypot(b.vel.x, b.vel.z), speed = Math.hypot(v, b.vel.y); if (speed < 1.5) return;
    const hard = speed > 13 && f.how === 'stands', name = this.show!.nameOf(f), s = (hard ? words.HIT : words.BONK)(name), n = { x: -b.vel.x / (v || 1), y: 0.2, z: -b.vel.z / (v || 1) }; if (hard) this.show!.knock(f, b.vel.x, b.vel.z); else this.show!.air.stir('hit', 2);
    b.pos.x = f.x + n.x * 0.33; b.pos.z = f.z + n.z * 0.33; b.ricochet(n, 0.02, 0.14); this.sound.smack(speed, { x: f.x, z: f.z }); if (speed > 8) this.sound.ow({ x: f.x, z: f.z }, 0.96); this.hud.toast(s.title, s.body, true);
  }
  /** Stays with whoever is on the ground until they have said their piece. */
  private gloat(dt: number): boolean {
    const k = this.floored; if (!k || this.now > k.until) { if (k) { this.others.star = null; } return false; }
    const p = k.who, up = p.over && (p.over.what === 'fall' || p.over.what === 'lie') ? 0.55 : 1.25, a = (this.now - k.at) * 0.04, dx = k.eye.x * Math.cos(a) - k.eye.z * Math.sin(a), dz = k.eye.x * Math.sin(a) + k.eye.z * Math.cos(a);
    this.rig.want(p.x + dx * 5.4, 1.65, p.z + dz * 5.4, { x: p.x - k.eye.x * 0.4, y: p.y + up, z: p.z - k.eye.z * 0.4 }, 42); this.rig.update(dt, 2.2, 4); return true;
  }
  /** What the other golfers do that the player should hear about. */
  private news(n: News): void {
    if (this.quiet || this.away || this.mini || this.state === 'inside') return; const s = this.sound;
    if (n.kind === 'cup') { if (!this.rush) s.cup(n.at); return; } if (n.kind === 'land') { if (!this.rush) s.bounce(9, this.course.surface(n.at.x, n.at.z), n.at); return; }
    const p: Person = n.by, voice = p.look.woman ? 1.3 : 0.92 + (p.who % 4) * 0.05;
    switch (n.kind) {
      case 'swing': if (this.rush) break; if (n.stroke === 'putt') s.putt(2, p); else s.strike(STROKES[n.stroke].id, n.stroke === 'chip' ? 0.35 : 0.95, 'fairway', 0.8, p); break;
      case 'ow': s.ow(p, voice); break;
      case 'hey': s.shout(p.group.mood < 0.35 ? 1 : 0, p, voice); break;
      case 'fore': { s.fore(p, voice); const w = words.FORE(p.group.mood < 0.35); this.hud.toast(w.title, w.body); if (this.state === 'walk') this.toastUntil = this.now + 4.5; else this.restAt = this.now + 4.5; break; }
      case 'struck': this.takeOne(n); break;
      case 'yell': {
        // Never over the swing, a result or anything else still being read.
        if (this.hud.modalOpen || this.rush || this.state === 'swing' || this.state === 'strike' || this.state === 'rest' || this.state === 'dead' || this.now < Math.max(this.restAt, this.toastUntil)) break;
        const w = SAYS(p.look.name, n.cue); s.shout(2, p, 1.12); this.hud.toast(w.title, w.body); this.linger(4); break;
      }
    }
  }
  /** A ball has found the player. In the cart it is only noisy. */
  private takeOne(n: Extract<News, { kind: 'struck' }>): void {
    const e = this.explorer, who = n.by.look.name; if (this.state === 'walk' && e.driving) { this.sound.cage(n.speed, e.at); const w = words.ROOF(who); this.hud.toast(w.title, w.body); this.toastUntil = this.now + 3; return; }
    this.floor('ball', n.vx, n.vz, n.speed, words.STRUCK(who));
  }
  /** Knocks the player down with a ball, a cart or a club. */
  private floor(kind: 'ball' | 'run' | 'club', vx: number, vz: number, speed: number, blame: string, by?: string, mercy = true): void {
    const e = this.explorer; if (this.state === 'plan' || this.state === 'swing') { this.pad.stop(); this.startWalk(); } if (this.state !== 'walk' || e.crashing) return; this.fare.close();
    if (kind !== 'run') this.sound.smack(speed, e.at); else this.sound.crunch(5, e.at, 'ground', false); this.sound.ow(e.at, 0.97); this.felt = this.hurts; this.blame = blame; this.armed = true;
    e.struck(vx, vz, severity(kind, speed) * (kind === 'run' ? 1 : kind === 'club' ? 0.6 + 1.3 * Math.random() ** 1.5 : 0.45 + 1.4 * Math.random() ** 1.6), kind, by, mercy);
  }
  /** What already hurt before the ball arrived, and whose it was. */
  private felt: readonly Injury[] = []; private blame = '';

  /** The prints a golfer leaves by standing in sand to play. */
  private footing(): void {
    if (this.lie.surface !== 'sand' && this.lie.surface !== 'waste') return;
    const c = this.decision.club, s = this.golfer.stance(this.gripped, c.loft, this.shotStart, this.decision.aim, this.short), yaw = Math.PI / 2 - this.aim + Math.PI / 2;
    for (const side of [1, -1]) this.scars.step({ x: s.x + Math.sin(yaw) * side * 0.21, z: s.z + Math.cos(yaw) * side * 0.21 }, s.yaw, 0, this.lie.surface, true);
  }
  /** Distance left the way the hole is played: straight at the pin once that is on, round the corner before. */
  private playing(p: Spot): number { const c = this.course, d = Math.hypot(c.pin.x - p.x, c.pin.z - p.z); return d < 230 ? d : Math.max(d, c.hole.left(p)); }

  private onBallEvent(e: BallEvent): void {
    const at = { x: this.ball.pos.x, z: this.ball.pos.z };
    switch (e.kind) {
      case 'bounce': this.touchDown(at); this.sound.bounce(e.speed, e.surface, at); this.scars.bounce(this.ball.pos, this.ball.vel, e.speed, e.surface); break;
      case 'tree': if (e.part === 'trunk') this.sound.trunk(at); else this.sound.leaves(at); break;
      case 'wall': if (this.mini) this.sound.kerb(e.speed, at); else this.sound.trunk(at); break;
      case 'grass': this.sound.brush(e.speed, at); break;
      case 'pin': this.sound.pin(at); break;
      case 'lip': if (e.speed > 0.3) this.sound.pin(at); break;
      case 'splash': this.sound.splash(at); this.view.water.splash(this.ball.pos.x, this.ball.pos.z, this.view.time); break;
      case 'holed': this.sound.cup(at); break;
    }
  }

  private finishShot(): void {
    const b = this.ball, s = this.shotStart, from = SURFACE_NAMES[s.surface], club = this.decision.club.name;
    this.state = 'rest'; this.restAt = this.now + 2.6;
    if (this.mini) { this.afterPutt(); return; }
    if (this.practice) { this.practised(); return; }
    const log = (result: string) => { this.records.push({ club, from, result }); };
    if (b.mode === 'holed') {
      log('holed'); this.hud.toast(scoreName(this.taken, this.course.hole.par), this.comment); this.arena({ holed: true, lost: false, onGreen: true, left: 0, over: this.taken - this.course.hole.par }); if (this.live) this.restAt += this.live.react({ kind: 'holed', gained: s.expected - 1, left: 0, over: this.taken - this.course.hole.par, on: 'green' }, this.taken, this.now); return;
    }
    if (b.mode === 'water' || b.mode === 'ob') {
      this.strokes++;
      log(b.mode === 'water' ? 'water' : 'out of bounds');
      this.hud.toast(b.mode === 'water' ? 'In the water' : 'Out of bounds', this.comment); this.arena({ holed: false, lost: true, onGreen: false, left: 0, over: 0 }); this.live?.react({ kind: 'lost', gained: -1, left: this.distance, over: 0, on: '' }, this.taken, this.now); return;
    }
    const arena = !!this.course.coliseum?.holds(b.pos), stand = arena || !!this.live?.stands(b.pos), road = this.trafficked(), free = stand || (!road && b.resting === 'path'), to = arena ? this.outOfStands() : free ? this.relief() : b.pos, surface = free ? this.course.surface(to.x, to.z) : b.resting, left = Math.hypot(this.course.pin.x - to.x, this.course.pin.z - to.z);
    if (free) b.place(to.x, to.z);
    this.lie = free ? { ...judgeLie(surface, 0, () => 0.6, this.cond.deepRough), label: 'Free drop' } : road ? { ...judgeLie(surface, b.lastImpact, this.random, this.cond.deepRough), label: road.on ? 'On the road' : 'Beside the road' } : this.scars.spoil(local(this.course, judgeLie(surface, b.lastImpact, this.random, this.cond.deepRough), to), to);
    log(SURFACE_NAMES[surface]);
    // Only for the gallery: how much better or worse the ball finished than an ordinary shot from there would have.
    const gained = s.expected - expectedStrokes(surface, this.playing(b.pos)) - 1;
    const away = surface === 'green' || left < 15 ? `${(left / FOOT).toFixed(left < 3 ? 1 : 0)} feet` : `${Math.round(left / YARD)} yards`;
    this.live?.react({ kind: 'shot', gained, left, over: 0, on: surface }, this.taken, this.now);
    this.arena({ holed: false, lost: false, onGreen: !free && surface === 'green', left, over: 0 });
    const title = road ? `${road.on ? 'On' : 'Beside'} ${road.name}, ${away} left` : free ? `Free drop ${stand ? 'from the grandstand' : 'off the path'}, ${away} left` : surface === 'green' ? `${away} left` : `${this.lie.label}, ${away} left`;
    if (this.smack && this.now < this.smack.until) { this.restAt = this.smack.until; return; }
    if (this.fallen && this.now < this.fallen.until) return;
    if (this.floored && this.now < this.floored.until) { this.restAt = this.floored.until; return; }
    this.hud.toast(title, this.comment);
  }

  /** Whether the hole in play is the one with a stadium round it. */
  private get inArena(): boolean { const a = this.course.coliseum; return !!a && !this.practice && !this.mini && this.course.hole.number === a.hole; }

  /** The stadium's opinion of the shot just played. */
  private arena(v: Omit<Verdict, 'tee'>): void {
    this.course.onShot?.(v);
    if (!this.inArena) return; const mood = this.course.coliseum!.react({ ...v, tee: this.shotStart.surface === 'tee' }, performance.now() / 1000); if (!mood) return;
    if (mood.kind === 'boo') this.sound.boo(mood.size); else this.sound.applause(1, mood.size);
  }

  /** Free relief from the stands: the nearest clear ground that is no closer to the hole. */
  private outOfStands(): Spot {
    const c = this.course, b = this.ball.pos, pin = c.pin, limit = Math.hypot(b.x - pin.x, b.z - pin.z);
    for (let r = 0.6; r < 40; r += 0.4) for (let a = 0; a < 32; a++) {
      const x = b.x + Math.cos((a / 32) * 2 * Math.PI) * r, z = b.z + Math.sin((a / 32) * 2 * Math.PI) * r;
      if (!c.coliseum!.holds({ x, z }, 1.6) && Math.hypot(x - pin.x, z - pin.z) >= limit - 0.05 && !['sand', 'water', 'green'].includes(c.surface(x, z)) && !c.outOfBounds(x, z)) return { x, z };
    }
    return this.shotStart;
  }

  private practised(): void {
    const p = this.practice!, b = this.ball, lost = b.mode === 'water' || b.mode === 'ob' || this.course.astray(b.pos);
    if (this.smack) { p.smacked(this.smack.boom); this.fresh = false; this.restAt = Math.max(this.now + 0.4, this.smack.until); return; }
    if (this.fallen) { p.popped(); this.fresh = false; this.restAt = Math.max(this.now + 0.4, this.fallen.until); return; }
    if (this.floored) { this.fresh = false; this.restAt = Math.max(this.now + 0.4, this.floored.until); return; }
    const said = p.finish({ club: this.decision.club.name, from: this.shotStart, carry: this.landing, end: b.pos, aim: this.decision.aim, holed: b.mode === 'holed', lost });
    if (!lost && b.mode !== 'holed' && p.kind === 'range') this.view.practice.leave(b.pos);
    this.fresh = said.fresh; this.hud.toast(said.title, `${said.body} ${b.mode === 'holed' ? '' : this.comment}`.trim());
  }

  /** After the pause at the end of a shot. */
  private moveOn(): void {
    if (this.practice) { this.fare.state = { ...this.fare.state, empty: this.fare.state.empty + 0.05 }; this.feel(); this.nextBall(); return; }
    this.hud.hideToast(); this.live?.hand(); this.hud.flight(null);
    if (this.mini) { if (this.mini.scores.length > this.mini.at) this.afterCarpet(); else { this.dropBall(this.again ?? this.ball.pos); this.again = null; this.goToBall(); } return; }
    const mode = this.ball.mode;
    if (mode === 'holed') { this.showScore(); return; }
    if (mode === 'water' || mode === 'ob') { this.showPenalty(mode); return; }
    if (this.trafficked()) { this.showRoad(); return; }
    if ((this.lie.surface === 'prairie' && this.lie.quality === 'buried') || (this.lie.surface === 'rock' && this.course.shore)) { this.showUnplayable(); return; }
    this.goToBall();
  }
  private goToBall(): void {
    const s = this.shotStart, far = Math.hypot(this.ball.pos.x - s.x, this.ball.pos.z - s.z);
    if (this.between === 'walk' && far > 7) this.startWalk(true);
    else { this.pass(far / 3.5); this.startPlan(true); this.explorer.tidy(this.ball.pos, this.aim, 45); if (far > 7) this.golfer.cut(); this.rig.cut(); }
  }

  /** The nearest spot off the cart path that is no closer to the hole. */
  private relief(): Spot {
    const c = this.course, b = this.ball.pos, pin = c.pin, limit = Math.hypot(b.x - pin.x, b.z - pin.z);
    for (let r = 0.6; r < 32; r += 0.3) for (let a = 0; a < 24; a++) {
      const x = b.x + Math.cos((a / 24) * 2 * Math.PI) * r, z = b.z + Math.sin((a / 24) * 2 * Math.PI) * r;
      if (c.fields.path.bilinear(x, z) < -0.4 && Math.hypot(x - pin.x, z - pin.z) >= limit - 0.05 && !['sand', 'water', 'green'].includes(c.surface(x, z)) && !c.outOfBounds(x, z) && !c.structures.near(x, z)) return { x, z };
    }
    return b;
  }
  /** Dry ground near where the ball crossed into the hazard, no closer to the hole. */
  private dropSpot(): Spot {
    const c = this.course, dry = this.ball.lastDry, pin = c.pin, limit = Math.hypot(dry.x - pin.x, dry.z - pin.z);
    // On a sea cliff the nearest dry ground can be the face of it, so the search goes on up to turf.
    const shore = c.shore || c.dunes, slope = { x: 0, y: 0, z: 0 }, turf = (x: number, z: number) => { c.groundGradient(x, z, slope); return Math.hypot(slope.x, slope.z) < 0.45 && !['rock', 'waste', 'green', c.dunes ? 'prairie' : ''].includes(c.surface(x, z)) && !c.outOfBounds(x, z) && !c.structures.near(x, z); };
    // Below the bluff at Bandon Dunes there is a broad beach to come back over as well.
    for (let r = 0.5; r < (c.dunes ? 240 : shore ? 80 : 30); r += 0.5) for (let a = 0; a < 24; a++) {
      const x = dry.x + Math.cos((a / 24) * 2 * Math.PI) * r, z = dry.z + Math.sin((a / 24) * 2 * Math.PI) * r;
      if (c.fields.water.bilinear(x, z) < -1.8 && Math.hypot(x - pin.x, z - pin.z) >= limit - 0.2 && c.surface(x, z) !== 'sand' && (!shore || turf(x, z))) return { x, z };
    }
    return this.shotStart;
  }

  /** Deep in tall grass, or down on the rocks: hack it out, or pay a stroke for a better place. */
  private showUnplayable(): void {
    const s = this.shotStart, pin = this.course.pin, yd = (p: Spot) => Math.round(Math.hypot(pin.x - p.x, pin.z - p.z) / YARD), { by, back } = clearSpot(this.course, this.ball.pos), cost = `playing stroke ${this.taken + 2}`;
    const drop = (p: Spot, surface: SurfaceId) => {
      this.hud.close(); this.strokes++;
      this.ball = new BallSim(this.course, this.cond); this.ball.place(p.x, p.z, p.y); this.lie = { ...judgeLie(surface, 0, () => 0.6, this.cond.deepRough), ...(surface === 'tee' ? {} : { label: `Dropped in the ${SURFACE_NAMES[surface]}` }) }; this.goToBall();
    };
    const at = (p: Spot) => this.course.surface(p.x, p.z), choices: Choice[] = [{ label: 'Play it as it lies', hint: `${yd(this.ball.pos)} yards left. Expect to lose ${this.lie.speed < 0.5 ? 'more than half' : 'about 40%'} of the distance.`, go: true, act: () => { this.hud.close(); this.goToBall(); } }];
    if (by) choices.push({ label: 'Drop beside it', hint: `${yd(by)} yards left, ${cost}`, act: () => drop(by, at(by)) });
    else if (back) choices.push({ label: 'Drop back in line with the hole', hint: `${yd(back)} yards left from the ${SURFACE_NAMES[at(back)]}, ${cost}`, act: () => drop(back, at(back)) });
    choices.push({ label: 'Go back and replay the shot', hint: `${yd(s)} yards left, ${cost}`, act: () => drop(s, s.surface) });
    this.hud.dialog([el('h2', this.lie.label), el('p', 'A drop costs one penalty stroke.'), buttons(choices, 'stack')]);
  }

  /** The public road that the ball has stopped on or beside, and what the rules of golf make of it there. Null where it is not a question. */
  private trafficked(): { name: string; on: boolean; shut: boolean; rule: 'out' | 'free' | 'whole' } | null {
    const c = this.course, p = this.ball.pos, { roads } = c; if (!roads || this.ball.mode !== 'rest' || this.practice || this.mini) return null;
    const at = roads.at(p.x, p.y, p.z), out = c.astray(p); if (!out && (!at || this.ball.resting !== 'path')) return null;
    return { name: at?.road.data.name ?? 'the road', on: !!at, shut: roads.traffic.closed && !!at?.road.through, rule: out ? 'out' : at!.road.data.whole ? 'whole' : 'free' };
  }
  /** On a road the player may chance it among the traffic, or do what the rules say. */
  private showRoad(): void {
    const { name, on, shut, rule } = this.trafficked()!, s = this.shotStart, pin = this.course.pin, yd = (p: Spot) => Math.round(Math.hypot(pin.x - p.x, pin.z - p.z) / YARD), cost = `playing stroke ${this.taken + 2}`, at = (p: Spot) => this.course.surface(p.x, p.z);
    const drop = (p: Spot & { y?: number }, surface: SurfaceId, label: string, stroke: number) => { this.hud.close(); this.strokes += stroke; this.ball = new BallSim(this.course, this.cond); this.ball.place(p.x, p.z, p.y); this.lie = { ...judgeLie(surface, 0, () => 0.6, this.cond.deepRough), ...(label ? { label } : {}) }; this.goToBall(); };
    const choices: Choice[] = [{ label: 'Play it as it lies', hint: `${shut ? '' : 'At your own risk. '}${yd(this.ball.pos)} yards left, no penalty.`, go: true, act: () => { this.hud.close(); this.goToBall(); } }], again: Choice = { label: 'Go back and replay the shot', hint: `${yd(s)} yards left, ${cost}`, act: () => drop(s, s.surface, '', 1) };
    if (rule === 'free') { const near = this.relief(), d = near === this.ball.pos ? clearSpot(this.course, near).back ?? s : near; choices.push({ label: 'Take the free drop', hint: `Off the road and no nearer the hole. ${yd(d)} yards left, no penalty.`, act: () => drop(d, at(d), 'Free drop', 0) }); }
    else if (rule === 'whole') { const { by, back } = clearSpot(this.course, this.ball.pos), d = by ?? back; if (d) choices.push({ label: by ? 'Drop beside the road' : 'Drop back in line with the hole', hint: `${yd(d)} yards left, ${cost}`, act: () => drop(d, at(d), `Dropped in the ${SURFACE_NAMES[at(d)]}`, 1) }); choices.push(again); }
    else choices.push({ ...again, label: 'Drop under the rules' , hint: `Out of bounds: replay from ${s.tee ? 'the tee' : 'the same spot'}, ${yd(s)} yards left, ${cost}` });
    const law = { out: 'By the rules of golf this is out of bounds, at a cost of one stroke and the distance.', free: 'The road is part of the course, and the rules give a free drop off it.', whole: 'Here the road itself counts as part of the course, so there is no free drop. Moving the ball costs one stroke.' }[rule], risk = el('p', '', 'risk'); risk.append(el('b', 'Play at your own risk'), on ? 'The traffic does not stop for golfers, and it can kill you.' : 'The traffic is a step away, and it does not stop for golfers.');
    this.hud.dialog([el('h2', `${on ? 'On' : 'Beside'} ${name}`), el('p', law), ...(shut ? [el('p', 'The road is closed to traffic for the tournament.')] : [risk]), buttons(choices, 'stack')]);
  }

  private showPenalty(mode: 'water' | 'ob'): void {
    const s = this.shotStart, pin = this.course.pin, yd = (p: Spot) => Math.round(Math.hypot(pin.x - p.x, pin.z - p.z) / YARD);
    const to = (p: Spot, surface: SurfaceId) => {
      this.hud.close();
      const origin = s; this.ball = new BallSim(this.course, this.cond); this.ball.place(p.x, p.z, p.y);
      this.lie = surface === 'rough' ? { ...judgeLie('rough', 0, () => 0.6, this.cond.deepRough), label: 'Rough, dropped' } : judgeLie(surface, 0, () => 0.6, this.cond.deepRough);
      this.shotStart = origin; this.goToBall();
    };
    const choices: Choice[] = [];
    if (mode === 'water') {
      const d = this.dropSpot(), surface = this.course.surface(d.x, d.z);
      choices.push({ label: 'Drop by the water', hint: `${yd(d)} yards left, from the ${SURFACE_NAMES[surface]}`, go: true, act: () => to(d, surface) });
    }
    choices.push({ label: 'Go back and replay the shot', hint: `${yd(s)} yards, from the ${s.tee ? 'tee' : 'same spot'}`, go: mode === 'ob', act: () => to(s, s.surface) });
    this.hud.dialog([el('h2', mode === 'water' ? 'In the water' : 'Out of bounds'), el('p', `One penalty stroke. You will be playing stroke ${this.taken + 1}.`), buttons(choices, 'stack')]);
  }

  // ----------------------------------------------------------------- walking

  /** Sets off after a shot, or steps away from the ball to look around. */
  /** The caddie on a course without carts, and the dark patch underfoot. */
  private looper: Looper | null = null; private looperShade: Mesh | null = null;
  /** Keeps the caddie up with the golfer, and out of the way of a shot. */
  private tend(dt: number): void {
    const k = this.looper; if (!k) return;
    const shown = !this.mini && !this.away && this.state !== 'inside'; k.person.group.visible = this.looperShade!.visible = shown; if (!shown) return;
    const e = this.explorer, walking = this.state === 'walk' || this.state === 'dead', ball = this.state === 'plan' || this.state === 'swing' || this.state === 'strike' || this.state === 'tv' ? this.ball.pos : this.shotStart, golfer = walking ? e.at : this.golfer.group.position;
    k.update(dt, walking ? k.behind(e.at, e.facing) : k.beside(ball, this.aim, innerHeight > innerWidth), walking ? e.speed : 0, walking ? e.at : ball, golfer);
    e.porter.x = k.at.x; e.porter.z = k.at.z;
    const g = k.person.group.position; this.looperShade!.position.set(g.x, g.y + 0.025, g.z); this.looperShade!.scale.set(0.95, 1, 0.95);
  }

  /** The round and hole the reminder was last given for, so that it is said once. */
  private told: [Round, number] | null = null;
  /** Without carts or drinks carts, says before a tee shot what there is to carry and how far the next food and drink is. */
  private remind(): void {
    const r = this.round; if (!r || !this.explorer.walkingOnly || this.options.stockUp === 'off' || this.state !== 'plan' || this.strokes || this.practice || this.mini || this.hud.modalOpen || this.fare.showing) return;
    const n = r.scores.length, holes = holesOf(this.course.holes, r.part); if (n >= holes.length || holes.length <= 6 || (this.told?.[0] === r && this.told[1] === n)) return; // six short holes need no packing
    const at = stops(holes.map((h) => ({ tee: h.tee(r.tee), green: h.centre })), this.course.bars);
    // Said on the first tee, and after that wherever there is a chance to do something about it.
    if (n && !at.has(n)) return; this.told = [r, n];
    const next = [...at].filter((k) => k > n && k < holes.length).sort((a, b) => a - b)[0], bag = this.fare.state.cooler.length, here = at.has(n) ? this.closest(400, holes[n].tee(r.tee), ...(n ? [holes[n - 1].centre] : []))?.bar : this.closest(Infinity, holes[n].tee(r.tee))?.bar;
    const far = next === undefined ? 'There is nowhere else to get any before the round ends.' : `The next chance is before the ${nth(holes[next].number)} tee, ${next - n === 1 ? 'one hole' : `${next - n} holes`} from here.`;
    this.hud.dialog([
      box('heading', el('p', 'No carts here, and no drinks cart'), el('h2', 'Pack enough food and drink')),
      el('p', `Your caddie carries the clubs and up to ${COOLER} things to eat or drink. ${far}`), el('p', bag ? `In the bag now: ${bag} of ${COOLER}.` : 'The bag is empty.'),
      buttons([
        { label: 'Tee off', go: true, act: () => this.unpause() },
        ...(here && !this.explorer.barred ? [{ label: `Stop at ${here.name.startsWith('The ') ? here.name.replace('The', 'the') : `the ${here.name.toLowerCase()}`}`, act: () => this.goTo(here) }] : []),
        { label: 'Do not remind me', hint: 'It can be turned back on in Settings.', act: () => { this.options.stockUp = 'off'; saveOptions(this.options); this.unpause(); } },
      ], 'stack'),
    ]).classList.add('pause');
  }

  private startWalk(after = false): void {
    const c = this.decision.club;
    this.setOff(this.golfer.stance(this.gripped, c.loft, after ? this.shotStart : this.ball.pos, this.decision.aim, this.short), after);
  }
  private setOff(from: { x: number; z: number; yaw: number }, after: boolean): void {
    this.rush = null; this.hud.ahead(null);
    this.state = 'walk'; this.hud.show('walk'); this.hud.hideToast(); this.refreshHeader(); this.hud.swipe(true);
    this.armed = after; this.explorer.start(from.x, after ? this.shotStart.y : this.ball.pos.y, from.z, from.yaw, after ? Math.atan2(this.ball.pos.x - from.x, from.z - this.ball.pos.z) : this.aim);
    this.explorer.club = this.decision.club.id; this.explorer.easeIn = after ? 0 : 0.8; if (after) this.rig.cut();
    this.lookX = this.lookY = 0; this.hintUntil = this.walks++ < 2 ? this.now + 9 : 0;
    this.view.guide.group.visible = false;
  }
  private walks = 0;
  /** Swings the club at whatever is in front of the golfer. */
  private swipe(): void { if (this.state === 'walk' && !this.hud.modalOpen && this.explorer.swipe()) { this.sound.unlock(); this.sound.whoosh(0.55); } }
  /** The club has come round: finds out what it met. */
  private clout(yaw: number): void {
    const e = this.explorer, { field } = this.others, who = this.mini ? null : field.within(e.at, yaw), fx = Math.sin(yaw), fz = Math.cos(yaw);
    if (who) {
      // The club travels from right to left.
      const vx = (fx * 0.75 + fz * 0.65) * 12, vz = (fz * 0.75 - fx * 0.65) * 12, seat = this.party?.seatOf(who) ?? null; this.sound.smack(26, who); this.sound.ow(who, who.look.woman ? 1.3 : 0.95);
      if (seat !== null) this.party!.hurt(seat, 'club', vx, vz, 12); else field.clout(who, vx, vz);
      const s = seat !== null ? words.FRIEND('club', who.look.name) : who.group.phase === 'heckle' ? SAYS(who.look.name, 'club') : words.CLOUTED(who.look.name); this.hud.toast(s.title, s.body, true); this.toastUntil = this.now + 3.5; return;
    }
    const fan = this.live?.near({ x: e.at.x + fx * 0.9, z: e.at.z + fz * 0.9 }, 0.8).find((f) => f.how !== 'seat'); if (fan) { this.sound.smack(26, fan); this.show!.knock(fan, (fx * 0.75 + fz * 0.65) * 12, (fz * 0.75 - fx * 0.65) * 12); this.conduct(fan, words.CLOUTED(this.show!.nameOf(fan))); return; }
    const van = this.drinks.all.map((s) => ({ s, person: s.at.out && Math.hypot(s.stand.x - e.at.x - fx, s.stand.z - e.at.z - fz) < 0.95, cart: s.covers({ x: e.at.x + fx * 1.15, z: e.at.z + fz * 1.15 }, 0.35) })).find((q) => q.person || q.cart); if (van) { this.spite(van.s, van.person, 26, false); return; }
    const at = { x: e.at.x + fx * 1.1, z: e.at.z + fz * 1.1 }, tree = this.course.treesNear(at.x, at.z).find((t) => t.trunkRadius && Math.hypot(t.x - at.x, t.z - at.z) < t.trunkRadius + 0.6), car = e.cartAt;
    if (tree) { this.sound.trunk(at); this.sound.leaves(at); } else if ([{ x: car.x, z: car.z, r: 1.1 }, ...e.others()].some((o) => Math.hypot(o.x - at.x, o.z - at.z) < o.r + 0.45)) this.sound.cage(16, at);
  }
  private toastUntil = 0;
  private useCart(): void {
    if (this.state !== 'walk') return;
    const e = this.explorer;
    if (e.crashing) return;
    if (e.driving) { if (e.exit()) { this.sound.seat(); e.club = this.freshLie() ? this.caddie.firstGuess(this.ball.pos, this.lie).club.id : this.decision.club.id; } }
    else if (e.cartState === 'gone' && !e.barred) {
      const came = e.call(), gone = this.lost; if (came) { this.lost = 0; this.feel(); this.sound.seat(); }
      this.hud.toast(came ? 'New cart' : 'No cart', came ? `${delivery(this.carts)}${gone ? ' The cooler is empty.' : ''}` : 'They cannot get one to you here. Walk on a little and ask again.'); this.toastUntil = this.now + 4;
    } else if (e.cartState === 'over') { if (e.heave()) this.sound.bump(4); }
    else if (e.nearCart) { e.enter(); this.sound.seat(); }
  }
  /** What the golfer is on the way to, before a first shot. */
  private get place(): string { return this.mini ? `${nth(this.mini.at + 1)} tee` :  this.practice?.area.name ?? `${nth(this.course.hole.number)} tee`; }
  private skipWalk(): void { if (this.state === 'inside') { this.goOut(); return; } if (this.door || this.race?.running) return; if (this.state !== 'walk' || this.explorer.crashing) return; if (this.finished) { this.showGroup(); return; } if (this.explorer.barred && !this.canGoBack) return; this.explorer.mode = 'foot'; this.golfer.cut(); this.pass(Math.hypot(this.ball.pos.x - this.explorer.at.x, this.ball.pos.z - this.explorer.at.z) / 3.5); this.arrive(this.freshLie()); this.rig.cut(); }
  /** Stepping back to a ball only just walked away from is not skipping anywhere. */
  private get canGoBack(): boolean { return !this.freshLie() && Math.hypot(this.ball.pos.x - this.explorer.at.x, this.ball.pos.z - this.explorer.at.z) <= 8; }
  /** True when the ball has moved since the last plan, so the plan must start over. */
  private freshLie(): boolean { return this.planned !== this.strokes; }
  private planned = 0;
  private arrive(fresh: boolean): void { this.endRace(); this.fare.close(); this.startPlan(fresh); if (fresh && !this.strokes) this.introduce(); this.explorer.tidy(this.ball.pos, this.aim, 45); this.settle = 1.1; this.sound.engine(null); }
  /** Seconds of gentler camera movement after walking up to the ball. */
  private settle = 0;

  /** What the stick, the keys and the pointer ask for. */
  private steering(): Steering {
    const k = this.keys, stick = this.hud.stick, idle = this.hud.modalOpen || !!this.door;
    let ahead = -stick.y, right = stick.x;
    if (k.has('KeyW') || k.has('ArrowUp')) ahead += 1; if (k.has('KeyS') || k.has('ArrowDown')) ahead -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) right += 1; if (k.has('KeyA') || k.has('ArrowLeft')) right -= 1;
    const sprint = k.has('ShiftLeft') || k.has('ShiftRight') || Math.hypot(stick.x, stick.y) > 0.94;
    return idle ? { ahead: 0, right: 0, sprint: false, lookX: 0, lookY: 0 } : { ahead: Math.max(-1, Math.min(1, ahead)), right: Math.max(-1, Math.min(1, right)), sprint, lookX: this.lookX, lookY: this.lookY };
  }
  private walk(dt: number): void {
    const c = this.course, e = this.explorer, go = this.steering(), { ahead } = go, down = e.crashing;
    // The clock of a time trial stands still behind a menu, and so does the cart.
    if (this.race?.running && this.hud.modalOpen) { this.sound.engine(null); return; }
    e.update(dt, go); this.lookX = this.lookY = 0; if (this.state !== 'walk') return; const racing = this.racing(dt); if (this.hud.modalOpen && racing) return;
    this.sound.skid(e.driving ? e.squeal : 0, e.beneath, e.cartAt); this.sound.slide(e.slide, e.beneath, e.cartAt); if (e.crashing) { if (!down && e.stagger.sway > 0.5 && !e.driving && this.report === null && this.fare.tipsy) { const s = stumbled(); this.hud.toast(s.title, s.body, true); this.toastUntil = this.now + 5; this.sound.smack(3, e.at); this.sound.ow(e.at, 0.97); } return; }
    if (this.fare.showing === 'bar' && !this.atBar) this.fare.close(); if (this.state !== 'walk') return;
    if (e.stopped) this.useCart();
    this.sound.engine(e.driving ? e.speed : null, Math.max(0, ahead));
    if (this.toastUntil && this.now > this.toastUntil) { this.toastUntil = 0; this.hud.hideToast(); }
    if (this.live && e.driving) { const { vx, vz } = e.velocity, f = this.live.bump(e.at, Math.hypot(vx, vz)); if (f) { this.live.knock(f, vx, vz); this.sound.crunch(5, f, 'ground', false); this.conduct(f, words.RAN(this.live.nameOf(f))); } }
    const b = this.ball.pos, d = Math.hypot(b.x - e.at.x, b.z - e.at.z);
    if (!e.driving && this.scars.repair(e.at, 1.6)) { this.hud.toast('Pitch mark repaired'); this.toastUntil = this.now + 1.8; }
    if (d > 6) this.armed = true; this.hud.swipe(!e.driving); if (racing) return;
    if (this.finished) { this.wander(''); return; }
    if (this.armed && !e.driving && e.swiping === null && d < 1.7) { this.arrive(this.freshLie()); return; }
    const pin = Math.hypot(c.pin.x - e.at.x, c.pin.z - e.at.z), touch = TOUCH.matches;
    const hint = this.now > this.hintUntil ? '' : touch ? 'The stick moves you, and pushing it all the way sprints. Drag anywhere else to look.' : e.driving ? 'W and S drive, A and D steer. Drag to look around.' : 'WASD to move, Shift to jog. Drag to look around.';
    const teeing = !this.strokes, name = teeing ? this.place : 'Ball';
    const arriving = e.driving && d < 14 ? (teeing ? `The ${this.practice ? this.place.toLowerCase() : 'tee'} is close. Get out and walk to your ball.` : 'Your ball is close. Get out and walk to it.') : e.driving && this.atMini ? 'This looks like fun. Get out and take a closer look.' : e.driving && this.closest(12, e.at) ? `${this.closest(12, e.at)!.bar.name}: food and cold drinks. Get out and walk up.` : hint;
    this.offer();
    const worn = e.driving && e.health < 0.95 ? `, cart ${Math.round(e.health * 100)}%` : '';
    this.hud.walkInfo((d <= 12 ? `Ball ${(d / FOOT).toFixed(0)} ft away` : teeing ? `${name} ${Math.round(d / YARD)} yd` : `Ball ${Math.round(d / YARD)} yd, pin ${Math.round(pin / YARD)} yd`) + worn, e.barred && !this.canGoBack ? null : this.freshLie() ? 'Skip' : 'Go back', e.driving ? 'Get out' : e.cartState === 'gone' ? (e.barred ? null : 'New cart') : !e.nearCart ? null : e.cartState === 'over' ? 'Tip it up' : 'Drive', arriving);
  }

  /** Shows the way into the mini golf while the golfer stands beside it. */
  private offer(): void {
    const mini = this.atMini && !this.explorer.driving, bar = this.atBar, van = bar === this.drinks.bar && bar ? this.serving : null, what = this.door || this.fare.showing ? null : this.state === 'inside' ? (this.visit.atBar ? 'bar' : this.visit.atDoor ? 'door' : null) : mini ? 'mini' : bar ? `at ${bar.id}` : null;
    if (what === this.offered) return; this.offered = what; if (!what) { this.hud.find(null); return; }
    if (what === 'bar') { this.hud.find({ title: this.inside!.name, body: `${this.staff.name} is serving.`, label: 'Order' }); return; } if (what === 'door') { this.hud.find({ title: 'Way out', body: 'Back to the course.', label: 'Go outside' }); return; }
    if (van && !mini) { this.hud.find({ title: 'Drinks cart', body: this.greet(van), label: 'Order' }); return; }
    if (bar && !mini) { this.hud.find({ title: bar.name, body: bar.kind === 'room' ? 'Food and drink inside.' : 'Food and cold drinks.', label: bar.kind === 'room' ? 'Go in' : 'Order' }); return; }
    const m = this.course.mini!, half = loadMini(this.course.data.id, m.holes.length);
    this.hud.find({ title: 'Mini golf', body: half ? `You are on the ${nth(half.mini.length + 1)}.` : `${m.holes.length} holes, one putter.`, label: half ? 'Keep playing' : 'Play mini golf' });
  }

  private offered: string | null = null;

  // ----------------------------------------------------------------- scoring

  /** Every shot of the hole and where it finished. */
  private shots(): HTMLElement {
    const table = el('table'), head = el('tr'); head.append(el('th', 'Shot'), el('th', 'Finished')); table.append(head);
    this.records.forEach((k) => {
      const tr = el('tr'); tr.append(el('td', `${k.club} from the ${k.from}`), el('td', k.result)); table.append(tr);
    }); return table;
  }
  /** The walk off the green: injuries ease and food wears off. Says so when it matters. `left` is whether there are holes to play. */
  private recover(left: boolean): Node[] {
    const said: Node[] = [], sore = this.hurts.length; this.hurts = healed(this.hurts); const starved = hunger(this.fare.state); this.fare.state = wearOff(this.fare.state); this.feel();
    if (sore > this.hurts.length) said.push(el('p', this.hurts.length ? 'One of your injuries has eased.' : 'Nothing hurts any more. Your full distances are back.'));
    const hungry = hunger(this.fare.state); if (left && hungry && !starved) said.push(el('p', 'You have not eaten for a while. It will cost you strength, and steady hands on the greens.')); else if (left && hungry > 0.66 && starved <= 0.66) said.push(el('p', 'You are starving. Eat something before you putt again.')); return said;
  }
  private showScore(): void {
    this.state = 'done'; this.hud.show(); this.view.beads.mesh.visible = false; this.view.grid = 0;
    if (this.party) { this.handIn(this.taken, false); return; } if (this.show) { this.tourScore(); return; }
    const c = this.course, table = this.shots(), r = this.round;
    const content: Node[] = [el('h1', scoreName(this.strokes, c.hole.par)), el('p', `${this.strokes} ${this.strokes === 1 ? 'stroke' : 'strokes'}.`)];
    if (r) {
      r.scores.push(this.strokes); const n = r.scores.length; content.push(...this.recover(n < holesOf(c.holes, r.part).length));
      content.push(this.card(r), table);
      if (n < holesOf(c.holes, r.part).length) {
        saveRound(c.data.id, r); const tee = this.holeAt(r).tee(r.tee), stop = this.closest(n === 9 ? 600 : 130, this.ball.pos, tee);
        content.push(buttons([{ label: 'Save and quit', act: () => this.quit() }, ...(stop && !this.explorer.barred ? [{ label: `Eat at ${called(stop.bar)}`, act: () => this.nextHole(stop.bar) }] : []), { label: `On to the ${nth(this.holeAt(r).number)}`, go: true, act: () => this.nextHole() }]));
      } else {
        const total = overPar(c.holes, r), key = record(c.data.id, r), old = this.options.bests[key], best = !r.blacked && (old === undefined || total < old);
        saveRound(c.data.id, null); if (best) { this.options.bests = { ...this.options.bests, [key]: total }; saveOptions(this.options); }
        content.splice(2, 0, el('p', `You played ${c.data.name} in ${r.scores.reduce((a, b) => a + b)}, ${total === 0 ? 'level par' : total > 0 ? `${total} over par` : `${-total} under par`}. ${best ? (old === undefined ? '' : 'Your best yet with this golfer and these tees.') : old === undefined || r.blacked ? '' : `Your best with this golfer and these tees is ${toPar(old)}.`}`));
        const { tab, had } = this.fare.state; if (tab) content.splice(3, 0, el('p', `Your tab came to ${this.fare.price(tab)}${had ? `, with ${had === 1 ? 'one drink' : `${had} drinks`} on it` : ''}.`));
        if (this.carts) content.splice(3, 0, el('p', this.carts === 1 ? 'You wrote off one cart.' : `You wrote off ${this.carts} carts.`));
        content.push(...(r.blacked ? [el('p', BLACKED)] : [this.slipFor(r, r.scores, crypto.randomUUID())]), buttons([{ label: 'Done', act: () => this.quit() }, { label: 'Play again', go: true, act: () => this.startRound() }]));
      }
    } else content.push(table, buttons([{ label: 'Change setup', act: () => this.quit('setup') }, { label: 'Play it again', go: true, act: () => this.startSingle() }]));
    this.hud.dialog(content);
  }
  private quit(to: 'home' | 'setup' | 'room' | 'career' = 'home'): void { this.giveUp(); this.endRace(); if (this.state === 'inside') { this.comeOut(); this.state = 'done'; } this.fare.close(); this.away = true; if (this.state === 'dead') this.state = 'done'; this.keys.clear(); this.bookOpen = false; this.hud.close(); this.shell.leave(to === 'home' && this.show?.tour.career ? 'career' : to); }

  /** A run left unfinished still counts for how far it got. */
  private giveUp(): void { const t = this.race?.trial; if (!t?.started || t.over) return; t.stop('quit'); const c = this.runCard(); if (c) { runs.queue(c); void runs.send(); } }

  private showMenu(): void {
    if (this.race?.trial?.over) return;
    if (this.hud.modalOpen) { this.bookOpen = false; if (this.state !== 'done' && this.state !== 'dead') this.hud.close(); return; }
    if (this.state === 'dead') return; if (this.state === 'tv') { this.onAir(); return; }
    if (this.state === 'flight' || this.state === 'rest') return;
    this.showPause();
  }
  private unpause(): void { this.hud.close(); if (this.state === 'swing') this.startPlan(); }
  private showPause(): void {
    if (this.mini) { this.showMiniMenu(); return; }
    if (this.practice) { this.showPracticeMenu(); return; }
    if (this.party) { this.showGroupMenu(); return; }
    const h = this.course.hole, r = this.round, food = !this.strokes && (this.state === 'plan' || this.state === 'swing') ? this.closest(250, this.ball.pos) : null;
    this.hud.dialog([
      box('heading', el('p', this.show?.event.name ?? this.course.data.name), el('h2', h.name ? `${nth(h.number)}, ${h.name}` : `${nth(h.number)} hole, par ${h.par}`), ...(this.show ? [el('p', this.show.summary)] : []), el('p', this.today)),
      ...(r ? [this.card(r)] : []),
      buttons([
        { label: 'Resume', go: true, act: () => this.unpause() },
        ...(this.race?.running ? [{ label: 'End the time trial', hint: 'It goes on the leaderboard with how far you got.', act: () => { this.race!.trial!.stop('quit'); this.raceOver(); } }] : []),
        ...(r && !r.scores.length && !this.strokes && this.state !== 'walk' ? [{ label: 'Warm up first', hint: 'The practice ground, then back to the tee.', act: () => this.showWarmUp() }] : []),
        ...(food && !this.explorer.barred ? [{ label: `Stop at ${called(food.bar)}`, hint: 'Something to eat or drink before you play.', act: () => this.goTo(food.bar) }] : []),
        ...(this.canCall && !this.race?.running ? [{ label: 'Call the drinks cart', hint: 'Food and cold drinks, brought to you.', act: () => { this.unpause(); this.callCart(); } }] : []),
        ...(this.show ? [{ label: 'Leaderboard', act: () => { this.hud.close(); this.showLeaders(); } }] : []),
        { label: 'Settings', act: () => this.showSettings() },
        { label: this.show ? 'Leave the tournament' : r ? 'Leave round' : 'Quit hole', hint: r ? (r.scores.length ? 'Your finished holes are saved.' : 'Nothing is saved until you finish a hole.') : undefined, act: () => this.quit() },
      ], 'stack'),
    ]).classList.add('pause');
  }
  private showWarmUp(): void { this.hud.dialog([el('h2', 'Warm up'), buttons([...this.areaButtons((k) => this.warmUp(k)), { label: 'Back', act: () => this.showPause() }], 'stack')]); }
  private showSettings(): void {
    this.hud.dialog([el('h2', 'Settings'), settingsPages(this.shell, this.course.data.credits, (k) => {
      if (k === 'swing') this.pad.style = this.options.swing;
      if (k === 'sound') this.sound.setMuted(this.options.sound === 'off');
      if (k === 'others') this.gather(); if (k === 'tv' && this.show) this.view.tracer.colour = this.options.tv === 'off' ? null : this.show.event.mark;
      if (k === 'help' && this.state === 'plan') this.decide({});
    }, !!this.playing18?.help), buttons([{ label: 'Done', go: true, act: () => this.showPause() }])]);
  }

  // ------------------------------------------------------------------- input

  private bindInput(): void {
    let drag: { id: number; x: number; y: number } | null = null;
    this.canvas.addEventListener('pointerdown', (e) => {
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; this.canvas.setPointerCapture(e.pointerId);
      if (this.state === 'tv') this.onAir();
      if (this.state === 'flight') this.fast = true;
      if (this.state === 'rest') this.restAt = Math.min(this.restAt, this.now + 0.05);
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (!drag || drag.id !== e.pointerId) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
      if (this.state === 'plan') {
        this.rig.pitch = Math.max(-0.3, Math.min(0.35, this.rig.pitch + dy * 0.0006));
        if (dx) this.decide({ aim: this.decision.aim - dx * (this.putting ? 0.03 : 0.045) });
      } else if (this.state === 'walk' || this.state === 'inside') {
        this.lookX += dx * 0.0052; this.lookY += dy * 0.0036;
      }
    });
    for (const t of ['pointerup', 'pointercancel'] as const) this.canvas.addEventListener(t, () => { drag = null; this.fast = false; });
    const { signal } = this.shell;
    addEventListener('keydown', (e) => {
      if (this.away) return;
      if (this.fare.root.contains(e.target as Node) && e.code.startsWith('Arrow')) return;
      this.keys.add(e.code);
      if (this.hud.modalOpen) { if (e.code === 'Escape' || e.code === 'KeyM') { if (this.bookOpen) this.closeBook(); else if (e.code === 'Escape' && (this.state !== 'done' || this.finished) && this.hud.paused) this.unpause(); } return; }
      const typing = (e.target as HTMLElement).tagName === 'INPUT';
      if (this.state === 'tv') { if (['Space', 'Enter', 'Escape'].includes(e.code)) { e.preventDefault(); this.onAir(); } return; }
      if (this.state === 'plan' && !typing) {
        const step = (e.shiftKey ? 4 : 1) * (this.putting ? 0.12 : 0.35);
        if (e.code === 'ArrowLeft') this.decide({ aim: this.decision.aim - step });
        else if (e.code === 'ArrowRight') this.decide({ aim: this.decision.aim + step });
        else if (this.setup && LEVERS[e.code]) { const [k, by] = LEVERS[e.code]; if (k === 'power') this.decide({ power: Math.max(0.12, Math.min(1, this.decision.power + by)) }); else this.adjust({ [k]: this.setup[k] + by }); }
        else if (e.code === 'ArrowUp') this.changeClub(-1);
        else if (e.code === 'ArrowDown') this.changeClub(1);
        else if (e.code === 'Space' || (e.code === 'Enter' && (e.target as HTMLElement).tagName !== 'BUTTON')) { e.preventDefault(); this.stepUp(); }
      }
      if (e.code === 'KeyB' && !typing) { this.fare.toggle(); return; } if (e.code === 'Escape' && this.fare.showing) { this.fare.close(); return; }
      if (e.code === 'Escape') { if (this.state === 'swing') this.startPlan(); else this.showMenu(); return; }
      if (this.state === 'walk' || this.state === 'inside') { if (e.code === 'Space' && (e.target as HTMLElement).tagName !== 'BUTTON') { e.preventDefault(); this.swipe(); } if (e.code === 'KeyE' || e.code === 'KeyF') this.useCart(); if (e.code.startsWith('Arrow')) e.preventDefault(); if (e.code === 'Enter' && this.hud.finding && (e.target as HTMLElement).tagName !== 'BUTTON') { e.preventDefault(); this.take(); } }
      if (e.code === 'KeyM') this.toggleBook();
      if (e.code === 'KeyC' && !typing && !e.repeat && this.state === 'swing') { this.changeCamera(); return; }
      if (e.code === 'KeyV' && !typing && !e.repeat) this.speak();
    }, { signal });
    addEventListener('keyup', (e) => this.keys.delete(e.code), { signal });
    addEventListener('blur', () => this.keys.clear(), { signal });
    addEventListener('resize', () => { this.drawBook(); }, { signal });
  }

  // -------------------------------------------------------------- frame loop

  /** A dialog, the map or a card is up, over a dimmed course. */
  get covered(): boolean { return this.hud.modalOpen; }

  /**
   * Whether anything in view moves fast enough across the screen for 60 pictures a second to look better than 30. Grass, leaves, water, a golfer shifting from foot to foot and
   * somebody walking far away do not.
   */
  get moving(): boolean {
    const { state: s, explorer: e, view } = this; if (this.live || this.party || this.rush || this.sip.lifting || e.swiping !== null || (s !== 'plan' && s !== 'walk' && s !== 'done') || this.ball.moving || e.crashing || (s === 'walk' && e.speed > 0.03)) return true;
    const { position: eye } = view.camera, ahead = view.camera.getWorldDirection(AHEAD), { field } = this.others, car = this.driveway?.car;
    const seen = (p: Spot, speed: number): boolean => { const x = p.x - eye.x, z = p.z - eye.z, d = Math.hypot(x, z); return speed > d * SWEEP && (d < 6 || x * ahead.x + z * ahead.z > d * 0.5); };
    // Arms and clubs in a swing are quicker than the one who swings.
    return field.groups.some((g) => g.people.some((p) => seen(p, p.stroke || p.over ? 2 : p.speed))) || this.drinks.all.some((d) => seen(d.at, Math.abs(d.at.speed))) || this.collectors.list.some((c) => seen(c.at, Math.abs(c.speed)))
      || (!!car && car.mode !== 'parked') || !!this.course.roads?.traffic.vehicles.some((v) => seen(v, Math.abs(v.speed)));
  }

  update(dt: number): void {
    this.now += dt; this.digest(dt);
    this.pad.update();
    const b = this.ball, before = { x: b.pos.x, z: b.pos.z };
    switch (this.state) {
      case 'tv': if (!this.show?.play(dt)) this.onAir(); this.showGolfer(dt); break;
      case 'plan': case 'swing':
        if (this.restAt && this.now > this.restAt) { this.hud.hideToast(); this.restAt = 0; }
        this.growPattern();
        if (this.browse(dt)) { this.settle = 1.1; this.director.off(); this.swingClub(dt); break; }
        if (this.state === 'swing' && this.director.address(dt)) { this.swingClub(dt); break; }
        this.rig.address(b.pos, this.decision.aim, this.distance, this.putting, !!this.setup, this.golfer.left);
        this.settle -= dt; this.rig.update(dt, this.settle > 0 ? 3.2 : 9, this.settle > 0 ? 3.8 : 12);
        this.swingClub(dt);
        break;
      case 'strike':
        if (this.tapping || !this.director.address(dt)) { this.rig.address(b.pos, this.decision.aim, this.distance, this.putting, !!this.setup, this.golfer.left); this.rig.update(dt, 9, 12); }
        this.swingClub(dt);
        break;
      case 'flight': {
        const speed = this.fast ? 4 : 1;
        this.fly(dt * speed); if (b.mode === 'ground') this.scars.roll(b.pos, b.resting);
        this.flightTime += dt * speed; this.showGolfer(dt);
        this.follow(dt); this.tell();
        if (!b.moving) { this.finishShot(); this.provoke(); if (this.fallen) this.restAt = Math.max(this.restAt, this.fallen.until); }
        break;
      }
      case 'rest':
        this.follow(dt); this.showGolfer(dt);
        // A question already on screen has to stay as it is: one built again every frame never fades in, and is gone before a press on it can end.
        if (this.now > this.restAt && !this.hud.modalOpen) { this.restAt = 0; this.moveOn(); }
        break;
      case 'walk': this.walk(dt); break;
      case 'inside': this.indoors(dt); break;
      case 'dead': this.explorer.update(dt, { ahead: 0, right: 0, sprint: false, lookX: 0, lookY: 0 }); this.passing(); break;
      case 'done': this.follow(dt); this.showGolfer(dt); break;
    }
    if (this.state !== 'walk' && this.state !== 'dead') this.explorer.rest(dt);
    const e = this.explorer; this.collectors.update(dt * (this.state === 'flight' && this.fast ? 4 : 1), this.state === 'walk' ? e.at : b.pos, this.state === 'walk' ? [e.at, e.cartAt] : [e.cartAt]);
    this.tend(dt); this.reckon(); this.remind(); this.party?.update(dt); this.frame(dt, before); this.motoring(); this.company(dt); this.skies(); this.onlookers(dt); if (this.show) { const live = this.live; this.show.air.root.hidden = !live || this.state === 'inside' || this.state === 'dead'; if (live) live.update(this.state === 'flight' && this.fast ? dt * 2 : dt, this.state === 'walk' ? this.golfer.group.position : b.pos, this.state === 'flight', this.state === 'flight' && !this.putting ? this.landing : null); } if (!this.away) { this.attend(dt); this.neighbourly(dt); } if (this.party) this.keepUp();
    // After the tournament's own crowd, so the stadium's is the one heard from inside it.
    if (this.course.coliseum) { const there = this.inArena && this.state !== 'inside'; if (there || !this.live) this.sound.crowd(there ? 0.7 : 0, this.now); }
  }

  /** Plays the swing at a golfer's tempo once the player has finished theirs, and strikes the ball at the bottom. */
  private swingClub(dt: number): void {
    const ready = this.pending;
    if (ready && this.swung !== null) {
      const contact = Golfer.impact(this.putting, this.reach, this.short), before = this.swung, whoosh = contact - 0.27;
      this.swung += dt;
      if (!this.putting && before < whoosh && this.swung >= whoosh) this.sound.whoosh(this.reach * (this.setup ? this.decision.type.speed * 0.8 : 1));
      if (this.swung >= contact) {
        // Draw contact on the strike frame, even when a long frame crossed it.
        // Keep the overshoot on the swing clock for the following frame.
        this.showGolfer(dt, contact);
        this.pending = null; if (this.whiff) this.missed(); else this.hit(ready); return;
      }
    }
    this.showGolfer(dt);
  }
  /** Stands the golfer over the shot being played, or the one just hit. */
  private showGolfer(dt: number, contact?: number): void {
    const fall = this.tumble; if (fall) { if (this.state !== 'rest') this.tumble = null; else { const f = this.fell; if (this.now < fall.up) { fall.body.step(dt); this.golfer.flop(dt, fall.body); } else this.golfer.rise(dt, f.x, f.y, f.z, f.yaw); return; } }
    const playing = this.state === 'plan' || this.state === 'swing' || this.state === 'strike' || this.state === 'tv', c = this.decision.club;
    if (!playing && this.swung !== null) this.swung += dt;
    // shotStart is the ground point. play() always expects the ball centre.
    const ball = playing ? this.ball.pos : { ...this.shotStart, y: this.shotStart.y + BALL_RADIUS };
    this.golfer.play(dt, this.gripped, c.loft, ball, this.decision.aim, this.reach, contact ?? this.swung, this.state === 'plan' && !this.setup ? 1 : 0, this.short);
  }
  /** Long putts take a longer stroke. */
  private puttSwing(): number { return 0.35 + 0.65 * Math.min(1, this.distanceAtAddress / 18); }
  private distanceAtAddress = 5;

  private follow(dt: number): void {
    if (this.watch(dt) || this.mourn(dt) || this.gloat(dt) || this.gape(dt) || this.gawk(dt)) { this.director.off(); return; }
    const b = this.ball, s = this.shotStart, p = b.pos; if (this.live?.film(dt, { ball: p, from: s, landing: this.landing, putting: this.putting, time: this.flightTime, resting: this.state !== 'flight', moving: b.moving })) { this.director.off(); return; }
    if (this.director.film(dt, p, this.flightTime, b.moving)) return;
    const total = Math.hypot(this.landing.x - s.x, this.landing.z - s.z), gone = Math.hypot(p.x - s.x, p.z - s.z);
    const dir = total > 0.5 ? { x: (this.landing.x - s.x) / total, z: (this.landing.z - s.z) / total } : { x: 0, z: -1 };
    if (this.putting || total < 45) {
      const a = (this.decision.aim * Math.PI) / 180, lag = this.putting ? this.rig.room(s, Math.sin(a), -Math.cos(a), 3, 0.75) : 5.5, up = this.putting ? 1.5 : 1.9, side = this.putting ? 0.75 : 0.6;
      const h = (this.decision.aim * Math.PI) / 180, k = Math.max(0, gone - 1.5) * 0.75;
      this.rig.want(s.x + Math.sin(h) * (k - lag) + Math.cos(h) * side, up, s.z - Math.cos(h) * (k - lag) + Math.sin(h) * side, { x: p.x, y: p.y + 0.1, z: p.z }, this.putting ? 44 : 46);
      this.rig.update(dt, 2.4, 6);
      return;
    }
    if (this.practice?.kind === 'range') {
      // On the range the eye stays on the tee and zooms in after the ball.
      this.rig.want(s.x - dir.x * 5 - dir.z * 0.6, 1.9, s.z - dir.z * 5 + dir.x * 0.6, p, Math.max(16, 46 - gone * 0.16)); this.rig.update(dt, 2, this.flightTime < 0.5 ? 5 : 10); return;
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

  /** When the ball in the air came down. */
  private landed = 0;
  /** Screen height hidden by a panel, eased so the view glides when panels change. */
  private cover = 0; private aside = 0;

  private frame(dt: number, before: Spot): void {
    const v = this.view, cam = v.camera, b = this.ball, onGreen = this.putting && (this.state === 'plan' || this.state === 'swing');
    const planning = this.state === 'plan' || this.state === 'swing';
    const filmed = this.state !== 'plan' && !!this.director.on;
    v.guide.group.visible = planning && !filmed;
    // Speed streaks, for a driver who has not asked their device for less movement.
    const rider = this.explorer, streaks = this.state === 'walk' && rider.driving && !STILL_EYES.matches;
    v.rush.aim(dt, cam, streaks ? { cart: rider.cartBody, ...rider.velocity } : null);
    // A putt gets a shallow lens once the eye is down on the green.
    v.focus(onGreen && !filmed ? this.distance + 9 : null, 0.005);
    const read = ((onGreen && !filmed) || (this.state === 'walk' && !this.door && (this.lie.surface === 'green' || this.lie.surface === 'carpet'))) && this.help !== 'off';
    v.beads.mesh.visible = read; v.grid = read ? 1 : 0;
    const step = dt > 0 ? 1 / dt : 0;
    v.ball.update(this.live?.staged ?? b.pos, { x: (b.pos.x - before.x) * step, z: (b.pos.z - before.z) * step }, dt, cam.position, cam.fov, innerHeight);
    this.collectors.seenFrom(cam);
    if (this.state === 'flight' && !this.putting && !this.smack && !this.floored && !this.fallen && !(filmed && b.firstLanding)) v.tracer.add(b.pos);
    if ((this.state === 'flight' || this.state === 'rest') && !this.putting) { if (!b.firstLanding) this.landed = this.now;
      // On television the line goes once the ball is down. It is as thin through a long lens as through a wide one.
      v.tracer.opacity = filmed ? Math.max(0, 1 - Math.max(0, this.now - this.landed - 0.5) / 0.7) : this.state === 'rest' ? Math.max(0, (this.restAt - this.now) / 2.6) : 1; v.tracer.update(cam.position, 0.0011 * (filmed ? Math.min(1, Math.tan((cam.fov * Math.PI) / 360) / 0.42) : 1)); }
    else v.tracer.reset();

    // Keep the target clear of the planning panel on tall screens.
    const small = innerWidth < 900 && innerHeight > 480, want = !small ? 0 : this.fare.showing && innerWidth <= 640 ? this.fare.root.offsetHeight * 0.85 : this.state === 'plan' || this.state === 'swing' ? this.hud.panelHeight() : this.state === 'strike' ? this.cover : 0;
    this.cover = this.state === 'plan' && !this.cover ? want : Math.abs(want - this.cover) < 1 ? want : this.cover + (want - this.cover) * Math.min(1, dt * 5);
    // On a sideways phone there is a panel at each side instead, and the view is centred between them.
    const aside = this.state === 'plan' ? this.hud.lean() : 0;
    this.aside = Math.abs(aside - this.aside) < 1 ? aside : this.aside + (aside - this.aside) * Math.min(1, dt * 5);
    const cover = this.cover; if (cover || this.aside) cam.setViewOffset(innerWidth, innerHeight, -this.aside, cover * 0.74, innerWidth, innerHeight); else if (cam.view?.enabled) cam.clearViewOffset();
    cam.updateMatrixWorld();

    const heading = Math.atan2(cam.matrixWorld.elements[8] * -1, cam.matrixWorld.elements[10]);
    const toward = Math.atan2(this.cond.windX, -this.cond.windZ);
    this.hud.wind(this.weather.mph, ((toward - heading) * 180) / Math.PI);
    const pin = this.course.pin;
    this.ndc.set(pin.x, this.course.height(pin.x, pin.z) + (this.course.pin.bare ? 0.3 : 2.75), pin.z).project(cam);
    const visible = this.ndc.z < 1 && this.ndc.z > 0 && Math.abs(this.ndc.x) < 0.95 && this.ndc.y < 0.95 && this.ndc.y > -0.9;
    const tagged = planning || (this.state === 'walk' && this.strokes > 0);
    const from = this.state === 'walk' ? this.explorer.at : b.pos, d = Math.hypot(pin.x - from.x, pin.z - from.z);
    this.hud.tag(((this.ndc.x + 1) / 2) * innerWidth, ((1 - this.ndc.y) / 2) * innerHeight, visible && tagged && this.ndc.y < 1 - (sideways() ? 60 : 190) / innerHeight && this.help !== 'off' ? (d < 25 ? `${(d / FOOT).toFixed(0)} ft` : `${Math.round(d / YARD)} yd`) : null);
    this.pointTheWay(); if (this.party) this.nameThem();
    const talk = this.party?.link.voice; this.hud.mic(!talk ? null : talk.asking ? 'asking' : talk.mode === 'off' ? 'off' : talk.mode === 'listen' ? 'muted' : talk.talking() ? 'talking' : 'open'); if (talk && talk.mode !== 'off') { const m = cam.matrixWorld.elements; this.party!.voices(this.you, this.state === 'inside', { x: m[0], z: m[2] }, this.options.voices === 'all'); }
    const e = cam.matrixWorld.elements; if (this.state === 'inside') this.sound.listen(1e6, 1e6, 1, 0); else { const mic = (filmed ? this.director.mic : null) ?? cam.position; this.sound.listen(mic.x, mic.z, e[0], e[2]); } const beach = this.course.data.look?.surf; let shore = 0;
    if (beach && this.state !== 'inside') { const dx = beach[2] - beach[0], dz = beach[3] - beach[1], den = dx * dx + dz * dz; if (den) { const k = Math.max(0, Math.min(1, ((cam.position.x - beach[0]) * dx + (cam.position.z - beach[1]) * dz) / den)); const d = Math.hypot(cam.position.x - beach[0] - dx * k, cam.position.z - beach[1] - dz * k); shore = 1 / (1 + (d / 45) ** 2); if (d > 240) shore = 0; } }
    this.sound.ambience(this.state === 'inside' ? 0 : this.weather.mph, this.now, dt, shore, RAINFALL[this.weather.id] ?? 0); this.hear();
  }

  /** Marks the ball or the next tee while the golfer is on the way to it. */
  private pointTheWay(): void {
    const b = this.ball.pos, a = this.explorer.at, d = Math.hypot(b.x - a.x, b.z - a.z);
    const t = this.race?.trial, g = t?.gate;
    if (this.state !== 'walk' || this.finished || this.explorer.crashing || this.fare.showing || (d < 9 && !g) || this.hud.modalOpen) { this.hud.mark(0, 0, null); return; }
    const q = (g ? this.ndc.set(g.x, g.y + 3.6, g.z) : this.ndc.set(b.x, b.y + 1.2, b.z)).applyMatrix4(this.view.camera.matrixWorldInverse), behind = q.z > 0; q.applyMatrix4(this.view.camera.projectionMatrix);
    const x = behind ? (q.x > 0 ? -9 : 9) : q.x;
    this.hud.mark(((x + 1) / 2) * innerWidth, ((1 - (behind ? 0 : q.y)) / 2) * innerHeight, g ? gateName(t!, Math.hypot(g.x - a.x, g.z - a.z)) : `${this.strokes ? 'Ball' : this.place} ${Math.round(d / YARD)} yd`);
  }

  /** For automated play-throughs. */
  get debug() {
    return {
      fare: this.fare, drinks: this.drinks, driveway: this.driveway, call: () => this.callCart(), visit: this.visit, staff: this.staff, room: this.room, goTo: (i: number) => this.goTo(this.course.bars[i]), take: () => this.take(),
      explorer: this.explorer, race: this.race, options: this.options, heckle: () => this.heckle(), others: this.others,
      state: this.state, strokes: this.strokes, ball: { ...this.ball.pos, mode: this.ball.mode }, lie: this.lie, decision: this.decision, wind: this.cond, distance: this.distance,
      decide: (c: Partial<Decision>) => this.decide(c), stepUp: () => this.stepUp(), swing: (r: SwingResult) => { this.pad.stop(); this.swing(r); }, target: () => this.meterTarget(), pattern: this.pattern,
      place: (x: number, z: number) => { this.ball.place(x, z); this.lie = judgeLie(this.course.surface(x, z), 0, () => 0.6, this.cond.deepRough); this.startPlan(true); this.rig.cut(); this.golfer.cut(); },
      show: this.show, director: this.director, skipTv: () => { if (this.state === 'tv') this.onAir(); }, clubs: CLUBS, records: this.records, round: this.round,
    };
  }
  get wind(): Conditions { return this.cond; }
}

/** A seed for a tournament nobody has played before. */
const fate = (): number => (Math.random() * 2 ** 31) >>> 0;
/** A score against par, in words. */
const against = (n: number): string => (n === 0 ? 'level par' : `${Math.abs(n)} ${n > 0 ? 'over' : 'under'}`);
const CUP = '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M18 8h28v14c0 9-6 16-14 16S18 31 18 22z"/><path class="arm" d="M18 12H8c0 9 4 15 11 16M46 12h10c0 9-4 15-11 16"/><path d="M29 38h6v8h-6zM20 46h24v4H20zM16 50h32v7H16z"/></svg>';

/** Where what a player has eaten in an online round is kept. */
const PACKED = 'veeter-packed';
/** Where the caddie help fixed for a round with friends is kept. */
const LOCKED = 'veeter-help';
/** A bar's name in the middle of a sentence. */
const called = (b: Bar): string => b.name.replace(/^The /, 'the ').replace(/^C/, 'the c');
/** People who have asked their device for less movement get a quieter sort of drunk. */
const TOUCH = typeof matchMedia === 'function' ? matchMedia('(pointer: coarse)') : { matches: false };
const STILL_EYES = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

/** A player's scores for the first `n` holes, for counting how far the round has got. */
const known = (m: Member, n: number): number[] => Array.from({ length: n }, (_, i) => m.scores[i] ?? 0);
const and = (names: readonly string[]): string => (names.length < 2 ? names[0] ?? '' : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);
/** How far back the golfer goes for a length on the meter. Tour players barely shorten a full shot, so the upper half fills out. */
function fullness(length: number): number { const l = Math.max(0.16, Math.min(1, length)); return l * (1 - l) + l * (1 - (1 - l) ** 1.5); }
