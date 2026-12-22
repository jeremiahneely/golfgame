import { Matrix4, Quaternion, Vector3 } from 'three';
import type { Body } from './body';

/** A foot: where the ankle is, how the foot is turned, how far the toes bend up and where the knee points. */
export interface FootPose { at: Vector3; turn: Quaternion; toe: number; knee: Vector3 }
/** A hand: where the wrist is, how the hand is turned, where the elbow points and how tightly it is closed (0 to 1). */
export interface HandPose { at: Vector3; turn: Quaternion; elbow: Vector3; curl: number }

/**
 * A whole body pose in the golfer's own space (+z ahead, +x to their left).
 * Turns are measured from the standing pose. Index 0 is the left limb, 1 the right.
 */
export class Pose {
  readonly hip = new Vector3();
  readonly pelvis = new Quaternion();
  readonly chest = new Quaternion();
  readonly head = new Quaternion();
  readonly feet: [FootPose, FootPose] = [foot(), foot()];
  readonly hands: [HandPose, HandPose] = [hand(), hand()];

  copy(p: Pose): this { return this.blend(p, 1); }
  /** Rewrites the pose for a group that has moved: `m` carries the old space into the new one. */
  within(m: Matrix4): this {
    const q = new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(m));
    this.hip.applyMatrix4(m); for (const t of [this.pelvis, this.chest, this.head]) t.premultiply(q);
    for (const l of [...this.feet, ...this.hands]) { l.at.applyMatrix4(m); l.turn.premultiply(q); }
    for (const f of this.feet) f.knee.applyQuaternion(q); for (const h of this.hands) h.elbow.applyQuaternion(q);
    return this;
  }
  /** Moves this pose toward `p`; 1 lands on it. */
  blend(p: Pose, k: number): this {
    this.hip.lerp(p.hip, k); this.pelvis.slerp(p.pelvis, k); this.chest.slerp(p.chest, k); this.head.slerp(p.head, k);
    for (const i of [0, 1]) {
      const a = this.feet[i], b = p.feet[i], c = this.hands[i], d = p.hands[i];
      a.at.lerp(b.at, k); a.turn.slerp(b.turn, k); a.toe += (b.toe - a.toe) * k; a.knee.lerp(b.knee, k);
      c.at.lerp(d.at, k); c.turn.slerp(d.turn, k); c.elbow.lerp(d.elbow, k); c.curl += (d.curl - c.curl) * k;
    }
    return this;
  }
}
const foot = (): FootPose => ({ at: new Vector3(), turn: new Quaternion(), toe: 0, knee: new Vector3(0, 0, 1) });
const hand = (): HandPose => ({ at: new Vector3(), turn: new Quaternion(), elbow: new Vector3(0, 0, -1), curl: 0.3 });

export const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
export const about = (axis: Vector3, angle: number): Quaternion => new Quaternion().setFromAxisAngle(axis, angle);
/** Tilts and turns a trunk: turned about its own long axis first, then bent forward, then to the side (positive leans to +x). */
export const trunk = (forward: number, turn: number, side = 0): Quaternion => about(Z, -side).multiply(about(X, forward)).multiply(about(Y, turn));

/** The rotation that carries one pair of perpendicular directions onto another. */
function carry(a0: Vector3, b0: Vector3, a1: Vector3, b1: Vector3): Quaternion {
  const basis = (a: Vector3, b: Vector3) => { const x = a.clone().normalize(), y = b.clone().addScaledVector(x, -b.dot(x)).normalize(); return new Matrix4().makeBasis(x, y, new Vector3().crossVectors(x, y)); };
  return new Quaternion().setFromRotationMatrix(basis(a1, b1).multiply(basis(a0, b0).transpose()));
}

const SIDES = ['L', 'R'] as const;
const FINGERS = [2, 3, 4, 5], CURL = [1.15, 1.45, 0.95];
interface Grip { along: Vector3; palm: Vector3; hold: Vector3; fold: Vector3; thumb: Quaternion }

/** Turns a `Pose` into bone rotations: spine shared out along its length, arms and legs solved to reach their ends. */
export class Rig {
  readonly armLength: number;
  readonly legLength: number;
  /** Height of the ankle above the sole. */
  readonly ankle: number;
  private readonly turned: Record<string, Quaternion> = {};
  private readonly grips: [Grip, Grip];

