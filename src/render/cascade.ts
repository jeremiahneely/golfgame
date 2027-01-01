import { BufferAttribute, BufferGeometry, Color, DoubleSide, Group, IcosahedronGeometry, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, PlaneGeometry, Matrix4, Mesh, MeshStandardMaterial, Points, Quaternion, ShaderMaterial, UniformsLib, UniformsUtils, Vector3, type Object3D } from 'three';
import type { Course } from '../course/course';
import { fbm } from '../course/shapes';
import { rng } from '../physics/types';
import { engine, port } from './port';

/** Water spilling from `from` down to `to`, both out over the water, `width` metres across. */
export interface Fall { from: [number, number]; to: [number, number]; top: number; foot: number; width: number;
  /** True for water over broken rock, whose edges wander and fray. */
  ragged?: boolean }
export interface Fountain { x: number; z: number; level: number; tall: number; wide: number }

/** Rock-edged waterfalls between ponds, and fountains in them. Only for looks. */
export function createCascades(course: Course, falls: readonly Fall[], fountains: readonly Fountain[]): Group {
  const group = new Group(), random = rng(4417), stones: { m: Matrix4; c: Color }[] = [];
  const flow = { value: 0 }, sheet = waterfall(flow);
  const tick = (o: Object3D) => { o.onBeforeRender = () => { flow.value = (performance.now() / 1000) % 1000; }; };
  const stone = (x: number, z: number, r: number, lift = 0) => {
    const q = new Quaternion().setFromAxisAngle(new Vector3(random() - 0.5, random() + 0.3, random() - 0.5).normalize(), random() * 6.283);
    stones.push({ m: new Matrix4().compose(new Vector3(x, course.height(x, z) + lift, z), q, new Vector3(r * (0.9 + random() * 0.5), r * (0.6 + random() * 0.3), r)), c: new Color(['#a98c70', '#b89a7c', '#96806c', '#8f7560'][(random() * 4) | 0]).multiplyScalar(0.75 + random() * 0.4) });
  };
  for (const f of falls) {
    const [ax, az] = f.from, [bx, bz] = f.to, l = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / l, dz = (bz - az) / l, long = Math.max(8, Math.round(l / 0.2)), wide = 8;
    const pos: number[] = [], uv: number[] = [], index: number[] = [];
    for (let i = 0, run = 0, last = f.top; i <= long; i++) {
      const s = (i / long) * l;
      // Level to the lip, then over it, following the rocks underneath.
      const bed = Math.max(course.height(ax + dx * s, az + dz * s) + 0.05, f.foot + 0.03), drop = s < l * 0.5 ? 0 : ((s - l * 0.5) / (l * 0.32)) ** 2 * (f.top - f.foot), y = Math.min(last, Math.max(Math.min(bed, f.top + 0.03), f.top + 0.03 - drop));
      run += Math.hypot(l / long, last - y); last = y;
      for (let j = 0; j <= wide; j++) {
        const k = (j / wide - 0.5) * f.width * (0.85 + 0.35 * i / long) * (f.ragged ? 0.62 + 0.75 * fbm(run * 0.9 + (j > wide / 2 ? 40 : 0) + ax, az, 3) : 1);
        pos.push(ax + dx * s - dz * k, y - (Math.abs(j / wide - 0.5) > 0.45 ? 0.08 : 0), az + dz * s + dx * k); uv.push(k, run);
        if (i && j) { const o = i * (wide + 1) + j; index.push(o, o - 1, o - wide - 1, o - 1, o - wide - 2, o - wide - 1); }
      }
    }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setIndex(index); g.computeVertexNormals();
    const mesh = new Mesh(g, sheet); mesh.receiveShadow = true; mesh.renderOrder = 3; tick(mesh); group.add(mesh);
    for (const side of [-1, 1]) for (let s = l * 0.2; s < l * 0.95; s += 0.45) { const k = side * (f.width * 0.55 + random() * 0.9), r = 0.35 + random() * 0.55; stone(ax + dx * s - dz * k, az + dz * s + dx * k, r, r * 0.15); }
    for (let i = 0; i < 4; i++) { const k = (random() - 0.5) * f.width, s = l * (0.8 + random() * 0.12); stone(ax + dx * s - dz * k, az + dz * s + dx * k, 0.25 + random() * 0.2, 0.05); }
  }
  if (stones.length) {
    const mesh = new InstancedMesh(boulder(), new MeshStandardMaterial({ roughness: 0.95, flatShading: true }), stones.length);
    stones.forEach(({ m, c }, i) => { mesh.setMatrixAt(i, m); mesh.setColorAt(i, c); }); mesh.castShadow = mesh.receiveShadow = true; mesh.computeBoundingSphere(); group.add(mesh);
  }
  for (const f of fountains) { const p = spray(f, random, flow); tick(p); group.add(p); }
  return group;
}

