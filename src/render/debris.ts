import {
  BoxGeometry, BufferAttribute, Color, DynamicDrawUsage, Group, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial,
  PlaneGeometry, Quaternion, ShaderMaterial, Vector3, type Camera,
} from 'three';
import type { Course } from '../course/course';
import { G } from '../physics/types';
import { port } from './port';

export type Stuff = 'sand' | 'soil' | 'grass' | 'dust' | 'water' | 'smoke' | 'glass' | 'paint' | 'fire';
interface Grain { on: boolean; x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; life: number; drag: number; turn: number }
interface Puff { x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; grow: number; age: number; life: number; dense: number; r: number; g: number; b: number;
  /** Burning: brighter than anything in daylight, and turning to smoke as it cools. */
  hot: boolean }
interface Sod { mesh: Mesh; vx: number; vy: number; vz: number; sx: number; sz: number; flying: boolean }

const TINT: Record<Stuff, string> = { sand: '#d9c39c', soil: '#5d432c', grass: '#5c7a30', dust: '#cbb18c', water: '#e4eef0', smoke: '#4a4a4c', glass: '#dcecee', paint: '#ebe9e1', fire: '#ff9a3c' };

/** Loose stuff in the air: grains that arc and fall, puffs of dust, and the turf that comes out of a divot. */
export class Debris {
  readonly group = new Group();
  private readonly grains: Grain[]; private readonly mesh: InstancedMesh; private next = 0; private flying = 0;
  private readonly puffs: Puff[] = []; private readonly cloud: InstancedMesh; private readonly look: InstancedBufferAttribute;
  private readonly sods: Sod[] = []; private readonly sodShape = sodGeometry(); private readonly sodSkin = new MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  private readonly colours: Record<Stuff, Color>;

