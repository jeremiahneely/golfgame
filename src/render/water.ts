import {
  Color, Frustum, HalfFloatType, Matrix4, Mesh, PerspectiveCamera, Plane, ShaderMaterial, Shape, ShapeGeometry, UniformsLib, UniformsUtils, Vector2, Vector3, Vector4,
  WebGLRenderTarget, type Scene, type Texture, type WebGLRenderer,
} from 'three';
import type { Course } from '../course/course';
import { closedCurve } from '../course/shapes';
import type { GroundUniforms } from './ground';
import { SUN_COLOR } from './sun';

/** Ponds with a mirrored view of the scene, ripples, and murk that clears at the edge. */
export class Water {
  readonly meshes: Mesh[] = [];
  private readonly target: WebGLRenderTarget;
  private readonly mirror = new PerspectiveCamera();
  private readonly matrix = new Matrix4();
  private readonly scratch = new Matrix4();
  private readonly frustum = new Frustum();
  private readonly time = { value: 0 };
  /** Splash rings: x, z, start time, strength. */
  private readonly ring = { value: new Vector4(0, 0, -100, 0) };
  private level = 0;
  /** Tells the ground to leave out fine detail while the mirror is drawn. */
  private readonly plain: { value: number };
  private readonly seen = new Matrix4(); private age = 0;

