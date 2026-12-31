import { Quaternion, Vector3 } from 'three';
import { faceOffset, type ClubKind, type ClubSpec } from './clubs';
import { X, Y, about, trunk, Pose, type Rig } from './rig';
import { FRAMES, IMPACT, RATE, TOP, frameAt, mixed, shifted, type Frame, type Swing } from './swing-keys';

/** Where a club is in the golfer's space: `at` is the butt of the grip, `turn` its rotation from hanging straight down. */
export interface ClubPose { at: Vector3; turn: Quaternion }

/** The moment on the way down when the lead arm is as high as it is at `top`, so that a shorter swing starts back from there without a jump. */
function level(swing: Swing, top: number): number {
  const high = frameAt(swing, top).arm.y; let was = frameAt(swing, TOP).arm.y;
  for (let i = TOP; i < IMPACT - 6; i++) {
    const now = frameAt(swing, i + 1).arm.y;
    if (now <= high && now < was) return TOP + (i - TOP + Math.max(0, (was - high) / (was - now))) * smooth((TOP - top) / 4);
    was = now;
  }
  return IMPACT - 6;
}

/** Seconds from the top to the ball, from the ball to the finish, how long the finish is held, and lowering the club after it. */
const DOWN = (IMPACT - TOP) / RATE, AFTER = (FRAMES - 1 - IMPACT) / RATE, HOLD = 0.35, LOWER = 2.15;
/** How much further back the wrists hinge at the top, in degrees. The tables are for a driver and a seven iron. */
const HINGE: Record<ClubKind, number> = { driver: 0, wood: -4, hybrid: 4, iron: 0, wedge: -10, putter: 0 };
/** How far toward the target the ball sits from the middle of the stance, in metres: off the lead heel for a driver, and further back as clubs get shorter. */
const SPOT: Record<ClubKind, number> = { driver: 0.145, wood: 0.12, hybrid: 0.065, iron: 0.053, wedge: 0.04, putter: 0 };
/** Degrees the shaft leans toward the target at impact. */
const LEAN: Record<ClubKind, number> = { driver: 4, wood: 4.5, hybrid: 5, iron: 5.5, wedge: 6.5, putter: 0 };
/** Half the width of the stance each table was made for. */
const WIDE: Record<Swing, number> = { driver: 0.31, iron: 0.24 };
const RAD = Math.PI / 180;
const smooth = (u: number): number => { u = Math.min(1, Math.max(0, u)); return u * u * u * (u * (6 * u - 15) + 10); };

/** What a club or a shorter swing changes: hinge in degrees, and `set`, 1 at address and fading as the club starts back. */
interface Wrists { hinge: number; set: number }
const EASY: Wrists = { hinge: 0, set: 1 };

/** What brings the clubhead exactly back to the ball around impact: a small shift of the hips and of the hands, and turn of the club. */
interface Aim { shift: Vector3; hands: Vector3; turn: Quaternion }
/** How a club is stood up to: fixed for the whole swing. */
export interface Setup {
  spec: ClubSpec; putt: boolean;
  /** Which full swing this club is given: woods sweep the ball like a driver, and everything shorter is struck like an iron. */
  swing: Swing;
  /** The ball, on the ground, in the golfer's space. */
  ball: Vector3;
  butt: Vector3; shaft: Vector3; stance: number; crouch: number;
  /** Forward bend for this club, in radians: added to the posture in the table, or the whole of it when putting. */
  bend: number;
  /** The club's turn at address, and the correction at impact by length of swing. */
  club: Quaternion; aims: Map<number, Aim>;
}

/** Undoes the club's own turn at address, so that the table can be used for clubs with another lie. */
const START: Record<Swing, Quaternion> = { driver: frameAt('driver', 0).club.invert(), iron: frameAt('iron', 0).club.invert() };

export class Strokes {
  constructor(private readonly rig: Rig) {}

