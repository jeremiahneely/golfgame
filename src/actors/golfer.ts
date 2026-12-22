import { Group, Matrix4, Quaternion, Vector3, type Object3D } from 'three';
import { Body, type GolferAssets } from './body';
import { SEAT } from './cart';
import { buildClub, clubSpec } from './clubs';
import { Gait, type Stride } from './gait';
import { Pose, Rig, Y, about, trunk } from './rig';
import { DOWN, PUTT_DOWN, Strokes, type ClubPose, type Setup } from './strokes';

export interface Ground { height(x: number, z: number): number }
const ONE = new Vector3(1, 1, 1);

/** The player's character. Callers say what it is doing each frame; it blends from whatever it did before. */
export class Golfer {
  /** Holds the body and the club. Its own space is the golfer's: +z ahead, +x to the left. */
  readonly group = new Group();
  readonly gait: Gait;
  private readonly body: Body;
  private readonly rig: Rig;
  private readonly strokes: Strokes;
  private readonly want = new Pose();
  private readonly shown = new Pose();
  private readonly from = new Pose();
  private readonly club: ClubPose = { at: new Vector3(), turn: new Quaternion() };
  private readonly clubFrom: ClubPose = { at: new Vector3(), turn: new Quaternion() };
  private readonly clubs = new Map<string, Object3D>();
  private readonly setups = new Map<string, Setup>();
  private held = '';
  private doing = '';
  private blend = 1; private blendTime = 0.3;
  private time = 0;
  private readonly place = new Matrix4();
  private readonly before = new Matrix4();

  constructor(assets: GolferAssets, private readonly ground: Ground) {
    this.body = new Body(assets); this.rig = new Rig(this.body); this.strokes = new Strokes(this.rig); this.gait = new Gait(this.rig);
    this.body.meshes.forEach((m) => { m.castShadow = !['eyes', 'brows', 'lashes'].includes(m.name); m.receiveShadow = true; });
    this.group.add(this.body.group);
  }

  /** Builds a club ahead of time so that swapping never stutters. */
  setup(id: string, loft: number): Setup {
    let s = this.setups.get(id);
    if (!s) {
      const spec = clubSpec(id, loft); s = this.strokes.setup(spec); this.setups.set(id, s);
      const c = buildClub(spec); c.visible = false; this.clubs.set(id, c); this.group.add(c);
    }
    return s;
  }
  private show(id: string): void { this.held = id; this.clubs.forEach((c, k) => { c.visible = k === id; }); }

  /** Skips the blend into the next pose, for camera cuts. */
  cut(): void { this.doing = ''; this.blend = 1; this.cutting = true; }
  private cutting = true;
  /** Blends out of the current pose even though the activity stays the same. */
  ease(): void { this.doing = ''; }

  /** Starts a new activity: remembers the current pose, rewritten for the new place, and eases out of it. */
  private begin(what: string, seconds: number, x: number, y: number, z: number, turn: Quaternion): void {
    this.before.copy(this.place); this.place.compose(new Vector3(x, y, z), turn, ONE);
    if (what !== this.doing) {
      if (this.cutting) { this.blend = 1; this.cutting = false; } else {
        const m = this.place.clone().invert().multiply(this.before);
        this.from.copy(this.shown).within(m); this.clubFrom.at.copy(this.clubNow.at).applyMatrix4(m); this.clubFrom.turn.copy(this.clubNow.turn).premultiply(new Quaternion().setFromRotationMatrix(m));
        this.blend = 0; this.blendTime = seconds;
      }
      this.doing = what;
    }
    this.group.position.set(x, y, z); this.group.quaternion.copy(turn);
  }
  private readonly clubNow: ClubPose = { at: new Vector3(), turn: new Quaternion() };
  private finish(dt: number, arc = 0): void {
    this.time += dt;
    this.blend = Math.min(1, this.blend + dt / this.blendTime);
    const k = this.blend * this.blend * (3 - 2 * this.blend);
    if (this.blend < 1) {
      this.shown.copy(this.from).blend(this.want, k);
      if (arc) { const up = Math.sin(Math.PI * this.blend); this.shown.hip.y += up * arc * 0.25; this.shown.feet[0].at.y += up * arc; this.shown.feet[1].at.y += Math.sin(Math.PI * Math.min(1, this.blend * 1.3)) * arc; }
      this.clubNow.at.copy(this.clubFrom.at).lerp(this.club.at, k); this.clubNow.turn.copy(this.clubFrom.turn).slerp(this.club.turn, k);
    } else { this.shown.copy(this.want); this.clubNow.at.copy(this.club.at); this.clubNow.turn.copy(this.club.turn); }
    this.rig.apply(this.shown);
    const c = this.clubs.get(this.held); if (c) { c.position.copy(this.clubNow.at); c.quaternion.copy(this.clubNow.turn); }
  }

