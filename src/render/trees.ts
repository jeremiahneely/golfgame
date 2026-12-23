import {
  Color, DoubleSide, Group, InstancedBufferAttribute, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, MeshStandardMaterial, OrthographicCamera, PlaneGeometry, Quaternion, Scene, ShaderMaterial, UnsignedByteType, Vector3, Vector4, WebGLRenderTarget, ShaderChunk, type IUniform, type WebGLProgramParametersWithUniforms, type Texture, type WebGLRenderer, BufferAttribute, NearestFilter, NoBlending,
} from 'three';
import type { Course, PlacedTree } from '../course/course';
import { TREE_SPECS } from '../course/treeSpecs';
import { rng } from '../physics/types';
import type { Assets, TreeKind, TreeModel } from './assets';

const VIEWS = 8;
const UP = new Vector3(0, 1, 0);
const LEAF: Record<TreeKind, Color> = { pine: new Color(0.95, 1.0, 0.86), oak: new Color(0.78, 0.8, 0.72), locust: new Color(0.66, 0.72, 0.62) };
const leafMap = (m: TreeModel, a: Assets): Texture => m.leaf ?? (m.kind === 'pine' ? a.tex.leafPine : m.kind === 'oak' ? a.tex.leafOak : a.tex.leafLocust);
/** Side of the square a tree is photographed in. Junipers are wider than they are tall. */
const frames = new WeakMap<TreeModel, number>();
function frame(m: TreeModel): number {
  let s = frames.get(m); if (s) return s;
  const p = m.leaves.getAttribute('position'); let r = 0;
  for (let i = 0; i < p.count; i++) r = Math.max(r, Math.hypot(p.getX(i), p.getZ(i)));
  frames.set(m, s = Math.max(m.height, 2 * r) * 1.02); return s;
}
/** What turning does to a green leaf: it loses its blue first and its green later. */
const GOLD = new Color(2.05, 1.12, 0.3);
/** How far each broadleaf tree has turned in early October, 0 to 1. Cottonwoods lead, though some are still green, and most elms wait. */
function turned(id: string, random: () => number): number {
  const a = random(), b = random(), s = TREE_SPECS.find((t) => t.id === id)!; if (s.evergreen || s.shrub) return 0;
  return id.startsWith('cottonwood') ? (a < 0.3 ? 0.12 * b : 0.3 + 0.65 * b) : a < 0.3 ? 0.45 + 0.5 * b : 0.45 * b * b;
}
const leafTint = (m: TreeModel): Color => (m.tint ? new Color(...m.tint) : LEAF[m.kind]);

/**
 * Cuts leaves out of a card. Close up the edge is crisp; once leaves shrink below a pixel, the share of the pixel they
 * cover decides how many of its samples are kept, so far crowns stay feathery instead of closing up into solid flakes.
 */
const coverage = (texels: string, from: string, fill: string): string => /* glsl */`
vec2 perPixel = fwidth(${texels}); float small = smoothstep(${from}, ${from} * 2.6, max(perPixel.x, perPixel.y));
float grit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
diffuseColor.a = mix(smoothstep(0.42, 0.42 + max(fwidth(diffuseColor.a), 0.02), diffuseColor.a), clamp(diffuseColor.a * ${fill} + (grit - 0.5) * 0.24, 0.0, 1.0), small);
if (diffuseColor.a < 0.06) discard;`;

/** Average brightness of the leaves in a picture, so each species keeps its own contrast from leaf to leaf. */
function brightness(map: Texture): number {
  const size = 48, canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
  const g = canvas.getContext('2d', { willReadFrequently: true }); if (!g) return 0.09;
  g.drawImage(map.image as CanvasImageSource, 0, 0, size, size);
  const d = g.getImageData(0, 0, size, size).data; let sum = 0, weight = 1e-3;
  for (let i = 0; i < d.length; i += 4) { const a = d[i + 3] / 255, l = 0.3 * (d[i] / 255) ** 2.2 + 0.6 * (d[i + 1] / 255) ** 2.2 + 0.1 * (d[i + 2] / 255) ** 2.2; sum += l * a; weight += a; }
  return Math.max(0.02, Math.min(0.4, sum / weight));
}