  setup(spec: ClubSpec): Setup {
    const putt = spec.kind === 'putter' || !!spec.putting, swing: Swing = spec.kind === 'driver' || spec.kind === 'wood' ? 'driver' : 'iron', lie = spec.lie * RAD, shaft = new Vector3(0, -Math.sin(lie), Math.cos(lie)), club = clubTurn(shaft, X), face = faceOffset(spec).applyQuaternion(club);
    const butt = new Vector3(0, 0.018 - face.y, 0.27);
    const s: Setup = { spec, putt, swing, ball: new Vector3(butt.x + face.x + 0.02, 0, butt.z + face.z), butt, shaft, bend: putt ? 43 * RAD : 0, stance: putt ? 0.15 : spec.kind === 'wedge' ? 0.2 : swing === 'driver' ? (spec.kind === 'driver' ? 0.31 : 0.28) : 0.24, crouch: putt ? 0.024 : 0.02, club, aims: new Map() };
    if (!putt) {
      // The golfer bends until the club just reaches the ground, and the hands hang where the table has them while the face goes behind the ball.
      const pose = new Pose(), at: ClubPose = { at: new Vector3(), turn: new Quaternion() }, start = frameAt(swing, 0), low = (bend: number) => { s.bend = bend; this.build(pose, at, s, start, EASY); return this.faceOf(s, at); };
      for (let n = 0; n < 3; n++) {
        let lo = -0.35, hi = 0.35; for (let i = 0; i < 20; i++) { const mid = (lo + hi) / 2; if (low(mid).y > 0.018) lo = mid; else hi = mid; }
        const f = low((lo + hi) / 2); s.ball.set(SPOT[spec.kind], 0, f.z); s.butt.copy(at.at);
        const lean = Math.asin((at.at.x - s.ball.x + 0.02) / (spec.length * Math.sin(lie))); s.shaft.set(-Math.sin(lean), -Math.sin(lie) * Math.cos(lean), Math.cos(lie) * Math.cos(lean)); s.club.copy(clubTurn(s.shaft, X));
      }
      low(s.bend);
    }
    return s;
  }
  private faceOf(s: Setup, club: ClubPose): Vector3 { return faceOffset(s.spec).applyQuaternion(club.turn).add(club.at); }

  /** The whole stroke on one clock: `time` is seconds since the club started back, and the ball is met at `impactAt`. */
  pose(pose: Pose, club: ClubPose, s: Setup, length: number, time: number): void {
    const T = backTime(s.putt, length), l = Math.min(1, length), t = time - T;
    if (s.putt) {
      // A single pendulum through impact. Hold the finish, then let the putter settle while tracking the roll.
      const u = Math.max(0, time / T), after = t - PUTT_DOWN;
      const stroke = t < 0 ? -u * u * (3 - 2 * u) : Math.sin(Math.min(1, after / PUTT_DOWN) * Math.PI / 2);
      this.rock(pose, club, s, stroke * l * (1 - 0.75 * smooth((after - 0.85) / 0.85)));
      pose.head.premultiply(about(Y, 0.83 * smooth((after - 0.12) / 0.6)));
      return;
    }
    if (time <= 0) { this.swing(pose, club, s, l, -T); return; }
    if (!s.aims.has(l)) s.aims.set(l, this.aim(pose, club, s, l));
    this.swing(pose, club, s, l, t, s.aims.get(l)!);
  }

