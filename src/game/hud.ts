import './style.css';
import { CLUBS, PUTTER, type Lie, type ShotType } from '../physics/shot';
import { FOOT, YARD } from '../physics/types';
import type { Decision } from './caddie';
import type { SwingPad } from './swing';

const ICONS = {
  book: '<path d="M4 5l5-2 6 2 5-2v16l-5 2-6-2-5 2zM9 3v16M15 5v16"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
};
export interface Choice { label: string; hint?: string; go?: boolean; act: () => void }
export interface HudHandlers {
  club(step: number): void; type(t: ShotType): void; shape(v: number): void; power(v: number): void; pace(v: number): void;
  nudge(step: number): void; ready(): void; scout(): void; back(): void; book(): void; menu(): void; skip(): void; cart(): void;
}

/** All on-screen controls. It shows state and reports presses; the game decides. */
export class Hud {
  readonly root = document.getElementById('ui')!;
  private readonly $: Record<string, HTMLElement> = {};
  readonly stick = { x: 0, y: 0 };

  constructor(private readonly on: HudHandlers, pad: SwingPad) {
    this.root.innerHTML = `
      <div class="top">
        <div class="panel card" data-id="card" hidden><b data-id="title"></b><span data-id="sub"></span></div>
        <div class="right">
          <div class="panel wind" data-id="windbox" hidden><svg viewBox="-20 -20 40 40" data-id="arrow" aria-hidden="true"><path d="M0-15L8 0H3V14H-3V0H-8Z" fill="currentColor"/></svg><div class="num"><span data-id="mph"></span><small data-id="windword"></small></div></div>
          <button class="icon" data-id="bookbtn" aria-label="Yardage book" hidden><svg viewBox="0 0 24 24">${ICONS.book}</svg></button>
          <button class="icon" data-id="menubtn" aria-label="Menu" hidden><svg viewBox="0 0 24 24">${ICONS.menu}</svg></button>
        </div>
      </div>
      <div id="flagtag" class="num" data-id="tag" hidden></div>
      <div id="marktag" class="num" data-id="mark" hidden></div>
      <div class="toast panel" data-id="toast" role="status" hidden><b></b><span></span></div>
      <section class="plan panel" data-id="plan" aria-label="Plan your shot" hidden>
        <div class="clubrow"><button data-id="less" aria-label="Longer club">&lsaquo;</button><div><b data-id="club"></b><span class="num" data-id="carry"></span></div><button data-id="more" aria-label="Shorter club">&rsaquo;</button></div>
        <div class="facts num" data-id="facts"></div>
        <div class="chips" data-id="types"></div>
        <div class="sliders" data-id="sliders">
          <label data-id="powerbox"><span>Length<output class="num" data-id="powerout"></output></span><input type="range" id="power" min="30" max="100" step="1"></label>
          <label data-id="shapebox"><span>Shape<output data-id="shapeout"></output></span><input type="range" id="shape" min="-2" max="2" step="1"></label>
          <label data-id="pacebox"><span>Pace: roll it as far as<output class="num" data-id="paceout"></output></span><input type="range" id="pace" min="0" max="1000" step="1"></label>
        </div>
        <div class="act"><button data-id="left" aria-label="Aim left">&lsaquo;</button><button data-id="scout">Walk</button><button class="go" data-id="ready">Step up</button><button data-id="right" aria-label="Aim right">&rsaquo;</button></div>
      </section>
      <section class="swing panel" data-id="swing" aria-label="Swing" hidden><p data-id="swinghint"></p><button data-id="back">Back</button></section>
      <section class="walk" data-id="walk" hidden>
        <div class="stick" data-id="stick"><i></i></div>
        <div class="info panel"><p data-id="hint" hidden></p><span class="num" data-id="walktext"></span><div><button class="go" data-id="cart" hidden></button><button data-id="skip"></button></div></div>
      </section>
      <div data-id="modal"></div>`;
    this.root.querySelectorAll<HTMLElement>('[data-id]').forEach((e) => { this.$[e.dataset.id!] = e; });
    this.$.swing.append(pad.element);
    const click = (id: string, f: () => void) => this.$[id].addEventListener('click', f);
    click('less', () => on.club(-1)); click('more', () => on.club(1)); click('ready', on.ready); click('scout', on.scout); click('back', on.back);
    click('bookbtn', on.book); click('menubtn', on.menu); click('skip', on.skip); click('cart', on.cart);
    this.hold('left', () => on.nudge(-1)); this.hold('right', () => on.nudge(1));
    const slide = (id: string, f: (v: number) => void) => this.input(id).addEventListener('input', (e) => f(Number((e.target as HTMLInputElement).value)));
    slide('power', (v) => on.power(v / 100)); slide('shape', on.shape); slide('pace', on.pace);
    this.bindStick();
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
    const set = (x: number, y: number) => { this.stick.x = x; this.stick.y = y; knob.style.transform = `translate(${x * 34}px,${y * 34}px)`; };
    s.addEventListener('pointerdown', (e) => { s.setPointerCapture(e.pointerId); move(e); });
    const move = (e: PointerEvent) => {
      if (!s.hasPointerCapture(e.pointerId)) return;
      const r = s.getBoundingClientRect();
      const x = (e.clientX - r.left - r.width / 2) / 44, y = (e.clientY - r.top - r.height / 2) / 44, l = Math.max(1, Math.hypot(x, y));
      set(x / l, y / l);
    };
    s.addEventListener('pointermove', move);
    for (const e of ['pointerup', 'pointercancel'] as const) s.addEventListener(e, () => set(0, 0));
  }

