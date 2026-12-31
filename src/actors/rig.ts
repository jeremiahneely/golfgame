import { Matrix4, Quaternion, Vector3 } from 'three';
import type { Body } from './body';
import { CLUB_GRIP, PUTT_GRIP, type HandGrip } from './grip';

/** A foot: where the ankle is, how the foot is turned, how far the toes bend up and where the knee points. */
export interface FootPose { at: Vector3; turn: Quaternion; toe: number; knee: Vector3 }
/** A hand: where the wrist is, how the hand is turned, where the elbow points and how tightly it is closed (0 to 1). */
export interface HandPose { at: Vector3; turn: Quaternion; elbow: Vector3; curl: number;
  /** 1 when both hands are joined on a club, which overrides `curl`. */
  joined: number;
  /** 1 when they hold it the way a putter is held. */
  putt: number;
  /** Which way the collarbone points, seen from the chest. At zero length it follows the arm instead. */
  collar: Vector3 }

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
  /** Swaps left for right: the same picture as this pose seen on a body drawn in a mirror. */
  mirror(): this {
    this.hip.x *= -1; for (const q of [this.pelvis, this.chest, this.head]) reflect(q);
    for (const pair of [this.feet, this.hands]) pair.reverse();
    for (const l of [...this.feet, ...this.hands]) { l.at.x *= -1; reflect(l.turn); }
    for (const f of this.feet) f.knee.x *= -1; for (const h of this.hands) { h.elbow.x *= -1; h.collar.x *= -1; }
    return this;
  }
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
      c.at.lerp(d.at, k); c.turn.slerp(d.turn, k); c.elbow.lerp(d.elbow, k); c.curl += (d.curl - c.curl) * k; c.joined += (d.joined - c.joined) * k; c.putt += (d.putt - c.putt) * k; c.collar.lerp(d.collar, k);
    }
    return this;
  }
}
const foot = (): FootPose => ({ at: new Vector3(), turn: new Quaternion(), toe: 0, knee: new Vector3(0, 0, 1) });
const hand = (): HandPose => ({ at: new Vector3(), turn: new Quaternion(), elbow: new Vector3(0, 0, -1), curl: 0.3, joined: 0, putt: 0, collar: new Vector3() });

/** A turn as it looks in a mirror that swaps x. */
export const reflect = (q: Quaternion): Quaternion => q.set(q.x, -q.y, -q.z, q.w);
export const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
export const about = (axis: Vector3, angle: number): Quaternion => new Quaternion().setFromAxisAngle(axis, angle);
/** Tilts and turns a trunk: turned about its own long axis first, then bent forward, then to the side (positive leans to +x). */
export const trunk = (forward: number, turn: number, side = 0): Quaternion => about(Z, -side).multiply(about(X, forward)).multiply(about(Y, turn));

/** The rotation that carries one pair of perpendicular directions onto another. */
function carry(a0: Vector3, b0: Vector3, a1: Vector3, b1: Vector3): Quaternion {
  const basis = (a: Vector3, b: Vector3) => { const x = a.clone().normalize(), y = b.clone().addScaledVector(x, -b.dot(x)).normalize(); return new Matrix4().makeBasis(x, y, new Vector3().crossVectors(x, y)); };
  return new Quaternion().setFromRotationMatrix(basis(a1, b1).multiply(basis(a0, b0).transpose()));
}

/**
 * The turn part of the way up a spine from the pelvis to the chest. The lean goes straight from the one to the other and the
 * twist is shared out apart from it, as in a real back. Mixing the two would swing the ribs out sideways in a full turn.
 */
function between(pelvis: Quaternion, chest: Quaternion, k: number): Quaternion {
  const rel = pelvis.clone().invert().multiply(chest); if (rel.w < 0) rel.set(-rel.x, -rel.y, -rel.z, -rel.w);
  const twist = new Quaternion(0, rel.y, 0, rel.w).normalize(), lean = rel.multiply(twist.clone().invert()), none = new Quaternion();
  return pelvis.clone().multiply(none.clone().slerp(lean, k)).multiply(none.slerp(twist, k));
}