  constructor(readonly body: Body) {
    const d = (a: string, b: string) => body.rest[a].head.distanceTo(body.rest[b].head);
    this.armLength = d('upperarm01.L', 'lowerarm01.L') + d('lowerarm01.L', 'wrist.L');
    this.legLength = d('upperleg01.L', 'lowerleg01.L') + d('lowerleg01.L', 'foot.L');
    this.ankle = body.rest['foot.L'].head.y;
    this.grips = SIDES.map((s) => {
      const at = (n: string) => body.rest[`${n}.${s}`].head, w = at('wrist'), along = at('finger3-1').clone().sub(w).normalize();
      const across = at('finger2-1').clone().sub(at('finger5-1')), palm = new Vector3().crossVectors(along, across).normalize();
      if (s === 'R') palm.negate();
      const hold = FINGERS.reduce((v, f) => v.add(at(`finger${f}-1`)), new Vector3()).multiplyScalar(0.25).sub(w).addScaledVector(palm, 0.026).addScaledVector(along, -0.004);
      const shaft = along.clone().applyQuaternion(about(palm, s === 'R' ? -0.75 : 0.75)), point = at('finger1-3').clone().sub(at('finger1-1')).normalize();
      const thumb = new Quaternion().setFromUnitVectors(point, shaft.addScaledVector(palm, 0.42).normalize());
      return { along, palm, hold, fold: new Vector3().crossVectors(along, palm).normalize(), thumb };
    }) as [Grip, Grip];
  }

  /**
   * Places a hand on a shaft. `at` is the point held, `down` runs toward the clubhead and `palm` is the way the palm faces.
   * The shaft crosses the fingers on a slant, as in a real grip.
   */
  hold(i: number, out: HandPose, at: Vector3, down: Vector3, palm: Vector3, slant = 0.75): void {
    const g = this.grips[i], n = palm.clone().addScaledVector(down, -palm.dot(down)).normalize();
    const along = down.clone().applyQuaternion(about(n, i ? slant : -slant));
    out.turn.copy(carry(g.along, g.palm, along, n));
    out.at.copy(at).sub(g.hold.clone().applyQuaternion(out.turn)); out.curl = 1;
  }
  /** The point and direction a closed hand would hold a shaft at. */
  held(i: number, h: HandPose, slant = 0.75): { at: Vector3; down: Vector3; palm: Vector3 } {
    const g = this.grips[i], down = g.along.clone().applyQuaternion(about(g.palm, i ? -slant : slant)).applyQuaternion(h.turn);
    return { at: h.at.clone().add(g.hold.clone().applyQuaternion(h.turn)), down, palm: g.palm.clone().applyQuaternion(h.turn) };
  }

  /** Where a shoulder sits for a given trunk, before the collarbone follows the arm. */
  shoulder(p: Pose, i: number): Vector3 { return this.trunkPoint(p, this.body.rest[`upperarm01.${SIDES[i]}`].head); }
  private trunkPoint(p: Pose, rest: Vector3): Vector3 {
    const r = this.body.rest, at = p.hip.clone(), spine = ['root', 'spine05', 'spine03', 'spine01'];
    for (let k = 0; k < 3; k++) at.add(r[spine[k + 1]].head.clone().sub(r[spine[k]].head).applyQuaternion(p.pelvis.clone().slerp(p.chest, k / 3)));
    return at.add(rest.clone().sub(r.spine01.head).applyQuaternion(p.chest));
  }

  /** Places a hand by the angles of its arm, for arms that swing freely. `forward` and `out` move the upper arm, `bend` the elbow. */
  swingArm(p: Pose, i: number, forward: number, out: number, bend: number, twist = 0): void {
    const s = i ? -1 : 1, r = this.body.rest, L = `.${SIDES[i]}`, q = p.chest.clone().multiply(about(Y, twist * s)).multiply(about(X, -forward)).multiply(about(Z, out * s));
    const l1 = r['lowerarm01' + L].head.distanceTo(r['upperarm01' + L].head), l2 = r['wrist' + L].head.distanceTo(r['lowerarm01' + L].head);
    const upper = new Vector3(0, -1, 0).applyQuaternion(q), q2 = q.clone().multiply(about(X, -bend)), lower = new Vector3(0, -1, 0).applyQuaternion(q2), h = p.hands[i];
    h.at.copy(this.shoulder(p, i)).addScaledVector(upper, l1).addScaledVector(lower, l2);
    h.elbow.set(0, 0, -1).applyQuaternion(q);
    // Thumbs lead, palms toward the thighs.
    h.turn.copy(carry(this.grips[i].along, this.grips[i].palm, lower.clone().addScaledVector(new Vector3(-s, 0, 0.4).applyQuaternion(q2), 0.1), new Vector3(-s, 0, -0.35).applyQuaternion(q2)));
    h.curl = 0.45;
  }

