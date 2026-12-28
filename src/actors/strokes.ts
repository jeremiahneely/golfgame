import { Euler, Quaternion, Vector3 } from 'three';
import { faceOffset, type ClubKind, type ClubSpec } from './clubs';
import { X, Y, about, trunk, Pose, type Rig } from './rig';
import { FRAMES, IMPACT, RATE, TOP, TRACK, WIDTH } from './swing-data';

/** Where a club is in the golfer's space: `at` is the butt of the grip, `turn` its rotation from hanging straight down. */
export interface ClubPose { at: Vector3; turn: Quaternion }

/**
 * One moment of the recorded swing, in the golfer's space: the target is toward +x and the ball is out along +z.
 * Turns are from standing upright, except the club's, which is from address.
 */
interface Frame {
  /** How far the hips have moved since address, in leg lengths. */
  hip: Vector3;
  pelvis: Quaternion; chest: Quaternion; head: Quaternion; club: Quaternion;
  /** Lead arm: its direction from the shoulder, with length 1 when straight. */
  arm: Vector3;
  /** Which way the elbows and knees point. Index 0 is the lead side. */
  elbows: [Vector3, Vector3]; knees: [Vector3, Vector3];
  /** Trail heel, from 0 flat to 1 up on the toe. */
  heel: number;
  /** Which way the collarbones point, seen from the chest. */
  collars: [Vector3, Vector3];
}
const TURNS = ['pelvis', 'chest', 'head', 'club'] as const;

/** Plays back a professional's recorded swing at any moment, so the body, arms and club keep the timing they really had. */
class Track {
  private readonly frames: Frame[];
  constructor() {
    const bytes = Uint8Array.from(atob(TRACK), (c) => c.charCodeAt(0)), view = new DataView(bytes.buffer);
    this.frames = Array.from({ length: FRAMES }, (_, f) => {
      let k = f * WIDTH * 2; const n = () => { const v = view.getInt16(k, true) / 32000; k += 2; return v; };
      const v = () => new Vector3(n(), n(), n()), q = () => new Quaternion(n(), n(), n(), n()).normalize();
      return { hip: v(), pelvis: q(), chest: q(), head: q(), club: q(), arm: v(), elbows: [v(), v()], knees: [v(), v()], heel: n(), collars: [v(), v()] };
    });
  }
  at(frame: number): Frame {
    const f = Math.min(FRAMES - 1, Math.max(0, frame)), i = Math.min(FRAMES - 2, Math.floor(f));
    return blend(this.frames[i], this.frames[i + 1], f - i);
  }

  /** Match the lead arm's height on the way down, between samples so small length changes don't pop. */
  join(top: number): number {
    const high = this.at(top).arm.y;
    for (let i = TOP; i < IMPACT - 6; i++) {
      const a = this.frames[i].arm.y, b = this.frames[i + 1].arm.y;
      if (b <= high && b < a) return TOP + (i - TOP + (a - high) / (a - b)) * smooth((TOP - top) / 4);
    }
    return IMPACT - 6;
  }
}
function blend(a: Frame, b: Frame, k: number): Frame {
  const v = (p: Vector3, q: Vector3) => p.clone().lerp(q, k), out = { hip: v(a.hip, b.hip), arm: v(a.arm, b.arm), elbows: [v(a.elbows[0], b.elbows[0]), v(a.elbows[1], b.elbows[1])], knees: [v(a.knees[0], b.knees[0]), v(a.knees[1], b.knees[1])], heel: a.heel + (b.heel - a.heel) * k, collars: [v(a.collars[0], b.collars[0]), v(a.collars[1], b.collars[1])] } as Frame;
  for (const t of TURNS) out[t] = a[t].clone().slerp(b[t], k);
  return out;
}

/** Seconds from the top to the ball, from the ball to the finish, how long the finish is held, and lowering the club after it. */
const DOWN = (IMPACT - TOP) / RATE, AFTER = (FRAMES - 1 - IMPACT) / RATE, HOLD = 0.35, LOWER = 2.15;
/** Extra wrist hinge at the top, in degrees. The recording is a controlled iron; the longer clubs go back to parallel. */
const HINGE: Record<ClubKind, number> = { driver: 36, wood: 33, hybrid: 30, iron: 25, wedge: 17, putter: 0 };
/** How far forward of the recorded iron's place the hands and ball are set at address, in metres. */
const FORWARD: Record<ClubKind, number> = { driver: 0.085, wood: 0.07, hybrid: 0.06, iron: 0.05, wedge: 0.035, putter: 0 };
const RAD = Math.PI / 180;
/** Where the shaft leans toward as the lead arm gets level going back: nearly straight up, so the club never drops flat behind the golfer. */
const UPRIGHT = new Vector3(-0.2, 0.9, -0.4).normalize();
/** Lets the shaft drop behind the neck at the finish, clear of the head. */
const WRAP = new Quaternion().setFromUnitVectors(new Vector3(0.16, 0.22, 0.96).normalize(), new Vector3(-0.05, -0.15, 0.98).normalize());
const smooth = (u: number): number => { u = Math.min(1, Math.max(0, u)); return u * u * u * (u * (6 * u - 15) + 10); };

