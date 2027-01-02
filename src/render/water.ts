import {
  Color, Frustum, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, PerspectiveCamera, Plane, ShaderMaterial, Shape, ShapeGeometry, UniformsLib, UniformsUtils, Vector2, Vector3, Vector4,
  WebGLRenderTarget, type Material, type Scene, type Texture, type WebGLRenderer,
} from 'three';
import type { Course } from '../course/course';
import { closedCurve } from '../course/shapes';
import { MIRROR } from './scatter';
import type { GroundUniforms } from './ground';
import { SUN_INTENSITY, airOf } from './sun';

/** Ponds with a mirrored view of the scene, ripples, and murk that clears at the edge. */
export class Water {
  readonly meshes: Mesh[] = [];
  private readonly target: WebGLRenderTarget;
  private readonly mirror = new PerspectiveCamera();
  private readonly matrix = new Matrix4();
  private readonly scratch = new Matrix4();
  private readonly frustum = new Frustum();
  private readonly time = { value: 0 };
  private readonly wind = { value: new Vector2(2, 1) };
  /** Splash rings: x, z, start time, strength. */
  private readonly ring = { value: new Vector4(0, 0, -100, 0) };
  private level = 0;
  /** Tells the ground to leave out fine detail while the mirror is drawn. */
  private readonly plain: { value: number };
  private readonly seen = new Matrix4(); private age = 0;
  private readonly material: ShaderMaterial;

