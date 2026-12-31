import { Matrix4, Quaternion, Vector3 } from 'three';
import { G } from '../physics/types';
import type { Pose, Rig } from './rig';

/** What a falling golfer can hit. `Surroundings` in src/game/wreck.ts is one. */
export interface Obstacles {
  floor(x: number, z: number, y: number): number;
  side(x: number, y: number, z: number, r: number): { x: number; z: number; depth: number } | null;
  depth(x: number, z: number): number;
}
/** Joints, left before right. */
const JOINTS = ['hip', 'shoulder', 'elbow', 'hand', 'knee', 'foot'] as const, BONES = { hip: 'upperleg01', shoulder: 'upperarm01', elbow: 'lowerarm01', hand: 'wrist', knee: 'lowerleg01', foot: 'foot' };
type Joint = (typeof JOINTS)[number];
const HEAD = 12, SIZE = [0.12, 0.12, 0.11, 0.11, 0.05, 0.05, 0.05, 0.05, 0.07, 0.07, 0.06, 0.06, 0.12], STEP = 1 / 120;
const at = (j: Joint, side: number): number => JOINTS.indexOf(j) * 2 + side;

/** A golfer with no say in the matter: thirteen joints held together by bones, thrown through the air. */
export class Ragdoll {
  readonly p = Array.from({ length: 13 }, () => new Vector3()); private readonly was = Array.from({ length: 13 }, () => new Vector3());
  private readonly rest: Vector3[]; private readonly root: Vector3; private readonly bones: [a: number, b: number, length: number, least: boolean][] = [];
  /** Hardest blow against a trunk or a wall, in metres a second. */
  struck = 0; time = 0; rested = false; swam = false;
  private spare = 0; private still = 0;
  /** Moves a joint of radius `r` out of anything else that is in the way. */
  clear: ((q: Vector3, r: number) => void) | null = null;

  constructor(rig: Rig, private readonly round: Obstacles) {
    const r = rig.body.rest; this.root = r.root.head;
    this.rest = JOINTS.flatMap((j) => ['L', 'R'].map((s) => r[`${BONES[j]}.${s}`].head.clone())); this.rest.push(r.head.head.clone().add(new Vector3(0, 0.09, 0.02)));
    const tie = (a: number, b: number, k = 1, least = false) => { this.bones.push([a, b, this.rest[a].distanceTo(this.rest[b]) * k, least]); };
    // The trunk is a stiff frame; limbs only keep their length and never fold flat.
    for (const [a, b] of [['hip', 'hip'], ['shoulder', 'shoulder'], ['hip', 'shoulder'], ['shoulder', 'hip']] as [Joint, Joint][]) tie(at(a, 0), at(b, 1));
    for (const s of [0, 1]) {
      tie(at('hip', s), at('shoulder', s)); tie(at('shoulder', s), at('elbow', s)); tie(at('elbow', s), at('hand', s)); tie(at('hip', s), at('knee', s)); tie(at('knee', s), at('foot', s));
      tie(HEAD, at('shoulder', s)); tie(HEAD, at('hip', s), 0.94, true); tie(at('shoulder', s), at('hand', s), 0.45, true); tie(at('hip', s), at('foot', s), 0.5, true); tie(at('elbow', s), at('hip', s), 0.5, true); tie(at('knee', s), at('shoulder', s), 0.5, true);
    }
    tie(at('knee', 0), at('knee', 1), 0.8, true); tie(at('foot', 0), at('foot', 1), 0.6, true);
  }

  /** Starts from a pose held in the frame `place`, already moving. `spin` is about the hips, in radians a second. */
  throw(rig: Rig, pose: Pose, place: Matrix4, v: Vector3, spin: Vector3): void {
    const { p } = this, trunk = (i: number, q: Quaternion) => this.rest[i].clone().sub(this.root).applyQuaternion(q).add(pose.hip);
    for (const s of [0, 1]) {
      p[at('hip', s)].copy(trunk(at('hip', s), pose.pelvis)); p[at('shoulder', s)].copy(rig.shoulder(pose, s)); p[at('hand', s)].copy(pose.hands[s].at); p[at('foot', s)].copy(pose.feet[s].at);
      p[at('elbow', s)].lerpVectors(p[at('shoulder', s)], p[at('hand', s)], 0.5).addScaledVector(pose.hands[s].elbow, 0.12); p[at('knee', s)].lerpVectors(p[at('hip', s)], p[at('foot', s)], 0.5).addScaledVector(pose.feet[s].knee, 0.15);
    }
    p[HEAD].lerpVectors(p[2], p[3], 0.5).add(this.rest[HEAD].clone().sub(this.rest[2].clone().lerp(this.rest[3], 0.5)).applyQuaternion(pose.chest));
    p.forEach((q) => q.applyMatrix4(place)); const mid = p[0].clone().lerp(p[1], 0.5);
    p.forEach((q, i) => { this.was[i].copy(q).addScaledVector(v, -STEP).addScaledVector(A.crossVectors(spin, B.copy(q).sub(mid)), -STEP); });
    this.time = this.spare = this.still = this.struck = 0; this.rested = this.swam = false;
  }
  get hips(): Vector3 { return A.copy(this.p[0]).lerp(this.p[1], 0.5); }

