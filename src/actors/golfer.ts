import { Group, Matrix4, Quaternion, Vector3, type Object3D } from 'three';
import { Body, type GolferAssets, type Wear } from './body';
import { aimEyes } from './portrait';
import { SEAT } from './cart';
import { buildClub, clubSpec } from './clubs';
import { Footing } from './footing';
import { Gait, type Stride } from './gait';
import { STANDING, Steps, roll, shuffle } from './steps';
import { Ragdoll, type Obstacles } from './ragdoll';
import { Pose, Rig, X, Y, about, reflect, trunk } from './rig';
import type { Look } from '../people/look';
import { BALL_RADIUS } from '../physics/types';
import { Finesse, alignment, shortImpact, type Short, type ShortSetup } from './finesse';
import { Strokes, impactAt, type ClubPose, type Setup } from './strokes';
export type { Short } from './finesse';

const MIRROR = new Matrix4().makeScale(-1, 1, 1);
/** Metres from the hands to the sole, and the shaft's angle, for a wood used to putt. */
const CHOKED_REACH = 0.93, CHOKED_LIE = 66;
export interface Ground { height(x: number, z: number): number }

/** How much further out a wider golfer's arms hang when walking, in radians. */
const girth = (wear?: Wear | Look) => (wear && 'name' in wear ? 0.09 * wear.belly + 0.075 * Math.max(0, wear.broad ?? 0) : 0);

/** The player's character. Callers say what it is doing each frame; it blends from whatever it did before. */
export class Golfer {
  /** Holds the body and the club. Its own space is the golfer's: +z ahead, +x to the left. */
  readonly group = new Group();
  readonly gait: Gait;
  private readonly body: Body;
  private readonly rig: Rig;
  private readonly strokes: Strokes;
  private readonly finesse: Finesse;
  private readonly want = new Pose();
  private readonly shown = new Pose();
  private readonly from = new Pose();
  private readonly club: ClubPose = { at: new Vector3(), turn: new Quaternion() };
  private readonly clubFrom: ClubPose = { at: new Vector3(), turn: new Quaternion() };
  private readonly clubs = new Map<string, Object3D>();
  private readonly setups = new Map<string, Setup>();
  private readonly shorts = new Map<string, ShortSetup>();
  private held = '';
  private doing = '';
  private blend = 1; private blendTime = 0.3;
  private time = 0;
  private readonly footing = new Footing(); private readonly steps = new Steps();
  /** Whether the pose blended from stood on the ground, so that its feet step across; `walking` when the walk places them itself. */
  private stood = false; private walking = false; private pace = 0;
  private readonly place = new Matrix4();
  private readonly before = new Matrix4();

  /** Swings from the other side of the ball. The whole golfer is drawn in a mirror, so everything here is worked out right-handed. */
  left = false;
  /** Height against the figure's own, for the player. Others are scaled by whoever makes them. */
  private tall = 1;
  private who: Look | null = null;
  private flipped = false;

  /** Turns the player's own golfer into somebody. False when it already is them. */
  become(look: Look): boolean {
    if (this.who === look) return false;
    this.who = look; this.body.dress(look); this.rig.girth = girth(look); this.shorts.clear(); this.left = !!look.left; this.tall = look.tall; this.group.scale.set(this.left ? -look.tall : look.tall, look.tall, look.tall); this.flipped = this.left; this.cut();
    return true;
  }

  /** `like` is another golfer to share the body's shapes with, and `wear` what this one has on, or who it is. */
  constructor(assets: GolferAssets, private readonly ground: Ground, like?: Golfer, wear?: Wear | Look) {
    this.left = !!(wear && 'name' in wear && wear.left);
    this.body = new Body(assets, like?.body, wear); this.rig = new Rig(this.body); this.strokes = new Strokes(this.rig); this.finesse = new Finesse(this.rig); this.gait = new Gait(this.rig); this.rig.girth = girth(wear);
    this.body.meshes.forEach((m) => { m.castShadow = !['eyes', 'brows', 'lashes'].includes(m.name); m.receiveShadow = true; });
    this.group.add(this.body.group, this.footing);
  }

