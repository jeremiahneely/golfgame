import {
  BufferAttribute, BufferGeometry, Color, CustomBlending, DoubleSide, DynamicDrawUsage, Euler, Frustum, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, Sphere, SrcColorFactor, Vector3, ZeroFactor,
  type PerspectiveCamera,
} from 'three';
import { Ascent, OUTLINE, PERIOD, blank, type Burst, type Pose } from '../course/ascent';
import type { Course } from '../course/course';
import { rng } from '../physics/types';
import { envelope, fabric, landHeight, livery, packed } from './balloons';

/** Past these distances, in metres, a balloon is drawn with fewer and fewer faces. */
const NEAR = 170, MIDDLE = 620;
/** Most balloons whose shadows are drawn, how far off and how high up they still have one, and how many rows and columns of points it has. */
const SHADES = 56, SHADE_FAR = 420, SHADE_HIGH = 75, ACROSS = [-1, -0.9, 0, 0.9, 1], ROWS = [[0.045, 0], [0.045, 0.066], ...OUTLINE.filter((_, i) => i !== 1 && i !== 11), [0, 1.45]] as readonly [number, number][];
/** Scraps of cloth in the air after a burst, and seconds they last. */
const SCRAPS = 60, SCRAP_LIFE = 5;
const LOOKS = [['aDyeA', 4], ['aDyeB', 4], ['aDyeC', 4], ['aStyle', 4]] as const;

/** Draws the mass ascension: every balloon in three calls, their shadows over the grass in a fourth, and scraps of any that burst. */
export class AscentView {
  readonly group = new Group(); readonly morning: Ascent;
  private readonly kinds: InstancedMesh[]; private readonly liveries: ReturnType<typeof livery>[]; private readonly time = { value: 0 };
  private readonly shade: Mesh; private readonly dark: BufferAttribute; private readonly spots: BufferAttribute;
  private readonly scraps: InstancedMesh; private readonly loose: { p: Vector3; v: Vector3; spin: Euler; at: number; size: number }[] = []; private torn = new Set<Burst>(); private last = 0;
  /** Pictures until the shadows are laid out again, and where the eye was last time. They creep, so every third one will do. */
  private due = 0; private readonly seen = new Vector3(1e9, 0, 0);