  show(...ids: ('plan' | 'swing' | 'walk')[]): void { for (const id of ['plan', 'swing', 'walk'] as const) this.$[id].hidden = !ids.includes(id); if (!ids.includes('walk')) { this.stick.x = this.stick.y = 0; } }
  chrome(on: boolean): void { for (const id of ['card', 'windbox', 'bookbtn', 'menubtn']) this.$[id].hidden = !on; if (!on) this.$.tag.hidden = this.$.mark.hidden = true; }
  panelWidth(): number { return this.$.plan.hidden ? 0 : this.$.plan.offsetWidth; }
  /** Height of whichever panel covers the bottom of the screen. */
  panelHeight(): number { return Math.max(this.$.plan.hidden ? 0 : this.$.plan.offsetHeight, this.$.swing.hidden ? 0 : this.$.swing.offsetHeight); }

  header(title: string, sub: string): void { this.$.title.textContent = title; this.$.sub.textContent = sub; }

  wind(mph: number, relative: number): void {
    this.$.arrow.style.transform = `rotate(${relative}deg)`;
    this.$.mph.textContent = `${Math.round(mph)} mph`;
    const c = Math.cos((relative * Math.PI) / 180), s = Math.sin((relative * Math.PI) / 180);
    const along = c > 0.5 ? 'helping' : c < -0.5 ? 'into' : '', across = s > 0.5 ? 'from left' : s < -0.5 ? 'from right' : '';
    this.$.windword.textContent = mph < 1 ? 'still' : across && along ? `${along}, ${s > 0 ? 'from left' : 'from right'}` : along || across;
    this.$.arrow.style.opacity = mph < 1 ? '0.3' : '1';
  }

  tag(x: number, y: number, text: string | null): void {
    const t = this.$.tag; t.hidden = text === null; if (text === null) return;
    t.textContent = text; t.style.left = `${x}px`; t.style.top = `${y}px`;
  }

  /** Points the way to wherever the golfer is headed, sliding along the edge of the screen when it is out of view. */
  mark(x: number, y: number, text: string | null): void {
    const t = this.$.mark; t.hidden = text === null; if (text === null) return;
    const edge = 70; t.textContent = x < edge ? `‹ ${text}` : x > innerWidth - edge ? `${text} ›` : text;
    const half = t.offsetWidth / 2 + 8, left = Math.max(half, Math.min(innerWidth - half, x));
    t.style.left = `${left}px`; t.style.top = `${Math.max(120, Math.min(innerHeight * 0.6, y))}px`;
  }

