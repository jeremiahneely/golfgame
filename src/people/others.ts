import type { Look } from './look';
import { Group as Scene3, type Matrix4, type Object3D, PerspectiveCamera, Vector3 } from 'three';
import type { GolferAssets } from '../actors/body';
import { Golfer } from '../actors/golfer';
import type { Ragdoll } from '../actors/ragdoll';
import { Sip } from '../actors/sip';
import type { Course } from '../course/course';
import { pitches, visitors } from '../course/ascent';
import { Gallery } from '../render/gallery';
import { FAN_LOOKS } from '../tour/gallery';
import type { Quality } from '../render/graphics';
import { sunDirection } from '../render/sun';
import type { Painter } from '../render/view';
import { Stagger } from '../game/stagger';
import { Surroundings } from '../game/wreck';
import { ITEMS } from '../physics/refreshment';
import { STROKES, gesture, isStroke, type Act, type Stroke } from './acts';
import { Crowd, type Figure } from './crowd';
import { Field, type Group, type Person, type You } from './field';
import { CAST } from './look';
import { Poses } from './poses';

/** How many people each picture level gets, and how many of them can be drawn in full close to the eye. */
const LEVELS: Record<Quality, { most: number; near: number }> = { low: { most: 10, near: 1 }, medium: { most: 16, near: 2 }, high: { most: 24, near: 4 }, ultra: { most: 28, near: 4 } };
/** Closer than this a person is worth a full golfer. Further than `FAR` they are not drawn. */
const CLOSE = 24, FAR = 420;

interface Actor { golfer: Golfer; who: Person | null; look: number; used: number; act: Act; t: number; body: Ragdoll | null; fresh: boolean; /** What a friend is having, and what drink does to how they stand. */ sip: Sip; item: string; stagger: Stagger; /** False while a new golfer's shaders and shapes are on their way to the graphics card. */ ready: boolean }

/** The other golfers as they are seen: plain figures in the distance, real golfers beside you. */
export class Others {
  readonly group = new Scene3(); readonly field: Field;
  readonly crowd: Crowd; private readonly poses: Poses; private readonly model: Golfer;
  /** Spectators at a tournament. */
  readonly gallery: Gallery;
  private readonly actors: Actor[] = []; private readonly round: Surroundings;
  private level = LEVELS.medium; private clock = 0; private readonly eye = new Vector3(); private readonly slope = { x: 0, y: 0, z: 0 };
  /** Somebody to draw in full whatever else is near. */
  star: Person | null = null;

  constructor(private readonly course: Course, private readonly assets: GolferAssets, private readonly like: Golfer) {
    // One golfer stands for all of them while the poses are taken, and is on hand when the shaders are built.
    const model = this.model = new Golfer(assets, { height: () => 0 }, like, { ...CAST[0], woman: true, glasses: true, hat: 'bucket' }); this.poses = new Poses(model);
    const s = Object.fromEntries(Object.entries(STROKES).map(([k, v]) => { const hit = Golfer.impact(k === 'putt', v.length, v.short); return [k, [hit, hit + (k === 'putt' ? 1.9 : k === 'chip' ? 2.2 : 3.1)]]; })) as unknown as Record<Stroke, [number, number]>;
    this.field = new Field(course, (k, b, a) => model.stance(STROKES[k].id, STROKES[k].loft, b, (a * 180) / Math.PI, STROKES[k].short), (k) => s[k]); this.field.tumble = Math.abs(this.poses.fell.z);
    this.group.userData.dry = true; this.crowd = new Crowd(assets, model.figure.body, this.poses, CAST, sunDirection(course.data)); this.round = new Surroundings(course); this.gallery = new Gallery(assets, model.figure.body, this.poses, this.field.tumble); if (course.data.look?.balloons === 'ascent') this.gallery.visitors = visitors(course, pitches(course), FAN_LOOKS); model.group.position.y = -500; this.group.add(this.crowd.group, model.group);
    this.crowd.show([{ x: 0, y: -500, z: 0, yaw: 0, tall: 1, look: 0, rows: [0, 0, 0], gx: 0, gz: 0, near: false }]);
  }
  /** Leaves only friends on the course, in the group that comes back. */
  befriend(): Group { this.star = null; for (const a of this.actors) a.who = null; return this.field.befriend(); }
  /** Where friends sit who are at the wheel, and how they hold it. */
  readonly seats = new Map<Person, { frame: Matrix4; steer: number; speed: number }>();
  /** Friends' balls. */
  balls: () => readonly { x: number; y: number; z: number }[] = () => [];
  /** The golfer who is there for the shaders. Its own are first needed when somebody else comes close, and the simple figure stands in until then. */
  get stand(): Object3D { return this.model.group; }
  /** Once the shaders are built the model has done its work. Its last is to have the simpler shapes for golfers further off made before play. */
  ready(): void { this.model.group.visible = false; this.model.far(true); this.crowd.show([]); }
  set quality(q: Quality) { this.level = LEVELS[q]; this.gallery.quality = q; }
  populate(hole: number | null, keep = false): void { this.field.populate(hole, this.level.most, keep); this.star = null; for (const a of this.actors) a.who = null; }
  clear(): void { this.field.clear(); this.star = null; this.group.visible = false; }
  get out(): boolean { return this.field.groups.length > 0; }

