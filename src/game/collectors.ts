import { Frustum, Group, IcosahedronGeometry, InstancedMesh, Matrix4, MeshStandardMaterial, type PerspectiveCamera, Quaternion, Sphere, Vector3 } from 'three';
import type { GolferAssets } from '../actors/body';
import { BODY, CollectorModel, GATHER } from '../actors/collector';
import { Golfer } from '../actors/golfer';
import type { Ragdoll } from '../actors/ragdoll';
import type { Pose, Rig } from '../actors/rig';
import { trunk } from '../actors/rig';
import { laps, type Lap } from '../course/collecting';
import type { Course } from '../course/course';
import { rangeLine } from '../course/practice';
import type { BallSim } from '../physics/ball';
import { BALL_RADIUS, G, MPH } from '../physics/types';
import type { Debris } from '../render/debris';
import { sunDirection } from '../render/sun';
import { mood } from './operators';
import { Surroundings } from './wreck';

/** Ball speed off the club that counts as a full shot, and the least a ball must still be doing when it arrives to set anything off. */
export const FULL = 100 * MPH, LIVE = 8;
export const blowsUp = (launch: number, now: number): boolean => launch >= FULL && now >= LIVE;

type Spot = { x: number; z: number };
export type Noise = 'clang' | 'boom' | 'honk' | 'shout' | 'land' | 'poof';
const CRUISE = 2.8, TURN = 1.8, BRAKE = 7;
/** Seconds after an explosion when the driver has said enough, and when a new collector turns up. */
const LEAVE = 11, BACK = 32;
/** Further than this from the eye nothing is drawn or moved. */
const SIGHT = 480;
const UP = new Vector3(0, 1, 0), M = new Matrix4(), P = new Vector3(), Q = new Quaternion(), N = new Vector3(), TILT = { x: 0, y: 0, z: 0 };
const turnTo = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const smooth = (a: number, b: number, v: number): number => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

interface Bit { v: Vector3; w: Vector3; still: boolean }
const CLOTHES = [{ shirt: 0xe8641b, cap: 0x23262b, trousers: 0x33383f, collar: 0x23262b }, { shirt: 0xb9cf2a, cap: 0x7b2320, trousers: 0x4b4437, collar: 0x23262b }];

/** One ball collector and its long-suffering driver. */
export class Collector {
  readonly at = new Vector3(); yaw = 0; speed = 0;
  /** Times it has been hit since it last blew up. */
  hits = 0;
  /** Seconds since the driver was last hit, and since the collector blew up, or null while it is in one piece. */
  since = 99; blown: number | null = null;
  readonly model = new CollectorModel();
  readonly driver: Golfer;
  private s: number; private steer = 0; private roll = 0; private out = false; private readonly foot = new Vector3(); private facing = 0; private body: Ragdoll | null = null; private rising = -1; private fume = 0; private honked = 0;
  private readonly bits: Bit[] = this.model.bits.map(() => ({ v: new Vector3(), w: new Vector3(), still: false }));
  private readonly inverse = new Matrix4();

  constructor(private readonly course: Course, private readonly lap: Lap, start: number, private readonly from: Spot, assets: GolferAssets, like: Golfer, index: number, private readonly round: Surroundings, private readonly debris: Debris | null, private readonly sun: Vector3, private readonly noise: (n: Noise, c: Collector) => void) {
    this.driver = new Golfer(assets, { height: (x, z) => course.height(x, z) }, like, CLOTHES[index % CLOTHES.length]);
    this.s = start; this.driver.gesture = (p, rig) => this.gesture(p, rig); this.place(0);
  }
  get length(): number { return this.lap.length; }
  /** Drives at the front of its route. */
  private ahead(d: number): Spot { return this.lap.at(this.s + d); }

  reset(start: number): void { this.s = start; this.hits = 0; this.since = 99; this.renew(); }
  private renew(): void {
    this.blown = null; this.body = null; this.rising = -1; this.out = false; this.speed = 0; this.hits = 0; this.since = 99; this.steer = 0; this.model.blown = false; this.model.shade.visible = true; this.driver.group.visible = true; this.driver.soot(0); this.driver.cut(); this.place(0);
  }