/** What the wrists add to the recording: extra hinge in degrees, how far the shaft is stood up, and how far the club has wrapped at the finish. */
interface Wrists { hinge: number; rise: number; wrap: number;
  /** 1 at address, fading as the club starts back. */
  set: number }
const EASY: Wrists = { hinge: 0, rise: 0, wrap: 0, set: 1 };

/** What brings the clubhead exactly back to the ball around impact: a small shift of the hips and of the hands, and turn of the club. */
interface Aim { shift: Vector3; hands: Vector3; turn: Quaternion }
/** How a club is stood up to: fixed for the whole swing. */
export interface Setup {
  spec: ClubSpec; putt: boolean;
  /** The ball, on the ground, in the golfer's space. */
  ball: Vector3;
  butt: Vector3; shaft: Vector3; stance: number; crouch: number;
  /** Forward bend for this club, in radians: added to the recorded posture, or the whole of it when putting. */
  bend: number;
  /** The club's turn at address, and the correction at impact by length of swing. */
  club: Quaternion; aims: Map<number, Aim>;
  /** Moments of the recording against moments of the downswing, by length, so the clubhead gathers speed all the way to the ball. */
  paces: Map<number, Float32Array>;
}

export class Strokes {
  private readonly track = new Track();
  constructor(private readonly rig: Rig) {}

  setup(spec: ClubSpec): Setup {
    const putt = spec.kind === 'putter' || !!spec.putting, lie = spec.lie * RAD, shaft = new Vector3(0, -Math.sin(lie), Math.cos(lie)), club = clubTurn(shaft, X), face = faceOffset(spec).applyQuaternion(club);
    const butt = new Vector3(0, 0.018 - face.y, 0.27);
    const s: Setup = { spec, putt, ball: new Vector3(butt.x + face.x + 0.02, 0, butt.z + face.z), butt, shaft, bend: putt ? 43 * RAD : 0, stance: putt ? 0.15 : spec.kind === 'wedge' ? 0.17 : spec.kind === 'driver' ? 0.25 : 0.205, crouch: putt ? 0.05 : 0.02, club, aims: new Map(), paces: new Map() };
    if (!putt) {
      // The golfer bends until the club just reaches the ground, and the ball goes where the face is.
      const pose = new Pose(), at: ClubPose = { at: new Vector3(), turn: new Quaternion() }, start = this.track.at(0), low = (bend: number) => { s.bend = bend; this.build(pose, at, s, start, EASY); return this.faceOf(s, at).y; };
      let lo = -0.35, hi = 0.35; for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (low(mid) > 0.018) lo = mid; else hi = mid; }
      low((lo + hi) / 2); const f = this.faceOf(s, at); s.ball.set(f.x + 0.02, 0, f.z); s.butt.copy(at.at);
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
    if (!s.aims.has(l)) { const aim = this.aim(pose, club, s, l); s.aims.set(l, aim); s.paces.set(l, this.pace(pose, club, s, l, aim)); }
    this.swing(pose, club, s, l, paced(s.paces.get(l)!, t), s.aims.get(l)!, t);
  }

