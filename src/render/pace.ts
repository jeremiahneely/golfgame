/**
 * How often the course is drawn. Drawing is most of what a phone spends its battery on here, so frames that nobody would miss are left out.
 * Whatever moves next is drawn with the real time passed, so nothing slows down.
 */

/** Seconds without a touch before battery saver counts the player as waiting. */
export const IDLE = 4;

/** The least time, in milliseconds, from one drawn frame to the next. */
export function spacing(now: { touch: boolean; panel: boolean; saver: boolean; calm: boolean; idle: number }): number {
  // Behind a panel, which dims the course, and over a ball that nobody is touching, half of 60 is enough. 29 gives 30 on 60, 90 and 120 Hz screens.
  if (now.panel || (now.saver && now.calm && now.idle >= IDLE)) return HALF;
  // A phone whose screen runs at 120 draws at 60. Screens of 90 and below are left alone, as skipping every other frame there would show.
  return now.touch ? 10 : 0;
}
export const HALF = 29;
