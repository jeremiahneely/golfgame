// The game moved from veeter-golf to realm-golf. A browser keeps saves apart for each address, so the old address hands them to the new one.

import { fromDam9 } from './game/options';

export const OLD_HOME: string = import.meta.env.VITE_MOVE_FROM ?? 'https://veeter-golf.jeremiah-neely.workers.dev';
export const NEW_HOME: string = import.meta.env.VITE_MOVE_TO ?? 'https://realm-golf.jeremiah-neely.workers.dev';
/** Sends everybody who opens the old address to the new one. Until it is on, only a link with `?move` does. */
export const REDIRECT: boolean = import.meta.env.VITE_MOVE === 'on' || false;
export const HOME = REDIRECT ? NEW_HOME : OLD_HOME;

export type Saves = Record<string, string>;

/** Every saved item of the game's, including any added later. These names must never change. */
const OURS = /^(veeter|dam9)/;
/** What the old address last sent. It stays at the new one. */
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

const at = (text: string | undefined): number => Number(read(text)?.at) || 0;
const list = (text: string | undefined): Obj[] => { const l = read(text); return Array.isArray(l) ? l : []; };

/** Settings from both, with the better of every best score and all the tournaments played. A setting changed only at the old address since `last` counts. */
function options(here: Obj, there: Obj, last: Obj | null): Obj {
  // The first time over, the old choices are the player's own, and anything here is from a quick first look.
  const out: Obj = { ...here }; for (const k in there) if (!last || here[k] === last[k]) out[k] = there[k];
  out.name = out.name || here.name || there.name || '';
  const bests: Obj = { ...there.bests };
  for (const [k, n] of Object.entries<number>(here.bests ?? {})) bests[k] = bests[k] === undefined ? n : Math.min(bests[k], n);
  const cups: Obj = { ...there.cups };
  for (const [k, c] of Object.entries<Obj>(here.cups ?? {})) {
    // Those played at both addresses add up, less the ones brought over before.
    const o = cups[k], was = last?.cups?.[k], sum = (f: string): number => Math.max(c[f], o[f], c[f] + o[f] - (was?.[f] ?? 0));
    cups[k] = o ? { played: sum('played'), wins: sum('wins'), best: Math.min(o.best, c.best) } : c;
  }
  return { ...out, bests, cups };
}

/**
 * What to write at the new address. `last` is what the old one sent the time before, or null the first time.
 * What has not changed there since is left alone, so a round finished here does not come back.
 */
export function merge(here: Saves, there: Saves, last: Saves | null): Saves {
  const out: Saves = {}, was = last ?? {};
  // Settings from before there were other courses are only read when there are no newer ones.
  if (here.veeter !== undefined && there.veeter === undefined && read(there.dam9)) there = { ...there, veeter: JSON.stringify(fromDam9(read(there.dam9)!)) };
  // A seat in a room belongs to the secret that took it, so these come together or not at all.
  const seat = here['veeter-friend'] === undefined || (there['veeter-room'] !== was['veeter-room'] && at(there['veeter-room']) > at(here['veeter-room']));
  for (const [key, text] of Object.entries(there)) {
    const mine = here[key];
    if (/^veeter-(friend|room|packed|help)$/.test(key)) { if (seat) out[key] = text; }
    else if (text === was[key]) continue;
    else if (mine === undefined) out[key] = text;
    else if (key === 'veeter') { const a = read(mine), b = read(text); if (b) out[key] = a ? JSON.stringify(options(a, b, last && (read(was[key]) ?? {}))) : text; }
    // Whichever was played last.
    else if (/^veeter-(round|tour)-|^dam9-round$/.test(key)) { if (at(text) > at(mine)) out[key] = text; }
    // Rounds still waiting to reach the leaderboard.
    else if (key === 'veeter-board') { const known = new Set([...list(was[key]), ...list(mine)].map((c) => c.id)); out[key] = JSON.stringify([...list(text).filter((c) => !known.has(c.id)), ...list(mine)]); }
    // Mini golf does not say when it was played. A game begun here is the later one.
    else if (mine === was[key] || (!last && !key.startsWith('veeter-mini-'))) out[key] = text;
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
      history.replaceState(null, '', location.pathname + location.search);
      const here = everything(localStorage), last = read(localStorage.getItem(MOVED) ?? undefined) as Saves | null, put = { ...merge(here, sent, last), [MOVED]: JSON.stringify(sent) };
      try { for (const [k, v] of Object.entries(put)) localStorage.setItem(k, v); }
      // No room for it all. Half would be counted twice the next time, so none of it stays.
      catch { for (const k in put) { const old = k === MOVED ? last && JSON.stringify(last) : here[k]; localStorage.removeItem(k); if (old) localStorage.setItem(k, old); } }
    }
  } catch { /* private windows: the old address still has everything */ }
  let saves: Saves = {}; try { saves = everything(localStorage); } catch { /* private windows */ }
  const next = onward(location.href, saves); if (!next) return false;
  location.replace(next); return true;
}
export const leaving = move();
