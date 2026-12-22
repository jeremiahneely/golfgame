import { Quaternion, Vector3 } from 'three';
import { faceOffset, type ClubSpec } from './clubs';
import { X, Y, about, trunk, Pose, type HandPose, type Rig } from './rig';

/** Where a club is in the golfer's space: `at` is the butt of the grip, `turn` its rotation from hanging straight down. */
export interface ClubPose { at: Vector3; turn: Quaternion }

/**
 * One moment of the swing, all in plain numbers so that every part of it blends smoothly. The target is toward +x and
 * the ball is out along +z. Angles are in degrees.
 */
interface Moment {
  /** Lead arm: its direction from the shoulder, and how straight it is (1 is locked). */
  ax: number; ay: number; az: number; ext: number;
  /** Shaft: how far it has swung round its plane (0 points at the ball, negative going back), and how much steeper than at address that plane is. */
  swing: number; plane: number;
  /** Clubface: 0 looks along the swing, 90 looks up off the plane. */
  roll: number;
  /** Turn of the hips and chest toward the target, forward bend, and side bend (positive leans to the target). */
  hips: number; chest: number; bend: number; side: number;
  /** Hip slide toward the target, rise, and trail heel lift. */
  slide: number; rise: number; heel: number;
}
type Key = Moment & { t: number };
type Body = Pick<Moment, 'hips' | 'chest' | 'bend' | 'side' | 'slide' | 'rise' | 'heel'>;
const FIELDS = ['ax', 'ay', 'az', 'ext', 'swing', 'plane', 'roll', 'hips', 'chest', 'bend', 'side', 'slide', 'rise', 'heel'] as const;
const BODY = ['hips', 'chest', 'bend', 'side', 'slide', 'rise', 'heel'] as const;
const key = (t: number, arm: [number, number, number], ext: number, club: [number, number, number], turn: [number, number], tilt: [number, number], feet: [number, number, number]): Key => {
  const l = Math.hypot(...arm);
  return { t, ax: arm[0] / l, ay: arm[1] / l, az: arm[2] / l, ext, swing: club[0], plane: club[1], roll: club[2], hips: turn[0], chest: turn[1], bend: tilt[0], side: tilt[1], slide: feet[0], rise: feet[1], heel: feet[2] };
};

/*
 * The positions coaches check in a tour swing. The lead arm stays straight until after the ball, the shaft swings round
 * one plane that flattens a little coming down, the hips lead the chest, and the chest tilts away from the target through
 * the ball. Backswing keys run 0 to 1 by length. The rest are seconds from the top, with impact at DOWN.
 * The arm at address and at impact is worked out for each club, since the ball decides where the hands go.
 */
