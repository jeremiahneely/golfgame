/** Who is swinging. Distances and misses follow published averages for each handicap; see the README for sources. */
export interface Player {
  /** `name` is short, for a row of buttons; `label` stands on its own. */
  id: string; name: string; label: string; hint: string;
  /** Ball speed and spin against a tour player's. */
  speed: number;
  /** How far the face and path stray, how flush the strike is and how well length is judged, against a scratch player. */
  aim: number; strike: number; length: number;
  /** Pace and line on the green, against a scratch player. */
  putt: number;
}

export const PLAYERS: readonly Player[] = [
  { id: 'tour', name: 'Tour', label: 'Tour player', hint: 'Long, and rarely wild.', speed: 1, aim: 0.85, strike: 0.75, length: 0.85, putt: 0.85 },
  { id: 'scratch', name: 'Scratch', label: 'Scratch amateur', hint: 'Solid contact and small misses.', speed: 0.95, aim: 1, strike: 1, length: 1, putt: 1 },
  { id: 'five', name: '5', label: '5 handicap', hint: 'Good distance, with a loose one now and then.', speed: 0.915, aim: 1.32, strike: 1.25, length: 1.3, putt: 1.15 },
  { id: 'ten', name: '10', label: '10 handicap', hint: 'Most fairways are in play, and some strikes are thin.', speed: 0.895, aim: 1.7, strike: 1.5, length: 1.6, putt: 1.35 },
  { id: 'eighteen', name: '18', label: '18 handicap', hint: 'Shorter, with a wide pattern to plan around.', speed: 0.86, aim: 2.35, strike: 1.9, length: 2.1, putt: 1.65 },
  { id: 'high', name: '28', label: '28 handicap', hint: 'Short, and every hazard is live.', speed: 0.815, aim: 3.1, strike: 2.4, length: 2.7, putt: 2.1 },
];
export const SCRATCH = PLAYERS[1];
export const playerBy = (id: string | undefined): Player => PLAYERS.find((p) => p.id === id) ?? SCRATCH;
