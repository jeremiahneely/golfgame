import { Quaternion, Vector3 } from 'three';
import { faceOffset, type ClubSpec } from './clubs';
import { X, about, trunk, type Pose, type Rig } from './rig';
import { clubTurn, plantFeet, type ClubPose } from './strokes';

export type ShortKind = 'chip' | 'pitch' | 'flop' | 'splash';
/** A short shot as the golfer sets up to it: inches of ball and hand position, and degrees the face is open. */
export interface Short { kind: ShortKind; ball: number; hands: number; face: number }

/**
 * How each short shot is made. Angles in degrees, lengths in metres, times in seconds.
 * Unlike the full swing, nobody recorded these: they follow how good wedge players are taught and measured, with a narrow,
 * open stance, weight on the lead foot, quiet hips that never stop moving forward, and arms, chest and club turning together.
 */
interface Style {
  /** Half the distance between the feet, how far the knees give, how far down the grip the hands go and how far away the hands are. */
  stance: number; crouch: number; choke: number; reach: number;
  /** Feet and hips turned toward the target, and weight set toward the lead foot. */
  open: number; lead: number;
  /** How far the arms swing back for the shortest and the longest shot, and the share of that they swing through. */
  back: [number, number]; through: number;
  /** Wrist hinge at the top of the longest swing and in the finish. */
  hinge: number; rehinge: number;
  /** How far the forearms turn the toe of the club up once it is level, going back and coming through. */
  roll: [number, number];
  /** The share of the arms' swing that the chest makes going back and coming through, and the hips likewise. */
  chest: [number, number]; hips: [number, number];
  up: number; down: number; heel: number;
}
const STYLES: Record<ShortKind, Style> = {
  // A brush: hardly any wrist, hands ahead of the head all the way.
  chip: { stance: 0.085, crouch: 0, choke: 0.045, reach: 0.17, open: 14, lead: 0.035, back: [13, 40], through: 0.85, hinge: 14, rehinge: 0, roll: [60, 15], chest: [0.6, 0.9], hips: [0.12, 0.6], up: 0.56, down: 0.3, heel: 0.12 },
  // The wrists set as the lead arm swings to level, and the chest turns through to face the target.
  pitch: { stance: 0.115, crouch: 0.003, choke: 0.025, reach: 0.19, open: 10, lead: 0.025, back: [18, 64], through: 1.15, hinge: 47, rehinge: 12, roll: [75, 40], chest: [0.62, 0.95], hips: [0.2, 0.62], up: 0.72, down: 0.28, heel: 0.4 },
  // Low and wide, an early set, and the head passes the hands and finishes high.
  flop: { stance: 0.19, crouch: 0.052, choke: 0.01, reach: 0.23, open: 6, lead: 0.005, back: [30, 74], through: 1.2, hinge: 82, rehinge: 48, roll: [85, 20], chest: [0.55, 0.8], hips: [0.2, 0.5], up: 0.8, down: 0.3, heel: 0.3 },
  // Feet worked into the sand, and a full, unhurried swing past the ball.
  splash: { stance: 0.2, crouch: 0.048, choke: 0.03, reach: 0.22, open: 8, lead: 0.02, back: [34, 76], through: 1.2, hinge: 76, rehinge: 40, roll: [85, 20], chest: [0.58, 0.85], hips: [0.2, 0.55], up: 0.78, down: 0.29, heel: 0.35 },
};
/** How straight the lead arm is, as a share of its full length: a soft eleven degrees at the elbow from the first move to well past the ball. */
const LONG = 0.995;
/** How straight the trail arm may get: about twelve degrees at the elbow. */
const SOFT = 0.9945;
/** Degrees the trail shoulder hangs below the lead one at address, since that hand is lower on the grip, and how much further it drops through the ball. */
const TILT = 9, DROP = 6;
const RAD = Math.PI / 180, INCH = 0.0254, HOLD = 0.9, LOWER = 1.2;
const smooth = (u: number): number => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };
/** How sharply the arms gather speed to the ball and give it up after. */
const GATHER = 1.9, EASE = 2.3;
/** How fast the wrists are still letting go at the ball, against their average on the way down. */
const RELEASE = 0.95;
/** From 0 to 1 with a given slope at each end, and a push that starts at slope 1 and dies away. */
const ramp = (u: number, a: number, b: number): number => u * u * (3 - 2 * u) + a * (u * u * u - 2 * u * u + u) + b * (u * u * u - u * u), coast = (u: number): number => u * (1 - u) ** 4;

/** A short shot's address, worked out once for each club and setup. */
export interface ShortSetup {
  spec: ClubSpec; style: Style; ball: Vector3; club: Quaternion; bend: number;
  /** Lead arm from shoulder to wrist at address, and the line the arms swing round. */
  arm: Vector3; axis: Vector3;
  /** What brings the wrists back to where they started when the club meets the ball, by length of swing. */
  homes: Map<number, Vector3>; butt: Vector3;
}

/** How far the golfer lines up left of the target for an open face, in degrees. */
export const alignment = (face: number): number => Math.max(-6, face * 0.4);