  /** Stands the machine on the ground at its place on the route. The rear axle follows the front. */
  private place(dt: number): void {
    const a = this.ahead(1.4), b = this.ahead(-1.4), want = Math.atan2(a.x - b.x, a.z - b.z), off = dt ? turnTo(this.yaw, want) : 0; this.yaw = dt ? this.yaw + off : want;
    const next = this.ahead(4), here = this.ahead(0); this.steer += (Math.max(-0.5, Math.min(0.5, turnTo(this.yaw, Math.atan2(next.x - here.x, next.z - here.z)))) - this.steer) * Math.min(1, dt * 6);
    this.at.set(here.x, this.course.height(here.x, here.z), here.z); this.settle();
  }
  private settle(): void {
    const { group, shade } = this.model; this.course.gradient(this.at.x, this.at.z, TILT); N.set(-TILT.x, 1, -TILT.z).normalize();
    group.position.copy(this.at); group.quaternion.setFromUnitVectors(UP, N).multiply(Q.setFromAxisAngle(UP, this.yaw)); group.updateMatrixWorld(true); this.inverse.copy(group.matrixWorld).invert();
    // The dark patch lies a little to the far side from the sun.
    const reach = 0.75; shade.position.set(this.at.x - this.sun.x * reach, 0, this.at.z - this.sun.z * reach); shade.position.y = this.course.height(shade.position.x, shade.position.z) + 0.035; shade.quaternion.copy(group.quaternion); shade.scale.set(3, 1, 4.6);
  }

  /** `people` are whoever the collector must not run over. */
  update(dt: number, people: readonly Spot[]): void {
    this.since += dt; if (this.blown !== null) { this.burn(dt); return; }
    const cross = mood(this.hits), upset = this.since < [2.6, 4.6, 7.6][cross];
    if (this.out && !upset) { this.out = false; }
    const f = { x: Math.sin(this.yaw), z: Math.cos(this.yaw) }, inWay = people.some((p) => { const dx = p.x - this.at.x, dz = p.z - this.at.z, fore = dx * f.x + dz * f.z; return fore > -1 && fore < 9 && Math.abs(dx * f.z - dz * f.x) < 3; });
    // Time to climb back in before driving off.
    const stop = upset || inWay || this.driver.busy, bend = Math.min(1, Math.abs(this.steer) / 0.35), want = stop ? 0 : CRUISE + (TURN - CRUISE) * bend;
    this.speed += Math.max(-BRAKE * dt, Math.min(1.6 * dt, want - this.speed)); if (this.speed < 0.02 && !want) this.speed = 0;
    if (inWay && !upset && this.speed === 0 && this.since > 4 && (this.honked -= dt) <= 0) { this.honked = 5; this.noise('honk', this); }
    if (this.speed) { this.s = (this.s + this.speed * dt) % this.lap.length; this.roll += (this.speed * dt) / 0.23; this.place(dt); }
    this.model.pose(this.roll, this.steer);
    // Really angry people get out to say so.
    if (upset && cross === 2 && !this.out && this.speed === 0 && this.since > 0.9) { this.out = true; this.foot.set(this.at.x + Math.cos(this.yaw) * 1.45, 0, this.at.z - Math.sin(this.yaw) * 1.45); this.facing = this.toTee(this.foot); }
    if (this.out) this.driver.move(dt, this.foot.x, this.foot.z, this.facing, { speed: 0, lean: 0, bank: 0 }, null);
    else this.driver.drive(dt, this.model.group.matrixWorld, this.steer, 0, this.speed);
  }
  private toTee(p: Spot): number { return Math.atan2(this.from.x - p.x, this.from.z - p.z); }

