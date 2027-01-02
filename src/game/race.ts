import type { Course } from '../course/course';
import { findLoop, hasLoop, type Loop } from '../course/loop';
import { weatherName } from '../course/weather';
import { walkingOnly } from '../course/walking';
import { ENDINGS, bacText, clock, onPath, portion, topMph, type RunCard } from '../net/run';
import { runs, sign } from '../net/board';
import { NAME, tidyName } from '../net/protocol';
import { box, el } from '../menu/parts';
import { Gates } from '../render/gates';
import type { Object3D } from 'three';
import { shareButton } from './share';
import { TrialPanel } from './trialPanel';
import { Trial } from './trial';

/** Milliseconds a frame spent on working out the route: while the golfer is on foot, and once they are in the cart. */
const EASY = 3, HURRY = 9;

/** The cart path time trial of one course: its route, its gates and what is on the screen while it is driven. */
export class Race {
  trial: Trial | null = null;
  /** The player has said no for now. */
  declined = false;
  private loop: Loop | null = null; private work: Generator<void, Loop | null> | null;
  private gates: Gates | null = null; private panel: TrialPanel | null = null;

  constructor(private readonly course: Course, private readonly scene: Object3D, private readonly lay: (node: HTMLElement) => void, private readonly sky: () => { wet?: number; snow?: number }) { this.work = findLoop(course); }
  static on(course: Course): boolean { return !walkingOnly(course.data.id) && hasLoop(course); }

  /** True while the clock runs, or ran to the end and is being looked at. */
  get running(): boolean { return !!this.trial?.started; }
  /** Works on the route for a moment. True once there is one. */
  ready(hurry: boolean): boolean {
    const until = performance.now() + (hurry ? HURRY : EASY);
    while (this.work && performance.now() < until) { const r = this.work.next(); if (r.done) { this.loop = r.value; this.work = null; } }
    return !!this.loop;
  }
  /** Puts up the gates and the clock, which waits for the first of them. */
  offer(exit: () => void): void {
    this.clear(); this.trial = new Trial(this.loop!); this.gates = new Gates(this.scene); this.gates.show(this.loop!.gates, 0);
    const { wet = 0, snow = 0 } = this.sky(), today = snow ? 'Snow today: the path is icy, and off it the snow holds you back.' : wet > 0.3 ? 'Wet today: less grip, and longer to stop.' : '';
    this.panel = new TrialPanel(this.loop!, this.course.holes.map((h) => h.number), today, exit); this.lay(this.panel.root);
  }
  /** Takes everything down again. */
  clear(): void { this.trial = null; this.gates?.dispose(); this.gates = null; this.panel?.root.remove(); this.panel = null; }
  hide(on: boolean): void { if (this.panel) this.panel.root.hidden = on; }

  /** Moves the run on by one frame. True when a gate was driven through. */
  update(dt: number, at: { x: number; y: number; z: number }, yaw: number, driving: boolean, paved: boolean, speed: number): boolean {
    const t = this.trial!, through = t.update(dt, at, driving, paved, speed); if (through) this.gates!.show(t.loop.gates, t.next); this.panel!.update(dt, t, at, yaw, speed); return !!through;
  }
  /** Where a cart waits for the start: a few metres short of the gate, as far back as there is room. */
  get grid(): { x: number; z: number; yaw: number } {
    const g = this.loop!.gates[0], c = this.course, wall = { x: 0, z: 0, depth: 0 }; let back = 2.5;
    for (let d = 2.5; d <= 9; d += 0.5) {
      const x = g.x - g.ux * d, z = g.z - g.uz * d; if (c.fenced(x, z) || c.fields.water.bilinear(x, z) > -1 || c.treesNear(x, z).some((t) => Math.hypot(t.x - x, t.z - z) < t.trunkRadius + 1) || (c.structures.near(x, z) && c.structures.push(x, z, c.height(x, z) + 0.9, 1, wall))) break; back = d;
    }
    return { x: g.x - g.ux * back, z: g.z - g.uz * back, yaw: Math.atan2(g.ux, g.uz) };
  }
}

const table = (rows: [string, string][]): HTMLElement => { const t = el('table'); for (const [k, v] of rows) { const tr = el('tr'); tr.append(el('td', k), el('td', v, 'num')); t.append(tr); } return t; };
/** What a run came to, in full. */
export const runTable = (r: RunCard): HTMLElement => table([['Weather', weatherName(r.weather, r.course)], ...(r.bac ? [['Blood alcohol', bacText(r)] as [string, string]] : []), ['Time', clock(r.time)], ['Driven', r.ending === 'done' ? 'The whole loop' : `${portion(r)}, ${r.passed} of ${r.gates} gates`],
  ['On the cart path', `${clock(r.path)} (${Math.round(onPath(r) * 100)}%)`], ['Off the cart path', clock(r.off)], ...(r.gap ? [['Where there is no path', clock(r.gap)] as [string, string]] : []), ['Top speed', `${topMph(r)} mph`]]);
export const runTitle = (r: RunCard): string => (r.ending === 'done' ? clock(r.time) : ENDINGS[r.ending]);

/** Puts a run on the leaderboard, with a button to share it, and asks for a name first when there is none yet. */
export function runSlip(card: RunCard, text: () => string, named: (name: string) => void): HTMLElement {
  const said = el('p'), share = shareButton(text, 'Time trial recap'), row = box('slipbuttons', share.button), root = box('slip', said, row, share.shown); said.setAttribute('role', 'status'); runs.queue(card);
  const post = async (name: string): Promise<void> => {
    said.textContent = 'Adding it to the leaderboard.'; const sent = await runs.send();
    said.textContent = sent.has(card.id) ? `On the leaderboard as ${name}, under Time trials.` : 'The leaderboard could not be reached. This run is kept on this device and sent later.';
  };
  if (card.name) { void post(card.name); return root; }
  said.textContent = 'Type your name to go on the leaderboard.'; const input = el('input'), go = el('button', 'Post run'), form = box('slipname', input, go);
  input.maxLength = NAME; input.placeholder = 'Your name'; input.setAttribute('autocomplete', 'nickname'); input.setAttribute('aria-label', 'Your name'); input.enterKeyHint = 'done';
  const ready = () => { const name = tidyName(input.value); if (!name) { input.classList.add('need'); input.focus(); return; } if (go.disabled) return; go.disabled = true; named(name); sign(name); form.remove(); void post(name); };
  go.onclick = ready; input.oninput = () => input.classList.remove('need'); input.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') ready(); }; said.after(form); return root;
}