/** From the grip's frame (z down the shaft) to a club hanging from its butt (-y down the shaft). */
const UPRIGHT = about(X, Math.PI / 2);
const SIDES = ['L', 'R'] as const;
const quat = (q: number[]): Quaternion => new Quaternion().fromArray(q).normalize(), held = new Quaternion();
const FINGERS = [2, 3, 4, 5], /** How far each joint of a hand at rest is bent, for a curl of 1. */ EASY = [0.75, 1.5, 0.9], STILL = new Quaternion();
/** The angle between each hand and the shaft it holds (lead, trail), and half the thickness of a grip and of a finger. */
const THUMB = [[0, 0.15, 0.3], [-0.2, 0.15, 0.55]], SLANT = [0.84, 0.72], GRIP = 0.0115, FINGER = 0.0085;
interface Grip {
  along: Vector3; palm: Vector3; hold: Vector3; fold: Vector3;
  /** Finger and thumb joint rotations when closed round a shaft, by bone name without its side. */
  closed: Record<string, Quaternion>;
  /** How far along the shaft each finger sits from the held point, index finger first. */
  reach: number[];
}

/** How far the shoulders of a wider golfer sit forward, for each radian their arms hang further out. */
const GIRTH = 3;
/** Turns a `Pose` into bone rotations: spine shared out along its length, arms and legs solved to reach their ends. */
export class Rig {
  /** How much further out the arms of a wider golfer go, in radians. */
  girth = 0;
  readonly armLength: number;
  readonly legLength: number;
  /** Height of the ankle above the sole. */
  readonly ankle: number;
  private readonly turned: Record<string, Quaternion> = {};
  private readonly grips: [Grip, Grip];
  private readonly joints = CLUB_GRIP.map((g, i) => Object.entries(g.joints).map(([name, q]) => ({ name: `${name}.${SIDES[i]}`, club: quat(q), putt: quat(PUTT_GRIP[i].joints[name]) })));

  constructor(readonly body: Body) {
    const d = (a: string, b: string) => body.rest[a].head.distanceTo(body.rest[b].head);
    this.armLength = d('upperarm01.L', 'lowerarm01.L') + d('lowerarm01.L', 'wrist.L');
    this.legLength = d('upperleg01.L', 'lowerleg01.L') + d('lowerleg01.L', 'foot.L');
    this.ankle = body.rest['foot.L'].head.y;
    this.grips = SIDES.map((s) => {
      const at = (n: string) => body.rest[`${n}.${s}`].head, w = at('wrist'), along = at('finger3-1').clone().sub(w).normalize();
      const across = at('finger2-1').clone().sub(at('finger5-1')), palm = new Vector3().crossVectors(along, across).normalize();
      if (s === 'R') palm.negate();
      const hold = FINGERS.reduce((v, f) => v.add(at(`finger${f}-1`)), new Vector3()).multiplyScalar(0.25).sub(w).addScaledVector(palm, s === 'R' ? 0.031 : 0.026).addScaledVector(along, -0.004);
      const fold = new Vector3().crossVectors(along, palm).normalize();
      return { along, palm, hold, fold, ...this.wrap(s, along, palm, hold.clone().add(w), fold) };
    }) as [Grip, Grip];
    // The skeleton stands with its fingers spread. At rest they lie almost side by side, and the thumb falls in beside the index finger.
    this.rest = SIDES.map((s, i) => {
      const { along, palm } = this.grips[i], run = (f: number) => body.rest[`finger${f}-2.${s}`].head.clone().sub(body.rest[`finger${f}-1.${s}`].head).normalize(), toward = (a: Vector3, b: Vector3, k: number) => STILL.clone().slerp(new Quaternion().setFromUnitVectors(a, b), k);
      return Object.fromEntries([...FINGERS.map((f) => [f, toward(run(f), along.clone().addScaledVector(palm, run(f).dot(palm)).normalize(), 0.55)]), [1, toward(run(1), along.clone().addScaledVector(palm, 0.45).normalize(), 0.62)]]);
    });
  }
  /** What turns each finger, and the thumb as number 1, from the spread of the skeleton to a hand at rest. */
  private readonly rest: Record<number, Quaternion>[];