  /** Shaking heads and fists. It goes over whatever the driver is doing. */
  private gesture(p: Pose, rig: Rig): void {
    const burnt = this.blown !== null, t = burnt ? this.stood : this.since, cross = burnt ? 2 : mood(this.hits); if (t < 0 || (burnt && t > 5.2)) return;
    const last = burnt ? 5 : [2.4, 4.3, 7.2][cross], k = smooth(0.25, 0.6, t) * smooth(last, last - 0.5, t); if (k <= 0) return;
    const standing = burnt || this.out, side = standing ? 0 : Math.max(-1.15, Math.min(1.15, turnTo(this.yaw, this.toTee(this.at)))), shake = cross ? 0.16 : 0.26;
    p.head.slerp(trunk(-0.04, side + Math.sin(t * 9) * shake), k); if (!standing) p.chest.slerp(trunk(0, side * 0.45), k);
    if (!cross) return;
    // A fist for a driver at the wheel, both arms for one who has got out.
    const wild = rig.pose().copy(p), pump = Math.sin(t * 13);
    for (const i of standing ? [0, 1] : [this.at.x && side > 0 ? 0 : 1]) {
      const other = standing && i === 1 && Math.sin(t * 1.7) > 0; rig.swingArm(wild, i, other ? 1.15 : 1.8 + pump * 0.14, other ? 0.75 : 0.35, other ? 0.5 + pump * 0.25 : 1.05 + pump * 0.42);
      const h = p.hands[i], w = wild.hands[i]; w.curl = other ? 0.2 : 0.95; h.at.lerp(w.at, k); h.turn.slerp(w.turn, k); h.elbow.lerp(w.elbow, k); h.curl += (w.curl - h.curl) * k; h.collar.lerp(w.collar, k);
    }
    if (standing) { p.chest.slerp(trunk(0.14 + 0.05 * pump, Math.sin(t * 2.3) * 0.2), k); p.hip.y += Math.max(0, Math.sin(t * 6.5)) * 0.018 * k; }
  }
  /** Seconds since a singed driver got back up, or below 0. */
  private stood = -1;

  /** Whether the ball is touching it, and the way out, in the world. */
  touch(ball: BallSim, pad: number): { n: Vector3; deep: number } | null {
    const p = P.set(ball.pos.x, ball.pos.y, ball.pos.z); if (Math.abs(p.x - this.at.x) + Math.abs(p.z - this.at.z) > 7 || p.y > this.at.y + 3) return null; p.applyMatrix4(this.inverse);
    const v = N.set(ball.vel.x, ball.vel.y, ball.vel.z).applyQuaternion(Q.copy(this.model.group.quaternion).invert()), r = BALL_RADIUS + pad;
    for (const [i, [x, y0, y1, z0, z1]] of BODY.entries()) {
      if (this.blown !== null && i) break;
      const high = this.blown === null ? y1 : 0.9; if (Math.abs(p.x) > x + r || p.y < y0 - r || p.y > high + r || p.z < z0 - r || p.z > z1 + r) continue;
      // Out through the nearest face that it could have come in by.
      const faces: [number, number, number, number][] = [[Math.sign(p.x) || 1, 0, 0, x + r - Math.abs(p.x)], [0, 1, 0, high + r - p.y], [0, 0, 1, z1 + r - p.z], [0, 0, -1, p.z - z0 + r]];
      const best = faces.filter(([a, b, c]) => a * v.x + b * v.y + c * v.z < 0).sort((a, b) => a[3] - b[3])[0]; if (!best) continue;
      return { n: new Vector3(best[0], best[1], best[2]).applyQuaternion(this.model.group.quaternion), deep: Math.min(best[3], 0.6) };
    }
    return null;
  }

  /** A slow ball: a clang, and one more reason to be annoyed. */
  clang(): void { this.hits++; this.since = 0; this.noise('clang', this); if (mood(this.hits)) this.noise('honk', this); this.noise('shout', this); }