  constructor(course: Course, ground: GroundUniforms, normals: Texture, sun: Vector3, size: number) {
    this.plain = ground.uPlain;
    this.target = new WebGLRenderTarget(size, size, { type: HalfFloatType, samples: 0 });
    const ponds = course.data.water;
    const material = new ShaderMaterial({
      transparent: true, fog: true, lights: false,
      uniforms: UniformsUtils.merge([UniformsLib.fog, { uSun: { value: sun }, uSunColor: { value: new Color().copy(SUN_COLOR) }, uDeep: { value: new Color(0.018, 0.030, 0.020) }, uMud: { value: new Color(0.085, 0.075, 0.042) } }]),
      vertexShader: /* glsl */`
        uniform mat4 uMirror; varying vec4 vMirror; varying vec3 vWorld;
        #include <fog_pars_vertex>
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; vMirror = uMirror * w;
          vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */`
        #include <common>
        #include <fog_pars_fragment>
        uniform sampler2D uReflection, uRipple, uFieldA, uNoise; uniform vec4 uArea, uRing; uniform float uTime, uStill;
        uniform vec3 uSun, uSunColor, uDeep, uMud; varying vec4 vMirror; varying vec3 vWorld;
        void main() {
          vec2 p = vWorld.xz; vec3 toEye = cameraPosition - vWorld; float dist = length(toEye); vec3 v = toEye / dist;
          float depth = texture2D(uFieldA, (p - uArea.xy) * uArea.zw).a;
          float gust = texture2D(uNoise, p / 46.0 + uTime * 0.008).r;
          vec3 a = texture2D(uRipple, p / 2.3 + uTime * vec2(0.031, 0.017)).xyz * 2.0 - 1.0;
          vec3 b = texture2D(uRipple, p / 5.9 - uTime * vec2(0.014, 0.022)).xyz * 2.0 - 1.0;
          vec3 d = texture2D(uRipple, p / 0.8 + uTime * vec2(-0.05, 0.04)).xyz * 2.0 - 1.0;
          float calm = (0.10 + 0.32 * smoothstep(0.3, 0.75, gust)) / (1.0 + dist * 0.004) * mix(1.0, 0.3, uStill);
          vec2 tilt = (a.xy + b.xy * 1.2 + d.xy * 0.45 / (1.0 + dist * 0.1)) * calm;
          vec2 away = p - uRing.xy; float rr = length(away), age = uTime - uRing.z;
          float wave = sin((rr - age * 1.5) * 11.0) * exp(-abs(rr - age * 1.5) * 1.6) * exp(-age * 0.8) * uRing.w * step(0.0, age);
          tilt += normalize(away + 1e-4) * wave * 0.5;
          vec3 n = normalize(vec3(tilt.x, 1.0, tilt.y));
          float facing = max(dot(v, n), 0.0);
          float fresnel = 0.02 + 0.98 * pow(1.0 - facing, 5.0);
          vec2 uv = vMirror.xy / vMirror.w + tilt * vec2(0.07, 0.15);
          vec3 sky = texture2D(uReflection, clamp(uv, 0.002, 0.998)).rgb;
          // Waves too small to draw still tip the surface, and far water mirrors higher, darker sky.
          float rough = smoothstep(8.0, 90.0, dist); sky = mix(sky, texture2D(uReflection, clamp(uv + vec2(0.0, 0.10 * rough), 0.002, 0.998)).rgb, 0.5);
          sky *= mix(vec3(1.0), vec3(0.74, 0.92, 1.1), (0.35 + 0.5 * rough) * (1.0 - uStill)) * mix(vec3(1.0), vec3(0.24, 0.235, 0.15), uStill); sky *= 1.0 - rough * (0.16 + 0.34 * smoothstep(0.35, 0.8, gust + (a.x + b.y) * 0.5));
          vec3 body = mix(uMud, uDeep, smoothstep(0.0, 3.5, depth));
          vec3 h = normalize(v + uSun);
          float glint = pow(max(dot(n, h), 0.0), 420.0) * 26.0;
          vec3 col = mix(body * 1.7, sky, clamp(fresnel * mix(1.05, 0.86, smoothstep(5.0, 80.0, dist)) + 0.03, 0.0, 1.0)) + uSunColor * glint * (0.2 + fresnel);
          float alpha = smoothstep(-0.25, 0.55, depth + (texture2D(uNoise, p / 2.7).r - 0.5) * 0.35);
          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    Object.assign(material.uniforms, {
      uReflection: { value: this.target.texture }, uRipple: { value: normals }, uMirror: { value: this.matrix }, uTime: this.time, uStill: { value: course.data.look?.stillWater ? 1 : 0 }, uRing: this.ring,
      uFieldA: ground.uFieldA, uNoise: ground.uNoise, uArea: ground.uArea,
    });
    for (const pond of ponds) {
      if (pond.sea) continue;
      const line = closedCurve(pond.outline, 3), shape = new Shape();
      for (let i = 0; i < line.length; i += 2) {
        const v = new Vector2(line[i], line[i + 1]);
        if (i === 0) shape.moveTo(v.x, v.y); else shape.lineTo(v.x, v.y);
      }
      const g = new ShapeGeometry(shape);
      const pos = g.getAttribute('position');
      for (let i = 0; i < pos.count; i++) pos.setXYZ(i, pos.getX(i), 0, pos.getY(i));
      // The outline is drawn in x, z, which faces it downward.
      const idx = g.getIndex()!; for (let i = 0; i < idx.count; i += 3) { const t = idx.getX(i); idx.setX(i, idx.getX(i + 1)); idx.setX(i + 1, t); }
      const mesh = new Mesh(g, material);
      mesh.position.y = pond.level; mesh.renderOrder = 2;
      this.meshes.push(mesh);
    }
  }

  resize(size: number): void { this.target.setSize(size, size); this.age = 99; }
  splash(x: number, z: number, time: number): void { this.ring.value.set(x, z, time, 1); }

  /** Renders the mirrored scene. Objects on layer 1 are left out. */
  update(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, time: number, keep = false): void {
    this.time.value = time; if (keep) return;
    // While the view holds still so does the reflection, bar a moving golfer or cloud.
    const still = this.seen.equals(camera.matrixWorld); if (still && ++this.age < 6) return;
    this.age = 0; this.seen.copy(camera.matrixWorld);
    this.frustum.setFromProjectionMatrix(this.scratch.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    // One mirror serves every pond, so it takes the level of the closest one in view.
    let near = Infinity;
    for (const w of this.meshes) {
      if (!this.frustum.intersectsObject(w)) continue;
      const s = w.geometry.boundingSphere!, d = Math.hypot(s.center.x - camera.position.x, s.center.z - camera.position.z) - s.radius;
      if (d < near) { near = d; this.level = w.position.y; }
    }
    if (near === Infinity || camera.position.y < this.level + 0.05) return;
    const m = this.mirror;
    const pos = new Vector3().setFromMatrixPosition(camera.matrixWorld);
    const look = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion).add(pos);
    const up = new Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    m.position.set(pos.x, 2 * this.level - pos.y, pos.z);
    m.up.set(up.x, -up.y, up.z);
    m.lookAt(look.x, 2 * this.level - look.y, look.z);
    m.view = camera.view; m.fov = camera.fov; m.aspect = camera.aspect; m.near = camera.near; m.far = camera.far;
    m.updateProjectionMatrix(); m.updateMatrixWorld();
    this.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(m.projectionMatrix).multiply(m.matrixWorldInverse);

    // Slide the near plane onto the water so nothing below it is reflected.
    const plane = new Plane(new Vector3(0, 1, 0), -this.level).applyMatrix4(m.matrixWorldInverse);
    const clip = new Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const e = m.projectionMatrix.elements;
    const q = new Vector4((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    clip.multiplyScalar(2 / clip.dot(q));
    e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1; e[14] = clip.w;
    m.projectionMatrixInverse.copy(m.projectionMatrix).invert();

    const prev = renderer.getRenderTarget(), shadows = renderer.shadowMap.needsUpdate;
    for (const w of this.meshes) w.visible = false;
    renderer.shadowMap.needsUpdate = false;
    renderer.setRenderTarget(this.target); renderer.clear(); this.plain.value = 1; renderer.render(scene, m); this.plain.value = 0;
    renderer.setRenderTarget(prev); renderer.shadowMap.needsUpdate = shadows;
    for (const w of this.meshes) w.visible = true;
  }
}
