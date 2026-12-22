import type { Course } from '../course/course';
import { YARD } from '../physics/types';
import { el } from './hud';
import { DAYS, toPar, type DayId } from './rules';

/** Nine holes in progress. Wind and pins are fixed when it starts, so coming back later finds the same day. */
export interface Round { tee: string; day: DayId; pins: string[]; mph: number; windX: number; windZ: number; scores: number[] }

const KEY = 'dam9-round';
export function saveRound(r: Round | null): void { try { if (r) localStorage.setItem(KEY, JSON.stringify(r)); else localStorage.removeItem(KEY); } catch { /* private windows */ } }
export function loadRound(course: Course): Round | null {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Round | null, n = course.holes.length;
    return r && r.day in DAYS && Array.isArray(r.scores) && r.scores.length > 0 && r.scores.length < n && r.pins?.length === n && Number.isFinite(r.windX + r.windZ + r.mph) ? r : null;
  } catch { return null; }
}

export function overPar(course: Course, scores: readonly number[]): number { return scores.reduce((n, s, i) => n + s - course.holes[i].par, 0); }

/** The scorecard, with under-par holes ringed and over-par holes boxed the way golfers mark them. */
export function scorecard(course: Course, r: Round): HTMLElement {
  const table = el('table', '', 'scorecard num'), total = (v: number[]) => v.reduce((a, b) => a + b, 0);
  const line = (name: string, cells: (string | HTMLElement)[], sum: string, tag: 'td' | 'th' = 'td') => {
    const tr = el('tr'); tr.append(el('th', name)); for (const c of cells) { const d = el(tag); d.append(c); tr.append(d); } tr.append(el(tag, sum)); table.append(tr);
  };
  const yards = course.holes.map((h) => Math.round(h.length(r.tee) / YARD)), pars = course.holes.map((h) => h.par);
  line('Hole', course.holes.map((h) => String(h.number)), 'Total', 'th');
  line('Yards', yards.map(String), String(total(yards)));
  line('Par', pars.map(String), String(total(pars)));
  line('Score', course.holes.map((h, i) => {
    const s = r.scores[i]; if (s === undefined) return '';
    const d = s - h.par; return el('i', String(s), d < 0 ? 'under' : d > 0 ? 'over' : '');
  }), r.scores.length ? String(total(r.scores)) : '');
  const box = el('div', '', 'cardbox'); box.append(table);
  if (r.scores.length) box.append(el('p', `${overPar(course, r.scores) === 0 ? 'Level par' : toPar(overPar(course, r.scores))} after ${r.scores.length === 1 ? 'one hole' : `${r.scores.length} holes`}.`));
  return box;
}
