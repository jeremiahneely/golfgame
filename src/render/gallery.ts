import {
  BufferGeometry, CanvasTexture, DataTexture, DoubleSide, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshDepthMaterial, MeshStandardMaterial, PlaneGeometry, RGBADepthPacking, SRGBColorSpace, Vector3, Vector4, type PerspectiveCamera,
} from 'three';
import type { Body, GolferAssets } from '../actors/body';
import { BUILD } from '../actors/wardrobe';
import type { Course } from '../course/course';
import { Kit } from '../courses/kit';
import { FALL, RISE, type Act } from '../people/acts';
import { clothes, palette } from '../people/crowd';
import { PART, lowFigure } from '../people/figure';
import { lookFor, type Look } from '../people/look';
import type { Poses } from '../people/poses';
import { FAN_LOOKS, type Fan, type Ground, type Place } from '../tour/gallery';
import { CLASSIC, type TourEvent } from '../tour/events';
import type { Quality } from './graphics';
import { engine } from './port';

/** How many spectators are drawn at once at each picture level, and how many of them, the closest, with a finer figure. */
const LEVELS: Record<Quality, { most: number; near: number }> = { low: { most: 200, near: 8 }, medium: { most: 420, near: 14 }, high: { most: 900, near: 30 }, ultra: { most: 1500, near: 50 } };
/** Layer for things that only cast shadows. */
export const SHADE = 9;
/** Seconds somebody who has been hit stays down. */
export const DOWN = 3.2;
const ACTS: readonly Act[] = ['watch', 'folded', 'sit', 'clap', 'sitclap', 'cheer', 'duck', 'fall', 'rise'];

/** Moves a point the way its owner stands, and works out for itself what everybody is doing from the time and the mood. */
const POSE = /* glsl */`
attribute vec4 aRig; attribute vec4 aAt, aWho; attribute float aHit; uniform sampler2D uPoses, uLooks;
uniform float uTime, uTumble; uniform vec3 uClips[${ACTS.length}]; uniform vec4 uBall, uMood, uDuck;
mat4 bone(float b, float row) { int x = int(b + 0.5) * 3, y = int(row + 0.5); return transpose(mat4(texelFetch(uPoses, ivec2(x, y), 0), texelFetch(uPoses, ivec2(x + 1, y), 0), texelFetch(uPoses, ivec2(x + 2, y), 0), vec4(0.0, 0.0, 0.0, 1.0))); }
vec4 look(int i) { return texelFetch(uLooks, ivec2(i, int(aWho.x + 0.5)), 0); }
vec3 around(int k, float t) { vec3 c = uClips[k]; float f = fract(t / c.z) * c.y, i = floor(f); return vec3(c.x + i, c.x + i + 1.0, f - i); }
vec3 once(int k, float t) { vec3 c = uClips[k]; float f = clamp(t / c.z, 0.0, 0.999) * c.y, i = floor(f); return vec3(c.x + i, c.x + i + 1.0, f - i); }
bool made = false; mat4 done;
mat4 posed() {
  if (made) return done; made = true;
  int idle = int(aWho.y + 0.5); float own = aWho.z, yaw = aAt.w; vec3 r = around(idle, uTime + own * 9.0), at = aAt.xyz; bool sits = idle == 2;
  // Clapping and cheering start and stop raggedly.
  float m = uTime - uMood.x - own * 0.9, last = uMood.w * (0.55 + 0.6 * fract(own * 3.7)), keen = fract(own * 7.3);
  if (m > 0.0 && m < last && keen < uMood.y + uMood.z) {
    int to = sits ? 4 : keen < uMood.z ? 5 : 3; float k = min(min(m, last - m) / 0.3, 1.0);
    r = k < 1.0 ? vec3(uClips[idle].x, uClips[to].x, k) : around(to, uTime * (0.9 + 0.25 * fract(own * 5.1)));
  }
  float q = uTime - uDuck.w; if (!sits && q > 0.0 && q < 2.2 && distance(aAt.xz, uDuck.xy) < uDuck.z) r = vec3(uClips[idle].x, uClips[6].x, smoothstep(0.0, 0.25, q) * smoothstep(2.2, 1.7, q));
  float down = uTime - aHit; bool hit = aHit > 0.0 && down > 0.0;
  // Heads follow the ball, and the rest of them as far as is comfortable.
  if (!hit) { vec2 d = uBall.xz - at.xz; float turn = atan(d.x, d.y) - yaw; turn = mod(turn + 3.14159, 6.28318) - 3.14159; float far = sits ? 0.45 : 1.25; yaw += clamp(turn, -far, far) * uBall.w * smoothstep(2.9, 2.2, abs(turn)); }
  else if (down < ${FALL.toFixed(2)} + ${DOWN.toFixed(2)}) r = once(7, down); else { at.xz += vec2(sin(yaw), cos(yaw)) * uTumble; if (down < ${(FALL + DOWN + RISE).toFixed(2)}) r = once(8, down - ${(FALL + DOWN).toFixed(2)}); else r = around(0, uTime); }
  float w = aRig.z / 255.0; mat4 a = bone(aRig.x, r.x) * w + bone(aRig.y, r.x) * (1.0 - w), b = bone(aRig.x, r.y) * w + bone(aRig.y, r.y) * (1.0 - w), p = a * (1.0 - r.z) + b * r.z;
  float c = cos(yaw) * aWho.w, s = sin(yaw) * aWho.w; done = mat4(vec4(c, 0.0, -s, 0.0), vec4(0.0, aWho.w, 0.0, 0.0), vec4(s, 0.0, c, 0.0), vec4(at, 1.0)) * p; return done;
}
${BUILD}
float worn() { float hat = look(6).a; int p = int(aRig.w + 0.5); if (p == ${PART.cap} && hat > 0.5) return 0.0; if (p == ${PART.bucket} && abs(hat - 1.0) > 0.5) return 0.0; if (p == ${PART.straw} && abs(hat - 2.0) > 0.5) return 0.0; if (p == ${PART.tail} && look(3).a < 0.5) return 0.0; return 1.0; }
vec3 stood() { vec3 p = position; int part = int(aRig.w + 0.5); if (part == ${PART.shirt} || part == ${PART.trousers}) p = shaped(p, vec2(look(2).a, look(3).a)); return (posed() * vec4(p, 1.0)).xyz * worn(); }`;

