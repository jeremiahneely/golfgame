import type { Course } from '../course/course';
import type { Hole } from '../course/hole';
import { YARD } from '../physics/types';
import { el } from './hud';
import { DAYS, toPar, type DayId } from './rules';

export type Part = 'all' | 'front' | 'back';
/** A round in progress. Wind and pins are fixed when it starts, so coming back later finds the same day. */
export interface Round { player: string; tee: string; day: DayId; part: Part; pins: string[]; mph: number; windX: number; windZ: number; scores: number[] }

const key = (course: Course): string => `veeter-round-${course.data.id}`;
export function saveRound(course: Course, r: Round | null): void { try { if (r) localStorage.setItem(key(course), JSON.stringify(r)); else { localStorage.removeItem(key(course)); if (course.data.id === 'dam9') localStorage.removeItem('dam9-round'); } } catch { /* private windows */ } }
export function loadRound(course: Course): Round | null {
  try {
    // Rounds of the Dam 9 were kept under another name before there were other courses.
    const text = localStorage.getItem(key(course)) ?? (course.data.id === 'dam9' ? localStorage.getItem('dam9-round') : null);
    const r = { player: 'scratch', part: 'all', ...JSON.parse(text ?? 'null') } as Round, n = holesOf(course, r.part).length;
    return r.day in DAYS && Array.isArray(r.scores) && r.scores.length > 0 && r.scores.length < n && r.pins?.length === n && Number.isFinite(r.windX + r.windZ + r.mph) ? r : null;
  } catch { return null; }
}

/** The holes a round takes in, in order. */
export function holesOf(course: Course, part: Part): Hole[] { return part === 'all' ? course.holes : part === 'front' ? course.holes.slice(0, 9) : course.holes.slice(9); }
export function overPar(course: Course, r: Round): number { const h = holesOf(course, r.part); return r.scores.reduce((n, s, i) => n + s - h[i].par, 0); }

/** The scorecard, nine holes to a row, with under-par holes ringed and over-par holes boxed the way golfers mark them. */
export function scorecard(course: Course, r: Round): HTMLElement {
  const box = el('div', '', 'cardbox'), all = holesOf(course, r.part), sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
  for (let from = 0; from < all.length; from += 9) {
    const holes = all.slice(from, from + 9), scores = r.scores.slice(from, from + 9), table = el('table', '', 'scorecard num');
    const line = (name: string, cells: (string | HTMLElement)[], end: string, tag: 'td' | 'th' = 'td') => {
      const tr = el('tr'); tr.append(el('th', name)); for (const c of cells) { const d = el(tag); d.append(c); tr.append(d); } tr.append(el(tag, end)); table.append(tr);
    };
    const yards = holes.map((h) => Math.round(h.length(r.tee) / YARD)), pars = holes.map((h) => h.par);
    line('Hole', holes.map((h) => String(h.number)), all.length <= 9 ? 'Total' : from ? 'In' : 'Out', 'th');
    line('Yards', yards.map(String), String(sum(yards)));
    line('Par', pars.map(String), String(sum(pars)));
    line('Score', holes.map((h, i) => {
      const s = scores[i]; if (s === undefined) return '';
      const d = s - h.par; return el('i', String(s), d < 0 ? 'under' : d > 0 ? 'over' : '');
    }), scores.length ? String(sum(scores)) : '');
    box.append(table);
  }
  if (r.scores.length) { const over = overPar(course, r); box.append(el('p', `${over === 0 ? 'Level par' : toPar(over)} after ${r.scores.length === 1 ? 'one hole' : `${r.scores.length} holes`}, ${sum(r.scores)} strokes.`)); }
  return box;
}
