import { Color, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial, Vector3, Vector4, type PerspectiveCamera } from 'three';
import type { Weather, WeatherId } from '../course/weather';
import { port } from './port';

/** What comes down, or blows past: how much of it, how fast it falls, how far the wind carries it, its width in metres, how long a streak it leaves in seconds, and how solid it looks. */
interface Fall { share: number; down: number; carried: number; wide: number; streak: number; solid: number; colour: number }
const FALLS: Partial<Record<WeatherId, Fall>> = {
  drizzle: { share: 0.45, down: 3.6, carried: 0.8, wide: 0.0028, streak: 0.03, solid: 0.4, colour: 0xd4dbe4 }, rain: { share: 0.8, down: 7.5, carried: 0.75, wide: 0.0042, streak: 0.034, solid: 0.5, colour: 0xd4dbe4 }, storm: { share: 1, down: 8.5, carried: 0.85, wide: 0.0048, streak: 0.036, solid: 0.55, colour: 0xd0d8e2 },
  snow: { share: 1, down: 1.1, carried: 0.7, wide: 0.026, streak: 0, solid: 0.9, colour: 0xf2f5fa }, dust: { share: 0.5, down: 0.15, carried: 0.9, wide: 0.007, streak: 0.022, solid: 0.3, colour: 0xc8a87c },
};
/** Size of the box of air round the eye that is filled, in metres. What leaves it on one side comes in on the other. */
const BOX = new Vector3(17, 10, 17);

/** Rain, snow and blowing dust round the eye. All of it is moved on the graphics card, from two numbers a frame. */
export class Falling {
  readonly mesh: Mesh; private readonly most: number; private kind: Fall | undefined; private readonly blow = new Vector3();
  private readonly u = { uShift: { value: new Vector3() }, uBox: { value: BOX }, uRun: { value: new Vector3() }, uSize: { value: new Vector4() }, uTint: { value: new Color() }, uSway: { value: 0 } };

  constructor(compact: boolean) {
    const n = this.most = compact ? 2600 : 6000, plane = new PlaneGeometry(1, 1), g = new InstancedBufferGeometry(); g.index = plane.index; g.setAttribute('position', plane.attributes.position);
    const seed = new Float32Array(n * 4); for (let i = 0, a = 0.5; i < seed.length; i++) { a = (a * 9301.37 + 0.2113) % 1; seed[i] = a; } g.setAttribute('aSeed', new InstancedBufferAttribute(seed, 4)); g.instanceCount = 0;
    const material = new ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: this.u,
      vertexShader: /* glsl */`
        attribute vec4 aSeed; uniform vec3 uShift, uBox, uRun; uniform vec4 uSize; uniform float uSway; varying vec3 vAt;
        void main() {
          vec3 q = fract(aSeed.xyz + (uShift - cameraPosition) / uBox) - 0.5, w = cameraPosition + q * uBox;
          w.xz += uSway * vec2(sin(aSeed.w * 40.0 + uShift.y * 1.3), cos(aSeed.w * 70.0 + uShift.y * 1.1));
          vec4 a = viewMatrix * vec4(w, 1.0); vec3 run = (viewMatrix * vec4(uRun, 0.0)).xyz;
          // Never thinner than a pixel, only fainter.
          float wide = uSize.x * (0.7 + 0.6 * aSeed.w), least = max(-a.z, 0.1) * uSize.z, k = max(wide, least); vec2 along = run.xy / max(length(run.xy), 1e-4), side = vec2(along.y, -along.x);
          a.xy += side * position.x * k + along * position.y * k + run.xy * position.y;
          vAt = vec3(position.xy * 2.0, min(1.0, wide / least) * smoothstep(0.5, 0.36, max(abs(q.x), abs(q.z))) * smoothstep(0.4, 1.4, -a.z)); gl_Position = projectionMatrix * a;
        }`,
      fragmentShader: 'uniform vec4 uSize; uniform vec3 uTint; varying vec3 vAt; void main() { float d = mix(length(vAt.xy), abs(vAt.x), uSize.y); gl_FragColor = vec4(uTint, uSize.w * vAt.z * smoothstep(1.0, 0.35, d) * mix(1.0, smoothstep(1.0, 0.2, abs(vAt.y)), uSize.y)); }',
    });
    port(material, 'falling', this.u); this.mesh = new Mesh(g, material); this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 6; this.mesh.layers.set(1);
  }

  set(w: Weather): void {
    const k = this.kind = FALLS[w.id]; this.mesh.visible = !!k; if (!k) return;
    (this.mesh.geometry as InstancedBufferGeometry).instanceCount = Math.round(this.most * k.share); this.u.uTint.value.set(k.colour).multiplyScalar(w.id === 'storm' ? 0.55 : w.id === 'snow' ? 1.15 : 0.75);
    this.blow.set(w.windX * k.carried, -k.down, w.windZ * k.carried); this.u.uRun.value.copy(this.blow).multiplyScalar(k.streak); this.u.uSway.value = w.id === 'snow' ? 0.35 : 0;
    this.u.uSize.value.set(k.wide, k.streak ? 1 : 0, 0, k.solid);
  }
  update(dt: number, camera: PerspectiveCamera, height: number): void {
    if (!this.kind) return; this.u.uShift.value.addScaledVector(this.blow, dt); this.u.uSize.value.z = (1.1 * 2 * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, height);
  }
}