  /** A swing of a given length. `t` is seconds from the change of direction, with impact at DOWN. */
  private swing(pose: Pose, club: ClubPose, s: Setup, l: number, t: number, aim?: Aim): void {
    const arc = reach(l), top = TOP * arc, after = t - DOWN;
    const rest = Math.min(1, Math.max(0, (after - AFTER - HOLD) / LOWER));
    const lower = rest * rest * (3 - 2 * rest);
    let f: Frame, hinge = smooth((arc - 0.35) / 0.65), set = 0;
    if (t <= 0) {
      // The full swing slows into its top by itself, and its body starts down before the club has stopped. A shorter one leaves that path early, so it goes back a little faster and slows evenly.
      const u = Math.max(0, 1 + t / backTime(false, l)), ease = Math.min(0.42, (1 - arc) * 3), x = Math.max(0, (u - 1 + ease) / (ease || 1)), k = stop(arc);
      const at = (top * (Math.min(u, 1 - ease) + ease * (x - k * (x ** 3 - x ** 4 / 2)))) / (1 - (ease * k) / 2);
      f = frameAt(s.swing, at); hinge = smooth((at / TOP - 0.35) / 0.65); set = 1 - smooth(at / TOP / 0.6);
    } else if (t <= DOWN) {
      // A shorter swing joins the full one part of the way down, where the lead arm is as high as at its own top. It starts from rest,
      // meets the ball at its own pace, and gives up what is left between the two positions gradually, so that nothing lurches.
      const u = t / DOWN, join = Math.max(level(s.swing, top), TOP + 7 * stop(arc)), start = Math.min(1 - stop(arc), Math.max(0, 1 - (join - TOP) / 6)), end = Math.max(1, (pace(l) * (IMPACT - TOP)) / (IMPACT - join));
      f = frameAt(s.swing, join + (IMPACT - join) * ((u ** 3 - 2 * u * u + u) * start + 3 * u * u - 2 * u ** 3 + (u ** 3 - u * u) * end));
      if (arc < 1) f = shifted(f, frameAt(s.swing, join), frameAt(s.swing, top), 1 - smooth(u / 0.85));
      set = (1 - smooth(arc / 0.6)) * (1 - smooth(u));
      hinge *= 1 - smooth((u - 0.36) / 0.55);
    } else {
      // Lengthen both extension and wrap continuously from a punch shot to a full release.
      const far = 0.02 + 0.24 * l + 0.74 * smooth((l - 0.46) / 0.54);
      const u = Math.min(1, after / AFTER);
      const travel = AFTER * RATE * far * (1 - (1 - u) ** (pace(l) / far));
      f = frameAt(s.swing, IMPACT + travel);
      hinge = 0;
      if (lower) {
        // Unwind the arms first, in their own plane above the shoulder, keeping the weight on the front foot.
        const start = Math.min(46, travel);
        const arms = frameAt(s.swing, IMPACT + 4 + (start - 4) * (1 - lower) ** 1.7), relaxed = mixed(f, arms, smooth(rest / 0.33));
        f.arm = relaxed.arm; f.elbows = relaxed.elbows; f.collars = relaxed.collars; f.club = relaxed.club;
        f.chest.slerp(trunk(0.26, 1.35 * arc), lower); f.pelvis.slerp(trunk(0.18, 1.35 * arc), lower);
      }
    }
    // A punch shot stops before the head has come up in the full swing, so the eyes lift by themselves to follow the ball. A held finish still breathes and settles.
    const follow = smooth((after - 0.04) / 0.55) * (1 - smooth((l - 0.46) / 0.54)), held = smooth((after - 0.62) / 0.5) * smooth((l - 0.3) / 0.6) * (1 - lower);
    const watch = Math.max(follow, lower);
    if (watch) f.head.slerp(f.chest.clone().invert().multiply(trunk(0.2, 0.13 + 1.24 * Math.max(arc, 0.9))), watch);
    f.drag *= 1 - 0.4 * lower;
    if (held) { f.chest.multiply(about(X, 0.014 * held * Math.sin((after - 0.45) * 2.3))); f.hip.y -= 0.006 * held * smooth((after - 0.6) / 0.9); f.hip.x += 0.004 * held * Math.sin((after - 0.45) * 1.4); }
    this.build(pose, club, s, f, { hinge: hinge * HINGE[s.spec.kind], set }, aim, aim ? Math.exp(-((after / (after < 0 ? 0.16 : 0.18)) ** 2)) : 0);
    if (rest > 0.6) this.recover(pose, club, arc, smooth((rest - 0.6) / 0.4));
  }

  /** Let the club fall in front of the body without replaying the follow-through backwards. */
  private recover(pose: Pose, club: ClubPose, arc: number, k: number): void {
    const front = about(Y, arc * 1.35);
    const target = new Vector3(0.07, 0.96, 0.3).applyQuaternion(front).add(new Vector3(pose.hip.x, 0, 0));
    club.at.lerp(target, k); club.turn.slerp(front.multiply(about(X, -0.68)), k);
    for (const i of [0, 1]) {
      const h = pose.hands[i];
      h.collar.multiplyScalar(1 - k);
      h.elbow.lerp(new Vector3(i ? -0.4 : 0.4, -0.75, -0.6).applyQuaternion(pose.chest), k);
      this.rig.join(i, h, club.at, club.turn);
    }
  }
  /** Works out what is left between the clubhead and the ball at impact. */
  private aim(pose: Pose, club: ClubPose, s: Setup, l: number): Aim {
    const lean = -LEAN[s.spec.kind] * RAD, lie = (s.spec.lie + (s.swing === 'driver' ? 2.8 : 4)) * RAD, want = clubTurn(new Vector3(Math.sin(lean), -Math.sin(lie) * Math.cos(lean), Math.cos(lie) * Math.cos(lean)), X);
    this.swing(pose, club, s, l, DOWN); const aim: Aim = { shift: new Vector3(), hands: new Vector3(), turn: want.clone().multiply(club.turn.clone().invert()) };
    for (let n = 0; n < 12; n++) {
      // Reaching out is the arms' job; the rest comes from the body.
      this.swing(pose, club, s, l, DOWN, aim); const left = new Vector3(-0.021, 0.02, 0).add(s.ball).sub(this.faceOf(s, club));
      aim.hands.add(new Vector3(left.x, 0, left.z * 0.8)); aim.shift.add(new Vector3(0, left.y, left.z * 0.2));
    }
    return aim;
  }

