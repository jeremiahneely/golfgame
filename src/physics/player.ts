/**
 * Who is swinging. Each golfer starts from the published averages for their handicap (see the README for sources)
 * and is then given their own strengths and weaknesses.
 *
 * Scores are kept by handicap alone, not by who played them: see `level`.
 */
export interface Player {
  id: string; name: string; label: string; hint: string;
  /** Handicap. A plus handicap, better than scratch, is below zero. */
  hcp: number;
  /** What a score with this golfer is filed under. */
  level: string;
  left: boolean; age: number;
  /** Ball speed and spin against a tour player's. */
  speed: number;
  /** How far the face and path stray, how flush the strike is and how well length is judged, against a scratch player. */
  aim: number; strike: number; length: number;
  /** Pace and line on the green, against a scratch player. */
  putt: number;
  /** Extra ball speed with the driver and woods. */
  long: number;
  /** How much wider or tighter than the rest of the bag each part of it is: below 1 is better. */
  driver: number; irons: number; wedges: number;
  /** How much of the trouble of a bad lie or of sand gets through to this golfer. Below 1 is better at escaping. */
  escape: number; sand: number;
  /** How high the ball flies. */
  flight: number;
  /** Degrees every full swing curves: positive is a slice, to the right for a right-hander and to the left for a left-hander. */
  slice: number;
  /** How fast they run on foot, against the usual. It goes with how athletic they are and is never shown to the player. */
  run: number;
  /** Pounds. It decides how far food and drink go in them. */
  weight: number;
  /** Shaking hands, from 0 to 1, which spoils short shots. Nobody is born with it. */
  jitter?: number;
}

/** Handicap, ball speed, aim, strike, length and putting: the averages everybody is built on. */
const AVERAGES: readonly (readonly [number, number, number, number, number, number])[] = [
  [-8, 1.008, 0.8, 0.68, 0.8, 0.8],
  [-5, 1, 0.85, 0.75, 0.85, 0.85],
  [0, 0.95, 1, 1, 1, 1],
  [5, 0.915, 1.32, 1.25, 1.3, 1.15],
  [10, 0.895, 1.7, 1.5, 1.6, 1.35],
  [18, 0.86, 2.35, 1.9, 2.1, 1.65],
  [28, 0.815, 3.1, 2.4, 2.7, 2.1],
  [36, 0.775, 3.9, 3.2, 3.4, 2.7],
];

/** A value for any handicap from a short table of them, sorted by handicap. */
export function byHandicap(hcp: number, table: readonly (readonly [hcp: number, value: number])[]): number {
  let i = 1; while (i < table.length - 1 && hcp > table[i][0]) i++;
  const [a, va] = table[i - 1], [b, vb] = table[i], k = Math.max(0, Math.min(1, (hcp - a) / (b - a)));
  return va + (vb - va) * k;
}
const average = (hcp: number, column: 1 | 2 | 3 | 4 | 5): number => byHandicap(hcp, AVERAGES.map((r) => [r[0], r[column]] as const));

/**
 * The levels that records have always been kept under, with the names they had. A round played with any golfer is filed
 * by handicap, so bests and leaderboard cards from before golfers had names still count. Tour pros share one level.
 */
const NAMED: Record<string, [hcp: number, name: string]> = { tour: [-5, 'Tour player'], scratch: [0, 'Scratch amateur'], five: [5, '5 handicap'], ten: [10, '10 handicap'], eighteen: [18, '18 handicap'], high: [28, '28 handicap'] };
export function levelFor(hcp: number): string {
  if (hcp <= -4) return 'tour';
  return Object.keys(NAMED).find((k) => NAMED[k][0] === hcp) ?? (hcp < 0 ? `plus${-hcp}` : `h${hcp}`);
}
export function levelHandicap(level: string): number {
  return NAMED[level]?.[0] ?? (/^plus\d+$/.test(level) ? -Number(level.slice(4)) : /^h\d+$/.test(level) ? Number(level.slice(1)) : 0);
}
export const levelName = (level: string): string => NAMED[level]?.[1] ?? (/^plus\d+$/.test(level) ? `+${level.slice(4)} handicap` : /^h\d+$/.test(level) ? `${level.slice(1)} handicap` : playerBy(level).label);
export const handicap = (hcp: number): string => (hcp < 0 ? `+${-hcp}` : String(hcp));

/** What a golfer weighs when nothing is said about them, and the weight that food and drink are measured against. */
export const AVERAGE_WEIGHT = 180;
/** What sets one golfer apart from the average for their handicap. All are multipliers but `slice`. */
type Traits = Partial<Pick<Player, 'run' | 'speed' | 'aim' | 'strike' | 'length' | 'putt' | 'long' | 'driver' | 'irons' | 'wedges' | 'escape' | 'sand' | 'flight' | 'slice' | 'weight'>>;
function golfer(id: string, name: string, age: number, hcp: number, hint: string, t: Traits = {}, left = false): Player {
  return {
    id, name, age, label: name, hint, hcp, level: levelFor(hcp), left,
    speed: average(hcp, 1) * (t.speed ?? 1), aim: average(hcp, 2) * (t.aim ?? 1), strike: average(hcp, 3) * (t.strike ?? 1), length: average(hcp, 4) * (t.length ?? 1), putt: average(hcp, 5) * (t.putt ?? 1),
    long: t.long ?? 1, driver: t.driver ?? 1, irons: t.irons ?? 1, wedges: t.wedges ?? 1, escape: t.escape ?? 1, sand: t.sand ?? 1, flight: t.flight ?? 1, slice: t.slice ?? 0, run: t.run ?? 1, weight: t.weight ?? AVERAGE_WEIGHT,
  };
}