/** How far forward each shoulder sits in a short shot, lead and trail. */
const AROUND = [0.32, 0.2];
export class Finesse {
  constructor(private readonly rig: Rig) {}

  setup(spec: ClubSpec, short: Short): ShortSetup {
    const style = STYLES[short.kind], lie = (spec.lie - (style.crouch > 0.04 ? 5 : -2)) * RAD, ahead = 0.045 + (short.hands - short.ball) * INCH;
    const lean = Math.atan(ahead / (spec.length * Math.sin(lie))), shaft = new Vector3(-Math.sin(lean), -Math.sin(lie) * Math.cos(lean), Math.cos(lie) * Math.cos(lean));
    const club = clubTurn(shaft, X), face = faceOffset(spec).applyQuaternion(club), butt = new Vector3(short.ball * INCH - face.x, 0.018 - face.y, style.reach);
    const s: ShortSetup = { spec, style, club, bend: 0.6, ball: new Vector3(short.ball * INCH + 0.021, 0, butt.z + face.z), arm: new Vector3(), axis: new Vector3(), homes: new Map(), butt };
    // The golfer bends until the lead arm hangs nearly straight.
    const pose = this.rig.pose(), at: ClubPose = { at: butt.clone(), turn: club.clone() };
    let lo = 0.2, hi = 1.1, from = new Vector3();
    for (let i = 0; i < 20; i++) {
      s.bend = (lo + hi) / 2; this.body(pose, s, 0, 0, 0, 0); this.hold(0, pose, at, s);
      from = this.rig.shoulder(pose, 0, pose.hands[0].at); if (from.distanceTo(pose.hands[0].at) > this.rig.armLength * LONG) lo = s.bend; else hi = s.bend;
    }
    s.arm.copy(pose.hands[0].at).sub(from);
    const middle = from.add(this.rig.shoulder(pose, 1)).multiplyScalar(0.5); s.axis.copy(s.ball).sub(middle).setX(0).cross(X).normalize();
    return s;
  }

  /** Legs, trunk and head for a moment of the swing: turns in degrees, open is positive. `gone` is how far the eyes have followed the ball, and `rise` how far the golfer has stood up. */
  private body(pose: Pose, s: ShortSetup, chest: number, hips: number, onward: number, gone: number, rise = 0, drop = 0): void {
    const { style: k } = s, bend = s.bend * (1 - 0.22 * gone - 0.42 * rise), side = -(TILT + DROP * drop) * RAD * (1 - 0.7 * gone);
    pose.pelvis.copy(trunk(bend * 0.55, (k.open * 0.7 + hips) * RAD, side * 0.35)); pose.chest.copy(trunk(bend, (k.open * 0.35 + chest) * RAD, side));
    // The eyes stay on the ball until it has gone, then follow it.
    pose.head.copy(trunk(bend + 0.24 - 0.5 * gone, (4 + 58 * gone) * RAD, -0.03 - 0.12 * gone));
    pose.hip.set(k.lead + onward, this.rig.body.rest.root.head.y - k.crouch * (1 - 0.8 * rise) - 0.01 - bend * 0.032, -0.016 - bend * 0.14 - 0.4 * this.rig.girth);
    plantFeet(this.rig, pose, k.stance, k.heel * smooth(hips / 45), k.open * RAD);
    this.rig.forward(pose, 0, AROUND[0] * Math.max(0, 1 - 1.5 * gone)); this.rig.forward(pose, 1, AROUND[1]);
  }
  /** Brings the trail shoulder forward on its collarbone, as far as it takes to leave that elbow a little soft. */
  private ease(pose: Pose): void {
    const h = pose.hands[1], set = this.rig.forward(pose, 1, AROUND[1]).clone(), to = this.rig.toward(pose, 1, h.at);
    const over = (k: number): boolean => { h.collar.copy(set).lerp(to, k).normalize(); return this.rig.shoulder(pose, 1, h.at).distanceTo(h.at) > this.rig.armLength * SOFT; };
    if (this.rig.shoulder(pose, 1, h.at).distanceTo(h.at) <= this.rig.armLength * SOFT) return;
    let lo = 0, hi = 0.9; for (let i = 0; i < 9; i++) { const k = (lo + hi) / 2; if (over(k)) lo = k; else hi = k; } over(hi);
  }
  /** Puts a hand on the club, down from the end of the grip. */
  private hold(i: number, pose: Pose, club: ClubPose, s: ShortSetup): void {
    this.rig.join(i, pose.hands[i], new Vector3(0, -s.style.choke, 0).applyQuaternion(club.turn).add(club.at), club.turn);
  }