const DOWN = 0.29, FINISH = 1.2;
//                 lead arm                    straight  swing plane roll   hips chest   bend side   slide rise heel
const BACK: Key[] = [
  key(0, [0, -1, 0.1], 0.996, [0, 0, 0], [0, 0], [34, -7], [0, 0, 0]),
  key(0.17, [-0.2, -0.96, 0.1], 0.997, [-36, 0, 6], [-6, -22], [34, -6], [-0.008, 0, 0]),
  key(0.36, [-0.58, -0.76, -0.22], 0.998, [-88, 0, 26], [-15, -43], [34, -3], [-0.016, 0, 0]),
  key(0.53, [-0.76, -0.36, -0.48], 0.998, [-140, 0, 44], [-26, -66], [34, 0], [-0.018, 0, 0]),
  key(0.7, [-0.82, 0.12, -0.56], 0.998, [-192, 0, 56], [-37, -90], [34, 3], [-0.018, 0, 0]),
  key(1, [-0.24, 0.46, -0.85], 0.996, [-270, -3, 48], [-48, -114], [33, 6], [-0.006, 0.004, 0]),
];
const THROUGH: Key[] = [
  { ...BACK[BACK.length - 1], t: 0 },
  key(0.1, [-0.74, 0.16, -0.6], 0.998, [-232, -6, 48], [-16, -86], [35, 1], [0.045, -0.014, 0]),
  key(0.17, [-0.9, -0.34, -0.2], 0.998, [-178, -8, 50], [14, -46], [37, -8], [0.075, -0.01, 0.06]),
  key(0.232, [-0.46, -0.88, 0.1], 0.998, [-98, 0, 42], [36, -8], [36, -13], [0.09, -0.004, 0.2]),
  key(DOWN, [0, -1, 0.2], 0.998, [-7, 6, 0], [50, 24], [35, -11], [0.105, 0, 0.36]),
  key(0.34, [0.42, -0.86, 0.22], 0.998, [76, 3, -50], [66, 58], [31, -21], [0.12, 0.02, 0.52]),
  key(0.43, [0.92, -0.06, 0.04], 0.99, [158, -4, -88], [82, 94], [20, -20], [0.13, 0.036, 0.76]),
  key(0.56, [0.74, 0.44, -0.26], 0.8, [222, -4, -92], [91, 110], [8, -12], [0.14, 0.034, 0.94]),
  key(0.74, [0.46, 0.7, -0.24], 0.6, [276, -14, -90], [96, 120], [0, -7], [0.146, 0.034, 1]),
  key(0.98, [0.4, 0.72, -0.16], 0.52, [300, -26, -90], [98, 124], [-3, -5], [0.146, 0.034, 1]),
  key(FINISH, [0.4, 0.72, -0.16], 0.52, [302, -26, -90], [98, 125], [-3, -5], [0.146, 0.034, 1]),
];
/** After holding the finish: the club comes back over the shoulder, then down in front while the golfer watches the ball. */
const OVER: Key = key(0, [0.62, 0.42, -0.62], 0.76, [205, -4, -90], [90, 98], [4, -4], [0.13, 0.034, 0.8]);
const WATCH: Key = key(0, [0.5, -0.6, -0.5], 0.8, [150, 0, -85], [78, 80], [4, 0], [0.1, 0.034, 0.5]);
const HOLD = 0.4, LOWER = 1.0;

