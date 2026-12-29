import { playerBy } from '../src/physics/player';
import { ITEMS } from '../src/physics/refreshment';
import { recordRefreshment, roundSpending, refreshmentQuote, ROUND_ALLOWANCE, PRO_START_CASH, START_CASH, MAX_UPGRADE, UPGRADE_CATALOG, type Upgrades, careerCash, careerHandicap, performanceAllowance, allowanceTotal, eventEntryFee, entryFeeTotal, purchaseUpgrade, upgradeCost, upgradeLevel, upgradedPlayer, upgradeSimulation } from '../src/tour/careerSpending';
import { beforeEach, describe, expect, it } from 'vitest';
import { careerLeaderboard, applyCareerResult, careerCourseHoles, careerSchedule, careerStats, careerTournament, currentEvent, eligibility, enterCareer, finishCareerTour, municipalWins, newCareer, nextCareerLevel, nextCareerSeason, simulateCareer, simulateCareerRound, skipCareer, standings, withdrawCareer } from '../src/tour/career';
import { loadCareer, saveCareer, type Career, type CareerMode } from '../src/tour/careerState';
import { eventForTour, Field, loadTour, newTour, saveTour, type Row } from '../src/tour/tournament';
import { eventOf } from '../src/tour/events';
const storage = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v), removeItem: (k: string) => storage.delete(k) };
const start = (mode: CareerMode = 'majors', rounds: 1 | 2 | 4 = 1) => newCareer({ mode, rounds, player: 'jaylen', region: 'southwest', name: 'Test Player' }, 98765);
beforeEach(() => storage.clear());

describe('career schedules and progression', () => {
  it('has four majors, 12 condensed events and 24 full professional events in 32 weeks', () => {
    for (let y = 1; y <= 8; y++) for (const [mode, n] of [['majors', 4], ['tour', 12], ['full', 24]] as const) {
      const s = careerSchedule(mode, 'professional', 'southwest', y);
      expect(s).toHaveLength(n); expect(new Set(s.map((e) => e.id)).size).toBe(n);
      expect(new Set(s.map((e) => e.course)).size).toBe(n);
      expect(s.filter((e) => e.major).map((e) => e.major)).toEqual(['masters', 'pga', 'us-open', 'open']);
      expect(s.find((e) => e.major === 'masters')!.course).toBe('augusta');
      expect(s.every((e, i) => e.week <= 32 && (!i || e.week > s[i - 1].week))).toBe(true);
    }
    expect(careerSchedule('majors', 'professional', 'southwest', 2).find((e) => e.major === 'open')!.course).toBe('royal-portrush');
  });
  it('offers amateur and developmental qualifiers in each region', () => {
    for (const region of ['southwest', 'great-plains', 'international'] as const) for (const [level, n] of [['amateur', 9], ['developmental', 12]] as const) {
      const s = careerSchedule('full', level, region, 1);
      expect(s).toHaveLength(level === 'amateur' && region === 'southwest' ? 8 : n); expect(s.at(-1)?.qualifying).toBe(true); expect(s.at(-1)?.week).toBe(32);
      expect(s.every((e) => careerCourseHoles(e.course, '').length > 0)).toBe(true);
    }
  });
  it('requires municipal wins to unlock Q School; promotes only at season end', () => {
    const c = start('full'); saveCareer(c);
    while (!currentEvent(c)!.qualifying) expect(skipCareer(c)).toBe(true);
    expect(eligibility(c)).toContain('municipal'); expect(enterCareer(c)).toBeNull();
    expect(skipCareer(c)).toBe(true); expect(nextCareerSeason(c)).toBe(true); expect(c.level).toBe('amateur');
    // Played victories qualify through performance, not skipped events.
    while (!currentEvent(c)!.qualifying) {
      const t = careerTournament(c, currentEvent(c)!); const event = eventForTour(t), holes = careerCourseHoles(t.course, t.tee);
      const rows = new Field(event, holes, t).board(holes.map((h) => Math.max(2, h.par - 2)), 0, true);
      expect(applyCareerResult(c, t, 'played', rows, { place: 1, won: true })).not.toBeNull();
    }
    expect(eligibility(c)).toBeNull();
    const q = careerTournament(c, currentEvent(c)!);
    const rows = new Field(eventForTour(q), careerCourseHoles(q.course, q.tee), q).board(careerCourseHoles(q.course, q.tee).map(() => 2), 0, true);
    applyCareerResult(c, q, 'played', rows, { place: 1, won: true });
    expect(c.level).toBe('amateur'); expect(nextCareerSeason(c)).toBe(true); expect(c.level).toBe('developmental');
    expect(c.schedule.length).toBe(12);
  });
  it('keeps major career records across seasons and can complete a grand slam', () => {
    const c = start();
    for (let i = 0; i < 4; i++) {
      const t = careerTournament(c, currentEvent(c)!), holes = careerCourseHoles(t.course, t.tee);
      const rows = new Field(eventForTour(t), holes, t).board(holes.map(() => 2), 0, true);
      applyCareerResult(c, t, 'played', rows, { place: 1, won: true });
    }
    expect(careerStats(c)).toMatchObject({ wins: 4, grandSlam: true, starts: 4 });
    expect(nextCareerSeason(c)).toBe(true); expect(c.season).toBe(2); expect(careerStats(c).wins).toBe(4);
  });
});