  /** Stands on the ground at a spot. `yaw` turns the golfer to face (sin yaw, cos yaw). */
  move(dt: number, x: number, z: number, yaw: number, s: Omit<Stride, 'ground'>, club: string | null): void {
    const y = this.ground.height(x, z), sin = Math.sin(yaw), cos = Math.cos(yaw);
    this.begin('move', 0.45, x, y, z, about(Y, yaw));
    this.gait.advance(dt, s.speed);
    this.gait.pose(this.want, { ...s, ground: (a, b) => Math.max(-0.35, Math.min(0.35, this.ground.height(x + a * cos + b * sin, z - a * sin + b * cos) - y)) });
    if (club) { this.show(club); this.carry(); } else this.show('');
    this.finish(dt);
  }
  /** Carries the club at its balance point, head forward and low. */
  private carry(): void {
    const h = this.want.hands[1], g = this.rig.held(1, h); h.curl = 1;
    const length = this.setups.get(this.held)?.spec.length ?? 1, down = g.down, q = new Quaternion().setFromUnitVectors(new Vector3(0, -1, 0), down);
    this.club.turn.copy(q); this.club.at.copy(g.at).addScaledVector(down, -length * 0.42);
  }

  /** Where the golfer stands to play a ball, in the world. `aim` is the heading in degrees, 0 along -z. */
  stance(id: string, loft: number, ball: { x: number; y: number; z: number }, aim: number): { x: number; z: number; yaw: number } {
    const s = this.setup(id, loft), yaw = Math.PI / 2 - (aim * Math.PI) / 180, b = s.ball;
    return { x: ball.x - (b.x * Math.cos(yaw) + b.z * Math.sin(yaw)), z: ball.z - (-b.x * Math.sin(yaw) + b.z * Math.cos(yaw)), yaw };
  }

  /**
   * Plays a shot. Before the downswing `time` is null and `length` is how far back the club is; after it, `time` counts seconds
   * from the top. `look` turns the head to the target while planning.
   */
  play(dt: number, id: string, loft: number, ball: { x: number; y: number; z: number }, aim: number, length: number, time: number | null, look: number): void {
    const s = this.setup(id, loft), at = this.stance(id, loft, ball, aim), sin = Math.sin(at.yaw), cos = Math.cos(at.yaw);
    this.begin(`play ${id}`, 0.5, at.x, ball.y, at.z, about(Y, at.yaw)); this.show(id);
    if (time === null) this.strokes.back(this.want, this.club, s, length); else this.strokes.through(this.want, this.club, s, length, time);
    const w = this.want;
    if (time === null && length < 0.02) {
      const sway = Math.sin(this.time * 1.7) * 0.006; w.hip.x += sway;
      this.looking += (look - this.looking) * Math.min(1, dt * 5);
      if (this.looking > 0.01) w.head.slerp(trunk(0.42, 1.05, 0.1), this.looking);
    } else this.looking = 0;
    // Feet follow the slope; the ball decides where the club goes.
    let sum = 0;
    for (const f of w.feet) { const d = Math.max(-0.3, Math.min(0.3, this.ground.height(at.x + f.at.x * cos + f.at.z * sin, at.z - f.at.x * sin + f.at.z * cos) - ball.y)); f.at.y += d; sum += d / 2; }
    w.hip.y += Math.min(0.02, sum) * 0.5;
    this.finish(dt);
  }
  private looking = 0;
  /** Seconds from the top of the swing to the ball. */
  static impact(putt: boolean): number { return putt ? PUTT_DOWN : DOWN; }

  /** Sits at the wheel. `frame` is the cart body's place in the world. */
  drive(dt: number, frame: Matrix4, steer: number, lean: number, speed: number): void {
    const at = new Vector3(), q = new Quaternion(); frame.decompose(at, q, new Vector3());
    this.begin('drive', 0.95, at.x, at.y, at.z, q); this.show('');
    const p = this.want, rest = this.body.rest, bump = Math.sin(this.time * 19) * 0.0025 * Math.min(1, speed / 4);
    p.hip.set(SEAT.hip.x + lean * 0.05, SEAT.hip.y + 0.1 + bump, SEAT.hip.z - 0.12);
    p.pelvis.copy(trunk(-0.22, 0, lean * 0.4)); p.chest.copy(trunk(0.02, steer * 0.12, lean)); p.head.copy(trunk(0.04, steer * 0.55, lean * 0.4));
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
  get busy(): boolean { return this.blend < 1; }
  /** The face and hair, hidden if the camera ends up inside them. */
  set faceless(v: boolean) { for (const m of this.body.headParts) m.visible = !v; }
}
