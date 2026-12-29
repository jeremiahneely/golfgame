import type { Upgrades } from './careerSpending';
import type { Tour, CareerRival } from './tournament';

export type CareerMode = 'full' | 'tour' | 'majors';
export type CareerLevel = 'amateur' | 'developmental' | 'professional';
export type StartRegion = 'southwest' | 'great-plains';
/** The old international career remains readable so an existing save is not discarded. */
export type CareerRegion = StartRegion | 'international';
export type Major = 'masters' | 'pga' | 'us-open' | 'open';
export type Status = 'played' | 'simulated' | 'cut' | 'withdrawn' | 'skipped';
export interface CareerEvent {
  id: string; week: number; course: string; name: string; level: CareerLevel;
  major?: Major; qualifying?: boolean; championship?: boolean; purse: number;
}
export interface CareerResult {
  event: CareerEvent; season: number; status: Status; place: number | null;
  total: number | null; rounds: number; winner: string; points: number; earnings: number; sponsorship: number; cost: number; refreshmentCents?: number; entryFeeCents?: number;
  field: { id: number; place: number; points: number }[];
}
export interface Career {
  version: 1; id: string; seed: number; name: string; player: string; mode: CareerMode;
  level: CareerLevel; region: CareerRegion; rounds: 1 | 2 | 4;
  season: number; cursor: number; schedule: CareerEvent[]; history: CareerResult[];
  roster: Record<CareerLevel, CareerRival[]>; active: Tour | null; upgrades?: Upgrades;
  worldHistory: { season: number; event: CareerEvent; field: CareerResult['field'] }[];
}

const KEY = 'realm-career-v1';
export function loadCareer(): Career | null {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Career | null;
    if (!c || c.version !== 1 || typeof c.id !== 'string' || !Number.isInteger(c.seed) ||
      !['full', 'tour', 'majors'].includes(c.mode) || !['amateur', 'developmental', 'professional'].includes(c.level) ||
      !['southwest', 'great-plains', 'international'].includes(c.region) || ![1, 2, 4].includes(c.rounds) ||
      !Number.isInteger(c.season) || c.season < 1 || !Array.isArray(c.schedule) || !Array.isArray(c.history) ||
      !Array.isArray(c.worldHistory) || !Number.isInteger(c.cursor) || c.cursor < 0 || c.cursor > c.schedule.length ||
      !c.roster || !['amateur', 'developmental', 'professional'].every((level) => Array.isArray(c.roster[level as CareerLevel])) ||
      c.schedule.some((e) => !e || typeof e.id !== 'string' || typeof e.course !== 'string' || typeof e.name !== 'string' || e.level !== c.level) ||
      (c.active && (c.active.career?.id !== c.id || c.active.career.eventId !== c.schedule[c.cursor]?.id))) return null;
    return c;
  } catch { return null; }
}
export function saveCareer(c: Career): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(c)); return true; }
  catch { return false; }
}
/** A career entry never uses a standalone course's saved tournament slot. */
export function saveCareerTour(t: Tour): void {
  const c = loadCareer();
  if (!c || !t.career || c.id !== t.career.id || c.schedule[c.cursor]?.id !== t.career.eventId || c.active?.seed !== t.seed) return;
  c.active = { ...t, at: Date.now() }; saveCareer(c);
}