  /** Builds a club ahead of time so that swapping never stutters. */
  setup(id: string, loft: number): Setup {
    let s = this.setups.get(id);
    if (!s) {
      // `dr~` is a driver held to putt with: stood up more, and gripped down the shaft to a putter's reach.
      const putting = id.endsWith('~'), own = clubSpec(putting ? id.slice(0, -1) : id, loft), full = putting ? { ...own, lie: CHOKED_LIE } : own;
      const spec = putting ? { ...full, length: CHOKED_REACH, putting } : full; s = this.strokes.setup(spec); this.setups.set(id, s);
      let c = buildClub(full); if (putting) { c.position.y = full.length - spec.length; c = new Group().add(c); }
      c.visible = false; this.clubs.set(id, c); this.group.add(c);
    }
    return s;
  }
  private short(id: string, loft: number, s: Short): ShortSetup {
    const { spec } = this.setup(id, loft), at = { ...s, ball: Math.round(s.ball * 4) / 4, hands: Math.round(s.hands * 4) / 4 }, key = [id, at.kind, at.ball, at.hands].join();
    let made = this.shorts.get(key); if (!made) { if (this.shorts.size > 60) this.shorts.clear(); this.shorts.set(key, made = this.finesse.setup(spec, at)); } return made;
  }
  private show(id: string): void { this.held = id; this.clubs.forEach((c, k) => { c.visible = k === id; }); }

  /** Skips the blend into the next pose, for camera cuts. */
  cut(): void { this.doing = ''; this.blend = 1; this.cutting = true; }
  private cutting = true;

  /** Height of the floor indoors, or null out on the course. */
  floor: number | null = null;
  private height(x: number, z: number): number { return this.floor ?? this.ground.height(x, z); }

