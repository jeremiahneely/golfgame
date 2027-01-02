import { careerCash, careerHandicap, eventEntryFee, upgradeTotal, upgradeLevel, UPGRADE_CATALOG, type UpgradeId } from './careerSpending';
import { EVENTS, eventOf, type TourEvent } from './events';
import { careerRoster, careerCard, eventForTour, Field, newTour, rank, type Tour, type Row, type TourHole, type CareerRival } from './tournament';
import { loadCareer, saveCareer, type Career, type CareerEvent, type CareerLevel, type CareerMode, type CareerRegion, type StartRegion, type Major, type CareerResult, type Status } from './careerState';
import type { MenuData } from '../menu/data';
import json from '../menu/menu-data.json';
import { playerBy } from '../physics/player';
import { rng } from '../physics/types';

const DATA = json as unknown as MenuData;
export const MODES: Record<CareerMode, string> = { full: 'Full Career', tour: 'Tour Career', majors: 'Majors Career' };
export const LEVELS: Record<CareerLevel, string> = { amateur: 'Amateur', developmental: 'Developmental tour', professional: 'Professional tour' };
export const START_REGIONS: Record<StartRegion, string> = { southwest: 'New Mexico', 'great-plains': 'Great Plains' };
export const REGIONS: Record<CareerRegion, string> = { ...START_REGIONS, international: 'International (existing career)' };
export const MAJORS: Record<Major, string> = { masters: 'The Masters', pga: 'PGA Championship', 'us-open': 'U.S. Open', open: 'The Open Championship' };
const majorOrder: Major[] = ['masters', 'pga', 'us-open', 'open'];
/** A completed career round is eligible for opt-in posting, with transparent provenance. */
export function careerLeaderboard(t: Tour): { careerEvent: string; careerMajor?: Major; careerUpgradeLevels: number; careerHandicap: number } | null {
  if (!t.career) return null;
  const major = t.career.event.tier === 'major' ? majorOrder.find((m) => MAJORS[m] === t.career!.event.name) : undefined;
  return { careerEvent: t.career.event.name, ...(major ? { careerMajor: major } : {}), careerHandicap: careerHandicap(playerBy(t.player).hcp, t.career.upgrades), careerUpgradeLevels: (Object.keys(UPGRADE_CATALOG) as UpgradeId[]).reduce((n, id) => n + upgradeLevel(t.career?.upgrades, id), 0) };
}
const venues: Record<Major, string[]> = {
  masters: ['augusta'], pga: ['southern-hills', 'tpc-sawgrass', 'tpc-scottsdale', 'oakmont', 'bethpage-black'],
  'us-open': ['pebble-beach', 'pinehurst-2', 'shinnecock', 'oakmont'], open: ['st-andrews', 'royal-portrush', 'royal-county-down'],
};
const rotate = <T>(a: readonly T[], n: number): T[] => [...a.slice(n % a.length), ...a.slice(0, n % a.length)];
const local: Record<CareerRegion, string[]> = {
  southwest: ['dam9', 'los-altos', 'ladera', 'puerto-del-sol', 'arroyo-del-oso', 'los-altos-short', 'ladera-executive'],
  'great-plains': ['lafortune-par3', 'lafortune', 'arthur-b-sim', 'bailey-ranch', 'south-lakes', 'tex-consolver', 'auburn-hills', 'macdonald', 'blackjack-ridge'],
  international: ['st-andrews-balgove', 'st-andrews-strathtyrum', 'st-andrews-eden', 'westman-islands', 'royal-portrush-valley', 'bandon-preserve', 'shortys', 'st-andrews-new', 'sunningdale-old'],
};
// The short courses and their corresponding championship layouts are one municipal facility.
const sameMuni: Record<string, string> = { dam9: 'arroyo-del-oso', 'los-altos-short': 'los-altos', 'ladera-executive': 'ladera', 'lafortune-par3': 'lafortune' };
export const MUNI_WINS_REQUIRED = 2;
export function municipalWins(c: Career): number {
  if (c.region === 'international') return 0;
  return new Set(c.history.filter((r) => r.event.level === 'amateur' && !r.event.qualifying && r.place === 1 &&
    ['played', 'simulated'].includes(r.status) && local[c.region].includes(r.event.course))
    .map((r) => sameMuni[r.event.course] ?? r.event.course)).size;
}
const muniLadder = (c: Career) => c.mode === 'full' && c.level === 'amateur' && c.region !== 'international';
const developmental = ['unm-championship', 'paako-ridge', 'canyon-springs', 'tapatio-springs', 'carroll-national', 'prairie-dunes', 'st-andrews-jubilee', 'st-andrews-craigtoun', 'bandon-trails', 'old-macdonald', 'royal-portrush-valley', 'westman-islands', 'cochiti', 'sandia'];
const professional = ['tpc-scottsdale', 'shadow-creek', 'tpc-sawgrass', 'prairie-dunes', 'bandon-dunes', 'pacific-dunes', 'sheep-ranch', 'bandon-trails', 'old-macdonald', 'cape-kidnappers', 'kawana-fuji', 'crans-sur-sierre', 'sunningdale-old', 'lofoten-links', 'royal-county-down', 'st-andrews-castle', 'st-andrews-new', 'st-andrews-jubilee', 'fantasy-links', 'fantasy-parkland', 'st-andrews-craigtoun', 'paako-ridge', 'tapatio-springs', 'unm-championship', 'royal-portrush-valley'];
const seasonWeeks = [2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 16, 17, 18, 19, 20, 22, 23, 24, 25, 26, 29, 32];
const tourWeeks = [3, 6, 8, 11, 14, 17, 20, 22, 24, 26, 29, 32];
const majorWeeks = [8, 14, 20, 26];
const league = (l: CareerLevel): number => l === 'professional' ? 2 : l === 'developmental' ? 1 : 0;

