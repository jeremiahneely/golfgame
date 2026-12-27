import { box, el } from '../menu/parts';
import { queue, send, sign, type Card } from '../net/board';
import { NAME, tidyName } from '../net/protocol';
import { recap } from './recap';

export interface Finished {
  card: Card; course: string; scores: readonly number[]; pars: readonly number[];
  /** False when a hole was picked up, which keeps a round off the leaderboard. */
  counts: boolean;
  /** The player has typed a name. */
  named(name: string): void;
}

/** Holes picked up score twice par, which is how they are told apart on the recap. */
const pickedIn = (f: Finished): number[] => (f.counts ? [] : f.scores.flatMap((s, i) => (s >= f.pars[i] * 2 ? [i] : [])));

/** At the end of a round: puts it on the leaderboard, and offers a recap to share. */
export function finishSlip(f: Finished): HTMLElement {
  const said = el('p'), root = box('slip', said); said.setAttribute('role', 'status');
  const post = async (name: string): Promise<void> => {
    said.textContent = 'Adding it to the leaderboard.';
    const sent = await send();
    said.textContent = sent.has(f.card.id) ? `On the leaderboard as ${name}. See it under Leaderboard on the main menu.` : 'The leaderboard could not be reached. This round is kept on this device and sent later.';
  };
  const row = box('slipbuttons');
  if (!f.counts) said.textContent = 'A hole was picked up, so this round is not on the leaderboard.';
  else {
    queue(f.card);
    if (f.card.name) void post(f.card.name);
    else {
      said.textContent = 'Type your name to go on the leaderboard.';
      const input = el('input'), go = el('button', 'Post score'), form = box('slipname', input, go);
      input.maxLength = NAME; input.placeholder = 'Your name'; input.setAttribute('autocomplete', 'nickname'); input.setAttribute('aria-label', 'Your name'); input.enterKeyHint = 'done';
      const ready = () => { const name = tidyName(input.value); if (!name) { input.classList.add('need'); input.focus(); return; } f.card.name = name; f.named(name); sign(name); form.remove(); void post(name); };
      go.onclick = ready; input.oninput = () => input.classList.remove('need');
      // Letters typed here are not for the game.
      input.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') ready(); };
      root.append(form);
    }
  }
  const share = el('button', 'Share'), shown = el('textarea'); shown.hidden = true; shown.readOnly = true; shown.setAttribute('aria-label', 'Round recap');
  share.onclick = async () => {
    const text = recap(f.card, f.course, f.scores, f.pars, pickedIn(f));
    // Phones have a sheet for sending things. A computer gets the text to paste.
    if (navigator.share && matchMedia('(pointer: coarse)').matches) try { await navigator.share({ text }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(text); share.textContent = 'Copied'; }
    catch { shown.value = text; shown.hidden = false; shown.style.height = `${shown.scrollHeight + 4}px`; shown.select(); }
  };
  row.append(share); root.append(row, shown);
  return root;
}