describe('career tournament integration', () => {
  it('retains a fixed roster independent of player handicap across events and seasons', () => {
    const c = start('tour', 4), t = careerTournament(c, currentEvent(c)!), holes = careerCourseHoles(t.course, t.tee), e = eventForTour(t);
    const a = new Field(e, holes, t), b = new Field(e, holes, { ...t, player: 'trevor' });
    expect(a.rivals).toEqual(b.rivals);
    expect(new Set(a.rivals.map((q) => q.name)).size).toBe(a.rivals.length);
    const next = careerTournament(c, c.schedule[1]), byId = new Map(t.career!.field.map((q) => [q.id, q]));
    for (const q of next.career!.field) if (byId.has(q.id)) expect(q).toEqual(byId.get(q.id));
  });
  it('keeps career save and standalone tournament save isolated, even on the same course', () => {
    const c = start(), e = currentEvent(c)!; saveCareer(c);
    const holes = careerCourseHoles(e.course, 'middle'), vanilla = newTour(e.course, eventOf(e.course), { format: 'full', rivals: 'level', player: 'grace', tee: 'middle' }, holes, 11);
    saveTour(e.course, vanilla);
    const t = enterCareer(c)!; expect(t).not.toBeNull(); t.round = { player: t.player, part: 'all', tee: t.tee, ground: 'normal', level: 'fair', pins: holes.map(() => 'middle'), scores: [4, 5], day: { id: 'sunny', start: 9, pace: .25, luck: [.5,.5,.5,.5] } };
    saveTour(t.course, t);
    const kept = loadCareer()!;
    expect(kept.active?.round?.scores).toEqual([4, 5]); expect(loadTour(e.course, eventOf(e.course), holes.length)?.seed).toBe(11);
    expect(skipCareer(kept)).toBe(false); expect(simulateCareer(kept)).toBe(false);
    expect(enterCareer(kept)?.seed).toBe(t.seed);
    const rows = new Field(eventForTour(t), careerCourseHoles(t.course, t.tee), t).board(holes.map(() => 2), 0, true);
    expect(finishCareerTour(t, 'played', rows, { place: 1, won: true })).toBe(true);
    expect(finishCareerTour(t, 'played', rows, { place: 1, won: true })).toBe(false);
    expect(loadCareer()?.cursor).toBe(1); expect(loadCareer()?.active).toBeNull(); expect(loadCareer()?.history).toHaveLength(1);
    saveTour(t.course, t); expect(loadCareer()?.active).toBeNull(); expect(loadTour(e.course, eventOf(e.course), holes.length)?.seed).toBe(11);
  });
  it('simulates only the remaining holes and preserves scores already played', () => {
    const c = start('majors', 2); saveCareer(c); const t = enterCareer(c)!;
    const holes = careerCourseHoles(t.course, t.tee);
    t.round = { player: t.player, part: 'all', tee: t.tee, ground: 'normal', level: 'fair', pins: holes.map(() => 'middle'), scores: [8, 9], day: { id: 'sunny', start: 9, pace: .25, luck: [.5,.5,.5,.5] } };
    saveTour(t.course, t); const resumed = loadCareer()!;
    expect(simulateCareerRound(resumed)).toBe(true); expect(resumed.active?.day).toBe(1);
    expect(resumed.active?.career?.simulated).toBe(true); expect(resumed.active?.past).toHaveLength(1); expect(resumed.active?.round).toBeNull();
    expect(simulateCareerRound(resumed)).toBe(true); expect(resumed.history[0].status).toBe('simulated'); expect(resumed.history[0].rounds).toBe(2);
  });
  it('scores skipped and cut events fairly, tracks withdrawals, and advances only once', () => {
    const c = start(); saveCareer(c); expect(skipCareer(c)).toBe(true);
    expect(c.history[0]).toMatchObject({ status: 'skipped', points: 0, earnings: 0, cost: 0 });
    expect(c.history[0].field.length).toBeGreaterThan(0);
    const t = enterCareer(c)!; expect(withdrawCareer(c)).toBe(true);
    expect(c.history[1].status).toBe('withdrawn'); expect(finishCareerTour(t, 'withdrawn')).toBe(false);
    expect(c.cursor).toBe(2);
  });
  it('runs independent simulated careers with reliable results for multiple seasons', () => {
    const run = (mode: CareerMode): Career => {
      const c = start(mode, 4);
      for (let season = 1; season <= 3; season++) {
        saveCareer(c);
        while (currentEvent(c)) {
          const n = c.cursor;
          const ok = eligibility(c) ? skipCareer(c) : simulateCareer(c);
          expect(ok).toBe(true); expect(c.cursor).toBe(n + 1);
        }
        expect(standings(c, true).every((r) => Number.isFinite(r.points))).toBe(true); expect(nextCareerSeason(c)).toBe(true);
      }
      return c;
    };
    const a = run('tour'), b = run('tour');
    expect(a.history).toEqual(b.history); expect(a.history).toHaveLength(36);
    const full = run('full'); expect(full.worldHistory.length).toBeGreaterThanOrEqual(20); expect(full.worldHistory.every((r) => r.season === 3)).toBe(true);
    expect(full.history.every((r) => r.points >= 0 && r.earnings >= 0 && r.cost >= 0)).toBe(true);
    expect(loadCareer()?.season).toBe(4);
  });
  it('does not give a missed-cut player prize money', () => {
    const c = start('majors', 4); saveCareer(c); const t = enterCareer(c)!;
    const rows: Row[] = new Field(eventForTour(t), careerCourseHoles(t.course, t.tee), t).board(Array(18).fill(9), 0, true);
    expect(finishCareerTour(t, 'cut', rows)).toBe(true);
    expect(loadCareer()?.history[0]).toMatchObject({ status: 'cut', earnings: 0, points: 0 });
  });
});