  constructor(course: Course, ground: GroundUniforms, normals: Texture, sun: Vector3, size: number) {
    this.mirror.layers.enable(MIRROR);
    this.plain = ground.uPlain;
    this.target = new WebGLRenderTarget(size, size, { type: HalfFloatType, samples: 0 });
    const material = this.material = new ShaderMaterial({
      transparent: true, fog: true, lights: false,
      uniforms: UniformsUtils.merge([UniformsLib.fog, { uSun: { value: sun }, uSunColor: { value: null }, uSunLux: { value: 0 }, uDeep: { value: new Color(0.017, 0.039, 0.031) }, uMud: { value: new Color(0.19, 0.145, 0.095) } }]),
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
        uniform sampler2D uReflection, uRipple, uFieldA, uHeight, uNoise; uniform highp sampler2DArray uFieldB; uniform vec4 uArea, uRing; uniform vec2 uWind; uniform float uTime, uStill, uSunLux, uDetailed;
        uniform vec3 uSun, uSunColor, uDeep, uMud; varying vec4 vMirror; varying vec3 vWorld;
        void main() {
          vec2 p = vWorld.xz; vec3 toEye = cameraPosition - vWorld; float dist = length(toEye); vec3 v = toEye / dist;
          vec2 field = (p - uArea.xy) * uArea.zw;
          // The shore field is a signed horizontal distance. The separately
          // sampled terrain raster is the actual bed elevation, in metres.
          float shore = texture2D(uFieldA, field).a;
          float depth = max(0.0, vWorld.y - texture2D(uHeight, field).r);
          float light = 1.0 - 0.78 * textureLod(uFieldB, vec3(field, 0.0), 0.0).a;
          float speed = length(uWind);
          vec2 drift = speed > 0.01 ? uWind / speed : vec2(0.86, 0.51);
          vec2 side = vec2(-drift.y, drift.x);
          vec2 w = vec2(dot(p, drift), dot(p, side));
          // Distinct incommensurate scales and orientations, with a continuous
          // spatial warp from two differently rotated weather fields. The
          // same tiny ripple tiles no longer align across an entire lake.
          vec4 weather = texture2D(uNoise, p / 43.7 + uTime * 0.006);
          vec4 localWeather = texture2D(uNoise, vec2(p.x * 0.713 + p.y * 0.701, p.y * 0.713 - p.x * 0.701) / 17.19);
          float gust = clamp(weather.r * 0.68 + localWeather.g * 0.32, 0.0, 1.0);
          vec2 warp = (weather.gb - 0.5) * 3.7 + (localWeather.br - 0.5) * 0.63;
          const mat2 turnA = mat2(0.942, 0.335, -0.335, 0.942);
          const mat2 turnB = mat2(0.643, -0.766, 0.766, 0.643);
          const mat2 turnC = mat2(0.358, 0.934, -0.934, 0.358);
          float motion = mix(0.34, 1.6, clamp(speed / 7.0, 0.0, 1.0)) * mix(1.0, 0.4, uStill);
          vec2 q = w + warp;
          vec3 a = texture2D(uRipple, turnA * (q - vec2(uTime * 0.071 * motion, 0.0)) / vec2(2.61, 1.93)).xyz * 2.0 - 1.0;
          vec3 b = texture2D(uRipple, turnB * (q - vec2(uTime * 0.107 * motion, uTime * 0.017)) / vec2(7.18, 5.23)).xyz * 2.0 - 1.0;
          vec3 d = texture2D(uRipple, turnC * (q - vec2(uTime * 0.083 * motion, -uTime * 0.026)) / 0.917).xyz * 2.0 - 1.0;
          float calm = (0.07 + 0.21 * smoothstep(0.3, 0.75, gust)) / (1.0 + dist * 0.003) * mix(1.0, 0.34, uStill);
          vec2 local = (transpose(turnA) * a.xy + transpose(turnB) * b.xy * 1.1 + transpose(turnC) * d.xy * 0.45 / (1.0 + dist * 0.1)) * calm;
          vec2 tilt = drift * local.x + side * local.y;
          vec2 away = p - uRing.xy; float rr = length(away), age = uTime - uRing.z;
          float wave = sin((rr - age * 1.5) * 11.0) * exp(-abs(rr - age * 1.5) * 1.6) * exp(-age * 0.8) * uRing.w * step(0.0, age);
          tilt += normalize(away + 1e-4) * wave * 0.5;
          vec3 n = normalize(vec3(tilt.x, 1.0, tilt.y));
          float facing = clamp(dot(v, n), 0.002, 1.0);
          // Fresnel from air to freshwater (IOR 1.333); a face-on pond shows
          // its bed and sediment, at grazing angles it reflects the world.
          const float F0 = 0.0204;
          float fresnel = F0 + (1.0 - F0) * pow(1.0 - facing, 5.0);
          float rough = clamp(mix(0.055, 0.12, gust) + smoothstep(15.0, 150.0, dist) * 0.07, 0.04, 0.21);
          rough *= mix(1.0, 0.64, uStill);
          vec2 uv = vMirror.xy / vMirror.w + tilt * vec2(0.045, 0.085);
          uv = clamp(uv, 0.002, 0.998);
          vec3 sky = texture2D(uReflection, uv).rgb;
          // Only high/ultra request mip levels for the planar mirror; low and
          // medium retain two taps in the existing texture and no extra buffer.
          if (uDetailed > 0.5) {
            float mip = max(0.0, rough * 15.0 - 0.5);
            sky = textureLod(uReflection, uv, mip).rgb;
          } else {
            vec2 spread = vec2(0.0, rough * 0.038);
            sky = mix(sky, texture2D(uReflection, clamp(uv + spread, 0.002, 0.998)).rgb, 0.34);
          }
          // Refract toward the actual lakebed and attenuate light with path
          // length (Beer-Lambert). Red light disappears faster than green/blue.
          vec3 ray = refract(-v, n, 1.0 / 1.333);
          float travel = min(15.0, depth / max(0.12, -ray.y));
          vec2 under = p + ray.xz * travel;
          vec3 absorption = exp(-travel * vec3(1.15, 0.66, 0.52));
          vec3 bed = uMud * mix(0.74, 1.2, texture2D(uNoise, under / 1.2).r);
          // Soft moving light ripples only in very shallow sunlit water, never
          // across a dark pond. Reuse the normal taps already available.
          if (uDetailed > 0.5 && depth < 1.7) {
            float crestA = sin(dot(under, vec2(12.4, 5.9)) + a.x * 1.8 + uTime * 0.9);
            float crestB = sin(dot(under, vec2(-5.1, 13.5)) + b.y * 2.1 - uTime * 0.65);
            float caustic = pow(max(0.0, 0.5 + 0.25 * (crestA + crestB)), 8.0);
            bed *= 1.0 + caustic * 0.40 * exp(-depth * 2.2) * light * (1.0 - uStill * 0.6);
          }
          vec3 scattering = uDeep * mix(1.3, 0.74, uStill);
          vec3 body = bed * absorption * (0.32 + 0.68 * light) + scattering * (1.0 - absorption);
          // Energy-balanced GGX sun glint, broadened as the ripples become
          // unresolved. A shadowed bank doesn't add a false patch of sunlight.
          vec3 h = normalize(v + uSun);
          float nh = max(dot(n, h), 0.0), nl = max(dot(n, uSun), 0.0), vh = max(dot(v, h), 0.0);
          float a2 = rough * rough;
          float gDen = nh * nh * (a2 - 1.0) + 1.0;
          float D = a2 / max(3.14159265 * gDen * gDen, 1e-5);
          float k = rough * 0.5;
          float G = (facing / max(facing * (1.0 - k) + k, 0.001)) * (nl / max(nl * (1.0 - k) + k, 0.001));
          float F = F0 + (1.0 - F0) * pow(1.0 - vh, 5.0);
          float sunGlint = min(18.0, D * G * F * uSunLux * light / max(4.0 * facing, 0.02));
          vec3 col = mix(body, sky, fresnel) + uSunColor * sunGlint;
          // Blend precisely into the measured contour instead of painting a
          // uniformly murky ribbon several metres wide beside the bank.
          float alpha = smoothstep(-0.12, 0.30, shore) * smoothstep(0.0, 0.07, depth);
          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    const air = airOf(course.data);
    Object.assign(material.uniforms, {
      // The sun over the course itself, not a copy: it moves during the day.
      uSun: { value: sun }, uSunColor: { value: air.light.color }, uSunLux: { get value() { return SUN_INTENSITY * air.light.sun * air.look.value.z; } },
      uReflection: { value: this.target.texture }, uRipple: { value: normals }, uMirror: { value: this.matrix }, uTime: this.time, uWind: this.wind, uStill: { value: course.data.look?.stillWater ? 1 : 0 }, uRing: this.ring,
      uFieldA: ground.uFieldA, uFieldB: ground.uFieldB, uHeight: ground.uHeight, uNoise: ground.uNoise, uArea: ground.uArea, uDetailed: { value: 0 },
    });
    this.detail(size);
    this.meshes.push(...pondSheets(course, material));
  }

  private detail(size: number): void {
    const high = size >= 1024;
    this.material.uniforms.uDetailed.value = high ? 1 : 0;
    this.target.texture.generateMipmaps = high;
    this.target.texture.minFilter = high ? LinearMipmapLinearFilter : LinearFilter;
    this.target.texture.needsUpdate = true;
  }
  resize(size: number): void { this.target.setSize(size, size); this.detail(size); this.age = 99; }
  splash(x: number, z: number, time: number): void { this.ring.value.set(x, z, time, 1); }

  /** Renders the mirrored scene. Objects on layer 1 are left out. */
  update(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, time: number, keep = false, wind?: { windX: number; windZ: number }): void {
    this.time.value = time; if (wind) this.wind.value.set(wind.windX, wind.windZ); if (keep) return;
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

/** One flat sheet for each pond, cut to its outline. The sea has a file of its own. */
export function pondSheets(course: Course, material: Material): Mesh[] {
  const out: Mesh[] = [];
  for (const pond of course.data.water) {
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
    out.push(mesh);
  }
  return out;
}