/** Best first. */
export const PLAYERS: readonly Player[] = [
  golfer('jaylen', 'Jaylen Cross', 25, -8, 'Overpowering length, towering irons, great escapes, and the putts that matter. The driver can wander.', { speed: 1.105, long: 0.988, driver: 1.3, irons: 0.85, wedges: 0.85, escape: 0.45, sand: 0.7, putt: 0.9, flight: 1.06, run: 1.2, weight: 195 }),
  golfer('wes', 'Wes Calloway', 29, -7, 'The best iron player there is. Long, very straight and a solid putter.', { speed: 1.05, long: 0.983, irons: 0.65, strike: 0.85, driver: 0.9, escape: 0.85, run: 1.08, weight: 205 }),
  golfer('cormac', 'Cormac Devlin', 36, -6, 'The best driver of the ball, huge and high. Wedges and putter run hot and cold.', { speed: 1.133, long: 0.983, driver: 0.75, wedges: 1.2, putt: 1.15, flight: 1.06, run: 1.15, weight: 165 }),
  golfer('soren', 'Soren Lindqvist', 29, -5, 'Towering irons and a cool head, but an ordinary putter.', { irons: 0.85, putt: 1.2, flight: 1.05, run: 1.12, weight: 190 }),
  golfer('imani', 'Imani Brooks', 26, -4, 'Rarely misses a fairway, and superb with a wedge. Medium length.', { speed: 0.97, driver: 0.7, wedges: 0.72, run: 1.16, weight: 145 }),
  golfer('mateo', 'Mateo Arriaga', 23, -2, 'Hugely long and a magician from trouble, but wild off the tee.', { speed: 1.08, long: 1.034, driver: 1.5, escape: 0.45, sand: 0.75, run: 1.14, weight: 170 }, true),
  golfer('grace', 'Grace Paik', 19, 0, 'A college player with a superb putting stroke. Short off the tee.', { speed: 0.955, putt: 0.7, driver: 0.85, run: 1.08, weight: 125 }),
  golfer('declan', 'Declan Rafferty', 45, 3, 'A links player who keeps it low and copes with wind, rain and bad lies.', { flight: 0.86, escape: 0.6, run: 0.96, weight: 190 }),
  golfer('walt', 'Walt Begay', 58, 5, 'A city course legend. Short and straight, and deadly from 100 yards.', { speed: 0.955, aim: 0.78, wedges: 0.65, putt: 0.9, run: 0.88, weight: 180 }),
  golfer('priya', 'Priya Raman', 34, 7, 'Consistent everywhere and great at nothing.', { aim: 0.93, strike: 0.82, length: 0.85, run: 1.0, weight: 130 }, true),
  golfer('tank', 'Tank Kowalski', 38, 10, 'An old lineman with the longest drive among the amateurs, and clumsy hands around the green.', { speed: 1.02, long: 1.085, driver: 1.1, wedges: 1.4, length: 1.15, putt: 1.15, run: 1.02, weight: 280 }),
  golfer('colette', 'Colette Marchand', 52, 12, 'Lovely from a bunker and short with every club.', { speed: 0.94, sand: 0.4, wedges: 0.8, run: 0.9, weight: 135 }),
  golfer('dale', 'Dale Hutchins', 61, 15, 'A big slice, but holes putts from everywhere.', { slice: 3, putt: 0.65, run: 0.82, weight: 235 }),
  golfer('kenji', 'Kenji Mori', 41, 18, 'Good irons and a terrible driver.', { irons: 0.72, driver: 1.45, run: 0.98, weight: 160 }),
  golfer('jerry', 'Jerry Golf', 32, 20, 'Long for his handicap and a good putter. Contact comes and goes, so anything can happen.', { speed: 1.01, long: 1.012, strike: 1.3, aim: 1.08, putt: 0.75, run: 0.95, weight: 175 }),
  golfer('bev', 'Bev Santangelo', 68, 22, 'A retired teacher. Never far, and never in much trouble.', { speed: 0.92, aim: 0.65, strike: 0.75, run: 0.76, weight: 150 }),
  golfer('micah', 'Micah Lightgolf', 30, 23, 'Jerry from the other side, and not quite as good.', { speed: 1.01, long: 1.008, strike: 1.3, aim: 1.08, putt: 0.8, run: 0.92, weight: 170 }, true),
  golfer('tyler', 'Tyler Voss', 24, 25, 'Swings out of his shoes, with the odd flash of brilliance.', { speed: 1.11, long: 1.05, aim: 1.2, strike: 1.3, run: 1.06, weight: 180 }, true),
  golfer('gus', 'Gus Pappas', 74, 28, 'Tops it, chunks it, then chips in.', { strike: 1.2, wedges: 0.65, run: 0.7, weight: 220 }),
  golfer('trevor', 'Trevor Thin', 32, 36, 'No redeeming skill whatsoever.', { aim: 1.1, strike: 1.15, wedges: 1.2, putt: 1.2, escape: 1.3, sand: 1.5, slice: 3, run: 0.74, weight: 140 }),
];

/** Who stands in for a level of play, for rounds and settings saved before golfers had names. */
const STANDS_IN: Record<string, string> = { tour: 'soren', scratch: 'grace', five: 'walt', ten: 'tank', eighteen: 'kenji', high: 'gus' };
export const playerBy = (id: string | undefined): Player => PLAYERS.find((p) => p.id === (STANDS_IN[id ?? ''] ?? id)) ?? PLAYERS.find((p) => p.id === STANDS_IN.scratch)!;
/** A golfer with nothing to set them apart, for measuring against. */
export const typicalPlayer = (hcp: number): Player => golfer(`typical${hcp}`, `${handicap(hcp)} handicap`, 30, hcp, '');
/** The plain scratch golfer, for working things out about a course. */
export const SCRATCH: Player = typicalPlayer(0);
