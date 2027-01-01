import {
  BufferAttribute, BufferGeometry, CanvasTexture, CircleGeometry, Color, CylinderGeometry, DoubleSide, Group, InstancedMesh, Matrix4, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, RingGeometry, ShaderMaterial, SphereGeometry, Vector3, type Texture,
} from 'three';
import type { Course } from '../course/course';
import { BALL_RADIUS, HOLE_DEPTH, HOLE_RADIUS, PIN_HEIGHT, PIN_RADIUS } from '../physics/types';
import { port } from './port';

/**
 * The least width, in screen pixels, that a thing is drawn at `d` metres. A pin or a ball seen true to size is soon thinner than a pixel and
 * flickers or is lost, so each has a floor. The floor narrows with distance too, or far things look enormous.
 */
export const leastWidth = (d: number, full: number, near: number, least: number): number => Math.max(least, Math.min(full, full * (near / Math.max(d, 1e-3)) ** 0.45));
export const pinPixels = (d: number): number => leastWidth(d, 1.1, 20, 0.6);
export const ballPixels = (d: number): number => leastWidth(d, 4.2, 6, 1.2);

export class Flag {
  readonly group = new Group();
  private readonly cloth: Mesh;
  private readonly stick: Mesh;
  /** The lined hole. Not drawn where it would be a speck smaller than half a pixel. */
  private readonly hole: Mesh[];
  private readonly time = { value: 0 };
  private readonly wind = { value: 0.5 };
  /** 1 where the cloth is checkered in white. */
  private readonly checks = { value: 0 };

