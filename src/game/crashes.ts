import { level, loss, nameOf, type CrashKind, type Injury } from '../physics/injury';
import { MPH } from '../physics/types';
import type { Crash } from './explore';

/** Everything the game has to say about bad driving. */

const pick = <T>(list: readonly T[], turn: number): T => list[turn % list.length];
let told = (Math.random() * 60) | 0;
const mph = (v: number): string => `${Math.round(v / MPH)} mph`;

/** What the player reads when it ends. Each fits how they went, and none comes round again until the rest have. */
const TAUNTS: Record<CrashKind | 'swam' | 'met' | 'road' | 'wheels', readonly ((v: string) => string)[]> = {
  hit: [
    (v) => `The tree has been there for decades. You hit it at ${v}.`,
    (v) => `${v}, zero swerve. Even your slice has better steering.`,
    () => 'You missed every fairway today, but not that.',
    () => 'It was not moving. It was never going to move.',
    (v) => `Local golfer loses to stationary object at ${v}.`,
    () => 'Finally, something you hit dead centre.',
    () => 'There was a brake. It was the other pedal.',
  ],
  met: [
    (v) => `Two carts, one path, ${v}.`,
    () => 'Neither of you gave way. Only one of you regrets it.',
    () => 'You were both sure the other one would turn.',
  ],
  ball: [
    () => 'Somebody shouted. It was too late, and it was not “fore”.',
    () => 'Your friend found the fairway. You were standing on it.',
    (v) => `${v}, straight to the head. Best contact all day.`,
  ],
  road: [
    (v) => `They had right of way. They also had ${v}.`,
    () => 'Look left. Look right. You did neither.',
    () => 'It said “at your own risk”. This was the risk.',
    (v) => `${v}. They did not even brake.`,
    () => 'You found the hazard that no rules official can help with.',
    () => 'Local traffic was brought to a brief, thoughtful pause.',
    () => 'A golf glove is not high-visibility clothing.',
  ],
  wheels: [
    (v) => `A golf cart is not a road vehicle. Confirmed at ${v}.`,
    () => 'You merged. They did not.',
    () => 'No seat belt, no mirrors, no airbag, no chance.',
    (v) => `They were doing ${v}. You were doing your best.`,
  ],
  run: [
    (v) => `${v}. They did not even brake.`,
    () => 'Cart path only, they said. You should have listened.',
    () => 'You have been repaired like a divot: badly.',
    () => 'With friends like these.',
  ],
  club: [
    () => 'Beaten to death with a golf club. By a friend.',
    () => 'They finally kept their head down.',
    () => 'Better tempo than they have ever shown a ball.',
  ],
  roll: [
    (v) => `A full turn at ${v}, in a vehicle shaped like a phone box.`,
    () => 'Four wheels. You only needed to keep two of them down.',
    () => 'It is a golf cart. You drove it like you stole it, and you drove it badly.',
    () => 'Most people need a cliff for that.',
    () => 'Your swing has less rotation than that.',
    () => 'The cart had one job. So did you.',
  ],
  fall: [
    () => 'Great hang time. Shame about the landing.',
    () => 'Longest carry of your life.',
    () => 'That was a hill. You treated it as a runway.',
    (v) => `Carts do not fly. You checked at ${v}.`,
    () => 'You got more air under the cart than under any iron today.',
  ],
  sink: [
    () => 'It is marked with stakes. You are meant to go round.',
    () => 'One penalty stroke, and one funeral.',
    () => 'Usually only the ball goes in.',
  ],
  swam: [
    () => 'Thrown clear, straight into the water. Two hazards, one mistake.',
    () => 'Usually only the ball goes in.',
    () => 'Out of the cart and into the pond. At least you were consistent.',
  ],
};
export function taunt(c: Crash): string { return pick(TAUNTS[c.by && !c.mercy ? (c.kind === 'run' ? 'road' : 'wheels') : c.swam && c.kind !== 'sink' ? 'swam' : c.mercy && c.kind === 'hit' ? 'met' : c.kind], told++)(mph(c.speed)); }

const CAUSE: Record<CrashKind, (v: string) => string> = {
  hit: (v) => `Drove a golf cart into something solid at ${v}.`, roll: (v) => `Rolled a golf cart at ${v}.`,
  fall: () => 'Launched a golf cart and forgot about the coming down.', sink: () => 'Took a golf cart for a swim.', ball: (v) => `Stopped a golf ball doing ${v}.`,
  run: (v) => `Run over by a golf cart doing ${v}.`, club: () => 'Hit with a golf club.',
};
export const cause = (c: Crash): string => (c.by ? `${c.kind === 'run' ? 'Run over' : 'Hit'} by ${c.by} doing ${mph(c.speed)}.` : c.mercy && ['hit', 'roll', 'fall'].includes(c.kind) ? `Two golf carts met at ${mph(c.speed)}.` : CAUSE[c.kind](mph(c.speed)));

/** After this many carts written off in a round, the pro shop sends no more. */
export const CARTS = 2;
/** What the pro shop says as it hands over the keys to cart number `n`. The first replacement is 1. */
const SHOP = [
  'The pro shop sent another one. They would like it back.', 'Another cart. The boy who brought it walked home rather than ride with you.', 'The pro shop has started writing things down.',
  'This one was meant for a wedding party.', 'They held your credit card up to the light for a while.', 'The head pro watched this one leave with their hand over their mouth.', 'There are not many carts left, and they all know your name.',
];
export const delivery = (n: number): string => SHOP[Math.min(n, SHOP.length) - 1] ?? SHOP[0];

/** How long an injury lasts, in words. */
const lasting = (i: Injury): string => (i.holes === null ? 'for the rest of the round' : i.holes === 1 ? 'until the next hole is done' : `for ${i.holes} holes`);
export const describe = (i: Injury): string => `${nameOf(i)}: ${Math.round(loss(i) * 100)}% shorter ${lasting(i)}.`;
/** A line for getting away with it, or for how it felt. */
export const opening = (i: Injury): string => pick([
  ['Walk it off', 'That will bruise', 'Ouch'], ['That hurt', 'You are not fine'], ['That was serious', 'You should see a doctor'], ['You should be in an ambulance', 'Somehow still alive'],
][level(i.bad)], told++);
export const lucky = (): string => pick(['Not a scratch on you', 'Nothing broken', 'You got away with it'], told++);
