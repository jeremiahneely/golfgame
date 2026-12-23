import { GRACE, SEATS, VERSION, pickedUp, tidyName, type Member, type Place, type Refusal, type Setup, type Talker, type Up, type View } from '../src/net/protocol';

interface Seat extends Omit<Member, 'here' | 'counts' | 'voice'> { token: string; here: boolean;
  /** When they were lost, or null for somebody who said goodbye. */
  lost: number | null;
  /** Missing from rooms opened before there was voice. */
  voice?: Talker | null }
export interface RoomData { code: string; phase: View['phase']; host: number; setup: Setup | null; hole: number; round: number; seats: Seat[]; used: number }

const whole = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
const real = (v: unknown, most = 1e5): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= most;
const word = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9-]{1,24}$/i.test(v);

/** Checks what a phone sent, because anybody can send anything. */
export function setupFrom(v: unknown): Setup | null {
  const s = v as Setup; if (!s || typeof s !== 'object') return null;
  if (!word(s.course) || !['all', 'front', 'back'].includes(s.part) || !word(s.tee) || !word(s.day) || !whole(s.seed, 0, 2 ** 32)) return null;
  if (!Array.isArray(s.pars) || !s.pars.length || s.pars.length > 19 || !s.pars.every((p) => whole(p, 2, 7))) return null;
  return { course: s.course, part: s.part, tee: s.tee, day: s.day, seed: s.seed, pars: [...s.pars] };
}
const placeFrom = (p: Place | null): Place | null => p && whole(p.hole, 0, 18) && whole(p.strokes, 0, 99) && real(p.x) && real(p.z) && real(p.left) && whole(p.fines ?? 0, 0, p.strokes) ? { hole: p.hole, strokes: p.strokes, x: p.x, z: p.z, left: p.left, fines: p.fines ?? 0 } : null;

const talkerFrom = (t: unknown): Talker | null => { const v = t as Talker | null; return v && typeof v === 'object' && word(v.id) ? { id: v.id, mic: v.mic === true } : null; };

/** One group and its round: who is in it, their scores, and when everybody may move on. It knows nothing about sockets. */
export class Room {
  constructor(readonly data: RoomData) {}
  static open(code: string, now: number): Room { return new Room({ code, phase: 'lobby', host: 0, setup: null, hole: 0, round: 0, seats: [], used: now }); }

  /** Takes a seat, or goes back to the one that belongs to this token. */
  join(m: Extract<Up, { k: 'join' }>, now: number): { seat: number } | { why: Refusal } {
    const d = this.data; if (m.version !== VERSION) return { why: 'version' };
    if (typeof m.token !== 'string' || m.token.length < 16 || m.token.length > 64 || typeof m.name !== 'string' || !word(m.golfer)) return { why: 'bad' };
    let s = d.seats.find((q) => q.token === m.token);
    if (!s) {
      // With every chair taken, somebody new may have the one of a person who said goodbye.
      const chair = () => Array.from({ length: SEATS }, (_, i) => i).find((i) => !d.seats.some((q) => q.seat === i)); let free = chair();
      if (free === undefined) { const gone = d.seats.find((q) => !q.here && q.lost === null); d.seats = d.seats.filter((q) => q !== gone); free = chair(); } if (free === undefined) return { why: 'full' };
      s = { seat: free, token: m.token, name: '', golfer: m.golfer, here: true, lost: null, scores: d.phase === 'lobby' ? [] : Array.from({ length: d.hole }, () => null), picked: [], place: null }; d.seats.push(s); d.seats.sort((a, b) => a.seat - b.seat);
    }
    s.here = true; s.voice = talkerFrom(m.voice); s.golfer = m.golfer; s.name = this.name(m.name, s); d.used = now; this.lead(now); return { seat: s.seat };
  }
  /** Two players with one name would be hard to tell apart. */
  private name(wanted: string, s: Seat): string {
    const base = tidyName(wanted) || `Player ${s.seat + 1}`; let name = base; for (let n = 2; this.data.seats.some((q) => q !== s && q.name.toLowerCase() === name.toLowerCase()); n++) name = `${base.slice(0, 11)} ${n}`; return name;
  }
  /** Does what a player asks. True when the others need to hear about it. */
  take(seat: number, m: Up, now: number): boolean {
    const d = this.data, s = d.seats.find((q) => q.seat === seat); if (!s) return false; d.used = now;
    switch (m.k) {
      case 'me': if (d.phase === 'play' || typeof m.name !== 'string' || !word(m.golfer)) return false; s.name = this.name(m.name, s); s.golfer = m.golfer; return true;
      case 'setup': { const setup = setupFrom(m.setup); if (seat !== d.host || d.phase === 'play' || !setup) return false; d.setup = setup; return true; }
      case 'start':
        if (seat !== d.host || d.phase === 'play' || !d.setup) return false;
        d.seats = d.seats.filter((q) => q.here); for (const q of d.seats) { q.scores = []; q.picked = []; q.place = null; q.deaths = 0; } d.hole = 0; d.round++; d.phase = 'play'; return true;
      case 'place': { const p = placeFrom(m.place); if (d.phase !== 'play' || !p || p.hole !== d.hole || s.scores.length > d.hole) return false; if (p.fines! > (s.place?.fines ?? 0)) s.deaths = (s.deaths ?? 0) + 1; s.place = p; return true; }
      case 'score': if (d.phase !== 'play' || m.hole !== d.hole || s.scores.length !== d.hole || !whole(m.strokes, 1, 99)) return false; this.score(s, m.strokes, m.picked === true); this.advance(now); return true;
      case 'died': {
        // Said again until it is heard, so only a higher score counts.
        const was = whole(m.hole, 0, 18) ? s.scores[m.hole] : null; if (d.phase === 'lobby' || typeof was !== 'number' || !whole(m.strokes, was + 1, 99)) return false; s.scores[m.hole] = m.strokes; s.deaths = (s.deaths ?? 0) + 1; return true;
      }
      case 'without': {
        // Only for whoever is waiting themselves.
        const q = d.seats.find((x) => x.seat === m.seat); if (d.phase !== 'play' || m.hole !== d.hole || !q || q === s || s.scores.length <= d.hole || q.scores.length > d.hole) return false;
        this.giveUp(q); this.advance(now); return true;
      }
      case 'voice': { const v = talkerFrom(m.voice); if (JSON.stringify(v) === JSON.stringify(s.voice ?? null)) return false; s.voice = v; return true; }
      case 'leave': return this.leave(seat, now);
      default: return false;
    }
  }
  private score(s: Seat, strokes: number, picked: boolean): void { if (picked) s.picked.push(s.scores.length); s.scores.push(strokes); s.place = null; }

