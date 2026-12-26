import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3, Vector4,
} from 'three';
import type { Course } from '../course/course';
import type { CourseData } from '../course/data';
import { rng } from '../physics/types';
import type { Assets } from './assets';
import { SKY_GLSL, skyUniforms } from './sun';
import { BEACH_GLSL, GROUND_GLSL, type GroundUniforms } from './ground';
import { port } from './port';

/** The Rio Grande through Albuquerque, north to south, as latitude and longitude: the lowest ground across the valley. Cottonwoods line it. */
const RIVER: readonly [number, number][] = [[35.4, -106.4754], [35.3633, -106.5149], [35.3263, -106.5561], [35.2896, -106.5784], [35.2526, -106.5828], [35.2159, -106.6391], [35.1789, -106.6611], [35.1421, -106.6728], [35.105, -106.6776], [35.0682, -106.6913], [35.0311, -106.7081], [34.9572, -106.6999]];
/** The river's points in the course's own metres. */
const riverAt = (c: CourseData): [string, string][] => {
  const turn = (c.heading * Math.PI) / 180;
  return RIVER.map(([la, lo]) => { const e = (lo - c.longitude) * 111320 * Math.cos((c.latitude * Math.PI) / 180), n = (la - c.latitude) * 110950; return [(e * Math.cos(turn) - n * Math.sin(turn)).toFixed(1), (-e * Math.sin(turn) - n * Math.cos(turn)).toFixed(1)]; });
};
/** Early in October the wood along the river is part green and part gold. */
const bosque = (c: CourseData): string => {
  const at = riverAt(c).map(([x, z]) => `vec2(${x}, ${z})`);
  return `{
  vec2 river[${at.length}] = vec2[${at.length}](${at.join(', ')}); float bank = 1e9;
  for (int i = 1; i < ${at.length}; i++) { vec2 a = p - river[i - 1], b = river[i] - river[i - 1]; bank = min(bank, length(a - b * clamp(dot(a, b) / dot(b, b), 0.0, 1.0))); }
  vec3 leaves = mix(lin(96., 108., 46.), lin(204., 158., 42.), smoothstep(0.35, 0.65, n2.g * 0.6 + n1.r * 0.4)) * (0.7 + 0.6 * n4.g);
  c = mix(c, leaves, 0.9 * (1.0 - smoothstep(260.0, 520.0, bank + (n2.r - 0.5) * 420.0)));
}`;
};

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
  // Beside the sea the land differs from spot to spot: beach, wood, farmland and town, and otherwise links.
  const kinds = course.data.lie, lie = new Uint8Array(rings * (spokes + 1) * 4);
  if (kinds) for (let i = 0, k = 0; i < rings; i++) for (let j = 0; j <= spokes; j++, k += 4) { const v = +kinds[i * spokes + (j % spokes)]; if (v) lie[k + v - 1] = 255; }
  g.setAttribute('aLie', new BufferAttribute(lie, 4, true));
  const m = new MeshStandardMaterial({ roughness: 1, side: DoubleSide });
  const byRiver = course.data.look?.season === 'autumn' && Math.abs(course.data.latitude - 35.15) < 0.4 && Math.abs(course.data.longitude + 106.6) < 0.4;
  const h = course.heights;
  const window4 = new Vector4(h.minX + 0.6, h.minZ + 0.6, h.minX + (h.nx - 1) * h.cell - 0.6, h.minZ + (h.nz - 1) * h.cell - 0.6);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms, { uWindow: { value: window4 }, uSky: { value: assets.tex.sky }, ...skyUniforms(course.data), uBare: { value: course.data.look?.bareEdge ? 1 : 0 }, uGrassland: { value: course.data.look?.region === 'prairie' ? 1 : 0 }, uCoast: { value: course.data.look?.moor ? 2 : course.data.look?.fescue ? 1 : 0 }, uPinon: { value: course.data.look?.pinon ? 1 : 0 } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aLie; varying vec4 vLie; varying vec3 vLand;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLand = position; vLie = aLie;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vLand; varying vec4 vLie; uniform vec4 uWindow; uniform float uTide, uBare, uGrassland, uCoast, uPinon;\n${GROUND_GLSL}\n${BEACH_GLSL}\n${SKY_GLSL}`)
      .replace('#include <map_fragment>', /* glsl */`
vec2 p = vLand.xz;
if (all(greaterThan(p, uWindow.xy)) && all(lessThan(p, uWindow.zw))) discard;
float r = length(max(max(uWindow.xy - p, p - uWindow.zw), 0.0));
vec4 n3 = texture2D(uNoise, mat2(0.93, 0.36, -0.36, 0.93) * p / 3137.0 + vec2(0.19, 0.37));
vec2 drift = (n3.rg - 0.5) * 680.0;
vec4 n2 = texture2D(uNoise, mat2(0.67, -0.74, 0.74, 0.67) * (p + drift) / 473.0 + vec2(0.31, 0.63));
vec2 local = p + drift * 0.44 + (n2.gb - 0.5) * 63.0;
vec4 n1 = texture2D(uNoise, mat2(0.80, 0.60, -0.60, 0.80) * local / 59.7), n4 = texture2D(uNoise, (local + (n1.ba - 0.5) * 13.0) / 9.71 + vec2(0.71, 0.23));
vec3 turf = mix(lin(82., 108., 44.), lin(118., 132., 62.), n1.r);
vec3 town = mix(lin(150., 134., 106.), lin(108., 112., 80.), smoothstep(0.35, 0.65, n1.g * 0.5 + n2.g * 0.5));
vec3 mesa = mix(lin(164., 142., 108.), lin(132., 124., 88.), n3.r);
vec3 rock = mix(lin(142., 118., 100.), lin(172., 150., 132.), n2.b * 0.6 + n1.b * 0.4);
vec3 wood = mix(lin(52., 64., 44.), lin(86., 92., 64.), n2.r);
vec3 c = mix(turf, town, max(uBare, smoothstep(60.0, 260.0, r + (n2.a - 0.5) * 240.0)));
// Desert hills are dotted with junipers.
float dots = mix(smoothstep(0.58, 0.64, n4.b * 0.7 + n1.a * 0.3) * 0.9, 0.22 + 0.3 * n1.g, smoothstep(200.0, 900.0, distance(vLand, cameraPosition)));
c = mix(c, mix(lin(162., 136., 106.), lin(58., 64., 46.), dots), uBare * (1.0 - smoothstep(6000.0, 14000.0, r)));
c = mix(c, mesa, (1.0 - uBare * 0.6) * smoothstep(2500.0, 6500.0, r));
if (uGrassland > 0.5) {
  // Rolling prairie by the course, then pasture and wheat in squares of half a mile, with lines of trees between them.
  vec2 field = p / 805.0, f = abs(fract(field) - 0.5), id = floor(field); float pick = fract(sin(dot(id, vec2(12.9898, 78.233))) * 43758.5453);
  vec3 crop = pick < 0.35 ? lin(196., 172., 112.) : pick < 0.6 ? lin(112., 122., 62.) : pick < 0.8 ? lin(146., 126., 94.) : lin(156., 146., 88.);
  crop = mix(crop, lin(62., 72., 42.), smoothstep(0.478, 0.488, max(f.x, f.y)) * 0.8 * smoothstep(0.3, 0.6, n2.g));
  c = mix(prairieColor(0.8, n1, n2, n4), crop, smoothstep(700.0, 1300.0, r));
}
if (uPinon > 0.5) {
  // Junipers and pinons, plant by plant close by and a dark cover from afar, thinning to grassland down in the valley and closing to fir and pine up the mountain.
  float thick = 0.5 + 0.35 * n2.g + 0.25 * (n3.g - 0.5), plant = smoothstep(0.62 - 0.26 * thick, 0.68 - 0.26 * thick, n4.b * 0.6 + n1.a * 0.4);
  float tree = mix(plant, thick * 0.92, smoothstep(250.0, 900.0, distance(vLand, cameraPosition)));
  vec3 soil = mix(lin(136., 108., 82.), lin(168., 140., 108.), n1.g), brush = mix(lin(46., 53., 34.), lin(78., 84., 56.), n1.r);
  c = mix(mix(soil, lin(176., 158., 116.), smoothstep(-40.0, -160.0, vLand.y)), brush, tree * (1.0 - 0.8 * smoothstep(-50.0, -170.0, vLand.y)));
  c = mix(c, mix(lin(34., 46., 32.), lin(62., 74., 48.), n2.r * 0.6 + n1.r * 0.4), smoothstep(120.0, 380.0, vLand.y + (n2.b - 0.5) * 160.0) * 0.94);
}
${byRiver ? bosque(course.data) : ''}
if (uForest > 0.5) {
  // Oak woods over the hills, crown by crown close by, with pasture and streets let into them further out.
  float crown = smoothstep(0.3, 0.7, n4.r * 0.6 + texture2D(uNoise, p / 3.7).g * 0.4);
  vec3 oaks = mix(lin(38., 50., 26.), lin(84., 98., 50.), crown) * (0.85 + 0.3 * n1.g);
  vec3 open = mix(mix(lin(112., 124., 66.), lin(150., 146., 94.), n1.b), town, smoothstep(0.45, 0.6, n3.g));
  c = mix(oaks, open, smoothstep(0.52, 0.6, n2.b * 0.55 + n3.r * 0.45) * smoothstep(300.0, 900.0, r) * 0.9);
}
if (uShore > 0.5) {
  // Pine and cypress forest over the hills, with beaches, houses and more golf where the map has them.
  vec3 pines = mix(lin(34., 50., 36.), lin(70., 88., 56.), smoothstep(0.3, 0.7, n4.r * 0.6 + n1.g * 0.4)) * (0.85 + 0.3 * n2.g);
  c = mix(turf, pines, smoothstep(30.0, 160.0, r));
  c = mix(c, turf * 0.95, (1.0 - min(vLie.x + vLie.y + vLie.z + vLie.w, 1.0)) * (1.0 - smoothstep(40.0, 200.0, r)));
  c = mix(c, town * 0.9, smoothstep(0.35, 0.65, vLie.w) * 0.6);
  c = mix(c, coastalColor(p, vLand.y - uTide, lin(206., 190., 156.)), smoothstep(0.35, 0.65, vLie.x));
} else if (uCoast * uLinks > 0.5) {
  // The Oregon coast: dark forest of spruce, fir and pine to the hills, dune grass and more golf beside the course, and one long beach.
  vec3 firs = mix(lin(30., 46., 32.), lin(68., 86., 54.), smoothstep(0.3, 0.7, n4.r * 0.6 + n1.g * 0.4)) * (0.82 + 0.36 * n2.g);
  vec3 dune = mix(lin(116., 122., 70.), lin(182., 166., 112.), smoothstep(0.35, 0.65, n1.b * 0.6 + n2.b * 0.4));
  c = mix(dune, firs, smoothstep(50.0, 210.0, r + (n2.r - 0.5) * 160.0)); c = mix(c, dune, smoothstep(0.66, 0.74, n2.b * 0.55 + n3.r * 0.45) * 0.7);
  c = mix(c, firs, smoothstep(0.35, 0.65, vLie.y)); c = mix(c, mix(firs, lin(134., 128., 116.), n4.g), smoothstep(0.35, 0.65, vLie.w) * 0.7);
  if (uCoast > 1.5) {
    // Below the Mournes: small green fields between hedges, a dark forest on the lower slopes, then heather moor and pale screes above it.
    vec2 q = p / 190.0 + (n3.rg - 0.5) * 0.7; vec2 f = abs(fract(q) - 0.5); float pick = fract(sin(dot(floor(q), vec2(12.9898, 78.233))) * 43758.5453);
    vec3 field = mix(mix(lin(88., 122., 54.), lin(122., 140., 74.), pick), lin(54., 66., 40.), smoothstep(0.44, 0.47, max(f.x, f.y)) * 0.8);
    vec3 moor = mix(mix(lin(66., 50., 46.), lin(92., 70., 60.), n1.g), lin(98., 100., 56.), smoothstep(0.40, 0.60, n2.b * 0.5 + n3.g * 0.3 + n4.r * 0.2));
    c = mix(field, dune, smoothstep(420.0, 120.0, r) * step(vLie.z + vLie.y + vLie.w, 0.5)); c = mix(c, firs, smoothstep(0.35, 0.65, vLie.y));
    c = mix(c, firs, smoothstep(45.0, 80.0, vLand.y + (n2.r - 0.5) * 60.0) * smoothstep(0.34, 0.5, n3.b * 0.5 + n2.g * 0.5 + 0.12)); c = mix(c, moor, smoothstep(150.0, 230.0, vLand.y + (n2.g - 0.5) * 120.0));
    c = mix(c, lin(146., 140., 134.), smoothstep(380.0, 800.0, vLand.y + (n2.b - 0.5) * 260.0) * smoothstep(0.46, 0.62, n1.b * 0.5 + n4.g * 0.5) * 0.4);
    c = mix(c, mix(lin(128., 126., 116.), lin(168., 164., 154.), n4.g), smoothstep(0.35, 0.65, vLie.w) * 0.75);
  }
  c = mix(c, coastalColor(p, vLand.y - uTide, mix(lin(206., 190., 154.), lin(222., 208., 176.), n1.r)), max(smoothstep(0.35, 0.65, vLie.x), smoothstep(5.0, 2.5, vLand.y - uTide) * step(r, 6000.0)));
} else if (uCoast > 0.5) {
  // The end of Long Island: oak and pine woods with fields, houses and beach let into them.
  float crown = smoothstep(0.3, 0.7, n4.r * 0.6 + texture2D(uNoise, p / 3.7).g * 0.4);
  vec3 oaks = mix(lin(40., 56., 30.), lin(86., 104., 54.), crown) * (0.85 + 0.3 * n1.g);
  vec3 open = mix(lin(120., 128., 66.), lin(174., 156., 100.), smoothstep(0.35, 0.65, n1.b * 0.6 + n2.b * 0.4));
  c = mix(oaks, open, smoothstep(0.56, 0.64, n2.b * 0.55 + n3.r * 0.45) * 0.85);
  c = mix(c, oaks, smoothstep(0.35, 0.65, vLie.y));
  c = mix(c, mix(lin(96., 108., 70.), lin(140., 134., 122.), n4.g), smoothstep(0.35, 0.65, vLie.w));
  c = mix(c, coastalColor(p, vLand.y - uTide, mix(lin(206., 190., 154.), lin(226., 212., 180.), n1.r)), smoothstep(0.35, 0.65, vLie.x));
}
if (uLinks * (1.0 - uCoast) > 0.5) {
  // Fife: small fields of barley, stubble and grass between hedges, dark woods, and slate roofs in the town.
  vec2 field = mat2(0.88, 0.47, -0.47, 0.88) * p / vec2(310.0, 230.0) + (n3.rg - 0.5) * 0.5, f = abs(fract(field) - 0.5), id = floor(field); float pick = fract(sin(dot(id, vec2(12.9898, 78.233))) * 43758.5453);
  vec3 crop = pick < 0.3 ? lin(190., 170., 108.) : pick < 0.62 ? lin(98., 122., 58.) : pick < 0.82 ? lin(120., 134., 72.) : lin(140., 118., 88.);
  crop = mix(crop, lin(54., 66., 40.), smoothstep(0.465, 0.485, max(f.x, f.y)) * 0.85);
  vec3 grass = mix(turf, lin(168., 156., 104.), smoothstep(0.35, 0.7, n2.b * 0.6 + n1.g * 0.4) * 0.6);
  c = mix(grass, coastalColor(p, vLand.y - uTide, mix(lin(206., 190., 154.), lin(222., 208., 176.), n1.r)), smoothstep(0.35, 0.65, vLie.x));
  c = mix(c, wood * 0.75, smoothstep(0.35, 0.65, vLie.y)); c = mix(c, crop, smoothstep(0.35, 0.65, vLie.z)); c = mix(c, mix(lin(96., 104., 72.), lin(122., 118., 110.), n4.g), smoothstep(0.35, 0.65, vLie.w));
}
float up = vLand.y;
float steep = 1.0 - smoothstep(0.62, 0.86, normalize(vNormal * mat3(viewMatrix)).y + (n2.g - 0.5) * 0.2);
if (uLinks + uPinon < 0.5 && uShore < 0.5) c = mix(c, mix(rock, wood, smoothstep(0.35, 0.7, n2.r + (n1.a - 0.5) * 0.7)), smoothstep(260.0, 520.0, up));
c = mix(c, wood, smoothstep(850.0, 1250.0, up + (n2.b - 0.5) * 500.0) * 0.85 * (1.0 - uPinon));
c = mix(c, rock, steep * smoothstep(330.0, 600.0, up) * (uCoast > 1.5 ? 0.25 : 1.0) * (1.0 - 0.6 * uPinon));
diffuseColor.rgb = c * (0.82 + 0.36 * n4.r);`)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= 0.2;')
      // Far land fades into the very sky behind it, so there is never a hard line at the horizon.
      .replace('#include <fog_fragment>', /* glsl */`
vec3 ray = vLand - cameraPosition; float haze = 1.0 - exp(-length(ray) / (uCoast > 1.5 ? 11000.0 : 6500.0));
// Averaged along the horizon, or each cloud low in the sky would streak the land below it.
vec3 air = vec3(0.0); float bearing = atan(ray.x, -ray.z) / 6.2831853;
for (int i = -4; i <= 4; i++) air += skyPhoto(bearing + float(i) * 0.011, 0.0308) / 9.0;
air = skyWeather(air, normalize(vec3(ray.x, 0.0308 * length(ray.xz), ray.z)));
gl_FragColor.rgb = mix(gl_FragColor.rgb, air * 0.92, haze);`);
  };
  const look = course.data.look;
  port(m, 'horizon', { ground: uniforms, sky: assets.tex.sky, course: course.data, window: window4, kinds: [look?.bareEdge ? 1 : 0, look?.region === 'prairie' ? 1 : 0, look?.moor ? 2 : look?.fescue ? 1 : 0, look?.pinon ? 1 : 0], river: byRiver ? riverAt(course.data) : null });
  return new Mesh(g, m);
}

/** Painted boards, brick and stone. */
const BOARDS = [0xe6e2d8, 0xd2cdbf, 0xa8745a, 0xb9b8ac, 0xc9bda2, 0x94625a];
const SANDSTONE = [0xb5a98f, 0xa89c85, 0xc2b699, 0x9b9180, 0xd6cfbd, 0xe2ddd0];
const STUCCO = [0xcbb391, 0xc2a27c, 0xd6c6a8, 0xb8946f, 0xd9cdb8, 0xc7ab8c];

/** The neighbourhood, from mapped building footprints. */
export function createTown(course: Course): Group {
  const links = course.links || course.shore, group = new Group();
  const box = links ? cottage() : new BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const material = new MeshStandardMaterial({ roughness: 0.95 }); if (links) material.defines = { ...material.defines, PITCHED: '' };
  material.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBox; varying vec3 vSize; varying vec3 vFace;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBox = position; vFace = normal; vSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBox; varying vec3 vSize; varying vec3 vFace;')
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
#ifdef PITCHED
if (vFace.y > 0.3) diffuseColor.rgb = fract(vSize.x * 7.13 + vSize.z * 3.7) < 0.16 ? vec3(0.19, 0.080, 0.048) : vec3(0.095, 0.105, 0.125) * (0.8 + 0.6 * fract(vSize.y * 9.1)); else
#endif
if (vFace.y > 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.38, 0.33), 0.7);
else {
  // Windows and a shadow line under the parapet.
  float along = abs(vFace.x) > 0.5 ? vBox.z * vSize.z : vBox.x * vSize.x;
  vec2 cell = vec2(fract(along / 3.4 + 0.5), fract(vBox.y * vSize.y / 3.1));
  float w = step(0.3, cell.x) * step(cell.x, 0.68) * step(0.32, cell.y) * step(cell.y, 0.72) * step(vBox.y * vSize.y, vSize.y * ${links ? EAVES.toFixed(2) : '1.0'} - 0.8);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.07, 0.085, 0.1), w * 0.85);
}`);
  };
  port(material, 'town', { eaves: links ? EAVES : 1 });
  const h = course.heights, inside = (x: number, z: number) => x > h.minX && z > h.minZ && x < h.minX + (h.nx - 1) * h.cell && z < h.minZ + (h.nz - 1) * h.cell;
  const random = rng(5), walls = course.shore || course.data.look?.moor ? STUCCO : course.links && !course.dunes ? SANDSTONE : course.data.look?.region === 'prairie' || course.data.look?.fescue ? BOARDS : STUCCO, q = new Quaternion(), up = new Vector3(0, 1, 0), m = new Matrix4(), c = new Color();
  // A large town is kept in blocks, so that streets out of view cost nothing.
  const blocks = new Map<string, CourseData['town']>(), size = links ? 420 : Infinity;
  for (const b of course.data.town) { const k = `${Math.floor(b[0] / size)},${Math.floor(b[1] / size)}`, l = blocks.get(k); if (l) l.push(b); else blocks.set(k, [b]); }
  for (const town of blocks.values()) {
  const mesh = new InstancedMesh(box, material, town.length); group.add(mesh);
  town.forEach(([x, z, y, length, width, angle, height], i) => {
    m.compose(new Vector3(x, (inside(x, z) ? course.height(x, z) : y) - 1.5, z), q.setFromAxisAngle(up, -(links && width > length ? angle + Math.PI / 2 : angle)), links && width > length ? new Vector3(width, height + 1.5, length) : new Vector3(length, height + 1.5, width));
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, c.set(walls[(random() * walls.length) | 0]).multiplyScalar(0.8 + 0.3 * random()));
  });
  if (links) mesh.computeBoundingSphere(); else mesh.frustumCulled = false;
  }
  return group;
}

/** Where the walls of a town house end and its roof begins, as a share of its height. */
const EAVES = 0.7;
/** A house a metre each way with a pitched roof, its ridge along x. */
function cottage(): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], h = 0.5, slope = Math.hypot(h, 1 - EAVES), ny = h / slope, nz = (1 - EAVES) / slope;
  const face = (n: number[], ...p: number[][]) => { for (let i = 1; i + 1 < p.length; i++) for (const q of [p[0], p[i], p[i + 1]]) { pos.push(...q); nor.push(...n); } };
  for (const s of [1, -1]) {
    face([0, 0, s], [-h * s, 0, h * s], [h * s, 0, h * s], [h * s, EAVES, h * s], [-h * s, EAVES, h * s]);
    face([s, 0, 0], [h * s, 0, h * s], [h * s, 0, -h * s], [h * s, EAVES, -h * s], [h * s, 1, 0], [h * s, EAVES, h * s]);
    face([0, ny, nz * s], [-h * s, EAVES, h * s], [h * s, EAVES, h * s], [h * s, 1, 0], [-h * s, 1, 0]);
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); return g;
}
