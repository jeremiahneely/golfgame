import { Color, Group, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3, type Object3D } from 'three';
import type { Course } from '../course/course';
import { rng } from '../physics/types';
import { boulder } from '../render/cascade';
import { port } from '../render/port';

/** Weathered Sandia granite, rusty pink to grey. */
const GRANITE = ['#8d7363', '#7f6a5c', '#75695f', '#6a5d52', '#948070', '#66655a'];
/** Metres to a side of the squares that rocks are drawn in, so that those behind the camera cost nothing. */
const BLOCK = 180, STEP = 2.5;

/** Speckled feldspar and mica, with rusty streaks and grey-green lichen, painted by place so that no two stones match. */
function granite(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ roughness: 0.93, flatShading: true });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRock;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvRock = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */`#include <common>
varying vec3 vRock;
float rHash(vec3 p) { return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 43758.5453); }
float rNoise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(rHash(i), rHash(i + vec3(1, 0, 0)), f.x), mix(rHash(i + vec3(0, 1, 0)), rHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(rHash(i + vec3(0, 0, 1)), rHash(i + vec3(1, 0, 1)), f.x), mix(rHash(i + vec3(0, 1, 1)), rHash(i + 1.0), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
float broad = rNoise(vRock * 1.7), fine = rNoise(vRock * 9.0), grain = rNoise(vRock * 31.0);
diffuseColor.rgb *= 0.55 + 0.4 * broad + 0.35 * fine + 0.35 * (grain - 0.5);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.22, 0.14), smoothstep(0.62, 0.74, rNoise(vRock * 2.6 + 11.0)) * 0.6);
diffuseColor.rgb *= 1.0 - 0.45 * smoothstep(0.06, 0.0, abs(rNoise(vRock * vec3(1.1, 4.0, 1.1)) - 0.5));`);
  };
  m.customProgramCacheKey = () => 'granite';
  return port(m, 'granite');
}

/**
 * Granite showing through wherever the survey finds the hillsides too steep for soil: the crag that carries the 17th's back tee, the hill
 * above the 4th green and the banks of the arroyos. The stones lie half buried and clear of the grass; balls and feet pass through them.
 */
export function build(course: Course): Object3D {
  const group = new Group(), random = rng(1717), f = course.fields, h = course.heights, blocks = new Map<string, { m: Matrix4; c: Color }[]>();
  const right = h.minX + (h.nx - 1) * h.cell - 4, back = h.minZ + (h.nz - 1) * h.cell - 4, axis = new Vector3();
  /** A stone `r` metres in radius, sunk a little, unless it would stand on anything played or walked on. */
  const stone = (x: number, z: number, r: number, lift: number): void => {
    if (course.outOfBounds(x, z) || f.waste.bilinear(x, z) < 0.6 || f.path.bilinear(x, z) > -r - 0.6 || f.water.bilinear(x, z) > -0.3 || f.sand.bilinear(x, z) > -2 || course.structures.near(x, z)) return;
    const q = new Quaternion().setFromAxisAngle(axis.set(random() - 0.5, random() * 2 + 0.6, random() - 0.5).normalize(), random() * 6.283);
    const key = `${Math.floor(x / BLOCK)},${Math.floor(z / BLOCK)}`; let list = blocks.get(key); if (!list) blocks.set(key, list = []);
    list.push({ m: new Matrix4().compose(new Vector3(x, course.height(x, z) + lift, z), q, new Vector3(r * (1 + random() * 0.6), r * (0.55 + random() * 0.4), r)), c: new Color(GRANITE[(random() * GRANITE.length) | 0]).multiplyScalar(0.8 + random() * 0.4) });
  };
  /** A ledge: one big block with smaller ones broken off round it. */
  const ledge = (x: number, z: number, r: number): void => {
    stone(x, z, r, -r * 0.12);
    for (let i = Math.floor(2 + r * 3); i > 0; i--) { const a = random() * 6.283, d = r * (0.8 + random() * 1.1), s = r * (0.25 + random() * 0.45); stone(x + Math.cos(a) * d, z + Math.sin(a) * d, s, -s * 0.15); }
  };
  for (let gx = h.minX + 4; gx < right; gx += STEP) for (let gz = h.minZ + 4; gz < back; gz += STEP) {
    const x = gx + random() * STEP, z = gz + random() * STEP, pick = random(), size = random();
    const steep = Math.hypot(course.height(x + 1.5, z) - course.height(x - 1.5, z), course.height(x, z + 1.5) - course.height(x, z - 1.5)) / 3;
    // From about 19 degrees up, and thick on the crags.
    if (pick > Math.min(0.4, (steep - 0.34) * 1.5)) continue;
    ledge(x, z, 0.3 + 1.5 * size ** 2.4 * Math.min(1, steep * 1.5));
  }
  // The two that golfers talk about: the spire under the 17th's back tee, and the hill that guards the 4th green on the right.
  const crag = (cx: number, cz: number, from: number, to: number, count: number, below: number): void => {
    for (let i = 0; i < count; i++) { const a = random() * 6.283, d = from + Math.sqrt(random()) * (to - from), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d; if (course.height(x, z) < course.height(cx, cz) + below) ledge(x, z, 0.5 + 1.6 * random() ** 2); }
  };
  // The knob itself tops out about 55 m up the hill from the mapped back tee.
  const t17 = course.holes[16].tees[0]; crag(t17.x, t17.z, 6, 26, 60, -1.2); crag(-94, -70, 5, 34, 130, -1);
  const h4 = course.holes[3], at4 = h4.heading(h4.tees[0]); crag(h4.centre.x + Math.cos(at4) * 45, h4.centre.z + Math.sin(at4) * 45, 0, 24, 70, 40);
  const shape = boulder(2), rock = granite();
  for (const list of blocks.values()) {
    const mesh = new InstancedMesh(shape, rock, list.length); list.forEach(({ m, c }, i) => { mesh.setMatrixAt(i, m); mesh.setColorAt(i, c); });
    mesh.castShadow = mesh.receiveShadow = true; mesh.computeBoundingSphere(); group.add(mesh);
  }
  return group;
}