  /** Twice par for the hole they are on, and whatever dying has cost them there. */
  private giveUp(s: Seat): void { const n = s.scores.length; this.score(s, pickedUp(this.data.setup!.pars[n]) + (s.place?.hole === n ? s.place.fines ?? 0 : 0), true); }

  /** The connection is gone. They are waited for a little longer. */
  drop(seat: number, now: number): boolean { const s = this.data.seats.find((q) => q.seat === seat); if (!s?.here) return false; s.here = false; s.lost = now; this.lead(now); return true; }
  leave(seat: number, now: number): boolean {
    const d = this.data, s = d.seats.find((q) => q.seat === seat); if (!s) return false; s.here = false; s.lost = null; s.voice = null;
    if (d.phase === 'lobby') d.seats = d.seats.filter((q) => q !== s); this.lead(now); this.advance(now); return true;
  }
  private counts(s: Seat, now: number): boolean { return s.here || (s.lost !== null && now - s.lost < GRACE); }
  /** Somebody present always has the say. */
  private lead(now: number): void { const d = this.data, h = d.seats.find((s) => s.seat === d.host); if (h && this.counts(h, now)) return; const next = d.seats.find((s) => s.here); if (next) d.host = next.seat; }
  /** On to the next hole once everybody being waited for has finished this one. */
  private advance(now: number): boolean {
    const d = this.data; if (d.phase !== 'play') return false; const out = d.seats.filter((s) => this.counts(s, now));
    if (!out.length || !out.every((s) => s.scores.length > d.hole)) return false;
    for (const s of d.seats) while (s.scores.length <= d.hole) this.giveUp(s);
    d.hole++; if (d.hole >= d.setup!.pars.length) { d.phase = 'done'; d.hole = d.setup!.pars.length - 1; } return true;
  }
  /** Time has passed. True when it changed something. */
  tick(now: number): boolean { const host = this.data.host; this.lead(now); return this.advance(now) || host !== this.data.host || this.data.seats.some((s) => !s.here && s.lost !== null && !this.counts(s, now)); }
  /** When time will next matter to somebody who has been lost, or null. */
  due(now: number): number | null { const t = this.data.seats.filter((s) => !s.here && this.counts(s, now)).map((s) => s.lost! + GRACE); return t.length ? Math.min(...t) : null; }

  view(now: number): View {
    const { code, phase, host, setup, hole, round, seats } = this.data;
    return { code, phase, host, setup, hole, round, members: seats.map((s) => ({ seat: s.seat, name: s.name, golfer: s.golfer, here: s.here, counts: this.counts(s, now), scores: s.scores, picked: s.picked, place: s.place, deaths: s.deaths ?? 0, voice: s.voice ?? null })) };
  }
}
