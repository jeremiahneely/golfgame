import { describe, expect, it } from 'vitest';
import { GRACE, VERSION, standing, type Setup } from '../src/net/protocol';
import { Room, setupFrom } from '../worker/room';

const setup: Setup = { course: 'dam9', part: 'all', tee: 'middle', time: 'morning', weather: 'forecast', pins: 'fair', ground: 'normal', seed: 7, pars: [4, 3, 5] };
const join = (r: Room, name: string, now = 0) => r.join({ k: 'join', version: VERSION, token: `${name}-0123456789abcdef`, name, golfer: 'scratch' }, now);
/** A room with these people in it, already on the first tee. */
const playing = (...names: string[]) => { const r = Room.open('ABCDE', 0); for (const n of names) join(r, n); r.take(0, { k: 'setup', setup }, 0); r.take(0, { k: 'start' }, 0); return r; };
const score = (r: Room, seat: number, strokes: number, now = 0, hole = r.data.hole) => r.take(seat, { k: 'score', hole, strokes, picked: false }, now);
const scores = (r: Room) => r.data.seats.map((s) => s.scores);

describe('a room for friends', () => {
  it('seats four, turns away a fifth, and gives nobody the same name', () => {
    const r = Room.open('ABCDE', 0); expect(['Ann', 'ann', '', 'Dee'].map((n, i) => r.join({ k: 'join', version: VERSION, token: `${i}-0123456789abcdef`, name: n, golfer: 'scratch' }, 0))).toEqual([0, 1, 2, 3].map((seat) => ({ seat })));
    expect(r.data.seats.map((s) => s.name)).toEqual(['Ann', 'ann 2', 'Player 3', 'Dee']); expect(join(r, 'Eve')).toEqual({ why: 'full' });
    r.leave(1, 0); expect(join(r, 'Eve')).toEqual({ seat: 1 });
  });
  it('turns away other versions and nonsense', () => {
    const r = Room.open('ABCDE', 0); expect(r.join({ k: 'join', version: VERSION + 1, token: '0123456789abcdef', name: 'x', golfer: 'scratch' }, 0)).toEqual({ why: 'version' }); expect(r.join({ k: 'join', version: VERSION, token: 'short', name: 'x', golfer: 'scratch' }, 0)).toEqual({ why: 'bad' });
    expect(setupFrom({ ...setup, course: '<b>' })).toBeNull(); expect(setupFrom({ ...setup, pars: [4, 99] })).toBeNull(); expect(setupFrom({ ...setup, seed: 1.5 })).toBeNull(); expect(setupFrom(null)).toBeNull();
  });
  it('plays all nineteen holes of Shorty’s, including the last position and score', () => {
    const r = Room.open('ABCDE', 0); join(r, 'Ann'); const full = { ...setup, course: 'shortys', pars: Array(19).fill(3) };
    expect(setupFrom(full)?.pars.length).toBe(19); expect(setupFrom({ ...full, pars: Array(20).fill(3) })).toBeNull();
    expect(r.take(0, { k: 'setup', setup: full }, 0)).toBe(true); r.take(0, { k: 'start' }, 0);
    for (let i = 0; i < 18; i++) expect(score(r, 0, 3)).toBe(true);
    expect(r.data.hole).toBe(18);
    expect(r.take(0, { k: 'place', place: { hole: 18, strokes: 1, x: 10, z: -4, left: 50 } }, 0)).toBe(true);
    expect(score(r, 0, 3)).toBe(true); expect(r.data.phase).toBe('done'); expect(scores(r)[0]).toHaveLength(19);
  });
  it('lets only the host set up and start', () => {
    const r = Room.open('ABCDE', 0); join(r, 'Ann'); join(r, 'Bob');
    expect(r.take(1, { k: 'setup', setup }, 0)).toBe(false); expect(r.take(0, { k: 'start' }, 0)).toBe(false); expect(r.take(0, { k: 'setup', setup }, 0)).toBe(true); expect(r.take(1, { k: 'start' }, 0)).toBe(false); expect(r.take(0, { k: 'start' }, 0)).toBe(true); expect(r.data.phase).toBe('play');
  });
  it('moves on only when everybody has finished the hole', () => {
    const r = playing('Ann', 'Bob', 'Cat'); score(r, 0, 4); score(r, 1, 5); expect(r.data.hole).toBe(0); expect(score(r, 0, 3)).toBe(false); score(r, 2, 4); expect(r.data.hole).toBe(1);
    expect(score(r, 0, 3, 0, 0)).toBe(false); for (const s of [0, 1, 2]) score(r, s, 3); for (const s of [0, 1, 2]) score(r, s, 5); expect(r.data.phase).toBe('done'); expect(r.view(0).members.map((m) => standing(m, setup.pars))).toEqual([0, 1, 0]);
    r.take(0, { k: 'start' }, 0); expect(r.data.round).toBe(2); expect(scores(r)).toEqual([[], [], []]);
  });
  it('waits a while for somebody who has dropped out, then goes on with twice par for them', () => {
    const r = playing('Ann', 'Bob'); score(r, 0, 4); r.drop(1, 1000); expect(r.data.hole).toBe(0); expect(r.due(1000)).toBe(1000 + GRACE); r.tick(1000 + GRACE - 1); expect(r.data.hole).toBe(0);
    expect(r.tick(1000 + GRACE)).toBe(true); expect(r.data.hole).toBe(1); expect(r.data.seats[1]).toMatchObject({ scores: [8], picked: [0] }); expect(r.due(1000 + GRACE)).toBeNull();
    // Ann plays alone until Bob is back, and then they are waited for again.
    score(r, 0, 3, 100000); expect(r.data.hole).toBe(2); join(r, 'Bob', 200000); expect(r.data.seats[1].scores).toEqual([8, 6]); score(r, 0, 5, 200000); expect(r.data.phase).toBe('play'); score(r, 1, 5, 200000); expect(r.data.phase).toBe('done');
  });
  it('keeps a place for somebody who is back in time', () => {
    const r = playing('Ann', 'Bob'); r.take(1, { k: 'place', place: { hole: 0, strokes: 2, x: 10, z: -4, left: 50 } }, 0); score(r, 0, 4); r.drop(1, 0); expect(join(r, 'Bob', 5000)).toEqual({ seat: 1 }); expect(r.data.hole).toBe(0); expect(r.view(5000).members[1].place).toMatchObject({ strokes: 2, x: 10 });
  });
  it('goes on without somebody at once when they leave, or when a player who is waiting says so', () => {
    const r = playing('Ann', 'Bob', 'Cat'); score(r, 0, 4); expect(r.take(1, { k: 'without', seat: 2, hole: 0 }, 0)).toBe(false); expect(r.take(0, { k: 'without', seat: 2, hole: 0 }, 0)).toBe(true); expect(r.data.seats[2].scores).toEqual([8]); r.leave(1, 0); expect(r.data.hole).toBe(1);
  });
  it('counts deaths, on the hole in play and on one already finished', () => {
    const r = playing('Ann', 'Bob'), dead = () => r.view(0).members.map((m) => m.deaths), at = (strokes: number, fines: number) => r.take(1, { k: 'place', place: { hole: 0, strokes, fines, x: 0, z: 0, left: 9 } }, 0);
    expect(at(2, 2)).toBe(true); expect(at(3, 2)).toBe(true); expect(dead()).toEqual([0, 1]); at(5, 4); expect(dead()).toEqual([0, 2]); expect(at(1, 4)).toBe(false);
    expect(r.take(0, { k: 'died', hole: 0, strokes: 6 }, 0)).toBe(false); score(r, 0, 4); expect(r.take(0, { k: 'died', hole: 0, strokes: 6 }, 0)).toBe(true); expect(r.take(0, { k: 'died', hole: 0, strokes: 6 }, 0)).toBe(false); expect(dead()).toEqual([1, 2]);
    // Picking up does not make a death any cheaper.
    r.take(0, { k: 'without', seat: 1, hole: 0 }, 0); expect(scores(r)).toEqual([[6], [12]]); expect(r.data.hole).toBe(1); expect(r.take(0, { k: 'died', hole: 0, strokes: 8 }, 0)).toBe(true); expect(r.data.seats[0].scores).toEqual([8]);
  });
  it('hands the lead to somebody present', () => { const r = playing('Ann', 'Bob'); r.leave(0, 0); expect(r.data.host).toBe(1); const q = playing('Ann', 'Bob'); q.drop(0, 0); expect(q.data.host).toBe(0); q.tick(GRACE); expect(q.data.host).toBe(1); });
  it('takes a new friend in during a round, with nothing for the holes they missed', () => { const r = playing('Ann'); score(r, 0, 4); expect(join(r, 'Bob')).toEqual({ seat: 1 }); expect(r.data.seats[1].scores).toEqual([null]); score(r, 0, 3); expect(r.data.hole).toBe(1); score(r, 1, 3); expect(r.data.hole).toBe(2); expect(standing(r.view(0).members[1], setup.pars)).toBe(0); });
  it('knows who is in the voice call, and lets nobody stay in it after leaving or coming back afresh', () => {
    const r = playing('Ann', 'Bob'), voice = (seat: number) => r.view(0).members[seat].voice; expect(voice(1)).toBeNull();
    expect(r.take(1, { k: 'voice', voice: { id: 'a1b2', mic: true } }, 0)).toBe(true); expect(voice(1)).toEqual({ id: 'a1b2', mic: true }); expect(r.take(1, { k: 'voice', voice: { id: 'a1b2', mic: true } }, 0)).toBe(false);
    // A dropped line to the room leaves the call alone, because voices do not go through it.
    r.drop(1, 0); expect(voice(1)).not.toBeNull(); join(r, 'Bob'); expect(voice(1)).toBeNull();
    r.take(1, { k: 'voice', voice: { id: '<b>', mic: true } }, 0); expect(voice(1)).toBeNull(); r.take(1, { k: 'voice', voice: { id: 'c3', mic: false } }, 0); r.leave(1, 0); expect(voice(1)).toBeNull();
  });
});
