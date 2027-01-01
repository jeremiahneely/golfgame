import type { Loop } from '../course/loop';
import { clock } from '../net/run';
import { YARD } from '../physics/types';
import { box, el } from '../menu/parts';
import type { Trial } from './trial';

type Spot = { x: number; y: number; z: number };
/** Miles an hour to one metre a second, and where the dial ends. */
export const MPH = 2.23694; const DIAL = 50;
/** Seconds between two looks at the numbers. Every write costs a layout, and nobody reads faster. */
const EVERY = 0.1;
/** Metres from the cart to the edge of the map. */
const RANGE = 190, SEEN = RANGE * 1.8;
const put = (e: HTMLElement, text: string): void => { if (e.textContent !== text) e.textContent = text; };
const nth = (n: number): string => `Hole ${n}`;

/** The stopwatch, the bars, the speedometer and the map of a time trial. */
export class TrialPanel {
  readonly root = box('trial');
  private readonly time = el('b', '', 'clock num'); private readonly where = el('span', '', 'num'); private readonly said = el('p'); private readonly exit = el('button', 'Exit time trial');
  private readonly bars = { path: this.bar('On path'), off: this.bar('Off path') };
  private readonly speed = el('b', '0', 'num'); private readonly needle: SVGPathElement; private readonly map = el('canvas'); private readonly dial: HTMLElement;
  private readonly score: HTMLElement; private due = 0; private last = '';

  constructor(private readonly loop: Loop, private readonly numbers: readonly number[], /** What the weather does to the cart today. */ private readonly today: string, onExit: () => void) {
    this.exit.onclick = onExit; this.said.setAttribute('role', 'status'); this.score = box('bars', this.bars.path.row, this.bars.off.row);
    const arc = 'M14 62A36 36 0 1 1 66 62';
    this.dial = box('dial panel'); this.dial.innerHTML = `<svg viewBox="0 0 80 72" aria-hidden="true"><path d="${arc}"/><path class="on" pathLength="100" d="${arc}"/></svg>`; this.needle = this.dial.querySelector('.on')!; this.dial.append(box('mph', this.speed, el('small', 'mph')));
    this.map.setAttribute('role', 'img'); this.map.setAttribute('aria-label', 'The route ahead');
    this.root.append(box('run panel', this.time, this.where, this.score, this.said, this.exit), box('trialmap panel', this.map), this.dial);
  }
  private bar(name: string): { row: HTMLElement; fill: HTMLElement; text: HTMLElement } { const fill = el('i'), text = el('output', '', 'num'), row = box('bar', el('span', name), box('track', fill), text); return { row, fill, text }; }

  update(dt: number, t: Trial, at: Spot, yaw: number, speed: number): void {
    this.due -= dt; if (this.due > 0) return; this.due = EVERY;
    const { started, gate } = t, hole = nth(this.numbers[t.hole]), gates = this.loop.gates.length;
    this.exit.hidden = started; this.where.hidden = this.score.hidden = !started; this.root.classList.toggle('waiting', !started);
    put(this.time, started ? clock(t.time * 1000) : 'Time trial'); put(this.where, `${hole} · gate ${Math.min(gates, t.next + 1)} of ${gates}`);
    const all = t.path + t.off; for (const k of ['path', 'off'] as const) { const share = all ? t[k] / all : k === 'path' ? 1 : 0, b = this.bars[k]; b.fill.style.transform = `scaleX(${share.toFixed(3)})`; put(b.text, clock(t[k] * 1000).replace(/\.\d$/, '')); b.row.classList.toggle('now', t.under === k); }
    const drop = t.drop(at), [text, tone] = !started ? [`Drive between the lights and the clock begins.${this.today ? ` ${this.today}` : ''}`, ''] : t.missed ? ['Missed gate. Go back through it.', 'bad'] : drop !== null ? ['Slow down. The ground drops away ahead.', 'bad'] : t.under === 'gap' ? ['No path here, so neither bar counts.', 'gap'] : gate?.kind === 'leave' ? ['The path ends at the next gate.', 'gap'] : ['', ''];
    if (text !== this.last) { this.last = text; this.said.textContent = text; this.said.className = tone; this.said.hidden = !text; }
    const mph = Math.round(speed * MPH); put(this.speed, String(mph)); this.needle.style.strokeDashoffset = (100 - Math.min(1, mph / DIAL) * 100).toFixed(0);
    this.draw(t, at, yaw);
  }

  /** The route with the way the cart is facing at the top, so that a bend to the left on it is a turn to the left. */
  private draw(t: Trial, at: Spot, yaw: number): void {
    const c = this.map, size = 124, dpr = Math.min(2, devicePixelRatio || 1); if (c.width !== size * dpr) c.width = c.height = size * dpr;
    const g = c.getContext('2d')!, k = size / 2 / RANGE, sin = Math.sin(yaw), cos = Math.cos(yaw), cy = size * 0.62;
    const X = (p: { x: number; z: number }) => size / 2 - ((p.x - at.x) * cos - (p.z - at.z) * sin) * k, Y = (p: { x: number; z: number }) => cy - ((p.x - at.x) * sin + (p.z - at.z) * cos) * k;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, size, size); g.lineCap = g.lineJoin = 'round';
    const from = t.next ? this.loop.gates[t.next - 1].s : 0, to = from + 700, lines = (gap: boolean, lo: number, hi: number) => { let pen = false; g.beginPath(); this.loop.points.forEach((p, i, all) => { const on = i > 0 && p.gap === gap && p.s >= lo && p.s <= hi && Math.abs(p.x - at.x) < SEEN && Math.abs(p.z - at.z) < SEEN; if (on) { if (!pen) g.moveTo(X(all[i - 1]), Y(all[i - 1])); g.lineTo(X(p), Y(p)); } pen = on; }); g.stroke(); };
    g.lineWidth = 2; g.strokeStyle = 'rgba(244,243,236,.28)'; lines(false, 0, Infinity); lines(true, 0, Infinity);
    g.lineWidth = 4; g.strokeStyle = '#f4f3ec'; lines(false, from, to); g.strokeStyle = '#ff9a1f'; g.setLineDash([5, 6]); lines(true, from, to); g.setLineDash([]);
    const next = t.gate; if (next) { const x = X(next), y = Y(next), r = Math.hypot(x - size / 2, y - cy), edge = Math.min(1, 46 / (r || 1)), out = x < 6 || y < 6 || x > size - 6 || y > size - 6; g.fillStyle = '#ff5a33'; g.beginPath(); g.arc(out ? size / 2 + (x - size / 2) * edge : x, out ? cy + (y - cy) * edge : y, 5, 0, 7); g.fill(); }
    g.fillStyle = '#a9dd8c'; g.strokeStyle = '#0d1512'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(size / 2, cy - 8); g.lineTo(size / 2 + 6, cy + 6); g.lineTo(size / 2, cy + 3); g.lineTo(size / 2 - 6, cy + 6); g.closePath(); g.fill(); g.stroke();
  }
}
/** What the marker over the next gate says. */
export function gateName(t: Trial, metres: number): string { const g = t.gate!, far = `${Math.round(metres / YARD)} yd`; return `${g.kind === 'start' ? 'Start' : g.kind === 'finish' ? 'Finish' : g.kind === 'join' ? 'Path resumes' : g.kind === 'leave' ? 'Path ends' : `Gate ${t.next + 1}`}, ${far}`; }
