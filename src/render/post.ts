import {
  DepthTexture, FloatType, HalfFloatType, LinearFilter, Matrix4, Mesh, NearestFilter, NoBlending, OrthographicCamera, PlaneGeometry, RGBAFormat, RGBFormat, ShaderMaterial, UnsignedByteType, UnsignedInt101111Type, Vector2, Vector3, Vector4,
  WebGLRenderTarget, type IUniform, type PerspectiveCamera, type Scene, type PixelFormat, type Texture, type TextureDataType, type WebGLRenderer,
} from 'three';
import type { Air } from './sun';
import { Rush } from './rush';
import { GLARE, LIT, NIGHT_AIR, UNLIT, type NightLight } from './lamps';

const VERTEX = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const LEVELS = 5;
const DISTANCE = /* glsl */`uniform vec2 uClip;
      float distanceAt(sampler2D map, vec2 uv) { float d = texture2D(map, uv).r, z = mix(d * 2.0 - 1.0, d, uReversed); return uClip.y / max(z + uClip.x, 1e-9); }`;

/**
 * Everything between the scene and the screen. The scene is drawn in high dynamic range, then given soft shading where
 * surfaces meet, glow around the brightest light and a film response, and finally sharpened up to the screen's own pixels.
 */
export class Post {
  private readonly scene: WebGLRenderTarget;
  private readonly shade: WebGLRenderTarget;
  private readonly graded: WebGLRenderTarget;
  private readonly soft: WebGLRenderTarget;
  private readonly glow: WebGLRenderTarget[] = [];
  private readonly colour: { type: TextureDataType; format: PixelFormat };
  /** Where the lens is focused in metres, and how wide the blur behind that grows as a share of the picture's height. */
  readonly lens = new Vector2(10, 0);
  /** The streaks of speed in a fast cart. */
  readonly rush = new Rush();
  private readonly quad = new Mesh(new PlaneGeometry(2, 2));
  private readonly flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly size = new Vector2(1, 1);
  private readonly occlude: ShaderMaterial; private readonly down: ShaderMaterial; private readonly up: ShaderMaterial; private readonly blur: ShaderMaterial; private readonly grade: ShaderMaterial; private readonly finish: ShaderMaterial;

