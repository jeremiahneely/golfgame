/** What the game and the room server say to each other. worker/ is the other end. */

/** Raised whenever an old copy of the game could no longer play with a new one. */
export const VERSION = 2;
/** A foursome. */
export const SEATS = 4;
/** Letters and numbers that nobody mixes up when a code is read out. */
export const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ', CODE = 5;
/** Milliseconds a player can be out of touch before the others stop waiting for them. */
export const GRACE = 60_000;
export const NAME = 14;

export const tidyCode = (s: string): string => s.toUpperCase().replace(/[^A-Z]/g, '').slice(0, CODE);
export const tidyName = (s: string): string => s.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim().slice(0, NAME);

/** An id of something in the game, and a whole number between two others. What comes from a device is checked with these. */
export const word = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9-]{1,24}$/i.test(v);
export const whole = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
/** True for a list of at least `n` real numbers. */
const numbers = (v: unknown, n: number): boolean => Array.isArray(v) && v.length >= n && v.every(Number.isFinite);

/** What is played. Whoever opened the room chooses it. Every game works out the same weather and pins from the same `seed`. */
export interface Setup { course: string; part: 'all' | 'front' | 'back'; tee: string; time: string; weather: string; pins: string; ground: string; seed: number; pars: number[] }
/** How far somebody has got with the hole in play, so that a dropped connection costs nothing. */
export interface Place { hole: number; strokes: number; x: number; z: number; left: number;
  /** How many of the strokes are penalties for dying. */
  fines?: number }
export interface Member {
  seat: number; name: string;
  /** Which of the golfer profiles they play as. */
  golfer: string;
  /** Connected at the moment. */
  here: boolean;
  /** Being waited for: connected, or only just lost. */
  counts: boolean;
  /** A number for each hole finished. Null for a hole played before they joined. */
  scores: (number | null)[];
  /** Holes that were picked up rather than finished, by their place in the round. */
  picked: number[];
  place: Place | null;
  /** Times they have been killed since the round began. */
  deaths?: number;
  /** Set while they are in the voice call. */
  voice: Talker | null;
}
/** Somebody in the voice call. The id is new each time they come in, so that nobody holds on to a dead connection. */
export interface Talker { id: string; mic: boolean }
/** One step of connecting two friends' devices for voice. The room hands it over unread. `n` tells one attempt from the next. */
export interface Call { from: string; to: string; n: number; sdp?: { type: 'offer' | 'answer' | 'pranswer' | 'rollback'; sdp?: string }; ice?: { candidate?: string; sdpMid?: string | null; sdpMLineIndex?: number | null; usernameFragment?: string | null }[]; /** Asks the one who calls to try once more. */ again?: true }
export interface Ice { urls: string | string[]; username?: string; credential?: string }
export interface View { code: string; phase: 'lobby' | 'play' | 'done'; host: number; setup: Setup | null; hole: number; members: Member[];
  /** Goes up each time a round starts, so nobody mistakes a new one for the last. */
  round: number }

/** One player hurting another. `v` is metres a second and `vx, vz` the way it was going. */
export interface Blow { to: number; what: 'ball' | 'cart' | 'club' | 'ram'; vx: number; vz: number; v: number }
const BLOWS: readonly unknown[] = ['ball', 'cart', 'club', 'ram'] satisfies Blow['what'][];
/** The hardest blow there is, in metres a second. A drive leaves the club at about 80. */
const HARDEST = 120;
const speedy = (v: number): number => Math.max(-HARDEST, Math.min(HARDEST, v));
/** A blow with everything in order, or null. Anybody can send anything. */
export function blowFrom(m: unknown): Blow | null {
  const b = m as Blow; if (!b || typeof b !== 'object' || !BLOWS.includes(b.what) || !numbers([b.to, b.vx, b.vz, b.v], 4)) return null;
  return { to: b.to, what: b.what, vx: speedy(b.vx), vz: speedy(b.vz), v: Math.abs(speedy(b.v)) };
}

export type Up =
  | { k: 'join'; version: number; token: string; name: string; golfer: string; voice?: Talker | null }
  | { k: 'setup'; setup: Setup } | { k: 'start' } | { k: 'me'; name: string; golfer: string }
  | { k: 'place'; place: Place } | { k: 'score'; hole: number; strokes: number; picked: boolean }
  /** Killed after finishing a hole, whose score is now `strokes`. */
  | { k: 'died'; hole: number; strokes: number }
  /** Stops waiting for somebody who has not finished the hole. */
  | { k: 'without'; seat: number; hole: number }
  | ({ k: 'blow' } & Blow) | { k: 'leave' }
  | { k: 'voice'; voice: Talker | null } | { k: 'call'; to: number; call: Call };
