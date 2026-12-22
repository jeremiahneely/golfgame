import {
  DepthTexture, FloatType, HalfFloatType, LinearFilter, Matrix4, Mesh, NearestFilter, NoBlending, OrthographicCamera, PlaneGeometry, ShaderChunk, ShaderMaterial, UnsignedByteType, Vector2, Vector3,
  WebGLRenderTarget, type IUniform, type PerspectiveCamera, type Scene, type Texture, type WebGLRenderer,
} from 'three';

const VERTEX = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const LEVELS = 4;

/**
 * Everything between the scene and the screen. The scene is drawn in high dynamic range, then given soft shading where
 * surfaces meet, glow around the brightest light and a film response, and finally sharpened up to the screen's own pixels.
 */
export class Post {
  private readonly scene: WebGLRenderTarget;
  private readonly shade: WebGLRenderTarget;
  private readonly graded: WebGLRenderTarget;
  private readonly glow: WebGLRenderTarget[] = [];
  private readonly quad = new Mesh(new PlaneGeometry(2, 2));
  private readonly flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly size = new Vector2(1, 1);
  private readonly occlude: ShaderMaterial; private readonly down: ShaderMaterial; private readonly up: ShaderMaterial; private readonly grade: ShaderMaterial; private readonly finish: ShaderMaterial;