  explode(): void {
    const { at, model, debris: d } = this, m = model.group.matrixWorld, f = P.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)).clone(); this.blown = 0; this.stood = -1; this.fume = 0; this.speed = 0; this.noise('boom', this);
    // Out of the driver's side and mostly upward.
    const off = new Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw)); if (this.out) this.driver.cut(); this.out = false;
    this.body = this.driver.fling(this.round, new Vector3(off.x * 2.6 - f.x * 0.6, 9.4, off.z * 2.6 - f.z * 0.6), new Vector3(3.4 * f.x + off.x * 2.2, 1.5, 3.4 * f.z + off.z * 2.2)); this.driver.soot(1);
    this.body.clear = (q, r) => { if (this.body!.time < 0.5) return; const l = q.clone().applyMatrix4(this.inverse), x = 0.8 + r - Math.abs(l.x), z = 1.4 + r - Math.abs(l.z); if (x > 0 && z > 0 && l.y < 1.1) { if (x < z) l.x += Math.sign(l.x || 1) * Math.min(x, 0.04); else l.z += Math.sign(l.z || 1) * Math.min(z, 0.04); q.copy(l.applyMatrix4(m)); } };
    model.blown = true; const a = () => Math.random() - 0.5, homes = [[0, 1.86, 0], [0, 0.4, 2.1], [0.63, 1.4, 0], [-0.63, 1.4, 0], [0.49, 0.23, 0.83], [-0.49, 0.23, 0.83], [0.49, 0.23, -0.83], [-0.49, 0.23, -0.83]];
    model.bits.forEach((b, i) => {
      const h = new Vector3(...(homes[i] as [number, number, number])), out = h.clone().setY(0); b.position.copy(h).applyMatrix4(m); b.quaternion.copy(model.group.quaternion); out.applyQuaternion(model.group.quaternion).normalize();
      this.bits[i].v.copy(out).multiplyScalar(i ? 3 + Math.random() * 4 : 0.6).add(N.set(a() * 2, i === 0 ? 12.5 : i === 1 ? 4.5 : 5 + Math.random() * 5, a() * 2)); this.bits[i].w.set(a() * 9, a() * 5, a() * 9); this.bits[i].still = false;
    });
    if (!d) return;
    const c = { x: at.x, y: at.y + 0.9, z: at.z }; d.puff('fire', c, 0, 0.5, 0, 7, 1, 0.22);
    // Soot first, so that the fire is drawn over it and it shows as the fire dies.
    for (let i = 0; i < 16; i++) { const u = (i / 16) * 6.283, k = i % 2 ? 2.6 : 0.9; d.puff('smoke', { x: c.x, y: c.y + 0.6, z: c.z }, Math.cos(u) * k, 3.2 + 4 * Math.random(), Math.sin(u) * k, 1.7, 0.92, 4); }
    for (let i = 0; i < 12; i++) { const u = (i / 12) * 6.283; d.puff('dust', { x: c.x, y: at.y + 0.2, z: c.z }, Math.cos(u) * 8, 0.6, Math.sin(u) * 8, 0.8, 0.35, 1.5); }
    for (let i = 0; i < 34; i++) { const u = Math.random() * 6.283, r = Math.random(), k = 4.2 * r; d.puff('fire', { x: c.x + Math.cos(u) * r, y: c.y + Math.random() * 1.2 - 0.4, z: c.z + Math.sin(u) * r }, Math.cos(u) * k, 1.5 + 7 * (1 - 0.6 * r) * Math.random(), Math.sin(u) * k, 1.4 + Math.random() * 1.2, 0.95, 1.15); }
    for (let i = 0; i < 6; i++) { const u = i * 1.05; d.spray('fire', c, Math.cos(u), Math.sin(u), 14, 8, 9, 0.6, 0.022); d.spray(i % 2 ? 'soil' : 'paint', c, Math.cos(u + 0.5), Math.sin(u + 0.5), 14, 6, 8, 0.6, 0.026); }
  }

  /** From the bang until a new collector turns up. */
  private burn(dt: number): void {
    const was = this.blown!, t = this.blown = was + dt, d = this.debris, { at } = this;
    this.model.bits.forEach((m, i) => {
      const b = this.bits[i]; if (b.still) return; b.v.y -= G * dt; m.position.addScaledVector(b.v, dt); const spin = b.w.length(); if (spin > 0.01) m.quaternion.premultiply(Q.setFromAxisAngle(P.copy(b.w).divideScalar(spin), spin * dt));
      const floor = this.course.height(m.position.x, m.position.z) + (i > 3 ? 0.1 : i === 1 ? 0.22 : 0.05); if (m.position.y > floor || b.v.y > 0) return;
      if (b.v.y < -3) this.noise('land', this); m.position.y = floor; b.v.y *= -0.32; b.v.x *= 0.6; b.v.z *= 0.6; b.w.multiplyScalar(0.55);
      if (b.v.y > 0.7) return; b.still = true;
      // Wheels and panels end up lying flat.
      this.course.gradient(m.position.x, m.position.z, TILT); N.set(-TILT.x, 1, -TILT.z).normalize(); const own = i > 1 ? P.set(1, 0, 0) : P.set(0, 1, 0), q = own.applyQuaternion(m.quaternion); if (q.dot(N) < 0) q.negate(); m.quaternion.premultiply(Q.setFromUnitVectors(q, N));
    });
    if (d && (this.fume -= dt) <= 0 && t < BACK - 6) {
      this.fume = 0.09 + t * 0.008; const x = at.x + (Math.random() - 0.5) * 1.1, z = at.z + (Math.random() - 0.5) * 1.8;
      if (t > 0.5) d.puff('smoke', { x, y: at.y + 0.9, z }, 0.4, 1.9, 0.2, 0.55, 0.6 * smooth(BACK - 6, 8, t), 3); if (t < 12) d.puff('fire', { x, y: at.y + 0.55, z }, 0, 1.5, 0, 0.34, 0.8, 0.5);
    }
    this.stagger(dt, t);
    if (t > BACK) { if (d) for (let i = 0; i < 10; i++) d.puff('dust', { x: at.x, y: at.y + 0.5, z: at.z }, Math.cos(i) * 2, 1, Math.sin(i) * 2, 0.9, 0.6, 1.2); this.noise('poof', this); this.s = this.furthest(); this.renew(); }
  }
  /** The driver comes down, gets up, says a few things and storms off. */
  private stagger(dt: number, t: number): void {
    const g = this.driver, b = this.body;
    if (b) {
      b.step(dt); g.flop(dt, b); if (!(b.rested && t > 2.4) && t < 5.5) return;
      const h = b.hips; this.foot.set(h.x, h.y, h.z); this.facing = this.toTee(this.foot); this.body = null; this.rising = 0;
    }
    const { x, z } = this.foot, y = this.course.height(x, z);
    if (this.rising >= 0) { this.rising += dt; g.rise(dt, x, y, z, this.facing); if (this.rising > 1) { this.rising = -1; this.stood = 0; this.noise('shout', this); } return; }
    this.stood += dt; const go = t > LEAVE && this.stood > 5.2;
    if (go) { const l = rangeLine(this.course)!, side = Math.sign((x - l.x) * -l.fz + (z - l.z) * l.fx) || 1, want = Math.atan2(-l.fz * side, l.fx * side); this.facing += turnTo(this.facing, want) * Math.min(1, dt * 4); const nx = x + Math.sin(this.facing) * 1.9 * dt, nz = z + Math.cos(this.facing) * 1.9 * dt; if (!this.round.side(nx, y + 0.9, nz, 0.4) && !this.round.depth(nx, nz)) this.foot.set(nx, 0, nz); }
    g.move(dt, this.foot.x, this.foot.z, this.facing, { speed: go ? 1.9 : 0, lean: 0, bank: 0 }, null);
    if (this.debris && Math.random() < dt * 5) this.debris.puff('smoke', { x: this.foot.x, y: y + 1.85, z: this.foot.z }, 0.1, 0.7, 0, 0.12, 0.5, 1.3);
  }
  /** The part of the route furthest from the tee, where a replacement is least likely to be seen arriving. */
  private furthest(): number { let best = 0, far = 0; for (let s = 0; s < this.lap.length; s += 4) { const p = this.lap.at(s), d = Math.hypot(p.x - this.from.x, p.z - this.from.z); if (d > far) { far = d; best = s; } } return best; }
  /** Where to look to see how the driver is taking it. */
  get face(): Vector3 { const g = this.driver.group.position; return this.body ? P.copy(this.body.hips).clone() : this.out || (this.blown !== null && this.stood >= 0) ? new Vector3(this.foot.x, g.y + 1.3, this.foot.z) : new Vector3(this.at.x, this.at.y + 1.2, this.at.z); }
}