  constructor() {
    const stick = this.stick = new Mesh(new CylinderGeometry(PIN_RADIUS, PIN_RADIUS, PIN_HEIGHT + HOLE_DEPTH, 12), new MeshStandardMaterial({ color: 0xf2efe2, roughness: 0.35 }));
    stick.position.y = (PIN_HEIGHT - HOLE_DEPTH) / 2; stick.castShadow = true;
    const g = new PlaneGeometry(0.5, 0.34, 16, 8); g.translate(0.25, 0, 0);
    const m = new MeshStandardMaterial({ color: 0xc92f25, side: DoubleSide, roughness: 0.8 });
    m.onBeforeCompile = (s) => {
      s.uniforms.uTime = this.time; s.uniforms.uWind = this.wind; s.uniforms.uChecks = this.checks;
      s.vertexShader = s.vertexShader.replace('#include <common>', /* glsl */`#include <common>
uniform float uTime, uWind;
varying vec2 vCloth;
// A travelling fold with secondary diagonal creases; the hoist remains attached to the pole.
vec3 clothAt(vec3 p) {
  float k = p.x / 0.5, w = 0.4 + uWind;
  float primaryWave = sin(p.x * 13.0 - uTime * (5.0 + 7.0 * uWind) + p.y * 2.5);
  float wrinkle = sin(p.x * 24.0 + p.y * 12.0 - uTime * (3.0 + uWind * 2.0));
  return vec3(p.x * mix(0.45, 1.0, uWind), p.y - k*k*0.30*(1.0-uWind) - 0.012*k*sin(p.x*9.0-uTime*5.0), p.z + k*w*(0.050*primaryWave+0.010*wrinkle));
}`)
        .replace('#include <beginnormal_vertex>', /* glsl */`#include <beginnormal_vertex>
vec3 clothPoint = clothAt(position);
objectNormal = normalize(cross(clothAt(position + vec3(0.001,0.0,0.0))-clothPoint, clothAt(position + vec3(0.0,0.001,0.0))-clothPoint));`)
        .replace('#include <begin_vertex>', 'vec3 transformed = clothAt(position); vCloth = position.xy;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vCloth; uniform float uChecks;')
        .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
vec2 square = floor(vCloth * vec2(10.0, 11.76) + 40.0);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86), uChecks * mod(square.x + square.y, 2.0));
vec2 thread = vCloth * 1100.0;
float weave = (sin(thread.x)*sin(thread.y))*exp(-max(fwidth(thread.x),fwidth(thread.y)));
float hem = max(smoothstep(0.485,0.498,vCloth.x),smoothstep(0.155,0.167,abs(vCloth.y)));
diffuseColor.rgb *= (0.96 + 0.045*weave)*(1.0-0.14*hem);`);
    };
    port(m, 'flag', { time: this.time, wind: this.wind, checks: this.checks });
    this.cloth = new Mesh(g, m); this.cloth.position.y = PIN_HEIGHT - 0.2; this.cloth.castShadow = true; this.cloth.userData.moves = true;
    const cup = new Mesh(new CylinderGeometry(HOLE_RADIUS, HOLE_RADIUS, HOLE_DEPTH, 32, 1, true), new MeshStandardMaterial({ color: 0xd9d6cc, side: DoubleSide, roughness: 0.6 }));
    cup.position.y = -HOLE_DEPTH / 2 - 0.018;
    const base = new Mesh(new CircleGeometry(HOLE_RADIUS, 32), new MeshBasicMaterial({ color: 0x12110e }));
    base.rotation.x = -Math.PI / 2; base.position.y = -HOLE_DEPTH;
    // Soil showing between the liner and the turf.
    const lip = new Mesh(new CylinderGeometry(HOLE_RADIUS, HOLE_RADIUS, 0.03, 32, 1, true), new MeshStandardMaterial({ color: 0x4a3826, side: DoubleSide, roughness: 1 }));
    lip.position.y = -0.012;
    this.hole = [cup, base, lip]; this.group.add(stick, this.cloth, ...this.hole);
  }
  /** `colour` replaces the course's own flag. */
  place(course: Course, p: { x: number; z: number; bare?: boolean }, colour?: string): void {
    const { flag = '#c92f25', stick = '#f2efe2', checks } = course.data.look ?? {}; this.checks.value = checks && !colour ? 1 : 0;
    (this.cloth.material as MeshStandardMaterial).color.set(colour ?? flag); (this.stick.material as MeshStandardMaterial).color.set(stick);
    this.group.position.set(p.x, course.height(p.x, p.z), p.z); this.group.visible = !p.bare;
  }
  /** `pixel` is the size of a screen pixel at one metre, used to keep the flag visible from the tee. */
  update(time: number, windX: number, windZ: number, eye: Vector3, pixel: number): void {
    const d = eye.distanceTo(this.group.position);
    const thick = Math.max(1, (pinPixels(d) * pixel * d) / (2 * PIN_RADIUS)), seen = HOLE_RADIUS * 2 > pixel * d * 0.5; for (const m of this.hole) m.visible = seen;
    this.stick.scale.set(thick, 1, thick);
    // The cloth is close to its real size: only a little larger far off, to show its colour.
    this.cloth.scale.setScalar(Math.min(1.3, Math.max(1, d / 110)));
    this.time.value = time; this.wind.value = Math.min(1, 0.15 + Math.hypot(windX, windZ) / 7);
    this.cloth.rotation.y = Math.atan2(-windZ, windX) + Math.sin(time * 0.7) * 0.12;
  }
}

/**
 * How long the ball's painted shadow is and how far from the ball its middle lies, for a sun whose shadows run `cot` metres for every metre of height. A low sun
 * draws it out, but while the ball is on the ground the dark middle still reaches under it. Only height above the ground parts the two.
 */
export function ballShadow(cot: number, size: number, radius: number, lift: number): { long: number; away: number } {
  const long = size * Math.min(3.2, Math.max(1.45, cot * 0.5));
  return { long, away: lift * cot + Math.min(radius * 0.6 * cot, long * 0.22) };
}

export class BallView {
  readonly group = new Group();
  readonly mesh: Mesh;
  private readonly shadow: Mesh;
  constructor(private readonly course: Course, private readonly sun: Vector3) {
    this.mesh = new Mesh(new SphereGeometry(BALL_RADIUS, 40, 28), new MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.32, normalMap: dimples(), envMapIntensity: 1 }));
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d')!, g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(0,0,0,.85)'); g.addColorStop(0.5, 'rgba(0,0,0,.55)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    this.shadow = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: new CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }));
    this.shadow.rotation.order = 'YXZ'; this.shadow.renderOrder = 1;
    this.mesh.userData.dry = true; this.mesh.layers.set(1); this.shadow.layers.set(1);
    // After dark a ball keeps a little light of its own, to be followed by.
    if (course.data.look?.night) (this.mesh.material as MeshStandardMaterial).emissive.setScalar(0.3);
    this.group.add(this.mesh, this.shadow);
  }
  /** In snow one plays an orange ball, to find it again. */
  seen(snow: boolean): void { (this.mesh.material as MeshStandardMaterial).color.set(snow ? 0xff6a1a : 0xf4f4f0); }
  update(pos: { x: number; y: number; z: number }, vel: { x: number; z: number }, dt: number, camera: Vector3, fov: number, viewHeight: number): void {
    const m = this.mesh;
    m.position.set(pos.x, pos.y, pos.z);
    const speed = Math.hypot(vel.x, vel.z);
    if (speed > 0.01) m.rotateOnWorldAxis(AXIS.set(vel.z / speed, 0, -vel.x / speed), (speed / BALL_RADIUS) * Math.min(dt, 0.02));
    // Never let the ball shrink to nothing, or it cannot be followed.
    const d = camera.distanceTo(m.position), pixel = (2 * Math.tan((fov * Math.PI) / 360) * d) / viewHeight;
    const k = Math.max(1, (ballPixels(d) * pixel) / (2 * BALL_RADIUS));
    m.scale.setScalar(k);
    const ground = this.course.height(pos.x, pos.z), lift = Math.max(0, pos.y - BALL_RADIUS - ground);
    const s = this.sun, size = BALL_RADIUS * 2.7 * k + lift * 0.03, flat = Math.hypot(s.x, s.z), { long, away } = ballShadow(flat / s.y, size, BALL_RADIUS * k, lift);
    this.shadow.visible = lift < 25;
    const sx = pos.x - (flat > 0 ? s.x / flat : 0) * away, sz = pos.z - (flat > 0 ? s.z / flat : 0) * away;
    this.shadow.position.set(sx, this.course.height(sx, sz) + 0.004, sz);
    this.shadow.rotation.set(-Math.PI / 2, Math.atan2(s.x, s.z), 0);
    this.shadow.scale.set(size, long, 1);
    (this.shadow.material as MeshBasicMaterial).opacity = Math.max(0.12, 0.9 - lift * 0.12);
  }
}
const AXIS = new Vector3();

function dimples(): Texture {
  const w = 512, h = 256, c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d')!, img = ctx.createImageData(w, h);
  const n = 332, pts = Array.from({ length: n }, (_, i) => { const y = 1 - (2 * i + 1) / n, r = Math.sqrt(1 - y * y), a = i * 2.39996; return [Math.cos(a) * r, y, Math.sin(a) * r]; });
  for (let j = 0, o = 0; j < h; j++) for (let i = 0; i < w; i++, o += 4) {
    const t = (j / h) * Math.PI, p = (i / w) * Math.PI * 2;
    const d = [-Math.cos(p) * Math.sin(t), Math.cos(t), Math.sin(p) * Math.sin(t)];
    let best = -1, bi = 0;
    const guess = Math.round(((1 - d[1]) * n - 1) / 2);
    for (let k = Math.max(0, guess - 40); k < Math.min(n, guess + 40); k++) { const q = pts[k], s = q[0] * d[0] + q[1] * d[1] + q[2] * d[2]; if (s > best) { best = s; bi = k; } }
    const ang = Math.acos(Math.min(1, best)) / 0.088, q = pts[bi];
    let nx = 0, ny = 0;
    if (ang < 1) {
      const e = [Math.sin(p), 0, Math.cos(p)], u = [Math.cos(p) * Math.cos(t), Math.sin(t), -Math.sin(p) * Math.cos(t)];
      const dx = [d[0] - q[0], d[1] - q[1], d[2] - q[2]], k = Math.sin(ang * Math.PI) * 9;
      nx = -(dx[0] * e[0] + dx[1] * e[1] + dx[2] * e[2]) * k; ny = -(dx[0] * u[0] + dx[1] * u[1] + dx[2] * u[2]) * k;
    }
    const l = Math.hypot(nx, ny, 1);
    img.data[o] = (nx / l * 0.5 + 0.5) * 255; img.data[o + 1] = (ny / l * 0.5 + 0.5) * 255; img.data[o + 2] = (0.5 / l + 0.5) * 255; img.data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new CanvasTexture(c); t.wrapS = RepeatWrapping; t.anisotropy = 8;
  return t;
}

export function teeMarkers(course: Course): InstancedMesh {
  const colours: Record<string, number> = { back: 0x1f4fa8, middle: 0xf0efe8, front: 0xb3261e }, spots = course.holes.flatMap((h) => h.tees.map((t) => ({ ...t, aim: h.heading(t) })));
  const mesh = new InstancedMesh(new SphereGeometry(0.05, 16, 10), new MeshStandardMaterial({ roughness: 0.4 }), spots.length * 2), at = new Matrix4(), tint = new Color();
  spots.forEach((t, i) => [-1, 1].forEach((s, k) => {
    const x = t.x + Math.cos(t.aim) * s * 1.9 + Math.sin(t.aim) * 0.7, z = t.z + Math.sin(t.aim) * s * 1.9 - Math.cos(t.aim) * 0.7;
    mesh.setMatrixAt(i * 2 + k, at.makeTranslation(x, course.height(x, z) + 0.042, z)); mesh.setColorAt(i * 2 + k, tint.set(colours[t.id]));
  }));
  mesh.castShadow = true; mesh.frustumCulled = false;
  return mesh;
}

const WHITE = '#fff7e6';
/** Fading ribbon behind a shot in the air. */
export class Tracer {
  readonly mesh: Mesh;
  private readonly points: Vector3[] = [];
  private readonly pos = new Float32Array(MAX * 2 * 3);
  private readonly fade = new Float32Array(MAX * 2);
  private readonly material: ShaderMaterial;
  constructor() {
    const g = new BufferGeometry(), index: number[] = [];
    for (let i = 0; i < MAX - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    g.setAttribute('position', new BufferAttribute(this.pos, 3)); g.setAttribute('aFade', new BufferAttribute(this.fade, 1));
    g.setIndex(index);
    this.material = new ShaderMaterial({
      transparent: true, depthWrite: false, side: DoubleSide, uniforms: { uOpacity: { value: 1 }, uColour: { value: new Color(WHITE) } },
      vertexShader: 'attribute float aFade; varying float vF; void main(){ vF=aFade; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'uniform float uOpacity; uniform vec3 uColour; varying float vF; void main(){ gl_FragColor=vec4(uColour,vF*uOpacity); }',
    });
    port(this.material, 'tracer', this.material.uniforms);
    this.mesh = new Mesh(g, this.material); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.mesh.layers.set(1);
  }
  reset(): void { this.points.length = 0; this.mesh.visible = false; }
  /** Television draws the flight in its own colour. Left out, it is the usual chalk white. */
  set colour(c: string | null) { const k = this.material.uniforms.uColour.value as Color; k.set(c ?? WHITE); if (!c) k.convertLinearToSRGB(); }
  add(p: { x: number; y: number; z: number }): void {
    const last = this.points[this.points.length - 1];
    if (last && last.distanceToSquared(p as Vector3) < 0.36) return;
    if (this.points.length < MAX) this.points.push(new Vector3(p.x, p.y, p.z));
  }
  set opacity(v: number) { this.material.uniforms.uOpacity.value = v; this.mesh.visible = v > 0.01 && this.points.length > 1; }
  update(eye: Vector3, scale: number): void {
    const n = this.points.length;
    if (n < 2) { this.mesh.visible = false; return; }
    this.mesh.visible = true;
    const dir = new Vector3(), side = new Vector3(), to = new Vector3();
    for (let i = 0; i < n; i++) {
      const p = this.points[i];
      dir.subVectors(this.points[Math.min(n - 1, i + 1)], this.points[Math.max(0, i - 1)]);
      to.subVectors(eye, p); const d = to.length();
      side.crossVectors(dir, to).normalize().multiplyScalar(d * scale);
      this.pos.set([p.x + side.x, p.y + side.y, p.z + side.z, p.x - side.x, p.y - side.y, p.z - side.z], i * 6);
      this.fade[i * 2] = this.fade[i * 2 + 1] = 0.75 * Math.min(1, i / 6) * (0.25 + 0.75 * (i / n));
    }
    const g = this.mesh.geometry;
    g.setDrawRange(0, (n - 1) * 6); g.getAttribute('position').needsUpdate = true; g.getAttribute('aFade').needsUpdate = true;
  }
}
const MAX = 700;

/** For paint on the ground that stands still. See-through things count as moving where frames are blended, so they are drawn in one place while the ground shifts under them, and a thin line flickered. */
const PAINT = { userData: { painted: true } };
/** For paint that runs over the ground, which cannot shift with it: lifted, or the two would take turns in front. */
const OVER = { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -4 };
/** Target ring, aim line, predicted roll and the shot-pattern dots, all laid on the ground. */
export class AimGuide {
  readonly group = new Group();
  private readonly ring: Mesh;
  private readonly line: Mesh;
  private readonly path: Mesh;
  private readonly dots: InstancedMesh;
  private readonly flight: InstancedMesh;
  private dotSize = 0.3;
  private readonly white = new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, ...PAINT, side: DoubleSide });
  constructor(private readonly course: Course) {
    const ringG = new RingGeometry(0.86, 1, 56); ringG.rotateX(-Math.PI / 2);
    this.ring = new Mesh(ringG, this.white);
    this.line = new Mesh(strip(LINE), new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false, ...PAINT, side: DoubleSide }));
    this.path = new Mesh(strip(PATH), new MeshBasicMaterial({ color: 0xffd34d, transparent: true, opacity: 0.8, depthWrite: false, ...PAINT, side: DoubleSide }));
    const dot = new CircleGeometry(1, 14); dot.rotateX(-Math.PI / 2);
    this.dots = new InstancedMesh(dot, new MeshBasicMaterial({ transparent: true, opacity: 0.8, depthWrite: false, ...PAINT }), 64);
    this.dots.setColorAt(0, new Color());
    this.flight = new InstancedMesh(new SphereGeometry(1, 8, 6), new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false, ...PAINT }), ARC); this.flight.count = 0;
    for (const m of [this.ring, this.line, this.path, this.dots, this.flight]) { m.renderOrder = 4; m.frustumCulled = false; m.layers.set(1); }
    this.group.add(this.ring, this.line, this.path, this.dots, this.flight);
  }
  /** The planned flight as beads in the air, evenly spaced. */
  arc(points: { x: number; y: number; z: number }[] | null): void {
    const n = points?.length ?? 0; this.flight.count = n > 2 ? ARC : 0; if (!points || n <= 2) return;
    const far = [0]; for (let i = 1; i < n; i++) far.push(far[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y, points[i].z - points[i - 1].z));
    const at = new Matrix4();
    for (let k = 0, i = 1; k < ARC; k++) {
      const want = (far[n - 1] * (k + 0.7)) / (ARC + 0.4); while (i < n - 1 && far[i] < want) i++;
      const t = (want - far[i - 1]) / Math.max(1e-6, far[i] - far[i - 1]), a = points[i - 1], b = points[i], size = 0.0026 * (3.6 + want);
      this.flight.setMatrixAt(k, at.makeScale(size, size, size).setPosition(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t));
    }
    this.flight.instanceMatrix.needsUpdate = true;
  }
  clearDots(): void { this.dots.count = 0; }
  addDot(p: { x: number; z: number }, wet: boolean): void {
    const i = this.dots.count; if (i >= 64) return;
    const level = this.course.waterLevel(p.x, p.z);
    const y = Math.max(this.course.height(p.x, p.z), wet ? level : -1e9) + 0.05;
    this.dots.setMatrixAt(i, new Matrix4().makeScale(this.dotSize, 1, this.dotSize).setPosition(p.x, y, p.z));
    this.dots.setColorAt(i, new Color(wet ? 0xff6b52 : 0xffffff));
    this.dots.count = i + 1; this.dots.instanceMatrix.needsUpdate = true; this.dots.instanceColor!.needsUpdate = true;
  }
  aim(from: { x: number; z: number }, to: { x: number; z: number }, size: number, width: number): void {
    const y = this.course.height(to.x, to.z) + 0.06;
    this.ring.position.set(to.x, Math.max(y, this.course.waterLevel(to.x, to.z) + 0.05), to.z); this.ring.scale.setScalar(size);
    const pts = Array.from({ length: LINE }, (_, i) => { const t = 0.03 + 0.97 * (i / (LINE - 1)); return { x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t }; });
    this.drape(this.line, pts, width, true);
    this.dotSize = Math.max(0.1, Math.hypot(to.x - from.x, to.z - from.z) * 0.0034);
  }
  roll(points: { x: number; z: number }[] | null): void {
    this.path.visible = !!points && points.length > 2;
    if (points && points.length > 2) this.drape(this.path, points.slice(0, PATH), 0.014);
  }
  /** With `perspective`, the strip widens with distance so it looks even on screen. */
  private drape(mesh: Mesh, pts: { x: number; z: number }[], base: number, perspective = false): void {
    const attr = mesh.geometry.getAttribute('position') as BufferAttribute, n = pts.length;
    for (let i = 0; i < n; i++) {
      const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      const width = perspective ? base * (3 + Math.hypot(p.x - pts[0].x, p.z - pts[0].z)) : base;
      const y = Math.max(this.course.height(p.x, p.z), this.course.waterLevel(p.x, p.z)) + 0.012 + (perspective ? 0.0005 * Math.hypot(p.x - pts[0].x, p.z - pts[0].z) : 0);
      const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, sx = (-dz / l) * width, sz = (dx / l) * width;

      attr.setXYZ(i * 2, p.x + sx, y, p.z + sz); attr.setXYZ(i * 2 + 1, p.x - sx, y, p.z - sz);
    }
    mesh.geometry.setDrawRange(0, (n - 1) * 6); attr.needsUpdate = true;
  }
}
const LINE = 90, PATH = 400, ARC = 26;
function strip(n: number): BufferGeometry {
  const g = new BufferGeometry(), index: number[] = [];
  for (let i = 0; i < n - 1; i++) index.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
  g.setAttribute('position', new BufferAttribute(new Float32Array(n * 6), 3)); g.setIndex(index);
  return g;
}

/** Room for a bead on every square metre of the biggest green, a St Andrews double green of 3,500. */
const MOST = 3600;
/** Beads that run downhill across the green, quicker where it is steeper. */
export class SlopeBeads {
  readonly mesh: InstancedMesh;
  /** Metres a bead runs before it starts again. */
  private travel = 1;
  private seeds: { x: number; z: number; gx: number; gz: number; s: number; phase: number }[] = [];
  constructor(private readonly course: Course) {
    const dot = new CircleGeometry(0.028, 10); dot.rotateX(-Math.PI / 2);
    this.mesh = new InstancedMesh(dot, new MeshBasicMaterial({ transparent: true, opacity: 0.9, depthWrite: false, ...OVER }), MOST);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 3; this.mesh.layers.set(1);
    this.place();
  }
  /** Covers the green being played to. */
  place(): void {
    const course = this.course, c = course.greenCentre, g = { x: 0, y: 0, z: 0 }; this.seeds = [];
    // A mini golf carpet is small, so its beads sit closer together.
    const lane = course.pin.bare ? course.mini!.lane(course.pin.x, course.pin.z) : null, step = lane ? 0.35 : 1; this.travel = lane ? 0.35 : 1;
    const on = (x: number, z: number) => (lane ? lane.inside(x, z) >= 0.08 : course.fields.green.bilinear(x, z) >= 0.3);
    // Spreads out from the middle of the green and from its flag, so the whole of it is covered whatever its shape, and none of it is spent on a green nearby.
    const found = new Set<string>(), todo: [number, number][] = [];
    const add = (i: number, j: number) => {
      const x = c.x + i * step, z = c.z + j * step, k = `${i},${j}`;
      if (todo.length >= MOST || found.has(k) || !on(x, z)) return;
      found.add(k); todo.push([i, j]);
    };
    add(0, 0); add(Math.round((course.pin.x - c.x) / step), Math.round((course.pin.z - c.z) / step));
    for (let n = 0; n < todo.length; n++) { const [i, j] = todo[n]; add(i + 1, j); add(i - 1, j); add(i, j + 1); add(i, j - 1); }
    for (const [i, j] of todo) {
      const x = c.x + i * step, z = c.z + j * step;
      course.gradient(x, z, g);
      const s = Math.hypot(g.x, g.z);
      this.seeds.push({ x, z, gx: -g.x / (s + 1e-6), gz: -g.z / (s + 1e-6), s, phase: (((x * 7 + z * 13) % 10 + 10) % 10) / 10 });
    }
    const col = new Color(); this.mesh.count = this.seeds.length;
    this.seeds.forEach((s, i) => this.mesh.setColorAt(i, col.setHSL(0.58 - 0.58 * Math.min(1, s.s / 0.06), 0.85, 0.62)));
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
  update(time: number): void {
    const m = new Matrix4();
    this.seeds.forEach((s, i) => {
      const t = ((((time * (0.12 + s.s * 14) + s.phase) % 1) + 1) % 1) - 0.5;
      const x = s.x + s.gx * t * this.travel, z = s.z + s.gz * t * this.travel, k = Math.min(1, (0.5 - Math.abs(t)) * 6);
      this.mesh.setMatrixAt(i, m.makeScale(k, 1, k).setPosition(x, this.course.height(x, z) + 0.012, z));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
