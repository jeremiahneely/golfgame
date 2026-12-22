/** Who is swinging. Distances and misses follow published averages for each handicap; see the README for sources. */
export interface Player {
  id: string; name: string; hint: string;
  /** Ball speed and spin against a tour player's. */
  speed: number;
  /** How far the face and path stray, how flush the strike is and how well length is judged, against a scratch player. */
  aim: number; strike: number; length: number;
  /** Pace and line on the green, against a scratch player. */
  putt: number;
}

export const PLAYERS: readonly Player[] = [
  { id: 'tour', name: 'Tour', hint: 'A tour player: long, and rarely wild.', speed: 1, aim: 0.85, strike: 0.75, length: 0.85, putt: 0.85 },
  { id: 'scratch', name: 'Scratch', hint: 'A scratch amateur: solid contact and small misses.', speed: 0.95, aim: 1, strike: 1, length: 1, putt: 1 },
  { id: 'five', name: '5', hint: 'A 5 handicap: good distance, with a loose one now and then.', speed: 0.915, aim: 1.32, strike: 1.25, length: 1.3, putt: 1.15 },
  { id: 'ten', name: '10', hint: 'A 10 handicap: most fairways are in play, and some strikes are thin.', speed: 0.895, aim: 1.7, strike: 1.5, length: 1.6, putt: 1.35 },
  { id: 'eighteen', name: '18', hint: 'An 18 handicap: shorter, with a wide pattern to plan around.', speed: 0.86, aim: 2.35, strike: 1.9, length: 2.1, putt: 1.65 },
  { id: 'high', name: '28', hint: 'A 28 handicap: short, and every hazard is live.', speed: 0.815, aim: 3.1, strike: 2.4, length: 2.7, putt: 2.1 },
];
export const SCRATCH = PLAYERS[1];
export const playerBy = (id: string | undefined): Player => PLAYERS.find((p) => p.id === id) ?? SCRATCH;