const SPILL = 64;
const VIEW = new Frustum(), LENS = new Matrix4(), ROOM = new Sphere(new Vector3(), 1.6);
/** The ball collectors of one course's range. */
export class Collectors {
  readonly group = new Group();
  readonly list: Collector[];
  onNoise: ((n: Noise, at: Spot, c: Collector) => void) | null = null;
  /** Called with a line across the range where balls are being picked up. */
  onSweep: ((x: number, z: number, fx: number, fz: number, wide: number) => void) | null = null;
  private readonly spill: InstancedMesh | null = null; private readonly loose = Array.from({ length: SPILL }, () => ({ p: new Vector3(), v: new Vector3(), still: true })); private spilt = 99;
  private readonly tee: Spot;

  constructor(private readonly course: Course, assets: GolferAssets, like: Golfer, debris: Debris | null) {
    this.group.userData.moves = true; const l = rangeLine(course), round = new Surroundings(course), sun = sunDirection(course.data); this.tee = l ?? { x: 0, z: 0 };
    this.list = laps(course).map((lap, i) => new Collector(course, lap, lap.length * (0.1 + i * 0.45), this.tee, assets, like, i, round, debris, sun, (n, c) => { if (n === 'boom') this.burst(c); this.onNoise?.(n, c.at, c); }));
    for (const c of this.list) { this.group.add(c.model.group, c.model.shade, ...c.model.bits, c.driver.group); }
    if (!this.list.length) return;
    const g = new IcosahedronGeometry(BALL_RADIUS * 1.5, 1);
    this.spill = new InstancedMesh(g, new MeshStandardMaterial({ color: 0xf2f1ea, roughness: 0.4 }), SPILL); this.spill.frustumCulled = false; this.spill.count = 0; this.group.add(this.spill);
    // Drawn for the eye alone: they never cross a pond, and have shadows of their own.
    this.group.traverse((o) => { o.layers.set(1); o.castShadow = false; });
  }
  reset(): void { this.list.forEach((c, i) => c.reset(c.length * (0.1 + i * 0.45))); this.spilt = 99; if (this.spill) this.spill.count = 0; }