export function boulder(detail = 2): BufferGeometry {
  const g = new IcosahedronGeometry(1, detail), p = g.getAttribute('position') as BufferAttribute, v = new Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); v.multiplyScalar(0.72 + 0.6 * fbm(v.x * 1.3 + 7 + v.z * 0.6, v.y * 1.3 + v.z, 2)); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals(); return g;
}

/** Thin glassy water where it runs level, breaking into white streaks where it falls. */
function waterfall(flow: { value: number }): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.25, transparent: true, depthWrite: false, side: DoubleSide });
  m.defines = { USE_UV: '' };
  m.onBeforeCompile = (s) => {
    s.uniforms.uFlow = flow;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vSteep; varying vec2 vRun;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSteep = 1.0 - normal.y * normal.y; vRun = uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */`#include <common>
uniform float uFlow; varying float vSteep; varying vec2 vRun;
float wHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float wNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(wHash(i), wHash(i + vec2(1, 0)), f.x), mix(wHash(i + vec2(0, 1)), wHash(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
float streak = wNoise(vec2(vRun.x * 9.0, vRun.y * 1.6 - uFlow * 3.4)) * 0.6 + wNoise(vec2(vRun.x * 23.0, vRun.y * 3.0 - uFlow * 5.2)) * 0.4;
float white = smoothstep(0.1, 0.5, vSteep) * smoothstep(0.25, 0.7, streak + 0.12);
diffuseColor.rgb = mix(vec3(0.10, 0.17, 0.16), vec3(0.86, 0.9, 0.92), white); diffuseColor.a = mix(0.45, 0.95, white);`);
  };
  return port(m, 'waterfall', { flow });
}

/** A little square for each drop, for WebGPU, which draws a point as one pixel. */
function squares(seed: Float32Array): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry(), one = new PlaneGeometry(1, 1); g.setIndex(one.index); g.setAttribute('position', one.getAttribute('position'));
  g.setAttribute('seed', new InstancedBufferAttribute(seed, 4)); g.instanceCount = seed.length / 4; return g;
}

/** A plume of drops thrown up from a ring of jets. */
function spray(f: Fountain, random: () => number, flow: { value: number }): Object3D {
  const n = 3600, seed = new Float32Array(n * 4), up = Math.sqrt(2 * 9.8 * f.tall), airtime = (2 * up) / 9.8;
  for (let i = 0; i < n; i++) { const tier = i % 3 === 0 ? 1 : 0.72; seed[i * 4] = random() * 6.283; seed[i * 4 + 1] = (tier === 1 ? 0.25 : 0.75) + random() * 0.25; seed[i * 4 + 2] = random(); seed[i * 4 + 3] = tier * (0.93 + random() * 0.07); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('seed', new BufferAttribute(seed, 4));
  const material = new ShaderMaterial({
    transparent: true, depthWrite: false, fog: true, uniforms: { ...UniformsUtils.clone(UniformsLib.fog), uFlow: flow, uUp: { value: up }, uOut: { value: f.wide / airtime }, uAir: { value: airtime } },
    vertexShader: /* glsl */`attribute vec4 seed; uniform float uFlow, uUp, uOut, uAir; varying float vAge;
#include <fog_pars_vertex>
void main() {
  float air = uAir * seed.w, t = fract(uFlow / air + seed.z) * air; vAge = t / air;
  vec3 p = vec3(cos(seed.x) * uOut * seed.y * t, uUp * seed.w * t - 4.9 * t * t, sin(seed.x) * uOut * seed.y * t);
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mvPosition;
  gl_PointSize = clamp((0.035 + 0.06 * vAge) * projectionMatrix[1][1] * 540.0 / -mvPosition.z, 1.0, 40.0);
#include <fog_vertex>
}`,
    fragmentShader: /* glsl */`varying float vAge;
#include <fog_pars_fragment>
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(0.82, 0.87, 0.9), (1.0 - smoothstep(0.2, 1.0, d)) * mix(0.6, 0.22, vAge));
#include <fog_fragment>
}`,
  });
  port(material, 'spray', material.uniforms);
  const p = engine.gpu ? new Mesh(squares(seed), material) : new Points(g, material); p.position.set(f.x, f.level, f.z); p.frustumCulled = false; p.renderOrder = 4; return p;
}
