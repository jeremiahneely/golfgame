import { Matrix4, Vector3, type Object3D, type PerspectiveCamera } from 'three';

/**
 * Motion blur in a fast cart, as a camera with its shutter open would see it. Each spot of the picture is found in space from its depth, and smeared along the way
 * it crosses the screen as the cart travels: a lot for the ground and trees going by, hardly at all far off, and none for the sky or for the cart itself,
 * which travels with the eye. Both renderers draw it from these numbers, in the pass that turns the scene into a picture.
 */

/** Speeds in metres a second where the blur begins and where it is in full. The cart does 22, or 49 mph, when new. */
const BEGINS = 8, FULL = 20;
/** How long the shutter stays open at full speed, in seconds. A film camera's is a 48th; this is a little longer, to be felt. */
const SHUTTER = 1 / 30;
/** Half the width, the height and half the length of the cart with people in it, in metres, with a little to spare. */
const HALF_WIDE = 0.72, HIGH = 2.05, HALF_LONG = 1.3;
/** The box that is the cart starts this far up, so that the ground under it still streams by. */
const CLEAR = 0.07;

/** How much of the effect a speed brings, 0 to 1. */
export function rushAt(speed: number): number {
  const t = Math.min(1, Math.max(0, (speed - BEGINS) / (FULL - BEGINS)));
  return t * t * (3 - 2 * t);
}

/** What is being driven: the cart and its speed over the ground. */
export interface Driven { cart: Object3D; vx: number; vz: number }

export class Rush {
  strength = 0;
  /** How far the eye travels while the shutter is open, in metres, as the eye sees it. */
  readonly travel = new Vector3();
  /** Takes a point from in front of the eye into a box where the cart is everything from -1 to 1 each way. */
  readonly cart = new Matrix4();

  /** Once a frame, after the camera has moved. `driven` is null when the player is not driving. */
  aim(dt: number, camera: PerspectiveCamera, driven: Driven | null): void {
    // Out of the cart the view has usually jumped somewhere else, so the blur goes at once.
    if (!driven) { this.strength = 0; return; }
    const speed = Math.hypot(driven.vx, driven.vz), want = rushAt(speed);
    // It builds up gently and dies quickly, so that hitting something stops it.
    this.strength += (want - this.strength) * (1 - Math.exp(-dt * (want > this.strength ? 3 : 8)));
    if (this.strength < 0.004) { this.strength = 0; return; }
    camera.updateMatrixWorld();
    this.travel.set(driven.vx, 0, driven.vz).transformDirection(camera.matrixWorldInverse).multiplyScalar(speed * SHUTTER * this.strength);
    driven.cart.updateMatrixWorld();
    const high = (HIGH - CLEAR) / 2;
    this.cart.makeScale(1 / HALF_WIDE, 1 / high, 1 / HALF_LONG).multiply(SHIFT.makeTranslation(0, -CLEAR - high, 0)).multiply(INTO.copy(driven.cart.matrixWorld).invert()).multiply(camera.matrixWorld);
  }
}
const SHIFT = new Matrix4(), INTO = new Matrix4();
