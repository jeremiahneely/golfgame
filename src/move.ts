// The game moved from veeter-golf to realm-golf. A browser keeps saves apart for each address, so the old address hands them to the new one.

export const OLD_HOME: string = import.meta.env.VITE_MOVE_FROM ?? 'https://veeter-golf.jeremiah-neely.workers.dev';
export const NEW_HOME: string = import.meta.env.VITE_MOVE_TO ?? 'https://realm-golf.jeremiah-neely.workers.dev';
/** Sends everybody who opens the old address to the new one. Until it is on, only a link with `?move` does. */
export const REDIRECT: boolean = import.meta.env.VITE_MOVE === 'on' || false;
export const HOME = REDIRECT ? NEW_HOME : OLD_HOME;

export type Saves = Record<string, string>;

/** Every saved item of the game's, including any added later. These names must never change. */
const OURS = /^(veeter|dam9)/;
/** When this device's saves were first brought over. It stays at the new address. */
const MOVED = 'veeter-moved';

/** Where the old address sends this visit, or null when it stays. */
export function onward(at: string, saves: Saves, redirect = REDIRECT, from = OLD_HOME, to = NEW_HOME): string | null {
  const url = new URL(at); if (url.origin !== new URL(from).origin || !(redirect || url.searchParams.has('move'))) return null;
  url.searchParams.delete('move');
  const next = new URL(url.pathname + url.search, to);
  if (Object.keys(saves).length) next.hash = `moved=${encodeURIComponent(JSON.stringify(saves))}`;
  return next.href;
}

/** The saves in the address the old one sent us to. */
export function carried(hash: string): Saves | null {
  if (!hash.startsWith('#moved=')) return null;
  try {
    const all = JSON.parse(decodeURIComponent(hash.slice(7))) as unknown; if (!all || typeof all !== 'object') return null;
    return Object.fromEntries(Object.entries(all).filter((e): e is [string, string] => OURS.test(e[0]) && e[0] !== MOVED && typeof e[1] === 'string'));
  } catch { return null; }
}

type Obj = Record<string, any>;
const read = (text: string | undefined): Obj | null => { try { const v = JSON.parse(text ?? 'null') as unknown; return v && typeof v === 'object' ? v as Obj : null; } catch { return null; } };

/** Settings from both, keeping the better of every best score and tournament record. */
function options(here: Obj, there: Obj, first: boolean): Obj {
  // The first time over, the old choices are the player's own, and anything here is from a quick first look.
  const out: Obj = first ? { ...here, ...there } : { ...there, ...here };
  out.name = out.name || here.name || there.name || '';
  const bests: Obj = { ...there.bests };
  for (const [k, n] of Object.entries<number>(here.bests ?? {})) bests[k] = bests[k] === undefined ? n : Math.min(bests[k], n);
  const cups: Obj = { ...there.cups };
  for (const [k, c] of Object.entries<Obj>(here.cups ?? {})) { const o = cups[k]; cups[k] = o ? { played: Math.max(o.played, c.played), wins: Math.max(o.wins, c.wins), best: Math.min(o.best, c.best) } : c; }
  return { ...out, bests, cups };
}

/**
 * What to write at the new address. `since` is when saves were first brought over, or null if this is that time.
 * Later visits to old links only add what is new, so a round finished since does not come back.
 */
export function merge(here: Saves, there: Saves, since: number | null): Saves {
  const out: Saves = {}, first = since === null;
  for (const [key, text] of Object.entries(there)) {
    const mine = here[key], a = read(mine), b = read(text);
    if (key === 'veeter') { out[key] = a && b ? JSON.stringify(options(a, b, first)) : mine !== undefined && !b ? mine : text; }
    else if (/^veeter-(round|tour)-|^dam9-round$/.test(key)) {
      // Whichever was played last.
      const theirs = Number(b?.at) || 0;
      if (mine === undefined ? first || theirs > since : theirs > (Number(a?.at) || 0)) out[key] = text;
    } else if (key === 'veeter-board') {
      // Rounds still waiting to reach the leaderboard. It ignores one it already has.
      const all = new Map<unknown, unknown>(); for (const list of [read(text), read(mine)]) if (Array.isArray(list)) for (const c of list) all.set(c?.id, c);
      out[key] = JSON.stringify([...all.values()]);
    } else if (first) out[key] = text;
  }
  return out;
}

function everything(store: Storage): Saves {
  const all: Saves = {};
  for (let i = 0; i < store.length; i++) { const k = store.key(i)!; if (OURS.test(k) && k !== MOVED) all[k] = store.getItem(k)!; }
  return all;
}

/** Takes in saves sent from the old address, or leaves for the new one. True when leaving. Runs before anything reads a save. */
export function move(): boolean {
  if (typeof location === 'undefined') return false;
  try {
    const sent = location.origin === new URL(NEW_HOME).origin ? carried(location.hash) : null;
    if (sent) {
      const since = Number(localStorage.getItem(MOVED)) || null;
      for (const [k, v] of Object.entries(merge(everything(localStorage), sent, since))) localStorage.setItem(k, v);
      if (since === null) localStorage.setItem(MOVED, String(Date.now()));
      history.replaceState(null, '', location.pathname + location.search);
    }
  } catch { /* private windows, or no room: the old address still has everything */ }
  let saves: Saves = {}; try { saves = everything(localStorage); } catch { /* private windows */ }
  const next = onward(location.href, saves); if (!next) return false;
  location.replace(next); return true;
}
export const leaving = move();