describe('expanded championship rotation', () => {
  it('visits each requested host without making unrequested U.S. Open additions or repeating a course in a season', () => {
    const byMajor = new Map<string, Set<string>>();
    for (let season = 1; season <= 40; season++) {
      const s = careerSchedule('full', 'professional', 'southwest', season);
      expect(s).toHaveLength(24); expect(new Set(s.map(e => e.course)).size).toBe(24);
      for (const e of s) if (e.major) {
        if (!byMajor.has(e.major)) byMajor.set(e.major, new Set());
        byMajor.get(e.major)!.add(e.course);
      }
    }
    expect([...byMajor.get('pga')!].sort()).toEqual(['bethpage-black', 'oakmont', 'southern-hills', 'tpc-sawgrass', 'tpc-scottsdale']);
    expect([...byMajor.get('us-open')!].sort()).toEqual(['oakmont', 'pebble-beach', 'pinehurst-2', 'shinnecock']);
    expect([...byMajor.get('open')!].sort()).toEqual(['royal-county-down', 'royal-portrush', 'st-andrews']);
  });
});


describe('Full Career municipal ladder', () => {
  const record = (c: Career, place: number, simulated = false) => {
    const e = currentEvent(c)!, t = careerTournament(c, e), holes = careerCourseHoles(t.course,t.tee);
    const rows = new Field(eventForTour(t),holes,t).board(holes.map(h=>Math.max(2,h.par-1)),0,true);
    return applyCareerResult(c,t,simulated?'simulated':'played',rows,{place,won:place===1});
  };
  it('requires choosing one of two regions and all new amateur events are local municipal golf', () => {
    const mk = (region: 'southwest'|'great-plains'|'international', mode: CareerMode='full') =>
      newCareer({ mode, rounds:1, player:'jaylen', region, name:'Test' },22);
    expect(()=>mk('international')).toThrow('Choose New Mexico or the Great Plains');
    expect(mk('international','majors').level).toBe('professional');
    const nm=mk('southwest'), gp=mk('great-plains');
    expect(nm.schedule.filter(e=>!e.qualifying).map(e=>e.course).sort()).toEqual(['arroyo-del-oso','dam9','ladera','ladera-executive','los-altos','los-altos-short','puerto-del-sol']);
    expect(gp.schedule.filter(e=>!e.qualifying).every(e=>['lafortune-par3','lafortune','arthur-b-sim','bailey-ranch','south-lakes','tex-consolver','auburn-hills','macdonald','blackjack-ridge'].includes(e.course))).toBe(true);
    expect(nm.schedule.at(-1)?.course).toBe('unm-championship');
    expect(gp.schedule.at(-1)?.course).toBe('auburn-hills');
  });
  it('does not let consistent top finishes replace municipal victories', () => {
    const c=start('full'); saveCareer(c);
    while(!currentEvent(c)!.qualifying) record(c,2);
    expect(municipalWins(c)).toBe(0);
    expect(standings(c).find(r=>r.id===-1)!.rank).toBeLessThanOrEqual(5);
    expect(eligibility(c)).toContain('0/2'); expect(enterCareer(c)).toBeNull(); expect(simulateCareer(c)).toBe(false);
    expect(skipCareer(c)).toBe(true); expect(nextCareerLevel(c)).toBe('amateur');
  });
  it('counts different municipal facilities, preserves earned wins across seasons, and requires a successful qualifier', () => {
    const c=start('full'); saveCareer(c);
    // Dam 9 and Arroyo del Oso belong to the same municipal facility.
    while(!currentEvent(c)!.qualifying) {
      const id=currentEvent(c)!.course;
      if(id==='dam9'||id==='arroyo-del-oso') record(c,1,true); else skipCareer(c);
    }
    expect(municipalWins(c)).toBe(1); expect(eligibility(c)).toContain('1/2');
    expect(skipCareer(c)).toBe(true); expect(nextCareerSeason(c)).toBe(true);
    expect(municipalWins(c)).toBe(1);
    while(!currentEvent(c)!.qualifying) {
      if(currentEvent(c)!.course==='los-altos') record(c,1); else skipCareer(c);
    }
    expect(municipalWins(c)).toBe(2); expect(eligibility(c)).toBeNull();
    // Two wins earn a chance at Q School, not a tour card.
    record(c,11); expect(nextCareerLevel(c)).toBe('amateur'); expect(nextCareerSeason(c)).toBe(true);
    while(!currentEvent(c)!.qualifying) skipCareer(c);
    expect(eligibility(c)).toBeNull(); record(c,10);
    expect(nextCareerLevel(c)).toBe('developmental'); expect(nextCareerSeason(c)).toBe(true);
    expect(c.level).toBe('developmental');
  });
  it('keeps an already-entered qualifier resumable without granting unearned promotion', () => {
    const c=start('full'); saveCareer(c);
    while(!currentEvent(c)!.qualifying) skipCareer(c);
    c.active=careerTournament(c,currentEvent(c)!); saveCareer(c);
    expect(enterCareer(c)?.career?.eventId).toBe(currentEvent(c)!.id);
    record(c,1); expect(nextCareerLevel(c)).toBe('amateur');
  });
});

