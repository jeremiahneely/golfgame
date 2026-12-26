import {
  Color, DoubleSide, HalfFloatType, Matrix4, Mesh, MeshStandardMaterial, NearestFilter, NoBlending, OrthographicCamera, RedFormat, ShaderChunk, ShaderMaterial, Vector3, Vector4,
  WebGLRenderTarget, type IUniform, type Object3D, type Scene, type WebGLRenderer,
} from 'three';

/**
 * Shadows for the things that move. The trees' shadow map is baked once, so the golfer and the cart
 * get small maps of their own, sampled by every lit material alongside the baked one.
 */
const SLOTS = 2, DEPTH = 14, LAYER = 5;

ShaderChunk.lights_fragment_begin = ShaderChunk.lights_fragment_begin.replace('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )', /* glsl */`
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
  float actorLight = 1.0;
  #ifdef ACTOR_SHADOWS
    vec3 litAt = transpose( mat3( viewMatrix ) ) * ( - vViewPosition - viewMatrix[ 3 ].xyz );
    actorLight = actorShadow( litAt + transpose( mat3( viewMatrix ) ) * geometryNormal * 0.014 ) * cloudShade( litAt );
    weatherOn( material.diffuseContribution, material.roughness, material.specularF90, litAt, ( transpose( mat3( viewMatrix ) ) * geometryNormal ).y );
  #endif`).replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= actorLight;');

const GLSL = /* glsl */`
#define ACTOR_SHADOWS
uniform sampler2D uActorMap; uniform mat4 uActorMatrix[${SLOTS}]; uniform vec4 uActorInfo[${SLOTS}];
uniform vec4 uCloud, uCover;
/** How far the weather is kept off this spot: a swept green. Shaders of the ground set it. */
float swept = 0.0, turfHere = 0.22;
float cloudHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float cloudNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(cloudHash(i), cloudHash(i + vec2(1.0, 0.0)), f.x), mix(cloudHash(i + vec2(0.0, 1.0)), cloudHash(i + 1.0), f.x), f.y); }
/** Shadows of drifting clouds on the land further off. The player stays in the sun, where the shadow would only dull the picture. */
float cloudShade(vec3 world) {
  float far = smoothstep(uCloud.w, uCloud.w * 3.5, distance(world.xz, cameraPosition.xz)); if (far <= 0.0) return 1.0;
  vec2 p = (world.xz + uCloud.xy) / 150.0; float n = cloudNoise(p) * 0.62 + cloudNoise(p * 2.3 + 7.0) * 0.26 + cloudNoise(p * 5.1 + 3.0) * 0.12;
  return 1.0 - uCloud.z * far * smoothstep(0.5, 0.66, n);
}
/** Lays snow, frost and water on a surface that faces up. */
void weatherOn(inout vec3 c, inout float rough, inout float edge, vec3 world, float up) {
  if (uCover.x + uCover.y + uCover.z <= 0.0) return;
  float n = cloudNoise(world.xz * 0.9) * 0.6 + cloudNoise(world.xz * 3.7 + world.y * 2.0) * 0.4, flat_ = smoothstep(0.12, 0.75, up);
  float snow = uCover.x * flat_ * (1.0 - swept) * smoothstep(0.02, 0.42, n + 0.12), ice = uCover.y * flat_ * turfHere * (0.45 + 0.65 * n) * (1.0 - swept * 0.35), wet = uCover.z * (0.35 + 0.65 * flat_);
  c = mix(c * (1.0 - 0.24 * wet), vec3(0.50, 0.54, 0.51), clamp(ice, 0.0, 0.68)); rough = mix(rough, 0.42, wet * 0.65); edge = mix(edge, 1.0, wet * 0.5);
  c = mix(c, vec3(0.80, 0.84, 0.90) * (0.88 + 0.16 * n), snow); rough = mix(rough, 0.85, snow);
}
float actorTap(vec2 uv, float d) { return step(d, texture2D(uActorMap, uv).r); }
float actorShadow(vec3 world) {
  float light = 1.0;
  for (int i = 0; i < ${SLOTS}; i++) {
    vec3 q = (uActorMatrix[i] * vec4(world, 1.0)).xyz;
    if (uActorInfo[i].x < 0.5 || q.x < 0.02 || q.x > 0.98 || q.y < 0.02 || q.y > 0.98) continue;
    // Stable local penumbra: use the caster's depth to estimate separation
    // from the receiver, and lock the Vogel pattern to the shadow texel grid.
    // The extra tap is made only inside an actor's small shadow footprint.
    // Under a low sun the ground runs on past the far end of the map, where it is still shaded by whatever the map holds.
    float texel = uActorInfo[i].y, d = min(q.z, 1.0) - uActorInfo[i].z, sum = 0.0;
    float blocker = texture2D(uActorMap, vec2((q.x + float(i)) / ${SLOTS}.0, q.y)).r;
    float separation = clamp((d - blocker) * ${DEPTH}.0, 0.0, 4.0);
    float radius = clamp((0.008 + 0.008 * separation) / max(uActorInfo[i].w, 0.5), texel * 1.2, texel * 3.8);
    float spin = cloudHash(floor(q.xy / texel) + float(i) * 13.0) * 6.283;
    for (int k = 0; k < 8; k++) {
      float a = spin + float(k) * 2.4, r = sqrt((float(k) + 0.5) / 8.0) * radius;
      vec2 uv = q.xy + vec2(cos(a), sin(a)) * r;
      sum += actorTap(vec2((uv.x + float(i)) / ${SLOTS}.0, uv.y), d);
    }
    light = min(light, sum / 8.0);
  }
  return light;
}`;

