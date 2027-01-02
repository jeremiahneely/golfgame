import { MathUtils, Vector3, type PerspectiveCamera } from 'three';
import type { Course } from '../course/course';

/** Eases the view toward a wanted position and target. */
export class CameraRig {
  private readonly at = new Vector3();
  private readonly look = new Vector3();
  private readonly wantAt = new Vector3();
  private readonly wantLook = new Vector3();
  private fov = 50;
  private wantFov = 50;
  /** Extra tilt and zoom the player adds while planning. */
  pitch = 0;

  constructor(private readonly camera: PerspectiveCamera, private readonly course: Course) {}

  /** Height of the floor indoors, or null out on the course. */
  level: number | null = null;
  /** Set by drink: how far the head rolls and nods, in radians. */
  roll = 0; nod = 0;
  private floor(x: number, z: number): number { return this.level ?? Math.max(this.course.height(x, z), this.course.waterLevel(x, z)); }

  want(x: number, up: number, z: number, look: { x: number; y: number; z: number }, fov: number): void {
    this.wantAt.set(x, this.floor(x, z) + up, z); this.wantLook.set(look.x, look.y, look.z); this.wantFov = fov;
  }
  /** Puts the eye exactly here, whatever the ground does below, for a camera on a wire or a tower. */
  put(x: number, y: number, z: number, look: { x: number; y: number; z: number }, fov: number): void { this.wantAt.set(x, y, z); this.wantLook.set(look.x, look.y, look.z); this.wantFov = fov; }
  /** Jump straight to the next wanted view instead of easing to it. */
  cut(): void { this.jump = true; }
  private jump = true;

  update(dt: number, move: number, turn: number): void {
    if (this.jump) { this.at.copy(this.wantAt); this.look.copy(this.wantLook); this.fov = this.wantFov; this.jump = false; }
    const a = 1 - Math.exp(-dt * move), b = 1 - Math.exp(-dt * turn);
    this.at.lerp(this.wantAt, a); this.look.lerp(this.wantLook, b); this.fov = Math.abs(this.wantFov - this.fov) < 0.02 ? this.wantFov : MathUtils.lerp(this.fov, this.wantFov, a);
    const c = this.camera;
    c.position.copy(this.at);
    c.position.y = Math.max(c.position.y, this.floor(this.at.x, this.at.z) + 0.25);
    c.lookAt(this.look);
    if (this.roll || this.nod) { c.rotateZ(this.roll); c.rotateX(this.nod); }
    c.fov = this.lens(this.fov);
    c.updateProjectionMatrix();
  }

  get aspect(): number { return this.camera.aspect; }
  /** The angle a lens really gets. Portrait screens would otherwise see a very narrow slice. */
  lens(fov: number): number { return this.aspect < 1 ? Math.min(78, fov * this.widening) : fov; }
  /** The lens to ask for to get this angle. */
  unlens(angle: number): number { return this.aspect < 1 ? angle / this.widening : angle; }
  private get widening(): number { return 1 + (1 - this.aspect) * 0.55; }

  /** How far behind a spot the eye can stand, up to `back`, before it is in a wall. */
  room(from: { x: number; y: number; z: number }, fx: number, fz: number, back: number, over: number): number {
    const b = this.course.structures, free = (d: number) => { const x = from.x - fx * d - fz * over, z = from.z - fz * d + fx * over; return !b.near(x, z) || !b.push(x, z, from.y + 1.1, 0.3, WALL); };
    let d = back; for (let k = 1.2; k <= back; k += 0.2) if (!free(k)) { d = Math.max(1.2, k - 0.2); break; }
    return d;
  }

  /** Behind the ball, a little closer for a `short` shot, and right of the target line, so the golfer stands to the left of it and never covers it. */
  address(ball: { x: number; y: number; z: number }, aim: number, distance: number, putting: boolean, short = false, left = false): void {
    const h = (aim * Math.PI) / 180, fx = Math.sin(h), fz = -Math.cos(h);
    const tall = this.camera.aspect < 1, side = left ? -1 : 1, over = side * (putting ? 0.7 : tall ? 0.5 : 0.6), usual = (putting ? 3.1 : short ? 3.5 : 4.7) + (tall ? 0.7 : 0), back = this.room(ball, fx, fz, usual, over);
    // With its back to a wall the eye goes up instead.
    const up = (putting ? 1.95 : short ? 1.7 : 1.85) + (usual - back) * 0.3;
    const reach = Math.max(6, Math.min(distance, 60));
    // Turning a little to the left keeps the golfer in a narrow picture, and clear of the panel in a wide one.
    const turn = side * reach * (tall ? 0.085 : 0.13), tx = ball.x + fx * reach + fz * turn, tz = ball.z + fz * reach - fx * turn;
    const x = ball.x - fx * back - fz * over, z = ball.z - fz * back + fx * over;
    let level = this.floor(tx, tz) + (putting ? 0 : 0.6), y = this.floor(x, z) + up;
    if (!putting) {
      // Level with the ball's own ground even when a bank rises behind the tee, and never looking so far up a hill that the ball drops out of sight.
      y = Math.max(ball.y + up, this.floor(x, z) + 0.9);
      const down = Math.atan2(y - ball.y, Math.hypot(back, over)) - MathUtils.degToRad(21.5);
      level = Math.min(level, y - Math.tan(down) * Math.hypot(tx - x, tz - z));
    }
    this.want(x, y - this.floor(x, z), z, { x: tx, y: level + this.pitch * reach, z: tz }, putting ? 46 : 48);
  }
}
const WALL = { x: 0, z: 0, depth: 0 };