  /** `length` runs from 0, the shortest shot of its kind, to 1. `time` is seconds since the club started back. */
  pose(pose: Pose, club: ClubPose, s: ShortSetup, length: number, time: number): void {
    let home = s.homes.get(length);
    if (!home) { s.homes.set(length, home = new Vector3()); this.pose(pose, club, s, length, impactAt(s.style)); home.copy(s.butt).sub(club.at); }
    const { style: k } = s, l = Math.min(1, Math.max(0, length)), back = k.back[0] + (k.back[1] - k.back[0]) * l, far = back * k.through, hinge = k.hinge * (0.35 + 0.65 * l), rehinge = k.rehinge * l;
    // The arms' swing at any time, with speed that runs on unbroken through the ball.
    const after = (EASE * far * k.down) / (GATHER * back), arms = (t: number): number => {
      if (t < k.up) return -back * smooth(t / k.up);
      const u = (t - k.up) / k.down; if (u < 1) return -back * (1 - Math.max(0, u) ** GATHER);
      return far * (1 - (1 - Math.min(1, (t - k.up - k.down) / after)) ** EASE);
    };
    const u = (time - k.up) / k.down, v = (time - k.up - k.down) / after, rest = 1 - 0.72 * smooth((time - k.up - k.down - after - HOLD) / LOWER);
    const swing = arms(time) * rest;
    // The wrists: set going back, letting go through the ball without a break, and set again in front.
    let cock: number;
    if (u < 0) cock = -hinge * smooth((time / k.up - 0.12) / 0.88); else if (u < 1) cock = -hinge * (1 - ramp(u, 0, RELEASE)); else cock = (rehinge * ramp(Math.min(1, v), 0, 0) + hinge * RELEASE * (after / k.down) * coast(Math.min(1, v))) * rest;
    // Unwind from the ground up. Feather the change in shoulder and hip speed as the club passes
    // the ball. At address both turns are exactly zero for every length, including a full flop.
    const lead = smooth(time / k.up);
    const turnOf = (share: [number, number], seconds: number) => {
      const a = arms(time + lead * seconds);
      const through = smooth(0.5 + a / back);
      return a * (share[0] + (share[1] - share[0]) * through) * rest;
    };
    const hips = turnOf(k.hips, 0.078), chest = turnOf(k.chest, 0.042);
    const onward = (0.014 + 0.021 * l) * smooth((time - k.up * 0.68) / (k.down + after)) - 0.01 * l * lead * (1 - smooth(u));
    // A longer shot carries the golfer up out of the crouch and onto the lead foot, instead of leaving them sitting.
    const gone = smooth((v - 0.35) / 1.1), near = Math.exp(-(((time - impactAt(k)) / (time < impactAt(k) ? 0.2 : 0.26)) ** 2));
    this.body(pose, s, chest, hips, onward + 0.02 * gone * far / 80, gone, gone * smooth((far - 20) / 60) * (0.35 + 0.65 * rest), Math.exp(-(((time - impactAt(k) - 0.06) / (time < impactAt(k) + 0.06 ? 0.13 : 0.36)) ** 2)));

    const turn = about(s.axis, swing * RAD), arm = s.arm.clone().applyQuaternion(turn);
    // The lead elbow only folds once the club is well past the ball, and more the longer the swing.
    const long = (arm.length() / this.rig.armLength) * (1 - 0.03 * smooth((v - 0.25) / 0.95) * smooth((far - 30) / 60) * rest);
    const wrist = this.rig.reachOut(pose, 0, arm, long).addScaledVector(home, near);
    // The body goes with the hands where they have to be at the ball, so that the arm need not stretch for it.
    for (let n = 0; n < 3; n++) { const from = this.rig.shoulder(pose, 0, wrist), line = wrist.clone().sub(from), over = line.length() - long * this.rig.armLength; pose.hip.addScaledVector(line.normalize(), over); }
    club.turn.copy(turn).multiply(s.club);
    // The lead forearm has rolled with the swing, so the wrists hinge in the plane of the swing: up behind going back, up in front coming through.
    if (cock) club.turn.premultiply(about(s.axis, cock * RAD));
    // The forearms turn as they swing, which brings the toe up. Without that the wrists would have to fold sideways, and drag the trail elbow out with them.
    const level = Math.max(-90, Math.min(90, swing + cock)) * RAD; club.turn.premultiply(about(new Vector3(0, -1, 0).applyQuaternion(club.turn), -Math.sin(level) * k.roll[level < 0 ? 0 : 1] * RAD));
    club.at.set(0, 0, 0); this.hold(0, pose, club, s); club.at.copy(wrist).sub(pose.hands[0].at);
    // The sole brushes the ground and goes no deeper.
    const deep = 0.016 - faceOffset(s.spec).applyQuaternion(club.turn).add(club.at).y; if (deep > 0) club.at.y += deep;
    this.hold(0, pose, club, s); this.hold(1, pose, club, s);
    this.ease(pose);
    const out = about(new Vector3(0, 1, 0), (chest + k.open * 0.35) * RAD); pose.hands[0].elbow.set(0.45, -0.7, -0.5).applyQuaternion(out); pose.hands[1].elbow.set(-0.24 - 2 * this.rig.girth, -0.75, -0.45).applyQuaternion(out);
  }
}
const impactAt = (k: Style): number => k.up + k.down;
/** Seconds from the start of a short swing to the ball. */
export const shortImpact = (kind: ShortKind): number => impactAt(STYLES[kind]);