  /** A swing of a given length. `t` is seconds from the change of direction, with impact at DOWN. */
  private swing(pose: Pose, club: ClubPose, s: Setup, l: number, t: number, aim?: Aim, clock = t): void {
    const arc = reach(l), top = TOP * arc, after = clock - DOWN;
    const rest = Math.min(1, Math.max(0, (after - AFTER - HOLD) / LOWER));
    const lower = rest * rest * (3 - 2 * rest);
    let f: Frame, hinge = smooth((arc - 0.35) / 0.65), wrap = 0, set = 0;
    // Fitted so that it steers the club without a surge in clubhead speed.
    const up = (at: number) => 0.45 * smooth((at - 0.23) / 0.55) * (1 - smooth((at - 0.62) / 0.38)); let rise = up(arc);
    if (t <= 0) {
      // Ease the first few centimetres and the change of direction without slowing the middle of the take-away.
      const u = Math.max(0, 1 + t / backTime(false, l));
      const slow = (t: number, width: number) => t * (1 - t / width) ** 2;
      const at = top * (u < 0.15 ? u - slow(u, 0.15) : u > 0.8 ? u + slow(1 - u, 0.2) : u);
      f = this.track.at(at); hinge = smooth((at / TOP - 0.35) / 0.65); rise = up(at / TOP); set = 1 - smooth(at / TOP / 0.6);
    } else if (t <= DOWN) {
      // Blend short swings from exactly their top, including any remaining hand press at that point.
      const u = t / DOWN, join = this.track.join(top), down = this.track.at(join + (IMPACT - join) * u);
      const weight = 1 - smooth(u / Math.max(0.05, Math.min(0.8, (1 - arc) * 5)));
      f = weight ? blend(down, this.track.at(top), weight) : down;
      set = (1 - smooth(arc / 0.6)) * (1 - smooth(u));
      hinge *= 1 - smooth((u - 0.36) / 0.55); rise *= 1 - smooth(u / 0.5);
    } else {
      // Lengthen both extension and wrap continuously from a punch shot to a full release.
      const far = 0.02 + 0.24 * l + 0.74 * smooth((l - 0.46) / 0.54);
      const u = Math.min(1, (t - DOWN) / AFTER);
      const travel = AFTER * RATE * far * (1 - (1 - u) ** (1 / far));
      f = this.track.at(IMPACT + travel);
      hinge = rise = 0;
      wrap = smooth((l - 0.6) / 0.35) * smooth((after - 0.23) / 0.45) * (1 - lower);
      if (lower) {
        // Unwind the arms first, in their own plane above the shoulder, keeping the weight on the front foot.
        const start = Math.min(46, travel);
        // Spend more of the descent where the recorded club crossed fastest.
        const drop = lower + 0.045 * Math.sin(2 * Math.PI * lower);
        const arms = this.track.at(IMPACT + 4 + (start - 4) * (1 - drop) ** 1.7);
        const relaxed = blend(f, arms, smooth(rest / 0.33));
        f.arm = relaxed.arm; f.elbows = relaxed.elbows; f.collars = relaxed.collars; f.club = relaxed.club;
      }
    }
    this.transfer(f, l, clock, lower);
    this.build(pose, club, s, f, { hinge: hinge * HINGE[s.spec.kind], rise, wrap, set }, aim, aim ? Math.exp(-(((t - DOWN) / (t < DOWN ? 0.16 : 0.18)) ** 2)) : 0);
    if (rest > 0.6) this.recover(pose, club, arc, smooth((rest - 0.6) / 0.4));
  }

