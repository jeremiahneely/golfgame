import { Quaternion, Vector3 } from 'three';
import { faceOffset, type ClubSpec } from './clubs';
import { X, Y, about, trunk, Pose, type Rig } from './rig';

/** Where a club is in the golfer's space: `at` is the butt of the grip, `turn` its rotation from hanging straight down. */
export interface ClubPose { at: Vector3; turn: Quaternion }

/** One moment of the swing. The target is toward +x and the ball is out along +z. Angles are in degrees. */
interface Key {
  t: number;
  /** Lead hand on the grip, measured from its place at address. */
  hand: [number, number, number];
  /** Shaft direction, butt to head, and the way the face looks. */
  shaft: [number, number, number]; face: [number, number, number];
  /** Turn of the hips and chest toward the target, forward bend, and side bend (positive leans to the target). */
  hips: number; chest: number; bend: number; side: number;
  /** Hip slide toward the target, rise, and trail heel lift. */
  slide: number; rise: number; heel: number;
}

/*
 * The positions coaches check in a full swing: club level going back, lead arm level, top, lead arm level coming down,
 * club level coming down, impact, club level going through, trail arm level, wrapped finish, then the club coming back down in front.
 * Tempo and the finish follow frame-by-frame film of a real driver and iron swing.
 * Backswing keys run 0 to 1 by length. The rest are seconds from the top, with impact at DOWN.
 */
const DOWN = 0.29;
const BACK: Key[] = [
  { t: 0, hand: [0, 0, 0], shaft: [0, 0, 0], face: [1, 0, 0], hips: 0, chest: 2, bend: 34, side: -5, slide: 0, rise: 0, heel: 0 },
  { t: 0.14, hand: [-0.13, 0.015, 0.01], shaft: [-0.52, -0.72, 0.46], face: [0.86, -0.36, 0.38], hips: -5, chest: -15, bend: 34, side: -4, slide: -0.006, rise: 0, heel: 0 },
  { t: 0.36, hand: [-0.33, 0.13, -0.01], shaft: [-0.97, 0.14, -0.06], face: [0.05, -0.32, 0.95], hips: -15, chest: -42, bend: 34, side: -2, slide: -0.012, rise: 0, heel: 0 },
  { t: 0.68, hand: [-0.42, 0.43, -0.12], shaft: [-0.3, 0.72, -0.62], face: [-0.68, -0.55, 0.48], hips: -29, chest: -70, bend: 33, side: 0, slide: -0.012, rise: 0.004, heel: 0 },
  { t: 1, hand: [-0.3, 0.86, -0.42], shaft: [0.98, 0.08, 0.14], face: [-0.2, 0.5, 0.84], hips: -42, chest: -94, bend: 31, side: 2, slide: -0.004, rise: 0.01, heel: 0 },
];
const THROUGH: Key[] = [
  { ...BACK[4], t: 0 },
  { t: 0.09, hand: [-0.4, 0.68, -0.32], shaft: [0.5, 0.78, -0.36], face: [-0.62, 0.1, 0.75], hips: -26, chest: -80, bend: 33, side: 0, slide: 0.03, rise: 0, heel: 0 },
  { t: 0.17, hand: [-0.42, 0.35, -0.1], shaft: [-0.14, 0.76, -0.63], face: [-0.72, -0.4, 0.55], hips: 0, chest: -54, bend: 34, side: -5, slide: 0.06, rise: -0.004, heel: 0.08 },
  { t: 0.232, hand: [-0.2, 0.11, -0.02], shaft: [-0.95, 0.25, -0.12], face: [-0.02, -0.38, 0.92], hips: 25, chest: -18, bend: 38, side: -7, slide: 0.085, rise: 0.02, heel: 0.2 },
  { t: DOWN, hand: [0.06, 0.08, -0.03], shaft: [0, 0, 0], face: [1, 0, 0], hips: 44, chest: 18, bend: 38, side: -6, slide: 0.105, rise: 0.03, heel: 0.36 },
  { t: 0.35, hand: [0.3, 0.13, -0.05], shaft: [0.93, -0.3, 0.2], face: [0.22, 0.05, -0.97], hips: 62, chest: 47, bend: 32, side: -13, slide: 0.12, rise: 0.036, heel: 0.52 },
  { t: 0.45, hand: [0.44, 0.48, -0.26], shaft: [0.5, 0.82, -0.28], face: [-0.5, 0.48, -0.72], hips: 77, chest: 78, bend: 20, side: -13, slide: 0.13, rise: 0.036, heel: 0.76 },
  { t: 0.58, hand: [0.38, 0.88, -0.48], shaft: [-0.1, 0.97, -0.2], face: [-0.9, -0.1, -0.4], hips: 88, chest: 96, bend: 10, side: -7, slide: 0.14, rise: 0.034, heel: 0.94 },
  { t: 0.74, hand: [0.27, 0.99, -0.6], shaft: [-0.86, 0.2, 0.47], face: [-0.45, 0.1, -0.88], hips: 93, chest: 106, bend: 4, side: -4, slide: 0.145, rise: 0.034, heel: 1 },
  { t: 0.96, hand: [0.24, 0.97, -0.62], shaft: [-0.55, -0.66, 0.5], face: [-0.55, -0.3, -0.78], hips: 95, chest: 110, bend: 1, side: -2, slide: 0.145, rise: 0.034, heel: 1 },
  { t: 1.2, hand: [0.24, 0.96, -0.62], shaft: [-0.52, -0.7, 0.48], face: [-0.55, -0.3, -0.78], hips: 95, chest: 111, bend: 1, side: -2, slide: 0.145, rise: 0.034, heel: 1 },
];
const FINISH = 1.2;
/** After holding the finish: the club comes back over the shoulder, then down in front while the golfer watches the ball. */
const OVER: Key = { t: 0, hand: [0.42, 0.62, -0.42], shaft: [0.1, 0.98, -0.15], face: [-0.9, 0.1, -0.4], hips: 88, chest: 92, bend: 6, side: -2, slide: 0.13, rise: 0.034, heel: 0.8 };
const WATCH: Key = { t: 0, hand: [0.36, 0.2, -0.3], shaft: [0.62, 0.7, -0.35], face: [-0.7, 0.62, 0], hips: 78, chest: 82, bend: 4, side: 0, slide: 0.1, rise: 0.038, heel: 0.5 };
const HOLD = 0.4, LOWER = 1.0;

