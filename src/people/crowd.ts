import {
  Color, CustomBlending, DataTexture, DynamicDrawUsage, FloatType, Group, InstancedBufferAttribute, InstancedMesh, LinearFilter, Matrix4, MeshStandardMaterial, NearestFilter, NoBlending, PlaneGeometry, Quaternion, RedFormat, RGBAFormat,
  Scene, ShaderMaterial, SphereGeometry, SrcColorFactor, UnsignedByteType, Vector3, WebGLRenderTarget, ZeroFactor, OrthographicCamera, type BufferGeometry, DoubleSide,
} from 'three';
import type { Body, GolferAssets } from '../actors/body';
import { BUILD, bareArm, flesh } from '../actors/wardrobe';
import { BALL_RADIUS } from '../physics/types';
import type { Painter } from '../render/view';
import { PART, lowFigure } from './figure';
import type { Look } from './look';
import type { Poses } from './poses';
import { port } from '../render/port';

/** Most people, and balls, drawn at once. */
export const MOST = 32, BALLS = 24;
/** Where the shadows are drawn first: this many across and down, each so many pixels wide, showing so many metres either side. */
const ACROSS = 8, DOWN = MOST / ACROSS, TILE = 96, REACH = 1.35;

/** One person as the crowd draws them. `rows` is the two poses they are between and how far along. `gx` and `gz` are the slope they stand on. */
export interface Figure { x: number; y: number; z: number; yaw: number; tall: number; look: number; rows: [number, number, number]; gx: number; gz: number; near: boolean }

/** Moves a point and its normal by the poses in the texture. */
const POSE = /* glsl */`
attribute vec4 aRig; attribute vec4 aPose; attribute vec3 aSlope; uniform sampler2D uPoses, uLooks;
mat4 bone(float b, float row) { int x = int(b + 0.5) * 3, y = int(row + 0.5); return transpose(mat4(texelFetch(uPoses, ivec2(x, y), 0), texelFetch(uPoses, ivec2(x + 1, y), 0), texelFetch(uPoses, ivec2(x + 2, y), 0), vec4(0.0, 0.0, 0.0, 1.0))); }
mat4 posed() { float w = aRig.z / 255.0; mat4 a = bone(aRig.x, aPose.x) * w + bone(aRig.y, aPose.x) * (1.0 - w), b = bone(aRig.x, aPose.y) * w + bone(aRig.y, aPose.y) * (1.0 - w); return a * (1.0 - aPose.z) + b * aPose.z; }
vec4 look(int i) { return texelFetch(uLooks, ivec2(i, int(aPose.w + 0.5)), 0); }
${BUILD}
// Hats, hair and club that this golfer does not have shrink to nothing.
float worn() { float hat = look(6).a; int p = int(aRig.w + 0.5); if (p == ${PART.cap} && hat > 0.5) return 0.0; if (p == ${PART.bucket} && abs(hat - 1.0) > 0.5) return 0.0; if (p == ${PART.straw} && abs(hat - 2.0) > 0.5) return 0.0; if (p == ${PART.tail} && look(3).a < 0.5) return 0.0; return 1.0; }
vec3 stood() { vec3 p = position; int part = int(aRig.w + 0.5); if (part == ${PART.shirt} || part == ${PART.trousers}) p = shaped(p, vec2(look(2).a, look(3).a)); return (posed() * vec4(p, 1.0)).xyz * worn(); }`;

/**
 * Draws everyone else on the course from a distance in one call: one light shape, moved by poses kept in a texture.
 * A second call draws all of their shadows side by side into a small picture, and a third lays those on the ground.
 */
export class Crowd {
  readonly group = new Group();
  readonly balls: InstancedMesh;
  private readonly people: InstancedMesh; private readonly cast: InstancedMesh; private readonly ground: InstancedMesh;
  private readonly pose: InstancedBufferAttribute; private readonly slope: InstancedBufferAttribute;
  private readonly looks: DataTexture; private readonly tiles: WebGLRenderTarget; private readonly dark = new Scene(); private readonly flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private count = 0;
  /** Across and along the picture that the shadows are drawn from, square to the sun. */
  private readonly right = new Vector3(); private readonly up = new Vector3();
  private face(): void { this.right.set(0, 1, 0).cross(this.sun).normalize(); this.up.crossVectors(this.sun, this.right); }