  /** Closes a hand round a shaft: each finger runs under the grip and round it, and the thumb lies down the top. */
  private wrap(s: 'L' | 'R', along: Vector3, palm: Vector3, axis: Vector3, fold: Vector3): Pick<Grip, 'closed' | 'reach'> {
    const rest = this.body.rest, closed: Grip['closed'] = {}, down = along.clone().applyQuaternion(about(palm, s === 'R' ? -SLANT[1] : SLANT[0]));
    const out = along.clone().addScaledVector(down, -along.dot(down)).normalize(), hinge = new Vector3().crossVectors(out, palm).normalize();
    const bones = (f: number) => [1, 2, 3].map((k) => { const b = rest[`finger${f}-${k}.${s}`]; return { name: `finger${f}-${k}`, run: (k < 3 ? rest[`finger${f}-${k + 1}.${s}`].head : b.tail).clone().sub(b.head) }; });
    const settle = (list: { name: string; turn: Quaternion }[]) => list.forEach((b, k) => { closed[b.name] = k ? list[k - 1].turn.clone().invert().multiply(b.turn) : b.turn; });
    const reach = FINGERS.map((f) => {
      const base = rest[`finger${f}-1.${s}`].head.clone().sub(axis), level = base.dot(down);
      // The trail little finger rides on top of the lead hand's index finger.
      const around = GRIP + FINGER + (s === 'R' && f === 5 ? 0.013 : 0);
      let x = base.dot(out), y = base.dot(palm);
      // Fingers run on a slant too, crossing the grip like the thread of a screw, less so toward the tip.
      let far = level;
      settle(bones(f).map(({ name, run }, k) => {
        // The next joint is where a circle of this bone's length meets the ring the joints lie on.
        const pitch = (Math.PI / 2 - (s === 'R' ? SLANT[1] : SLANT[0])) * [0.75, 0.4, 0.2][k], drop = run.length() * Math.sin(pitch), l = run.length() * Math.cos(pitch), ring = Math.hypot(around, l / 2) - 0.001, d = Math.hypot(x, y) || 1e-6, m = Math.max(-1, Math.min(1, (d * d + ring * ring - l * l) / (2 * d * ring)));
        const angle = Math.atan2(y, x) + Math.acos(m), nx = Math.cos(angle) * ring, ny = Math.sin(angle) * ring;
        const dir = out.clone().multiplyScalar(nx - x).addScaledVector(palm, ny - y).addScaledVector(down, drop).normalize(); x = nx; y = ny; if (k < 1) far += drop;
        return { name, turn: carry(run, fold, dir, hinge) };
      }));
      return far;
    });
    // The thumb closes from the other side and points down the shaft.
    const at = rest[`finger1-1.${s}`].head.clone().sub(axis), parts = bones(1);
    settle(parts.map(({ name, run }, k) => {
      const l = run.length(), a = THUMB[s === 'R' ? 1 : 0][k], line = out.clone().multiplyScalar(-Math.cos(a)).addScaledVector(palm, Math.sin(a)).multiplyScalar(GRIP + FINGER + (k ? 0.001 : 0.009)), to = line.clone().sub(at), along0 = to.dot(down), off = to.clone().addScaledVector(down, -along0);
      const dir = off.length() < l ? off.addScaledVector(down, Math.sqrt(l * l - off.lengthSq())) : off.addScaledVector(down, 0.01);
      dir.normalize(); at.addScaledVector(dir, l);
      return { name, turn: new Quaternion().setFromUnitVectors(run.clone().normalize(), dir) };
    }));
    return { closed, reach };
  }
  /** Lets the trail shoulder come forward, and then the club come closer, until the trail hand can reach it. `join` puts that hand on the club. */
  give(pose: Pose, club: Vector3, join: () => void): void {
    const trail = pose.hands[1], over = () => { join(); return trail.at.distanceTo(this.shoulder(pose, 1, trail.at)) - this.armLength * 0.996; };
    let far = over(), give = 0; const set = trail.collar.clone(), away = this.toward(pose, 1, trail.at); if (set.lengthSq()) set.normalize();
    for (; far > 0 && give < 0.5; far = over()) { trail.collar.copy(set).lerp(away, (give += 0.02)); if (set.lengthSq()) trail.collar.normalize(); }
    for (let n = 0; n < 5; n++) {
      far = over(); if (far <= 0) break;
      club.addScaledVector(trail.at.clone().sub(this.shoulder(pose, 1, trail.at)).normalize(), -far * 1.05);
    }
  }
  pose(): Pose { return new Pose(); }
  /** How far along the shaft a finger sits from the point its hand holds. Index is 0, little finger 3. */
  fingerAt(i: number, finger: number): number { return this.grips[i].reach[finger]; }