  /**
   * Turn the lower body ahead of the arms on the player's clock. The speed correction for the
   * clubhead should not also accelerate the hips, pull them away from the target or whip the head.
   * Retain the measured forward/side bend, knee tracking, shoulder blades and elbow planes.
   */
  private transfer(f: Frame, l: number, clock: number, lower: number): void {
    const arc = reach(l), duration = backTime(false, l), after = clock - DOWN;
    const load = smooth((clock + duration) / (duration - 0.16)), coil = smooth((clock + duration) / (duration - 0.06));
    const shift = smooth((clock + 0.19) / 0.86), drive = smooth((clock + 0.12) / 0.78), release = smooth((clock + 0.045) / 0.68);
    const follow = smooth((after - 0.04) / 0.55);
    const hips = -6 - 42 * arc * load + 142 * arc * drive;
    const shoulders = -102 * arc * coil + 232 * arc * release - 52 * arc * lower;
    const turn = (q: Quaternion, yaw: number) => {
      // Start in the original pose, preserving the stance used for planning and footprints.
      const e = new Euler().setFromQuaternion(q, 'ZXY');
      e.y += (yaw * RAD - e.y) * smooth((clock + duration) / 0.25);
      e.z *= 1 - 0.6 * coil * (1 - follow);
      q.setFromEuler(e);
    };
    if (clock > -duration) { turn(f.pelvis, hips); turn(f.chest, shoulders); }
    if (lower) {
      f.chest.slerp(trunk(0.26, 1.35 * arc), lower);
      f.pelvis.slerp(trunk(0.18, 1.35 * arc), lower);
    }
    f.hip.x = arc * (-0.034 * load + 0.174 * shift);
    f.heel = smooth((after + 0.06) / 0.41) * smooth((l - 0.12) / 0.81);
    // Slight counter-turn going back, eyes down through contact, then track the shot.
    f.head.copy(trunk(1.04 - 0.84 * follow, 0.08 - 0.25 * arc * coil + 0.3 * arc * release + 1.32 * follow, -0.07 * (1 - follow)));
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
  /**
   * The sensors blur the fastest part of the swing, which makes the clubhead look as if it slows before the ball.
   * This finds when each part of the way down should pass so that it gathers speed to impact and gives it up after.
   */
  private pace(pose: Pose, club: ClubPose, s: Setup, l: number, aim: Aim): Float32Array {
    const out = new Float32Array(PACED + 1), step = (DOWN + EASE) / PACED, hit = Math.round(DOWN / step), way = [0]; let last: Vector3 | null = null;
    for (let i = 0; i <= PACED; i++) { this.swing(pose, club, s, l, i * step, aim); const p = this.faceOf(s, club); if (last) way.push(way[i - 1] + p.distanceTo(last)); last = p; }
    const down = way[hit], after = way[PACED] - down, top = 2.35 * down / DOWN, end = (way[PACED] - way[PACED - 2]) / (2 * step), fall = Math.max(1, (top - end) / Math.max(0.1, after / EASE - end) - 1);
    const ease = (u: number) => end * u + ((top - end) * (1 - (1 - u) ** (fall + 1))) / (fall + 1);
    let j = 0;
    for (let i = 0; i <= PACED; i++) {
      const t = i * step, u = Math.min(1, Math.max(0, t - DOWN) / EASE), want = t <= DOWN ? down * (t / DOWN) ** 2.35 : down + (after * ease(u)) / ease(1);
      while (j < PACED - 1 && way[j + 1] < want) j++;
      out[i] = (j + Math.min(1, Math.max(0, (want - way[j]) / Math.max(1e-6, way[j + 1] - way[j])))) * step;
    }
    return out;
  }
  /** Works out what is left between the clubhead and the ball at impact. */
  private aim(pose: Pose, club: ClubPose, s: Setup, l: number): Aim {
    const lean = s.spec.kind === 'driver' ? 0 : -6 * RAD, lie = (s.spec.lie + 4) * RAD, want = clubTurn(new Vector3(Math.sin(lean), -Math.sin(lie) * Math.cos(lean), Math.cos(lie) * Math.cos(lean)), X);
    this.swing(pose, club, s, l, DOWN); const aim: Aim = { shift: new Vector3(), hands: new Vector3(), turn: want.clone().multiply(club.turn.clone().invert()) };
    for (let n = 0; n < 8; n++) {
      // Reaching out is the arms' job; the rest comes from the body.
      this.swing(pose, club, s, l, DOWN, aim); const left = new Vector3(-0.021, 0.02, 0).add(s.ball).sub(this.faceOf(s, club));
      aim.hands.add(new Vector3(left.x, 0, left.z * 0.8)); aim.shift.add(new Vector3(0, left.y, left.z * 0.2));
    }
    return aim;
  }

  /** Puts the golfer and club where a frame says, for the club in hand. */
  private build(pose: Pose, club: ClubPose, s: Setup, f: Frame, wrists: Wrists, aim?: Aim, near = 0): void {
    const lean = about(X, s.bend), rest = this.rig.body.rest;
    pose.pelvis.copy(lean).multiply(f.pelvis); pose.chest.copy(lean).multiply(f.chest); pose.head.copy(lean).multiply(f.head);
    pose.hip.copy(f.hip).multiplyScalar(this.rig.legLength).add(new Vector3(0, rest.root.head.y - s.crouch, -0.13 - s.bend * 0.1)); if (aim) pose.hip.addScaledVector(aim.shift, near);
    plantFeet(this.rig, pose, s.stance, f.heel);
    if (f.heel > 0) {
      // In a wide stance the trail leg can reach full extension before the body has finished turning.
      const leg = rest['upperleg01.R'].head.clone().sub(rest.root.head).applyQuaternion(pose.pelvis).add(pose.hip).sub(pose.feet[1].at);
      const height = Math.sqrt(Math.max(0, (this.rig.legLength * 0.998) ** 2 - leg.x ** 2 - leg.z ** 2));
      pose.hip.y -= Math.max(0, leg.y - height);
    }
    for (const i of [0, 1]) { pose.feet[i].knee.copy(f.knees[i]); pose.hands[i].collar.copy(f.collars[i]); }
    const arm = f.arm.clone().applyQuaternion(lean), long = arm.length(); arm.x += (FORWARD[s.spec.kind] * wrists.set) / this.rig.armLength; if (aim) arm.addScaledVector(aim.hands, near / this.rig.armLength); arm.setLength(long);
    const wrist = this.rig.reachOut(pose, 0, arm, arm.length());
    club.turn.copy(lean).multiply(f.club).multiply(lean.clone().invert()).multiply(s.club);
    if (wrists.hinge) { const shaft = new Vector3(0, -1, 0).applyQuaternion(club.turn); club.turn.premultiply(about(arm.clone().cross(shaft).normalize(), wrists.hinge * RAD)); }
    if (wrists.rise) club.turn.premultiply(new Quaternion().slerp(new Quaternion().setFromUnitVectors(new Vector3(0, -1, 0).applyQuaternion(club.turn), UPRIGHT), wrists.rise));
    if (wrists.wrap) club.turn.premultiply(new Quaternion().slerp(WRAP, wrists.wrap));
    if (aim) club.turn.premultiply(new Quaternion().slerp(aim.turn, near));
    this.rig.join(0, pose.hands[0], club.at.set(0, 0, 0), club.turn); club.at.copy(wrist).sub(pose.hands[0].at);
    // Keep the sole above the turf with the hands. Lifting the pelvis here snaps the head up at impact.
    const deep = near || wrists.set < 1 ? 0.018 - this.faceOf(s, club).y : 0; if (deep > 0) club.at.y += deep;
    this.rig.join(0, pose.hands[0], club.at, club.turn); this.rig.join(1, pose.hands[1], club.at, club.turn);
    for (const i of [0, 1]) pose.hands[i].elbow.copy(f.elbows[i]).applyQuaternion(lean);
  }
  /** Putting: shoulders, arms and putter swing as one piece, and nothing else moves. */
  private rock(pose: Pose, club: ClubPose, s: Setup, swing: number): void {
    const bend = s.bend, side = -3 * RAD; for (const h of pose.hands) h.collar.set(0, 0, 0);
    pose.pelvis.copy(trunk(bend * 0.62, 0, side * 0.35)); pose.chest.copy(trunk(bend, 0, side)); pose.head.copy(trunk(1.0, 0, -0.04));
    pose.hip.set(0, this.rig.body.rest.root.head.y - s.crouch, -0.06 - bend * 0.138); plantFeet(this.rig, pose, s.stance, 0);
    const axis = new Vector3(0, -Math.sin(bend * 0.45), Math.cos(bend * 0.45)), pivot = this.rig.shoulder(pose, 0).add(this.rig.shoulder(pose, 1)).multiplyScalar(0.5), q = about(axis, swing * 0.31);
    club.at.copy(s.butt).sub(pivot).applyQuaternion(q).add(pivot); club.turn.copy(q).multiply(s.club);
    pose.chest.premultiply(new Quaternion().slerp(q, 0.8));
    for (const i of [0, 1]) { this.rig.join(i, pose.hands[i], club.at, club.turn, true); pose.hands[i].elbow.set(i ? -0.35 : 0.35, -0.6, -0.7); }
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
/** The stretch after impact that is re-timed along with the downswing, in seconds, and how finely. */
const EASE = 0.24, PACED = 110;
function paced(pace: Float32Array, t: number): number {
  if (Math.abs(t - DOWN) < 1e-10) return DOWN;
  const f = (t / (DOWN + EASE)) * PACED; if (f <= 0 || f >= PACED) return t; const i = Math.floor(f); return pace[i] + (pace[i + 1] - pace[i]) * (f - i);
}
/** How much of the recorded backswing a swing of this length uses. */
const reach = (l: number): number => 0.4 * Math.min(1, l / 0.25) + 0.6 * Math.max(0, (l - 0.25) / 0.75);
/** Seconds from the top of a putting stroke to the ball. */
const PUTT_DOWN = 0.32;
/** Shorter swings take a little less time going back; the way down hardly changes. */
const backTime = (putt: boolean, length: number): number => (putt ? 0.62 : TOP / RATE - 0.3 * (1 - Math.min(1, length)));
/** Seconds from the start of the stroke to the ball. */
export const impactAt = (putt: boolean, length: number): number => backTime(putt, length) + (putt ? PUTT_DOWN : DOWN);