export function careerSchedule(mode: CareerMode, level: CareerLevel, region: CareerRegion, season: number): CareerEvent[] {
  const out: CareerEvent[] = [];
  const add = (week: number, course: string, more: Partial<CareerEvent> = {}) => {
    if (!EVENTS[course] || !DATA.courses[course]) throw new Error('Unknown career course: ' + course);
    out.push({ id: `${season}:${week}`, week, course, name: eventOf(course).name, level, purse: level === 'amateur' ? 0 : level === 'developmental' ? 180000 : 8000000, ...more });
  };
  if (level !== 'professional') {
    const pool = rotate(level === 'amateur' ? local[region] : developmental, season - 1);
    const n = level === 'amateur' ? Math.min(8, pool.length) : 11;
    for (let i = 0; i < n; i++) add(2 + i * (level === 'amateur' ? 3 : 2), pool[i]);
    const q = level === 'amateur' ? (region === 'southwest' ? 'unm-championship' : region === 'great-plains' ? 'auburn-hills' : 'st-andrews-eden') : 'prairie-dunes';
    add(32, q, { name: level === 'amateur' ? 'Developmental Tour Qualifying' : 'Professional Tour Qualifying', qualifying: true, purse: 0 });
    return out;
  }
  const used = new Set<string>(), majors = new Map<number, { major: Major; course: string }>();
  majorOrder.forEach((major, i) => {
    const pool = rotate(venues[major], season - 1);
    const course = pool.find((p) => !used.has(p))!; used.add(course); majors.set(majorWeeks[i], { major, course });
  });
  const pool = rotate(professional.filter((p) => !used.has(p) && p !== 'fantasy-parkland'), season - 1);
  let n = 0;
  // The condensed and full tours share majors, with a championship in week 32.
  for (const week of mode === 'majors' ? majorWeeks : mode === 'tour' ? tourWeeks : seasonWeeks) {
    const major = majors.get(week);
    if (major) add(week, major.course, { major: major.major, name: MAJORS[major.major], purse: 20000000 });
    else if (week === 32) add(week, 'fantasy-parkland', { name: 'Realm Tour Championship', championship: true, purse: 15000000 });
    else add(week, pool[n++ % pool.length]);
  }
  return out;
}