  update(dt: number, eye: Spot, people: readonly Spot[]): void {
    if (!this.list.length) return;
    const seen = this.group.visible = Math.hypot(eye.x - this.tee.x, eye.z - this.tee.z) < SIGHT; if (!seen) return;
    for (const c of this.list) {
      c.update(dt, people); if (c.speed) { const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw); this.onSweep?.(c.at.x + fx * GATHER.ahead, c.at.z + fz * GATHER.ahead, fx, fz, GATHER.wide); }
    }
    this.scatter(dt);
  }
  /** Called with the eye, so that distant drivers are drawn cheaply and those out of view not at all. */
  seenFrom(cam: PerspectiveCamera): void {
    if (!this.group.visible) return; cam.updateMatrixWorld(); VIEW.setFromProjectionMatrix(LENS.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    for (const c of this.list) { const at = c.driver.group.position; c.driver.far(cam.position.distanceTo(at) > 26); ROOM.center.set(at.x, at.y + 0.9, at.z); c.driver.group.visible = VIEW.intersectsSphere(ROOM); }
  }
  /** What stands in the way of a golfer or a cart. */
  get solids(): { x: number; z: number; r: number }[] {
    if (!this.group.visible) return [];
    return this.list.flatMap((c) => { const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), on = (d: number, r: number) => ({ x: c.at.x + fx * d, z: c.at.z + fz * d, r }); return c.blown === null ? [on(-0.7, 0.75), on(0.6, 0.75), on(2.1, 1.3)] : [on(-0.6, 0.8), on(0.6, 0.8)]; });
  }

  /** Lets the ball meet a collector. `launch` is how fast it left the club. A `first` meeting gets a reaction; after that the ball only bounces. */
  strike(ball: BallSim, launch: number, first: boolean): { collector: Collector; boom: boolean } | null {
    for (const c of this.list) {
      const now = ball.speed, hit = c.touch(ball, ball.mode === 'air' && first && now > LIVE ? 0.8 : 0.03); if (!hit) continue;
      const fresh = first && c.blown === null && now > 0.7, boom = fresh && blowsUp(launch, now);
      ball.ricochet(hit.n, hit.deep, 0.42); if (!fresh) return null;
      if (boom) { ball.vel.y += 6; c.explode(); } else c.clang();
      return { collector: c, boom };
    }
    return null;
  }

  /** Everything it had picked up goes everywhere. */
  private burst(c: Collector): void {
    this.spilt = 0; for (const b of this.loose) { const a = Math.random() * 6.283, k = 1.5 + 8 * Math.random(); b.p.set(c.at.x - Math.sin(c.yaw) * 1.1, c.at.y + 1, c.at.z - Math.cos(c.yaw) * 1.1); b.v.set(Math.cos(a) * k, 5 + 9 * Math.random(), Math.sin(a) * k); b.still = false; }
  }
  private scatter(dt: number): void {
    const s = this.spill; if (!s || this.spilt > BACK) { if (s) s.count = 0; return; } this.spilt += dt; let moved = false;
    this.loose.forEach((b, i) => {
      if (b.still) return; moved = true; b.v.y -= G * dt; b.p.addScaledVector(b.v, dt); const floor = this.course.height(b.p.x, b.p.z) + BALL_RADIUS;
      if (b.p.y < floor && b.v.y < 0) { b.p.y = floor; b.v.y *= -0.42; b.v.x *= 0.6; b.v.z *= 0.6; if (b.v.y < 0.5) b.still = true; }
      s.setMatrixAt(i, M.makeTranslation(b.p.x, b.p.y, b.p.z));
    });
    s.count = SPILL; if (moved) s.instanceMatrix.needsUpdate = true;
  }
}