/** Whether something is out of the weather: a person, a cart, or a ball. */
export const dryIn = (o: Object3D | null): boolean => { for (let p = o; p; p = p.parent) if ((p as { isSkinnedMesh?: boolean }).isSkinnedMesh || p.userData.dry) return true; return false; };

/** What each material was before it was taught to read the maps. The clubs' materials outlive a course, so they are taught again for the next one. */
const PLAIN = new WeakMap<MeshStandardMaterial, { own: MeshStandardMaterial['onBeforeCompile']; key: string }>();

export class ActorShadows {
  private readonly target: WebGLRenderTarget;
  private readonly slots: { object: Object3D; size: number; lift: number; camera: OrthographicCamera; drawn: Matrix4 }[] = [];
  private readonly uniforms: Record<string, IUniform>;
  /** Drift of the clouds in x and z, how dark their shadows are, and the distance at which they start. */
  readonly cloud = new Vector4(0, 0, 0.62, 70);
  private readonly depth: ShaderMaterial;
  private readonly bias = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

  private readonly dry: Record<string, IUniform>;

  constructor(private readonly sun: Vector3, private resolution: number, cover: IUniform) {
    this.target = new WebGLRenderTarget(resolution * SLOTS, resolution, { type: HalfFloatType, format: RedFormat, minFilter: NearestFilter, magFilter: NearestFilter });
    this.uniforms = {
      uActorMap: { value: this.target.texture }, uActorMatrix: { value: Array.from({ length: SLOTS }, () => new Matrix4()) },
      uActorInfo: { value: Array.from({ length: SLOTS }, () => new Vector4()) }, uCloud: { value: this.cloud }, uCover: cover,
    };
    // People and what they hold shake it off.
    this.dry = { ...this.uniforms, uCover: { value: new Vector4() } };
    // Depth goes out as plain distance along the sunlight, whatever depth convention the canvas uses.
    this.depth = new ShaderMaterial({
      side: DoubleSide, blending: NoBlending,
      vertexShader: '#include <common>\n#include <skinning_pars_vertex>\nvarying float vD; void main(){\n#include <skinbase_vertex>\n#include <begin_vertex>\n#include <skinning_vertex>\nvec4 v = viewMatrix * modelMatrix * vec4(transformed, 1.0); vD = -v.z; gl_Position = projectionMatrix * v; }',
      fragmentShader: `varying float vD; void main(){ gl_FragColor = vec4(vD / ${DEPTH.toFixed(1)}, 0.0, 0.0, 1.0); }`,
    });
  }

