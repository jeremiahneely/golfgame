import type { Burst } from '../course/ascent';

type Said = { title: string; body: string };
const HIGH: readonly Said[] = [
  { title: 'Pop!', body: 'That was somebody’s balloon.' },
  { title: 'Direct hit', body: 'Eight storeys of nylon, one golf ball.' },
  { title: 'She’s going down', body: 'The chase crew is already running.' },
  { title: 'Pop!', body: 'The dawn patrol will want a word.' },
];
const LOW: readonly Said[] = [
  { title: 'Pop!', body: 'That one never got off the grass.' },
  { title: 'Grounded', body: 'An hour of setting up, undone by a golf ball.' },
];
/** What is said when a ball bursts a balloon, the `count`th of the round. */
export function popped(b: Burst, count: number): Said {
  if (count > 1 && count % 5 === 0) return { title: `${count} balloons`, body: 'The Fiesta would like you to take up tennis.' };
  const list = b.from > 2 ? HIGH : LOW, said = list[(count - 1) % list.length]; return count > 1 ? { title: said.title, body: `${said.body} That’s ${count} now.` } : said;
}
/** Once it is down. */
export const DOWN: Said = { title: 'It’s down', body: 'Everybody climbed out, and nobody is pleased.' };