  constructor(assets: GolferAssets, body: Body, private readonly poses: Poses, cast: readonly Look[], private readonly sun: Vector3) {
    this.face();
    const g = lowFigure(assets, body), looks = this.looks = palette(cast), shared = { uPoses: { value: poses.texture }, uLooks: { value: looks } };
    this.pose = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(DynamicDrawUsage); this.slope = new InstancedBufferAttribute(new Float32Array(MOST * 3), 3).setUsage(DynamicDrawUsage); g.setAttribute('aPose', this.pose); g.setAttribute('aSlope', this.slope);
    this.people = new InstancedMesh(g, clothes(shared), MOST); this.people.instanceMatrix.setUsage(DynamicDrawUsage); this.people.receiveShadow = true; this.people.frustumCulled = false;
    const { right, up } = this, light = { uRight: { value: right }, uUp: { value: up }, uSun: { value: sun } };
    this.tiles = new WebGLRenderTarget(TILE * ACROSS, TILE * DOWN, { format: RedFormat, type: UnsignedByteType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
    const from = `vec2 tileAt(float i) { return vec2(mod(i, ${ACROSS}.0), floor(i / ${ACROSS}.0)); }`;
    const grid = { value: { across: ACROSS, down: DOWN, reach: REACH, tile: TILE } };
    this.cast = new InstancedMesh(g, port(new ShaderMaterial({
      uniforms: { ...shared, ...light }, side: DoubleSide, blending: NoBlending, depthTest: false, depthWrite: false,
      vertexShader: `${POSE}\n${from}\nuniform vec3 uRight, uUp; varying vec2 vAt;\nvoid main() { vec3 q = mat3(instanceMatrix) * stood() - vec3(0.0, 0.85, 0.0); vAt = vec2(dot(q, uRight), dot(q, uUp)) / ${REACH}; vec2 t = (tileAt(aSlope.z) + vAt * 0.5 + 0.5) / vec2(${ACROSS}.0, ${DOWN}.0); gl_Position = vec4(t * 2.0 - 1.0, 0.5, 1.0); }`,
      fragmentShader: 'varying vec2 vAt; void main() { if (max(abs(vAt.x), abs(vAt.y)) > 0.95) discard; gl_FragColor = vec4(1.0); }',
    }), 'crowd-cast', { ...shared, ...light, grid }), MOST); this.cast.frustumCulled = false; this.dark.add(this.cast);
    const sheet = new PlaneGeometry(2, 2, 6, 6); sheet.setAttribute('aSlope', this.slope);
    this.ground = new InstancedMesh(sheet, port(new ShaderMaterial({
      uniforms: { ...light, uTiles: { value: this.tiles.texture } }, transparent: true, depthWrite: false, side: DoubleSide, blending: CustomBlending, blendSrc: ZeroFactor, blendDst: SrcColorFactor,
      vertexShader: `attribute vec3 aSlope; ${from}\nuniform vec3 uRight, uUp, uSun; varying vec2 vUv; varying vec3 vFar;
        void main() {
          vec3 at = instanceMatrix[3].xyz, q = vec3(0.0, 0.85, 0.0) + (uRight * position.x + uUp * position.y) * ${REACH}, n = vec3(-aSlope.x, 1.0, -aSlope.y);
          // Slide the picture down the sunlight until it lies on the slope the golfer stands on.
          float t = dot(q, n) / dot(uSun, n); q -= uSun * t; vec3 w = at + q; float far = distance(w, cameraPosition); w += normalize(cameraPosition - w) * (0.03 + far * 0.004); w.y += 0.012;
          vUv = (tileAt(aSlope.z) + position.xy * 0.5 + 0.5) / vec2(${ACROSS}.0, ${DOWN}.0); vFar = vec3(position.xy, clamp(t / 2.2, 0.0, 1.0)); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
        }`,
      fragmentShader: `uniform sampler2D uTiles; varying vec2 vUv; varying vec3 vFar;
        void main() {
          if (max(abs(vFar.x), abs(vFar.y)) > 0.93) discard;
          // Softer the further it falls.
          vec2 r = vec2(${(1 / (TILE * ACROSS)).toFixed(6)}, ${(1 / (TILE * DOWN)).toFixed(6)}) * (0.6 + 1.6 * vFar.z); float s = texture2D(uTiles, vUv).r;
          s += texture2D(uTiles, vUv + vec2(r.x, 0.0)).r + texture2D(uTiles, vUv - vec2(r.x, 0.0)).r + texture2D(uTiles, vUv + vec2(0.0, r.y)).r + texture2D(uTiles, vUv - vec2(0.0, r.y)).r;
          gl_FragColor = vec4(mix(vec3(1.0), vec3(0.27, 0.34, 0.47), s / 5.0), 1.0);
        }`,
    }), 'crowd-ground', { ...light, uTiles: { value: this.tiles.texture }, grid }), MOST); this.ground.frustumCulled = false; this.ground.renderOrder = -1;
    this.cast.instanceMatrix = this.ground.instanceMatrix = this.people.instanceMatrix;
    const ball = new SphereGeometry(BALL_RADIUS, 10, 8); this.balls = new InstancedMesh(ball, new MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }), BALLS); this.balls.instanceMatrix.setUsage(DynamicDrawUsage); this.balls.frustumCulled = false; this.balls.count = 0;
    this.group.add(this.people, this.ground, this.balls); for (const m of [this.ground, this.balls]) m.layers.set(1); this.show([]);
  }
  get triangles(): number { return (this.people.geometry as BufferGeometry).index!.count / 3; }

