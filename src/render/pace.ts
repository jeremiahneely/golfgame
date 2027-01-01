/**
 * How often the course is drawn. Drawing is most of what a phone spends its battery on here, so frames that nobody would miss are left out.
 * Whatever moves next is drawn with the real time passed, so nothing slows down.
 */

/** The least time, in milliseconds, from one drawn frame to the next. */
export function spacing(now: { touch: boolean; panel: boolean; saver: boolean; rest?: boolean }): number {
  // Behind a panel, which dims the course, half of 60 is enough, and battery saver asks for no more anywhere. 29 gives 30 on 60, 90 and 120 Hz screens.
  // The same goes for a phone in the hand of somebody who stands still: see `Rest`.
  if (now.panel || now.saver || (now.touch && now.rest)) return HALF;
  // A phone whose screen runs at 120 draws at 60. Screens of 90 and below are left alone, as skipping every other frame there would show.
  return now.touch ? 10 : 0;
}
const HALF = 29;

/** How long nothing may have happened, in milliseconds, before the picture rests. */
const QUIET = 1000;
/** Less than this between two pictures, in metres or radians, is the eye coming to a stop. */
const STILL = 0.0004;
/** The same for the lens, in degrees. */
const ZOOM = 0.02;
interface Eye { position: { x: number; y: number; z: number }; quaternion: { x: number; y: number; z: number; w: number }; fov: number }
/**
 * Finds the moments when 30 pictures a second look like 60: the eye stands still, nobody touches anything and nothing but grass, leaves and water moves. Much of a round is like that, and a
 * phone that was let off half its work then is cooler, and so faster, when something does move. The first touch ends it at once.
 */
export class Rest {
  private at = 0; private readonly was = { x: NaN, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1, fov: 0 };
  /** Something happened: a touch, a key or anything else that wants all pictures. */
  stir(now: number): void { this.at = now; }
  /** Call after each picture, with the eye it was drawn for and whether anything else in the game moves. */
  drawn(now: number, { position: p, quaternion: q, fov }: Eye, moving: boolean): void {
    const w = this.was, turn = Math.hypot(q.x - w.qx, q.y - w.qy, q.z - w.qz, q.w - w.qw) * 2;
    if (moving || !(Math.hypot(p.x - w.x, p.y - w.y, p.z - w.z) < STILL) || turn > STILL || Math.abs(fov - w.fov) > ZOOM) this.at = now;
    w.x = p.x; w.y = p.y; w.z = p.z; w.qx = q.x; w.qy = q.y; w.qz = q.z; w.qw = q.w; w.fov = fov;
  }
  resting(now: number): boolean { return now - this.at > QUIET; }
}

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