  constructor(private readonly renderer: WebGLRenderer, samples: number, occlusionSteps: number) {
    this.scene = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples, depthTexture: new DepthTexture(1, 1, FloatType) });
    this.shade = new WebGLRenderTarget(1, 1, { type: UnsignedByteType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
    this.graded = new WebGLRenderTarget(1, 1, { type: UnsignedByteType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
    for (let i = 0; i < LEVELS; i++) this.glow.push(new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false }));
    const depth = this.scene.depthTexture!; depth.minFilter = depth.magFilter = NearestFilter;
    const pass = (fragmentShader: string, uniforms: Record<string, IUniform>) => new ShaderMaterial({ vertexShader: VERTEX, fragmentShader: `varying vec2 vUv;\n${fragmentShader}`, uniforms, depthTest: false, depthWrite: false, toneMapped: false, blending: NoBlending });

    this.occlude = pass(/* glsl */`
      uniform sampler2D uDepth; uniform mat4 uUnproject; uniform vec2 uPixel; uniform float uReversed, uScale;
      vec3 at(vec2 uv) { float d = texture2D(uDepth, uv).r; vec4 p = uUnproject * vec4(uv * 2.0 - 1.0, mix(d * 2.0 - 1.0, d, uReversed), 1.0); return p.xyz / p.w; }
      void main() {
        vec3 p = at(vUv); float dist = -p.z;
        if (dist > 90.0) { gl_FragColor = vec4(1.0); return; }
        // Use the flatter neighbour on each side so edges keep their own surface.
        vec3 r = at(vUv + vec2(uPixel.x, 0.0)) - p, l = p - at(vUv - vec2(uPixel.x, 0.0)), t = at(vUv + vec2(0.0, uPixel.y)) - p, b = p - at(vUv - vec2(0.0, uPixel.y));
        vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(t.z) < abs(b.z) ? t : b));
        float reach = 0.28 + dist * 0.022, radius = clamp(reach * uScale / dist, 3.0 * uPixel.y, 0.16);
        float spin = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853, sum = 0.0;
        for (int i = 0; i < ${occlusionSteps}; i++) {
          float k = (float(i) + 0.5) / ${occlusionSteps.toFixed(1)}, a = spin + float(i) * 2.39996;
          vec2 o = vec2(cos(a) * uPixel.x / uPixel.y, sin(a)) * radius * k;
          vec3 v = at(vUv + o) - p; float len2 = dot(v, v);
          sum += max(0.0, dot(v, n) - 0.012 - dist * 0.0025) / (len2 + 0.01) * smoothstep(reach * reach, 0.0, len2) * 0.5;
        }
        float ao = clamp(1.0 - sum * 1.5 / ${occlusionSteps.toFixed(1)}, 0.0, 1.0);
        gl_FragColor = vec4(mix(ao, 1.0, smoothstep(55.0, 90.0, dist)), clamp(dist / 90.0, 0.0, 1.0), 0.0, 1.0);
      }`, { uDepth: { value: depth }, uUnproject: { value: new Matrix4() }, uPixel: { value: new Vector2() }, uReversed: { value: 0 }, uScale: { value: 1 } });

    this.down = pass(/* glsl */`
      uniform sampler2D uFrom; uniform vec2 uPixel; uniform float uFirst;
      vec3 tap(vec2 o) { vec3 c = min(texture2D(uFrom, vUv + o * uPixel).rgb, vec3(24.0)); return uFirst > 0.5 ? c / (1.0 + max(c.r, max(c.g, c.b))) : c; }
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
        gl_FragColor = vec4(texture2D(uSame, vUv).rgb + c * 0.75, 1.0);
      }`, { uFrom: { value: null }, uSame: { value: null }, uPixel: { value: new Vector2() } });

    this.grade = pass(/* glsl */`
      #define saturate(a) clamp(a, 0.0, 1.0)
      ${ShaderChunk.tonemapping_pars_fragment.replace(/toneMappingExposure/g, 'uExposure').replace('#ifndef saturate', '#ifndef saturate')}
      uniform sampler2D uScene, uGlow, uShade; uniform vec2 uShadePixel; uniform vec3 uSunAt; uniform float uAspect;
      void main() {
        vec3 c = texture2D(uScene, vUv).rgb;
        // The shading pass is noisy by design; average neighbours at a similar depth.
        vec2 mid = texture2D(uShade, vUv).rg; float ao = mid.r, w = 1.0;
        for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
          vec2 s = texture2D(uShade, vUv + (vec2(x, y) * 1.5 + 0.5) * uShadePixel).rg; float k = step(abs(s.g - mid.g), 0.006 + mid.g * 0.06); ao += s.r * k; w += k;
        }
        ao /= w; c *= mix(vec3(0.16, 0.18, 0.2), vec3(1.0), ao);
        c += texture2D(uGlow, vUv).rgb * 0.075;
        // A veil of light when looking toward the sun.
        if (uSunAt.z > 0.0) { vec2 d = (vUv - uSunAt.xy) * vec2(uAspect, 1.0); c += vec3(1.0, 0.86, 0.66) * 0.10 * uSunAt.z * exp(-dot(d, d) * 2.2); }
        c = ACESFilmicToneMapping(c);
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        // Film print: hold back the strongest greens, cool the shadows, warm the light.
        float green = max(0.0, c.g - max(c.r, c.b)); c = mix(c, vec3(l), green * 0.55);
        c *= mix(vec3(0.95, 1.0, 1.07), vec3(1.035, 1.0, 0.955), smoothstep(0.02, 0.55, l));
        c = mix(vec3(l), c, 1.1);
        vec2 q = vUv - 0.5; c *= 1.0 - dot(q, q) * 0.34;
        c = clamp(c, 0.0, 1.0);
        gl_FragColor = vec4(mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)), 1.0);
      }`, { uScene: { value: this.scene.texture }, uGlow: { value: this.glow[0].texture }, uShade: { value: this.shade.texture }, uShadePixel: { value: new Vector2() }, uExposure: { value: 0.95 }, uSunAt: { value: new Vector3() }, uAspect: { value: 1 } });

    this.finish = pass(/* glsl */`
      uniform sampler2D uFrom; uniform vec2 uPixel; uniform float uTime;
      void main() {
        vec3 c = texture2D(uFrom, vUv).rgb, n = texture2D(uFrom, vUv + vec2(0.0, uPixel.y)).rgb, s = texture2D(uFrom, vUv - vec2(0.0, uPixel.y)).rgb, e = texture2D(uFrom, vUv + vec2(uPixel.x, 0.0)).rgb, w = texture2D(uFrom, vUv - vec2(uPixel.x, 0.0)).rgb;
        // Sharpen by as much as the local contrast leaves room for, so edges never ring.
        vec3 lo = min(c, min(min(n, s), min(e, w))), hi = max(c, max(max(n, s), max(e, w)));
        vec3 room = sqrt(clamp(min(lo, 1.0 - hi) / max(hi, 1e-3), 0.0, 1.0)) * -0.17;
        c = clamp((c + (n + s + e + w) * room) / (1.0 + 4.0 * room), 0.0, 1.0);
        float grain = fract(sin(dot(gl_FragCoord.xy + uTime, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
        gl_FragColor = vec4(c + grain * 0.012, 1.0);
      }`, { uFrom: { value: this.graded.texture }, uPixel: { value: new Vector2() }, uTime: { value: 0 } });
    this.quad.frustumCulled = false;
  }

  /** Size of the drawn scene in pixels; the canvas may be larger. */
  resize(width: number, height: number): void {
    const w = Math.max(16, Math.round(width)), h = Math.max(16, Math.round(height));
    if (this.size.x === w && this.size.y === h) return;
    this.size.set(w, h); this.scene.setSize(w, h); this.graded.setSize(w, h); this.shade.setSize(Math.ceil(w / 2), Math.ceil(h / 2));
    this.glow.forEach((g, i) => g.setSize(Math.max(4, w >> (i + 2)), Math.max(4, h >> (i + 2))));
  }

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
    this.draw(this.occlude, this.shade);

    let from: Texture = this.scene.texture, w = this.size.x, h = this.size.y;
    this.glow.forEach((g, i) => { const u = this.down.uniforms; u.uFrom.value = from; u.uPixel.value.set((i ? 1 : 1.6) / w, (i ? 1 : 1.6) / h); u.uFirst.value = i ? 0 : 1; this.draw(this.down, g); from = g.texture; w = g.width; h = g.height; });
    // Work back up, adding each wider glow to the one inside it. Targets are swapped so none is read while written.
    for (let i = LEVELS - 1; i > 0; i--) {
      const u = this.up.uniforms, small = this.glow[i], big = this.glow[i - 1], spare = this.spare(big);
      u.uFrom.value = small.texture; u.uSame.value = big.texture; u.uPixel.value.set(1 / small.width, 1 / small.height); this.draw(this.up, spare);
      this.glow[i - 1] = spare; this.spares.set(i - 1, big);
    }
    const g = this.grade.uniforms, at = SCRATCH.copy(sun).multiplyScalar(1000).add(camera.position), facing = at.clone().sub(camera.position).normalize().dot(camera.getWorldDirection(SCRATCH2));
    at.project(camera); g.uSunAt.value.set(at.x * 0.5 + 0.5, at.y * 0.5 + 0.5, Math.max(0, facing)); g.uAspect.value = this.size.x / this.size.y;
    g.uGlow.value = this.glow[0].texture; g.uShadePixel.value.set(1 / this.shade.width, 1 / this.shade.height);
    this.draw(this.grade, this.graded);
    this.finish.uniforms.uPixel.value.set(1 / this.size.x, 1 / this.size.y); this.finish.uniforms.uTime.value = (time * 60) % 97;
    this.draw(this.finish, null);
    r.shadowMap.needsUpdate = bake && r.shadowMap.needsUpdate;
  }
  private readonly spares = new Map<number, WebGLRenderTarget>();
  private spare(like: WebGLRenderTarget): WebGLRenderTarget {
    const i = this.glow.indexOf(like); let s = this.spares.get(i);
    if (!s) this.spares.set(i, s = new WebGLRenderTarget(like.width, like.height, { type: HalfFloatType, depthBuffer: false }));
    if (s.width !== like.width || s.height !== like.height) s.setSize(like.width, like.height);
    return s;
  }
}
const SCRATCH = new Vector3(), SCRATCH2 = new Vector3();