  /** Sets out everyone in view. The ones close up are drawn by somebody else, but keep their shadows here. */
  show(all: readonly Figure[]): void {
    const list = [...all.filter((f) => !f.near), ...all.filter((f) => f.near)].slice(0, MOST); this.count = list.length;
    list.forEach((f, i) => { this.people.setMatrixAt(i, M.compose(P.set(f.x, f.y, f.z), Q.setFromAxisAngle(UP, f.yaw), S.setScalar(f.tall))); this.pose.setXYZW(i, f.rows[0], f.rows[1], f.rows[2], f.look); this.slope.setXYZ(i, f.gx, f.gz, i); });
    this.people.count = all.reduce((n, f) => n + (f.near ? 0 : 1), 0); this.ground.count = this.cast.count = this.count; this.people.visible = this.people.count > 0; this.ground.visible = this.count > 0;
    this.people.instanceMatrix.needsUpdate = this.pose.needsUpdate = this.slope.needsUpdate = true;
  }
  /** Draws balls, never smaller than about a pixel. */
  scatter(list: readonly { x: number; y: number; z: number }[], eye: Vector3): void {
    const n = this.balls.count = Math.min(BALLS, list.length); this.balls.visible = n > 0;
    for (let i = 0; i < n; i++) { const b = list[i], k = Math.max(1, Math.hypot(b.x - eye.x, b.y - eye.y, b.z - eye.z) * 0.024); this.balls.setMatrixAt(i, M.compose(P.set(b.x, b.y, b.z), Q.identity(), S.setScalar(Math.min(6, k)))); } this.balls.instanceMatrix.needsUpdate = true;
  }
  /** Draws the shadows' picture. Call it before the scene is drawn. */
  draw(r: Painter): void {
    this.face();
    if (!this.count || !this.group.visible) return;
    const was = r.getRenderTarget(), color = r.getClearColor(new Color()), alpha = r.getClearAlpha(), bake = r.shadowMap.needsUpdate; r.shadowMap.needsUpdate = false;
    r.setRenderTarget(this.tiles); r.setClearColor(0x000000, 0); r.clear(); r.render(this.dark, this.flat); r.setRenderTarget(was); r.setClearColor(color, alpha); r.shadowMap.needsUpdate = bake;
  }
  dispose(): void { this.tiles.dispose(); this.looks.dispose(); this.poses.texture.dispose(); (this.cast.material as ShaderMaterial).dispose(); }
}
const M = new Matrix4(), P = new Vector3(), Q = new Quaternion(), S = new Vector3(), UP = new Vector3(0, 1, 0);

/** A row of colours for each look. The fourth numbers hold everything else that tells them apart.
 * Hats and shirts that only a golfer seen up close has become the nearest thing the crowd can wear. */
export function palette(cast: readonly Look[]): DataTexture {
  const d = new Float32Array(cast.length * 8 * 4), hats = ['cap', 'bucket', 'straw', 'none'], plainer: Record<number, number> = { 5: 4, 7: 3 };
  cast.forEach((l, y) => {
    const put = (x: number, c: Color, a: number) => d.set([c.r, c.g, c.b, a], (y * 8 + x) * 4), hair = new Color(l.hair).multiplyScalar(0.4);
    put(0, flesh(l).multiplyScalar(0.85), l.beard); put(1, new Color(l.shirt), l.pattern > 4 ? plainer[l.pattern] ?? 0 : l.pattern); put(2, new Color(l.trim), l.belly); put(3, new Color(l.trousers), l.woman ? 1 : 0);
    put(4, new Color(l.shoes).multiplyScalar(0.8), l.glasses ? 1 : 0); put(5, hair, l.plaid ? 1 : 0); put(6, new Color(l.hat === 'straw' ? 0xdcc48c : l.hatColour), Math.max(0, hats.indexOf(l.hat))); put(7, bareArm(l), l.sleeve === null ? 1 : 0);
  });
  const t = new DataTexture(d, 8, cast.length, RGBAFormat, FloatType); t.minFilter = t.magFilter = NearestFilter; t.needsUpdate = true; return t;
}

