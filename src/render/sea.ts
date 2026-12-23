import { BufferAttribute, BufferGeometry, Mesh, RepeatWrapping, ShaderMaterial, Vector3 } from 'three';
import type { Course } from '../course/course';
import type { Assets } from './assets';
import type { GroundUniforms } from './ground';
import { rippleNormals } from './sky';
import { SUN_COLOR, skyTurn } from './sun';

const RINGS = 44, SPOKES = 96, REACH = 45000;

/**
 * Open water out to the horizon, one sheet at the level of high tide under the whole course: land simply stands above it.
 * It mirrors the photographed sky only, so it needs no second drawing of the scene.
 */
export class Sea {
  readonly mesh: Mesh;
  private readonly time = { value: 0 };

  constructor(course: Course, assets: Assets, ground: GroundUniforms, sun: Vector3) {
    const s = course.data.look?.surf, run = s ? Math.hypot(s[2] - s[0], s[3] - s[1]) : 1;
    // Which way is out to sea from an open beach, and how far out the frame's zero lies.
    const out: [number, number, number, number] = s ? [(s[3] - s[1]) / run, -(s[2] - s[0]) / run, 0, 1] : [0, 0, 0, 0]; if (s) out[2] = s[0] * out[0] + s[1] * out[1];
    const { x: cx, z: cz } = course.data.horizon, pos = new Float32Array((RINGS * SPOKES + 1) * 3), index: number[] = [];
    pos.set([cx, 0, cz]);
    for (let i = 0, k = 3; i < RINGS; i++) for (let j = 0; j < SPOKES; j++, k += 3) {
      // The sea curves out of sight as the land on the horizon does.
      const r = 300 * (REACH / 300) ** (i / (RINGS - 1)), a = (j / SPOKES) * Math.PI * 2; pos[k] = cx + Math.sin(a) * r; pos[k + 1] = (-r * r) / (2 * 6371000 * 1.16); pos[k + 2] = cz - Math.cos(a) * r;
      const p = 1 + i * SPOKES + j, q = 1 + i * SPOKES + ((j + 1) % SPOKES);
      if (!i) index.push(0, q, p); else index.push(p - SPOKES, q - SPOKES, p, q - SPOKES, q, p);
    }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setIndex(index);
    const ripple = rippleNormals(); ripple.wrapS = ripple.wrapT = RepeatWrapping;
    const h = course.heights, material = new ShaderMaterial({
      uniforms: {
        uTime: this.time, uSurf: { value: out }, uSky: { value: assets.tex.sky }, uHeading: { value: skyTurn(course.data) }, uSun: { value: sun }, uSunColor: { value: SUN_COLOR }, uRipple: { value: ripple },
        uNoise: ground.uNoise, uShore: ground.uShore, uHeight: ground.uHeight, uArea: ground.uArea, uLevel: { value: course.data.sea! }, uEdge: { value: [h.minX + 2, h.minZ + 2, h.minX + (h.nx - 1) * h.cell - 2, h.minZ + (h.nz - 1) * h.cell - 2] },
      },
      vertexShader: 'varying vec3 vWorld; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: /* glsl */`
        uniform sampler2D uSky, uRipple, uNoise, uHeight; uniform vec4 uArea, uEdge, uSurf; uniform float uTime, uHeading, uLevel, uShore; uniform vec3 uSun, uSunColor; varying vec3 vWorld;
        vec3 air(float bearing, float up) { vec3 s = textureLod(uSky, vec2(bearing, up), 0.0).rgb; s *= s; return min(s / max(1.0 - s, 0.004), 12.0); }
        void main() {
          vec2 p = vWorld.xz; vec3 ray = vWorld - cameraPosition; float dist = length(ray); vec3 v = -ray / dist;
          vec4 broad = texture2D(uNoise, p / 310.0 + uTime * 0.002);
          vec2 a = texture2D(uRipple, p / 17.0 + uTime * vec2(0.021, 0.013)).xy * 2.0 - 1.0, b = texture2D(uRipple, p / 5.3 - uTime * vec2(0.03, 0.045)).xy * 2.0 - 1.0;
          vec3 n = normalize(vec3((a + b * 0.7) * 0.34 / (1.0 + dist * 0.0012), 1.0).xzy);
          float depth = 6.0; bool near_ = all(greaterThan(p, uEdge.xy)) && all(lessThan(p, uEdge.zw));
          if (near_) depth = uLevel - textureLod(uHeight, (p - uArea.xy) * uArea.zw, 0.0).r;
          float out_ = 0.0, crest = 0.0, wash = 0.0;
          if (uSurf.w > 0.5) {
            // Rows of swell roll in to a long beach, rear up as it shoals, and break in lines of white that trail lace behind them.
            out_ = dot(p, uSurf.xy) - uSurf.z; float along = dot(p, vec2(-uSurf.y, uSurf.x));
            if (!near_) depth = max(0.016 * out_ + 0.02 - exp(-pow((out_ - 190.0) / 34.0, 2.0)), 0.0);
            float bend = (texture2D(uNoise, vec2(along, out_ * 0.25) / 2300.0).r - 0.5) * 110.0 + (texture2D(uNoise, vec2(along, out_ * 0.2) / 640.0).g - 0.5) * 26.0;
            float row = (out_ + bend + uTime * 4.6) / 47.0, at = fract(row), set = texture2D(uNoise, vec2(along / 420.0, floor(row) * 0.137)).g;
            // The fraction is 0 at the front of a wave and grows out to sea behind it.
            float ripe = 0.95 + 2.7 * smoothstep(0.32, 0.68, set), breaks = smoothstep(ripe + 0.5, ripe - 0.5, depth);
            float torn = texture2D(uNoise, p / 13.0 + vec2(0.0, uTime * 0.02)).r * 0.42 + texture2D(uNoise, mat2(0.8, 0.6, -0.6, 0.8) * p / 4.3).b * 0.28 + texture2D(uNoise, mat2(0.6, -0.8, 0.8, 0.6) * p / 71.0).a * 0.30, tail = mix(0.12, 0.62, smoothstep(2.6, 0.5, depth));
            crest = smoothstep(0.0, 0.025, at) * smoothstep(0.34, 0.0, at); wash = breaks * smoothstep(0.0, 0.02, at) * smoothstep(0.30 + 0.25 * tail, 0.62, torn + 0.62 * smoothstep(tail, 0.0, at));
            wash = max(wash, smoothstep(1.5, 0.5, depth) * smoothstep(0.42, 0.62, torn) * 0.75);
            n = normalize(n + vec3(uSurf.x, 0.0, uSurf.y) * 0.30 * smoothstep(9.0, 2.0, depth) * (smoothstep(0.75, 1.0, at) * -1.0 + smoothstep(0.0, 0.1, at) * smoothstep(0.5, 0.1, at)));
          }
          // Seen low, only the near sides of waves show, and they lean toward the eye.
          float facing = max(dot(v, n), 0.0) * 0.75 + 0.2 * smoothstep(40.0, 900.0, dist), mirror = 0.02 + 0.98 * pow(1.0 - min(facing, 1.0), 5.0);
          vec3 r = reflect(-v, n); float bearing = atan(r.x, -r.z) / 6.2831853 + uHeading;
          vec3 sky = air(bearing, clamp(sqrt(asin(clamp(abs(r.y) + 0.12, 0.0, 1.0)) / 1.5707963), 0.1, 0.99));
          vec3 body = mix(vec3(0.16, 0.17, 0.11), mix(vec3(0.030, 0.062, 0.070), vec3(0.022, 0.044, 0.060), broad.r), smoothstep(0.0, 1.8, depth));
          vec3 c = mix(body, sky, mirror) + uSunColor * pow(max(dot(n, normalize(v + uSun)), 0.0), 260.0) * 5.0;
          // Low surf runs up the sand.
          float swell = sin(depth * 9.0 + uTime * 0.7 + broad.g * 9.0), lace = texture2D(uNoise, p / 3.1 + uTime * 0.01).r;
          float foam = near_ ? smoothstep(0.5, 0.95, swell) * smoothstep(0.95, 0.25, depth) * smoothstep(0.35, 0.6, lace) + smoothstep(0.1, 0.02, depth) * 0.7 : 0.0;
          foam += smoothstep(0.72, 0.8, texture2D(uNoise, p / 23.0 + uTime * vec2(0.012, 0.004)).b * 0.6 + broad.b * 0.4) * 0.25;
          if (uShore > 0.5) {
            // Clear green water over the ledges, weed offshore, and swell breaking white on the rocks.
            if (near_) c = mix(c, mix(vec3(0.050, 0.135, 0.120), sky, mirror), smoothstep(3.6, 0.6, depth) * 0.75);
            c *= 1.0 - 0.35 * smoothstep(0.6, 0.75, texture2D(uNoise, p / 61.0).g) * smoothstep(1.2, 2.5, depth) * smoothstep(6.0, 4.0, depth);
            float surge = 0.5 + 0.5 * sin(uTime * 0.8 + depth * 2.4 + broad.r * 21.0), churn = texture2D(uNoise, p / 6.7 + uTime * vec2(0.02, -0.015)).g * 0.6 + lace * 0.4;
            if (near_) foam += smoothstep(1.0 + 1.6 * surge, 0.1, depth) * smoothstep(0.38, 0.62, churn) * 0.95;
          }
          if (uSurf.w > 0.5) {
            // Water with sand stirred through it goes from slate to jade, and lets the light through at the lip of a wave.
            c = mix(c, mix(vec3(0.075, 0.150, 0.140), sky, mirror * 0.8), smoothstep(6.5, 1.0, depth) * 0.7);
            c += vec3(0.02, 0.07, 0.055) * crest * smoothstep(6.0, 2.0, depth);
            foam = foam * 0.6 + wash;
          }
          c = mix(c, vec3(0.82, 0.86, 0.86), clamp(foam, 0.0, 0.9));
          vec3 far_ = vec3(0.0); float look = atan(ray.x, -ray.z) / 6.2831853 + uHeading; for (int i = -2; i <= 2; i++) far_ += air(look + float(i) * 0.02, 0.14) / 5.0;
          gl_FragColor = vec4(mix(c, far_ * 0.92, 1.0 - exp(-dist / 6500.0)), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new Mesh(g, material); this.mesh.position.y = course.data.sea!; this.mesh.frustumCulled = false;
    // Ponds and burns do not mirror it.
    this.mesh.layers.set(1);
  }
  update(time: number): void { this.time.value = time; }
}