  /** Starts a new activity: remembers the current pose, rewritten for the new place, and eases out of it. */
  private begin(what: string, seconds: number, x: number, y: number, z: number, turn: Quaternion, flip = this.left): void {
    // Others have their height set on the group from outside; its size is kept and only the side chosen here.
    const size = this.who ? this.tall : Math.abs(this.group.scale.y);
    this.before.copy(this.place); this.place.compose(new Vector3(x, y, z), turn, new Vector3(flip ? -size : size, size, size));
    const was = this.flipped; this.flipped = flip; this.group.scale.set(flip ? -size : size, size, size);
    if (what !== this.doing) {
      if (this.cutting) { this.blend = 1; this.cutting = false; } else {
        const m = this.place.clone().invert().multiply(this.before);
        this.from.copy(this.shown); this.clubFrom.at.copy(this.clubNow.at); this.clubFrom.turn.copy(this.clubNow.turn);
        // Going between mirrored and not, the old pose changes hands first, and what is left between the two places is a plain turn.
        if (was !== flip) { this.from.mirror(); this.clubFrom.at.x *= -1; reflect(this.clubFrom.turn); m.multiply(MIRROR); }
        this.from.within(m); this.clubFrom.at.applyMatrix4(m); this.clubFrom.turn.premultiply(new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(m)));
        this.blend = 0; this.blendTime = seconds; this.stood = /^(play|move)/.test(this.doing);
        if (what === 'move' && this.stood) {
          // The foot behind, or the one already on its toe, takes the first step.
          this.steps.stand(this.from, this.place, this.rig.ankle); const [l, r] = this.from.feet; this.gait.lead(l.at.z - l.at.y < r.at.z - r.at.y ? 0 : 1);
        }
      }
      if (what !== 'move') this.steps.lift(); this.walking = what === 'move';
      this.doing = what;
    }
    this.group.position.set(x, y, z); this.group.quaternion.copy(turn);
  }
  /** Changes any pose before it is shown: an arm raised at the wheel, a shaken head. */
  gesture: ((pose: Pose, rig: Rig) => void) | null = null;
  /** Darkens the whole golfer, from 0 as dressed to 1 for black with soot. */
  soot(k: number): void { this.body.soot(k); }
  /** Draws the golfer in less detail, for one seen from a long way off. */
  far(yes: boolean): void { this.body.far(yes); }
  /** Degrees the club in hand is turned open about its shaft. */
  private face = 0;
  private readonly clubNow: ClubPose = { at: new Vector3(), turn: new Quaternion() };
  private finish(dt: number, arc = 0, gaze: { x: number; y: number; z: number } | null = null): void {
    this.time += dt; this.gesture?.(this.want, this.rig);
    this.blend = Math.min(1, this.blend + dt / this.blendTime);
    const k = this.blend * this.blend * (3 - 2 * this.blend);
    if (this.blend < 1) {
      this.shown.copy(this.from).blend(this.want, k);
      if (this.stood) { if (this.walking) this.shown.feet.forEach((f, i) => roll(f, this.want.feet[i], this.rig.ankle)); else shuffle(this.shown, this.from, this.want, this.blend); }
      if (arc) { const up = Math.sin(Math.PI * this.blend); this.shown.hip.y += up * arc * 0.25; this.shown.feet[0].at.y += up * arc; this.shown.feet[1].at.y += Math.sin(Math.PI * Math.min(1, this.blend * 1.3)) * arc; }
      this.clubNow.at.copy(this.clubFrom.at).lerp(this.club.at, k); this.clubNow.turn.copy(this.clubFrom.turn).slerp(this.club.turn, k);
      // A wrist follows an arc around the moving grip. A straight world-space
      // blend cuts through the shaft when changing clubs or opening a stance.
      // Work in club space so even a change of choke or putting grip blends.
      if (this.from.hands[0].joined === 1 && this.want.hands[0].joined === 1) {
        const a = this.clubFrom.turn.clone().invert(), b = this.club.turn.clone().invert();
        for (const i of [0, 1]) {
          const from = this.from.hands[i], to = this.want.hands[i], h = this.shown.hands[i];
          const offset = to.at.clone().sub(this.club.at).applyQuaternion(b);
          h.at.copy(from.at).sub(this.clubFrom.at).applyQuaternion(a).lerp(offset, k)
            .applyQuaternion(this.clubNow.turn).add(this.clubNow.at);
          h.turn.multiplyQuaternions(a, from.turn).slerp(to.turn.clone().premultiply(b), k).premultiply(this.clubNow.turn);
        }
      }
    } else { this.shown.copy(this.want); this.clubNow.at.copy(this.club.at); this.clubNow.turn.copy(this.club.turn); }
    this.rig.apply(this.shown); this.footing.place(this.group, this.shown.feet, (x, z) => this.ground.height(x, z));
    aimEyes(this.body, this.time, gaze);
    const c = this.clubs.get(this.held); if (c) { c.position.copy(this.clubNow.at); c.quaternion.copy(this.clubNow.turn); if (this.face) c.quaternion.multiply(about(Y, (this.face * Math.PI) / 180)); }
  }

  /** Stands on the ground at a spot. `yaw` turns the golfer to face (sin yaw, cos yaw). */
  move(dt: number, x: number, z: number, yaw: number, s: Omit<Stride, 'ground'>, club: string | null): void {
    const y = this.height(x, z), sin = Math.sin(yaw), cos = Math.cos(yaw), side = this.left ? -1 : 1;
    this.face = 0; this.begin('move', this.doing === 'rise' ? 0.8 : 0.45, x, y, z, about(Y, yaw));
    // Setting off again after a stop, the foot behind goes first.
    if (this.pace < STANDING && s.speed >= STANDING && this.blend >= 1) { const [l, r] = this.shown.feet; this.gait.start(l.at.z <= r.at.z ? 0 : 1); }
    this.pace = s.speed; this.gait.advance(dt, s.speed, this.steps.busy && this.blend < 1);
    this.gait.pose(this.want, { ...s, bank: s.bank * side, ground: (a, b) => Math.max(-0.35, Math.min(0.35, this.height(x + a * side * cos + b * sin, z - a * side * sin + b * cos) - y)) });
    this.steps.hold(dt, this.want, this.place, this.gait.base, this.gait.air, this.gait.up, s.speed, this.rig.legLength);
    if (club) { this.show(club); this.carry(); } else this.show('');
    this.finish(dt);
  }
  /**
   * Swings the club in hand flat across whatever is in front, on the move or standing: back over the right shoulder, then round to the left.
   * `t` is seconds since it began. It gets there after `CLOUT`.
   */
  swipe(dt: number, x: number, z: number, yaw: number, s: Omit<Stride, 'ground'>, id: string, t: number): void {
    const y = this.ground.height(x, z), sin = Math.sin(yaw), cos = Math.cos(yaw), side = this.left ? -1 : 1, p = this.want, ease = (a: number, b: number) => { const k = Math.max(0, Math.min(1, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
    this.face = 0; this.begin('swipe', 0.2, x, y, z, about(Y, yaw)); this.gait.advance(dt, s.speed);
    this.gait.pose(p, { ...s, bank: s.bank * side, ground: (a, b) => Math.max(-0.35, Math.min(0.35, this.ground.height(x + a * side * cos + b * sin, z - a * side * sin + b * cos) - y)) });
    // Slowly back, fast through, and the arms give out at the end. The shaft trails the hands until the hit.
    const back = ease(0, 0.24), through = Math.max(0, Math.min(1, (t - 0.25) / 0.3)) ** 1.35, hands = -1.5 * back + 2.9 * through, shaft = -2.35 * back + 4.1 * through ** 1.25, high = 1.32 - 0.24 * Math.sin(Math.PI * Math.min(1, through * 1.1)) + 0.05 * through;
    p.pelvis.copy(trunk(0.1, hands * 0.32)); p.chest.copy(trunk(0.16, hands * 0.62)); p.head.slerp(trunk(0.08, hands * 0.12), 0.9); p.hip.y -= 0.05 * back; p.hip.z += 0.05 * through;
    this.show(id); const reach = 0.33 + 0.12 * Math.sin(Math.PI * through), tilt = 0.75 * back * (1 - through) + 0.3 * Math.max(0, through - 0.7) - 0.08;
    this.club.at.set(Math.sin(hands) * reach, high, Math.cos(hands) * reach + 0.06); this.club.turn.copy(about(Y, shaft)).multiply(about(X, -Math.PI / 2 - tilt));
    const lead = p.hands[0], trail = p.hands[1]; for (const i of [0, 1]) p.hands[i].elbow.set(i ? -0.5 : 0.5, -0.8, -0.3).applyQuaternion(p.chest); lead.collar.set(0, 0, 0); trail.collar.set(0, 0, 0);
    this.rig.give(p, this.club.at, () => { this.rig.join(0, lead, this.club.at, this.club.turn); this.rig.join(1, trail, this.club.at, this.club.turn); });
    this.finish(dt);
  }
  /** Carries the club at its balance point, head forward and low. */
  private carry(): void {
    const h = this.want.hands[1], g = this.rig.held(1, h); h.curl = 1;
    const length = this.setups.get(this.held)?.spec.length ?? 1, down = g.down, q = new Quaternion().setFromUnitVectors(new Vector3(0, -1, 0), down);
    this.club.turn.copy(q); this.club.at.copy(g.at).addScaledVector(down, -length * 0.42);
  }

  /** Where the golfer stands to play a ball, in the world. `aim` is the heading in degrees, 0 along -z. */
  stance(id: string, loft: number, ball: { x: number; y: number; z: number }, aim: number, short?: Short): { x: number; z: number; yaw: number } {
    // A left-hander stands across the ball from a right-hander, and lines up to the other side for an open face.
    const side = this.left ? -1 : 1, yaw = (side * Math.PI) / 2 - ((aim - side * (short ? alignment(short.face) : 0)) * Math.PI) / 180, b = (short ? this.short(id, loft, short) : this.setup(id, loft)).ball;
    const size = this.who ? this.tall : Math.abs(this.group.scale.y), bx = b.x * side * size, bz = b.z * size;
    return { x: ball.x - (bx * Math.cos(yaw) + bz * Math.sin(yaw)), z: ball.z - (-bx * Math.sin(yaw) + bz * Math.cos(yaw)), yaw };
  }

  /**
   * Stands over a shot or plays it. `time` is seconds since the club started back, or null while waiting at address;
   * `length` is how far back it goes. `look` turns the head to the target while planning.
   */
  play(dt: number, id: string, loft: number, ball: { x: number; y: number; z: number }, aim: number, length: number, time: number | null, look: number, short?: Short): void {
    const at = this.stance(id, loft, ball, aim, short), sin = Math.sin(at.yaw), cos = Math.cos(at.yaw);
    const ground = ball.y - BALL_RADIUS;
    this.face = short ? short.face : 0;
    this.begin(`play ${id} ${short ? `${short.kind} ${Math.round(short.ball * 4)} ${Math.round(short.hands * 4)}` : ''}`, 0.5, at.x, ground, at.z, about(Y, at.yaw)); this.show(id);
    if (short) this.finesse.pose(this.want, this.club, this.short(id, loft, short), length, time ?? 0); else this.strokes.pose(this.want, this.club, this.setup(id, loft), length, time ?? 0);
    const w = this.want;
    // Exhale into the takeaway. Decay keeps the head continuous even if the
    // player strikes immediately after looking down the fairway.
    const still = Math.max(0, 1 - (time ?? 0) / 0.25);
    if (still > 0) {
      const settle = still * still * (3 - 2 * still);
      w.hip.x += Math.sin(this.time * 1.35) * 0.003 * settle;
      w.chest.multiply(trunk(-Math.sin(this.time * 1.65) * 0.005 * settle, 0));
      this.looking += ((time === null ? look : 0) - this.looking) * -Math.expm1(-7 * dt);
      w.head.slerp(trunk(0.42, 1.05, 0.1), this.looking * settle);
    } else this.looking = 0;
    // Feet follow the slope; the ball decides where the club goes.
    let sum = 0;
    const sx = this.group.scale.x, sz = this.group.scale.z;
    for (const f of w.feet) { const d = Math.max(-0.3, Math.min(0.3, this.ground.height(at.x + f.at.x * sx * cos + f.at.z * sz * sin, at.z - f.at.x * sx * sin + f.at.z * sz * cos) - ground)); f.at.y += d / sz; sum += d / sz / 2; }
    w.hip.y += Math.min(0.02, sum) * 0.5;
    const watchBall = this.looking < 0.3 && (time === null || time < Golfer.impact(id === 'pt' || id.endsWith('~'), length, short) + 0.1);
    this.finish(dt, 0, watchBall ? ball : null);
  }
  private looking = 0;
  /** Seconds from the start of the swing to the ball. */
  static impact(putt: boolean, length: number, short?: Short): number { return short ? shortImpact(short.kind) : impactAt(putt, length); }

  /** Sits at the wheel. `frame` is the cart body's place in the world. */
  drive(dt: number, frame: Matrix4, steer: number, lean: number, speed: number): void {
    const at = new Vector3(), q = new Quaternion(); frame.decompose(at, q, new Vector3());
    this.begin('drive', 0.95, at.x, at.y, at.z, q, false); this.show('');
    const p = this.want, rest = this.body.rest, bump = Math.sin(this.time * 19) * 0.0025 * Math.min(1, speed / 4);
    p.hip.set(SEAT.hip.x + lean * 0.05, SEAT.hip.y + 0.1 + bump, SEAT.hip.z - 0.062);
    p.pelvis.copy(trunk(-0.16, 0, lean * 0.4)); p.chest.copy(trunk(0.05, steer * 0.12, lean)); p.head.copy(trunk(0.04, steer * 0.55, lean * 0.4));
    for (const i of [0, 1]) {
      const side = i ? -1 : 1, f = p.feet[i], tilt = about(new Vector3(1, 0, 0), i ? -0.42 : -0.3);
      f.turn.copy(about(Y, side * 0.16).multiply(tilt)); f.at.set(SEAT.feet.x + side * 0.1, SEAT.feet.y + rest['foot.L'].head.y - 0.02, SEAT.feet.z - 0.09 + (i ? 0.02 : -0.05)); f.toe = 0; f.knee.set(side * 0.22, 1, 0.4);
      // Hands ride round with the wheel.
      const wheel = about(new Vector3(1, 0, 0), SEAT.tilt).multiply(about(Y, Math.PI)), a = (i ? 0.25 : Math.PI - 0.25) - steer * 2.6 * 0.75, rim = new Vector3(Math.cos(a), Math.sin(a), 0).multiplyScalar(0.165).applyQuaternion(wheel).add(SEAT.wheel);
      const round = new Vector3(-Math.sin(a), Math.cos(a), 0).multiplyScalar(i ? 1 : -1).applyQuaternion(wheel), palm = new Vector3(-side * 0.75, -0.1, 0.65);
      this.rig.hold(i, p.hands[i], rim, round, palm, 0.35); p.hands[i].curl = 0.92; p.hands[i].elbow.set(side * 0.6, -0.8, -0.2);
    }
    this.finish(dt, 0.16);
  }
  /** Lets go of everything and flies off at `v`, tumbling by `spin`. The caller steps the fall. */
  fling(round: Obstacles, v: Vector3, spin: Vector3): Ragdoll {
    const d = new Ragdoll(this.rig, round), pose = new Pose().copy(this.shown), place = this.place.clone(); if (this.flipped) { pose.mirror(); place.multiply(MIRROR); }
    d.throw(this.rig, pose, place, v, spin); return d;
  }
  /** Shows a body falling or lying where it fell. */
  flop(dt: number, body: Ragdoll): void {
    const h = body.hips, at = new Vector3(h.x, h.y - 0.95, h.z); this.begin('flop', 0.1, at.x, at.y, at.z, new Quaternion(), false); this.show(''); body.pose(this.want, at); this.finish(dt);
  }
  /** Gets up as far as one knee. `move` does the rest. */
  rise(dt: number, x: number, y: number, z: number, yaw: number): void {
    this.begin('rise', 0.95, x, y, z, about(Y, yaw), false); this.show('');
    const p = this.want, up = this.rig.ankle; p.hip.set(0, 0.475, -0.007); p.pelvis.copy(trunk(0.45, 0)); p.chest.copy(trunk(0.7, 0)); p.head.copy(trunk(0.45, 0));
    p.feet[0].at.set(0.11, up, 0.2); p.feet[0].turn.identity(); p.feet[0].toe = 0; p.feet[0].knee.set(0.15, 0.4, 1);
    p.feet[1].at.set(-0.11, up + 0.07, -0.36); p.feet[1].turn.copy(about(X, 0.9)); p.feet[1].toe = 0.9; p.feet[1].knee.set(-0.1, -0.6, 1);
    for (const i of [0, 1]) this.rig.swingArm(p, i, 0.75, 0.12, 0.55);
    this.finish(dt);
  }
  /** The body, for whoever copies its poses, and the club in hand with its place in the golfer's own space. */
  get figure(): { body: Body; held: string; club: Object3D | undefined } { return { body: this.body, held: this.held, club: this.clubs.get(this.held) }; }
  /** Lets go of everything only this golfer had. Shapes and pictures belong to all of them. */
  dispose(): void { this.footing.geometry.dispose(); this.body.dispose(); }
  get busy(): boolean { return this.blend < 1; }
  /** The face and hair, hidden if the camera ends up inside them. */
  set faceless(v: boolean) { for (const m of this.body.headParts) m.visible = !v; }
}