  constructor(private readonly course: Course, count: number) {
    this.grains = Array.from({ length: count }, () => ({ on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 0, life: 0, drag: 0, turn: 0 }));
    this.colours = Object.fromEntries(Object.entries(TINT).map(([k, v]) => [k, new Color(k === 'sand' ? course.data.look?.sand ?? v : v)])) as Record<Stuff, Color>;
    // Grains are lit as if from above on every side: light passes through and between them.
    const grain = new IcosahedronGeometry(1, 0), up = grain.attributes.normal as BufferAttribute; for (let i = 0; i < up.count; i++) up.setXYZ(i, 0, 1, 0);
    this.mesh = new InstancedMesh(grain, new MeshStandardMaterial({ roughness: 1 }), count); this.mesh.frustumCulled = false; this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.setColorAt(0, this.colours.sand); this.mesh.count = 0;
    const plane = new PlaneGeometry(1, 1); this.look = new InstancedBufferAttribute(new Float32Array(PUFFS * 4), 4); this.look.setUsage(DynamicDrawUsage); plane.setAttribute('aLook', this.look);
    this.cloud = new InstancedMesh(plane, new ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: 'attribute vec4 aLook; varying vec4 vLook; varying vec2 vAt; void main() { vLook = aLook; vAt = uv - 0.5; vec4 c = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0); c.xy += position.xy * length(instanceMatrix[0].xyz); gl_Position = projectionMatrix * c; }',
      fragmentShader: 'varying vec4 vLook; varying vec2 vAt; void main() { float r = length(vAt) * 2.0, a = atan(vAt.y, vAt.x), n = 0.5 + 0.5 * sin(a * 3.0 + vLook.a * 40.0) * sin(a * 5.0 - vLook.a * 23.0); float d = smoothstep(1.0, 0.0, r + n * 0.22); gl_FragColor = vec4(vLook.rgb, d * d * vLook.a); }',
    }), PUFFS);
    port(this.cloud.material as ShaderMaterial, 'puffs'); this.cloud.frustumCulled = false; this.cloud.instanceMatrix.setUsage(DynamicDrawUsage); this.cloud.count = 0; this.cloud.renderOrder = 4;
    this.group.userData.moves = true; for (const m of [this.mesh, this.cloud]) m.layers.set(1);
    // Never shown. It lets the renderer get ready for a divot before the first one flies.
    const sod = new Mesh(this.sodShape, this.sodSkin); sod.visible = false; this.group.add(this.mesh, this.cloud, sod);
  }

  /** Throws `n` grains from a spot along `dx, dz`, at `speed`, rising by `up` and spreading by `spread`. */
  spray(stuff: Stuff, at: { x: number; y: number; z: number }, dx: number, dz: number, n: number, speed: number, up: number, spread: number, size = 0.0035): void {
    for (let i = 0; i < n; i++) {
      const g = this.grains[this.next]; this.next = (this.next + 1) % this.grains.length;
      const k = speed * (0.25 + 0.95 * Math.random() ** 0.7), a = (Math.random() - 0.5) * 2 * spread, c = Math.cos(a), s = Math.sin(a), index = this.grains.indexOf(g);
      Object.assign(g, { on: true, x: at.x + (Math.random() - 0.5) * 0.09, y: at.y + 0.01, z: at.z + (Math.random() - 0.5) * 0.09, vx: (dx * c - dz * s) * k, vz: (dz * c + dx * s) * k, vy: up * (0.3 + 0.9 * Math.random()), size: size * (0.5 + 1.3 * Math.random() ** 2), life: 1.6 + Math.random(), drag: 0.5 + 1.6 * Math.random(), turn: Math.random() * 6 });
      this.mesh.setColorAt(index, TINTED.copy(this.colours[stuff]).multiplyScalar(0.75 + 0.45 * Math.random()));
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.flying = 3;
  }
  puff(stuff: Stuff, at: { x: number; y: number; z: number }, vx: number, vy: number, vz: number, size: number, dense: number, life = 1.4): void {
    if (this.puffs.length >= PUFFS) this.puffs.shift();
    const c = this.colours[stuff];
    this.puffs.push({ x: at.x, y: at.y, z: at.z, vx, vy, vz, size, grow: size * 1.7, age: 0, life: life * (0.7 + 0.6 * Math.random()), dense, r: c.r * 1.1, g: c.g * 1.1, b: c.b * 1.1, hot: stuff === 'fire' });
  }
  /** Sends the turf from a divot tumbling. It lies where it lands. */
  sod(at: { x: number; y: number; z: number }, dx: number, dz: number, long: number, wide: number, speed: number): void {
    let s = this.sods.length >= 12 ? this.sods.shift()! : null; if (!s) { const mesh = new Mesh(this.sodShape, this.sodSkin); mesh.castShadow = false; this.group.add(mesh); s = { mesh, vx: 0, vy: 0, vz: 0, sx: 0, sz: 0, flying: true }; }
    const side = (Math.random() - 0.5) * 0.35, k = speed * (0.75 + 0.4 * Math.random());
    s.mesh.position.set(at.x, at.y + 0.03, at.z); s.mesh.scale.set(long * 2, 0.016, wide * 2); s.mesh.rotation.set(0, -Math.atan2(dz, dx), 0);
    Object.assign(s, { vx: (dx - dz * side) * k, vz: (dz + dx * side) * k, vy: 2.2 + Math.random() * 1.4, sx: 4 + Math.random() * 7, sz: -(6 + Math.random() * 9), flying: true }); this.sods.push(s);
  }

  update(dt: number, camera: Camera): void {
    void camera; this.flying -= dt;
    if (this.flying > 0) {
      let n = 0;
      this.grains.forEach((g, i) => {
        if (g.on) {
          g.life -= dt; const k = Math.exp(-g.drag * dt); g.vx *= k; g.vz *= k; g.vy = g.vy * k - G * dt; g.x += g.vx * dt; g.y += g.vy * dt; g.z += g.vz * dt;
          if (g.life < 0 || (g.vy < 0 && g.y < this.course.height(g.x, g.z))) g.on = false; n = i + 1;
        }
        this.mesh.setMatrixAt(i, M.compose(P.set(g.x, g.y, g.z), Q.setFromAxisAngle(UP, g.turn), S.setScalar(g.on ? g.size : 0)));
      });
      this.mesh.count = n; this.mesh.instanceMatrix.needsUpdate = true;
    } else this.mesh.count = 0;
    for (let i = this.puffs.length - 1; i >= 0; i--) { const p = this.puffs[i]; p.age += dt; if (p.age > p.life) { this.puffs.splice(i, 1); continue; } const k = Math.exp(-1.8 * dt); p.vx *= k; p.vy *= k; p.vz *= k; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.size += p.grow * dt * Math.exp(-p.age); }
    this.puffs.forEach((p, i) => { const t = p.age / p.life; this.cloud.setMatrixAt(i, M.compose(P.set(p.x, p.y, p.z), Q.identity(), S.setScalar(p.size))); const heat = p.hot ? 9 * (1 - t) ** 3 : 1, ash = p.hot ? 0.05 * t : 0; this.look.setXYZW(i, p.r * heat + ash, p.g * heat * (p.hot ? 1 - 0.55 * t : 1) + ash, p.b * heat * (p.hot ? 1 - t : 1) + ash, p.dense * Math.min(1, t * 8) * (1 - t) ** 1.5); });
    this.cloud.count = this.puffs.length; if (this.puffs.length) { this.cloud.instanceMatrix.needsUpdate = true; this.look.needsUpdate = true; }
    for (const s of this.sods) if (s.flying) {
      const p = s.mesh.position; s.vy -= G * dt; p.x += s.vx * dt; p.y += s.vy * dt; p.z += s.vz * dt; s.mesh.rotation.x += s.sx * dt; s.mesh.rotation.z += s.sz * dt;
      const floor = this.course.height(p.x, p.z) + 0.006;
      if (p.y < floor && s.vy < 0) {
        p.y = floor; s.vy *= -0.18; s.vx *= 0.35; s.vz *= 0.35; s.sx *= 0.3; s.sz *= 0.3;
        // Green side up or down, but always flat.
        if (s.vy < 0.35) { s.flying = false; s.mesh.rotation.set(Math.cos(s.mesh.rotation.x) < 0 ? Math.PI : 0, s.mesh.rotation.y, 0); }
      }
    }
  }
}
const PUFFS = 96;
const M = new Matrix4(), P = new Vector3(), Q = new Quaternion(), S = new Vector3(), UP = new Vector3(0, 1, 0), TINTED = new Color();

/** A torn strip of turf: grass above, roots and soil below. */
function sodGeometry(): BoxGeometry {
  const g = new BoxGeometry(1, 1, 1, 9, 1, 5), p = g.attributes.position as BufferAttribute, c = new Float32Array(p.count * 3), turf = new Color('#56692f'), soil = new Color('#4c3623');
  const rough = (x: number, z: number) => Math.sin(x * 23.1 + z * 11.7) * Math.sin(z * 31.3 - x * 7.9);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = rough(x, z), k = 1 + 0.16 * n;
    p.setXYZ(i, x * k, y + (y < 0 ? 0.5 * n : 0.7 * rough(z, x)) + (x * x + z * z) * 0.9, z * (1 + 0.24 * rough(z * 1.7, x)));
    const t = y > 0 ? turf : soil, s = 0.8 + 0.35 * (rough(x * 3, z * 3) * 0.5 + 0.5); c[i * 3] = t.r * s; c[i * 3 + 1] = t.g * s; c[i * 3 + 2] = t.b * s;
  }
  g.setAttribute('color', new BufferAttribute(c, 3)); g.computeVertexNormals(); return g;
}
