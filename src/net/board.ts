import type { Card, Played } from './card';
import { tidyName } from './protocol';

export * from './card';

// The friends' leaderboard from a player's device: sending finished rounds and reading the board.

const KEY = 'veeter-board';
/** Rounds not yet on the board: waiting for a name, or for the server to be reachable. */
export function waiting(): Card[] { try { const l = JSON.parse(localStorage.getItem(KEY) ?? '[]') as Card[]; return Array.isArray(l) ? l.filter((c) => typeof c?.id === 'string') : []; } catch { return []; } }
function hold(l: Card[]): void { try { localStorage.setItem(KEY, JSON.stringify(l.slice(-50))); } catch { /* private windows */ } }
export function queue(c: Card): void { hold([...waiting().filter((q) => q.id !== c.id), c]); }
/** Puts a name to every round that is waiting for one. */
export function sign(name: string): void { hold(waiting().map((c) => (c.name ? c : { ...c, name: tidyName(name) }))); }

const api = (course?: string): URL => { const u = new URL('/api/rounds', location.href); if (course) u.searchParams.set('course', course); return u; };

/** Sends whatever is waiting and has a name. Returns the ids now on the board. */
export async function send(): Promise<Set<string>> {
  const sent = new Set<string>();
  for (const c of waiting()) {
    if (!c.name) continue;
    try {
      const r = await fetch(api(), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c), signal: AbortSignal.timeout(8000) });
      if (r.ok) sent.add(c.id);
      // A card the server will never take is not worth keeping. Anything else is tried again later.
      if (r.ok || r.status === 400) hold(waiting().filter((q) => q.id !== c.id));
    } catch { break; }
  }
  return sent;
}

async function read<T>(course?: string): Promise<T> {
  const r = await fetch(api(course), { signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error(`The board answered ${r.status}`); return await r.json() as T;
}
export const coursesPlayed = async (): Promise<Played[]> => (await read<{ courses: Played[] }>()).courses;
/** The rounds on a course, best first. */
export const roundsOn = async (course: string): Promise<Card[]> => (await read<{ rounds: Card[] }>(course)).rounds;
