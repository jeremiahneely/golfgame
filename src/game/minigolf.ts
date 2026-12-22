import { MOST_STROKES, type MiniGolf } from '../course/minigolf';
import type { Hole } from '../course/hole';
import { el } from '../menu/parts';
import type { Spot } from './caddie';
import { nth, scoreName, toPar } from './rules';

/** A game of mini golf in progress: strokes taken on each finished hole. */
export interface MiniRound { mini: number[] }
const key = (course: string): string => `veeter-mini-${course}`;
export const miniRecord = (course: string): string => `${course}|mini`;
export function saveMini(course: string, scores: readonly number[] | null): void { try { if (scores?.length) localStorage.setItem(key(course), JSON.stringify(scores)); else localStorage.removeItem(key(course)); } catch { /* private windows */ } }
/** The game left unfinished on a course with this many mini golf holes. */
export function loadMini(course: string, holes: number): MiniRound | null {
  try { const s = JSON.parse(localStorage.getItem(key(course)) ?? 'null') as unknown; return Array.isArray(s) && s.length > 0 && s.length < holes && s.every((n) => Number.isInteger(n) && n > 0 && n <= MOST_STROKES) ? { mini: s as number[] } : null; } catch { return null; }
}
export function miniOver(pars: readonly number[], scores: readonly number[]): number { return scores.reduce((n, s, i) => n + s - pars[i], 0); }

/** Keeps score over the eighteen carpets and says where the ball goes next. */
export class MiniGame {
  readonly scores: number[];
  /** Which of the three spots across the tee the ball is on. */
  private side = 0;
  constructor(private readonly mini: MiniGolf, scores: readonly number[] = []) { this.scores = [...scores]; }

  /** The hole being played, counted from 0. It stays on the last one once that is finished. */
  at = 0;
  get hole(): Hole { return this.mini.holes[this.at]; }
  get pars(): number[] { return this.mini.holes.map((h) => h.par); }
  get over(): number { return miniOver(this.pars, this.scores); }
  get finished(): boolean { return this.scores.length >= this.mini.holes.length; }
  get title(): string { return `${nth(this.at + 1)}, par ${this.hole.par}`; }
  sub(strokes: number): string { return `Stroke ${strokes + 1}${this.scores.length ? `, ${toPar(this.over)}` : ''}`; }

  /** Moves on to the next hole not yet played. */
  next(): void { this.at = Math.min(this.scores.length, this.mini.holes.length - 1); this.side = 0; }
  spot(): Spot { return this.mini.spots(this.at)[this.side]; }
  /** Slides the ball along the tee: middle, left, right and round again. */
  shift(): void { this.side = (this.side + 1) % 3; }
  target(from: Spot): Spot { return this.mini.target(this.at, from); }

  /** What becomes of a ball that has stopped. `strokes` counts the one just played. */
  settle(ball: Spot & { holed: boolean }, strokes: number): { strokes: number; done: boolean; off: boolean; to: Spot | null; title: string; body: string } {
    if (ball.holed) return { strokes, done: true, off: false, to: null, title: scoreName(strokes, this.hole.par), body: '' };
    const off = this.mini.lane(ball.x, ball.z) !== this.mini.lanes[this.at], total = Math.min(MOST_STROKES, strokes + (off ? 1 : 0)), clear = off ? null : this.mini.clear(this.at, ball);
    if (total >= MOST_STROKES) return { strokes: total, done: true, off, to: null, title: 'Picked up', body: `${MOST_STROKES} strokes is the most a hole can cost.` };
    if (off) return { strokes: total, done: false, off, to: null, title: 'Off the carpet', body: 'One penalty stroke. Play it again from where you were.' };
    return { strokes: total, done: false, off, to: clear, title: clear ? 'Stopped inside. Free drop where it comes out' : '', body: '' };
  }
  finish(strokes: number): void { this.scores[this.at] = strokes; }

  card(): HTMLElement { return miniCard(this.pars, this.scores); }
}

/** The mini golf scorecard, nine holes to a row. */
export function miniCard(pars: readonly number[], scores: readonly number[] | null): HTMLElement {
  const out = el('div', '', 'cardbox'), sum = (v: readonly number[]) => v.reduce((a, b) => a + b, 0);
  for (let from = 0; from < pars.length; from += 9) {
    const table = el('table', '', 'scorecard mini num'), par = pars.slice(from, from + 9), made = scores?.slice(from, from + 9) ?? [];
    const line = (name: string, cells: (string | HTMLElement)[], end: string, tag: 'td' | 'th' = 'td') => { const tr = el('tr', '', name.toLowerCase()); tr.append(el('th', name)); for (const c of cells) { const d = el(tag); d.append(c); tr.append(d); } tr.append(el(tag, end)); table.append(tr); };
    line('Hole', par.map((_, i) => String(from + i + 1)), from ? 'In' : 'Out', 'th'); line('Par', par.map(String), String(sum(par)));
    if (scores) line('Score', par.map((p, i) => { const s = made[i]; return s === undefined ? '' : el('i', String(s), s < p ? 'under' : s > p ? 'over' : ''); }), made.length ? String(sum(made)) : '');
    out.append(table);
  }
  if (scores?.length) { const over = miniOver(pars, scores); out.append(el('p', `${over === 0 ? 'Level par' : toPar(over)} after ${scores.length === 1 ? 'one hole' : `${scores.length} holes`}, ${sum(scores)} strokes.`)); }
  return out;
}