  constructor(private readonly course: Course, private readonly land: ArrayLike<number>, private readonly sun: Vector3) {
    this.morning = new Ascent(course); const random = rng(2026), n = this.morning.launches.length; this.liveries = this.morning.launches.map(() => livery(random));
    const cloth = fabric(sun, this.time, true);
    this.kinds = [envelope(48, 22, true), envelope(24, 13, true, true), envelope(14, 9, false)].map((g) => {
      const m = new InstancedMesh(g, cloth, n); m.instanceMatrix.setUsage(DynamicDrawUsage); m.count = 0; m.frustumCulled = false;
      for (const [name, size] of LOOKS) g.setAttribute(name, new InstancedBufferAttribute(new Float32Array(n * size), size).setUsage(DynamicDrawUsage)); this.group.add(m); return m;
    });
    // A shadow is a sheet laid over the ground in the outline of the balloon, soft at the sides.
    const rows = ROWS.length, cols = ACROSS.length, g = new BufferGeometry(), index: number[] = []; for (let k = 0; k < SHADES; k++) for (let i = 0; i < rows - 1; i++) for (let j = 0; j < cols - 1; j++) { const a = (k * rows + i) * cols + j; index.push(a, a + 1, a + cols, a + 1, a + cols + 1, a + cols); }
    this.spots = new BufferAttribute(new Float32Array(SHADES * rows * cols * 3), 3).setUsage(DynamicDrawUsage); this.dark = new BufferAttribute(new Float32Array(SHADES * rows * cols * 3), 3).setUsage(DynamicDrawUsage);
    g.setAttribute('position', this.spots); g.setAttribute('color', this.dark); g.setIndex(index); g.setDrawRange(0, 0);
    this.shade = new Mesh(g, new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide, fog: false, toneMapped: false, blending: CustomBlending, blendSrc: ZeroFactor, blendDst: SrcColorFactor, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
    this.shade.frustumCulled = false; this.shade.renderOrder = 1; this.shade.layers.set(1); this.group.add(this.shade);
    this.scraps = new InstancedMesh(new PlaneGeometry(1, 0.7), new MeshStandardMaterial({ roughness: 0.7, side: DoubleSide }), SCRAPS); this.scraps.count = 0; this.scraps.frustumCulled = false; this.scraps.instanceMatrix.setUsage(DynamicDrawUsage); this.scraps.setColorAt(0, new Color(1, 1, 1)); this.scraps.instanceColor!.setUsage(DynamicDrawUsage); this.group.add(this.scraps);
  }

  update(cam: PerspectiveCamera, time: number): void {
    this.time.value = time; const shading = --this.due <= 0 || this.seen.distanceToSquared(cam.position) > 400, now = this.morning.clock(), eye = cam.position, counts = [0, 0, 0], shaded: { d: number; p: Pose; y: number }[] = []; VIEW.setFromProjectionMatrix(LENS.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    for (let i = 0; i < this.morning.launches.length; i++) {
      const p = this.morning.pose(i, now, POSE); if (!p.shown || p.fill < 0.02) continue; const y = landHeight(this.course, this.land, p.x, p.z) + p.high, d = Math.hypot(p.x - eye.x, y - eye.y, p.z - eye.z);
      if (shading && p.high < SHADE_HIGH && d < SHADE_FAR) shaded.push({ d, p: { ...p }, y });
      BALL.center.set(p.x, y + p.size * 0.5, p.z); BALL.radius = p.size * 1.3; if (!VIEW.intersectsSphere(BALL)) continue;
      const kind = d < NEAR ? 0 : d < MIDDLE ? 1 : 2, m = this.kinds[kind], k = counts[kind]++, g = m.geometry.attributes as unknown as Record<string, InstancedBufferAttribute>, { dyes, style } = this.liveries[i];
      // Lying down, the basket rests on its edge.
      m.setMatrixAt(k, M.compose(AT.set(p.x, y + 0.037 * p.size * Math.sin(p.tilt), p.z), TURN.setFromEuler(LEAN.set(0, p.yaw, -p.tilt, 'YXZ')), SIZE.setScalar(p.size)));
      g.aDyeA.setXYZW(k, dyes[0].r, dyes[0].g, dyes[0].b, p.fill); g.aDyeB.setXYZW(k, dyes[1].r, dyes[1].g, dyes[1].b, p.sag); g.aDyeC.setXYZW(k, dyes[2].r, dyes[2].g, dyes[2].b, packed(p.flap, p.tear)); g.aStyle.setXYZW(k, style[0], style[1], style[2], style[3]);
    }
    this.kinds.forEach((m, i) => { m.count = counts[i]; m.visible = m.count > 0; for (const a of [m.instanceMatrix, ...LOOKS.map(([name]) => m.geometry.attributes[name] as InstancedBufferAttribute)]) send(a, m.count); });
    if (shading) { this.due = 3; this.seen.copy(eye); this.shadows(shaded.sort((a, b) => a.d - b.d).slice(0, SHADES)); } this.rags(now);
  }

  private shadows(list: { p: Pose; y: number }[]): void {
    const { x, y: up, z } = this.sun, flat = Math.hypot(x, z), ax = -x / flat, az = -z / flat, long = flat / up; let k = 0;
    for (const { p, y } of list) {
      // Full strength on the ground, paler as the balloon climbs and as the cloth goes thin.
      const deep = (1 - p.high / SHADE_HIGH) * Math.min(1, p.fill * 2.5), lean = Math.sin(p.tilt), stand = Math.cos(p.tilt), lx = Math.cos(p.yaw) * lean, lz = -Math.sin(p.yaw) * lean;
      for (const [r, h] of ROWS) {
        const high = y + h * p.size * stand + (h > 0.2 ? r * p.size * lean * p.fill * (1 - p.sag) : 0), cx = p.x + lx * h * p.size, cz = p.z + lz * h * p.size, off = Math.max(0, high - this.course.height(cx, cz)) * long, half = r * p.size * (h > 0.26 ? p.fill : 1), mx = cx + ax * off, mz = cz + az * off;
        for (const a of ACROSS) {
          const px = mx - az * a * half, pz = mz + ax * a * half, dark = deep * (Math.abs(a) > 0.95 ? 0 : 1) * (h > 1.4 || h === 0 ? 0 : 1); this.spots.setXYZ(k, px, landHeight(this.course, this.land, px, pz) + 0.07, pz); this.dark.setXYZ(k++, 1 - 0.46 * dark, 1 - 0.41 * dark, 1 - 0.3 * dark);
        }
      }
    }
    this.shade.visible = k > 0; this.shade.geometry.setDrawRange(0, list.length * (ROWS.length - 1) * (ACROSS.length - 1) * 6); send(this.spots, k); send(this.dark, k);
  }

  /** Bits of cloth thrown out where one burst, which flutter down. */
  private rags(now: number): void {
    const dt = Math.min(0.1, Math.max(0, now - this.last)); this.last = now;
    for (const b of this.torn) if (now - b.at > PERIOD) this.torn.delete(b);
    for (const b of this.morning.bursts.values()) {
      if (this.torn.has(b) || now - b.at > 1) continue; this.torn.add(b); const { dyes } = this.liveries[b.launch], q = b.before, y = b.ground + b.from;
      for (let i = 0; i < 20; i++) {
        const a = Math.random() * 6.283, e = Math.random() * 1.6 - 0.5, r = q.size * 0.45 * q.fill, k = this.loose.length < SCRAPS ? this.loose.length : (Math.random() * SCRAPS) | 0, c = dyes[i % 3], out = 3 + 6 * Math.random();
        this.loose[k] = { p: new Vector3(b.x + Math.cos(a) * r, y + q.size * (0.95 + e * 0.3), b.z + Math.sin(a) * r), v: new Vector3(Math.cos(a) * out, 2 + 4 * Math.random(), Math.sin(a) * out), spin: new Euler(a, e, a * 2), at: now, size: 0.35 + 0.8 * Math.random() }; this.scraps.setColorAt(k, TINT.copy(c).multiplyScalar(0.7));
      }
      this.scraps.instanceColor!.needsUpdate = true;
    }
    if (this.loose.length && this.loose.every((s) => now - s.at > SCRAP_LIFE)) this.loose.length = 0;
    this.loose.forEach((s, i) => {
      const slow = Math.exp(-1.5 * dt); s.v.x *= slow; s.v.z *= slow; s.v.y = (s.v.y + 2.2) * slow - 2.2; s.p.addScaledVector(s.v, dt); s.spin.x += dt * 4; s.spin.z += dt * 2.7; this.scraps.setMatrixAt(i, M.compose(s.p, TURN.setFromEuler(s.spin), SIZE.setScalar(s.size * Math.max(0.001, Math.min(1, SCRAP_LIFE - (now - s.at))))));
    });
    this.scraps.count = this.loose.length; this.scraps.visible = this.loose.length > 0; if (this.loose.length) this.scraps.instanceMatrix.needsUpdate = true;
  }
}
const send = (a: BufferAttribute, n: number): void => { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; };
const M = new Matrix4(), LENS = new Matrix4(), VIEW = new Frustum(), BALL = new Sphere(), POSE = blank(), AT = new Vector3(), SIZE = new Vector3(), TURN = new Quaternion(), LEAN = new Euler(), TINT = new Color();
