import { HELP_NAMES, overOf, type Card } from '../net/board';
import { cardGolferLabel } from '../net/card';
import { dayWords, toPar } from './rules';
import { HOME } from '../move';
import { weatherName } from '../course/weather';
import { ENDINGS, bacText, clock, onPath, portion, topMph, type RunCard, type RunEnding } from '../net/run';

/** Where friends play. */
export { HOME };


/** One square for a hole. A hole picked up with friends is black. */
export function mark(strokes: number, par: number, picked = false): string {
  if (picked) return '⬛'; const d = strokes - par;
  return strokes === 1 || d <= -2 ? '🦅' : d === -1 ? '🐦' : d === 0 ? '🟩' : d === 1 ? '🟨' : '🟥';
}

/** A round in a few lines, to send to somebody: nine holes to a row, front nine above back. */
export function recap(card: Card, course: string, scores: readonly number[], pars: readonly number[], picked: readonly number[] = []): string {
  const squares = scores.map((s, i) => mark(s, pars[i], picked.includes(i))), rows: string[] = [];
  for (let i = 0; i < squares.length; i += 9) rows.push(squares.slice(i, i + 9).join(''));
  const part = card.part === 'front' ? ' · Front nine' : card.part === 'back' ? ' · Back nine' : '';
  return [`Realm Golf+ ⛳ ${course}${part}`,
    `${card.strokes} (${toPar(overOf(card))}) · ${cardGolferLabel(card)}`,
    `${dayWords(card)} · Caddie: ${HELP_NAMES[card.help]}${card.spent ? ` · Spent ${card.money}${card.spent % 1 ? card.spent.toFixed(2) : card.spent}` : ''}`,
    ...rows, HOME].join('\n');
}

/** What stands on the hole where a run ended early. */
const ENDED: Record<Exclude<RunEnding, 'done'>, string> = { wreck: '💥', dead: '💀', quit: '🏳️' };
/** A time trial in the same few lines. A square for each hole says how well the cart kept to the path there: green for nearly all the time, yellow for most of it, red for less, and white where it never got to. */
export function trialRecap(r: RunCard, course: string, holes: readonly ({ path: number; off: number } | undefined)[], last: number): string {
  const whole = r.ending === 'done', rows: string[] = [], squares = Array.from({ length: r.holes }, (_, i) => {
    if (r.ending !== 'done' && i === last) return ENDED[r.ending]; if (!whole && i > last) return '⬜';
    const share = onPath(holes[i] ?? { path: 0, off: 0 }); return share >= 0.9 ? '🟩' : share >= 0.5 ? '🟨' : '🟥';
  });
  for (let i = 0; i < squares.length; i += 9) rows.push(squares.slice(i, i + 9).join(''));
  return [`Realm Golf+ 🏁 ${course} · Cart path time trial`, whole ? clock(r.time) : `${ENDINGS[r.ending]} · ${portion(r)} of the way in ${clock(r.time)}`,
    `${Math.round(onPath(r) * 100)}% on the path · Top ${topMph(r)} mph · ${weatherName(r.weather, r.course)}${r.bac ? ` · BAC ${bacText(r)}` : ''}`, ...rows, HOME].join('\n');
}