/** Smooth curve through keys that are not evenly spaced in time. */
function curve(keys: Key[], t: number, f: keyof Moment): number {
  let i = 0; while (i < keys.length - 2 && t > keys[i + 1].t) i++;
  const k1 = keys[i], k2 = keys[i + 1], h = k2.t - k1.t, u = Math.min(1, Math.max(0, (t - k1.t) / h)), a = k1[f], b = k2[f];
  const slope = (j: number) => { if (j === 0 || j === keys.length - 1) return 0; const p = keys[j - 1], q = keys[j], r = keys[j + 1], d0 = (q[f] - p[f]) / (q.t - p.t), d1 = (r[f] - q[f]) / (r.t - q.t), w = (q.t - p.t) / (r.t - p.t); return d0 * (1 - w) + d1 * w; };
  const u2 = u * u, u3 = u2 * u; if (!(h > 0)) return a;
  return (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * h * slope(i) + (3 * u2 - 2 * u3) * b + (u3 - u2) * h * slope(i + 1);
}
const at = (keys: Key[], t: number): Moment => { const m = {} as Moment; for (const f of FIELDS) m[f] = curve(keys, t, f); return m; };
const mix = (a: Moment, b: Moment, k: number): Moment => { const m = {} as Moment; for (const f of FIELDS) m[f] = a[f] + (b[f] - a[f]) * k; return m; };

/** How a club is stood up to: fixed for the whole swing. */
export interface Setup {
  spec: ClubSpec; putt: boolean;
  /** The ball, on the ground, in the golfer's space. */
  ball: Vector3;
  butt: Vector3; shaft: Vector3; bend: number; stance: number; crouch: number;
  /** The key positions, with the arm and posture at address and impact fitted to this club. */
  back: Key[]; through: Key[];
  /** Swing time against position along the path, so the clubhead gathers speed smoothly into the ball. */
  pace: Float32Array;
}

const RAD = Math.PI / 180;

export class Strokes {
  /** Where the hands hold, measured down from the butt: the lead little finger sits just below it and the trail ring finger meets the lead index. */
  private readonly lead: number; private readonly trail: number;
  constructor(private readonly rig: Rig) {
    this.lead = 0.026 - rig.fingerAt(0, 3); this.trail = this.lead + rig.fingerAt(0, 0) + 0.021 - rig.fingerAt(1, 2);
  }

  setup(spec: ClubSpec): Setup {
    const putt = spec.kind === 'putter', lie = spec.lie * RAD;
    const shaft = new Vector3(0, -Math.sin(lie), Math.cos(lie)), offset = faceOffset(spec);
    const turn = this.clubTurn(shaft, new Vector3(1, 0, 0)), face = offset.applyQuaternion(turn);
    // Longer clubs stand the player further from the ball and a little taller.
    const butt = new Vector3({ putter: 0, driver: 0.075, wood: 0.07, hybrid: 0.065, iron: 0.055, wedge: 0.03 }[spec.kind], 0.018 - face.y, putt ? 0.27 : 0.335 + (spec.length - 0.92) * 0.25);
    const ball = new Vector3(butt.x + face.x + 0.02, 0, butt.z + face.z);
    const s: Setup = { back: BACK, through: THROUGH, pace: new Float32Array(0), spec, putt, ball, butt, shaft, bend: putt ? 43 : 36 - (spec.length - 0.9) * 14, stance: putt ? 0.15 : spec.kind === 'wedge' ? 0.17 : spec.kind === 'driver' ? 0.26 : 0.205, crouch: putt ? 0.05 : 0.02 };
    if (!putt) this.tune(s);
    return s;
  }
  private tune(s: Setup): void {
    const pose = new Pose(), club: ClubPose = { at: new Vector3(), turn: new Quaternion() }, head = faceOffset(s.spec), wood = s.spec.kind === 'driver';
    // The ball fixes the club at address and impact, so the body bends until the lead arm just reaches the grip.
    const fit = (k: Key, face: Vector3): Key => {
      const turn = this.clubTurn(this.shaft(s, k), this.face(s, k)), hand = face.clone().sub(head.clone().applyQuaternion(turn)).addScaledVector(this.shaft(s, k), this.lead);
      const down = this.shaft(s, k), wrist = this.gripOne(0, hand, down, this.face(s, k)).at, gap = (b: number) => { this.body(pose, s, { ...k, bend: k.bend + b, rise: k.rise - b * 0.003 }); return wrist.distanceTo(this.rig.shoulder(pose, 0, wrist)) - k.ext * this.rig.armLength; };
      let lo = -16, hi = 22; for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (gap(mid) > 0) lo = mid; else hi = mid; }
      const bend = k.bend + lo, rise = k.rise - lo * 0.003; this.body(pose, s, { ...k, bend, rise });
      const arm = wrist.clone().sub(this.rig.shoulder(pose, 0, wrist)), ext = arm.length() / this.rig.armLength; arm.normalize();
      return { ...k, bend, rise, ax: arm.x, ay: arm.y, az: arm.z, ext };
    };
    const clear = new Vector3(-0.021, 0.02, 0).add(s.ball);
    // Stand where the arms can hang, with the trail shoulder dropped just far enough for that hand to reach.
    let stand = BACK[0];
    const short = (k: Key) => { this.body(pose, s, k); const down = this.shaft(s, k), face = this.face(s, k), wrist = this.rig.reachOut(pose, 0, new Vector3(k.ax, k.ay, k.az), k.ext); this.grip(pose, club, wrist.sub(this.gripOne(0, new Vector3(), down, face).at), down, face); return pose.hands[1].at.distanceTo(this.rig.shoulder(pose, 1, pose.hands[1].at)) > this.rig.armLength * 0.985; };
    for (let n = 0; n < 40; n++) { const k = fit(stand, s.ball.clone().add(new Vector3(-0.02, 0.018, 0))), move = (0.1 - k.az) * k.ext * this.rig.armLength; s.ball.z += move; s.butt.z += move; clear.z += move; if (n > 4 && short(k)) stand = { ...stand, side: stand.side - 0.8 }; }
    s.back = [fit(stand, s.ball.clone().add(new Vector3(-0.02, 0.018, 0))), ...BACK.slice(1)];
    s.through = THROUGH.map((k) => (k.t === DOWN ? fit({ ...k, swing: wood ? 1 : k.swing }, clear) : k));
    const face = (t: number) => { this.build(pose, club, s, at(s.through, t), t); return head.clone().applyQuaternion(club.turn).add(club.at); };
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

  /** Shaft direction, butt to head. */
  private shaft(s: Setup, m: Moment): Vector3 {
    const p = (s.spec.lie + m.plane) * RAD, a = m.swing * RAD; return new Vector3(Math.sin(a), -Math.sin(p) * Math.cos(a), Math.cos(p) * Math.cos(a));
  }
  private face(s: Setup, m: Moment): Vector3 {
    const p = (s.spec.lie + m.plane) * RAD, a = m.swing * RAD, r = m.roll * RAD, c = Math.cos(r), n = Math.sin(r);
    return new Vector3(Math.cos(a) * c, Math.sin(p) * Math.sin(a) * c + Math.cos(p) * n, -Math.cos(p) * Math.sin(a) * c + Math.sin(p) * n);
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
    if (s.putt) this.rock(pose, club, s, -length); else this.build(pose, club, s, at(s.back, Math.min(1, length)), 0);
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
      // Short swings join the same path to the ball from where the club already is.
      const from = at(s.back, l); let join = 0; if (l < 0.99) while (join < DOWN * 0.8 && curve(s.through, join, 'swing') < from.swing) join += 0.004;
      const u = time / DOWN, k = Math.min(1, u / 0.8); m = mix(from, at(s.through, join + (DOWN - join) * u), l < 0.99 ? k * k * (3 - 2 * k) : 1);
    } else {
      // The harder the swing, the further round it finishes.
      const end = DOWN + (FINISH - DOWN) * (l > 0.85 ? 1 : 0.06 + 0.32 * l * l + 0.1 * l), span = end - DOWN, u = Math.min(1, (time - DOWN) / (FINISH - DOWN)), ease = l > 0.85 ? u : 1 - (1 - u) ** (1 + 1.6 * (FINISH - DOWN) * l / Math.max(0.2, span));
      m = at(s.through, DOWN + ease * span);
    }
    // A short swing is mostly arms and chest: the head stays level and the hips only follow.
    const meet = new Vector3(), calm = Math.min(1, Math.max(0, (0.92 - l) / 0.35));
    if (calm > 0) {
      const top = at(s.back, l), hit: Body = { hips: 10 + 22 * l, chest: 9 + 6 * l, bend: 35, side: -12, slide: 0.05 * l, rise: 0, heel: 0.2 * l };
      const end: Body = { hips: 14 + 66 * l, chest: 18 + 80 * l, bend: 33 - 17 * l, side: -5, slide: 0.02 + 0.1 * l, rise: 0.025 * l, heel: 0.95 * l * l };
      const late = after > DOWN, u = late ? 1 - (1 - Math.min(1, (after - DOWN) / 0.55)) ** 2 : (after / DOWN) ** 1.6, a = late ? hit : top, b = late ? end : hit;
      for (const f of BODY) m[f] += (a[f] + (b[f] - a[f]) * u - m[f]) * calm;
      // The arm was fitted to a full swing's impact, so the hands make up the difference in where the shoulder is.
      const full = s.through.find((k) => k.t === DOWN)!, there = { ...full }; for (const f of BODY) there[f] += (hit[f] - full[f]) * calm;
      this.body(pose, s, full); meet.copy(this.rig.shoulder(pose, 0)); this.body(pose, s, there); meet.sub(this.rig.shoulder(pose, 0)).multiplyScalar(Math.exp(-(((after - DOWN) / 0.09) ** 2)));
    }
    const idle = (after - FINISH - HOLD) / LOWER;
    if (idle > 0) {
      const ease = (u: number) => { u = Math.min(1, Math.max(0, u)); return u * u * u * (u * (6 * u - 15) + 10); };
      if (l > 0.6) m = mix(m, OVER, ease(idle / 0.65));
      const still = { ...WATCH }; if (l < 0.6) for (const f of BODY) still[f] = m[f];
      m = mix(m, still, ease((idle - (l > 0.6 ? 0.35 : 0)) / 0.65));
    }
    this.build(pose, club, s, m, time, 1 - Math.min(1, Math.max(0, idle)), meet);
  }

  private body(pose: Pose, s: Setup, m: Body): void {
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

  private build(pose: Pose, club: ClubPose, s: Setup, m: Moment, time: number, wrapped = 1, meet?: Vector3): void {
    this.body(pose, s, m);
    const down = this.shaft(s, m), face = this.face(s, m); club.turn.copy(this.clubTurn(down, face));
    const wrist = this.rig.reachOut(pose, 0, new Vector3(m.ax, m.ay, m.az), m.ext);
    const lead = wrist.sub(this.gripOne(0, new Vector3(), down, face).at); if (meet) lead.add(meet);
    // Through the ball it is the trail arm that stays long, so the lead arm folds to keep both hands on the club.
    for (let n = 0; n < 4; n++) {
      this.grip(pose, club, lead, down, face);
      const line = pose.hands[1].at.clone().sub(this.rig.shoulder(pose, 1, pose.hands[1].at)), over = line.length() - this.rig.armLength * 1.0; if (over <= 0) break;
      lead.addScaledVector(line.normalize(), -over * 1.05);
    }
    this.grip(pose, club, lead, down, face, Math.min(1, Math.max(0, -m.swing / 200)));
    const look = time > DOWN ? Math.min(1, (time - DOWN - 0.06) / 0.34) : 0, k = Math.max(0, look);
    const down0 = trunk(0.82, m.chest * RAD * 0.12, -0.1), away = trunk(0.02, 88 * RAD, -0.05);
    pose.head.copy(down0.slerp(away, k * k * (3 - 2 * k)));
    // Finishing, the lead elbow folds out level with the shoulder and the trail elbow points down the hole.
    if (time > DOWN) { const w = Math.min(1, Math.max(0, (time - DOWN - 0.1) / 0.3)), e = w * w * (3 - 2 * w) * wrapped; pose.hands[0].elbow.lerp(new Vector3(0.1, -0.45, -0.85), e); pose.hands[1].elbow.lerp(new Vector3(0.8, -0.55, 0.3), e); }
    this.rig.settleElbow(pose, 0); this.rig.settleElbow(pose, 1);
  }
  /** One hand on the shaft. The backs of the hands look at the target and away from it, with the lead hand turned a little on top. */
  private gripOne(i: number, at: Vector3, down: Vector3, face: Vector3, out: HandPose = this.spare): HandPose {
    const side = new Vector3().crossVectors(down, face).normalize();
    this.rig.hold(i, out, at, down, i ? face.clone().addScaledVector(side, -0.2) : face.clone().negate().addScaledVector(side, -0.55)); return out;
  }
  private readonly spare: HandPose = new Pose().hands[0];
  private grip(pose: Pose, club: ClubPose, lead: Vector3, down: Vector3, face: Vector3, loaded = 0): void {
    this.gripOne(0, lead, down, face, pose.hands[0]); this.gripOne(1, lead.clone().addScaledVector(down, this.trail - this.lead), down, face, pose.hands[1]);
    pose.hands[0].elbow.set(0.4, -0.8, -0.4); pose.hands[1].elbow.set(0.4 - loaded * 0.9, -0.8, -0.7 + loaded * 0.4);
    club.at.copy(lead).addScaledVector(down, -this.lead);
  }

  /** Putting: shoulders, arms and putter swing as one piece, and nothing else moves. */
  private rock(pose: Pose, club: ClubPose, s: Setup, swing: number): void {
    const still: Body = { hips: 0, chest: 0, bend: 34, side: -3, slide: 0, rise: 0, heel: 0 };
    this.body(pose, s, still);
    const angle = swing * 0.42, bend = s.bend * RAD, axis = new Vector3(0, -Math.sin(bend * 0.45), Math.cos(bend * 0.45)), pivot = this.rig.shoulder(pose, 0).add(this.rig.shoulder(pose, 1)).multiplyScalar(0.5), q = about(axis, angle);
    const lead = s.butt.clone().addScaledVector(s.shaft, this.lead).sub(pivot).applyQuaternion(q).add(pivot), down = s.shaft.clone().applyQuaternion(q), face = X.clone().applyQuaternion(q);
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