describe('career refreshments', () => {
  it('covers inexpensive essentials up to a fresh daily allowance but never alcohol or expensive meals', () => {
    const c = start('full', 4), t = careerTournament(c, currentEvent(c)!);
    const entry = t.career!;
    const chips = ITEMS.get('crisps')!, coffee = ITEMS.get('coffee')!, beer = ITEMS.get('beer')!, burger = ITEMS.get('burger')!;
    expect(recordRefreshment(entry, 0, chips, 2, '$')).toBe(0);
    expect(recordRefreshment(entry, 0, coffee, 2, '$')).toBe(0);
    expect(recordRefreshment(entry, 0, beer, 5, '$')).toBe(500);
    expect(recordRefreshment(entry, 0, burger, 12, '$')).toBe(1200);
    expect(recordRefreshment(entry, 0, coffee, 10, '$')).toBe(200); // eight dollars left
    expect(roundSpending(entry, 0)).toMatchObject({ cents: 1900, allowanceUsed: ROUND_ALLOWANCE });
    expect(refreshmentQuote(entry, 0, chips, 2, '$').charge).toBe(200);
    expect(recordRefreshment(entry, 1, coffee, 4, '£')).toBe(0);
    expect(roundSpending(entry, 1)).toMatchObject({ cents: 1900, allowanceUsed: 520 });
    expect(refreshmentQuote(entry, 1, beer, 850, '¥').charge).toBe(578);
    expect(refreshmentQuote(entry, 1, beer, 6, '£').covered).toBe(0);
  });
  it('persists spending across save, simulation, withdrawal and final results without double billing', () => {
    const c = start('majors', 2); saveCareer(c); const t = enterCareer(c)!;
    expect(careerStats(start('full')).cashCents).toBe(START_CASH);
    expect(careerStats(c).cashCents).toBe(PRO_START_CASH - 10000);
    recordRefreshment(t.career!, 0, ITEMS.get('beer')!, 7, '$');
    saveTour(t.course, t); const saved = loadCareer()!;
    expect(careerStats(saved)).toMatchObject({ refreshmentCents: 700, cashCents: PRO_START_CASH - 10000 - 700, net: 0 });
    expect(simulateCareerRound(saved)).toBe(true);
    const resumed = loadCareer()!;
    expect(resumed.active?.day).toBe(1); expect(roundSpending(resumed.active!.career!, 1).allowanceUsed).toBe(0);
    recordRefreshment(resumed.active!.career!, 1, ITEMS.get('burger')!, 15, '$');
    saveTour(t.course, resumed.active!);
    const after = loadCareer()!;
    expect(withdrawCareer(after)).toBe(true);
    const finished = loadCareer()!;
    expect(finished.history[0].refreshmentCents).toBe(2200);
    expect(careerStats(finished)).toMatchObject({ refreshmentCents: 2200, net: -2500, cashCents: PRO_START_CASH - 10000 - 2200 });
    expect(finishCareerTour(t, 'withdrawn')).toBe(false);
    expect(careerStats(loadCareer()!).refreshmentCents).toBe(2200);
  });
});

