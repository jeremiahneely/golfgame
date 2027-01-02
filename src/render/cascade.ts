import { BufferAttribute, BufferGeometry, Color, DoubleSide, Group, IcosahedronGeometry, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, PlaneGeometry, Matrix4, Mesh, MeshStandardMaterial, Points, Quaternion, ShaderMaterial, UniformsLib, UniformsUtils, Vector3, type Object3D } from 'three';
import type { Course } from '../course/course';
import { fbm } from '../course/shapes';
import { rng } from '../physics/types';
import { engine, port } from './port';

/** Water spilling from `from` down to `to`, both out over the water, `width` metres across. */
export interface Fall { from: [number, number]; to: [number, number]; top: number; foot: number; width: number;
  /** Fine threads over broken rock, with wandering edges and white water at the foot, drawn by `silk`. */
  silky?: boolean }
export interface Fountain { x: number; z: number; level: number; tall: number; wide: number }

/** Rock-edged waterfalls between ponds, and fountains in them. Only for looks. */
export function createCascades(course: Course, falls: readonly Fall[], fountains: readonly Fountain[]): Group {
  const group = new Group(), random = rng(4417), stones: { m: Matrix4; c: Color }[] = [];
  const flow = { value: 0 }, sheet = waterfall(flow), silks: { at: [number, number]; pos: number[]; normal: number[]; fall: number[]; index: number[] }[] = [];
  const tick = (o: Object3D) => { o.onBeforeRender = () => { flow.value = (performance.now() / 1000) % 1000; }; };
  const stone = (x: number, z: number, r: number, lift = 0) => {
    const q = new Quaternion().setFromAxisAngle(new Vector3(random() - 0.5, random() + 0.3, random() - 0.5).normalize(), random() * 6.283);
    stones.push({ m: new Matrix4().compose(new Vector3(x, course.height(x, z) + lift, z), q, new Vector3(r * (0.9 + random() * 0.5), r * (0.6 + random() * 0.3), r)), c: new Color(['#a98c70', '#b89a7c', '#96806c', '#8f7560'][(random() * 4) | 0]).multiplyScalar(0.75 + random() * 0.4) });
  };
  for (const f of falls) {
    const [ax, az] = f.from, [bx, bz] = f.to, l = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / l, dz = (bz - az) / l, long = Math.max(8, Math.round(l / 0.2)), wide = 8;
    const pos: number[] = [], uv: number[] = [], index: number[] = [], edge: number[] = [];
    for (let i = 0, run = 0, last = f.top; i <= long; i++) {
      const s = (i / long) * l;
      // Level to the lip, then over it, following the rocks underneath.
      const bed = Math.max(course.height(ax + dx * s, az + dz * s) + 0.05, f.foot + 0.03), drop = s < l * 0.5 ? 0 : ((s - l * 0.5) / (l * 0.32)) ** 2 * (f.top - f.foot), y = Math.min(last, Math.max(Math.min(bed, f.top + 0.03), f.top + 0.03 - drop));
      run += Math.hypot(l / long, last - y); last = y;
      for (let j = 0; j <= wide; j++) {
        const k = (j / wide - 0.5) * f.width * (0.85 + 0.35 * i / long) * (f.silky ? 0.62 + 0.75 * fbm(run * 0.9 + (j > wide / 2 ? 40 : 0) + ax, az, 3) : 1);
        pos.push(ax + dx * s - dz * k, y - (Math.abs(j / wide - 0.5) > 0.45 ? 0.08 : 0), az + dz * s + dx * k); uv.push(k, run); edge.push(j / wide, f.silky && s < l * 0.5 ? -0.6 : Math.max(0, Math.min(1, (f.top - y) / Math.max(0.3, f.top - f.foot))) ** 3 * 0.8);
        if (i && j) { const o = i * (wide + 1) + j; index.push(o, o - 1, o - wide - 1, o - 1, o - wide - 2, o - wide - 1); }
      }
    }
    if (f.silky) {
      // White water spreading over the pool from where it lands.
      const first = pos.length / 3, seed = (ax * 7.3 + az * 3.1) % 50, drop = f.top - f.foot, far = 0.35 + Math.min(1.5, drop * 0.36), land = Math.min(l, l * 0.5 + l * 0.32);
      for (let i = 0; i <= 4; i++) for (let j = 0; j <= wide; j++) {
        const o = i / 4, k = (j / wide - 0.5) * f.width * (1 + o * 0.3), s = land - 0.25 + o * far * (0.7 + 0.6 * fbm(k * 0.8 + ax, az, 2)), x = ax + dx * s - dz * k, z = az + dz * s + dx * k;
        pos.push(x, Math.max(f.foot, course.height(x, z)) + 0.05 - i * 0.004, z); uv.push(k, o * 4); edge.push((0.15 + o * 0.85) * Math.min(1, Math.min(j, wide - j) / 2), 1 - o * 0.65);
        if (i && j) { const q = first + i * (wide + 1) + j; index.push(q, q - 1, q - wide - 1, q - 1, q - wide - 2, q - wide - 1); }
      }
      // Strands that stand together are drawn together.
      let all = silks.find((o) => Math.hypot(o.at[0] - ax, o.at[1] - az) < 14); if (!all) silks.push((all = { at: [ax, az], pos: [], normal: [], fall: [], index: [] }));
      const from = all.pos.length / 3; for (const v of pos) all.pos.push(v); for (const v of index) all.index.push(from + v);
      for (let i = 0; i < pos.length / 3; i++) { all.fall.push(edge[i * 2], uv[i * 2] * 1.8 + seed, uv[i * 2 + 1] + seed, edge[i * 2 + 1]); all.normal.push(dx * 0.7, 0.714, dz * 0.7); }
    } else {
      const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setIndex(index); g.computeVertexNormals();
      const mesh = new Mesh(g, sheet); mesh.receiveShadow = true; mesh.renderOrder = 3; tick(mesh); group.add(mesh);
    }
    for (const side of [-1, 1]) for (let s = l * 0.2; s < l * 0.95; s += 0.45) { const k = side * (f.width * 0.55 + random() * 0.9), r = 0.35 + random() * 0.55; stone(ax + dx * s - dz * k, az + dz * s + dx * k, r, r * 0.15); }
    for (let i = 0; i < 4; i++) { const k = (random() - 0.5) * f.width, s = l * (0.8 + random() * 0.12); stone(ax + dx * s - dz * k, az + dz * s + dx * k, 0.25 + random() * 0.2, 0.05); }
  }
  if (silks.length) {
    const water = silk(flow);
    for (const o of silks) {
      const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(o.pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(o.normal), 3)); g.setAttribute('aFall', new BufferAttribute(new Float32Array(o.fall), 4)); g.setIndex(o.index);
      const mesh = new Mesh(g, water); mesh.renderOrder = 3; tick(mesh); group.add(mesh);
    }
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
export function waterfall(flow: { value: number }): MeshStandardMaterial {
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

/**
 * Falling water as fine silky threads with the rock showing between them, for a sheet that carries `aFall`:
 * (0 to 1 across the sheet, metres across, metres run down, 0 at a lip to 1 where it lands; below 0, thinner).
 * The layers of stretched, sliding noise and the way they are mixed follow the waterfall in MistFall,
 * https://github.com/uzairdeveloper223/MistFall, MIT License, Copyright (c) 2026 Uzair Mughal (see public/third-party.txt).
 */
export function silk(flow: { value: number }): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.55, transparent: true, depthWrite: false, side: DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.uFlow = flow;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aFall; varying vec4 vFall;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFall = aFall;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */`#include <common>
uniform float uFlow; varying vec4 vFall;
float sHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float sNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(sHash(i), sHash(i + vec2(1, 0)), f.x), mix(sHash(i + vec2(0, 1)), sHash(i + vec2(1, 1)), f.x), f.y) * 2.0 - 1.0; }`)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
float down = vFall.z * 1.25 - uFlow * 3.6, x = vFall.y, foam = max(vFall.w, 0.0);
float nA = sNoise(vec2(x * 2.2, down * 0.2 + uFlow * 0.11)), nB = sNoise(vec2(x * 5.3, down * 0.5 + 4.7));
float nC = sNoise(vec2(x * 1.1 + 17.0, down * 0.9)) * 0.37 + sNoise(vec2(x * 2.3, down * 1.9)) * 0.18, nD = sNoise(vec2(x * 11.4, down * 1.35 + 8.3));
float streak = smoothstep(0.22, 0.66, (nA * 0.44 + nB * 0.3 + nC * 0.26 + nD * 0.2) * 0.75 + 0.5);
float clump = smoothstep(0.22, 0.8, (sNoise(vec2(x * 1.25 + 0.37, down * 0.22 + 1.7)) * 0.6 + sNoise(vec2(x * 0.45 + 5.0, vFall.z * 0.5)) * 0.4) * 0.9 + 0.5);
float thick = clamp(streak * (clump * 0.6 + 0.52) * 1.12, 0.0, 1.0);
float churn = smoothstep(0.5, 1.0, foam) * smoothstep(0.0, 0.55, sNoise(vec2(x * 4.0, down * 2.2 + uFlow * 1.3))) * clump;
float pale = clamp(thick * 1.15 + foam * 0.18 + churn, 0.0, 1.0);
vec3 gap = mix(vec3(0.52, 0.63, 0.72), vec3(0.74, 0.83, 0.9), foam * 0.6);
diffuseColor.rgb = mix(gap, mix(vec3(0.76, 0.84, 0.9), vec3(1.0, 0.99, 0.96), pale), pale);
float across = vFall.x + nA * 0.06;
float edge = smoothstep(0.0, 0.16, across) * (1.0 - smoothstep(0.84, 1.0, across));
float threads = mix(mix(0.14, 0.3, foam), mix(0.8, 0.97, foam), thick * 0.9 + clump * 0.1);
diffuseColor.a = clamp(threads * (0.55 + 0.6 * clump) + churn * 0.45, 0.0, 0.96) * edge * clamp(1.0 + vFall.w, 0.0, 1.0);`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.6;');
  };
  return port(m, 'silk', { flow });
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