  /** Moves everyone, and works out who is drawn and how. `dt` is 0 when they have already been moved. */
  update(dt: number, you: You, camera: PerspectiveCamera): void {
    this.clock += dt; const { field } = this; if (dt) field.update(dt, you); this.group.visible = this.out; if (!this.out) return;
    const eye = this.eye.copy(camera.position), ahead = camera.getWorldDirection(FORE), half = Math.min(1.5, (camera.fov * Math.PI) / 360 * Math.max(1, camera.aspect) + 0.12), seen: { p: Person; d: number }[] = [];
    for (const p of field.people) {
      const dx = p.x - eye.x, dy = p.y + 0.9 - eye.y, dz = p.z - eye.z, d = Math.hypot(dx, dy, dz); if (d > FAR) continue; if (d > 6 && Math.acos(Math.min(1, (dx * ahead.x + dy * ahead.y + dz * ahead.z) / d)) > half + 3 / d) continue; seen.push({ p, d });
    }
    seen.sort((a, b) => (a.p === this.star ? -1 : b.p === this.star ? 1 : a.d - b.d));
    const lens = (camera.fov * Math.PI) / 180 / 0.87, full = seen.filter((s, i) => i < this.level.near && s.d * lens < CLOSE).map((s) => s.p);
    this.cast(full, dt);
    this.crowd.show(seen.map(({ p }): Figure => {
      const rows: Figure['rows'] = [0, 0, 0], a = this.actors.find((q) => q.who === p && q.ready); this.poses.frame(p.act, isStroke(p.act) ? Math.max(0, p.t) : p.t, rows); this.course.gradient(p.x, p.z, this.slope);
      return { x: p.x, y: p.y, z: p.z, yaw: p.yaw, tall: p.look.tall, look: p.who, rows, gx: this.slope.x, gz: this.slope.z, near: !!a };
    }));
    const balls: { x: number; y: number; z: number }[] = [...field.shots, ...this.balls()]; for (const p of field.people) if (p.ball && !p.flying && Math.hypot(p.x - eye.x, p.z - eye.z) < 60 && !field.shots.some((s) => s.by === p && s.spare)) balls.push({ x: p.ball.x, y: this.course.height(p.ball.x, p.ball.z) + 0.021, z: p.ball.z });
    this.crowd.scatter(balls, eye);
  }

