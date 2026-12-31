import { Group, type Mesh, type Object3D, Quaternion, Vector3 } from 'three';
import { Outback } from '../actors/outback';
import type { Course } from '../course/course';
import { Neighbour, type Yard } from '../people/neighbour';
import { breach } from '../render/buildings';
import { sunDirection } from '../render/sun';

type Spot = { x: number; z: number };
/** Further than this from the eye the car is not drawn, parked or moving. */
const PARKED = 190, SIGHT = 420;
const UP = new Vector3(0, 1, 0), N = new Vector3(), Q = new Quaternion(), TILT = { x: 0, y: 0, z: 0 };

/** Puts the homeowner's car on the course. */
export class Driveway {
  readonly group = new Group(); readonly car: Neighbour; private readonly model = new Outback(); private readonly sun: Vector3; private was = 0; private dive = 0; private lean = 0;
  constructor(private readonly course: Course, yard: Yard) {
    this.group.userData.moves = true; this.car = new Neighbour(course, yard); this.sun = sunDirection(course.data); this.group.add(this.model.group, this.model.shade); this.group.traverse((o) => { o.layers.set(1); o.castShadow = false; }); this.model.shade.renderOrder = -1;
  }
  /** Leaves a gap in the fence where the car went through. */
  breach(scene: Object3D, at: Spot): void { const built = scene.getObjectByName('built'); if (built) breach(built, at, this.course.height(at.x, at.z), 1.7); }
  /** Draws it where it is, leaning as it brakes and turns. */
  show(dt: number, eye: Spot): void {
    const c = this.car, { group, shade } = this.model, d = Math.hypot(c.x - eye.x, c.z - eye.z); group.visible = shade.visible = d < (c.mode === 'parked' ? PARKED : SIGHT); if (!group.visible) return; this.model.manned = c.mode !== 'parked';
    const pull = dt > 0 ? Math.max(-12, Math.min(12, (c.speed - this.was) / dt)) : 0, ease = 1 - Math.exp(-7 * dt); this.was = c.speed; this.dive += (-pull * 0.0045 - this.dive) * ease; this.lean += (Math.max(-0.09, Math.min(0.09, c.steer * c.speed * 0.016)) - this.lean) * ease;
    this.course.gradient(c.x, c.z, TILT); N.set(-TILT.x, 1, -TILT.z).normalize(); group.position.set(c.x, c.y, c.z); group.quaternion.setFromUnitVectors(UP, N).multiply(Q.setFromAxisAngle(UP, c.yaw)); this.model.pose(c.roll, c.steer, this.dive, this.lean);
    shade.position.set(c.x - this.sun.x * 0.6, 0, c.z - this.sun.z * 0.6); shade.position.y = this.course.height(shade.position.x, shade.position.z) + 0.035; shade.quaternion.copy(group.quaternion);
  }
  dispose(): void { this.group.traverse((o) => { const m = (o as Mesh).material; if (m && !Array.isArray(m)) m.dispose(); }); }
}
