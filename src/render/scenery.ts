import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, DoubleSide, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3, Vector4,
} from 'three';
import type { Course } from '../course/course';
import { rng } from '../physics/types';
import type { Assets } from './assets';
import { GROUND_GLSL, type GroundUniforms } from './ground';

/** Surveyed land out to the Sandias and the West Mesa, as rings around the course. */
export function createHorizon(assets: Assets, uniforms: GroundUniforms, course: Course): Mesh {
  const { rings, spokes, r0, r1, x: cx, z: cz, scale } = assets.course.data.horizon, src = assets.course.horizon;
  const pos = new Float32Array(rings * (spokes + 1) * 3), index: number[] = [];
  for (let i = 0, k = 0; i < rings; i++) {
    const r = r0 * Math.pow(r1 / r0, i / (rings - 1));
    for (let j = 0; j <= spokes; j++, k += 3) {
      const a = (j / spokes) * Math.PI * 2;
      pos[k] = cx + Math.sin(a) * r; pos[k + 1] = src[i * spokes + (j % spokes)] * scale - (r < 620 ? 0.6 : 0); pos[k + 2] = cz - Math.cos(a) * r;
      if (i < rings - 1 && j < spokes) {
        const p = i * (spokes + 1) + j, q = p + spokes + 1;
        index.push(p, p + 1, q, p + 1, q + 1, q);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3)); g.setIndex(index); g.computeVertexNormals();
  const m = new MeshStandardMaterial({ roughness: 1, side: DoubleSide });
  const h = course.heights;
  const window4 = new Vector4(h.minX + 0.6, h.minZ + 0.6, h.minX + (h.nx - 1) * h.cell - 0.6, h.minZ + (h.nz - 1) * h.cell - 0.6);
  // Where the surveyed ground ends in desert, so does the land beyond it.
  const c = course.data.cover, rim: number[] = [], green = assets.course.cover;
  for (let i = 0; i < c.nx; i++) rim.push(green[i], green[(c.nz - 1) * c.nx + i]);
  for (let i = 0; i < c.nz; i++) rim.push(green[i * c.nx], green[(i + 1) * c.nx - 1]);
  const lush = Math.min(1, rim.reduce((a, b) => a + b, 0) / rim.length / 255 / 0.3);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms, { uLush: { value: lush < 0.4 ? 0 : 1 }, uWindow: { value: window4 }, uSky: { value: assets.tex.sky }, uHeading: { value: course.data.heading / 360 } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLand;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLand = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vLand; uniform vec4 uWindow; uniform sampler2D uSky; uniform float uHeading, uLush;\n${GROUND_GLSL}`)
      .replace('#include <map_fragment>', /* glsl */`
vec2 p = vLand.xz;
if (all(greaterThan(p, uWindow.xy)) && all(lessThan(p, uWindow.zw))) discard;
float r = length(max(max(uWindow.xy - p, p - uWindow.zw), 0.0));
vec4 n1 = texture2D(uNoise, p / 53.0), n2 = texture2D(uNoise, p / 410.0), n3 = texture2D(uNoise, p / 3300.0), n4 = texture2D(uNoise, p / 9.0);
vec3 turf = mix(lin(82., 108., 44.), lin(118., 132., 62.), n1.r);
vec3 town = mix(lin(150., 134., 106.), lin(108., 112., 80.), smoothstep(0.35, 0.65, n1.g * 0.5 + n2.g * 0.5));
vec3 mesa = mix(lin(164., 142., 108.), lin(132., 124., 88.), n3.r);
vec3 rock = mix(lin(142., 118., 100.), lin(172., 150., 132.), n2.b * 0.6 + n1.b * 0.4);
vec3 wood = mix(lin(52., 64., 44.), lin(86., 92., 64.), n2.r);
vec3 c = mix(turf, town, smoothstep(60.0, 260.0, r + (n2.a - 0.5) * 240.0));
if (uLush < 0.5) {
  // Bare soil dotted with junipers.
  c = mix(lin(150., 128., 100.), lin(172., 150., 120.), n1.g);
  c = mix(c, lin(58., 64., 46.), smoothstep(0.6, 0.68, n4.b * 0.7 + n1.a * 0.3) * 0.85);
}
c = mix(c, mesa, smoothstep(2500.0, 6500.0, r));
float up = vLand.y;
float steep = 1.0 - smoothstep(0.62, 0.86, normalize(vNormal * mat3(viewMatrix)).y + (n2.g - 0.5) * 0.2);
c = mix(c, mix(rock, wood, smoothstep(0.35, 0.7, n2.r + (n1.a - 0.5) * 0.7)), smoothstep(260.0, 520.0, up));
c = mix(c, wood, smoothstep(850.0, 1250.0, up + (n2.b - 0.5) * 500.0) * 0.85);
c = mix(c, rock, steep * smoothstep(330.0, 600.0, up));
diffuseColor.rgb = c * (0.82 + 0.36 * n4.r);`)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= 0.2;')
      // Far land fades into the very sky behind it, so there is never a hard line at the horizon.
      .replace('#include <fog_fragment>', /* glsl */`
vec3 ray = vLand - cameraPosition; float haze = 1.0 - exp(-length(ray) / 6500.0);
vec3 air = textureLod(uSky, vec2(atan(ray.x, -ray.z) / 6.2831853 + uHeading, 0.14), 0.0).rgb; air *= air; air = air / max(1.0 - air, 0.004);
gl_FragColor.rgb = mix(gl_FragColor.rgb, air * 0.92, haze);`);
  };
  return new Mesh(g, m);
}

const STUCCO = [0xcbb391, 0xc2a27c, 0xd6c6a8, 0xb8946f, 0xd9cdb8, 0xc7ab8c];

/** The neighbourhood, from mapped building footprints. */
export function createTown(assets: Assets, course: Course): InstancedMesh {
  const town = assets.course.data.town;
  const box = new BoxGeometry(1, 1, 1); box.translate(0, 0.5, 0);
  const material = new MeshStandardMaterial({ roughness: 0.95 });
  material.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBox; varying vec3 vSize; varying vec3 vFace;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBox = position; vFace = normal; vSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBox; varying vec3 vSize; varying vec3 vFace;')
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
if (vFace.y > 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.38, 0.33), 0.7);
else {
  // Windows and a shadow line under the parapet.
  float along = abs(vFace.x) > 0.5 ? vBox.z * vSize.z : vBox.x * vSize.x;
  vec2 cell = vec2(fract(along / 3.4 + 0.5), fract(vBox.y * vSize.y / 3.1));
  float w = step(0.3, cell.x) * step(cell.x, 0.68) * step(0.32, cell.y) * step(cell.y, 0.72) * step(vBox.y * vSize.y, vSize.y - 0.8);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.07, 0.085, 0.1), w * 0.85);
}`);
  };
  const mesh = new InstancedMesh(box, material, town.length);
  const h = course.heights, inside = (x: number, z: number) => x > h.minX && z > h.minZ && x < h.minX + (h.nx - 1) * h.cell && z < h.minZ + (h.nz - 1) * h.cell;
  const random = rng(5), q = new Quaternion(), up = new Vector3(0, 1, 0), m = new Matrix4(), c = new Color();
  town.forEach(([x, z, y, length, width, angle, height], i) => {
    m.compose(new Vector3(x, (inside(x, z) ? course.height(x, z) : y) - 1.5, z), q.setFromAxisAngle(up, -angle), new Vector3(length, height + 1.5, width));
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, c.set(STUCCO[(random() * STUCCO.length) | 0]).multiplyScalar(0.8 + 0.3 * random()));
  });
  mesh.frustumCulled = false;
  return mesh;
}