/** `pose` is the shader code that moves a point, and `name` tells its program from others. */
export function clothes(shared: Record<string, { value: unknown }>, pose = POSE, name = 'crowd'): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ roughness: 0.92, side: DoubleSide });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${pose}\nvarying vec3 vRest; flat varying vec3 vDye, vTrim, vArm; flat varying vec4 vHow; varying float vPart;`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(mat3(posed()) * normal);')
      .replace('#include <begin_vertex>', /* glsl */`vec3 transformed = stood(); vRest = position; int part = int(aRig.w + 0.5); vPart = aRig.w; vTrim = look(2).rgb; vArm = look(7).rgb; vHow = vec4(look(1).a, look(0).a, look(4).a, look(5).a);
        vDye = part == ${PART.skin} ? look(0).rgb : part == ${PART.shirt} ? look(1).rgb : part == ${PART.trousers} ? look(3).rgb : part == ${PART.shoes} ? look(4).rgb : part == ${PART.collar} ? look(2).rgb : part == ${PART.hair} || part == ${PART.tail} ? look(5).rgb : part == ${PART.cap} || part == ${PART.bucket} || part == ${PART.straw} ? look(6).rgb : part == ${PART.steel} ? vec3(0.55) : part == ${PART.black} ? vec3(0.02) : vec3(0.85);
        if (part == ${PART.skin}) vTrim = look(5).rgb;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest; flat varying vec3 vDye, vTrim, vArm; flat varying vec4 vHow; varying float vPart;\nfloat hoops(float x, float h) { float w = fwidth(x), d = abs(fract(x) - 0.5); return mix(1.0 - smoothstep(h - 0.6 * w, h + 0.6 * w, d), h * 2.0, smoothstep(0.35, 0.9, w)); }')
      // Merged corners keep the way they really faced, whichever side of a triangle is seen.
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal), nonPerturbedNormal = normal; float faceDirection = 1.0;')
      .replace('#include <map_fragment>', /* glsl */`{
        vec3 p = vRest, dye = vDye; int part = int(vPart + 0.5); float arm = abs(p.x);
        if (part == ${PART.shirt}) {
          float hem = dot(vec2(arm, -p.y) - vec2(0.215, -1.492), vec2(0.65, 0.76)), sleeve = smoothstep(0.231, 0.257, arm), cut = vHow.x;
          float k = cut < 0.5 ? 0.0 : cut < 1.5 ? hoops(p.y * 9.0, 0.2) : cut < 2.5 ? hoops(p.y * 60.0, 0.17) : cut < 3.5 ? smoothstep(1.39, 1.41, p.y - 0.13 * arm) : smoothstep(0.52, 0.46, abs(fract(p.x * 9.0) - 0.5) + abs(fract(p.y * 6.0) - 0.5)) * (1.0 - sleeve) * step(0.0, p.z) * 0.85;
          dye = mix(mix(dye, vTrim, k), vArm, smoothstep(0.155, 0.17, hem) * sleeve) * 0.93;
        } else if (part == ${PART.trousers}) { if (vHow.w > 0.5) dye = mix(dye, dye * 1.6 + 0.05, 0.4 * (hoops(p.y * 14.0, 0.2) + hoops(p.x * 14.0, 0.2))); dye = mix(dye, vec3(0.05, 0.03, 0.02), smoothstep(0.024, 0.014, abs(p.y - 1.049))); }
        else if (part == ${PART.skin} && p.z > 0.09 && p.y > 1.6) {
          float eye = smoothstep(0.012, 0.005, abs(p.y - 1.738)) * smoothstep(0.05, 0.04, arm) * smoothstep(0.012, 0.018, arm), brow = smoothstep(0.007, 0.003, abs(p.y - 1.755)) * smoothstep(0.05, 0.04, arm) * smoothstep(0.012, 0.018, arm), glass = smoothstep(0.018, 0.013, abs(p.y - 1.738)) * smoothstep(0.066, 0.058, arm);
          dye = mix(dye, vec3(0.04), vHow.z > 0.5 ? glass : eye * 0.6); if (vHow.z < 0.5) dye = mix(dye, vTrim, brow * 0.7);
          float jaw = smoothstep(1.673, 1.66, p.y - 0.62 * max(0.0, arm - 0.022)) * smoothstep(1.6, 1.624, p.y), mouth = smoothstep(0.027, 0.02, arm) * smoothstep(0.012, 0.006, abs(p.y - 1.67)); dye = mix(dye, vTrim, jaw * (1.0 - mouth) * vHow.y * 0.65); dye *= 1.0 - 0.3 * mouth;
        }
        diffuseColor.rgb = dye;
      }`);
  };
  m.customProgramCacheKey = () => name; return port(m, name, shared);
}
