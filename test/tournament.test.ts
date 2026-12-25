import { beforeEach, describe, expect, it } from 'vitest';
import json from '../src/menu/menu-data.json';
import type { MenuData } from '../src/menu/data';
import { CARDS } from '../src/course/catalogue';
import { PLAYERS } from '../src/physics/player';
import { EVENTS } from '../src/tour/events';
import { Field, YOU, endDay, loadTour, newTour, pinsOn, saveTour, suddenDeath, type Tour, type TourHole } from '../src/tour/tournament';

const holesOf = (id: string): TourHole[] => (json as unknown as MenuData).courses[id].holes.map((h) => ({ par: h.par, yards: h.yards[h.yards.length >> 1] }));
const start = (id: string, seed: number, more: Partial<Parameters<typeof newTour>[2]> = {}): Tour => { const t = newTour(id, EVENTS[id], { format: 'full', rivals: 'level', player: 'scratch', tee: 'middle', ...more }, holesOf(id), seed); return t; };
const play = (t: Tour, scores: number[]) => { t.round = { player: t.player, tee: t.tee, part: 'all', day: { id: 'sunny', start: 9, pace: 0.25, luck: [0.5, 0.5, 0.5, 0.5] }, ground: 'normal', level: 'fair', pins: scores.map(() => 'middle'), scores }; };
const kept = new Map<string, string>(); (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } };
beforeEach(() => kept.clear());