  constructor(private readonly renderer: WebGLRenderer, samples: number, occlusionSteps: number, private readonly air: Air, compact = false) {
    // Half the bytes a pixel. Phones have little memory bandwidth, and a smoothed picture is read and written four times over.
    const colour = this.colour = compact ? { type: UnsignedInt101111Type, format: RGBFormat } : { type: HalfFloatType, format: RGBAFormat };
    this.scene = new WebGLRenderTarget(1, 1, { ...colour, samples, depthTexture: new DepthTexture(1, 1, FloatType) });
    this.shade = new WebGLRenderTarget(1, 1, { type: UnsignedByteType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
    this.graded = new WebGLRenderTarget(1, 1, { type: UnsignedByteType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
    this.soft = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
    for (let i = 0; i < LEVELS; i++) this.glow.push(new WebGLRenderTarget(1, 1, { ...colour, depthBuffer: false }));
    const depth = this.scene.depthTexture!; depth.minFilter = depth.magFilter = NearestFilter;
    const pass = (fragmentShader: string, uniforms: Record<string, IUniform>) => new ShaderMaterial({ vertexShader: VERTEX, fragmentShader: `varying vec2 vUv;\n${fragmentShader}`, uniforms, depthTest: false, depthWrite: false, toneMapped: false, blending: NoBlending });

    this.occlude = pass(/* glsl */`
      uniform sampler2D uDepth; uniform mat4 uUnproject; uniform vec2 uPixel; uniform float uReversed, uScale;
      vec3 at(vec2 uv) { float d = texture2D(uDepth, clamp(uv, 0.001, 0.999)).r; vec4 p = uUnproject * vec4(uv * 2.0 - 1.0, mix(d * 2.0 - 1.0, d, uReversed), 1.0); return p.xyz / p.w; }
      void main() {
        vec3 p = at(vUv); float dist = -p.z;
        if (dist <= 0.065 || dist > 90.0) { gl_FragColor = vec4(1.0); return; }
        // Use the flatter neighbour on each side so edges keep their own surface.
        vec3 r = at(vUv + vec2(uPixel.x, 0.0)) - p, l = p - at(vUv - vec2(uPixel.x, 0.0)), t = at(vUv + vec2(0.0, uPixel.y)) - p, b = p - at(vUv - vec2(0.0, uPixel.y));
        vec3 across = abs(r.z) < abs(l.z) ? r : l, upward = abs(t.z) < abs(b.z) ? t : b;
        vec3 crossN = cross(across, upward); vec3 n = crossN / max(length(crossN), 1e-6);
        if (dot(n, -p) < 0.0) n = -n;
        float reach = 0.32 + dist * 0.018, radius = clamp(reach * uScale / dist, 2.0 * uPixel.y, 0.13);
        float spin = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853, sum = 0.0;
        for (int i = 0; i < STEPS; i++) {
          float k = (float(i) + 0.5) / float(STEPS), a = spin + float(i) * 2.39996;
          vec2 o = vec2(cos(a) * uPixel.x / uPixel.y, sin(a)) * radius * k;
          vec3 v = at(vUv + o) - p; float len2 = dot(v, v);
          float len = sqrt(max(len2, 1e-6));
          // Angular occlusion, with a metre-scaled bias and a compact
          // physical radius. Background depth discontinuities contribute zero.
          float occult = max(0.0, (dot(v, n) - 0.018 - dist * 0.0018) / max(len, 0.025));
          sum += occult * (1.0 - smoothstep(0.0, reach * reach, len2));
        }
        float ao = clamp(1.0 - sum * 2.6 / float(STEPS), 0.36, 1.0);
        gl_FragColor = vec4(mix(ao, 1.0, smoothstep(55.0, 90.0, dist)), clamp(dist / 90.0, 0.0, 1.0), 0.0, 1.0);
      }`, { uDepth: { value: depth }, uUnproject: { value: new Matrix4() }, uPixel: { value: new Vector2() }, uReversed: { value: 0 }, uScale: { value: 1 } });
    this.steps = occlusionSteps; this.occlude.defines = { STEPS: Math.max(1, occlusionSteps) };

    this.down = pass(/* glsl */`
      uniform sampler2D uFrom; uniform vec2 uPixel; uniform float uFirst;
      vec3 tap(vec2 o) { vec3 c = clamp(texture2D(uFrom, vUv + o * uPixel).rgb, 0.0, 24.0); return uFirst > 0.5 ? c / (1.0 + max(c.r, max(c.g, c.b))) : c; }
      void main() {
        vec3 c = tap(vec2(0.0)) * 0.25 + (tap(vec2(-1.0)) + tap(vec2(1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, -1.0))) * 0.125 + (tap(vec2(2.0, 0.0)) + tap(vec2(-2.0, 0.0)) + tap(vec2(0.0, 2.0)) + tap(vec2(0.0, -2.0))) * 0.0625;
        if (uFirst > 0.5) { c /= max(0.05, 1.0 - max(c.r, max(c.g, c.b))); float l = max(c.r, max(c.g, c.b)); c *= smoothstep(1.1, 3.5, l); }
        gl_FragColor = vec4(c, 1.0);
      }`, { uFrom: { value: null }, uPixel: { value: new Vector2() }, uFirst: { value: 0 } });
    this.up = pass(/* glsl */`
      uniform sampler2D uFrom, uSame; uniform vec2 uPixel;
      void main() {
        vec3 c = vec3(0.0);
        for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) c += texture2D(uFrom, vUv + vec2(x, y) * uPixel).rgb * (x == 0 ? 2.0 : 1.0) * (y == 0 ? 2.0 : 1.0) / 16.0;
        gl_FragColor = vec4(texture2D(uSame, vUv).rgb + c * 0.85, 1.0);
      }`, { uFrom: { value: null }, uSame: { value: null }, uPixel: { value: new Vector2() } });

    this.blur = pass(/* glsl */`
      uniform sampler2D uScene, uDepth; uniform vec2 uPixel, uLens; uniform float uReversed, uAspect;
      ${DISTANCE}
      // How far out of focus a distance is, 0 to 1. Only what lies behind the subject softens.
      float soft(vec2 uv) { float d = distanceAt(uDepth, uv); return clamp((d - uLens.x) / (uLens.x * 1.5 + 4.0), 0.0, 1.0); }
      void main() {
        float here = soft(vUv), spin = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853, total = 0.001; vec3 sum = vec3(0.0);
        for (int i = 0; i < 26; i++) {
          float r = sqrt((float(i) + 0.5) / 26.0), a = spin + float(i) * 2.39996;
          vec2 uv = vUv + vec2(cos(a) / uAspect, sin(a)) * r * uLens.y * here;
          // Sharp things in front must not smear into the blur behind them.
          float w = smoothstep(0.0, 0.25, soft(uv)); vec3 c = clamp(texture2D(uScene, uv).rgb, 0.0, 9.0); w *= 1.0 + dot(c, vec3(0.2)); sum += c * w; total += w;
        }
        gl_FragColor = vec4(sum / total, smoothstep(0.02, 0.3, here) * step(0.01, total));
      }`, { uScene: { value: this.scene.texture }, uDepth: { value: depth }, uPixel: { value: new Vector2() }, uLens: { value: new Vector2(10, 0) }, uReversed: { value: 0 }, uAspect: { value: 1 }, uClip: { value: new Vector2() } });

    this.grade = pass(/* glsl */`
      uniform sampler2D uScene, uGlow, uShade, uDepth, uBlur; uniform vec2 uShadePixel; uniform vec3 uSunAt, uSun; uniform mat4 uUnproject, uView; uniform float uAspect, uExposure, uReversed, uSoft, uGlowAmount, uShaded, uPainted, uNight, uThick; uniform vec4 uAirIn, uLook; uniform vec3 uMood;
      uniform sampler2D uLamps; uniform vec4 uLampArea;
      ${DISTANCE}
      // The eye opens up in deep shade, so that however strong the sun, the lie of a ball in the shadow of a tree can still be read.
      float opened(vec3 c) { return 1.0 + 0.3 * uMood.x * (1.0 - smoothstep(0.0, 0.16, dot(c, vec3(0.2126, 0.7152, 0.0722)))); }
      // The print: teal in the shade and warm in the light, more of both as the sun goes down, turf a little less green, and more depth between.
      vec3 staged(vec3 c) {
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722)), green = clamp((c.g - max(c.r, c.b)) * 3.0, 0.0, 1.0);
        vec3 s = mix(c, mix(vec3(l), c * vec3(1.10, 0.97, 0.90), 0.93), green * (1.0 - 0.8 * uMood.z));
        s *= mix(mix(vec3(0.96, 1.0, 1.05), vec3(1.04, 1.0, 0.94), smoothstep(0.08, 0.62, l)), mix(vec3(0.98, 0.99, 1.05), vec3(1.06, 1.0, 0.91), smoothstep(0.08, 0.55, l)), uMood.z);
        s = mix(s, s * s * (3.0 - 2.0 * min(s, 1.0)), 0.26 * smoothstep(0.08, 0.35, l));
        return mix(c, s, uMood.x);
      }
      // Film response after Troy Sobotka's AgX: bright colours ease toward white instead of clipping to a garish primary.
      vec3 film(vec3 c) {
        c = mat3(0.842479062253094, 0.0423282422610123, 0.0423756549057051, 0.0784335999999992, 0.878468636469772, 0.0784336, 0.0792237451477643, 0.0791661274605434, 0.879142973793104) * c;
        c = clamp((log2(max(c, 1e-6)) + 12.47393) / 16.5, 0.0, 1.0);
        vec3 x2 = c * c, x4 = x2 * x2;
        c = 15.5 * x4 * x2 - 40.14 * x4 * c + 31.96 * x4 - 6.868 * x2 * c + 0.4298 * x2 + 0.1191 * c - 0.00232;
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        // A restrained negative-style print. Preserve detail in cypress
        // shadows and white sand rather than clipping either to featureless
        // dark green or overbright turf; keep hue closer to the measured light.
        c = pow(max(c, 0.0), vec3(1.19)) * 1.015;
        float m = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = max(vec3(0.0), m + (c - m) * mix(1.11, 0.98, smoothstep(0.65, 0.92, m)));
        c *= mix(vec3(0.982, 1.003, 1.024), vec3(1.018, 1.001, 0.979), smoothstep(0.05, 0.7, l));
        c = staged(c);
        return mat3(1.19687900512017, -0.0528968517574562, -0.0529716355144438, -0.0980208811401368, 1.15190312990417, -0.0980434501171241, -0.0990297440797205, -0.0989611768448433, 1.15107367264116) * c;
      }
      uniform float uRush; uniform vec3 uTravel; uniform mat4 uProject, uCart;
      // Where a spot of the picture is, in front of the eye.
      vec3 spotAt(vec2 uv) { vec4 q = uUnproject * vec4(uv * 2.0 - 1.0, 0.5, 1.0); vec3 d = q.xyz / q.w; return d * (distanceAt(uDepth, uv) / -d.z); }
      bool inCart(vec3 p) { return all(lessThan(abs((uCart * vec4(p, 1.0)).xyz), vec3(1.0))); }
      void main() {
        vec3 c = clamp(texture2D(uScene, vUv).rgb, 0.0, 60.0); float dist = distanceAt(uDepth, vUv);
        if (uRush > 0.0) {
          vec3 p = spotAt(vUv);
          if (!inCart(p)) {
            // Where this spot was on the screen as the shutter opened, the eye not yet having travelled so far.
            vec3 was = p + uTravel; was.z = min(was.z, -0.3);
            vec4 q = uProject * vec4(was, 1.0); vec2 streak = q.xy / q.w * 0.5 + 0.5 - vUv;
            float len = length(streak); streak *= min(1.0, 0.09 / max(len, 1e-5));
            if (len > 0.0015) {
              // The cart is left out, so that it never smears over the ground.
              float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), total = 0.001; vec3 sum = c * 0.001;
              for (int i = 0; i < 12; i++) {
                vec2 at = vUv + streak * ((float(i) + jitter) / 12.0 - 0.5);
                float w = inCart(spotAt(at)) ? 0.0 : 1.0; sum += clamp(texture2D(uScene, at).rgb, 0.0, 60.0) * w; total += w;
              }
              c = sum / total;
            }
          }
        }
        // The shading pass is noisy by design; average neighbours at a similar depth.
        if (uShaded > 0.5 && dist < 90.0) {
          // Cross-bilateral reconstruction: blend only equal-depth neighbours.
          // True depth (not the bilinearly interpolated AO depth) controls the
          // allowed interval, so tree silhouettes don't acquire dark halos.
          float z = dist / 90.0;
          float tol = (0.18 + dist * 0.025) / 90.0;
          float ao = 0.0, w = 0.0;
          for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
            vec2 o = vec2(x, y);
            vec2 s = texture2D(uShade, vUv + o * uShadePixel).rg;
            float k = (1.0 - smoothstep(tol, tol * 2.5, abs(s.g - z))) * (x == 0 ? 2.0 : 1.0) * (y == 0 ? 2.0 : 1.0);
            ao += s.r * k; w += k;
          }
          ao = w > 0.001 ? ao / w : 1.0;
          c *= mix(vec3(0.24, 0.27, 0.31), vec3(1.0), ao);
        }
        // Aerial perspective: blue skylight scattering over the low fairway,
        // thinner air when looking upward, a restrained forward sun glow.
        // Sky pixels are already photographed, so never veil them twice.
        vec4 far = uUnproject * vec4(vUv * 2.0 - 1.0, 0.5, 1.0);
        vec3 ray = normalize(mat3(uView) * (far.xyz / far.w));
        float toSun = max(dot(ray, uSun), 0.0);
        vec3 air = mix(mix(vec3(0.40, 0.50, 0.63), vec3(0.36, 0.48, 0.66), uMood.x), mix(vec3(0.91, 0.83, 0.69), vec3(1.0, 0.85, 0.64), uMood.x), mix(0.56, 0.7, uMood.x) * pow(toSun, 5.0));
        // A low sun turns the haze gold, and in bad weather the air has the colour of the cloud.
        air = mix(mix(air, mix(vec3(0.46, 0.42, 0.52), vec3(1.3, 0.78, 0.38), pow(toSun, 3.0)), uLook.y * 0.85), uAirIn.rgb, uAirIn.a);
        float optical = max(dist - 20.0, 0.0) * mix(1.0, 0.40, smoothstep(0.02, 0.30, ray.y));
        float surface = step(0.0000003, mix(1.0 - texture2D(uDepth, vUv).r, texture2D(uDepth, vUv).r, uReversed));
        // An edge against the sky is part land, part sky, and in thick air that land has to go under like the rest, or it draws a line along the hills.
        if (surface < 0.5 && uAirIn.a > 0.01) {
          float near_ = min(distanceAt(uDepth, vUv - vec2(0.0, uShadePixel.y * 0.5)), min(distanceAt(uDepth, vUv - vec2(uShadePixel.x * 0.5, 0.0)), distanceAt(uDepth, vUv + vec2(uShadePixel.x * 0.5, 0.0))));
          if (near_ < 50000.0) { dist = near_; optical = max(dist - 20.0, 0.0); surface = uAirIn.a; }
        }
        // Mountains a course paints itself, from uPainted metres out, already carry their own air.
        float haze = (1.0 - exp(-optical * 0.00031 * (1.0 + 0.35 * uMood.x) * uThick)) * surface * mix(0.87, 1.0, uAirIn.a) * (1.0 - smoothstep(uPainted, uPainted * 2.2, dist) * (1.0 - uAirIn.a));
        // Floodlit night: each point gets the light that reaches its spot on the ground.
        vec3 lamps = vec3(1.0);
        if (uNight > 0.5) {
          air = vec3(${NIGHT_AIR.join(', ')});
          if (surface > 0.5 && max(c.r, max(c.g, c.b)) < ${GLARE.toFixed(1)}) {
            vec4 p = uUnproject * vec4(vUv * 2.0 - 1.0, mix(texture2D(uDepth, vUv).r * 2.0 - 1.0, texture2D(uDepth, vUv).r, uReversed), 1.0);
            vec2 spot = (uView * vec4(p.xyz / p.w, 1.0)).xz;
            float lit = texture2D(uLamps, (spot - uLampArea.xy) * uLampArea.zw).r;
            lamps = mix(vec3(${UNLIT.join(', ')}), vec3(${LIT.map((v) => v.toFixed(3)).join(', ')}), lit);
          }
        }
        c = mix(c * lamps, air, haze);
        // At night the lens leaves the sky sharp: what it spreads there from the trees has not been dimmed, and would ring them with light.
        if (uSoft > 0.0 && (uNight < 0.5 || surface > 0.5)) { vec4 b = texture2D(uBlur, vUv); c = mix(c, mix(b.rgb * lamps, air, haze), b.a); }
        c += texture2D(uGlow, vUv).rgb * uGlowAmount;
        // A veil of light when looking toward the sun.
        if (uSunAt.z > 0.0) { vec2 d = (vUv - uSunAt.xy) * vec2(uAspect, 1.0); c += vec3(1.0, 0.90, 0.77) * 0.058 * uSunAt.z * exp(-dot(d, d) * 2.4); }
        vec2 q = vUv - 0.5; c *= 1.0 - dot(q, q) * mix(0.23, 0.42, uMood.x);
        gl_FragColor = vec4(clamp(film(c * uExposure * opened(c)), 0.0, 1.0), 1.0);
      }`, { uRush: { value: 0 }, uTravel: { value: new Vector3() }, uProject: { value: new Matrix4() }, uCart: { value: new Matrix4() }, uScene: { value: this.scene.texture }, uGlow: { value: this.glow[0].texture }, uShade: { value: this.shade.texture }, uDepth: { value: depth }, uBlur: { value: this.soft.texture }, uShadePixel: { value: new Vector2() }, uExposure: { value: 1.25 }, uSunAt: { value: new Vector3() }, uSun: { value: new Vector3() }, uUnproject: { value: new Matrix4() }, uView: { value: new Matrix4() }, uAspect: { value: 1 }, uReversed: { value: 0 }, uClip: { value: new Vector2() }, uSoft: { value: 0 }, uShaded: { value: 1 }, uPainted: { value: 1e9 }, uMood: air.mood, uThick: air.thick, uAirIn: air.haze, uLook: air.look, uNight: { value: 0 }, uLamps: { value: null }, uLampArea: { value: new Vector4() }, uGlowAmount: { value: 0.05 } });

    this.finish = pass(/* glsl */`
      uniform sampler2D uFrom; uniform vec2 uPixel; uniform float uTime, uDouble;
      void main() {
        vec3 c = texture2D(uFrom, vUv).rgb, n = texture2D(uFrom, vUv + vec2(0.0, uPixel.y)).rgb, s = texture2D(uFrom, vUv - vec2(0.0, uPixel.y)).rgb, e = texture2D(uFrom, vUv + vec2(uPixel.x, 0.0)).rgb, w = texture2D(uFrom, vUv - vec2(uPixel.x, 0.0)).rgb;
        // Sharpen by as much as the local contrast leaves room for, so edges never ring.
        vec3 lo = min(c, min(min(n, s), min(e, w))), hi = max(c, max(max(n, s), max(e, w)));
        vec3 room = sqrt(clamp(min(lo, 1.0 - hi) / max(hi, 1e-3), 0.0, 1.0)) * -0.17;
        c = clamp((c + (n + s + e + w) * room) / (1.0 + 4.0 * room), 0.0, 1.0);
        // After one too many there are two of everything.
        if (uDouble > 0.0) { vec2 o = vec2(0.028, 0.006 * sin(uTime * 0.02)) * uDouble; c = mix(c, (texture2D(uFrom, vUv + o).rgb + texture2D(uFrom, vUv - o * 0.6).rgb) * 0.5, min(0.62, uDouble)); }
        float grain = fract(sin(dot(gl_FragCoord.xy + uTime, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
        gl_FragColor = vec4(c + grain * 0.006, 1.0);
      }`, { uFrom: { value: this.graded.texture }, uPixel: { value: new Vector2() }, uTime: { value: 0 }, uDouble: { value: 0 } });
    this.quad.frustumCulled = false;
  }

  /** Sets the floodlights' picture for a night course. */
  night(light: NightLight): void { const g = this.grade.uniforms; g.uNight.value = 1; g.uLamps.value = light.map; g.uLampArea.value.copy(light.area); this.lamps = light; }
  private lamps: NightLight | null = null;
  /** How badly the eyes have come apart, from 0. */
  /** From how many metres out the course paints its own distance; see src/courses/crans-sur-sierre.ts. */
  set painted(metres: number) { this.grade.uniforms.uPainted.value = metres; }
  set double(k: number) { this.finish.uniforms.uDouble.value = k; }
  private steps = 0;
  /** Samples of soft shading a pixel; 0 leaves it out. */
  set occlusion(n: number) { this.steps = n; if (n) { this.occlude.defines = { STEPS: n }; this.occlude.needsUpdate = true; } }
  dispose(): void { this.lamps?.map.dispose(); for (const t of [this.scene, this.shade, this.graded, this.soft, ...this.glow, ...this.spares.values()]) t.dispose(); }

  /** Size of the drawn scene in pixels; the canvas may be larger. */
  resize(width: number, height: number): void {
    const w = Math.max(16, Math.round(width)), h = Math.max(16, Math.round(height));
    if (this.size.x === w && this.size.y === h) return;
    this.size.set(w, h); this.scene.setSize(w, h); this.graded.setSize(w, h); this.shade.setSize(Math.ceil(w / 2), Math.ceil(h / 2)); this.soft.setSize(Math.ceil(w / 2), Math.ceil(h / 2));
    this.glow.forEach((g, i) => g.setSize(Math.max(4, w >> (i + 2)), Math.max(4, h >> (i + 2))));
  }

  /** Builds every shader the scene can need while the course loads, or the first sight of each thing would stop the game for a moment. */
  prepare(scene: Scene, camera: PerspectiveCamera): void { const r = this.renderer, was = r.getRenderTarget(); r.setRenderTarget(this.scene); r.compile(scene, camera); r.setRenderTarget(was); }

  private draw(material: ShaderMaterial, to: WebGLRenderTarget | null): void {
    this.quad.material = material; this.renderer.setRenderTarget(to); this.renderer.render(this.quad, this.flat);
  }

  render(scene: Scene, camera: PerspectiveCamera, sun: Vector3, time: number): void {
    const r = this.renderer, bake = r.shadowMap.needsUpdate;
    r.setRenderTarget(this.scene); r.render(scene, camera);
    r.shadowMap.needsUpdate = false;
    const o = this.occlude.uniforms;
    o.uUnproject.value.copy(camera.projectionMatrixInverse); o.uReversed.value = r.state.buffers.depth.getReversed() ? 1 : 0;
    o.uPixel.value.set(1 / this.shade.width, 1 / this.shade.height); o.uScale.value = camera.projectionMatrix.elements[5] * 0.5;
    if (this.steps) this.draw(this.occlude, this.shade);

    let from: Texture = this.scene.texture, w = this.size.x, h = this.size.y;
    const active = this.steps ? LEVELS : 3;
    this.glow.slice(0, active).forEach((g, i) => { const u = this.down.uniforms; u.uFrom.value = from; u.uPixel.value.set((i ? 1 : 1.6) / w, (i ? 1 : 1.6) / h); u.uFirst.value = i ? 0 : 1; this.draw(this.down, g); from = g.texture; w = g.width; h = g.height; });
    // Work back up, adding each wider glow to the one inside it. Targets are swapped so none is read while written.
    for (let i = active - 1; i > 0; i--) {
      const u = this.up.uniforms, small = this.glow[i], big = this.glow[i - 1], spare = this.spare(big);
      u.uFrom.value = small.texture; u.uSame.value = big.texture; u.uPixel.value.set(1 / small.width, 1 / small.height); this.draw(this.up, spare);
      this.glow[i - 1] = spare; this.spares.set(i - 1, big);
    }
    // Distance is k / (z + j) for any projection three makes, in either depth convention.
    const e = camera.projectionMatrix.elements, reversed = o.uReversed.value;
    if (this.lens.y > 0) { const b = this.blur.uniforms; b.uLens.value.copy(this.lens); b.uReversed.value = reversed; b.uClip.value.set(e[10], e[14]); b.uAspect.value = this.size.x / this.size.y; this.draw(this.blur, this.soft); }
    const g = this.grade.uniforms; g.uReversed.value = reversed; g.uClip.value.set(e[10], e[14]); g.uUnproject.value.copy(camera.projectionMatrixInverse); g.uView.value.copy(camera.matrixWorld); g.uSun.value.copy(sun); g.uSoft.value = this.lens.y; g.uShaded.value = this.steps ? 1 : 0;
    const at = SCRATCH.copy(sun).multiplyScalar(1000).add(camera.position), facing = at.clone().sub(camera.position).normalize().dot(camera.getWorldDirection(SCRATCH2));
    at.project(camera); g.uSunAt.value.set(at.x * 0.5 + 0.5, at.y * 0.5 + 0.5, this.lamps ? 0 : Math.max(0, facing) * this.air.look.value.z ** 2); g.uAspect.value = this.size.x / this.size.y;
    g.uGlow.value = this.glow[0].texture; g.uShadePixel.value.set(1 / this.shade.width, 1 / this.shade.height);
    const { strength, travel, cart } = this.rush; g.uRush.value = strength;
    if (strength) { g.uTravel.value.copy(travel); g.uProject.value.copy(camera.projectionMatrix); g.uCart.value.copy(cart); }
    this.draw(this.grade, this.graded);
    this.finish.uniforms.uPixel.value.set(1 / this.size.x, 1 / this.size.y); this.finish.uniforms.uTime.value = (time * 60) % 97;
    this.draw(this.finish, null);
    r.shadowMap.needsUpdate = bake && r.shadowMap.needsUpdate;
  }
  private readonly spares = new Map<number, WebGLRenderTarget>();
  private spare(like: WebGLRenderTarget): WebGLRenderTarget {
    const i = this.glow.indexOf(like); let s = this.spares.get(i);
    if (!s) this.spares.set(i, s = new WebGLRenderTarget(like.width, like.height, { ...this.colour, depthBuffer: false }));
    if (s.width !== like.width || s.height !== like.height) s.setSize(like.width, like.height);
    return s;
  }
}
const SCRATCH = new Vector3(), SCRATCH2 = new Vector3();