describe('career discretionary development', () => {
  it('spends a shared allowance on upgrades, with no effect on purse earnings or ordinary golfers', () => {
    const c = start('full'), base = playerBy(c.player);
    expect(purchaseUpgrade(c, 'swing')).toBe(true);
    expect(careerCash(c)).toBe(START_CASH - upgradeCost('swing', 0));
    expect(purchaseUpgrade(c, 'swing')).toBe(true);
    expect(purchaseUpgrade(c, 'driver')).toBe(false);
    expect(upgradeLevel(c.upgrades, 'swing')).toBe(2);
    expect(upgradedPlayer(base, c.upgrades).aim).toBeLessThan(base.aim);
    expect(playerBy(c.player)).toEqual(base);
    expect(upgradeSimulation(c.upgrades).strokes).toBeGreaterThan(0);
    expect(careerStats(c).net).toBe(0);
    saveCareer(c); const t = enterCareer(c)!;
    expect(t.career?.upgrades).toEqual({ swing: 2 });
    expect(purchaseUpgrade(c, 'putting')).toBe(false);
    expect(loadCareer()?.active?.career?.upgrades).toEqual({ swing: 2 });
  });
  it('grants performance allowances only for entered events, rolls over the balance and keeps premium purchases meaningful', () => {
    const c = start('full'); saveCareer(c);
    expect(skipCareer(c)).toBe(true); expect(careerCash(c)).toBe(START_CASH);
    const t = enterCareer(c)!;
    recordRefreshment(t.career!, 0, ITEMS.get('beer')!, 10, '$'); saveTour(t.course, t);
    const resumed = loadCareer()!; expect(simulateCareerRound(resumed)).toBe(true);
    expect(careerCash(resumed)).toBe(START_CASH + performanceAllowance(resumed.history.at(-1)!) - 1000);
    const balance = careerCash(resumed); while (currentEvent(resumed)) expect(skipCareer(resumed)).toBe(true);
    expect(nextCareerSeason(resumed)).toBe(true); expect(careerCash(resumed)).toBe(balance);
  });
});

