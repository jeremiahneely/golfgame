import { HELP_NAMES, overOf, type Card } from '../net/board';
import { playerBy } from '../physics/player';
import { DAYS, toPar } from './rules';

/** Where friends play. */
export const HOME = 'https://veeter-golf.jeremiah-neely.workers.dev';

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
  return [`Veeter Golf+ ⛳ ${course}${part}`,
    `${card.strokes} (${toPar(overOf(card))}) · ${playerBy(card.golfer).label}`,
    `${DAYS[card.day].name} conditions · Caddie: ${HELP_NAMES[card.help]}${card.spent ? ` · Spent ${card.money}${card.spent % 1 ? card.spent.toFixed(2) : card.spent}` : ''}`,
    ...rows, HOME].join('\n');
}