  /** Puts the golfer and club where a frame says, for the club in hand. */
  private build(pose: Pose, club: ClubPose, s: Setup, f: Frame, wrists: Wrists, aim?: Aim, near = 0): void {
    const lean = about(X, s.bend), { rest } = this.rig.body, wide = s.stance / WIDE[s.swing];
    pose.pelvis.copy(lean).multiply(f.pelvis); pose.chest.copy(lean).multiply(f.chest); pose.head.copy(pose.chest).multiply(f.head);
    pose.hip.set(f.hip.x * (0.5 + 0.5 * wide), rest.root.head.y - s.crouch + f.hip.y, f.hip.z - 0.08 - s.bend * 0.1 - 0.4 * this.rig.girth); if (aim) pose.hip.addScaledVector(aim.shift, near);
    // The trail heel comes up as far as the leg needs it to. Only when that is not enough do the hips come down.
    const long = this.rig.legLength * 0.993, reach = (i: number) => rest[i ? 'upperleg01.R' : 'upperleg01.L'].head.clone().sub(rest.root.head).applyQuaternion(pose.pelvis).add(pose.hip).sub(pose.feet[i].at);
    const stand = (up: number) => { plantFeet(this.rig, pose, s.stance, up); pose.feet[1].at.x += f.drag * wide; };
    stand(f.heel);
    if (f.heel > 0 && reach(1).length() > long) { let lo = f.heel, hi = 1; for (let n = 0; n < 12; n++) { const mid = (lo + hi) / 2; stand(mid); if (reach(1).length() > long) lo = mid; else hi = mid; } stand(hi); }
    for (const i of [0, 1]) { const leg = reach(i), height = Math.sqrt(Math.max(0, long ** 2 - leg.x ** 2 - leg.z ** 2)); pose.hip.y -= Math.max(0, leg.y - height); }
    const [lead, trail] = f.knees;
    pose.feet[0].knee.set(Math.sin(lead), 0, Math.cos(lead)); pose.feet[1].knee.set(Math.sin(trail), 0, Math.cos(trail));
    for (const i of [0, 1]) pose.hands[i].collar.copy(f.collars[i]);
    const arm = f.arm.clone().applyQuaternion(lean), length = arm.length(); if (aim) arm.addScaledVector(aim.hands, near / this.rig.armLength); arm.setLength(length);
    const wrist = this.rig.reachOut(pose, 0, arm, length);
    club.turn.copy(lean).multiply(f.club).multiply(START[s.swing]).multiply(lean.clone().invert()).multiply(s.club);
    if (wrists.hinge) { const shaft = new Vector3(0, -1, 0).applyQuaternion(club.turn); club.turn.premultiply(about(arm.clone().cross(shaft).normalize(), wrists.hinge * RAD)); }
    if (aim) club.turn.premultiply(new Quaternion().slerp(aim.turn, near));
    this.rig.join(0, pose.hands[0], club.at.set(0, 0, 0), club.turn); club.at.copy(wrist).sub(pose.hands[0].at);
    // Keep the sole above the turf by tipping the club up from the hands, a degree or so. Lifting the hands would bend the lead elbow.
    if (near || wrists.set < 1) for (let n = 0; n < 2; n++) {
      const face = faceOffset(s.spec).applyQuaternion(club.turn), deep = 0.018 - face.y - club.at.y, out = Math.hypot(face.x, face.z);
      if (deep > 0) club.turn.premultiply(about(new Vector3(-face.z, 0, face.x).divideScalar(out), Math.min(0.2, deep / out)));
    }
    this.rig.join(0, pose.hands[0], club.at, club.turn); this.rig.join(1, pose.hands[1], club.at, club.turn);
    // Elbows go round a wide middle instead of through it.
    const { girth } = this.rig;
    for (const i of [0, 1]) { pose.hands[i].elbow.copy(f.elbows[i]).add(new Vector3((i ? -5 : 5) * girth, 0, 3 * girth)).applyQuaternion(pose.chest); pose.hands[i].worked = 1; }
  }
  /** Putting: shoulders, arms and putter swing as one piece under a still head. */
  private rock(pose: Pose, club: ClubPose, s: Setup, swing: number): void {
    const bend = s.bend, side = -3 * RAD; for (const i of [0, 1]) this.rig.forward(pose, i, 0.2 + this.rig.girth);
    pose.pelvis.copy(trunk(bend * 0.62, 0, side * 0.35)); pose.chest.copy(trunk(bend, 0, side)); pose.head.copy(trunk(1.0, 0, -0.04));
    pose.hip.set(0, this.rig.body.rest.root.head.y - s.crouch - bend * 0.036, -0.004 - bend * 0.145 - 0.4 * this.rig.girth); plantFeet(this.rig, pose, s.stance, 0);
    const axis = new Vector3(0, -Math.sin(bend * 0.45), Math.cos(bend * 0.45)), pivot = this.rig.shoulder(pose, 0).add(this.rig.shoulder(pose, 1)).multiplyScalar(0.5), q = about(axis, swing * 0.31);
    club.at.copy(s.butt).sub(pivot).applyQuaternion(q).add(pivot); club.turn.copy(q).multiply(s.club);
    // The shoulders rock about the base of the neck, which stays where it is: the back bends sideways under it, and the hips give only what is left.
    const top = this.rig.body.rest.neck01.head, neck = this.rig.trunkPoint(pose, top);
    pose.chest.premultiply(new Quaternion().slerp(q, 0.7)); pose.pelvis.premultiply(new Quaternion().slerp(q.clone().invert(), 0.28)); pose.hip.add(neck.sub(this.rig.trunkPoint(pose, top)));
    for (const i of [0, 1]) { this.rig.join(i, pose.hands[i], club.at, club.turn, true); pose.hands[i].elbow.set((i ? -1 : 1) * ((i ? 0.35 : 0.85) + 3 * this.rig.girth), -0.6, -0.7); }
  }
}
/** The turn that hangs a club along `shaft` with its face looking toward `face`. */
export function clubTurn(shaft: Vector3, face: Vector3): Quaternion {
  const down = shaft.clone().normalize(), x = face.clone().addScaledVector(down, -face.dot(down)).normalize();
  const q = new Quaternion().setFromUnitVectors(new Vector3(0, -1, 0), down), x0 = X.clone().applyQuaternion(q);
  return about(down, Math.atan2(new Vector3().crossVectors(x0, x).dot(down), x0.dot(x))).multiply(q);
}
/** Both feet on the ground, with the trail foot peeled up onto its toe by `heel`, turning to the target. `open` turns the whole stance that way. */
export function plantFeet(rig: Rig, pose: Pose, stance: number, heel: number, open = 0): void {
  for (const i of [0, 1]) {
    const f = pose.feet[i], side = i ? -1 : 1, flare = i ? -0.12 : 0.3, up = i ? heel : 0;
    const ball = new Vector3(side * stance + (i ? -0.01 : 0.02), 0, 0.12), flat = about(Y, flare);
    f.turn.copy(flat); f.toe = up * 0.9;
    f.at.set(0, rig.ankle, -0.135).applyQuaternion(flat).add(ball);
    if (up) {
      // Pivot about the actual trail toe. Its rest joint is offset from the ankle both forward and sideways.
      const rest = rig.body.rest, toe = rest['toe1-1.R'].head.clone().sub(rest['foot.R'].head);
      f.turn.multiply(about(Y, up * 1.35)).multiply(about(X, up * 1.18));
      f.at.add(toe.clone().applyQuaternion(flat)).sub(toe.applyQuaternion(f.turn));
    }
    f.knee.set(Math.sin(flare) * 0.6, 0, 1).normalize();
    if (open) { const q = about(Y, open); f.at.applyQuaternion(q); f.turn.premultiply(q); f.knee.applyQuaternion(q); }
  }
}
/** How much of the full backswing a swing of this length uses. */
const reach = (l: number): number => 0.4 * Math.min(1, l / 0.25) + 0.6 * Math.max(0, (l - 0.25) / 0.75);
/** How nearly the club comes to rest at the top of a swing that uses this much of the backswing: 0 for a full one, which flows on, and 1 for one stopped early. */
const stop = (arc: number): number => smooth((1 - arc) / 0.14);
/** How fast a swing of this length runs through the ball, as a share of a full one. */
const pace = (l: number): number => 0.35 + 0.65 * l;
/** Seconds from the top of a putting stroke to the ball. */
const PUTT_DOWN = 0.32;
/** Shorter swings take a little less time going back; the way down hardly changes. */
const backTime = (putt: boolean, length: number): number => (putt ? 0.62 : TOP / RATE - 0.3 * (1 - Math.min(1, length)));
/** Seconds from the start of the stroke to the ball. */
export const impactAt = (putt: boolean, length: number): number => backTime(putt, length) + (putt ? PUTT_DOWN : DOWN);