describe('career public leaderboard eligibility', () => {
  it('tags every career event for optional posting, and distinguishes majors by event rather than venue', () => {
    const c = start('full');
    for (const level of ['amateur','developmental','professional'] as const) {
      c.level = level;
      for (const e of careerSchedule('full', level, c.region, c.season)) {
        const t = careerTournament(c, e);
        expect(careerLeaderboard(t)?.careerEvent).toBe(e.name);
        expect(careerLeaderboard(t)?.careerMajor).toBe(e.major);
      }
    }
    const major = careerSchedule('full','professional',c.region,1).find(e => e.major === 'masters')!;
    const ordinary = careerTournament(c, { ...major, major: undefined, name: 'Regular tour event' });
    expect(careerLeaderboard(ordinary)).toEqual({careerEvent:'Regular tour event',careerUpgradeLevels:0,careerHandicap:playerBy(ordinary.player).hcp});
    expect(careerLeaderboard({ ...ordinary, career: undefined })).toBeNull();
  });
  it('tags all four Grand Slam events and includes upgrade levels transparently', () => {
    const c = start('majors'); c.upgrades = { driver: 1, putting: 2 };
    for (const e of c.schedule) {
      const t = careerTournament(c,e);
      expect(careerLeaderboard(t)).toEqual({ careerEvent:e.name, careerMajor: e.major, careerUpgradeLevels: 3, careerHandicap:careerHandicap(playerBy(t.player).hcp,c.upgrades) });
    }
  });
});

describe('elite career development', () => {
  it('keeps per-level gains unchanged through five tiers and caps at five', () => {
    const base = playerBy('grace'), one = upgradedPlayer(base, { driver: 1, swing: 1 });
    expect(one.long / base.long).toBeCloseTo(1.015);
    expect(one.aim / base.aim).toBeCloseTo(.96);
    expect(MAX_UPGRADE).toBe(5);
    const max = Object.fromEntries(Object.keys(UPGRADE_CATALOG).map(id => [id, MAX_UPGRADE])) as Upgrades;
    const p = upgradedPlayer(base, max);
    expect(p.long / base.long).toBeCloseTo(1.075);
    expect(p.aim / base.aim).toBeCloseTo(.96 ** 5);
    expect(upgradeLevel({ driver: 9 }, 'driver')).toBe(5);
    const c = start('full'); c.upgrades = max;
    expect(purchaseUpgrade(c, 'driver')).toBe(false);
    expect(upgradeSimulation(max).strokes * 18).toBeCloseTo(7.56);
    expect(careerHandicap(0,max)).toBe(-7.6);
    expect(careerHandicap(0,{driver:3})).toBe(-.5);
    expect(careerHandicap(0,{putting:3})).toBe(-.9);
    c.level = 'professional'; const e = careerSchedule('full', c.level, c.region, c.season).find(e => e.major)!;
    expect(careerLeaderboard(careerTournament(c, e))?.careerUpgradeLevels).toBe(35);
  });
});