export function newCareer(o: { mode: CareerMode; name: string; player: string; region: CareerRegion; rounds: 1 | 2 | 4 }, seed: number): Career {
  if (o.mode === 'full' && !Object.hasOwn(START_REGIONS, o.region)) throw new Error('Choose New Mexico or the Great Plains to start Full Career.');
  const level: CareerLevel = o.mode === 'full' ? 'amateur' : 'professional';
  return { version: 1, id: `career-${seed.toString(36)}-${Date.now().toString(36)}`, seed, name: o.name.trim().slice(0, 32) || playerBy(o.player).name,
    player: playerBy(o.player).id, mode: o.mode, region: o.region, rounds: o.rounds, level, season: 1, cursor: 0, history: [], worldHistory: [], active: null,
    roster: { amateur: careerRoster(seed, 'amateur'), developmental: careerRoster(seed, 'developmental'), professional: careerRoster(seed, 'professional') },
    schedule: careerSchedule(o.mode, level, o.region, 1) };
}

export const currentEvent = (c: Career): CareerEvent | undefined => c.schedule[c.cursor];
export const playedThisSeason = (c: Career) => c.history.filter((r) => r.season === c.season && !['skipped', 'withdrawn'].includes(r.status));
export function standings(c: Career, world = false): { id: number; name: string; points: number; rank: number }[] {
  const profiles = world ? Object.values(c.roster).flat() : c.roster[c.level];
  const points = new Map<number, number>();
  for (const result of c.history) {
    const age = c.season - result.season;
    if ((!world && age !== 0) || (world && age > 1)) continue;
    const weight = (age ? 0.5 : 1) * (world ? (result.event.level === 'professional' ? 1 : result.event.level === 'developmental' ? 0.3 : 0.05) : 1);
    points.set(-1, (points.get(-1) ?? 0) + result.points * weight);
    for (const q of result.field) points.set(q.id, (points.get(q.id) ?? 0) + q.points * weight);
  }
  if (world) for (const result of c.worldHistory) {
    const age = c.season - result.season; if (age > 1) continue;
    const weight = (age ? .5 : 1) * (result.event.level === 'professional' ? 1 : result.event.level === 'developmental' ? .3 : .05);
    for (const q of result.field) points.set(q.id, (points.get(q.id) ?? 0) + q.points * weight);
  }
  const rows = [...profiles.map((q) => ({ id: q.id, name: q.name, points: Math.round(points.get(q.id) ?? 0) })), { id: -1, name: c.name, points: Math.round(points.get(-1) ?? 0) }];
  rows.sort((a, b) => b.points - a.points || a.id - b.id);
  return rows.map((r) => ({ ...r, rank: 1 + rows.filter((q) => q.points > r.points).length }));
}
export function eligibility(c: Career, e = currentEvent(c)): string | null {
  if (!e) return 'The season is complete.';
  if (c.mode !== 'full') return null;
  const starts = playedThisSeason(c);
  if (e.qualifying) {
    if (muniLadder(c)) {
      const wins = municipalWins(c);
      if (wins < MUNI_WINS_REQUIRED) return `Win at ${MUNI_WINS_REQUIRED} different municipal facilities before qualifying school unlocks (${wins}/${MUNI_WINS_REQUIRED}).`;
    } else if (starts.length < 3) return 'Enter at least three tournaments this season to qualify.';
  }
  if (e.major && !c.history.some((r) => r.event.level === 'professional' && r.place !== null && r.place <= 10 && r.status !== 'cut') &&
    (starts.length < 3 || standings(c).find((q) => q.id === -1)!.rank > 25)) return 'Earn a professional top-ten finish or enter three tour events and rank in the top 25.';
  if (e.championship && (starts.length < 3 || standings(c).find((q) => q.id === -1)!.rank > 25)) return 'Enter three events and finish in the top 25 of the season standings.';
  return null;
}