  /**
   * Places a hand on a shaft. `at` is the point held, `down` runs toward the clubhead and `palm` is the way the palm faces.
   * The shaft crosses the fingers on a slant, as in a real grip.
   */
  hold(i: number, out: HandPose, at: Vector3, down: Vector3, palm: Vector3, slant = SLANT[i]): void {
    const g = this.grips[i], n = palm.clone().addScaledVector(down, -palm.dot(down)).normalize();
    const along = down.clone().applyQuaternion(about(n, i ? slant : -slant));
    out.turn.copy(carry(g.along, g.palm, along, n));
    out.at.copy(at).sub(g.hold.clone().applyQuaternion(out.turn)); out.curl = 1; out.joined = 0; out.collar.set(0, 0, 0);
  }
  /** Joins a hand to a club whose butt is at `at`, exactly as in the solved grip. */
  join(i: number, out: HandPose, at: Vector3, turn: Quaternion, putt = false): void {
    const g: HandGrip = (putt ? PUTT_GRIP : CLUB_GRIP)[i], [x, y, z] = g.wrist, club = turn.clone().multiply(UPRIGHT);
    out.at.set(x, y, z).applyQuaternion(club).add(at); out.turn.copy(club).multiply(quat(g.turn)); out.curl = 1; out.joined = 1; out.putt = putt ? 1 : 0;
  }
  /** The point and direction a closed hand would hold a shaft at. */
  held(i: number, h: HandPose, slant = SLANT[i]): { at: Vector3; down: Vector3; palm: Vector3 } {
    const g = this.grips[i], down = g.along.clone().applyQuaternion(about(g.palm, i ? -slant : slant)).applyQuaternion(h.turn);
    return { at: h.at.clone().add(g.hold.clone().applyQuaternion(h.turn)), down, palm: g.palm.clone().applyQuaternion(h.turn) };
  }