const FIELDS = ['hips', 'chest', 'bend', 'side', 'slide', 'rise', 'heel'] as const;
interface Moment { hand: Vector3; shaft: Vector3; face: Vector3; n: Record<(typeof FIELDS)[number], number> }

/** Smooth curve through keys that are not evenly spaced in time. */
function curve(keys: Key[], t: number, read: (k: Key) => number): number {
  let i = 0; while (i < keys.length - 2 && t > keys[i + 1].t) i++;
  const k1 = keys[i], k2 = keys[i + 1], h = k2.t - k1.t, u = Math.min(1, Math.max(0, (t - k1.t) / h)), a = read(k1), b = read(k2);
  const slope = (j: number) => { if (j === 0 || j === keys.length - 1) return 0; const p = keys[j - 1], q = keys[j], r = keys[j + 1], d0 = (read(q) - read(p)) / (q.t - p.t), d1 = (read(r) - read(q)) / (r.t - q.t), w = (q.t - p.t) / (r.t - p.t); return d0 * (1 - w) + d1 * w; };
  const u2 = u * u, u3 = u2 * u; if (!(h > 0)) return a;
  return (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * h * slope(i) + (3 * u2 - 2 * u3) * b + (u3 - u2) * h * slope(i + 1);
}

/** How a club is stood up to: fixed for the whole swing. */
export interface Setup {
  spec: ClubSpec; putt: boolean;
  /** The ball, on the ground, in the golfer's space. */
  ball: Vector3;
  butt: Vector3; shaft: Vector3; bend: number; stance: number; crouch: number;
  /** Small shift that puts the middle of the face exactly on the ball at impact. */
  meet: Vector3;
  /** Swing time against position along the path, so the clubhead gathers speed smoothly into the ball. */
  pace: Float32Array;
}

const RAD = Math.PI / 180;
/** Trail hand below lead hand, and lead hand below the butt, along the grip. */
const LEAD = 0.075, TRAIL = 0.155;

export class Strokes {
  constructor(private readonly rig: Rig) {}

  setup(spec: ClubSpec): Setup {
    const putt = spec.kind === 'putter', lie = spec.lie * RAD, wood = spec.kind === 'driver' || spec.kind === 'wood';
    const shaft = new Vector3(0, -Math.sin(lie), Math.cos(lie)), offset = faceOffset(spec);
    const turn = this.clubTurn(shaft, new Vector3(1, 0, 0)), face = offset.applyQuaternion(turn);
    // Longer clubs stand the player further from the ball and a little taller.
    const butt = new Vector3(putt ? 0 : wood ? 0.02 : 0.03, 0.018 - face.y, putt ? 0.27 : 0.335 + (spec.length - 0.92) * 0.25);
    const ball = new Vector3(butt.x + face.x + 0.02, 0, butt.z + face.z);
    const s: Setup = { meet: new Vector3(), pace: new Float32Array(0), spec, putt, ball, butt, shaft, bend: putt ? 40 : 36 - (spec.length - 0.9) * 14, stance: putt ? 0.15 : spec.kind === 'wedge' ? 0.17 : spec.kind === 'driver' ? 0.26 : 0.205, crouch: putt ? 0.03 : 0.045 };
    if (!putt) this.tune(s);
    return s;
  }
  private tune(s: Setup): void {
    const pose = new Pose(), club: ClubPose = { at: new Vector3(), turn: new Quaternion() }, head = faceOffset(s.spec);
    const face = (t: number) => { this.build(pose, club, s, this.at(THROUGH, t, s), t); return head.clone().applyQuaternion(club.turn).add(club.at); };
    const strike = face(DOWN); s.meet.copy(s.ball).add(new Vector3(-0.021, 0.02, 0)).sub(strike);
    const N = 64, half = (from: number, to: number, share: (u: number) => number) => {
      const travel = [0]; let last = face(from);
      for (let i = 1; i <= 160; i++) { const p = face(from + ((to - from) * i) / 160); travel.push(travel[i - 1] + p.distanceTo(last) + 0.002); last = p; }
      const out: number[] = []; let j = 0;
      for (let i = 0; i <= N; i++) { const want = share(i / N) * travel[160]; while (j < 159 && travel[j + 1] < want) j++; out.push(from + (to - from) * Math.min(1, (j + (want - travel[j]) / (travel[j + 1] - travel[j])) / 160)); }
      return out;
    };
    s.pace = Float32Array.from([...half(0, DOWN, (u) => u ** 2.7), ...half(DOWN, FINISH, (u) => 1 - (1 - u) ** 4.6)]);
  }
  private paced(s: Setup, time: number): number {
    const n = s.pace.length / 2, late = time > DOWN, u = Math.min(1, late ? (time - DOWN) / (FINISH - DOWN) : time / DOWN) * (n - 1), i = Math.min(n - 2, Math.floor(u)), o = late ? n : 0;
    return s.pace[o + i] + (s.pace[o + i + 1] - s.pace[o + i]) * (u - i);
  }
  private clubTurn(shaft: Vector3, face: Vector3): Quaternion {
    const down = shaft.clone().normalize(), x = face.clone().addScaledVector(down, -face.dot(down)).normalize();
    const q = new Quaternion().setFromUnitVectors(new Vector3(0, -1, 0), down), x0 = X.clone().applyQuaternion(q);
    return about(down, Math.atan2(new Vector3().crossVectors(x0, x).dot(down), x0.dot(x))).multiply(q);
  }

  private at(keys: Key[], t: number, s: Setup): Moment {
    const vec = (read: (k: Key) => [number, number, number]) => new Vector3(curve(keys, t, (k) => read(k)[0]), curve(keys, t, (k) => read(k)[1]), curve(keys, t, (k) => read(k)[2]));
    const shaft = (k: Key): [number, number, number] => (k.shaft[0] || k.shaft[1] ? k.shaft : k === keys[0] || s.spec.kind === 'driver' ? [s.shaft.x, s.shaft.y, s.shaft.z] : [s.shaft.x - 0.07, s.shaft.y, s.shaft.z * 0.86]);
    const n = {} as Moment['n']; for (const f of FIELDS) n[f] = curve(keys, t, (k) => k[f]);
    return { hand: vec((k) => k.hand), shaft: vec(shaft).normalize(), face: vec((k) => k.face), n };
  }
  private mix(a: Moment, b: Moment, k: number): Moment {
    const n = {} as Moment['n']; for (const f of FIELDS) n[f] = a.n[f] + (b.n[f] - a.n[f]) * k;
    const q = this.clubTurn(a.shaft, a.face).slerp(this.clubTurn(b.shaft, b.face), k);
    return { hand: a.hand.clone().lerp(b.hand, k), shaft: new Vector3(0, -1, 0).applyQuaternion(q), face: X.clone().applyQuaternion(q), n };
  }

  /** The whole stroke on one clock: `time` is seconds since the club started back, and the ball is met at `impactAt`. */
  pose(pose: Pose, club: ClubPose, s: Setup, length: number, time: number): void {
    const T = backTime(s.putt, length);
    if (time >= T) { this.through(pose, club, s, length, time - T); return; }
    // A smooth start, most of the arm swing early, and an unhurried last few inches to the top.
    const u = time / T, w = u ** 1.3;
    this.back(pose, club, s, length * (s.putt ? u * u * (3 - 2 * u) : 1 - (1 - w) ** 1.85));
  }
  /** Part-way through the backswing: `length` is 0 at address and 1 at a full top. */
  private back(pose: Pose, club: ClubPose, s: Setup, length: number): void {
    if (s.putt) this.rock(pose, club, s, -length); else this.build(pose, club, s, this.at(BACK, Math.min(1, length), s), 0, length);
  }
  /**
   * The downswing and follow-through. `time` is seconds from the change of direction, with impact at DOWN;
   * `length` is how far back the club went.
   */
  private through(pose: Pose, club: ClubPose, s: Setup, length: number, time: number): void {
    if (s.putt) {
      const T = PUTT_DOWN, k = time < T ? -Math.cos((Math.min(1, time / T) * Math.PI) / 2) : 1.15 * Math.sin(Math.min(1, (time - T) / (T * 1.5)) * Math.PI / 2);
      this.rock(pose, club, s, k * length); return;
    }
    const l = Math.min(1, length);
    const after = time; time = this.paced(s, time);
    let m: Moment;
    if (time <= DOWN) {
      // Short swings join the same path to the ball from lower down.
      const u = time / DOWN, join = 1 - l, path = this.at(THROUGH, DOWN * (join + (1 - join) * u), s);
      const from = this.at(BACK, l * (1 - 0.35 * u), s), k = Math.min(1, u / 0.75); m = this.mix(from, path, l > 0.97 ? Math.max(k, 0.999) : k * k * (3 - 2 * k));
    } else {
      // The harder the swing, the further round it finishes.
      const end = DOWN + (FINISH - DOWN) * (l > 0.85 ? 1 : 0.06 + 0.32 * l * l + 0.1 * l), span = end - DOWN, u = Math.min(1, (time - DOWN) / (FINISH - DOWN)), ease = l > 0.85 ? u : 1 - (1 - u) ** (1 + 1.6 * (FINISH - DOWN) * l / Math.max(0.2, span));
      m = this.at(THROUGH, DOWN + ease * span, s);
    }
    // A short swing is mostly arms and chest: the head stays level and the hips only follow.
    const calm = Math.min(1, Math.max(0, (0.92 - l) / 0.35));
    if (calm > 0) {
      const top = this.at(BACK, l, s).n, hit: Moment['n'] = { hips: 10 + 22 * l, chest: 3 + 8 * l, bend: 34.5, side: -5, slide: 0.05 * l, rise: 0, heel: 0.2 * l };
      const end: Moment['n'] = { hips: 14 + 66 * l, chest: 18 + 80 * l, bend: 33 - 17 * l, side: -5, slide: 0.02 + 0.1 * l, rise: 0.025 * l, heel: 0.95 * l * l };
      const late = after > DOWN, u = late ? 1 - (1 - Math.min(1, (after - DOWN) / 0.55)) ** 2 : (after / DOWN) ** 1.6, a = late ? hit : top, b = late ? end : hit;
      for (const f of FIELDS) m.n[f] += (a[f] + (b[f] - a[f]) * u - m.n[f]) * calm;
    }
    const idle = (after - FINISH - HOLD) / LOWER;
    if (idle > 0) {
      const ease = (u: number) => { u = Math.min(1, Math.max(0, u)); return u * u * u * (u * (6 * u - 15) + 10); };
      if (l > 0.6) m = this.mix(m, this.at([OVER, OVER], 0, s), ease(idle / 0.65));
      m = this.mix(m, this.at([WATCH, WATCH], 0, s), ease((idle - (l > 0.6 ? 0.35 : 0)) / 0.65));
    }
    this.build(pose, club, s, m, time, 0, 1 - Math.min(1, Math.max(0, idle)));
  }

  private body(pose: Pose, s: Setup, m: Moment['n']): void {
    const bend = (s.bend + m.bend - 34) * RAD, rest = this.rig.body.rest;
    pose.pelvis.copy(trunk(bend * 0.62, m.hips * RAD, m.side * RAD * 0.35)); pose.chest.copy(trunk(bend, m.chest * RAD, m.side * RAD));
    pose.hip.set(m.slide, rest.root.head.y - s.crouch + m.rise, -0.13 - bend * 0.02 + (1 - bend / (34 * RAD)) * 0.07);
    for (const i of [0, 1]) {
      const f = pose.feet[i], side = i ? -1 : 1, flare = i ? -0.12 : 0.3, up = i ? m.heel : 0, a = this.rig.ankle;
      // The trail foot peels up onto its toe and turns to the target.
      const ball = new Vector3(side * s.stance + (i ? -0.01 + Math.max(0, up - 0.4) * 0.17 : 0.02), 0, 0.12), turn = about(Y, flare + up * 1.35).multiply(about(X, up * 1.18));
      f.turn.copy(turn); f.toe = up * 0.9; f.at.copy(new Vector3(0, a, -0.135).applyQuaternion(turn)).add(ball); f.at.y += up * 0.02;
      f.knee.set(Math.sin(flare) * 0.6 + up * 0.9 - (i ? 0 : 0) + (m.hips < 0 && !i ? m.hips * -0.006 * -1 : 0), 0, 1).normalize();
    }
  }

  private build(pose: Pose, club: ClubPose, s: Setup, m: Moment, time: number, length0 = 0, wrapped = 1): void {
    this.body(pose, s, m.n);
    club.turn.copy(this.clubTurn(m.shaft, m.face));
    const down = m.shaft, lead = s.butt.clone().addScaledVector(s.shaft, LEAD).add(m.hand);
    if (time > 0) lead.addScaledVector(s.meet, Math.exp(-(((time - DOWN) / 0.05) ** 2)));
    this.grip(pose, club, lead, down, m.face);
    // The lead arm stays long from takeaway until well past the ball, then folds.
    const span = this.rig.armLength, folding = time > DOWN + 0.06 ? Math.min(1, (time - DOWN - 0.06) / 0.16) : 0;
    for (let n = 0; n < 3; n++) {
      const shoulder = this.rig.shoulder(pose, 0), wrist = pose.hands[0].at, line = wrist.clone().sub(shoulder), length = line.length(); line.normalize();
      const want = Math.min(length, span * 0.985), long = Math.max(want, span * 0.965), fix = want + (long - want) * (1 - folding) - length;
      // Near the ball the club cannot move, so the body gives; elsewhere the hands do.
      const fixed = time > 0 ? Math.max(0, 1 - Math.abs(time - DOWN) / 0.07) : Math.max(0, 1 - length0 / 0.2), f = fixed * fixed * (3 - 2 * fixed);
      if (n === 0 && fix < 0) {
        // Reach mostly from the hips, as a golfer does, before sinking into the knees.
        const tip = about(X, Math.min(0.22, (-fix * f * 0.7) / 0.5)); pose.chest.premultiply(tip); pose.pelvis.premultiply(about(X, 0.4 * Math.min(0.22, (-fix * f * 0.7) / 0.5)));
        continue;
      }
      pose.hip.addScaledVector(line, -fix * f); lead.addScaledVector(line, fix * (1 - f)); this.grip(pose, club, lead, down, m.face);
    }
    const look = time > DOWN ? Math.min(1, (time - DOWN - 0.05) / 0.3) : 0, k = Math.max(0, look);
    const down0 = trunk(0.82, m.n.chest * RAD * 0.12, -0.1), away = trunk(0.02, 88 * RAD, -0.05);
    pose.head.copy(down0.slerp(away, k * k * (3 - 2 * k)));
    // Finishing, the lead elbow folds out level with the shoulder and the trail elbow points down the hole.
    if (time > DOWN) { const w = Math.min(1, Math.max(0, (time - DOWN - 0.1) / 0.3)), e = w * w * (3 - 2 * w) * wrapped; pose.hands[0].elbow.lerp(new Vector3(0.1, -0.25, -0.95), e); pose.hands[1].elbow.lerp(new Vector3(0.8, -0.55, 0.3), e); }
  }
  private grip(pose: Pose, club: ClubPose, lead: Vector3, down: Vector3, face: Vector3): void {
    const r = this.rig, side = new Vector3().crossVectors(down, face).normalize();
    r.hold(0, pose.hands[0], lead, down, face.clone().negate().addScaledVector(side, 0.35));
    r.hold(1, pose.hands[1], lead.clone().addScaledVector(down, TRAIL - LEAD), down, face.clone().addScaledVector(side, 0.12));
    pose.hands[0].elbow.set(0.55, -0.75, -0.35).applyQuaternion(about(Y, 0)); pose.hands[1].elbow.set(-0.35, -0.9, -0.25);
    club.at.copy(lead).addScaledVector(down, -LEAD);
  }

  /** Putting: shoulders, arms and putter swing as one piece, and nothing else moves. */
  private rock(pose: Pose, club: ClubPose, s: Setup, swing: number): void {
    const still: Moment['n'] = { hips: 0, chest: 0, bend: 34, side: -3, slide: 0, rise: 0, heel: 0 };
    this.body(pose, s, still);
    const angle = swing * 0.42, bend = s.bend * RAD, axis = new Vector3(0, -Math.sin(bend * 0.45), Math.cos(bend * 0.45)), pivot = this.rig.shoulder(pose, 0).add(this.rig.shoulder(pose, 1)).multiplyScalar(0.5), q = about(axis, angle);
    const lead = s.butt.clone().addScaledVector(s.shaft, LEAD).sub(pivot).applyQuaternion(q).add(pivot), down = s.shaft.clone().applyQuaternion(q), face = X.clone().applyQuaternion(q);
    pose.chest.premultiply(new Quaternion().slerp(q, 0.8));
    club.turn.copy(this.clubTurn(down, face)); this.grip(pose, club, lead, down, face);
    pose.hands[0].elbow.set(0.9, -0.5, -0.3); pose.hands[1].elbow.set(-0.9, -0.5, -0.3);
    pose.head.copy(trunk(1.0, 0, -0.04));
  }
}
/** Seconds from the top of a putting stroke to the ball. */
const PUTT_DOWN = 0.32;
/** Shorter swings take a little less time going back; the way down hardly changes. */
const backTime = (putt: boolean, length: number): number => (putt ? 0.62 : 0.52 + 0.3 * Math.min(1, length));
/** Seconds from the start of the stroke to the ball. */
export const impactAt = (putt: boolean, length: number): number => backTime(putt, length) + (putt ? PUTT_DOWN : DOWN);