export function careerCourseHoles(course: string, tee: string): TourHole[] {
  const d = DATA.courses[course], index = Math.max(0, d.tees.findIndex((t) => t.id === tee));
  return d.holes.map((h) => ({ par: h.par, yards: h.yards[index] }));
}
/** Tee policy: the back tee on professional courses, a middle tee for amateur events. */
export function careerTee(c: Career, e: CareerEvent): string {
  const tees = DATA.courses[e.course].tees;
  return tees[c.level === 'amateur' && tees.length > 2 ? 1 : 0].id;
}
export function careerTournament(c: Career, e: CareerEvent): Tour {
  const base = eventOf(e.course), field: CareerRival[] = rotate(c.roster[c.level], ((c.seed + e.week * 7 + c.season * 13) >>> 0) % c.roster[c.level].length).slice(0, e.major ? 39 : base.field);
  const rounds = Math.min(c.rounds, e.qualifying ? 2 : c.level === 'professional' ? 4 : base.rounds) as 1 | 2 | 4;
  const event: TourEvent = { ...base, name: e.name, rounds, field: field.length,
    setup: e.major === 'us-open' || e.major === 'open' ? 'open' : undefined, tier: e.major ? 'major' : c.level === 'professional' ? 'tour' : c.level === 'developmental' ? 'regional' : base.tier === 'local' ? 'local' : 'regional' };
  const tee = careerTee(c, e), seed = (c.seed ^ Math.imul(e.week, 0x85ebca6b) ^ Math.imul(c.season, 0x9e3779b1)) >>> 0;
  const t = newTour(e.course, event, { format: 'full', player: c.player, rivals: 'level', tee }, careerCourseHoles(e.course, tee), seed);
  t.career = { id: c.id, eventId: e.id, name: c.name, event, field, entryFeeCents: eventEntryFee(e), upgrades: { ...c.upgrades } };
  return t;
}
export function enterCareer(c: Career): Tour | null {
  const e = currentEvent(c);
  if (!e) return null;
  // Finish an event already entered before the ladder update, without bypassing promotion requirements.
  if (c.active) return c.active;
  if (eligibility(c, e)) return null;
  c.active = { ...careerTournament(c, e), at: Date.now() };
  if (!saveCareer(c)) { c.active = null; return null; }
  return c.active;
}