describe('discretionary performance rewards', () => {
  it('pays progressively more for stronger finishes on each circuit, without paying skips or withdrawals', () => {
    for (const [level, base] of [['amateur', 6000], ['developmental', 12000], ['professional', 20000]] as const) {
      const e = careerSchedule('full', level, 'southwest', 1)[0];
      for (const [place, multiplier] of [[1,3],[2,2],[3,2],[4,1.5],[10,1.5],[11,1.25],[20,1.25],[21,1],[40,1]] as const) {
        expect(performanceAllowance({ event: e, status: 'played', place })).toBe(base * multiplier);
        expect(performanceAllowance({ event: e, status: 'simulated', place })).toBe(base * multiplier);
      }
      expect(performanceAllowance({ event: e, status: 'cut', place: 2 })).toBe(0);
      for (const status of ['skipped','withdrawn'] as const) expect(performanceAllowance({ event: e, status, place: null })).toBe(0);
    }
  });
  it('uses saved finish records exactly once and leaves earnings and sponsorship unchanged', () => {
    const c = start('full');
    for (let i = 0; i < 2; i++) {
      const t = careerTournament(c, currentEvent(c)!);
      const event = eventForTour(t), holes = careerCourseHoles(t.course, t.tee);
      const rows = new Field(event, holes, t).board(holes.map(() => 2), 0, true);
      expect(applyCareerResult(c, t, 'played', rows, { place: i === 0 ? 1 : 10, won: i === 0 })).not.toBeNull();
    }
    expect(allowanceTotal(c)).toBe(27000);
    expect(careerCash(c)).toBe(START_CASH + 27000);
    expect(careerStats(c)).toMatchObject({ earnings: 0, sponsorship: 0, net: -100 });
    saveCareer(c); expect(careerCash(loadCareer()!)).toBe(START_CASH + 27000);
  });
});

describe('career entry fees', () => {
  it('keeps municipal events free and charges qualifying and higher circuits', () => {
    expect(eventEntryFee({ level:'amateur' })).toBe(0);
    expect(eventEntryFee({ level:'amateur', qualifying:true })).toBe(5000);
    expect(eventEntryFee({ level:'developmental' })).toBe(5000);
    expect(eventEntryFee({ level:'developmental', qualifying:true })).toBe(10000);
    expect(eventEntryFee({ level:'professional' })).toBe(10000);
  });
  it('charges once on entry, preserves fees on withdrawal and does not charge a skipped event', () => {
    const c = start('majors'); saveCareer(c);
    expect(skipCareer(c)).toBe(true); expect(entryFeeTotal(c)).toBe(0);
    const t = enterCareer(c)!;
    expect(entryFeeTotal(loadCareer()!)).toBe(10000);
    const resumed = loadCareer()!; expect(enterCareer(resumed)?.seed).toBe(t.seed);
    expect(entryFeeTotal(resumed)).toBe(10000);
    expect(withdrawCareer(resumed)).toBe(true);
    expect(entryFeeTotal(loadCareer()!)).toBe(10000);
    expect(careerCash(loadCareer()!)).toBe(PRO_START_CASH-10000);
    expect(allowanceTotal(loadCareer()!)).toBe(0);
  });
  it('charges a simulated event once and records no missed-cut reward, allowing debt to be earned back', () => {
    const c = start('majors'); c.upgrades = { driver:5 }; saveCareer(c);
    expect(careerCash(c)).toBeLessThan(0);
    const t = enterCareer(c)!; expect(t).toBeTruthy(); expect(purchaseUpgrade(c,'putting')).toBe(false);
    expect(applyCareerResult(c, t, 'cut')).toMatchObject({ entryFeeCents:10000, status:'cut' });
    expect(entryFeeTotal(c)).toBe(10000); expect(allowanceTotal(c)).toBe(0);
    saveCareer(c); const before = careerCash(c);
    expect(simulateCareer(c)).toBe(true);
    expect(entryFeeTotal(c)).toBe(20000);
    expect(careerCash(c)).toBe(before-10000+performanceAllowance(c.history.at(-1)!));
  });
});