  /** Where a shoulder sits for a given trunk. With `at`, the collarbone has followed an arm reaching for that point. */
  shoulder(p: Pose, i: number, at?: Vector3): Vector3 {
    const arm = this.body.rest[`upperarm01.${SIDES[i]}`].head; if (!at) return this.trunkPoint(p, arm);
    const root = this.body.rest[`clavicle.${SIDES[i]}`].head;
    return this.trunkPoint(p, root).add(arm.clone().sub(root).applyQuaternion(this.clavicle(p, i, at)));
  }
  /** The wrist position that puts an arm in a given direction, straightened by `ext` (1 is locked). */
  reachOut(p: Pose, i: number, direction: Vector3, ext: number): Vector3 {
    const arm = direction.clone().normalize().multiplyScalar(ext * this.armLength), at = this.shoulder(p, i).add(arm);
    for (let n = 0; n < 3; n++) at.copy(this.shoulder(p, i, at)).add(arm);
    return at;
  }
  /** Brings a shoulder forward round the ribs, by a share of the collarbone's length, so that an arm hanging in front of the chest lies on the shirt and not in it. */
  forward(p: Pose, i: number, by: number): Vector3 {
    const r = this.body.rest, L = `.${SIDES[i]}`;
    return p.hands[i].collar.copy(r['upperarm01' + L].head).sub(r['clavicle' + L].head).normalize().add(new Vector3(0, 0, by)).normalize();
  }
  /** The direction from the root of a collarbone to a point, seen from the chest. */
  toward(p: Pose, i: number, at: Vector3): Vector3 {
    return at.clone().sub(this.trunkPoint(p, this.body.rest[`clavicle.${SIDES[i]}`].head)).applyQuaternion(p.chest.clone().invert()).normalize();
  }
  /** The collarbone gives a little toward wherever the arm is reaching. */
  private clavicle(p: Pose, i: number, at: Vector3): Quaternion {
    const r = this.body.rest, root = r[`clavicle.${SIDES[i]}`].head, collar = p.hands[i].collar, set = Math.min(1, collar.length());
    const reach = this.toward(p, i, at), free = new Vector3(i ? -0.35 : 0.35, -0.9, 0.25).normalize();
    const turn = new Quaternion().slerp(new Quaternion().setFromUnitVectors(free, reach), 0.2);
    if (set > 0) turn.slerp(new Quaternion().setFromUnitVectors(r[`upperarm01.${SIDES[i]}`].head.clone().sub(root).normalize(), collar.clone().normalize().add(new Vector3(0, 0, GIRTH * this.girth)).normalize()), set);
    return p.chest.clone().multiply(turn);
  }
  trunkPoint(p: Pose, rest: Vector3): Vector3 {
    const r = this.body.rest, at = p.hip.clone(), spine = ['root', 'spine05', 'spine03', 'spine01'];
    for (let k = 0; k < 3; k++) at.add(r[spine[k + 1]].head.clone().sub(r[spine[k]].head).applyQuaternion(between(p.pelvis, p.chest, k / 3)));
    return at.add(rest.clone().sub(r.spine01.head).applyQuaternion(p.chest));
  }