const points = (e: CareerEvent, place: number) => Math.round((place === 1 ? 500 : place === 2 ? 300 : place === 3 ? 190 : place <= 5 ? 120 : place <= 10 ? 75 : place <= 20 ? 35 : 10) * (e.major ? 1.5 : e.championship ? 1.25 : 1));
const purseShare = (p: number) => p === 1 ? .18 : p === 2 ? .105 : p === 3 ? .07 : .045 / Math.sqrt(Math.max(1, p - 3));
const winnings = (e: CareerEvent, p: number, tied = 1) => Math.round(e.purse * Array.from({ length: tied }, (_, i) => purseShare(p + i)).reduce((n, v) => n + v, 0) / tied);
function sponsorBonus(c: Career, e: CareerEvent, place: number | null): number {
  if (e.level !== 'professional' || place === null) return 0;
  const past = c.history.filter((r) => r.event.level === 'professional' && r.place !== null && r.place <= 10 && r.status !== 'cut');
  return past.length >= 3 ? (place === 1 ? 250000 : place <= 10 ? 50000 : 10000) : 0;
}
const travel = (e: CareerEvent) => e.level === 'amateur' ? 50 : e.level === 'developmental' ? 500 : 2500;
function completeField(t: Tour): Row[] {
  const event = eventForTour(t), holes = careerCourseHoles(t.course, t.tee), last = { ...t, day: event.rounds - 1, past: [], round: null };
  return rank(new Field(event, holes, last).board([], 0, true).filter((r) => !r.you));
}
/** The other tours keep playing in the background in a full career, so world rankings are meaningful even as an amateur. */
function advanceWorld(c: Career, week: number): void {
  if (c.mode !== 'full') return;
  for (const level of ['amateur', 'developmental', 'professional'] as const) {
    if (level === c.level) continue;
    for (const e of careerSchedule('full', level, c.region, c.season)) {
      if (e.week > week || c.worldHistory.some((r) => r.season === c.season && r.event.id === e.id && r.event.level === level)) continue;
      const other = { ...c, level, rounds: 4 as const }, t = careerTournament(other, e);
      const field = completeField(t).map((r) => ({ id: r.id, place: r.place, points: e.qualifying ? 0 : points(e, r.place) }));
      c.worldHistory.push({ season: c.season, event: e, field });
    }
  }
}
/** Record a result exactly once, including rivals' final placings if the player missed the cut. */
export function applyCareerResult(c: Career, t: Tour, status: Status, rows: readonly Row[] = [], override?: { place: number; won: boolean }): CareerResult | null {
  const e = currentEvent(c); if (!e || t.career?.id !== c.id || t.career.eventId !== e.id || c.history.some((r) => r.event.id === e.id)) return null;
  const me = rows.find((r) => r.you), played = status === 'played' || status === 'simulated', place = played ? (override?.place ?? me?.place ?? null) : status === 'cut' ? me?.place ?? null : null;
  const final = played ? [...rows] : completeField(t);
  const winner = played && override?.won ? c.name : final.find((r) => r.place === 1 && (!r.you || played))?.name ?? '';
  const result: CareerResult = { event: { ...e }, season: c.season, status, place, total: status === 'skipped' || status === 'withdrawn' ? null : me?.total ?? null,
    rounds: status === 'skipped' || status === 'withdrawn' ? 0 : t.day + 1, winner: winner === 'You' ? c.name : winner, points: played && place !== null && !e.qualifying ? points(e, place) : 0,
    earnings: played && place !== null ? winnings(e, place, Math.max(1, final.filter((r) => r.place === place).length)) : 0, sponsorship: played ? sponsorBonus(c, e, place) : 0, cost: status === 'skipped' ? 0 : travel(e), refreshmentCents: t.career.refreshments?.cents ?? 0, entryFeeCents: status === 'skipped' ? 0 : t.career.entryFeeCents ?? 0,
    field: final.filter((r) => !r.you).map((r) => ({ id: r.id, place: r.place, points: e.qualifying ? 0 : points(e, r.place) })) };
  advanceWorld(c, e.week); c.history.push(result); c.cursor++; c.active = null; return result;
}
export function finishCareerTour(t: Tour, status: 'played' | 'cut' | 'withdrawn', rows: readonly Row[] = [], override?: { place: number; won: boolean }): boolean {
  const c = loadCareer();
  if (!c || !c.active || c.active.seed !== t.seed || !applyCareerResult(c, t, status === 'played' && t.career?.simulated ? 'simulated' : status, rows, override)) return false;
  return saveCareer(c);
}
export function skipCareer(c: Career): boolean {
  const e = currentEvent(c); if (!e || c.active) return false;
  return !!applyCareerResult(c, careerTournament(c, e), 'skipped') && saveCareer(c);
}
function settleSimulatedTie(t: Tour, rows: Row[]): void {
  const leaders = rows.filter((r) => r.place === 1);
  if (leaders.length <= 1) return;
  // Estimate a sudden-death playoff using the same independent profiles and score distributions.
  const e = eventForTour(t), holes = careerCourseHoles(t.course, t.tee), field = new Field(e, holes, t);
  let left = leaders;
  for (let k = 0; k < 50 && left.length > 1; k++) {
    const card = careerCard(e, holes, { ...t, seed: (t.seed ^ Math.imul(k + 1, 0x85ebca6b)) >>> 0 }, t.player, 0, -1, t.day);
    const scores = left.map((r) => [r, r.you ? card.at(-1)! : field.extra(r.id, k)] as const);
    const best = Math.min(...scores.map(([, strokes]) => strokes)); left = scores.filter(([, strokes]) => strokes === best).map(([r]) => r);
  }
  const r = rng((t.seed ^ 0x17a6c) >>> 0), won = left[(r() * left.length) | 0];
  for (const l of leaders) { l.place = l === won ? 1 : 2; l.tied = l !== won && leaders.length > 2; }
}
/** Continue the same seeded event without playing the remaining holes of its current round. */
export function simulateCareerRound(c: Career): boolean {
  const t = c.active;
  if (!t || !t.career || t.extra) return false;
  const e = eventForTour(t), holes = careerCourseHoles(t.course, t.tee), day = t.day, played = t.round?.scores ?? [];
  const sim = careerCard(e, holes, t, c.player, 0, -1, day), card = [...played, ...sim.slice(played.length)];
  const field = new Field(e, holes, t), rows = field.board(card, 0, true), me = rows.find((r) => r.you)!;
  t.career.simulated = true;
  if (e.rounds === 4 && day === 1 && me.total > field.cut) return !!applyCareerResult(c, t, 'cut', rows) && saveCareer(c);
  if (day === e.rounds - 1) { settleSimulatedTie(t, rows); return !!applyCareerResult(c, t, 'simulated', rows) && saveCareer(c); }
  t.past.push(me.today); t.day++; t.round = null; t.at = Date.now(); return saveCareer(c);
}