  /** `size` is the width in metres the map covers, `lift` how far above the object's origin it is centred. */
  add(object: Object3D, size: number, lift: number): void {
    const layer = LAYER + this.slots.length, camera = new OrthographicCamera(-size / 2, size / 2, size / 2, -size / 2, 0, DEPTH);
    camera.layers.set(layer);
    object.traverse((o) => { if (o instanceof Mesh && o.castShadow) { o.layers.enable(layer); o.castShadow = false; } });
    this.slots.push({ object, size, lift, camera, drawn: new Matrix4().makeScale(0, 0, 0) });
  }

  /** Indoors the room's own light casts the shadows, and these maps have nothing to say. */
  indoors(o: Object3D, yes: boolean): void {
    if (yes) for (const v of this.uniforms.uActorInfo.value as Vector4[]) v.x = 0;
    this.slots.forEach((s, i) => { if (s.object === o) o.traverse((m) => { if (m instanceof Mesh && m.layers.isEnabled(LAYER + i)) m.castShadow = yes; }); });
  }
  /** The sun has moved, so every shadow is drawn anew. */
  stale(): void { for (const s of this.slots) s.drawn.makeScale(0, 0, 0); }
  resize(resolution: number): void { this.resolution = resolution; this.target.setSize(resolution * SLOTS, resolution); for (const s of this.slots) s.drawn.makeScale(0, 0, 0); }

  /** Teaches every lit material in the scene to read these maps. */
  install(root: Object3D): void {
    const seen = new Set<MeshStandardMaterial>();
    root.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (!(m instanceof MeshStandardMaterial) || seen.has(m)) continue;
        seen.add(m); const uniforms = dryIn(o) ? this.dry : this.uniforms;
        if (!PLAIN.has(m)) PLAIN.set(m, { own: m.onBeforeCompile, key: m.onBeforeCompile.toString() + m.customProgramCacheKey() });
        const { own, key } = PLAIN.get(m)!;
        m.onBeforeCompile = (s, r) => {
          own.call(m, s, r);
          Object.assign(s.uniforms, uniforms);
          s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${GLSL}`);
        };
        m.customProgramCacheKey = () => `${key}+actors`;
        m.needsUpdate = true;
      }
    });
  }

  /** `parked` tells which things keep their shape while they stand still, so that their shadow is drawn once. */
  render(renderer: WebGLRenderer, scene: Scene, eye: Vector3, parked: (o: Object3D) => boolean): void {
    const target = renderer.getRenderTarget(), auto = renderer.autoClear, color = renderer.getClearColor(new Color()), alpha = renderer.getClearAlpha(), bake = renderer.shadowMap.needsUpdate;
    renderer.autoClear = false; renderer.setClearColor(0xffffff, 1); renderer.shadowMap.needsUpdate = false;
    scene.overrideMaterial = this.depth;
    this.slots.forEach((s, i) => {
      // From this far off the shadow is a pixel or two.
      const seen = s.object.visible && s.object.position.distanceToSquared(eye) < 140 ** 2;
      (this.uniforms.uActorInfo.value[i] as Vector4).set(seen ? 1 : 0, 1 / this.resolution, 0.03 / DEPTH, s.size);
      if (!seen) return;
      s.object.updateWorldMatrix(true, false);
      if (parked(s.object) && s.drawn.equals(s.object.matrixWorld)) return;
      s.drawn.copy(s.object.matrixWorld);
      const c = s.camera, at = s.object.getWorldPosition(new Vector3()); at.y += s.lift;
      c.position.copy(at).addScaledVector(this.sun, DEPTH / 2); c.lookAt(at); c.updateMatrixWorld();
      const k = 2 / s.size;
      (this.uniforms.uActorMatrix.value[i] as Matrix4).makeScale(k, k, -2 / DEPTH).setPosition(0, 0, -1).multiply(c.matrixWorldInverse).premultiply(this.bias);
      this.target.viewport.set(i * this.resolution, 0, this.resolution, this.resolution); this.target.scissor.copy(this.target.viewport); this.target.scissorTest = true; renderer.setRenderTarget(this.target); renderer.clear();
      renderer.render(scene, c);
    });
    scene.overrideMaterial = null;
    renderer.setRenderTarget(target); renderer.autoClear = auto; renderer.setClearColor(color, alpha); renderer.shadowMap.needsUpdate = bake;
  }
}