/** Somebody who came to watch: more bare heads and plain shirts than on the tee sheet. */
function fanLook(i: number): Look { const l = lookFor(900 + i), bare = i % 5 < 2; return { ...l, hat: bare ? 'none' : l.hat, pattern: i % 3 ? 0 : l.pattern, sleeve: i % 7 ? null : l.sleeve }; }

interface Batch { mesh: Mesh; at: InstancedBufferAttribute; who: InstancedBufferAttribute; hit: InstancedBufferAttribute; geometry: InstancedBufferGeometry }

/**
 * Draws the gallery around one hole: the people, who move in the shader so that hundreds cost the processor nothing,
 * and the ropes, stands, towers and boards put up for them.
 */
export class Gallery {
  readonly group = new Group();
  private readonly far: Batch; private readonly near: Batch; private readonly shade: Batch; private readonly looks: DataTexture;
  private readonly uniforms: Record<string, { value: unknown }>; private readonly ball = new Vector4(0, 0, 0, 1); private readonly mood = new Vector4(-99, 0, 0, 1); private readonly duck = new Vector4(0, 0, 0, -99);
  private fans: readonly Fan[] = []; private readonly hits = new Map<Fan, number>(); private readonly gone = new Set<Fan>(); private built: Group | null = null;
  private level = LEVELS.medium; private keen = 1; private due = 0; private readonly last = new Vector4(1e9, 0, 0, 0); private time = 0;
  /** The leaderboard by the green, and what is written on it. */
  private readonly face: CanvasTexture; private readonly paper: HTMLCanvasElement; private readonly sign: MeshStandardMaterial;
  /** Lets things that arrive later read the same shadows as everything else. */
  dress: (o: Group) => void = () => {};