/** All simulated results use the same course, independent rival cards, cut and player skill as live play. */
export function simulateCareer(c: Career): boolean {
  const e = currentEvent(c); if (!e || c.active || eligibility(c, e)) return false;
  const t = careerTournament(c, e), event = eventForTour(t), holes = careerCourseHoles(t.course, t.tee), par = holes.reduce((n, h) => n + h.par, 0);
  const scores = (day: number) => careerCard(event, holes, t, c.player, 0, -1, day);
  for (let day = 0; day < event.rounds; day++) {
    t.day = day; const card = scores(day), field = new Field(event, holes, t), rows = field.board(card, 0, true), me = rows.find((r) => r.you)!;
    if (event.rounds === 4 && day === 1 && me.total > field.cut) return !!applyCareerResult(c, t, 'cut', rows) && saveCareer(c);
    if (day === event.rounds - 1) {
      settleSimulatedTie(t, rows);
      return !!applyCareerResult(c, t, 'simulated', rows) && saveCareer(c);
    }
    t.past.push(card.reduce((n, s) => n + s, 0) - par);
  }
  return false;
}
export function withdrawCareer(c: Career): boolean {
  return !!c.active && !!applyCareerResult(c, c.active, 'withdrawn') && saveCareer(c);
}
export function nextCareerLevel(c: Career): CareerLevel {
  if (c.mode !== 'full' || c.level === 'professional') return c.level;
  const q = c.history.find((r) => r.season === c.season && r.event.qualifying);
  const promoted = q && (q.status === 'played' || q.status === 'simulated') && q.place !== null && q.place <= 10;
  // Local success earns a chance at qualifying, never a direct bypass to the next tour.
  if (muniLadder(c)) return municipalWins(c) >= MUNI_WINS_REQUIRED && promoted ? 'developmental' : 'amateur';
  const merit = playedThisSeason(c).length >= 4 && standings(c).find((r) => r.id === -1)!.rank <= 5;
  return promoted || merit ? (league(c.level) === 0 ? 'developmental' : 'professional') : c.level;
}
export function nextCareerSeason(c: Career): boolean {
  if (currentEvent(c) || c.active) return false;
  c.level = nextCareerLevel(c); c.season++; c.worldHistory = c.worldHistory.filter((r) => r.season >= c.season - 1); c.cursor = 0; c.schedule = careerSchedule(c.mode, c.level, c.region, c.season);
  return saveCareer(c);
}
export function careerStats(c: Career) {
  const results = c.history.filter((r) => r.status !== 'skipped'), wins = results.filter((r) => r.place === 1 && ['played', 'simulated'].includes(r.status));
  const majors = majorOrder.map((major) => ({ major, count: wins.filter((r) => r.event.major === major).length }));
  const refreshmentCents = results.reduce((n, r) => n + (r.refreshmentCents ?? 0), 0) + (c.active?.career?.refreshments?.cents ?? 0);
  const earnings = results.reduce((n, r) => n + r.earnings, 0), sponsorship = results.reduce((n, r) => n + r.sponsorship, 0), expenses = results.reduce((n, r) => n + r.cost, 0);
  // Career payouts are fictional game currency; no actual purchases or transfers.
  return { starts: results.length, wins: wins.length, cuts: results.filter((r) => r.status === 'cut').length, majors, earnings, expenses,
    sponsorship, refreshmentCents, cashCents: careerCash(c), upgradeCents: upgradeTotal(c.upgrades), net: earnings + sponsorship - expenses, grandSlam: majors.every((m) => m.count > 0), topTens: results.filter((r) => r.place !== null && r.place <= 10 && r.status !== 'cut').length };
}