  step(dt: number): void {
    if (this.rested) return;
    this.time += dt; this.spare += dt; let fast = 0;
    while (this.spare >= STEP) { this.spare -= STEP; fast = this.tick(); }
    this.still = fast < 0.5 ? this.still + dt : 0; if (this.still > 0.35 || this.time > 6) this.rested = true;
  }
  private tick(): number {
    const { p, was, round: o } = this; let fast = 0;
    p.forEach((q, i) => {
      const v = A.subVectors(q, was[i]).multiplyScalar(0.9992); was[i].copy(q); fast = Math.max(fast, v.length() / STEP); q.add(v); q.y -= G * STEP * STEP;
      const r = SIZE[i], wet = o.depth(q.x, q.z); if (wet > 0) { const under = o.floor(q.x, q.z, -Infinity) + wet - q.y; if (under > 0) { this.swam = true; q.y += (G * 1.15 * Math.min(1, under / 0.25)) * STEP * STEP; was[i].lerp(q, 0.03); } }
      // Moved aside, not thrown: otherwise a car creeping past would dash them against the nearest wall.
      if (this.clear) { A.copy(q); this.clear(q, r); A.subVectors(q, A); was[i].addScaledVector(A, 0.92); }
      const h = o.floor(q.x, q.z, q.y) + r;
      if (q.y < h) { q.y = h; was[i].x += (q.x - was[i].x) * 0.055; was[i].z += (q.z - was[i].z) * 0.055; was[i].y = Math.max(was[i].y, q.y - 0.002); }
      const hit = o.side(q.x, q.y, q.z, r); if (hit) {
        const into = -((q.x - was[i].x) * hit.x + (q.z - was[i].z) * hit.z) / STEP; this.struck = Math.max(this.struck, Math.min(30, into));
        q.x += hit.x * hit.depth; q.z += hit.z * hit.depth; if (into > 0) { was[i].x = q.x - (q.x - was[i].x + hit.x * into * STEP) * 0.7; was[i].z = q.z - (q.z - was[i].z + hit.z * into * STEP) * 0.7; }
      }
    });
    for (let n = 0; n < 7; n++) for (const [a, b, length, least] of this.bones) {
      const d = A.subVectors(p[b], p[a]), l = d.length() || 1e-6; if (least && l > length) continue;
      d.multiplyScalar((0.5 * (l - length)) / l); p[a].add(d); p[b].sub(d);
    }
    return fast;
  }

  /** Writes where the body has got to into a pose, seen from a golfer standing unturned at `origin`. */
  pose(out: Pose, origin: Vector3): void {
    const { rest } = this, p = this.p.map((q) => q.clone().sub(origin)), mid = (l: Vector3[], a: number) => l[a].clone().lerp(l[a + 1], 0.5);
    const spine = mid(p, 2).sub(mid(p, 0)), spine0 = mid(rest, 2).sub(mid(rest, 0)), side0 = new Vector3(1, 0, 0);
    out.pelvis.copy(carry(spine0, side0, spine, p[0].clone().sub(p[1]))); out.chest.copy(carry(spine0, side0, spine, p[2].clone().sub(p[3])));
    const nod = p[HEAD].clone().sub(mid(p, 2)), nod0 = rest[HEAD].clone().sub(mid(rest, 2)); out.head.setFromUnitVectors(nod0.applyQuaternion(out.chest).normalize(), nod.normalize()).multiply(out.chest);
    out.hip.copy(mid(p, 0)).sub(mid(rest, 0).sub(this.root).applyQuaternion(out.pelvis));
    for (const s of [0, 1]) {
      const h = out.hands[s], f = out.feet[s], lay = (a: Joint, b: Joint, q: Quaternion) => new Quaternion().setFromUnitVectors(rest[at(b, s)].clone().sub(rest[at(a, s)]).applyQuaternion(q).normalize(), p[at(b, s)].clone().sub(p[at(a, s)]).normalize()).multiply(q);
      // Knees and elbows only ever bend the right way, however the fall left them.
      const bend = (a: Joint, b: Joint, c: Joint, ahead: Vector3) => { const v = p[at(b, s)].clone().sub(p[at(a, s)].clone().lerp(p[at(c, s)], 0.5)), k = v.dot(ahead); return v.addScaledVector(ahead, Math.max(0.05, Math.abs(k)) - k).normalize(); };
      f.at.copy(p[at('foot', s)]); f.turn.copy(lay('knee', 'foot', out.pelvis)); f.toe = 0; f.knee.copy(bend('hip', 'knee', 'foot', new Vector3(0, 0, 1).applyQuaternion(out.pelvis)));
      h.at.copy(p[at('hand', s)]); h.turn.copy(lay('elbow', 'hand', out.chest)); h.elbow.copy(bend('shoulder', 'elbow', 'hand', new Vector3(0, 0, -1).applyQuaternion(out.chest))); h.curl = 0.4; h.joined = 0; h.putt = 0; h.worked = 0; h.collar.set(0, 0, 0);
    }
  }
}
const A = new Vector3(), B = new Vector3();
/** The turn that takes one line and the side beside it onto another. */
function carry(a0: Vector3, b0: Vector3, a1: Vector3, b1: Vector3): Quaternion {
  const basis = (a: Vector3, b: Vector3) => { const y = a.clone().normalize(), x = b.clone().addScaledVector(y, -b.dot(y)).normalize(); return new Matrix4().makeBasis(x, y, new Vector3().crossVectors(x, y)); };
  return new Quaternion().setFromRotationMatrix(basis(a1, b1).multiply(basis(a0, b0).transpose()));
}