  constructor(assets: GolferAssets, body: Body, poses: Poses, tumble: number) {
    const looks = this.looks = palette(Array.from({ length: FAN_LOOKS }, (_, i) => fanLook(i)));
    const u = this.uniforms = { uPoses: { value: poses.texture }, uLooks: { value: looks }, uTime: { value: 0 }, uTumble: { value: tumble }, uClips: { value: ACTS.map((a) => { const [from, n, s] = poses.span(a); return new Vector3(from, n, s); }) }, uBall: { value: this.ball }, uMood: { value: this.mood }, uDuck: { value: this.duck } };
    const cloth = clothes(u, POSE, 'gallery'), dark = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, side: DoubleSide });
    dark.onBeforeCompile = (s) => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${POSE}`).replace('#include <begin_vertex>', 'vec3 transformed = stood();'); }; dark.customProgramCacheKey = () => 'gallery-dark';
    const plain = lowFigure(assets, body, 3.5), fine = lowFigure(assets, body, 1.5), most = LEVELS.ultra.most, batch = (g: BufferGeometry, n: number): Batch => {
      const geometry = new InstancedBufferGeometry(); geometry.setIndex(g.index); for (const [k, a] of Object.entries(g.attributes)) geometry.setAttribute(k, a); geometry.instanceCount = 0;
      const make = (name: string, size: number) => { const a = new InstancedBufferAttribute(new Float32Array(n * size), size).setUsage(DynamicDrawUsage); geometry.setAttribute(name, a); return a; }, at = make('aAt', 4), who = make('aWho', 4), hit = make('aHit', 1), mesh = new Mesh(geometry, cloth); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.layers.set(1); this.group.add(mesh); return { mesh, at, who, hit, geometry };
    };
    this.far = batch(plain, most); this.near = batch(fine, LEVELS.ultra.near); this.shade = batch(plain, most); this.shade.mesh.castShadow = true; this.shade.mesh.receiveShadow = false; this.shade.mesh.layers.set(SHADE); this.shade.mesh.customDepthMaterial = dark;
    // Under WebGPU the sharp shadow map near the player is told to see them too.
    if (engine.gpu) this.shade.mesh.layers.enable(8);
    this.paper = document.createElement('canvas'); this.paper.width = 768; this.paper.height = 448; this.face = new CanvasTexture(this.paper); this.face.colorSpace = SRGBColorSpace; this.face.anisotropy = 8; this.sign = new MeshStandardMaterial({ map: this.face, roughness: 0.8 });
    this.group.visible = false;
  }
  /** Set while a camera is right in front of the crowd, when more of it needs the finer figure. */
  close = false;
  set quality(q: Quality) { this.level = LEVELS[q]; this.due = 0; }
  get triangles(): { far: number; near: number } { return { far: this.far.geometry.index!.count / 3, near: this.near.geometry.index!.count / 3 }; }
  get shown(): number { return this.far.geometry.instanceCount + this.near.geometry.instanceCount; }
  get out(): boolean { return this.group.visible; }

  /** People who are about whatever is being played. They are drawn with the crowd but are not part of it. */
  visitors: readonly Fan[] = []; private strangers = new Set<Fan>();
  /** Takes down whatever was up and puts up a hole's. */
  set(ground: Ground | null, course: Course, event: TourEvent): void {
    if (this.built) { this.group.remove(this.built); this.built.traverse((o) => { if (o instanceof Mesh) { o.geometry.dispose(); if (o.material !== this.sign) (o.material as MeshStandardMaterial).dispose(); } }); this.built = null; }
    this.strangers = new Set(this.visitors); this.fans = [...ground?.fans ?? [], ...this.visitors].sort((a, b) => a.first - b.first); this.hits.clear(); this.gone.clear(); this.group.visible = this.fans.length > 0; this.due = 0; this.mood.x = this.duck.w = -99; if (!ground) { this.shadows(); return; }
    this.built = furnish(ground, course, event, this.sign); this.dress(this.built); this.group.add(this.built); this.shadows();
  }
  /** How many of those who might come are here, from 0 to 1. True when it changed enough to show. */
  fill(k: number): boolean { if (Math.abs(k - this.keen) < 0.06) return false; this.keen = k; this.due = 0; this.shadows(); return true; }
  private here(f: Fan): boolean { return f.first <= this.keen && !this.gone.has(f); }
  /** Everybody who is here now. */
  get crowd(): Fan[] { return this.fans.filter((f) => this.here(f) && !this.strangers.has(f)); }
  /** Makes room round a ball for a swing, a view from behind and a way through ahead: people step to the edges, and empty chairs are left behind. True when anybody moved. */
  part(x: number, z: number, aim: number, height: (x: number, z: number) => number): boolean {
    const fx = Math.sin(aim), fz = -Math.cos(aim); let moved = false;
    for (const f of this.fans) {
      if (f.how === 'seat' || this.gone.has(f)) continue; const dx = f.x - x, dz = f.z - z, on = dx * fx + dz * fz, off = dz * fx - dx * fz, wide = on < -8 || on > 75 ? 0 : on < 0 ? 2.6 : 2.6 + on * 0.1; if (Math.abs(off) >= wide) continue; moved = true;
      if (f.how === 'chair') { this.gone.add(f); continue; } const to = Math.sign(off || 1) * (wide + 0.3 + ((f.first * 31) % 1) * 1.6); f.x = x + fx * on - fz * to; f.z = z + fz * on + fx * to; f.y = height(f.x, f.z);
    }
    if (moved) { this.due = 0; this.shadows(); } return moved;
  }
  /** Sends away anybody standing where something is about to be, such as a parked cart. */
  empty(x: number, z: number, r: number): boolean { let any = false; for (const f of this.fans) if (f.how !== 'seat' && !this.gone.has(f) && Math.hypot(f.x - x, f.z - z) < r) { this.gone.add(f); any = true; } if (any) { this.due = 0; this.shadows(); } return any; }
  /** Everybody within `r` of a spot who is on their feet or could be bumped into. */
  about(x: number, z: number, r: number): Fan[] { return this.group.visible ? this.fans.filter((f) => Math.abs(f.x - x) < r && Math.abs(f.z - z) < r && this.here(f) && !this.down(f)) : []; }

  /** They clap, and the keenest throw their arms up, for `seconds`. Both are shares of the crowd. */
  applaud(clap: number, cheer: number, seconds: number): void { this.mood.set(this.time + 0.15, clap, cheer, seconds); }
  /** Everybody within `r` of a ball about to land covers their head. */
  scatter(x: number, z: number, r: number): void { this.duck.set(x, z, r, this.time); }
  /** Knocks somebody over the way `vx, vz` points. */
  topple(f: Fan, vx: number, vz: number): void { if (this.down(f)) return; this.hits.set(f, this.time); f.yaw = Math.atan2(vx, vz); this.due = 0; }
  down(f: Fan): boolean { const t = this.hits.get(f); return t !== undefined && this.time - t < FALL + DOWN + RISE; }

  private write(b: Batch, i: number, f: Fan): void {
    const own = (f.first * 97.3 + f.x * 0.37) % 1, idle = f.how !== 'stands' ? 2 : own * 7 % 1 < 0.35 ? 1 : 0; b.at.setXYZW(i, f.x, f.y, f.z, f.yaw); b.who.setXYZW(i, f.look, idle, own < 0 ? own + 1 : own, f.tall); b.hit.setX(i, this.hits.get(f) ?? 0);
  }
  /** Everybody who throws a shadow, whichever way the eye is turned: the map is drawn once and kept. */
  private shadows(): void {
    const b = this.shade; let n = 0; for (const f of this.fans) { if (!this.here(f) || n >= this.level.most * 1.6 || n >= LEVELS.ultra.most) continue; this.write(b, n++, f); }
    b.geometry.instanceCount = n; b.mesh.visible = n > 0; b.at.needsUpdate = b.who.needsUpdate = b.hit.needsUpdate = true;
  }
  /** Moves time on, and picks who is drawn: those in view, and when there are too many, the closest half and a fair share of all the rest. */
  update(dt: number, ball: { x: number; y: number; z: number }, follow: boolean, camera: PerspectiveCamera): void {
    if (!this.group.visible) return; this.time += dt; this.uniforms.uTime.value = this.time; const k = Math.min(1, dt * 5); this.ball.x += (ball.x - this.ball.x) * k; this.ball.y += (ball.y - this.ball.y) * k; this.ball.z += (ball.z - this.ball.z) * k; this.ball.w += ((follow ? 1 : 0.35) - this.ball.w) * Math.min(1, dt * 2);
    const m = camera.matrixWorld.elements, e = camera.position, yaw = Math.atan2(-m[8], -m[10]), l = this.last; this.due -= dt;
    if (this.due > 0 && Math.hypot(e.x - l.x, e.z - l.y) < 4 && Math.abs(Math.atan2(Math.sin(yaw - l.z), Math.cos(yaw - l.z))) < 0.12 && Math.abs(camera.fov - l.w) < 4) return;
    this.due = 0.5; l.set(e.x, e.z, yaw, camera.fov);
    // A wide wedge in front of the eye, so that a turning camera never finds a gap.
    const half = Math.min(1.5, Math.atan(Math.tan((camera.fov * Math.PI) / 360) * Math.max(1, camera.aspect)) + 0.24), fx = Math.sin(yaw), fz = Math.cos(yaw), lens = camera.fov / 50, seen: { f: Fan; d: number }[] = [], level = Math.abs(m[9]) > 0.75;
    for (const f of this.fans) { if (!this.here(f)) continue; const dx = f.x - e.x, dz = f.z - e.z, d = Math.hypot(dx, dz); if (d * lens > 420) continue; if (!level && d > 7 && Math.acos(Math.max(-1, Math.min(1, (dx * fx + dz * fz) / d))) > half + 2 / d) continue; seen.push({ f, d }); }
    const { most } = this.level, near = this.close ? LEVELS.ultra.near : this.level.near; seen.sort((a, b) => a.d - b.d); if (seen.length > most) { const rest = seen.splice(most >> 1).sort((a, b) => a.f.first - b.f.first); seen.push(...rest.slice(0, most - seen.length)); } let n = 0, q = 0;
    for (const { f, d } of seen) if (n < near && d * lens < 30) this.write(this.near, n++, f); else this.write(this.far, q++, f);
    for (const [b, c] of [[this.near, n], [this.far, q]] as const) { b.geometry.instanceCount = c; b.mesh.visible = c > 0; b.at.needsUpdate = b.who.needsUpdate = b.hit.needsUpdate = true; }
  }

  /** Writes up the leaders on the board by the green. */
  post(event: TourEvent, rows: readonly { place: string; name: string; total: string; thru: string; you: boolean }[]): void {
    const g = this.paper.getContext('2d')!, w = this.paper.width, h = this.paper.height, local = event.tier === 'local', major = event.tier === 'major', ink = local ? '#1d2a55' : major ? '#17231b' : event.ink;
    g.fillStyle = local ? '#fbfbf7' : major ? '#f3f2ea' : event.main; g.fillRect(0, 0, w, h); g.textBaseline = 'middle'; const head = 74, line = (h - head - 14) / 7, hand = local ? '"Comic Sans MS", "Marker Felt", cursive' : event.classic ? CLASSIC : 'Archivo Variable, Arial, sans-serif';
    g.fillStyle = major ? event.main : local ? '#c22026' : event.mark; g.textAlign = 'center'; g.font = `800 ${local ? 44 : 40}px ${hand}`; g.fillText(local ? 'Scores' : event.classic ? 'L E A D E R S' : major ? 'LEADERS' : event.name.replace(/^The /, '').toUpperCase(), w / 2, head / 2 + 4, w - 40);
    rows.slice(0, 7).forEach((r, i) => {
      const y = head + (i + 0.5) * line; g.strokeStyle = major ? '#9aa39b' : local ? '#c9ccd6' : 'rgba(255,255,255,.22)'; g.lineWidth = 2; g.beginPath(); g.moveTo(22, y - line / 2); g.lineTo(w - 22, y - line / 2); g.stroke(); if (r.you) { g.fillStyle = major ? '#f6e27a' : local ? '#ffe98a' : 'rgba(255,255,255,.2)'; g.fillRect(14, y - line / 2 + 2, w - 28, line - 4); }
      const f = Math.round(line * 0.62); g.font = `700 ${f}px ${hand}`; g.fillStyle = ink; g.textAlign = 'left'; g.fillText(r.place, 30, y + 2, 74); g.fillText(r.name, 118, y + 2, w - 370); g.textAlign = 'right'; g.fillStyle = r.total.startsWith('-') || r.total.startsWith('−') ? (local || major ? '#c22026' : '#ff9f87') : ink; g.fillText(r.total, w - 150, y + 2); g.fillStyle = ink; g.globalAlpha = 0.7; g.fillText(r.thru, w - 34, y + 2); g.globalAlpha = 1;
    });
    this.face.needsUpdate = true;
  }
  dispose(): void { this.looks.dispose(); this.face.dispose(); this.sign.dispose(); this.shade.mesh.customDepthMaterial?.dispose(); }
}

/** Ropes, chairs, stands, towers, tents and boards, merged into a few meshes. */
function furnish(g: Ground, c: Course, e: TourEvent, sign: MeshStandardMaterial): Group {
  const kit = new Kit(), group = new Group(), main = Number.parseInt(e.main.slice(1), 16), mark = Number.parseInt(e.mark.slice(1), 16), steel = 0xb9bdc0, posts = e.tier === 'major' ? main : 0xe9e7df, rope = e.tier === 'major' ? 0xe6e2cf : 0xf0d23c;
  for (const run of g.ropes) for (let i = 0; i < run.length; i++) {
    const p = run[i], q = run[i + 1], y = c.height(p.x, p.z); kit.at(p.x, y, p.z, 0).pole(0, 0, -0.1, 0.95, 0.016, posts, 5); if (!q) continue;
    // Two straight pieces with a sag in the middle.
    const y2 = c.height(q.x, q.z), l = Math.hypot(q.x - p.x, q.z - p.z), a = Math.atan2(q.x - p.x, q.z - p.z), mx = (p.x + q.x) / 2, mz = (p.z + q.z) / 2, top = 0.88, my = Math.max((y + y2) / 2 + top - 0.05 - l * 0.012, c.height(mx, mz) + 0.4), s = Math.sin(a), k = Math.cos(a), piece = (x0: number, h0: number, z0: number, x1: number, h1: number, z1: number) => { const r = 0.011; kit.at(0, 0, 0, 0).faces([[[x0 - k * r, h0, z0 + s * r], [x1 - k * r, h1, z1 + s * r], [x1, h1 + r * 1.7, z1], [x0, h0 + r * 1.7, z0]], [[x0, h0 + r * 1.7, z0], [x1, h1 + r * 1.7, z1], [x1 + k * r, h1, z1 - s * r], [x0 + k * r, h0, z0 - s * r]], [[x0 + k * r, h0, z0 - s * r], [x1 + k * r, h1, z1 - s * r], [x1 - k * r, h1, z1 + s * r], [x0 - k * r, h0, z0 + s * r]]], rope); };
    piece(p.x, y + top, p.z, mx, my, mz); piece(mx, my, mz, q.x, y2 + top, q.z);
  }
  const CLOTH = [0x23364f, 0x2f6b4a, 0xb9322c, 0x3a3d42, 0xd8c9a2];
  g.fans.forEach((f, i) => {
    if (f.how !== 'chair') return; const colour = CLOTH[i % CLOTH.length]; kit.at(f.x, f.y, f.z, f.yaw).box(-0.27, 0.27, 0.4, 0.43, -0.24, 0.24, colour); kit.faces([[[-0.27, 0.42, -0.24], [0.27, 0.42, -0.24], [0.27, 0.92, -0.4], [-0.27, 0.92, -0.4]], [[0.27, 0.42, -0.26], [-0.27, 0.42, -0.26], [-0.27, 0.92, -0.42], [0.27, 0.92, -0.42]]], colour);
    for (const x of [-0.28, 0.28]) kit.pole(x, 0.24, 0, 0.62, 0.011, 0x2b2d30, 5).pole(x, -0.26, 0, 0.92, 0.011, 0x2b2d30, 5).box(x - 0.03, x + 0.03, 0.61, 0.64, -0.3, 0.26, 0x2b2d30);
  });
  for (const s of g.stands) {
    const W = s.wide / 2, rise = 0.42, tread = 0.82; kit.at(s.x, s.y, s.z, s.yaw);
    for (let r = 0; r < s.rows; r++) { const y = 0.7 + r * rise, z = -r * tread; kit.box(-W, W, y - 0.06, y, z - tread, z, 0x9b9fa2).box(-W, W, y - rise, y - 0.06, z - 0.03, z, e.tier === 'regional' ? steel : main); kit.box(-W + 0.1, W - 0.1, y + 0.38, y + 0.43, z - 0.58, z - 0.26, e.tier === 'regional' ? 0xc9cdd0 : 0xe9e7df); }
    const top = 0.7 + (s.rows - 1) * rise, back = -s.rows * tread; kit.box(-W, W, 0.3, 1.32, 0.33, 0.36, main).box(-W, W, 0.64, 0.7, 0, 0.36, 0x9b9fa2); // Room for the feet of the front row.
    // The skirt down to whatever ground there is, and rails round the top.
    kit.box(-W, W, -3.2, top, back - 0.05, back, main); for (const x of [-W, W]) for (let r = 0; r < s.rows; r++) kit.box(x - 0.03, x + 0.03, -3.2, 0.7 + r * rise, -(r + 1) * tread, -r * tread, main); kit.box(-W, W, -3.2, 0.64, 0.28, 0.33, main); for (const x of [-W, W]) kit.box(x - 0.03, x + 0.03, -3.2, 1.32, 0, 0.36, main);
    kit.box(-W, W, top + 0.95, top + 1, back - 0.05, back, steel).box(-W, W, top + 0.5, top + 0.53, back - 0.05, back, steel); for (let x = -W; x <= W + 0.01; x += s.wide / Math.round(s.wide / 2)) kit.box(x - 0.025, x + 0.025, top, top + 1, back - 0.06, back - 0.01, steel);
    for (const x of [-W, W]) for (let r = 0; r < s.rows; r += 2) kit.box(x - 0.025, x + 0.025, 0.7 + r * rise, 1.65 + r * rise, -r * tread - 0.05, -r * tread, steel);
    if (e.tier === 'major') for (let i = 0; i < 5; i++) { const x = -W + (i + 0.5) * (s.wide / 5); kit.pole(x, back, top, top + 3.2, 0.03, 0xe9e7df, 6).box(x, x + 1.1, top + 2.5, top + 3.15, back - 0.01, back + 0.01, i % 2 ? mark : main); }
  }
  const at = (p: Place) => kit.at(p.x, p.y, p.z, p.yaw);
  if (g.tower) {
    const H = e.tier === 'regional' ? 3.4 : 5.6; at(g.tower); for (const x of [-1, 1]) for (const z of [-1, 1]) kit.pole(x, z, -0.6, H + 1.05, 0.03, steel, 6); for (let y = 0.2; y < H; y += 1.4) for (const k of [-1, 1]) kit.box(-1, 1, y, y + 0.04, k - 0.02, k + 0.02, steel).box(k - 0.02, k + 0.02, y, y + 0.04, -1, 1, steel);
    kit.box(-1.1, 1.1, H - 0.08, H, -1.1, 1.1, 0x7d6a4c).box(-1.05, 1.05, H + 0.1, H + 1, 1, 1.03, main).box(-1.05, 1.05, H + 1, H + 1.05, -1.03, -1, steel).box(-1.4, 1.4, H + 2.2, H + 2.26, -1.4, 1.4, main); for (const x of [-1, 1]) for (const z of [-1, 1]) kit.pole(x, z, H + 1, H + 2.2, 0.025, steel, 6);
    kit.box(-0.16, 0.16, H + 1.15, H + 1.45, -0.2, 0.55, 0x1c1d20).pole(0, 0, H, H + 1.15, 0.05, 0x1c1d20, 8).box(-0.11, 0.11, H + 1.19, H + 1.41, 0.55, 0.95, 0x2b2d31);
  }
  if (g.tripod) { at(g.tripod).pole(0, 0, 0.55, 1.42, 0.014, 0x1c1d20, 6); for (const a of [0, 2.1, 4.2]) { const x = Math.sin(a) * 0.36, z = Math.cos(a) * 0.36; kit.faces([[[x - 0.012, 0, z], [x + 0.012, 0, z], [0.012, 0.7, 0], [-0.012, 0.7, 0]], [[x + 0.012, 0, z], [x - 0.012, 0, z], [-0.012, 0.7, 0], [0.012, 0.7, 0]]], 0x1c1d20); } kit.box(-0.08, 0.08, 1.42, 1.51, 0, 0.012, 0x0c0d10).box(-0.076, -0.05, 1.475, 1.5, 0.012, 0.018, 0x59606a); }
  if (g.tent) { at(g.tent); for (const x of [-1.5, 1.5]) for (const z of [-1.5, 1.5]) kit.pole(x, z, -0.2, 2.1, 0.02, 0xe9e7df, 6); kit.hip(3.1, 3.1, 2.1, 2.95, 0, 0, 0x1f5fa8).box(-1.55, 1.55, 1.9, 2.1, 1.54, 1.55, 0x1f5fa8).box(-1.55, 1.55, 1.9, 2.1, -1.55, -1.54, 0x1f5fa8); kit.box(-0.9, 0.9, 0.7, 0.74, -0.35, 0.35, 0xdedcd2); for (const x of [-0.8, 0.8]) kit.box(x - 0.02, x + 0.02, 0, 0.7, -0.3, 0.3, 0x8b8f94); kit.box(0.2, 0.75, 0.74, 1.08, -0.18, 0.18, 0xc22026).box(0.2, 0.75, 1.08, 1.13, -0.19, 0.19, 0xf4f3ec); for (let i = 0; i < 4; i++) kit.pole(-0.7 + i * 0.2, 0.05, 0.74, 0.96, 0.03, [0xf2c230, 0x3f9ae0, 0x2f6b4a, 0xe9e7df][i], 7); }
  const board = g.board, small = e.tier === 'local', w = small ? 1.3 : e.tier === 'regional' ? 3.4 : 5.4, up = small ? 0.75 : e.tier === 'regional' ? 1.1 : 1.9;
  if (board) {
    const h = (w * 448) / 768; at(board).box(-w / 2 - 0.06, w / 2 + 0.06, up - 0.06, up + h + 0.06, -0.09, -0.02, small ? 0x9a9da0 : e.tier === 'major' ? main : 0x2b2d30); for (const x of [-0.42, 0.42]) kit.box(x * w - 0.05, x * w + 0.05, -1, up, -0.08, -0.03, small ? 0x9a9da0 : e.tier === 'major' ? main : 0x2b2d30);
    const face = new Mesh(new PlaneGeometry(w, h), sign), s = Math.sin(board.yaw), k = Math.cos(board.yaw); face.position.set(board.x + s * 0.005, board.y + up + h / 2, board.z + k * 0.005); face.rotation.y = board.yaw; face.receiveShadow = true; group.add(face);
  }
  if (g.banner) {
    const paper = document.createElement('canvas'); paper.width = 512; paper.height = 128; const q = paper.getContext('2d')!; q.fillStyle = '#ffffff'; q.fillRect(0, 0, 512, 128); q.fillStyle = '#c22026'; q.fillRect(0, 0, 512, 12); q.fillRect(0, 116, 512, 12); q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillStyle = '#1d2a55'; q.font = '800 44px Archivo Variable, Arial, sans-serif'; q.fillText(e.name.replace(/^The /, ''), 256, 66, 480);
    const t = new CanvasTexture(paper); t.colorSpace = SRGBColorSpace; const sheet = new Mesh(new PlaneGeometry(3.4, 0.85), new MeshStandardMaterial({ map: t, roughness: 0.7, side: DoubleSide })); sheet.position.set(g.banner.x, g.banner.y + 1.15, g.banner.z); sheet.rotation.y = g.banner.yaw; sheet.castShadow = sheet.receiveShadow = true; group.add(sheet); sheet.material.addEventListener('dispose', () => t.dispose()); at(g.banner); for (const x of [-1.75, 1.75]) kit.pole(x, 0, -0.2, 1.75, 0.025, 0x8b8f94, 6);
  }
  const made = kit.build().children; if (made.length) group.add(...made); return group; // A hole in a stadium may have nothing to put up.
}