  apply(p: Pose): void {
    const r = this.body.rest, B = this.body.bones, T = this.turned;
    B.root.position.copy(p.hip); this.set('root', p.pelvis);
    this.set('spine05', p.pelvis.clone().slerp(p.chest, 1 / 3)); this.set('spine03', p.pelvis.clone().slerp(p.chest, 2 / 3)); this.set('spine01', p.chest);
    this.set('neck01', p.chest.clone().slerp(p.head, 0.45)); this.set('head', p.head);
    SIDES.forEach((s, i) => {
      const L = `.${s}`, f = p.feet[i], hipAt = p.hip.clone().add(r['upperleg01' + L].head.clone().sub(r.root.head).applyQuaternion(p.pelvis));
      this.limb('upperleg01' + L, 'lowerleg01' + L, 'foot' + L, hipAt, f.at, f.knee, true);
      this.set('foot' + L, f.turn); this.set('toe1-1' + L, f.turn.clone().multiply(about(X, -f.toe)));

      const h = p.hands[i], root = this.trunkPoint(p, r['clavicle' + L].head), bone = r['upperarm01' + L].head.clone().sub(r['clavicle' + L].head);
      // The collarbone gives a little toward wherever the arm is reaching.
      const reach = h.at.clone().sub(root).applyQuaternion(p.chest.clone().invert()).normalize(), free = new Vector3(i ? -0.35 : 0.35, -0.9, 0.25).normalize();
      const shrug = new Quaternion().slerp(new Quaternion().setFromUnitVectors(free, reach), 0.17), clavicle = p.chest.clone().multiply(shrug);
      this.set('clavicle' + L, clavicle);
      this.limb('upperarm01' + L, 'lowerarm01' + L, 'wrist' + L, root.add(bone.applyQuaternion(clavicle)), h.at, h.elbow, false);
      T['upperarm02' + L] = T['upperarm01' + L]; B['upperarm02' + L].quaternion.identity();
      // The forearm carries about half of the hand's twist.
      const fore = T['lowerarm01' + L], axis = r['wrist' + L].head.clone().sub(r['lowerarm01' + L].head).normalize(), rel = fore.clone().invert().multiply(h.turn);
      const twist = new Quaternion(...axis.clone().multiplyScalar(axis.dot(new Vector3(rel.x, rel.y, rel.z))).toArray(), rel.w).normalize();
      this.set('lowerarm02' + L, fore.clone().multiply(new Quaternion().slerp(twist, 0.6)), 'lowerarm01' + L);
      this.set('wrist' + L, h.turn, 'lowerarm02' + L);
      const fold = this.grips[i].fold;
      for (const n of FINGERS) for (let k = 0; k < 3; k++) B[`finger${n}-${k + 1}${L}`].quaternion.setFromAxisAngle(fold, CURL[k] * h.curl * (1 + (n - 3) * 0.05 * (1 - h.curl)));
      B['finger1-1' + L].quaternion.identity().slerp(this.grips[i].thumb, h.curl * 0.95); B['finger1-2' + L].quaternion.setFromAxisAngle(fold, 0.12 * h.curl); B['finger1-3' + L].quaternion.setFromAxisAngle(fold, 0.2 * h.curl);
    });
  }

  private static readonly PARENT: Record<string, string> = { spine05: 'root', spine03: 'spine05', spine01: 'spine03', neck01: 'spine01', head: 'neck01', foot: 'lowerleg01', 'toe1-1': 'foot', clavicle: 'spine01' };
  /** Gives a bone its turn in body space, whatever its parent is doing. */
  private set(name: string, q: Quaternion, parent?: string): void {
    this.turned[name] = q.clone();
    const side = name.slice(-2), base = side === '.L' || side === '.R' ? name.slice(0, -2) : name, up = parent ?? (Rig.PARENT[base] ? (Rig.PARENT[base] === 'spine01' || base === name ? Rig.PARENT[base] : Rig.PARENT[base] + side) : undefined);
    this.body.bones[name].quaternion.copy(up ? this.turned[up].clone().invert().multiply(q) : q);
  }

  /** Bends a two-part limb so its end reaches `to`, with the joint pointing along `pole`. */
  private limb(a: string, b: string, c: string, from: Vector3, to: Vector3, pole: Vector3, leg: boolean): void {
    const r = this.body.rest, u0 = r[b].head.clone().sub(r[a].head), v0 = r[c].head.clone().sub(r[b].head), l1 = u0.length(), l2 = v0.length();
    const line = to.clone().sub(from), d = Math.min(Math.max(line.length(), Math.abs(l1 - l2) + 0.05), (l1 + l2) * 0.9995); line.normalize();
    const out = pole.clone().addScaledVector(line, -pole.dot(line)).normalize(), x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), y = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    const joint = line.clone().multiplyScalar(x).addScaledVector(out, y), end = line.clone().multiplyScalar(d), hinge = new Vector3().crossVectors(out, line).normalize();
    const hinge0 = leg ? new Vector3().crossVectors(Z, u0).normalize() : new Vector3().crossVectors(u0, v0).normalize();
    const side = a.slice(-2);
    this.set(a, carry(u0, hinge0, joint, hinge), leg ? 'root' : 'clavicle' + side);
    this.set(b, carry(v0, hinge0, end.sub(joint), hinge), a);
  }
}
