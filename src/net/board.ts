import type { Card, Page, Played, Query } from './card';
import { tidyName } from './protocol';
import type { RunCard } from './run';

export * from './card';

// The friends' leaderboard from a player's device: sending finished rounds and reading the board.

interface Posted { id: string; name: string }
/** Things on their way to the server, kept on the device until it has them: waiting for a name, or for the server to be reachable. */
class Outbox<T extends Posted> {
  constructor(private readonly key: string, private readonly path: string) {}
  get waiting(): T[] { try { const l = JSON.parse(localStorage.getItem(this.key) ?? '[]') as T[]; return Array.isArray(l) ? l.filter((c) => typeof c?.id === 'string') : []; } catch { return []; } }
  private hold(l: T[]): void { try { localStorage.setItem(this.key, JSON.stringify(l.slice(-50))); } catch { /* private windows */ } }
  queue(c: T): void { this.hold([...this.waiting.filter((q) => q.id !== c.id), c]); }
  /** Puts a name to everything that is waiting for one. */
  sign(name: string): void { this.hold(this.waiting.map((c) => (c.name ? c : { ...c, name: tidyName(name) }))); }
  /** Sends whatever is waiting and has a name. Returns the ids now on the board. */
  async send(): Promise<Set<string>> {
    const sent = new Set<string>();
    for (const c of this.waiting) {
      if (!c.name) continue;
      try {
        const r = await fetch(api(this.path), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c), signal: AbortSignal.timeout(8000) });
        if (r.ok) sent.add(c.id);
        // A card the server will never take is not worth keeping. Anything else is tried again later.
        if (r.ok || r.status === 400) this.hold(this.waiting.filter((q) => q.id !== c.id));
      } catch { break; }
    }
    return sent;
  }
}
const ROUNDS = '/api/rounds', RUNS = '/api/runs';
const cards = new Outbox<Card>('veeter-board', ROUNDS);
/** Runs over the cart paths, on their way to their own part of the board. */
export const runs = new Outbox<RunCard>('veeter-runs', RUNS);
export const waiting = (): Card[] => cards.waiting, queue = (c: Card): void => cards.queue(c), send = (): Promise<Set<string>> => cards.send();
/** Puts a name to every round and run that is waiting for one. */
export function sign(name: string): void { cards.sign(name); runs.sign(name); }

const api = (path: string, ask: Record<string, string> = {}): URL => { const u = new URL(path, location.href); for (const [k, v] of Object.entries(ask)) if (v) u.searchParams.set(k, v); return u; };

async function read<T>(ask?: Record<string, string>, path = ROUNDS): Promise<T> {
  const r = await fetch(api(path, ask), { signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error(`The board answered ${r.status}`); return await r.json() as T;
}
export const coursesPlayed = async (): Promise<Played[]> => (await read<{ courses: Played[] }>()).courses;
/** The rounds on a course, best first. */
export const roundsOn = async (course: string): Promise<Card[]> => (await read<{ rounds: Card[] }>({ course })).rounds;
/** A page of rounds from every course, or from one. */
export async function browse(q: Query): Promise<Page> {
  const got = await read<Page>({ view: 'page', ...Object.fromEntries(Object.entries(q).map(([k, v]) => [k, String(v || '')])) });
  if (!Array.isArray(got.rounds)) throw new Error('The board is out of date'); return got;
}
/** The courses somebody has driven round, and the runs on one of them, best first. */
export const coursesDriven = async (): Promise<Played[]> => { const got = (await read<{ courses: Played[] }>({}, RUNS)).courses; if (!Array.isArray(got)) throw new Error('The board is out of date'); return got; };
export const runsOn = async (course: string): Promise<RunCard[]> => (await read<{ runs: RunCard[] }>({ course }, RUNS)).runs;
/** The last so many runs, on one course or on any, newest first. */
export const latestRuns = async (last: number, course: string): Promise<RunCard[]> => (await read<{ runs: RunCard[] }>({ last: String(last), course }, RUNS)).runs;