  plan(d: Decision, lie: Lie, types: ShotType[], carry: number, facts: { label: string; value: string }[], paceRange: [number, number]): void {
    const putt = d.club === PUTTER;
    this.$.club.textContent = d.club.name;
    this.$.carry.textContent = putt ? `Level roll ${(d.pace / FOOT).toFixed(0)} ft` : `Carries ${Math.round(carry / YARD)} yd in still air`;
    (this.$.less as HTMLButtonElement).disabled = d.club === CLUBS[0]; (this.$.more as HTMLButtonElement).disabled = putt;
    this.$.facts.replaceChildren(...[{ label: 'Lie', value: lie.label }, ...facts].map((f) => { const s = document.createElement('span'), b = document.createElement('b'); b.textContent = f.value; s.append(`${f.label} `, b); return s; }));
    this.$.types.hidden = putt;
    this.$.types.replaceChildren(...types.map((t) => { const b = document.createElement('button'); b.textContent = t.name; b.title = t.hint; b.setAttribute('aria-pressed', String(t === d.type)); b.onclick = () => this.on.type(t); return b; }));
    this.$.powerbox.hidden = this.$.shapebox.hidden = putt; this.$.pacebox.hidden = !putt;
    this.$.sliders.classList.toggle('one', putt);
    this.input('power').value = String(Math.round(d.power * 100)); this.$.powerout.textContent = `${Math.round(d.power * 100)}%`;
    this.input('shape').value = String(d.shape); this.$.shapeout.textContent = ['Big draw', 'Draw', 'Straight', 'Fade', 'Big fade'][d.shape + 2];
    // Equal slider travel for equal change in pace, not distance.
    const [lo, hi] = paceRange;
    this.input('pace').value = String(Math.round(((Math.sqrt(d.pace) - Math.sqrt(lo)) / (Math.sqrt(hi) - Math.sqrt(lo))) * 1000));
    const feet = d.pace / FOOT; this.$.paceout.textContent = feet < 20 ? `${feet.toFixed(1)} ft` : `${feet.toFixed(0)} ft`;
  }

  swingHint(text: string): void { this.$.swinghint.textContent = text; }
  toast(title: string, body = ''): void {
    const t = this.$.toast; t.hidden = false; t.querySelector('b')!.textContent = title; t.querySelector('span')!.textContent = body;
    t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
  }
  hideToast(): void { this.$.toast.hidden = true; }
  walkInfo(text: string, skip: string, cart: string | null, hint: string): void {
    const put = (id: string, t: string) => { if (this.$[id].textContent !== t) this.$[id].textContent = t; };
    put('walktext', text); put('skip', skip); put('hint', hint); this.$.hint.hidden = !hint;
    this.$.cart.hidden = cart === null; if (cart) put('cart', cart);
  }

  get modalOpen(): boolean { return this.$.modal.childElementCount > 0; }
  close(): void { this.$.modal.replaceChildren(); }
  dialog(content: (Node | string)[]): HTMLElement {
    const shade = document.createElement('div'), d = document.createElement('div');
    shade.className = 'shade'; d.className = 'dialog'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true');
    d.append(...content); shade.append(d); this.$.modal.replaceChildren(shade);
    return d;
  }
  /** The opening screen: a title and choices laid straight over the course. */
  home(title: string, line: string, actions: HTMLElement): void {
    const h = el('div', '', 'home'), top = el('div', '', 'title'); top.append(el('h1', title), el('p', line)); h.append(top, actions); this.$.modal.replaceChildren(h);
  }
  overlay(node: HTMLElement): void { this.$.modal.replaceChildren(node); }
}

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag); if (text) e.textContent = text; if (className) e.className = className; return e;
}
export function buttons(choices: Choice[], className = 'buttons'): HTMLElement {
  const box = el('div', '', className);
  for (const c of choices) { const b = el('button', c.label, c.go ? 'go' : ''); if (c.hint) b.append(el('small', c.hint)); b.onclick = c.act; box.append(b); }
  return box;
}
export function segment<T extends string>(label: string, options: [T, string][], value: T, set: (v: T) => void): HTMLElement {
  const row = el('div', '', 'row'), seg = el('div', '', 'seg');
  row.append(el('span', label), seg);
  for (const [v, name] of options) {
    const b = el('button', name); b.setAttribute('aria-pressed', String(v === value));
    b.onclick = () => { seg.querySelectorAll('button').forEach((k) => k.setAttribute('aria-pressed', String(k === b))); set(v); };
    seg.append(b);
  }
  return row;
}
