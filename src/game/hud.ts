import { CLUBS, PUTTER, SETUP_RANGE, isPutt, type Lie, type Setup, type ShotType } from '../physics/shot';
import { FOOT, YARD } from '../physics/types';
import type { Decision, Touch } from './caddie';
import { StancePicture } from './stancePicture';
import type { SwingPad } from './swing';
import { arrows } from '../menu/parts';
import { MIC } from './voicePanel';

const ICONS = {
  book: '<path d="M4 5l5-2 6 2 5-2v16l-5 2-6-2-5 2zM9 3v16M15 5v16"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
};
/** A club that can be played from where the ball lies, for the list under its name. */
export interface ClubChoice { id: string; name: string; note: string; chosen: boolean }
export interface HudHandlers {
  club(step: number): void; clubs(): ClubChoice[]; pick(id: string): void; type(t: ShotType): void; shape(v: number): void; power(v: number): void; pace(v: number): void; setup(change: Partial<Setup>): void;
  nudge(step: number): void; ready(): void; scout(): void; back(): void; book(): void; menu(): void; skip(): void; swipe(): void; cart(): void; find(): void; ask(): void; hold(): void; mic(): void; camera(): void;
}

/** These write only what has changed, because much of the screen is told its state on every frame and every write costs a new layout. */
const put = (e: HTMLElement, text: string): void => { if (e.textContent !== text) e.textContent = text; };
const hide = (e: HTMLElement, on: boolean): void => { if (e.hidden !== on) e.hidden = on; };

/** A phone held sideways, which has its controls at the two sides, under the thumbs. The same limit as in style.css. */
export const sideways = (): boolean => innerHeight <= 480 && innerWidth > innerHeight;

/** All on-screen controls. It shows state and reports presses; the game decides. */
export class Hud {
  readonly root = document.getElementById('ui')!;
  private readonly $: Record<string, HTMLElement> = {};
  readonly stick = { x: 0, y: 0 };
  private readonly stance: StancePicture;
  private left = false;
  /** Which side of the ball the golfer stands. */
  hand(left: boolean): void { this.left = left; this.stance.left = left; }