describe('tournaments', () => {
  it('has an event for every course, each under its own name', () => { expect(Object.keys(EVENTS).sort()).toEqual(CARDS.map((c) => c.id).sort()); expect(new Set(Object.values(EVENTS).map((e) => e.name)).size).toBe(CARDS.length); });
  it('gives everybody a name of their own', () => { const f = new Field(EVENTS.augusta, holesOf('augusta'), start('augusta', 5)); expect(new Set(f.rivals.map((r) => r.short)).size).toBe(f.rivals.length); expect(new Set(f.rivals.map((r) => r.who)).size).toBe(f.rivals.length); });
  it('plays the same tournament again from the same seed', () => { const a = new Field(EVENTS.sandia, holesOf('sandia'), start('sandia', 9)), b = new Field(EVENTS.sandia, holesOf('sandia'), start('sandia', 9)); expect(a.board([4, 4], 0.4)).toEqual(b.board([4, 4], 0.4)); });
  it('suits its field to the golfer being played', () => {
    for (const id of Object.keys(EVENTS)) {
      const mean = (player: string) => { let n = 0, s = 0; for (let k = 0; k < 6; k++) { const f = new Field(EVENTS[id], holesOf(id), start(id, k * 31 + 1, { player })); for (const r of f.board([], 0, true)) if (!r.you) { s += (r.today * 18) / holesOf(id).length; n++; } } return s / n; }, all = PLAYERS.map((p) => mean(p.id));
      for (let i = 1; i < all.length; i++) expect(all[i], `${id} ${PLAYERS[i].id}`).toBeGreaterThan(all[i - 1]); expect(all[0], id).toBeGreaterThan(-9); expect(all[0], id).toBeLessThan(9); expect(all[5], id).toBeLessThan(42);
    }
  });
  it('gets harder with fiercer rivals', () => { const best = (rivals: 'relaxed' | 'level' | 'fierce') => { let s = 0; for (let k = 0; k < 20; k++) s += new Field(EVENTS.augusta, holesOf('augusta'), start('augusta', k + 1, { rivals })).board([], 0, true).find((r) => !r.you)!.total; return s / 20; }; expect(best('relaxed')).toBeGreaterThan(best('level')); expect(best('level')).toBeGreaterThan(best('fierce')); });
  it('starts the last round close behind the leader, who goes out after the player', () => {
    for (const id of ['augusta', 'cochiti']) for (let k = 1; k < 9; k++) { const t = start(id, k, { format: 'final' }), f = new Field(EVENTS[id], holesOf(id), t), rows = f.board([]); expect(t.day).toBe(EVENTS[id].rounds - 1); expect(rows.find((r) => r.you)!.total - rows[0].total).toBe(EVENTS[id].rounds === 4 ? 3 : 2); expect(f.rivals.find((r) => r.id === rows[0].id)!.ahead).toBeLessThanOrEqual(0); }
  });
  it('fills the board in as the player goes round, and never takes a hole back', () => {
    const t = start('prairie-dunes', 4), f = new Field(EVENTS['prairie-dunes'], holesOf('prairie-dunes'), t), pars = holesOf('prairie-dunes').map((h) => h.par); let was = new Map<number, number>();
    for (let n = 0; n <= 18; n++) for (const part of n < 18 ? [0, 0.5, 0.95] : [0]) { const rows = f.board(pars.slice(0, n), part), now = new Map(rows.map((r) => [r.id, r.thru])); for (const [id, k] of now) { expect(k).toBeGreaterThanOrEqual(was.get(id) ?? 0); expect(k).toBeLessThanOrEqual(18); } expect(now.get(YOU)).toBe(n); was = now; }
    expect(f.board(pars, 0, true).every((r) => r.thru === 18)).toBe(true);
  });
  it('shares places the way a leaderboard does', () => { const rows = new Field(EVENTS.augusta, holesOf('augusta'), start('augusta', 3)).board([], 0, true); rows.forEach((r, i) => { expect(r.place).toBeLessThanOrEqual(i + 1); if (i) expect(r.total).toBeGreaterThanOrEqual(rows[i - 1].total); expect(r.tied).toBe(rows.filter((q) => q.total === r.total).length > 1); }); });
  it('sends half the field home after two rounds of four', () => {
    const holes = holesOf('augusta'), pars = holes.map((h) => h.par), t = start('augusta', 12), first = new Field(EVENTS.augusta, holes, t); play(t, pars.map((p) => p - 1)); expect(endDay(t, first, EVENTS.augusta).what).toBe('next'); expect(t.day).toBe(1);
    const second = new Field(EVENTS.augusta, holes, t); play(t, pars); const out = endDay(t, second, EVENTS.augusta); expect(out.what).toBe('next'); const third = new Field(EVENTS.augusta, holes, t); expect(third.rivals.length).toBeLessThan(39); expect(third.rivals.length).toBeGreaterThan(18); expect(third.line).toBe(out.line);
    const bad = start('augusta', 12); play(bad, pars.map((p) => p + 3)); endDay(bad, new Field(EVENTS.augusta, holes, bad), EVENTS.augusta); play(bad, pars.map((p) => p + 3)); expect(endDay(bad, new Field(EVENTS.augusta, holes, bad), EVENTS.augusta).what).toBe('cut');
  });
  it('makes the pins harder every day', () => { expect([0, 1, 2, 3].map((d) => pinsOn(EVENTS.augusta, d))).toEqual(['easy', 'fair', 'hard', 'sunday']); expect([0, 1].map((d) => pinsOn(EVENTS.cochiti, d))).toEqual(['fair', 'hard']); });
  it('gives out tee times as in life: morning and afternoon change places before the cut, and leaders go last after it', () => {
    const holes = holesOf('augusta'), pars = holes.map((h) => h.par), tee = (t: Tour) => new Field(EVENTS.augusta, holes, t).tee;
    for (let k = 1; k < 12; k++) { const t = start('augusta', k), one = tee(t); t.day = 1; t.past = [0]; const two = tee(t); expect(one).toBeGreaterThan(7); expect(one < 11.5).toBe(two >= 12); expect(Math.max(one, two)).toBeLessThan(14); }
    const at = (total: number) => { const t = start('augusta', 3); t.day = 3; t.past = [total, 0, 0]; play(t, pars); return tee(t); }; expect(at(-60)).toBeCloseTo(13.6); expect(at(-60)).toBeGreaterThan(at(15)); expect(at(15)).toBeGreaterThanOrEqual(at(60)); expect(at(60)).toBeGreaterThan(9);
  });
  it('is won by the lowest score, and settles a tie by sudden death', () => {
    const holes = holesOf('dam9'), t = start('dam9', 8), f = new Field(EVENTS.dam9, holes, t), best = f.board([], 0, true).find((r) => !r.you)!, pars = holes.map((h) => h.par), make = (over: number) => pars.map((p, i) => p + (i === 0 ? over : 0));
    play(t, make(best.total - 1)); expect(endDay(t, f, EVENTS.dam9).what).toBe('won'); play(t, make(best.total + 1)); expect(endDay(t, f, EVENTS.dam9).what).toBe('over');
    play(t, make(best.total)); expect(endDay(t, f, EVENTS.dam9).what).toBe('playoff'); const theirs = f.extra(t.extra!.ids[0], 0); expect(suddenDeath(t, f, theirs).what).toBe('again'); expect(suddenDeath(t, f, 1).what).toBe('won'); t.extra!.played = 0; expect(suddenDeath(t, f, 12).what).toBe('lost');
  });
  it('can be won, but not every week', () => {
    // A player who does just what the field does on average should win now and then from three back.
    let wins = 0; const N = 300, id = 'augusta', holes = holesOf(id); for (let k = 0; k < N; k++) { const t = start(id, k + 1, { format: 'final', rivals: 'relaxed' }), f = new Field(EVENTS[id], holes, t), twin = new Field(EVENTS[id], holes, start(id, k + 9999, { format: 'final', rivals: 'level' })).rivals[0]; play(t, twin.cards[3]); if (['won', 'playoff'].includes(endDay(t, f, EVENTS[id]).what)) wins++; }
    expect(wins / N).toBeGreaterThan(0.08); expect(wins / N).toBeLessThan(0.5);
  });
  it('comes back as it was left, and ignores nonsense', () => {
    const t = start('dam9', 8); saveTour('dam9', t); expect(loadTour('dam9', EVENTS.dam9, 9)).toMatchObject({ seed: 8, day: 0, round: null }); play(t, [4, 5, 3]); t.round!.pins = Array(9).fill('middle'); saveTour('dam9', t); expect(loadTour('dam9', EVENTS.dam9, 9)!.round!.scores).toEqual([4, 5, 3]);
    kept.set('veeter-tour-dam9', '{"course":"dam9","seed":"x"}'); expect(loadTour('dam9', EVENTS.dam9, 9)).toBeNull(); kept.set('veeter-tour-dam9', 'nope'); expect(loadTour('dam9', EVENTS.dam9, 9)).toBeNull(); saveTour('dam9', null); expect(loadTour('dam9', EVENTS.dam9, 9)).toBeNull();
  });
});