export type Refusal = 'missing' | 'full' | 'version' | 'moved' | 'bad';
export type Down = { k: 'view'; you: number; view: View } | { k: 'no'; why: Refusal } | ({ k: 'blow'; from: number } & Blow)
  | { k: 'call'; from: number; call: Call } | { k: 'ice'; servers: Ice[] };

/** What somebody does when they pick up: twice par, the usual limit among friends. */
export const pickedUp = (par: number): number => par * 2;
/** Strokes that dying costs in a round with friends. */
export const DEATH = 2;
/** Strokes over par on the holes a player has a score for. */
export const standing = (m: Member, pars: readonly number[]): number => m.scores.reduce((n: number, s, i) => n + (s === null ? 0 : s - pars[i]), 0);

/**
 * Movement goes many times a second, so it skips the room's bookkeeping: an `s`, then this as JSON. The server only adds the sender's seat.
 * `t` is the sender's own clock in milliseconds.
 */
export interface Move {
  t: number;
  /** What the golfer is doing, and for how many seconds. */
  a: 'foot' | 'address' | 'swing' | 'ride' | 'fall' | 'rise' | 'swipe'; n: number;
  /** x, y, z, the way they face, and speed. */
  p: [number, number, number, number, number];
  /** Over a ball: club, its ball, heading in degrees, how far back the club goes, and a short shot's setup. */
  s?: { c: string; b: [number, number, number]; h: number; r: number; u?: [string, number, number, number] };
  /** The cart: where it is, how it lies, how far its wheels have turned and which way they point. Left out while it stands still. */
  c?: [number, number, number, number, number, number, number, number, number];
  /** Their ball: place and speed. Null when it is in the cup or lost. */
  b?: [number, number, number, number, number, number] | null;
  /** The way they were thrown, in metres a second, when they fall. */
  f?: [number, number, number];
  /** How drunk they are from 0 to 1, what they are eating or drinking, by id, and 1 while they are inside a clubhouse. Left out while it stays the same. */
  d?: [number, string, number];
  /** The drinks cart that this player's game is in charge of: x, y, z, the way it faces, speed, steering, what it is doing, who drives, 1 when they have got out, and the seat of whoever they are after, or -1. Null when it is not on the course. Left out while it stays the same. */
  v?: [number, number, number, number, number, number, number, number, number, number] | null;
  /** They have hit somebody else's drinks cart: the seat it belongs to, and a number that goes up each time. */
  h?: [number, number];
}

const ACTS: readonly unknown[] = ['foot', 'address', 'swing', 'ride', 'fall', 'rise', 'swipe'] satisfies Move['a'][];
const numbersOrNull = (v: unknown, n: number): boolean => v === null || numbers(v, n);
function aimed(v: unknown): boolean {
  const s = v as NonNullable<Move['s']>; if (!s || typeof s !== 'object' || typeof s.c !== 'string' || !numbers(s.b, 3) || !numbers([s.h, s.r], 2)) return false;
  return s.u === undefined || (Array.isArray(s.u) && typeof s.u[0] === 'string' && numbers(s.u.slice(1), 3));
}
/** Movement as it came from a friend's device, with any part that makes no sense left out. Null when nothing in it can be used. */
export function moveFrom(v: unknown): Move | null {
  const m = v as Move; if (!m || typeof m !== 'object' || !Number.isFinite(m.t) || !ACTS.includes(m.a) || !numbers(m.p, 5)) return null;
  const out: Move = { t: m.t, a: m.a, n: Number.isFinite(m.n) ? m.n : 0, p: m.p };
  if (aimed(m.s)) out.s = m.s; if (numbers(m.c, 9)) out.c = m.c; if (numbersOrNull(m.b, 6)) out.b = m.b; if (numbers(m.f, 3)) out.f = m.f; if (numbersOrNull(m.v, 10)) out.v = m.v; if (numbers(m.h, 2)) out.h = m.h;
  if (Array.isArray(m.d) && Number.isFinite(m.d[0]) && typeof m.d[1] === 'string') out.d = m.d;
  return out;
}