/** Full models close to the camera, pre-rendered cards beyond. */
export class Trees {
  readonly group = new Group();
  /** The species on this course, which is the order of their rows in the distant pictures. */
  private readonly kinds: number[];
  private readonly near: ({ leaves: InstancedMesh; bark: InstancedMesh } | undefined)[] = [];
  private readonly cards: InstancedMesh;
  private readonly spots: (PlacedTree & { matrix: Matrix4; tint: number; far: boolean; turn: number })[];
  private readonly time = { value: 0 };
  private readonly last = new Vector3(1e9, 0, 0);
  private sorted = 0;
  private readonly autumn: boolean;
  /** The mini golf, if there is one, and the height branches start at over it. */
  private readonly yard: { box: Vector4; top: number } | null = null;

  constructor(renderer: WebGLRenderer, course: Course, assets: Assets, private readonly models: (TreeModel | undefined)[], public range: number, private readonly cell: number, private readonly shadowMatrix: IUniform<Matrix4>) {
    if (course.mini) { const m = course.mini; this.yard = { box: new Vector4(m.minX - 4, m.minZ - 4, m.maxX + 4, m.maxZ + 4), top: Math.max(...m.lanes.map((l) => l.height(...l.data.tee))) + 3.4 }; }
    const random = rng(77), fall = rng(1010); this.autumn = course.data.look?.season === 'autumn';
    const place = (t: PlacedTree, far: boolean) => ({
      ...t, far, tint: random(), turn: this.autumn ? turned(TREE_SPECS[t.variant].id, fall) : 0,
      matrix: new Matrix4().compose(new Vector3(t.x, t.y, t.z), new Quaternion().setFromAxisAngle(UP, t.rotation),
        new Vector3(t.scale * t.spread, t.scale, t.scale * t.spread)),
    });
    this.spots = [...course.trees.map((t) => place(t, false)), ...townTrees(course, assets).map((t) => place(t, true))];
    this.kinds = [...new Set(this.spots.map((t) => t.variant))].sort((a, b) => a - b);
    for (const k of this.kinds) if (!models[k]) throw new Error(`${TREE_SPECS[k].id} grows here, but none of the course's tree sets holds it`);

    models.forEach((m, i) => {
      if (!m) { this.near.push(undefined); return; }
      const count = Math.max(1, course.trees.filter((t) => t.variant === i).length);
      const pine = m.trunk === 'pine';
      const leaves = new InstancedMesh(m.leaves, this.leafMaterial(leafMap(m, assets), leafTint(m)), count);
      const bark = new InstancedMesh(m.bark, new MeshStandardMaterial(m.skin ? { map: m.skin, color: 0xffffff, roughness: 0.8 } : {
        map: pine ? assets.tex.barkPine : assets.tex.barkOak, normalMap: pine ? assets.tex.barkPineNormal : assets.tex.barkOakNormal,
        color: pine ? 0xb8a594 : 0xa8a29a, roughness: 1,
      }), count);
      if (this.yard) (bark.material as MeshStandardMaterial).onBeforeCompile = (s) => this.prune(s);
      if (m.barkTint) (bark.material as MeshStandardMaterial).color.multiply(new Color(...m.barkTint));
      for (const mesh of [leaves, bark]) { mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; this.group.add(mesh); }
      this.near.push({ leaves, bark });
    });

    const atlas = this.bakeCards(renderer, assets);
    const plane = new PlaneGeometry(1, 1); plane.translate(0, 0.5, 0);
    this.cards = new InstancedMesh(plane, this.cardMaterial(atlas), this.spots.length);
    plane.setAttribute('aCard', new InstancedBufferAttribute(new Float32Array(this.spots.length * 4), 4));
    plane.setAttribute('aRoot', new InstancedBufferAttribute(new Float32Array(this.spots.length * 4), 4));
    this.cards.frustumCulled = false;
    this.group.add(this.cards);
  }

