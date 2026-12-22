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
    actorLight = actorShadow( transpose( mat3( viewMatrix ) ) * ( - vViewPosition - viewMatrix[ 3 ].xyz ) );
  #endif`).replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= actorLight;');

const GLSL = /* glsl */`
#define ACTOR_SHADOWS
uniform sampler2D uActorMap; uniform mat4 uActorMatrix[${SLOTS}]; uniform vec4 uActorInfo[${SLOTS}];
float actorTap(vec2 uv, float d) { return step(d, texture2D(uActorMap, uv).r); }
float actorShadow(vec3 world) {
  float light = 1.0;
  for (int i = 0; i < ${SLOTS}; i++) {
    vec3 q = (uActorMatrix[i] * vec4(world, 1.0)).xyz;
    if (uActorInfo[i].x < 0.5 || q.x < 0.02 || q.x > 0.98 || q.y < 0.02 || q.y > 0.98 || q.z > 1.0) continue;
    // Shadows soften with the distance between the caster and the ground.
    float texel = uActorInfo[i].y, d = q.z - uActorInfo[i].z, sum = 0.0, spin = fract(sin(dot(gl_FragCoord.xy, vec2(12.99, 78.23))) * 43758.5) * 6.283;
    for (int k = 0; k < 8; k++) {
      float a = spin + float(k) * 2.4, r = sqrt((float(k) + 0.5) / 8.0) * 2.2 * texel;
      vec2 uv = q.xy + vec2(cos(a), sin(a)) * r;
      sum += actorTap(vec2((uv.x + float(i)) / ${SLOTS}.0, uv.y), d);
    }
    light = min(light, sum / 8.0);
  }
  return light;
}`;

export class ActorShadows {
  private readonly target: WebGLRenderTarget;
  private readonly slots: { object: Object3D; size: number; lift: number; camera: OrthographicCamera }[] = [];
  private readonly uniforms: Record<string, IUniform>;
  private readonly depth: ShaderMaterial;
  private readonly bias = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

  constructor(private readonly sun: Vector3, private readonly resolution: number) {
    this.target = new WebGLRenderTarget(resolution * SLOTS, resolution, { type: HalfFloatType, format: RedFormat, minFilter: NearestFilter, magFilter: NearestFilter });
    this.uniforms = {
      uActorMap: { value: this.target.texture }, uActorMatrix: { value: Array.from({ length: SLOTS }, () => new Matrix4()) },
      uActorInfo: { value: Array.from({ length: SLOTS }, () => new Vector4()) },
    };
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
    this.slots.push({ object, size, lift, camera });
  }

  /** Teaches every lit material in the scene to read these maps. */
  install(root: Object3D): void {
    const seen = new Set<MeshStandardMaterial>();
    root.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (!(m instanceof MeshStandardMaterial) || seen.has(m)) continue;
        seen.add(m);
        const own = m.onBeforeCompile, key = own.toString() + m.customProgramCacheKey();
        m.onBeforeCompile = (s, r) => {
          own.call(m, s, r);
          Object.assign(s.uniforms, this.uniforms);
          s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${GLSL}`);
        };
        m.customProgramCacheKey = () => `${key}+actors`;
        m.needsUpdate = true;
      }
    });
  }

  render(renderer: WebGLRenderer, scene: Scene): void {
    const target = renderer.getRenderTarget(), auto = renderer.autoClear, color = renderer.getClearColor(new Color()), alpha = renderer.getClearAlpha(), bake = renderer.shadowMap.needsUpdate;
    renderer.autoClear = false; renderer.setClearColor(0xffffff, 1); renderer.shadowMap.needsUpdate = false;
    this.target.viewport.set(0, 0, this.target.width, this.target.height); renderer.setRenderTarget(this.target); renderer.clear();
    scene.overrideMaterial = this.depth;
    this.slots.forEach((s, i) => {
      (this.uniforms.uActorInfo.value[i] as Vector4).set(s.object.visible ? 1 : 0, 1 / this.resolution, 0.03 / DEPTH, 0);
      if (!s.object.visible) return;
      const c = s.camera, at = s.object.getWorldPosition(new Vector3()); at.y += s.lift;
      c.position.copy(at).addScaledVector(this.sun, DEPTH / 2); c.lookAt(at); c.updateMatrixWorld();
      const k = 2 / s.size;
      (this.uniforms.uActorMatrix.value[i] as Matrix4).makeScale(k, k, -2 / DEPTH).setPosition(0, 0, -1).multiply(c.matrixWorldInverse).premultiply(this.bias);
      this.target.viewport.set(i * this.resolution, 0, this.resolution, this.resolution); renderer.setRenderTarget(this.target);
      renderer.render(scene, c);
    });
    scene.overrideMaterial = null;
    renderer.setRenderTarget(target); renderer.autoClear = auto; renderer.setClearColor(color, alpha); renderer.shadowMap.needsUpdate = bake;
  }
}