  constructor(private readonly on: HudHandlers, pad: SwingPad) {
    this.root.innerHTML = `
      <div class="top">
        <div class="panel card" data-id="card" hidden><b data-id="title"></b><span data-id="sub"></span><span class="state"><span class="hurt" data-id="hurt" hidden></span><span class="mood" data-id="mood" hidden></span></span></div>
        <div class="right">
          <div class="panel wind" data-id="windbox" hidden><svg viewBox="-20 -20 40 40" data-id="arrow" aria-hidden="true"><path d="M0-15L8 0H3V14H-3V0H-8Z" fill="currentColor"/></svg><div class="num"><span data-id="mph"></span><small data-id="windword"></small></div></div>
          <button class="icon mic" data-id="micbtn" hidden><svg viewBox="0 0 24 24" aria-hidden="true">${MIC}</svg></button>
          <button class="icon" data-id="bookbtn" aria-label="Yardage book" hidden><svg viewBox="0 0 24 24">${ICONS.book}</svg></button>
          <button class="icon" data-id="menubtn" aria-label="Menu" hidden><svg viewBox="0 0 24 24">${ICONS.menu}</svg></button>
        </div>
      </div>
      <div id="flagtag" class="num" data-id="tag" hidden></div>
      <div id="marktag" class="num" data-id="mark" hidden></div>
      <div class="names" data-id="names" aria-hidden="true"></div>
      <ul class="crew" data-id="crew" aria-label="Your group" hidden></ul>
      <div class="ahead panel" data-id="ahead" role="status" hidden><p><b data-id="aheadtitle"></b><span data-id="aheadbody"></span></p><button data-id="hold"></button><button class="go" data-id="ask">Ask to play through</button></div>
      <div class="toast panel" data-id="toast" role="status" hidden><b></b><span></span></div>
      <section class="plan panel" data-id="plan" aria-label="Plan your shot" hidden>
        <div class="shot" data-id="shotside">
          <div class="clubrow"><button data-id="less" aria-label="Longer club">&lsaquo;</button><button class="clubpick" data-id="clubpick" aria-haspopup="listbox" aria-expanded="false"><b data-id="club"></b><span class="num" data-id="carry"></span></button><button data-id="more" aria-label="Shorter club">&rsaquo;</button></div>
          <div class="chips" data-id="types"></div>
          <div class="setup" data-id="setup" hidden>
            <div data-id="stance"></div>
            <div class="levers">
              <label><span>Face<kbd>Q E</kbd><output data-id="faceout"></output></span><input type="range" id="face" min="${SETUP_RANGE.face[0]}" max="${SETUP_RANGE.face[1]}" step="1"></label>
              <label><span>Ball<kbd>A D</kbd><output data-id="ballout"></output></span><input type="range" id="ball" min="${SETUP_RANGE.ball[0]}" max="${SETUP_RANGE.ball[1]}" step="0.5"></label>
              <label><span>Hands<kbd>Z C</kbd><output data-id="handsout"></output></span><input type="range" id="hands" min="${SETUP_RANGE.hands[0]}" max="${SETUP_RANGE.hands[1]}" step="0.5"></label>
              <label><span>Swing<kbd>S W</kbd><output class="num" data-id="lengthout"></output></span><input type="range" id="length" min="12" max="100" step="1"></label>
            </div>
          </div>
          <p class="advice" data-id="advice" hidden></p>
          <div class="sliders" data-id="sliders">
            <label data-id="powerbox"><span>Length<output class="num" data-id="powerout"></output></span><input type="range" id="power" min="30" max="100" step="1"></label>
            <label data-id="shapebox"><span>Shape<output data-id="shapeout"></output></span><input type="range" id="shape" min="-2" max="2" step="1"></label>
            <label data-id="pacebox"><span>Pace: roll it as far as<output class="num" data-id="paceout"></output></span><input type="range" id="pace" min="0" max="1000" step="1"></label>
          </div>
        </div>
        <div class="aim" data-id="aimside">
          <div class="facts num" data-id="facts"></div>
          <div class="act"><button data-id="left" aria-label="Aim left">&lsaquo;</button><button data-id="scout">Walk</button><button class="go" data-id="ready">Step up</button><button data-id="right" aria-label="Aim right">&rsaquo;</button></div>
        </div>
      </section>
      <div class="clubmenu" data-id="clubmenu" role="listbox" aria-label="Clubs" hidden></div>
      <section class="swing panel" data-id="swing" aria-label="Swing" hidden><p data-id="swinghint"></p><button data-id="back">Back</button><button data-id="cam" title="Change camera (C)" hidden></button></section>
      <dl class="flight num" data-id="flight" hidden></dl>
      <section class="walk" data-id="walk" hidden>
        <div class="stick" data-id="stick"><i></i></div>
        <div class="find panel" data-id="find" hidden><b data-id="findtitle"></b><span data-id="findbody"></span><button class="go" data-id="findgo"></button></div>
        <div class="info panel"><p data-id="hint" hidden></p><span class="num" data-id="walktext"></span><div><button class="go" data-id="cart" hidden></button><button data-id="swipe">Swing club</button><button data-id="skip"></button></div></div>
      </section>
      <div class="fade" data-id="fade"></div>
      <div data-id="modal"></div>`;
    this.root.querySelectorAll<HTMLElement>('[data-id]').forEach((e) => { this.$[e.dataset.id!] = e; });
    this.$.swing.append(pad.element);
    const click = (id: string, f: () => void) => this.$[id].addEventListener('click', f);
    click('clubpick', () => this.clubMenu(!!this.$.clubmenu.hidden)); this.$.clubmenu.addEventListener('keydown', (e) => this.menuKey(e)); click('less', () => on.club(-1)); click('more', () => on.club(1)); click('ready', on.ready); click('scout', on.scout); click('back', on.back); click('cam', on.camera);
    click('bookbtn', on.book); click('menubtn', on.menu); click('skip', on.skip); this.$.swipe.addEventListener('pointerdown', (e) => { e.preventDefault(); on.swipe(); }); this.$.swipe.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); on.swipe(); } }); click('cart', on.cart); click('findgo', on.find); click('ask', on.ask); click('hold', on.hold); click('micbtn', () => { on.mic(); this.$.micbtn.blur(); });
    this.hold('left', () => on.nudge(-1)); this.hold('right', () => on.nudge(1));
    const slide = (id: string, f: (v: number) => void) => this.input(id).addEventListener('input', (e) => f(Number((e.target as HTMLInputElement).value)));
    slide('power', (v) => on.power(v / 100)); slide('shape', on.shape); slide('pace', on.pace);
    slide('length', (v) => on.power(v / 100)); for (const k of ['face', 'ball', 'hands'] as const) slide(k, (v) => on.setup({ [k]: v }));
    this.stance = new StancePicture(on.setup); this.$.stance.append(this.stance.element);
    this.$.modal.addEventListener('keydown', (e) => { arrows(this.$.modal, e); });
    this.bindStick();
    const sizes = new ResizeObserver(() => { this.measured = false; }); for (const id of ['plan', 'swing', 'shotside', 'aimside']) sizes.observe(this.$[id], { box: 'border-box' });
  }

  private input(id: string): HTMLInputElement { return document.getElementById(id) as HTMLInputElement; }
  private hold(id: string, f: () => void): void {
    let timer = 0;
    const stop = () => { clearInterval(timer); timer = 0; };
    this.$[id].addEventListener('pointerdown', () => { f(); stop(); timer = window.setInterval(f, 70); });
    for (const e of ['pointerup', 'pointerleave', 'pointercancel']) this.$[id].addEventListener(e, stop);
    this.$[id].addEventListener('keydown', (e) => { if (e.key === 'Enter') f(); });
  }
  private bindStick(): void {
    const s = this.$.stick, knob = s.querySelector('i')!;
    let wide = 118;
    const set = (x: number, y: number) => { this.stick.x = x; this.stick.y = y; knob.style.transform = `translate(${x * wide * 0.29}px,${y * wide * 0.29}px)`; };
    s.addEventListener('pointerdown', (e) => { s.setPointerCapture(e.pointerId); move(e); });
    const move = (e: PointerEvent) => {
      if (!s.hasPointerCapture(e.pointerId)) return;
      const r = s.getBoundingClientRect(), full = (wide = r.width) * 0.37;
      const x = (e.clientX - r.left - r.width / 2) / full, y = (e.clientY - r.top - r.height / 2) / full, l = Math.max(1, Math.hypot(x, y));
      set(x / l, y / l);
    };
    s.addEventListener('pointermove', move);
    for (const e of ['pointerup', 'pointercancel'] as const) s.addEventListener(e, () => set(0, 0));
  }

  private readonly outside = (e: Event): void => { const t = e.target as Node; if (!this.$.clubmenu.contains(t) && !this.$.clubpick.contains(t)) this.clubMenu(false); };
  /** The list of clubs, which opens upward from the club's name, or beside the panel on a screen too short for that. */
  private clubMenu(open: boolean): void {
    const menu = this.$.clubmenu, list = open ? this.on.clubs() : [];
    menu.hidden = !list.length; this.$.clubpick.setAttribute('aria-expanded', String(!menu.hidden));
    removeEventListener('pointerdown', this.outside, true);
    if (menu.hidden) return;
    addEventListener('pointerdown', this.outside, true);
    menu.replaceChildren(...list.map((c) => {
      const b = document.createElement('button'), name = document.createElement('b'), note = document.createElement('span');
      name.textContent = c.name; note.textContent = c.note; note.className = 'num'; b.append(name, note);
      b.setAttribute('role', 'option'); b.setAttribute('aria-selected', String(c.chosen));
      b.onclick = () => { this.clubMenu(false); this.on.pick(c.id); this.$.clubpick.focus({ preventScroll: true }); };
      return b;
    }));
    const low = sideways(), at = this.$.clubpick.getBoundingClientRect(), panel = this.$[low ? 'shotside' : 'plan'].getBoundingClientRect(), wide = menu.offsetWidth, beside = low || (at.top < 320 && panel.right + wide + 16 < innerWidth);
    menu.style.left = `${beside ? Math.min(panel.right + 8, innerWidth - wide - 8) : Math.max(8, at.left + at.width / 2 - wide / 2)}px`;
    menu.style.bottom = beside ? '8px' : `${innerHeight - at.top + 8}px`;
    menu.style.maxHeight = `${beside ? innerHeight - 16 : at.top - 16}px`;
    const chosen = menu.querySelector<HTMLElement>('[aria-selected=true]'); chosen?.focus({ preventScroll: true }); chosen?.scrollIntoView({ block: 'nearest' });
  }
  /** Keys pressed in the list are its own, so that Space picks a club and does not start the swing. */
  private menuKey(e: KeyboardEvent): void {
    e.stopPropagation();
    if (e.key === 'Escape') { this.clubMenu(false); this.$.clubpick.focus({ preventScroll: true }); return; }
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const all = [...this.$.clubmenu.querySelectorAll('button')], at = all.indexOf(document.activeElement as HTMLButtonElement);
    all[Math.max(0, Math.min(all.length - 1, at + (e.key === 'ArrowUp' ? -1 : 1)))]?.focus();
  }

  show(...ids: ('plan' | 'swing' | 'walk')[]): void { this.clubMenu(false); this.measured = false; for (const id of ['plan', 'swing', 'walk'] as const) this.$[id].hidden = !ids.includes(id); if (!ids.includes('walk')) { this.stick.x = this.stick.y = 0; } }
  chrome(on: boolean): void { for (const id of ['card', 'windbox', 'bookbtn', 'menubtn']) this.$[id].hidden = !on; if (!on) this.$.tag.hidden = this.$.mark.hidden = true; }
  /** Sizes are asked for on every frame, and looked up only after something could have changed them. */
  private measured = false; private readonly size = { lean: 0, plan: 0, swing: 0 };
  private get sizes(): Hud['size'] {
    if (!this.measured) { this.measured = true; const { plan, swing, shotside, aimside } = this.$; this.size.lean = (shotside.offsetWidth - aimside.offsetWidth) / 2; this.size.plan = plan.offsetHeight; this.size.swing = swing.offsetHeight; } return this.size;
  }
  /** On a phone held sideways, how far right of the middle of the screen the gap between the two planning panels is. */
  lean(): number { return sideways() ? this.sizes.lean : 0; }
  /** Height of whichever panel covers the bottom of the screen. */
  panelHeight(): number { return Math.max(this.sizes.plan, this.sizes.swing); }

  /** On the mini golf there is one club, no wind and no yardage book. */
  mini(on: boolean): void { this.root.classList.toggle('minigolf', on); }

  header(title: string, sub: string): void { this.$.title.textContent = title; this.$.sub.textContent = sub; }

  /** What hurts and what it costs, kept in view because every distance depends on it. */
  hurt(text: string): void { this.$.hurt.hidden = !text; this.$.hurt.textContent = text; }

  /** What food and drink, or the want of them, are doing. */
  mood(text: string): void { this.$.mood.hidden = !text; this.$.mood.textContent = text; }
  /** Adds the food panel, and its button beside the others. */
  serve(panel: HTMLElement, button: HTMLElement): void { this.$.modal.before(panel); this.$.bookbtn.before(button); }
  /** Lays something over the picture, under the questions. */
  layer(node: HTMLElement): void { this.$.toast.before(node); }
  /** Goes to black, or comes back. */
  fade(on: boolean): void { this.$.fade.classList.toggle('on', on); }

  private blowing = '';
  wind(mph: number, relative: number): void {
    const key = `${mph.toFixed(2)} ${relative.toFixed(1)}`; if (key === this.blowing) return; this.blowing = key;
    this.$.arrow.style.transform = `rotate(${relative.toFixed(1)}deg)`;
    put(this.$.mph, `${Math.round(mph)} mph`);
    const c = Math.cos((relative * Math.PI) / 180), s = Math.sin((relative * Math.PI) / 180);
    const along = c > 0.5 ? 'helping' : c < -0.5 ? 'into' : '', across = s > 0.5 ? 'from left' : s < -0.5 ? 'from right' : '';
    put(this.$.windword, mph < 1 ? 'still' : across && along ? `${along}, ${s > 0 ? 'from left' : 'from right'}` : along || across);
    this.$.arrow.style.opacity = mph < 1 ? '0.3' : '1';
  }

  tag(x: number, y: number, text: string | null): void {
    const t = this.$.tag; hide(t, text === null); if (text === null) return;
    put(t, text); t.style.translate = `${x}px ${y}px`;
  }

  private marked = { text: '', half: 0 };
  /** Points the way to wherever the golfer is headed, sliding along the edge of the screen when it is out of view. */
  mark(x: number, y: number, text: string | null): void {
    const t = this.$.mark; hide(t, text === null); if (text === null) return;
    const edge = 70, said = x < edge ? `‹ ${text}` : x > innerWidth - edge ? `${text} ›` : text;
    if (said !== this.marked.text) { t.textContent = said; this.marked = { text: said, half: t.offsetWidth / 2 + 8 }; }
    const { half } = this.marked, inset = sideways() ? 50 : 0, right = inset && this.root.classList.contains('racing') ? 205 : inset, left = Math.max(half + inset, Math.min(innerWidth - half - right, x));
    t.style.translate = `${left}px ${Math.max(120, Math.min(innerHeight * 0.6, y))}px`;
  }

  plan(d: Decision, lie: Lie, types: ShotType[], carry: number, facts: { label: string; value: string }[], paceRange: [number, number], touch: Touch | null, advice: string): void {
    this.measured = false;
    const putt = isPutt(d);
    this.$.club.textContent = d.club.name;
    this.$.carry.textContent = touch ? `Flies ${Math.round(touch.carry / YARD)} yd, rolls ${Math.round(touch.roll / YARD)} on the level` : putt ? `Level roll ${(d.pace / FOOT).toFixed(0)} ft` : `Carries ${Math.round(carry / YARD)} yd in still air`;
    (this.$.less as HTMLButtonElement).disabled = d.club === CLUBS[0]; (this.$.more as HTMLButtonElement).disabled = d.club === PUTTER;
    this.$.facts.replaceChildren(...[{ label: 'Lie', value: lie.label }, ...facts].map((f) => { const s = document.createElement('span'), b = document.createElement('b'); b.textContent = f.value; s.append(`${f.label} `, b); return s; }));
    this.$.types.hidden = putt;
    this.$.types.replaceChildren(...types.map((t) => { const b = document.createElement('button'); b.textContent = t.name; b.title = t.hint; b.setAttribute('aria-pressed', String(t === d.type)); b.onclick = () => this.on.type(t); return b; }));
    this.$.powerbox.hidden = this.$.shapebox.hidden = putt; this.$.pacebox.hidden = !putt;
    this.$.setup.hidden = !touch; this.$.sliders.hidden = !!touch; this.$.advice.hidden = !advice; this.$.advice.textContent = advice;
    if (touch) this.setup(d);
    this.$.sliders.classList.toggle('one', putt);
    this.input('power').value = String(Math.round(d.power * 100)); this.$.powerout.textContent = `${Math.round(d.power * 100)}%`;
    this.input('shape').value = String(d.shape); this.$.shapeout.textContent = ['Big draw', 'Draw', 'Straight', 'Fade', 'Big fade'][(this.left ? -d.shape : d.shape) + 2];
    // Equal slider travel for equal change in pace, not distance.
    const [lo, hi] = paceRange;
    this.input('pace').value = String(Math.round(((Math.sqrt(d.pace) - Math.sqrt(lo)) / (Math.sqrt(hi) - Math.sqrt(lo))) * 1000));
    const feet = d.pace / FOOT; this.$.paceout.textContent = feet < 20 ? `${feet.toFixed(1)} ft` : `${feet.toFixed(0)} ft`;
  }

  private setup(d: Decision): void {
    const s = d.setup ?? d.type.setup!, inches = (v: number, ahead: string, behind: string, level: string) => (v ? `${String(Math.abs(v)).replace('0.5', '½').replace('.5', '½')} in ${v > 0 ? ahead : behind}` : level);
    this.stance.show(s); for (const k of ['face', 'ball', 'hands'] as const) this.input(k).value = String(s[k]);
    this.$.faceout.textContent = s.face ? `${Math.abs(s.face)}° ${s.face > 0 ? 'open' : 'shut'}` : 'Square';
    this.$.ballout.textContent = inches(s.ball, 'forward', 'back', 'Middle'); this.$.handsout.textContent = inches(s.hands, 'ahead', 'behind', 'Normal');
    this.input('length').value = String(Math.round(d.power * 100)); this.$.lengthout.textContent = `${Math.round(d.power * 100)}%`;
  }

  tapIn(available: boolean): void { this.$.ready.textContent = available ? 'Tap in' : 'Step up'; }
  /** Names the camera that is on the golfer, on the button that changes it. */
  camera(name: string | null): void { const b = this.$.cam; b.hidden = !name; if (name) { b.textContent = `Camera: ${name}`; b.setAttribute('aria-label', `Camera: ${name}. Change it.`); } }
  /** The numbers television puts under a ball in the air. */
  flight(rows: readonly (readonly [string, string])[] | null): void {
    const e = this.$.flight; hide(e, !rows); if (!rows) return; while (e.childElementCount < rows.length) { const d = document.createElement('div'); d.append(document.createElement('dt'), document.createElement('dd')); e.append(d); }
    rows.forEach(([k, v], i) => { const d = e.children[i]; put(d.firstElementChild as HTMLElement, k); put(d.lastElementChild as HTMLElement, v); });
  }
  swingHint(text: string): void { this.$.swinghint.textContent = text; }
  toast(title: string, body = '', low = false): void {
    const t = this.$.toast; t.hidden = false; t.classList.toggle('low', low); t.querySelector('b')!.textContent = title; t.querySelector('span')!.textContent = body;
    t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
  }
  hideToast(): void { this.$.toast.hidden = true; }
  /** Names the button beside the main one while planning. */
  aside(label: string): void { this.$.scout.textContent = label; }
  walkInfo(text: string, skip: string | null, cart: string | null, hint: string): void {
    put(this.$.walktext, text); hide(this.$.skip, skip === null); if (skip) put(this.$.skip, skip); put(this.$.hint, hint); hide(this.$.hint, !hint);
    hide(this.$.cart, cart === null); if (cart) put(this.$.cart, cart);
  }

  /** Shows or hides the button that swings the club at whatever is in front. */
  swipe(on: boolean): void { hide(this.$.swipe, !on); }
  private micKey = '';
  /** The microphone button, or null when there is nobody to talk to. */
  mic(how: 'off' | 'asking' | 'muted' | 'open' | 'talking' | null): void {
    if (this.micKey === String(how)) return; this.micKey = String(how); const b = this.$.micbtn; b.hidden = !how; if (!how) return; b.dataset.mic = how;
    const label = how === 'off' ? 'Join voice chat' : how === 'muted' ? 'Unmute' : how === 'asking' ? 'Waiting for the microphone' : 'Mute'; b.setAttribute('aria-label', label); b.title = `${label} (V)`;
  }
  private crewKey = '';
  /** How each friend is getting on. */
  crew(rows: readonly { name: string; colour: string; note: string; score: string; away: boolean; voice?: string }[]): void {
    const key = JSON.stringify(rows); if (key === this.crewKey) return; this.crewKey = key; this.$.crew.hidden = !rows.length;
    this.$.crew.replaceChildren(...rows.map((r) => { const li = document.createElement('li'), put = (tag: string, text: string) => { const e = document.createElement(tag); e.textContent = text; li.append(e); return e; }; put('i', '').style.background = r.colour; put('b', r.name); if (r.voice) { const m = document.createElement('u'); m.className = r.voice; m.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${MIC}</svg>`; li.append(m); } put('span', r.note); if (r.score) put('em', r.score); li.classList.toggle('away', r.away); return li; }));
  }
  /** Names over heads. One close enough to read without help shows no distance. */
  labels(list: readonly { name: string; colour: string; x: number; y: number; far: number }[]): void {
    const box = this.$.names; while (box.childElementCount > list.length) box.lastElementChild!.remove(); while (box.childElementCount < list.length) box.append(document.createElement('span'));
    list.forEach((l, i) => { const s = box.children[i] as HTMLElement, text = l.far > 20 ? `${l.name} ${Math.round(l.far / YARD)} yd` : l.name; if (s.textContent !== text) s.textContent = text; s.style.setProperty('--shirt', l.colour); s.style.transform = `translate(${l.x.toFixed(1)}px,${l.y.toFixed(1)}px) translate(-50%,-100%)`; });
  }

  /** Offers something the golfer has walked up to, or takes the offer away. */
  find(what: { title: string; body: string; label: string } | null): void {
    hide(this.$.find, !what); if (!what) return;
    this.$.findtitle.textContent = what.title; this.$.findbody.textContent = what.body; this.$.findgo.textContent = what.label;
  }
  /** The group in the way of the next shot, with a way to deal with them, or null when nobody is. */
  ahead(what: { title: string; body: string; /** The other button, and the main one. */ hold: string; ask: string } | null): void {
    hide(this.$.ahead, !what); if (!what) return;
    put(this.$.aheadtitle, what.title); put(this.$.aheadbody, what.body); put(this.$.hold, what.hold); put(this.$.ask, what.ask); hide(this.$.ask, !what.ask); hide(this.$.hold, !what.hold);
    const below = `${this.sizes.plan}px`; if (this.$.ahead.style.getPropertyValue('--below') !== below) this.$.ahead.style.setProperty('--below', below);
  }
  get finding(): boolean { return !this.$.find.hidden; }

  /** True while the pause screen is up, which Escape may close. */
  get paused(): boolean { return !!this.$.modal.querySelector('.pause'); }
  get modalOpen(): boolean { return this.$.modal.childElementCount > 0; }
  close(): void { this.$.modal.replaceChildren(); document.body.classList.remove('dead'); }
  dialog(content: (Node | string)[]): HTMLElement {
    const shade = document.createElement('div'), d = document.createElement('div');
    shade.className = 'shade'; d.className = 'dialog'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true');
    d.append(...content); shade.append(d); this.clubMenu(false); this.$.modal.replaceChildren(shade);
    // Keys work straight away, starting from the main button.
    (d.querySelector<HTMLElement>('button.go') ?? d.querySelector('button'))?.focus({ preventScroll: true });
    return d;
  }
  /** The word that ends it all, over a picture that has lost its colour. */
  wasted(taunt: string): void {
    const w = document.createElement('div'), b = document.createElement('b'), p = document.createElement('p'); w.className = 'wasted'; b.textContent = 'Wasted'; p.textContent = taunt; w.append(b, p); w.setAttribute('role', 'alert'); this.$.modal.replaceChildren(w);
    document.body.classList.add('dead');
  }
  overlay(node: HTMLElement): void { this.clubMenu(false); this.$.modal.replaceChildren(node); }
}