  /** Over a mini golf course the low branches are sawn off, up to a height people can walk and putt under. */
  private prune(s: WebGLProgramParametersWithUniforms): void {
    const y = this.yard; if (!y) return;
    s.uniforms.uYard = { value: y.box };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec4 vSawn;').replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef USE_INSTANCING\nvec4 stands = instanceMatrix * vec4(position, 1.0); vSawn = vec4(stands.xyz, length(stands.xz - instanceMatrix[3].xz));\n#endif');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vSawn; uniform vec4 uYard;')
      .replace('#include <clipping_planes_fragment>', `if (vSawn.y < ${y.top.toFixed(2)} && vSawn.w > 0.75 && all(greaterThan(vSawn.xz, uYard.xy)) && all(lessThan(vSawn.xz, uYard.zw))) discard;\n#include <clipping_planes_fragment>`);
  }

  private leafMaterial(map: Texture, color: Color): MeshStandardMaterial {
    const m = new MeshStandardMaterial({
      map, alphaTest: 0.42, alphaToCoverage: true, side: DoubleSide, roughness: 0.75, color,
    });
    m.onBeforeCompile = (s) => {
      s.uniforms.uTime = this.time; s.uniforms.uVein = { value: 0.68 / brightness(map) };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float ao; varying float vAo; uniform float uTime;')
        .replace('#include <begin_vertex>', /* glsl */`#include <begin_vertex>
vAo = ao;
#ifdef USE_INSTANCING
float ph = instanceMatrix[3].x + instanceMatrix[3].z;
transformed.xz += (sin(uTime * 1.3 + ph + position.y * 0.6) * 0.5 + sin(uTime * 3.1 + position.x * 2.0 + ph)) * 0.022 * smoothstep(1.0, 9.0, position.y);
#endif`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vAo; uniform float uVein;')
        // Sampled a little sharper than usual: leaves should glitter, and the four samples a pixel take care of the edges.
        .replace('#include <map_fragment>', `vec4 spray = texture2D(map, vMapUv, -1.3); float vein = dot(spray.rgb, vec3(0.3, 0.6, 0.1)); diffuseColor *= vec4(spray.rgb * clamp(vein * uVein, 0.6, 1.5), spray.a);`)
        .replace('#include <alphatest_fragment>', `diffuseColor.rgb *= mix(0.34, 1.0, vAo);
${coverage('vMapUv * vec2(textureSize(map, 0))', '5.0', '1.5')}
// Leaves right in front of the lens thin out, so a branch never fills the screen.
if (smoothstep(1.4, 4.0, length(vViewPosition)) < grit) discard;`)
        // Shade both sides of a card alike: the normal already describes the crown.
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= 0.45; material.specularF90 = 0.25;')
        .replace('#include <aomap_fragment>', /* glsl */`
reflectedLight.indirectDiffuse *= vAo * 1.45; reflectedLight.indirectSpecular *= vAo * 0.4;
#if NUM_DIR_LIGHTS > 0
// Sun coming through the leaves.
float through = pow(max(0.0, dot(normalize(vViewPosition), -directionalLights[0].direction)), 3.0);
reflectedLight.directDiffuse += diffuseColor.rgb * vec3(0.9, 1.1, 0.32) * directLight.color * (0.10 + 0.55 * through) * vAo * RECIPROCAL_PI;
#endif`);
      this.prune(s);
    };
    return m;
  }

  /** Photographs each model from eight sides into two atlases: colour, and surface direction with depth. */
  private bakeCards(renderer: WebGLRenderer, assets: Assets): { color: Texture; normal: Texture } {
    const cell = this.cell;
    const target = () => new WebGLRenderTarget(VIEWS * cell, this.kinds.length * cell, { type: UnsignedByteType, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, depthBuffer: false });
    const color = target(), normal = target();
    // Each picture is taken in a small smoothed frame and copied over. Smoothing the whole atlas at once would take over a gigabyte.
    const film = new WebGLRenderTarget(cell, cell, { type: UnsignedByteType, minFilter: NearestFilter, magFilter: NearestFilter, samples: 4 });
    const print = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({ uniforms: { uFrom: { value: film.texture } }, blending: NoBlending, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'uniform sampler2D uFrom; varying vec2 vUv; void main(){ gl_FragColor = texture2D(uFrom, vUv); }' }));
    print.frustumCulled = false;
    const shader = (mode: 'color' | 'normal', map: Texture, leaf: boolean, tint: Color, size: number) => new ShaderMaterial({
      side: DoubleSide, uniforms: { uMap: { value: map }, uTint: { value: tint }, uSize: { value: size } },
      vertexShader: 'attribute float ao; varying vec2 vUv2; varying vec3 vN; varying float vAo, vDeep; void main(){ vUv2=uv; vDeep=-(modelViewMatrix*vec4(position,1.0)).z; vN=normal; vAo=ao; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `uniform sampler2D uMap; uniform vec3 uTint; varying vec2 vUv2; varying vec3 vN; varying float vAo, vDeep; uniform float uSize;
        void main(){ vec4 t=texture2D(uMap,vUv2,-1.0); ${leaf ? 'if(t.a<0.4) discard;' : ''}
        gl_FragColor=${mode === 'color' ? `vec4(sqrt(t.rgb*uTint*(${leaf ? 'mix(0.34,1.0,vAo)' : '0.6'})),1.0)` : 'vec4(normalize(vN).xy*0.5+0.5, clamp((60.0-vDeep)/uSize+0.5,0.004,1.0), 1.0)'}; }`,
    });
    const scene = new Scene();
    const camera = new OrthographicCamera(-0.5, 0.5, 1, 0, 0.1, 200);
    const prevTarget = renderer.getRenderTarget(), prevClear = renderer.getClearColor(new Color()), prevAlpha = renderer.getClearAlpha();
    const autoClear = renderer.autoClear; renderer.autoClear = false;
    for (const [mode, rt] of [['color', color], ['normal', normal]] as const) {
      renderer.setClearColor(0x000000, 0);
      this.kinds.forEach((kind, row) => {
        const m = this.models[kind]!;
        const pine = m.trunk === 'pine';
        const parts = [
          new Mesh(m.bark, shader(mode, m.skin ?? (pine ? assets.tex.barkPine : assets.tex.barkOak), false, m.skin ? new Color(1.15, 1.15, 1.1) : new Color(0.7, 0.62, 0.56).multiply(new Color(...m.barkTint ?? [1, 1, 1])), frame(m))),
          new Mesh(m.leaves, shader(mode, leafMap(m, assets), true, leafTint(m), frame(m))),
        ];
        scene.add(...parts);
        const s = frame(m);
        camera.left = -s / 2; camera.right = s / 2; camera.top = s; camera.bottom = 0; camera.updateProjectionMatrix();
        for (let v = 0; v < VIEWS; v++) {
          const a = (v / VIEWS) * Math.PI * 2;
          camera.position.set(Math.sin(a) * 60, 0, Math.cos(a) * 60); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
          renderer.setRenderTarget(film); renderer.clear(); renderer.render(scene, camera);
          // The smaller copies are made once, with the last picture.
          rt.texture.generateMipmaps = row === this.kinds.length - 1 && v === VIEWS - 1;
          rt.viewport.set(v * cell, row * cell, cell, cell); renderer.setRenderTarget(rt); renderer.render(print, camera);
        }
        scene.remove(...parts);
        for (const p of parts) (p.material as ShaderMaterial).dispose();
      });
    }
    film.dispose(); print.geometry.dispose(); print.material.dispose();
    renderer.autoClear = autoClear; renderer.setRenderTarget(prevTarget); renderer.setClearColor(prevClear, prevAlpha);
    return { color: color.texture, normal: normal.texture };
  }

  private cardMaterial(atlas: { color: Texture; normal: Texture }): MeshStandardMaterial {
    const rows = this.kinds.length;
    const m = new MeshStandardMaterial({ roughness: 0.9, alphaTest: 0.4, alphaToCoverage: true });
    m.onBeforeCompile = (s) => {
      s.uniforms.uSunView = this.shadowMatrix; s.uniforms.uColor = { value: atlas.color }; s.uniforms.uNorm = { value: atlas.normal };
      s.vertexShader = s.vertexShader.replace('#include <common>', /* glsl */`#include <common>
attribute vec4 aCard, aRoot; varying vec2 vCard; varying vec3 vSide, vTo, vFoot; varying float vTint, vSpin, vWide, vTurn;`)
        .replace('#include <beginnormal_vertex>', /* glsl */`
vec3 to = cameraPosition - aRoot.xyz; to.y = 0.0; to = normalize(to);
vec3 side = vec3(to.z, 0.0, -to.x);
vec3 objectNormal = to;
float rel = atan(to.x, to.z) - aCard.w;
float view = mod(floor(rel / ${((Math.PI * 2) / VIEWS).toFixed(6)} + 0.5), ${VIEWS.toFixed(1)});
vCard = vec2((view + position.x * 0.996 + 0.5) / ${VIEWS.toFixed(1)}, (aCard.z + clamp(position.y, 0.003, 0.997)) / ${rows.toFixed(1)});
vSide = side; vTo = to; vTurn = floor(aRoot.w) / 20.0; vTint = fract(aRoot.w); vSpin = aCard.w;
// The view was photographed square on, so the depth is measured along that direction.
float facing = view * ${((Math.PI * 2) / VIEWS).toFixed(6)} + aCard.w; vTo = vec3(sin(facing), 0.0, cos(facing)); vWide = aCard.y;`)
        .replace('#include <begin_vertex>', 'vec3 transformed = aRoot.xyz + side * position.x * aCard.x + vec3(0.0, position.y * aCard.y, 0.0); vFoot = transformed;')
        .replace('#include <project_vertex>', 'vec4 mvPosition = viewMatrix * vec4(transformed, 1.0); gl_Position = projectionMatrix * mvPosition;')
        .replace('#include <worldpos_vertex>', 'vec4 worldPosition = vec4(transformed + to * aCard.x * 0.3, 1.0);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uColor, uNorm; uniform mat4 uSunView; varying vec2 vCard; varying vec3 vSide, vTo, vFoot; varying float vTint, vSpin, vWide, vTurn;')
        .replace('#include <map_fragment>', /* glsl */`
vec4 card = texture2D(uColor, vCard, -0.6);
// Shrunken copies of the atlas run neighbouring pictures together, so the outermost pixel of a card is left out.
vec2 grid = vCard * vec2(${VIEWS.toFixed(1)}, ${rows.toFixed(1)}), rim = 0.5 - abs(fract(grid) - 0.5), pixel = max(fwidth(grid), vec2(0.002));
rim.y = fract(grid.y) < 0.5 ? 1.0 : rim.y; pixel = min(pixel, vec2(0.2)); // the foot of a tree stands on the ground
card.a *= smoothstep(0.6, 1.6, rim.x / pixel.x) * smoothstep(0.6, 1.6, rim.y / pixel.y);
// Pits between boughs sit deeper than the crown around them, and hold less light.
vec2 shell = textureLod(uNorm, vCard, 3.5).ba, pit = texture2D(uNorm, vCard).ba;
float hollow = clamp((shell.x / max(shell.y, 0.05) - pit.x / max(pit.y, 0.05)) * 9.0 + 0.12, 0.0, 1.0) * smoothstep(0.05, 0.6, shell.y);
// Edges and mips are blended with empty black, so divide the coverage back out.
vec3 leaf = card.rgb / max(card.a, 0.05);
diffuseColor.rgb = leaf * leaf * mix(vec3(0.80, 0.84, 0.80), vec3(1.02, 0.98, 0.80), vTint) * 0.76 * (1.0 - 0.62 * hollow);
${this.autumn ? `// Only the leaves turn. Bark is redder than it is green.
diffuseColor.rgb *= mix(vec3(1.0), vec3(${GOLD.r}, ${GOLD.g}, ${GOLD.b}), vTurn * smoothstep(0.92, 1.12, leaf.g / max(leaf.r, 0.01)));` : ''}
diffuseColor.a = card.a;`)
        .replace('#include <alphatest_fragment>', coverage('vCard * vec2(textureSize(uColor, 0))', '1.0', '1.25'))
        .replace('#include <normal_fragment_begin>', /* glsl */`
vec4 nt = texture2D(uNorm, vCard);
vec3 raw = nt.xyz / max(nt.a, 0.05), on = vec3(raw.xy * 2.0 - 1.0, 0.0);
// Leaves facing away were never photographed, so the third axis always points at the camera that took the picture.
float at = floor(vCard.x * ${VIEWS.toFixed(1)}) * ${((Math.PI * 2) / VIEWS).toFixed(6)};
float rest = sqrt(max(0.0, 1.0 - dot(on.xy, on.xy))); on.z = rest * (cos(at) * rest + sin(at) * on.x >= 0.0 ? 1.0 : -1.0);
float sc = cos(vSpin), ss = sin(vSpin);
vec3 normal = normalize((viewMatrix * vec4(on.x * sc + on.z * ss, on.y, -on.x * ss + on.z * sc, 0.0)).xyz);
vec3 nonPerturbedNormal = normal;
// Where this leaf really is, so that branches shade the ones behind them just as they do up close.
vec3 sunward = transpose(mat3(viewMatrix)) * directionalLights[0].direction;
vec4 cardSun = uSunView * vec4(vFoot + vTo * (raw.z - 0.5) * vWide + sunward * 0.25, 1.0);`)
        .replace('#include <lights_fragment_begin>', ShaderChunk.lights_fragment_begin.replace('vDirectionalShadowCoord[ i ]', 'cardSun').replace('getDirectionalLightInfo( directionalLight, directLight );', `getDirectionalLightInfo( directionalLight, directLight );
		// Trees past the edge of the shadow map shade themselves by how deep each leaf sits in the crown.
		vec2 off = abs(cardSun.xy - 0.5); directLight.color *= mix(1.0, 0.18 + 0.62 * smoothstep(0.35, 0.75, card.a * dot(leaf, vec3(1.0))) , smoothstep(0.47, 0.5, max(off.x, off.y)));`))
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= 0.2; material.specularF90 = 0.08;')
        .replace('#include <aomap_fragment>', `reflectedLight.indirectSpecular *= 0.3;
float through = pow(max(0.0, dot(normalize(vViewPosition), -directionalLights[0].direction)), 3.0);
reflectedLight.directDiffuse += diffuseColor.rgb * vec3(0.9, 1.1, 0.32) * directLight.color * (0.08 + 0.45 * through) * (1.0 - hollow) * RECIPROCAL_PI; reflectedLight.indirectDiffuse *= 1.35 - 0.6 * hollow;`);
    };
    return m;
  }

  /** Every tree that casts on a square of `half` metres either side of `at`, in full, for drawing the shadow map. */
  showAll(at: Vector3, sun: Vector3, half: number): void {
    const across = new Vector3(sun.z, 0, -sun.x).normalize(), up = new Vector3().crossVectors(sun, across), p = new Vector3();
    this.sort(at, 0, (t) => { p.set(t.x, t.y, t.z).sub(at); const w = p.dot(up); return Math.hypot(p.x, p.z) < half * 1.5 && Math.abs(p.dot(across)) < half + 12 && w < half + 12 && w > -half - 40; });
    this.last.set(1e9, 0, 0);
  }

  update(eye: Vector3, time: number): void {
    this.time.value = time;
    if (this.last.distanceToSquared(eye) < 9 && this.sorted === this.range) return;
    this.last.copy(eye); this.sorted = this.range;
    this.sort(eye, this.range);
  }

  private sort(eye: Vector3, range: number, full?: (t: PlacedTree) => boolean): void {
    const counts = this.models.map(() => 0);
    const card = this.cards.geometry.getAttribute('aCard') as InstancedBufferAttribute;
    const root = this.cards.geometry.getAttribute('aRoot') as InstancedBufferAttribute;
    let far = 0;
    for (const t of this.spots) {
      const d = Math.hypot(t.x - eye.x, t.z - eye.z);
      const near = this.near[t.variant]; if (!near) continue;
      if (!t.far && (full ? full(t) : d < range * (TREE_SPECS[t.variant].near ?? 1))) {
        const i = counts[t.variant]++;
        near.leaves.setMatrixAt(i, t.matrix); near.bark.setMatrixAt(i, t.matrix);
        const k = 0.8 + 0.4 * t.tint;
        TINT.setRGB(k * 1.04, k, k * 0.92); if (t.turn) TINT.multiply(TURN.copy(PLAIN).lerp(GOLD, t.turn));
        near.leaves.setColorAt(i, TINT);
      } else {
        const h = frame(this.models[t.variant]!) * t.scale;
        card.setXYZW(far, h * t.spread, h, this.kinds.indexOf(t.variant), t.rotation); root.setXYZW(far, t.x, t.y, t.z, t.tint * 0.98 + Math.round(t.turn * 20));
        far++;
      }
    }
    this.near.forEach((n, i) => {
      if (!n) return;
      for (const m of [n.leaves, n.bark]) { m.count = counts[i]; m.visible = counts[i] > 0; send(m.instanceMatrix, counts[i]); }
      if (n.leaves.instanceColor) send(n.leaves.instanceColor, counts[i]);
    });
    this.cards.count = far; send(card, far); send(root, far);
  }
}
const TINT = new Color(), TURN = new Color(), PLAIN = new Color(1, 1, 1);

/** Uploads only the entries in use. */
export function send(a: BufferAttribute, count: number): void { a.clearUpdateRanges(); if (!count) return; a.addUpdateRange(0, count * a.itemSize); a.needsUpdate = true; }

/** Street and garden trees for the neighbourhood past the surveyed ground. */
function townTrees(course: Course, assets: Assets): PlacedTree[] {
  const random = rng(4242), out: PlacedTree[] = [];
  const far = course.data.look?.farTrees?.map((id) => TREE_SPECS.findIndex((s) => s.id === id));
  const h = course.heights, maxX = h.minX + (h.nx - 1) * h.cell, maxZ = h.minZ + (h.nz - 1) * h.cell;
  const houses = assets.course.data.town;
  // A links has no trees beside it, only in the gardens of the town.
  const links = course.links && !course.dunes, surf = course.data.look?.surf;
  for (let i = 0; i < (links ? 700 : 2600); i++) {
    const near = !links && (random() < 0.35 || !houses.length);
    let x: number, z: number, y: number;
    if (near) {
      // The rest of the course, just outside the surveyed ground.
      const out = 180 * random(), along = random(), side = (random() * 4) | 0;
      x = side < 2 ? h.minX + (maxX - h.minX) * along : side === 2 ? h.minX - out : maxX + out;
      z = side > 1 ? h.minZ + (maxZ - h.minZ) * along : side ? maxZ + out : h.minZ - out; y = NaN;
    } else {
      const b = houses[(random() * houses.length) | 0];
      x = b[0] + (random() - 0.5) * 34; z = b[1] + (random() - 0.5) * 34; y = b[2];
    }
    if (x > h.minX - 4 && x < maxX + 4 && z > h.minZ - 4 && z < maxZ + 4) continue;
    if (Number.isNaN(y)) y = horizonHeight(assets, x, z);
    // Nothing grows in the sea.
    if (course.data.sea !== undefined && y < course.data.sea + 1) continue;
    // Nor on open dunes: the pines stand well back from the beach.
    if (surf && near && (x - surf[0]) * (surf[3] - surf[1]) - (z - surf[1]) * (surf[2] - surf[0]) > -480 * Math.hypot(surf[2] - surf[0], surf[3] - surf[1])) continue;
    const variant = far?.length ? far[(random() * far.length) | 0] : random() < 0.35 ? (random() * 2) | 0 : 2 + ((random() * 3) | 0);
    out.push({ x, y: y - 0.3, z, variant, scale: 0.45 + 0.5 * random(), spread: 1 + 0.25 * random(), rotation: random() * Math.PI * 2 });
  }
  return out;
}

export function horizonHeight(assets: Assets, x: number, z: number): number {
  const { rings, spokes, r0, r1, x: cx, z: cz, scale } = assets.course.data.horizon, d = assets.course.horizon;
  const dx = x - cx, dz = z - cz, r = Math.hypot(dx, dz);
  const f = Math.max(0, Math.min(rings - 1.001, (Math.log(r / r0) / Math.log(r1 / r0)) * (rings - 1)));
  let a = (Math.atan2(dx, -dz) / (2 * Math.PI)) * spokes; if (a < 0) a += spokes;
  const i = f | 0, j = (a | 0) % spokes, k = (j + 1) % spokes, u = f - i, v = a - (a | 0);
  const at = (p: number, q: number) => d[p * spokes + q];
  return scale * ((at(i, j) * (1 - v) + at(i, k) * v) * (1 - u) + (at(i + 1, j) * (1 - v) + at(i + 1, k) * v) * u);
}
