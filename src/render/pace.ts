/**
 * How often the course is drawn. Drawing is most of what a phone spends its battery on here, so frames that nobody would miss are left out.
 * Whatever moves next is drawn with the real time passed, so nothing slows down.
 */

/** The least time, in milliseconds, from one drawn frame to the next. */
export function spacing(now: { touch: boolean; panel: boolean; saver: boolean }): number {
  // Behind a panel, which dims the course, half of 60 is enough, and battery saver asks for no more anywhere. 29 gives 30 on 60, 90 and 120 Hz screens.
  if (now.panel || now.saver) return HALF;
  // A phone whose screen runs at 120 draws at 60. Screens of 90 and below are left alone, as skipping every other frame there would show.
  return now.touch ? 10 : 0;
}
const HALF = 29;

/** The longest a frame is waited for, in milliseconds, before the game stops counting on being told that it was drawn. */
export const PATIENCE = 1000;
/**
 * Counts the frames handed to the graphics card and not yet reported drawn, so that no more are piled on a card that is behind.
 * The game stands still while this says busy, and a browser may never send a report, so an old frame is given up on.
 */
export class Backlog {
  private readonly out = new Set<{ at: number }>(); private done = 0;
  /** What a frame keeps the graphics card busy for, in milliseconds, evened out. A frame that waited its turn counts from when the one before it was done. */
  took = 0;
  constructor(private readonly now: () => number = () => performance.now()) {}
  sent(drawn: Promise<unknown>): void { const frame = { at: this.now() }, over = () => { const now = this.now(), took = now - Math.max(frame.at, this.done); this.done = now; if (this.out.delete(frame)) this.took += (took - this.took) * (this.took ? 0.06 : 1); }; this.out.add(frame); drawn.then(over, over); }
  busy(): boolean { const old = this.now() - PATIENCE; for (const f of this.out) if (f.at < old) this.out.delete(f); return this.out.size >= 3; }
}