  /**
   * Swings a bent elbow round to where the wrist is comfortable. A wrist bends back and forward freely but hardly
   * sideways, so of all the places the elbow could be, those that would fold the hand sideways count for little.
   * The elbow direction already in the pose breaks ties, and decides when the arm is nearly straight.
   */
  settleElbow(p: Pose, i: number): void {
    const h = p.hands[i], g = this.grips[i], r = this.body.rest, L = `.${SIDES[i]}`, from = this.shoulder(p, i, h.at), line = h.at.clone().sub(from);
    const l1 = r['lowerarm01' + L].head.distanceTo(r['upperarm01' + L].head), l2 = r['wrist' + L].head.distanceTo(r['lowerarm01' + L].head), d = Math.min(line.length(), (l1 + l2) * 0.9995); line.normalize();
    const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), y = Math.sqrt(Math.max(0, l1 * l1 - x * x)), prefer = h.elbow.clone().addScaledVector(line, -h.elbow.dot(line)).normalize(), across = new Vector3().crossVectors(line, prefer);
    const along = g.along.clone().applyQuaternion(h.turn), palm = g.palm.clone().applyQuaternion(h.turn), fold = g.fold.clone().applyQuaternion(h.turn), sum = new Vector3(), easy = i ? 0.35 + Math.min(0.6, (1 - d / (l1 + l2)) * 2) : 0.2;
    for (let k = 0; k < 36; k++) {
      const a = (k / 36) * Math.PI * 2, out = prefer.clone().multiplyScalar(Math.cos(a)).addScaledVector(across, Math.sin(a)), fore = line.clone().multiplyScalar(d - x).addScaledVector(out, -y).normalize();
      const back = Math.asin(fore.dot(palm)), aside = Math.atan2(fore.dot(fold), fore.dot(along));
      sum.addScaledVector(out, Math.exp(-(((back - easy) / 0.9) ** 2) - ((aside - (i ? 0.3 : -0.15)) / 0.8) ** 2 + 4 * Math.cos(a)));
    }
    h.elbow.copy(sum.normalize());
  }

  /** Places a hand by the angles of its arm, for arms that swing freely. `forward` and `out` move the upper arm, `bend` the elbow. */
  swingArm(p: Pose, i: number, forward: number, out: number, bend: number, twist = 0): void {
    p.hands[i].collar.set(0, 0, 0);
    const s = i ? -1 : 1, r = this.body.rest, L = `.${SIDES[i]}`, q = p.chest.clone().multiply(about(Y, twist * s)).multiply(about(X, -forward)).multiply(about(Z, out * s));
    const l1 = r['lowerarm01' + L].head.distanceTo(r['upperarm01' + L].head), l2 = r['wrist' + L].head.distanceTo(r['lowerarm01' + L].head);
    const upper = new Vector3(0, -1, 0).applyQuaternion(q), q2 = q.clone().multiply(about(X, -bend)), lower = new Vector3(0, -1, 0).applyQuaternion(q2), h = p.hands[i];
    h.at.copy(this.shoulder(p, i)).addScaledVector(upper, l1).addScaledVector(lower, l2);
    h.elbow.set(0, 0, -1).applyQuaternion(q);
    // Thumbs lead, palms toward the thighs.
    h.turn.copy(carry(this.grips[i].along, this.grips[i].palm, lower.clone().addScaledVector(new Vector3(-s, 0, 0.4).applyQuaternion(q2), 0.1), new Vector3(-s, 0, -0.35).applyQuaternion(q2)));
    h.curl = 0.45; h.joined = 0;
  }

  apply(p: Pose): void {
    const r = this.body.rest, B = this.body.bones, T = this.turned;
    B.root.position.copy(p.hip); this.set('root', p.pelvis);
    this.set('spine05', between(p.pelvis, p.chest, 1 / 3)); this.set('spine03', between(p.pelvis, p.chest, 2 / 3)); this.set('spine01', p.chest);
    this.set('neck01', p.chest.clone().slerp(p.head, 0.45)); this.set('head', p.head);
    SIDES.forEach((s, i) => {
      const L = `.${s}`, f = p.feet[i], hipAt = p.hip.clone().add(r['upperleg01' + L].head.clone().sub(r.root.head).applyQuaternion(p.pelvis));
      this.limb('upperleg01' + L, 'lowerleg01' + L, 'foot' + L, hipAt, f.at, f.knee, true);
      this.set('foot' + L, f.turn); this.set('toe1-1' + L, f.turn.clone().multiply(about(X, -f.toe)));

      const h = p.hands[i], root = this.trunkPoint(p, r['clavicle' + L].head), bone = r['upperarm01' + L].head.clone().sub(r['clavicle' + L].head);
      const clavicle = this.clavicle(p, i, h.at);
      // The club has priority at the limit of reach. Bring the shoulder round on its collarbone
      // before solving the arm. This matters especially when choking down or rocking a long putt.
      bone.applyQuaternion(clavicle);
      if (h.joined > 0) {
        // Keep elbow bend in reserve when the shaft wraps behind the head. The shoulder
        // follows only when the recorded elbow is on the side that relaxes the wrist.
        const line = h.at.clone().sub(root).sub(bone).normalize();
        const palm = this.grips[i].along.clone().applyQuaternion(h.turn);
        const bias = Math.max(0, -h.elbow.clone().projectOnPlane(line).normalize().dot(palm));
        const relief = Math.min(0.48, Math.max(0, palm.angleTo(line) - 0.66) * bias);
        const target = h.at.clone().sub(root), distance = target.distanceTo(bone);
        const limitReach = this.armLength * 0.9995 * Math.cos(relief);
        // Rock the shoulders together on putts. A low lead shoulder otherwise
        // folds the arm back toward the torso, forcing the wrist into a sharp kink.
        const puttingReach = Math.min(limitReach, Math.max(distance, this.armLength * 0.975));
        const reach = Math.min(limitReach, distance) * (1 - h.putt) + h.putt * puttingReach;
        if (Math.abs(distance - reach) > 1e-6) {
          const d = target.length(), r = bone.length();
          const limit = Math.acos(Math.max(-1, Math.min(1, (r * r + d * d - reach * reach) / (2 * r * d))));
          const give = new Quaternion().setFromUnitVectors(bone.clone().normalize(), target.normalize());
          const fraction = 1 - limit / Math.max(1e-6, bone.angleTo(target));
          give.slerp(new Quaternion(), 1 - fraction * h.joined);
          clavicle.premultiply(give); bone.applyQuaternion(give);
        }
      }
      this.set('clavicle' + L, clavicle);
      const shoulder = root.add(bone);
      this.limb('upperarm01' + L, 'lowerarm01' + L, 'wrist' + L, shoulder, h.at, h.elbow, false, h);
      // The upper arm rolls gradually from the shoulder to the elbow, so cloth and skin don't wring at the shoulder.
      const upper = T['upperarm01' + L], long = r['lowerarm01' + L].head.clone().sub(r['upperarm01' + L].head).normalize(), roll = clavicle.clone().invert().multiply(upper);
      const rolled = new Quaternion(...long.clone().multiplyScalar(long.dot(new Vector3(roll.x, roll.y, roll.z))).toArray(), roll.w).normalize();
      this.set('upperarm01' + L, upper.clone().multiply(new Quaternion().slerp(rolled, 1).invert()), 'clavicle' + L); this.set('upperarm02' + L, upper.clone().multiply(new Quaternion().slerp(rolled, 0.4).invert()), 'upperarm01' + L);
      this.set('lowerarm01' + L, T['lowerarm01' + L], 'upperarm02' + L);
      // The forearm carries about half of the hand's twist.
      const fore = T['lowerarm01' + L], axis = r['wrist' + L].head.clone().sub(r['lowerarm01' + L].head).normalize(), rel = fore.clone().invert().multiply(h.turn);
      const twist = new Quaternion(...axis.clone().multiplyScalar(axis.dot(new Vector3(rel.x, rel.y, rel.z))).toArray(), rel.w).normalize();
      this.set('lowerarm02' + L, fore.clone().multiply(new Quaternion().slerp(twist, 0.6)), 'lowerarm01' + L);
      this.set('wrist' + L, h.turn, 'lowerarm02' + L);
      // The roll bones don't lie exactly on the shoulder–elbow and elbow–wrist lines.
      // Twisting them displaces the elbow by up to 8 mm. Restore the solved endpoints in
      // their new parent frames so roll affects the skin, never the grip.
      const elbow = B['lowerarm01' + L].position, wrist = B['wrist' + L].position;
      elbow.subVectors(r['lowerarm01' + L].head, r['upperarm02' + L].head);
      wrist.subVectors(r['wrist' + L].head, r['lowerarm02' + L].head);
      if (h.joined > 0) {
        const toElbow = long.multiplyScalar(r['lowerarm01' + L].head.distanceTo(r['upperarm01' + L].head)).applyQuaternion(upper);
        const local = (v: Vector3, parent: string, turn: Quaternion) =>
          v.sub(B[parent + L].position.clone().applyQuaternion(turn)).applyQuaternion(T[parent + L].clone().invert());
        wrist.lerp(local(h.at.clone().sub(shoulder).sub(toElbow), 'lowerarm02', fore), h.joined);
        elbow.lerp(local(toElbow, 'upperarm02', T['upperarm01' + L]), h.joined);
      }
      const { fold, closed } = this.grips[i], firm = Math.min(1, Math.max(0, (h.curl - 0.5) / 0.4)), loose = Math.min(h.curl, 0.5);
      for (const n of FINGERS) for (let k = 0; k < 3; k++) {
        const name = `finger${n}-${k + 1}`; B[name + L].quaternion.setFromAxisAngle(fold, EASY[k] * loose * (1 + (n - 3) * 0.16)); if (!k) B[name + L].quaternion.premultiply(this.rest[i][n]); B[name + L].quaternion.slerp(closed[name], firm);
      }
      for (let k = 1; k < 4; k++) B[`finger1-${k}${L}`].quaternion.setFromAxisAngle(fold, k > 1 ? 0.35 * loose : 0).premultiply(k === 1 ? this.rest[i][1] : STILL).slerp(closed[`finger1-${k}`], firm);
      if (h.joined > 0) for (const j of this.joints[i]) B[j.name].quaternion.slerp(held.slerpQuaternions(j.club, j.putt, h.putt), h.joined);
    });
    this.body.crease();
  }

  private static readonly PARENT: Record<string, string> = { spine05: 'root', spine03: 'spine05', spine01: 'spine03', neck01: 'spine01', head: 'neck01', foot: 'lowerleg01', 'toe1-1': 'foot', clavicle: 'spine01' };
  /** Gives a bone its turn in body space, whatever its parent is doing. */
  private set(name: string, q: Quaternion, parent?: string): void {
    this.turned[name] = q.clone();
    const side = name.slice(-2), base = side === '.L' || side === '.R' ? name.slice(0, -2) : name, up = parent ?? (Rig.PARENT[base] ? (Rig.PARENT[base] === 'spine01' || base === name ? Rig.PARENT[base] : Rig.PARENT[base] + side) : undefined);
    this.body.bones[name].quaternion.copy(up ? this.turned[up].clone().invert().multiply(q) : q);
  }

  /** Bends a two-part limb so its end reaches `to`, with the joint pointing along `pole`. */
  private limb(a: string, b: string, c: string, from: Vector3, to: Vector3, pole: Vector3, leg: boolean, hand?: HandPose): void {
    const r = this.body.rest, u0 = r[b].head.clone().sub(r[a].head), v0 = r[c].head.clone().sub(r[b].head), l1 = u0.length(), l2 = v0.length();
    const line = to.clone().sub(from), d = Math.min(Math.max(line.length(), Math.abs(l1 - l2) + 0.05), (l1 + l2) * 0.9995); line.normalize();
    const out = pole.clone().addScaledVector(line, -pole.dot(line)).normalize(), x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), y = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    if (hand && hand.joined) {
      // The wrist and shoulder fix a circle of possible elbow positions. Bias the
      // recording toward a straighter wrist, especially across the hand. Stay on
      // the same half of the circle to keep the elbow from flipping at release.
      const right = a.endsWith('.R'), grip = this.grips[right ? 1 : 0];
      const palm = grip.along.clone().applyQuaternion(hand.turn), side = grip.fold.clone().applyQuaternion(hand.turn);
      const across = new Vector3().crossVectors(line, out);
      // A damped step toward the least bend, with angle zero at the captured pole.
      // Using the tangent here keeps the answer continuous when the unconstrained
      // optimum passes behind the elbow. No search or previous frame is needed.
      const fore = line.clone().multiplyScalar(d - x).addScaledVector(out, -y).divideScalar(l2);
      const tilt = fore.dot(side) - (right ? 0.14 : -0.1), bend = 1 - fore.dot(palm);
      const dTilt = -y * across.dot(side) / l2, dBend = y * across.dot(palm) / l2;
      const angle = hand.joined * Math.atan2(-14 * tilt * dTilt - 20 * bend * dBend,
        4 + 14 * dTilt * dTilt + 20 * dBend * dBend);
      out.multiplyScalar(Math.cos(angle)).addScaledVector(across, Math.sin(angle));
    }
    const joint = line.clone().multiplyScalar(x).addScaledVector(out, y), end = line.clone().multiplyScalar(d), hinge = new Vector3().crossVectors(out, line).normalize();
    const hinge0 = leg ? new Vector3().crossVectors(Z, u0).normalize() : new Vector3().crossVectors(u0, v0).normalize();
    const side = a.slice(-2);
    this.set(a, carry(u0, hinge0, joint, hinge), leg ? 'root' : 'clavicle' + side);
    this.set(b, carry(v0, hinge0, end.sub(joint), hinge), a);
  }
}