  /** Gives the closest people a real golfer. At most one new one is made in a frame. */
  private cast(full: Person[], dt: number): void {
    for (const a of this.actors) if (a.who && !full.includes(a.who)) { a.who = null; a.body = null; a.golfer.group.visible = false; }
    let made = false;
    for (const p of full) {
      let a = this.actors.find((q) => q.who === p); if (!a) {
        a = this.actors.find((q) => !q.who && q.look === p.who);
        if (!a) {
          if (made) continue; made = true;
          if (this.actors.length > this.level.near + 3) { const old = this.actors.filter((q) => !q.who && q.ready).sort((x, y) => x.used - y.used)[0]; if (old) { old.sip.drop(); this.group.remove(old.golfer.group); old.golfer.dispose(); this.actors.splice(this.actors.indexOf(old), 1); } }
          const golfer: Golfer = new Golfer(this.assets, { height: (x, z) => this.course.stand(x, z, a!.who?.y ?? 0) }, this.like, p.look); golfer.group.scale.setScalar(p.look.tall); a = { golfer, who: p, look: p.who, used: 0, act: 'stand', t: 0, body: null, fresh: true, sip: new Sip(golfer.group), item: '', stagger: new Stagger(), ready: true }; this.actors.push(a); this.group.add(golfer.group); for (const s of Object.values(STROKES)) golfer.setup(s.id, s.loft);
          const b = a, wait = this.dress(golfer); if (wait) { b.ready = false; const done = () => { b.ready = true; }; wait.then(done, done); }
          golfer.gesture = (pose, rig) => { gesture(pose, rig, a!.act, a!.t); if (!isStroke(a!.act) && a!.act !== 'swipe') a!.sip.pose(pose, rig); };
        }
        a.who = p; a.body = null; a.fresh = true; a.golfer.cut(); a.golfer.gait.phase = this.poses.phase(p.act, p.t);
      }
      a.used = this.clock; a.golfer.group.visible = a.ready; a.golfer.far(p !== this.star && Math.hypot(p.x - this.eye.x, p.z - this.eye.z) > 15); this.pose(a, p, dt);
    }
  }
  /** A golfer of somebody else's, for a part that is not out on the course. */
  person(look: Look): Golfer { const g: Golfer = new Golfer(this.assets, { height: (x, z) => this.course.stand(x, z, g.group.position.y) }, this.like, look); g.group.scale.setScalar(look.tall); this.dress(g); return g; }
  /** Set by the scene: lets a new golfer read the same light as everything else. Where that takes a while, the simple figure stands in until it settles. */
  dress: (g: Golfer) => void | Promise<void> = () => {};
  private pose(a: Actor, p: Person, dt: number): void {
    const g = a.golfer; a.act = p.act; a.t = p.t; a.stagger.sway = p.tipsy; a.stagger.update(dt); a.sip.update(dt);
    if (p.item !== a.item) { a.item = p.item; if (ITEMS.has(p.item)) a.sip.take(p.item); }
    if (p.act === 'fall') {
      if (!a.body) { if (a.fresh) g.move(0.01, p.x, p.z, p.yaw, STILL, null); const s = Math.sin(p.yaw), c = Math.cos(p.yaw); a.body = g.fling(this.round, p.thrown ? new Vector3(...p.thrown) : new Vector3(0.2 * c - 1.5 * s, 2, -0.2 * s - 1.5 * c), new Vector3(-1.4 * c, 0.5, 1.4 * s)); if (p.t > 0.4) for (let i = 0; i < p.t * 60; i++) a.body.step(1 / 60); }
      a.fresh = false; a.body.step(dt); g.flop(dt, a.body); return;
    }
    a.body = null; a.fresh = false;
    if (p.act === 'rise') g.rise(dt, p.x, p.y, p.z, p.yaw);
    else if (isStroke(p.act) && p.stroke) { const s = p.exact ?? STROKES[p.act]; g.play(dt, s.id, s.loft, p.stroke.ball, (p.stroke.heading * 180) / Math.PI, s.length, p.t < 0 ? null : p.t, 0, s.short); }
    else if (p.act === 'ride') { const s = this.seats.get(p); if (s) g.drive(dt, s.frame, s.steer, 0, s.speed); }
    else if (p.act === 'swipe') g.swipe(dt, p.x, p.z, p.yaw, { speed: p.speed, lean: 0, bank: 0 }, p.exact?.id ?? '7i', p.t);
    else { g.move(dt, p.x, p.z, p.yaw, { speed: p.speed, lean: a.stagger.lean, bank: a.stagger.bank }, p.act === 'rant' || p.act === 'wave' || p.act === 'duck' ? null : p.exact?.id ?? '7i'); if (p.act === 'walk' || p.act === 'jog') p.t = this.poses.time(p.act, g.gait.phase); }
  }
  /** Draws the shadows' picture. */
  draw(r: Painter): void { if (this.group.visible) this.crowd.draw(r); }
  dispose(): void { this.crowd.dispose(); this.gallery.dispose(); }
}
const STILL = { speed: 0, lean: 0, bank: 0 }, FORE = new Vector3();
