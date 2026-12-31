import { Vector2, Vector3, Vector4, type Object3D, type PerspectiveCamera } from 'three';

/**
 * The rush of speed in a fast cart: the picture streaks out from the point the cart is heading for, more the faster it goes and the nearer the edge
 * of the screen, while the cart and whoever is in it stay sharp. Both renderers draw it from these numbers, in the pass that turns the scene into a picture.
 */

/** Speeds in metres a second where the streaks begin and where they are longest. The cart does 22, or 49 mph, when new. */
const BEGINS = 10, FULL = 21;
/** Half the width, the height and half the length of the cart with people in it, in metres, with a little to spare. */
const HALF_WIDE = 0.72, HIGH = 2.05, HALF_LONG = 1.3;

/** How hard the streaks should come, 0 to 1, at a speed, looking `ahead` of the way of travel (1 along it, 0 across it). */
export function rushAt(speed: number, ahead: number): number {
  return ease((speed - BEGINS) / (FULL - BEGINS)) * ease((ahead - 0.35) / 0.5);
}
const ease = (x: number): number => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

/** What is being driven: the cart and its speed over the ground. */
export interface Driven { cart: Object3D; vx: number; vz: number }

export class Rush {
  strength = 0;
  /** Where the streaks run from, in the screen's own measure: -1 to 1 each way, up positive. */
  readonly from = new Vector2();
  /** The middle and the half size of the patch of screen the cart is in, the same way. */
  readonly patch = new Vector4(0, 0, 0, 0);
  /** Nothing further off than this, in metres ahead of the eye, counts as the cart. */
  reach = 0;

  /** Once a frame, after the camera has moved. `driven` is null when the player is not driving. */
  aim(dt: number, camera: PerspectiveCamera, driven: Driven | null): void {
    // Out of the cart the view has usually jumped somewhere else, so the streaks go at once.
    if (!driven) { this.strength = 0; return; }
    camera.updateMatrixWorld();
    const speed = Math.hypot(driven.vx, driven.vz), x = speed > 0.1 ? driven.vx / speed : 0, z = speed > 0.1 ? driven.vz / speed : 0;
    camera.getWorldDirection(LOOK); const flat = Math.hypot(LOOK.x, LOOK.z) || 1, want = rushAt(speed, (LOOK.x * x + LOOK.z * z) / flat);
    // They build up gently and die quickly, so that hitting something stops them.
    this.strength += (want - this.strength) * (1 - Math.exp(-dt * (want > this.strength ? 3 : 8)));
    if (this.strength < 0.004) { this.strength = 0; return; }
    if (want > 0) { AT.set(camera.position.x + x * 1000, camera.position.y, camera.position.z + z * 1000).project(camera); this.from.set(clamp(AT.x), clamp(AT.y)); }
    let left = 9, right = -9, low = 9, high = -9, far = 0;
    driven.cart.updateMatrixWorld();
    for (let i = 0; i < 8; i++) {
      AT.set(i & 1 ? HALF_WIDE : -HALF_WIDE, i & 2 ? HIGH : 0, i & 4 ? HALF_LONG : -HALF_LONG).applyMatrix4(driven.cart.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
      far = Math.max(far, -AT.z); AT.z = Math.min(AT.z, -camera.near); AT.applyMatrix4(camera.projectionMatrix);
      left = Math.min(left, AT.x); right = Math.max(right, AT.x); low = Math.min(low, AT.y); high = Math.max(high, AT.y);
    }
    this.patch.set((left + right) / 2, (low + high) / 2, (right - left) / 2, (high - low) / 2); this.reach = far + 0.2;
  }
}
const clamp = (v: number): number => Math.min(0.6, Math.max(-0.6, v));
const LOOK = new Vector3(), AT = new Vector3();
