import {
  ClampToEdgeWrapping, DataArrayTexture, DataTexture, DataUtils, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial, NoColorSpace, RGBAFormat,
  Color, RedFormat, RepeatWrapping, UnsignedByteType, Vector2, Vector4, type IUniform, type Texture, Vector3,
} from 'three';
import type { Course } from '../course/course';
import { TREE_SPECS } from '../course/treeSpecs';
import { smoothstep } from '../course/shapes';
import type { Assets } from './assets';
import { MARKS_GLSL } from './marks';
import { BLIGHT_GLSL } from '../course/blight';

/** Height in metres of the tallest prairie grass the shaders can be told of. */
export const TALL = 1.6;

/** How worn a course of so many stars looks, from 0 for five stars to 1 for one. */
export const wornBy = (stars = 5): number => Math.max(0, Math.min(1, (5 - stars) / 4));

/** Shows a course in poor condition, or as it is kept otherwise. Neglect wears the rest of the course down too. */
export function neglected(u: GroundUniforms, course: Course, poor: boolean): void { const worn = wornBy(course.data.look?.stars); u.uPoor.value = poor ? 1 : 0; u.uWorn.value = poor ? Math.max(worn, 0.85) : worn; }

/** Shared by the terrain and the grass blades, so blades grow out of matching turf. */
export const GROUND_GLSL = /* glsl */`
uniform sampler2D uFieldA, uNoise;
// Layer 0: tee, dry grass, needles, tree shade. Layer 1: desert, path, tarmac, height of prairie grass.
uniform highp sampler2DArray uFieldB;
uniform vec4 uArea;
// 1 on a links or among dunes: paler sand, and fescue in place of prairie.
uniform float uLinks;
// 1 where the long grass is golden fescue.
uniform float uFescue;
// A trace of forest (MIXED) marks a links with stretches of ordinary turf: the needles' channel then says how far a spot is that.
// 1 among oak woods, where bare ground is brown clay and sandstone. A little over 1 where such a course has stripes, paved paths and bluestem.
uniform float uForest;
// 1 on a rocky ocean coast, where the last channel of the second layer says how far bare ground is rock.
uniform float uShore;
// The course's own colour for mown turf, and for long grass with its share of heather.
uniform vec3 uTintMown;
uniform vec4 uTintRough;
uniform float uBasalt;
// The stain of clay in bunker sand, and 1 where the course has any: then the dry grass channel holds how much, in the bunkers.
uniform vec4 uClay;
// How far the course is from tournament condition: 0 pristine, 1 hardly looked after.
uniform float uWorn;
// 1 where the course is in poor condition: see src/course/blight.ts.
uniform float uPoor;
// 1 on the links of St Andrews, with their turf-walled bunkers and paths of trodden grit.
uniform float uRevet;
${BLIGHT_GLSL}
// Metres a pixel spans, for whoever draws whole pixels of ground.
float turfFoot = 0.0;
vec2 fieldUv(vec2 p) { return (p - uArea.xy) * uArea.zw; }
struct Turf { vec3 color; vec2 nap; float green, short_, sand, dry, duff, tee, waste, path, tarmac, prairie, rock, bald, weed, clay; };
vec3 lin(float r, float g, float b) { return pow(vec3(r, g, b) / 255.0, vec3(2.2)); }
// Prairie: metres at full scale, how far gusts have travelled with where the tufts end, and the wind's direction and strength.
const float PRAIRIE_TALL = ${TALL.toFixed(2)}; uniform vec4 uGust, uWind;
// Independent, non-aligned octaves: different rotations, periods and phase
// break the repeating grid without bending turf into ribbons or marbled veins.
void turfNoise(vec2 p, out vec4 n1, out vec4 n2, out vec4 n3) {
  n1 = texture2D(uNoise, mat2(0.91, 0.41, -0.41, 0.91) * p / 143.7 + vec2(0.17, 0.63));
  n2 = texture2D(uNoise, mat2(0.62, -0.78, 0.78, 0.62) * p / 13.1 + vec2(0.37, 0.82));
  n3 = texture2D(uNoise, mat2(0.80, 0.60, -0.60, 0.80) * p / 1.97 + vec2(0.71, 0.23));
}
float park() { return step(1.1, uForest) * step(uForest, 1.5); }
/** Drifts of straw, rust and olive, greener where the grass is lush. n1, n2 and n3 are the noise of turfAt. */
vec3 prairieColor(float deep, vec4 n1, vec4 n2, vec4 n3) {
  vec3 c = mix(lin(104., 116., 56.), lin(164., 146., 88.), smoothstep(0.34, 0.66, n1.r * 0.45 + n2.b * 0.55));
  c = mix(c, lin(146., 98., 66.), smoothstep(0.5, 0.74, n2.r * 0.6 + n1.a * 0.4) * 0.6);
  c = mix(c, lin(88., 106., 52.), smoothstep(0.75, 1.15, deep + (n2.g - 0.5) * 0.3) * 0.65);
  c = mix(c, mix(lin(126., 128., 70.), lin(186., 170., 116.), smoothstep(0.3, 0.7, n1.r * 0.4 + n2.b * 0.6)), uLinks * 0.8);
  c = mix(c, lin(74., 80., 42.), uLinks * 0.8 * smoothstep(0.72, 1.0, deep));  // under gorse
  // Wispy golden fescue: tan and straw, with a little olive low down and russet seed heads in drifts.
  c = mix(c, mix(mix(lin(150., 138., 82.), lin(204., 178., 112.), smoothstep(0.3, 0.7, n1.r * 0.45 + n2.b * 0.55)), lin(168., 126., 78.), smoothstep(0.55, 0.78, n2.r * 0.6 + n1.a * 0.4) * 0.55), uFescue);
  c = mix(c, c * vec3(0.86, 0.77, 0.72), park());  // browner than gold
  c = mix(c, mix(lin(134., 80., 52.), lin(182., 122., 76.), smoothstep(0.3, 0.7, n2.b * 0.5 + n3.g * 0.5)), park() * smoothstep(0.62, 0.86, deep) * 0.85);
  // Dunes have both: pale grey-green marram where the grass is deeper, and gorse where it is deepest.
  float dune = uLinks * uFescue;
  c = mix(c, lin(158., 108., 72.), dune * 0.5 * smoothstep(0.46, 0.7, n1.g * 0.55 + n2.a * 0.45));
  c = mix(c, mix(lin(118., 126., 82.), lin(190., 184., 136.), smoothstep(0.3, 0.7, n1.r * 0.35 + n2.b * 0.65)), dune * smoothstep(0.36, 0.58, deep) * 0.85);
  c = mix(c, mix(lin(40., 54., 28.), lin(66., 80., 42.), n2.g), dune * smoothstep(0.82, 1.02, deep)); c *= 1.0 - 0.10 * dune;
  return c * (0.82 + 0.36 * n3.r);
}
/** Lays thirst, weeds and foot traffic over mown and long grass, and says in t.bald where nothing grows. The path is metres in from a path's edge. */
vec3 wornTurf(vec3 c, inout Turf t, float worn, float path, vec4 n1, vec4 n2, vec4 n3, vec4 wide, vec4 near) {
  // Sprinklers miss some places, so dry turf lies in broad drifts with ragged edges. Greens are watered by hand and suffer least.
  float cared = 1.0 - 0.45 * t.green, drift = n1.g * 0.20 + wide.b * 0.30 + n2.b * 0.30 + near.r * 0.20, need = 0.70 - 0.28 * worn;
  float thirst = smoothstep(need, need + 0.16, drift) * cared;
  c = mix(c, mix(lin(132., 126., 70.), lin(172., 154., 98.), n3.g), thirst * (0.25 + 0.55 * worn));
  // Clover and crabgrass come up darker and coarser than the grass around them.
  float weeds = smoothstep(0.62 - 0.14 * worn, 0.72 - 0.14 * worn, n2.a * 0.3 + near.b * 0.4 + n3.b * 0.3) * (1.0 - thirst) * (1.0 - 0.8 * t.green);
  c = mix(c, mix(lin(46., 76., 32.), lin(74., 104., 46.), n3.a), weeds * 0.75 * worn);
  c *= mix(1.0, 0.84 + 0.32 * (near.a * 0.5 + n3.b * 0.5), t.green * worn);
  c = mix(c, lin(124., 128., 74.), t.green * worn * (0.15 + 0.4 * smoothstep(0.4, 0.6, wide.g * 0.5 + near.r * 0.5)));  // thin, pale greens
  // Bare soil: the heart of the driest places, beside paths where carts leave them, and where everyone tees off.
  float bare = smoothstep(0.74 - 0.18 * worn, 0.84 - 0.18 * worn, drift * 0.6 + near.a * 0.25 + n3.a * 0.15);
  float verge = smoothstep(-0.4 - 2.2 * worn, -0.1, path) * smoothstep(0.60 - 0.25 * worn, 0.78 - 0.25 * worn, n2.g * 0.4 + near.a * 0.35 + n3.a * 0.25);
  float divots = t.tee * smoothstep(0.64 - 0.15 * worn, 0.78 - 0.15 * worn, near.g * 0.45 + n3.b * 0.3 + wide.r * 0.25);
  t.bald = clamp(max(max(bare, verge), divots) * smoothstep(0.1, 0.6, worn), 0.0, 1.0) * (1.0 - t.green);
  return mix(c, mix(lin(128., 106., 78.), lin(168., 144., 110.), n3.r), t.bald * 0.85);
}
/** Lays the patches of a poor course over its short grass. xyz of ill is thin, bare and weed. */
vec3 ailing(vec3 c, inout Turf t, vec3 ill, vec4 n2, vec4 n3) {
  c = mix(c, mix(lin(96., 112., 54.), lin(146., 140., 84.), smoothstep(0.3, 0.7, n2.g * 0.5 + n3.b * 0.5)), t.green * 0.55);  // hungry, and never one colour
  c = mix(c, mix(lin(148., 132., 84.), lin(188., 168., 116.), n3.g), ill.x * 0.75);
  c = mix(c, mix(lin(58., 80., 36.), lin(88., 108., 50.), n3.a), ill.z * 0.7);
  c = mix(c, mix(lin(118., 98., 68.), lin(156., 132., 96.), n3.r), ill.y * 0.85);
  t.bald = max(t.bald, ill.y); t.weed = ill.z; return c;
}
Turf turfAt(vec2 p) {
  vec2 uv = fieldUv(p);
  vec4 a = texture2D(uFieldA, uv), b = texture(uFieldB, vec3(uv, 0.0)), g = texture(uFieldB, vec3(uv, 1.0));
  vec4 n1, n2, n3; turfNoise(p, n1, n2, n3);
  float wob = (n3.r - 0.5) * 0.35;
  Turf t; float worn = uWorn, soft = worn * worn, hill = step(1.5, uForest);  // hill: sandhills of longleaf and wiregrass
  // Tired mowers and fewer of them: one cut runs into the next, and edges wander.
  t.green = smoothstep(-0.05 - 0.3 * soft, 0.05 + 0.3 * soft, a.r + wob * (0.25 + worn));
  float fringe = smoothstep(-0.05 - 0.5 * soft, 0.05 + 0.5 * soft, a.r + 1.4 + wob * (0.5 + 2.0 * worn));
  float fair = smoothstep(-0.12 - 2.4 * soft, 0.12 + 2.4 * soft, a.g + wob * (1.0 + 2.0 * worn + 2.2 * hill) + (n2.r - 0.5) * 4.0 * soft);
  t.tee = smoothstep(-0.05 - 0.3 * soft, 0.05 + 0.3 * soft, (b.r - 0.5) * 8.0 + wob * (0.3 + 1.5 * worn));
  t.sand = smoothstep(-0.03, 0.05, a.b + wob * (0.45 + 0.9 * worn));
  // Two more octaves, at periods of their own, keep bare patches from repeating.
  vec4 wide = vec4(0.5), near = vec4(0.5);
  if (worn > 0.0) { wide = texture2D(uNoise, mat2(0.28, 0.96, -0.96, 0.28) * p / 37.3 + vec2(0.55, 0.08)); near = texture2D(uNoise, mat2(-0.52, 0.85, -0.85, -0.52) * p / 5.87 + vec2(0.23, 0.91)); }
  if (worn > 0.3) { t.sand *= 1.0 - 0.9 * smoothstep(0.3, 0.8, worn) * smoothstep(0.50, 0.58, near.b * 0.55 + n3.g * 0.45) * smoothstep(1.6, 0.2, a.b); }  // weeds creep in from the lip
  float mixed = step(0.001, uForest) * step(uForest, 0.01), lawn = mixed * b.b, links = uLinks * (1.0 - lawn), fescue = uFescue * (1.0 - lawn);
  t.duff = (1.0 - mixed) * b.b * smoothstep(0.25, 0.6, n2.g * 0.6 + n3.g * 0.4 + b.b * 0.35);
  t.clay = b.g;
  t.dry = clamp(b.g * 1.25 + (n2.b - 0.5) * 0.5 * step(0.05, b.g), 0.0, 1.0);
  // Desert breaks into the turf in ragged tongues, and paths have crumbling edges.
  t.waste = smoothstep(0.38, 0.62, g.r + (n2.r - 0.5) * 0.5 + (n3.g - 0.5) * 0.35);
  t.rock = g.a * uShore;
  t.path = smoothstep(-0.03, 0.05, (g.g - 0.5) * 6.0 + wob * 0.35); t.tarmac = g.b;
  float macro = (n1.r - 0.5) * 0.8 + (n2.r - 0.5) * 0.6 + (n3.b - 0.5) * 0.35;
  // Maintained grass changes subtly in density and water content. Greens
  // should be particularly even, with fine leaf detail instead of patches.
  float turfTone = (n1.r - 0.5) * 0.55 + (n2.r - 0.5) * 0.22;
  float greenTone = (n1.r - 0.5) * 0.32 + (n2.r - 0.5) * 0.14;

  vec3 rough = mix(lin(65., 84., 39.), lin(93., 106., 52.), clamp(0.48 + turfTone * 0.65, 0.0, 1.0));
  rough *= 0.90 + 0.20 * n3.r;
  rough = mix(rough, lin(125., 119., 72.), smoothstep(0.65, 0.85, n2.a * 0.6 + n1.g * 0.4) * 0.22);
  // Links and native fescue fairways have no artificial mowing bands. Keep
  // the traditional alternating nap only on ordinary maintained parkland.
  float striped = (1.0 - links) * (1.0 - fescue * (1.0 - park())) * (1.0 - 0.75 * hill) * (1.0 - smoothstep(0.13, 0.24, worn));  // only courses above four stars are striped
  float stripe = smoothstep(-0.12, 0.12, sin(p.x * 3.14159 / 2.6));
  // Mowers lay the grass over, one way then the other, so a stripe is mostly a difference in how it catches the light.
  float weave = sin(dot(p, vec2(0.819, 0.574)) * 3.14159 / 2.6);
  vec3 fairway = mix(lin(68., 90., 42.), lin(88., 109., 53.), 0.12 * mix(0.5, stripe, striped) + 0.4 + turfTone * 0.65);
  // Fescue on sand is thinner, drier and mown any way that suits, so stripes hardly show.
  fairway = mix(fairway, mix(lin(92., 103., 52.), lin(133., 130., 76.), clamp(0.5 + turfTone * 0.65, 0.0, 1.0)), links * 0.62);
  float cutA = smoothstep(-0.2, 0.2, sin((p.x * 0.8 + p.y * 0.6) * 3.14159 / 0.62));
  float cutB = smoothstep(-0.2, 0.2, sin((p.x * 0.6 - p.y * 0.8) * 3.14159 / 0.62));
  vec3 green = mix(lin(82., 107., 56.), lin(99., 123., 68.), 0.47 + (0.065 * (cutA - 0.5) + 0.025 * (cutB - 0.5)) * striped + greenTone);
  vec3 collar = lin(69., 91., 43.) * (1.0 + turfTone * 0.14);
  vec3 teeC = mix(lin(72., 95., 45.), lin(90., 113., 57.), 0.46 + 0.12 * (cutA - 0.5) * striped + turfTone * 0.40);

  // On the Oregon dunes tees, fairways and greens are all one dry fescue, olive going to gold, and the rough about them is tawny.
  float dune = links * fescue, parch = clamp(0.5 + turfTone * 0.85, 0.0, 1.0);
  if (dune > 0.0) {
    fairway = mix(fairway, mix(lin(104., 110., 48.), lin(150., 140., 74.), parch), 0.72 * dune);
    green = mix(green, mix(lin(112., 121., 57.), lin(130., 133., 67.), 0.5 + greenTone), 0.68 * dune); collar = mix(collar, fairway, 0.75 * dune); teeC = mix(teeC, fairway, 0.75 * dune);
    rough = mix(rough, mix(lin(106., 108., 52.), lin(160., 140., 86.), clamp(0.5 + turfTone * 0.80, 0.0, 1.0)), 0.72 * dune) * mix(1.0, 0.94 + 0.12 * n3.r, dune);
  }

  // One line of sprinklers down the middle: green there, and drier toward the sand on either side.
  fairway = mix(fairway, mix(lin(110., 114., 58.), lin(148., 138., 84.), n3.g), hill * (0.05 + 0.50 * smoothstep(7.0, 0.0, a.g + (n2.b - 0.5) * 10.0) * smoothstep(3.0, 9.0, -a.r)));
  collar = mix(collar, fairway, 0.6 * hill); teeC = mix(teeC, fairway, 0.55 * hill);
  fairway = mix(fairway, rough, 0.6 * soft); collar = mix(collar, fairway, 0.7 * worn); teeC = mix(teeC, fairway, 0.7 * worn);
  t.short_ = max(max(fair, fringe), t.tee);
  t.path *= 1.0 - max(max(t.short_ * (1.0 - t.tarmac * uLinks), t.green), t.sand); t.waste *= 1.0 - max(max(t.short_, t.green), t.path);
  t.dry *= (1.0 - max(t.short_, t.green)) * (1.0 - t.waste) * (1.0 - t.path);
  vec3 c = mix(rough, lin(176., 158., 112.) * (0.85 + 0.4 * n2.b), t.dry);
  c = mix(c, fairway, fair);
  c = mix(c, collar, fringe);
  c = mix(c, teeC, t.tee);
  c = mix(c, green, t.green);
  t.duff *= 1.0 - max(t.short_, t.green);
  t.bald = 0.0;
  if (worn > 0.0) { c = wornTurf(c, t, worn, (g.g - 0.5) * 6.0, n1, n2, n3, wide, near); t.bald *= (1.0 - t.sand) * (1.0 - t.path); }
  t.weed = 0.0; if (uPoor > 0.5) { c = ailing(c, t, blightSeen(p, turfFoot) * max(t.short_, t.green) * (1.0 - t.sand) * (1.0 - t.path), n2, n3); }
  vec3 dirt = mix(lin(176., 150., 118.), lin(203., 178., 144.), clamp(0.5 + macro * 1.3, 0.0, 1.0));
  dirt = mix(dirt, mix(lin(112., 90., 66.), lin(160., 134., 102.), clamp(0.5 + macro * 1.5, 0.0, 1.0)), min(uForest, 1.0));
  // Pale quartz sand under fallen wiregrass and stray needles, and the needles lie over it beneath the pines.
  if (hill > 0.5) { dirt = mix(mix(lin(160., 134., 100.), lin(200., 176., 138.), n2.r), mix(lin(120., 90., 56.), lin(158., 126., 82.), n3.a), 0.80 * smoothstep(0.36, 0.60, n2.a * 0.5 + n3.g * 0.35 + n1.b * 0.15)); dirt = mix(dirt, mix(lin(92., 94., 50.), lin(134., 128., 74.), n3.r), 0.6 * smoothstep(0.52, 0.66, n2.b * 0.6 + n3.a * 0.4)); t.waste *= 1.0 - 0.8 * t.duff; }
  c = mix(c, mix(dirt, mix(lin(206., 190., 154.), lin(222., 208., 176.), n2.r), uLinks), t.waste);
  if (uShore > 0.5) {
    // Pale granite sand, and tawny rock mottled with darker seams.
    vec3 stone = mix(lin(70., 62., 50.), lin(122., 108., 86.), smoothstep(0.3, 0.72, n2.g * 0.55 + n3.b * 0.45)) * (0.82 + 0.36 * n1.r);
    stone = mix(stone, lin(120., 116., 68.), smoothstep(0.62, 0.8, n2.b) * 0.45);
    stone = mix(stone, vec3(dot(stone, vec3(0.3, 0.6, 0.1))) * vec3(0.42, 0.45, 0.48), uBasalt * 0.9);
    c = mix(c, mix(mix(lin(146., 135., 114.), lin(176., 164., 140.), n2.r), stone, smoothstep(0.2, 0.52, t.rock + (n3.r - 0.5) * 0.4)), t.waste);
  }
  // Paths are concrete, except the tracks of sand and earth that run through fescue.
  c = mix(c, mix(mix(mix(mix(lin(168., 158., 142.), lin(178., 156., 116.), uFescue * (1.0 - park())), lin(104., 101., 98.), uBasalt), lin(136., 127., 108.), uRevet) * (0.94 + 0.12 * n3.r), lin(92., 91., 92.) * (0.92 + 0.16 * n3.r), t.tarmac), t.path);
  // Old paths are stained and cracked.
  if (worn > 0.0) c *= 1.0 - t.path * worn * (0.25 * smoothstep(0.42, 0.65, n2.g) + 0.30 * (1.0 - smoothstep(0.0, 0.010, abs(n2.a - 0.5))));
  t.duff *= 1.0 - max(t.path, t.waste * 0.6);
  t.nap = vec2(0.0, 1.0) * (stripe * 2.0 - 1.0) * 0.8 + vec2(0.574, -0.819) * smoothstep(-0.15, 0.15, weave) * 0.45;
  t.nap = mix(t.nap * fair * striped, vec2(-0.6, 0.8) * (cutA * 2.0 - 1.0) * 0.75, t.tee);
  t.nap = mix(t.nap, vec2(-0.6, 0.8) * (cutA * 2.0 - 1.0) * 0.18 + vec2(0.8, 0.6) * (cutB * 2.0 - 1.0) * 0.07, t.green) * (1.0 - t.sand);
  t.nap *= striped;
  // Where the coast is part of a mixed course, that channel is rock on bare ground and long grass everywhere else.
  float deep = g.a * PRAIRIE_TALL * (1.0 - uShore * (1.0 - mixed * (1.0 - smoothstep(0.02, 0.12, g.r)))); t.prairie = smoothstep(0.1, 0.32, deep + wob * 0.22) * step(0.004, deep);
  if (t.prairie > 0.0) c = mix(c, prairieColor(deep, n1, n2, n3), t.prairie);
  float living = (1.0 - t.waste) * (1.0 - t.path) * (1.0 - t.sand), mown = max(t.short_, t.green);
  c *= mix(vec3(1.0), mix(uTintRough.rgb, uTintMown, mown), living * (1.0 - lawn));
  // Heather is dark stems under a haze of bloom, in clumps with ragged edges.
  if (uTintRough.a > 0.0) c = mix(c, mix(mix(lin(58., 56., 40.), lin(84., 74., 58.), n3.a), lin(126., 92., 114.), smoothstep(0.42, 0.66, n3.g)), living * (1.0 - mown) * 0.88 * smoothstep(0.42, 0.52, n2.a * 0.45 + n1.b * 0.3 + n3.r * 0.25));
  t.color = c;
  return t;
}
/** Brightness of mown grass seen along toEye: pale where the blades lean away from the viewer and show their backs, dark where they point at them. */
float napLight(vec2 nap, vec3 toEye) { float low = 1.0 - toEye.y; return 1.0 - dot(nap, normalize(toEye.xz + 1e-4)) * (0.10 + 0.20 * low * low); }`;

/** Common colour of exposed marine sand, shared by fine terrain and the
 * distant horizon. The low, damp bands follow height over the actual tide,
 * with meandering alongshore patches of wet sand and darker sediment.
 * This changes only the drawn material, never the course's lies. */
export const BEACH_GLSL = /* glsl */`
uniform float uOcean, uSeaTime;
uniform vec2 uCoastAxis;
vec2 beachCoords(vec2 p) { return vec2(dot(p, uCoastAxis), dot(p, vec2(-uCoastAxis.y, uCoastAxis.x))); }
float beachWet(vec2 p, float y) {
  vec2 q = beachCoords(p);
  vec4 damp = texture2D(uNoise, mat2(0.985, 0.172, -0.172, 0.985) * q / vec2(16.3, 103.7) + vec2(0.13, 0.49));
  float bank = y + (damp.r - 0.5) * 1.25 + (damp.a - 0.5) * 0.48;
  return 1.0 - smoothstep(0.3, 2.85, bank);
}
vec3 beachColor(vec2 p, float y) {
  vec2 q = beachCoords(p);
  vec4 stain = texture2D(uNoise, mat2(0.98, 0.20, -0.20, 0.98) * q / vec2(43.7, 193.1) + vec2(0.31, 0.72));
  vec4 runnel = texture2D(uNoise, (q + (stain.gr - 0.5) * vec2(28.0, 74.0)) / vec2(7.37, 37.3));
  float tone = smoothstep(0.20, 0.81, stain.r * 0.56 + runnel.g * 0.44);
  // Wind-dried sand is pale stone and warm quartz, waterlogged sand is
  // darker slate-brown. Runnels leave dispersed silty deposits, not stripes.
  vec3 dry = mix(lin(166., 155., 136.), lin(201., 189., 164.), tone);
  vec3 damp = mix(lin(94., 100., 97.), lin(145., 137., 120.), tone);
  float wet = beachWet(p, y);
  float silt = smoothstep(0.61, 0.77, runnel.b * 0.67 + stain.b * 0.33) * wet;
  vec3 c = mix(dry, damp, wet);
  c *= (0.86 + 0.30 * runnel.r) * (1.0 - silt * 0.30);
  return c;
}
vec3 coastalColor(vec2 p, float y, vec3 ordinary) {
  if (uOcean < 0.5) return ordinary;
  return beachColor(p, y);
}
`;

/** How slowly fairway turns to rough on a course with soft edges: the blend and its ragged line then cover about two metres either way. */
const SOFT_EDGE = 0.09;

export interface GroundUniforms { [name: string]: IUniform }

/** Uploads the course's distance fields and heights for shaders to read. */
/** `open` adds a third layer of cover: how much of the sky the trees hide from each spot. */
export function groundUniforms(course: Course, sun: Vector3, open = false): GroundUniforms {
  const h = course.heights, n = h.nx * h.nz;
  const f = course.fields, map = (data: Uint16Array<ArrayBuffer>, type: typeof HalfFloatType): DataTexture => {
    const t = new DataTexture(data, h.nx, h.nz, RGBAFormat, type);
    t.minFilter = t.magFilter = LinearFilter; t.wrapS = t.wrapT = ClampToEdgeWrapping; t.needsUpdate = true;
    return t;
  };
  const shapes = new Uint16Array(n * 4);
  // Both renderers blend the mown edge over a fixed step in this distance, so a gentler slope there spreads the same step over some metres.
  const mown = course.data.look?.softEdge ? SOFT_EDGE : 1;
  [f.green, f.fairway, f.sand, f.water].forEach((g, c) => { const k = c === 1 ? mown : 1; for (let i = 0; i < n; i++) shapes[i * 4 + c] = DataUtils.toHalfFloat(g.get(i) * k); });
  // Tee distance to four metres either side, dry grass, needles, and tree shade for ground too far off for the shadow map.
  const cover = new Uint8Array(n * (open ? 12 : 8)), shade = distantShade(course, sun), lawn = course.lawn && lawnMap(course);
  for (let i = 0; i < n; i++) {
    cover[i * 4] = Math.max(0, Math.min(255, (f.tee.get(i) / 8 + 0.5) * 255)); cover[i * 4 + 1] = f.dry.get(i) * 255; cover[i * 4 + 2] = lawn ? lawn[i] : f.duff.get(i) * 255; cover[i * 4 + 3] = shade[i];
    const k = (n + i) * 4; cover[k] = f.waste.get(i) * 255; cover[k + 1] = Math.max(0, Math.min(255, (f.path.get(i) / 6 + 0.5) * 255)); cover[k + 2] = f.tarmac.get(i) * 255; if (course.prairie) cover[k + 3] = Math.min(255, (course.prairie.get(i) / TALL) * 255);
  }
  if (course.data.look?.clay) { const clay = stained(course); for (let i = 0; i < n; i++) if (f.sand.get(i) > -0.8) cover[i * 4 + 1] = clay[i]; }
  if (course.rock) for (let i = 0; i < n; i++) if (!course.lawn || !course.prairie || f.waste.get(i) > 0.02) cover[(n + i) * 4 + 3] = Math.min(255, course.rock.get(i) * 255);
  if (open) { const roof = canopy(course); for (let i = 0; i < n; i++) cover[(2 * n + i) * 4] = roof[i]; }
  const layers = new DataArrayTexture(cover, h.nx, h.nz, open ? 3 : 2); layers.minFilter = layers.magFilter = LinearFilter; layers.needsUpdate = true;
  const half = new Uint16Array(n);
  for (let i = 0; i < n; i++) half[i] = DataUtils.toHalfFloat(h.data[i]);
  const heightMap = new DataTexture(half, h.nx, h.nz, RedFormat, HalfFloatType);
  heightMap.minFilter = heightMap.magFilter = LinearFilter; heightMap.needsUpdate = true;
  const sx = 1 / (h.nx * h.cell), sz = 1 / (h.nz * h.cell);
  const coast = course.data.look?.surf, coastAxis = coast ? new Vector2(coast[3] - coast[1], coast[0] - coast[2]).normalize() : new Vector2(1, 0);
  if (coastAxis.lengthSq() < 0.5) coastAxis.set(1, 0);
  return {
    uFieldA: { value: map(shapes, HalfFloatType) },
    uFieldB: { value: layers },
    uHeight: { value: heightMap },
    uNoise: { value: noiseTexture() },
    uArea: { value: new Vector4(h.minX - h.cell / 2, h.minZ - h.cell / 2, sx, sz) },
    uPin: { value: new Vector2(course.pin.x, course.pin.z) },
    uTintMown: { value: new Vector3(...(course.data.look?.tint?.mown ?? [1, 1, 1])) },
    uTintRough: { value: new Vector4(...(course.data.look?.tint?.rough ?? [1, 1, 1]), course.data.look?.heather ? 1 : 0) },
    uBasalt: { value: course.data.look?.basalt ? 1 : 0 }, uClay: { value: new Vector4(...(course.data.look?.clay ?? [1, 1, 1]), course.data.look?.clay ? 1 : 0) }, uWorn: { value: wornBy(course.data.look?.stars) }, uPoor: { value: 0 },
    uPlain: { value: 0 }, uLinks: { value: course.links ? 1 : 0 }, uForest: { value: course.data.look?.plants === 'wiregrass' ? 2 : course.data.look?.plants === 'bluestem' ? 1.25 : course.data.look?.forest ? 1 : course.data.look?.pinon ? 0.7 : course.lawn ? MIXED : 0 }, uRevet: { value: course.data.look?.revetted ? 1 : 0 }, uFescue: { value: course.data.look?.fescue ? 1 : 0 }, uShore: { value: course.shore ? 1 : 0 }, uTide: { value: course.data.sea ?? -1e3 },
    uOcean: { value: course.data.sea === undefined ? 0 : 1 }, uCoastAxis: { value: coastAxis }, uSeaTime: { value: 0 },
    uGust: { value: new Vector4(0, 0, 0, 100) }, uWind: { value: new Vector4(1, 0, 0, 0) },
  };
}

/** How orange the sand of each bunker is, 0 to 255: by the bunker, and deeper where its face is steep and bares the clay. */
function stained(course: Course): Uint8Array {
  const h = course.heights, { nx, nz, cell, minX, minZ } = h, out = new Uint8Array(nx * nz), z = h.data, sand = course.fields.sand;
  for (const { outline, clay } of course.data.bunkers) if (clay) {
    let top = Infinity, foot = -Infinity; for (const p of outline) { top = Math.min(top, p[1]); foot = Math.max(foot, p[1]); }
    for (let j = Math.max(1, Math.floor((top - minZ) / cell) - 1), end = Math.min(nz - 2, Math.ceil((foot - minZ) / cell) + 1); j <= end; j++) {
      // The row's crossings, a cell to spare on either side so that the edge is as orange as the rest.
      const at = Math.max(top + 1e-3, Math.min(foot - 1e-3, minZ + j * cell)), cross: number[] = [];
      for (let i = 0, k = outline.length - 1; i < outline.length; k = i++) { const [ax, az] = outline[k], [bx, bz] = outline[i]; if (az > at !== bz > at) cross.push(ax + ((at - az) / (bz - az)) * (bx - ax)); }
      cross.sort((a, b) => a - b);
      for (let c = 0; c + 1 < cross.length; c += 2) for (let i = Math.max(1, Math.floor((cross[c] - minX) / cell) - 1), last = Math.min(nx - 2, Math.ceil((cross[c + 1] - minX) / cell) + 1); i <= last; i++) {
        const o = j * nx + i; if (sand.get(o) < -2 * cell) continue;
        const steep = Math.hypot(z[o + 1] - z[o - 1], z[o + nx] - z[o - nx]) / (2 * cell); out[o] = Math.max(out[o], Math.min(255, 255 * clay * (0.55 + 0.9 * Math.min(1, Math.max(0, steep - 0.15) / 0.5))));
      }
    }
  }
  return out;
}

/** The trace of forest by which the ground shaders know a links that has ordinary turf on some of its holes. */
export const MIXED = 0.004;
/** How far the turf of each cell is ordinary and not a links, 0 to 255, running from one to the other over some strides. */
function lawnMap(course: Course): Uint8Array {
  const h = course.heights, out = new Uint8Array(h.nx * h.nz);
  for (let iz = 0, i = 0; iz < h.nz; iz++) for (let ix = 0; ix < h.nx; ix++, i++) out[i] = 255 * smoothstep(-6, 6, course.lawn!.bilinear(h.minX + ix * h.cell, h.minZ + iz * h.cell));
  return out;
}

/** Soft shadows of every tree crown laid along the ground, 255 where the sun is hidden. */
function distantShade(course: Course, sun: Vector3): Uint8Array {
  const h = course.heights, out = new Uint8Array(h.nx * h.nz), flat = Math.hypot(sun.x, sun.z), cot = flat / sun.y, ax = -sun.x / flat, az = -sun.z / flat;
  for (const t of course.trees) {
    const s = TREE_SPECS[t.variant], r = s.canopyRadius * t.scale * t.spread, low = s.canopyBottom * t.scale, high = s.height * t.scale;
    const at = ((low + high) / 2) * cot, long = Math.hypot(r, ((high - low) / 2) * cot), off = (s.lean ?? 0) * t.scale * t.spread, cx = t.x + Math.cos(t.rotation) * off + ax * at, cz = t.z - Math.sin(t.rotation) * off + az * at, reach = long * 1.15;
    const x0 = Math.max(0, Math.floor((cx - reach - h.minX) / h.cell)), x1 = Math.min(h.nx - 1, Math.ceil((cx + reach - h.minX) / h.cell));
    const z0 = Math.max(0, Math.floor((cz - reach - h.minZ) / h.cell)), z1 = Math.min(h.nz - 1, Math.ceil((cz + reach - h.minZ) / h.cell));
    for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) {
      const dx = h.minX + ix * h.cell - cx, dz = h.minZ + iz * h.cell - cz, q = Math.hypot((dx * ax + dz * az) / long, (dx * az - dz * ax) / r), i = iz * h.nx + ix;
      const dark = 225 * smoothstep(1.12, 0.62, q); if (dark > out[i]) out[i] = dark;
    }
  }
  return out;
}

/** How much of the sky trees and bushes hide from each spot on the ground, 0 to 255. Low, wide crowns hide the most, and a wood hides nearly all. */
export function canopy(course: Course): Uint8Array {
  const h = course.heights, out = new Uint8Array(h.nx * h.nz);
  const over = (cx: number, cz: number, most: number, reach: number): void => {
    const x0 = Math.max(0, Math.ceil((cx - reach - h.minX) / h.cell)), x1 = Math.min(h.nx - 1, Math.floor((cx + reach - h.minX) / h.cell));
    const z0 = Math.max(0, Math.ceil((cz - reach - h.minZ) / h.cell)), z1 = Math.min(h.nz - 1, Math.floor((cz + reach - h.minZ) / h.cell));
    for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) {
      const q = ((h.minX + ix * h.cell - cx) ** 2 + (h.minZ + iz * h.cell - cz) ** 2) / (reach * reach), i = iz * h.nx + ix; if (q < 1) out[i] += (255 - out[i]) * most * (1 - q) ** 2;
    }
  };
  for (const t of course.trees) {
    const s = TREE_SPECS[t.variant], r = s.canopyRadius * t.scale * t.spread, low = s.canopyBottom * t.scale * 0.7, off = (s.lean ?? 0) * t.scale * t.spread;
    over(t.x + Math.cos(t.rotation) * off, t.z - Math.sin(t.rotation) * off, (0.72 * r * r) / (r * r + low * low), (r + low * 0.6) * 1.7);
  }
  // Bushes reach the ground, and what lies round their foot is in the shade of them.
  for (const [x, z, r] of course.data.shrubs ?? []) over(x, z, 0.85, Math.max(1.5 * h.cell, r * 2.3));
  return out;
}

/** Four independent channels of tileable fractal noise. */
function noiseTexture(size = 256): DataTexture {
  const out = new Uint8Array(size * size * 4);
  let seed = 9;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  for (let c = 0; c < 4; c++) {
    const acc = new Float32Array(size * size);
    for (let cells = 4, amp = 1; cells <= 128; cells *= 2, amp *= 0.56) {
      const lattice = Float32Array.from({ length: cells * cells }, random), k = cells / size;
      for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
        const gx = x * k, gy = y * k, ix = gx | 0, iy = gy | 0, fx = gx - ix, fy = gy - iy;
        const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), jx = (ix + 1) % cells, jy = (iy + 1) % cells;
        const a = lattice[iy * cells + ix], b = lattice[iy * cells + jx], p = lattice[jy * cells + ix], q = lattice[jy * cells + jx];
        acc[i] += amp * (a + (b - a) * u + (p - a + (a - b - p + q) * u) * v);
      }
    }
    let lo = Infinity, hi = -Infinity;
    for (const v of acc) { if (v < lo) lo = v; if (v > hi) hi = v; }
    for (let i = 0; i < acc.length; i++) out[i * 4 + c] = ((acc[i] - lo) / (hi - lo)) * 255;
  }
  const t = new DataTexture(out, size, size, RGBAFormat, UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.colorSpace = NoColorSpace; t.needsUpdate = true;
  return t;
}

export function terrainMaterial(assets: Assets, uniforms: GroundUniforms, lean = false): MeshStandardMaterial {
  const sand = new Color(assets.course.data.look?.sand ?? '#c4ae8a');
  const m = new MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: 1 });
  if (lean) m.defines = { ...m.defines, LEAN: '' };
  const t = assets.tex;
  const own: Record<string, { value: Texture | number | Color }> = {
    uMown: { value: t.mown }, uMownN: { value: t.mownNormal }, uRough: { value: t.rough }, uRoughN: { value: t.roughNormal }, uSand: { value: t.sand }, uSandN: { value: t.sandNormal }, uEarth: { value: t.earth }, uSandColor: { value: sand },
  };
  const grid = uniforms.uGrid ?? (uniforms.uGrid = { value: 0 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms, own, { uGrid: grid });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGround;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vGround;
uniform sampler2D uMown, uMownN, uRough, uRoughN, uSand, uSandN, uEarth;
uniform vec3 uSandColor;
uniform vec2 uPin; uniform float uGrid, uPlain, uTide;
vec2 gX, gY; float gMip;
#ifdef LEAN
// On a phone each spot reads only the textures it shows, once each. The mip level leans toward the sharp side of the
// stretched pixel, which looks close to the eight reads a graphics card would otherwise take along the ground.
#define WHEN(shown) (shown)
vec4 read(sampler2D map, vec2 p, float size) { return textureLod(map, p / size, gMip + log2(float(textureSize(map, 0).x) / size)); }
#else
#define WHEN(shown) true
vec4 read(sampler2D map, vec2 p, float size) { return texture2D(map, p / size); }
#endif
vec4 readTurned(sampler2D map, vec2 p, float size) { return read(map, mat2(0.8, 0.6, -0.6, 0.8) * p, size); }
${GROUND_GLSL}
${BEACH_GLSL}
${MARKS_GLSL}
vec3 gNormal; float gRough;`)
      .replace('#include <map_fragment>', /* glsl */`
vec2 p = vGround.xz;
if (distance(p, uPin) < 0.054) discard;
turfFoot = 0.5 * max(length(dFdx(p)), length(dFdy(p)));
Turf turf = turfAt(p);
float dist = length(vViewPosition);
float mid = smoothstep(6.0, 30.0, dist), far = smoothstep(30.0, 110.0, dist);
gX = dFdx(p); gY = dFdy(p); float wideAt = max(max(length(gX), length(gY)), 1e-6), thinAt = max(abs(gX.x * gY.y - gX.y * gY.x) / wideAt, wideAt / 8.0); gMip = mix(log2(wideAt), log2(thinAt), 0.4);
vec4 fa = texture2D(uFieldA, fieldUv(p)); vec2 fall = vec2(dFdx(fa.b), dFdy(fa.b));
// The upright face of a revetted bunker is stacked turf, not sand.
float wall = uRevet * smoothstep(-0.3, -0.05, fa.b) * smoothstep(1.35, 0.95, fa.b) * smoothstep(0.9, 0.74, (normalize(vNormal) * mat3(viewMatrix)).y);
turf.sand *= 1.0 - wall;
mat2 turn = mat2(0.8, 0.6, -0.6, 0.8);
float trim = max(turf.short_, turf.green), bare = max(turf.waste, turf.path), loose = max(turf.sand, turf.waste);
// The reflection in a pond is small and rippled, so it goes without the fine detail.
bool fine = uPlain < 0.5;
vec4 mk = fine ? marksAt(p) : vec4(0.0); bool marked = WHEN(dot(abs(mk), vec4(1.0)) > 0.0);
// Bare earth and sand keep their irregular coordinates. Grass gets two
// undistorted samples at comparable, real blade scales; their independent
// rotations, periods and slowly changing blend conceal tiling without stretch.
vec4 t2 = texture2D(uNoise, mat2(0.39, 0.92, -0.92, 0.39) * p / 6.43 + vec2(0.19, 0.57));
vec2 texP = p + (t2.rg - 0.5) * 2.8, texP2 = p + (t2.ba - 0.5) * 5.4;
vec4 t1 = texture2D(uNoise, turn * p / 1.31 + vec2(0.48, 0.17)), t3 = vec4(0.5);
vec2 grassP = p + vec2(0.17, -0.29), grassQ = turn * p + vec2(3.63, 1.19);
vec3 grain = vec3(1.0);
if (fine && WHEN(turf.sand < 1.0)) {
  vec3 long_ = vec3(0.0), mown = vec3(0.0);
  if (WHEN(trim < 1.0)) long_ = mix(read(uRough, grassP, 1.6).rgb, read(uRough, grassQ, 1.37).rgb, 0.36 + 0.22 * t2.a);
  if (WHEN(trim > 0.0)) mown = mix(read(uMown, grassP, 0.8).rgb, read(uMown, grassQ, 0.67).rgb, 0.36 + 0.22 * t2.b);
  grain = mix(vec3(1.0), mix(long_, mown, trim) * 2.0, mix(0.92, 0.86, turf.green));
}
// Past the distance where single blades can be seen, what is left is tufts and thin patches.
if (fine && WHEN(far < 1.0)) t3 = read(uNoise, grassQ, 0.43);
float tuft = (t3.r - 0.5) * 0.25 * (1.0 - far) + (t1.g - 0.5) * 0.22 + (t2.b - 0.5) * 0.18;
grain *= 1.0 + tuft * mix(mix(0.60, 0.28, trim), 0.14, turf.green);
  // Tight stipple from leaf tips is visible at putting distance, but not
  // broad bands. It fades once the blades occupy less than a screen pixel.
  grain *= 1.0 + (t3.g - 0.5) * mix(0.16, 0.12, turf.green) * (1.0 - far);
grain = mix(grain, vec3(1.0), bare);
// Close up, light catches the tips of mown grass and leaves the gaps between them dark.
grain = mix(grain, pow(max(grain, 0.0), vec3(1.7)), trim * (1.0 - mid) * mix(0.32, 0.10, turf.green));
vec3 c = turf.color * mix(vec3(1.0), grain, mix(1.0, 0.75, far));
c *= napLight(turf.nap, normalize(cameraPosition - vGround));
// A leaf canopy isn't a painted green plane. Overlapping narrow patches of
// blades respond differently from denser, shaded tufts. The elongated
// component is subtle where turf is mown and noisier in ordinary rough.
float leaves = (1.0 - max(bare, turf.sand)) * (1.0 - turf.duff);
float grassShade = 0.5;
if (fine && WHEN(leaves > 0.02)) {
  vec2 alongMow = turn * p;
  vec4 canopy = texture2D(uNoise, alongMow / vec2(5.8, 17.5));
  float overlap = smoothstep(0.25, 0.75, canopy.r * 0.52 + t2.b * 0.28 + t1.g * 0.20);
  float tips = smoothstep(0.3, 0.7, t3.g * 0.58 + t1.r * 0.42);
  grassShade = mix(overlap, tips, (1.0 - mid) * 0.33);
  vec3 canopyTone = mix(vec3(0.94, 0.96, 0.94), vec3(1.06, 1.04, 1.02), grassShade);
  c *= mix(vec3(1.0), canopyTone, leaves * mix(mix(0.65, 0.25, trim), 0.10, turf.green));
}
c = mix(c, c * vec3(1.28, 1.06, 0.82), smoothstep(0.1, 0.5, (t2.r - 0.5) + (t1.a - 0.5) * 0.6) * mix(0.25, 0.04, trim) * (1.0 - turf.green) * (1.0 - bare));
if (WHEN(turf.prairie > 0.0)) {
  // Thatch in the shade between the tufts close by. Where tufts are no longer drawn, the canopy itself, rippling with the gusts.
  float open = smoothstep(8.0, uGust.w * 0.75, dist), gust = read(uNoise, p - uGust.xy, 47.0).r;
  c *= mix(1.0, mix(0.4, 1.0 + (t2.g - 0.5) * 0.9 + (t1.r - 0.5) * 0.5 + (gust - 0.5) * 0.9 * uWind.z, open), turf.prairie);
}
vec4 earth = vec4(0.5);
if (WHEN(bare + turf.duff + mk.g > 0.0)) earth = read(uEarth, texP, 1.7);
// Desert floor: gravel over sand, with darker crust in the hollows.
if (WHEN(turf.waste > 0.0)) c = mix(c, c * mix(earth.b, readTurned(uEarth, texP2, 6.37).b, 0.20 + t2.a * 0.50) * 2.0 * (0.86 + 0.28 * t2.g), turf.waste);
c = mix(c, c * (0.9 + 0.2 * mix(earth.b, 0.5, far)), turf.path);
if (WHEN(turf.dry > 0.0)) c = mix(c, c * read(uEarth, grassQ, 3.13).g * 2.0, turf.dry * 0.8);
vec3 duffC = lin(134., 100., 66.) * earth.r * 2.0;
c = mix(c, duffC, turf.duff * 0.8);
if (WHEN(turf.rock * turf.waste > 0.02)) {
  // Cliffs stand upright, so their beds and cracks are read down the face, not from above.
  vec3 face = read(uNoise, vec2((p.x + p.y) * 0.7, vGround.y * 3.2), 11.0).rgb;
  float upright = 1.0 - smoothstep(0.68, 0.94, (normalize(vNormal) * mat3(viewMatrix)).y), bed = sin(vGround.y * 4.2 + face.r * 7.0);
  vec3 cliff = mix(lin(50., 42., 34.), lin(126., 110., 88.), smoothstep(0.25, 0.75, face.g)) * (0.86 + 0.14 * bed) * mix(0.55, 1.1, smoothstep(0.3, 0.5, face.b));
  c = mix(c, cliff, upright * turf.rock * turf.waste);
}
// Marine sand is distinct from a bunker and from high dune blowouts.
// Its wet edge follows the surveyed tide height; no gameplay field changes.
float relativeSea = vGround.y - uTide;
float marineSand = uOcean * turf.waste * (1.0 - turf.sand) * (1.0 - turf.rock);
float coastSand = marineSand * (1.0 - smoothstep(4.5, 9.5, relativeSea));
float coastWet = 0.0, coastalRipple = 0.0, coastalBump = 0.0;
if (marineSand > 0.02) {
  vec2 q = beachCoords(p);
  vec4 eddy = texture2D(uNoise, q / vec2(3.2, 16.0) + vec2(0.21, 0.73));
  float wet = beachWet(p, relativeSea);
  float pulse = 0.5 + 0.5 * sin(uSeaTime * 0.85 + eddy.g * 6.2831853);
  // The wave's thin fan ends in an irregular lacy edge on wet sand; it does
  // not move the collidable tide plane or paint inland ponds.
  float toe = relativeSea - (0.09 + 0.41 * pulse + (eddy.r - 0.5) * 0.23);
  float sheet = (1.0 - smoothstep(-0.08, 0.30, toe)) * smoothstep(-0.30, 0.0, relativeSea);
  float foam = (1.0 - smoothstep(0.012, 0.075, abs(toe))) * sheet * smoothstep(0.35, 0.77, eddy.b);
  foam += sheet * smoothstep(0.64, 0.79, eddy.a * 0.67 + t1.g * 0.33) * 0.38;
  vec3 beach = beachColor(p, relativeSea);
  // Displaced little sand ripples are readable near the player and naturally
  // average away at distance. Dry quartz is gritty, wet sand is compact.
  float phase = q.x / 0.48 + q.y / 8.5 + eddy.r * 1.2 + t1.g * 0.33;
  float resolve = 1.0 - smoothstep(0.11, 0.8, fwidth(phase));
  coastalRipple = sin(phase * 6.2831853);
  coastalBump = resolve * (0.07 + 0.10 * wet) * marineSand;
  float sediment = 1.0 + coastalRipple * resolve * (0.06 + 0.08 * wet);
  float granules = 0.78 + 0.44 * readTurned(uSand, texP2, 1.7).r;
  beach *= sediment * mix(granules, 1.0, smoothstep(12.0, 65.0, dist)) * (1.0 - 0.2 * sheet);
  beach = mix(beach, lin(218., 230., 225.), clamp(foam * 0.68, 0.0, 0.68));
  c = mix(c, beach, marineSand);
  coastWet = marineSand * max(wet, sheet);
}
// The tide leaves the foot of the shore dark and wet, with weed on the rocks.
if (WHEN(vGround.y < uTide + 1.6 && turf.waste > 0.02) && coastSand < 0.98) {
  float wet = smoothstep(1.4, 0.2, vGround.y - uTide + (t1.g - 0.5) * 0.7) * turf.waste * (1.0 - coastSand);
  c = mix(c, c * mix(vec3(0.55, 0.52, 0.46), vec3(0.24, 0.23, 0.15), turf.rock * smoothstep(0.4, 0.7, t2.g)), wet);
}
float furrow = 0.0, raked = 0.0, rakeResolve = 0.0;
if (WHEN(turf.sand > 0.0)) {
vec3 sandC = uSandColor * mix(read(uSand, texP, 0.9).rgb, readTurned(uSand, texP2, 3.83).rgb, 0.24 + 0.38 * t2.g) * 2.0;
// Rake lines follow the bunker's edge.
furrow = fa.b * 118.0 + read(uNoise, p, 5.0).r * 14.0; raked = turf.sand * smoothstep(0.12, 0.5, fa.b) * smoothstep(0.35, 0.6, read(uNoise, p, 7.3).b + 0.25) * (1.0 - uWorn);
rakeResolve = 1.0 - smoothstep(0.45, 2.7, fwidth(furrow));
sandC *= 1.0 + 0.058 * sin(furrow) * (1.0 - mid) * raked * rakeResolve;
// Sand gathers in the hollows and along the heeled rake passes. Coarser
// grains, slightly compacted floor, and dry lip stay legible from across a
// fairway instead of disappearing with the microscopic grain's mip level.
vec4 streaks = texture2D(uNoise, turn * p / vec2(5.5, 13.0) + (t2.gr - 0.5) * 0.16);
float sandTone = smoothstep(0.18, 0.82, streaks.r * 0.50 + t2.g * 0.30 + t1.a * 0.20);
float packed = smoothstep(0.35, 2.3, fa.b) * smoothstep(0.31, 0.69, streaks.b * 0.6 + t2.r * 0.4);
float skim = smoothstep(0.48, 0.73, streaks.g * 0.54 + t1.b * 0.46);
sandC *= mix(vec3(0.80, 0.83, 0.83), vec3(1.12, 1.08, 1.01), sandTone) * (1.0 - 0.13 * packed);
// Sand that is seldom raked or topped up goes grey-brown, with earth washed in.
sandC *= mix(vec3(1.0), mix(vec3(0.42, 0.36, 0.28), vec3(0.78, 0.70, 0.58), sandTone), uWorn);
sandC *= 0.89 + 0.16 * read(uNoise, texP, 3.1).a + 0.08 * skim;
// Clay washes down from the faces in tongues.
sandC *= mix(vec3(1.0), uClay.rgb, uClay.a * clamp(turf.clay * (0.55 + 0.55 * t2.b + 0.45 * t1.r), 0.0, 1.0));
c = mix(c, sandC, turf.sand);
}
if (WHEN(wall > 0.0)) {
  // Sods as thick as a hand, each fringed with grass over a dark joint.
  float row = vGround.y / 0.085 + (t2.r - 0.5) * 0.7, at = fract(row), id = fract(sin(floor(row) * 12.9898) * 43758.5453), plain = smoothstep(0.02, 0.09, fwidth(row) * 0.12);
  vec3 sod = mix(lin(84., 82., 48.), lin(116., 122., 62.), 0.35 * id + 0.65 * t1.r) * mix(mix(0.42, 1.18, smoothstep(0.05, 0.5, at)), 0.88, plain);
  c = mix(c, sod, wall);
}
// Divots, craters, footprints and ruts: earth laid bare, turf pressed flat, old scars, and shade in the hollows.
if (marked) {
vec3 soil = mix(lin(66., 53., 38.), lin(104., 86., 63.), t1.g) * (0.5 + 1.0 * earth.b);
c = mix(c, mix(soil, c * 0.8, loose), clamp(mk.g, 0.0, 1.0));
c *= 1.0 - mix(0.26, 0.08, loose) * clamp(mk.b, 0.0, 1.0);
c = mix(c, mix(lin(190., 172., 134.), lin(136., 128., 76.), turf.green) * (0.8 + 0.4 * t3.r), clamp(mk.a, 0.0, 1.0) * (1.0 - loose));
c *= clamp(1.0 + mk.r * mix(0.34, 0.15, loose), 0.45, 1.06);
}
c *= 1.0 - 0.5 * smoothstep(0.32, 0.02, abs(fa.b + 0.04)) * (1.0 - turf.sand * 0.6);
// Damp, bare bank at the waterline.
if (WHEN(fa.a > -1.2 && uShore < 0.5)) {
  float bank = smoothstep(-0.75, -0.1, fa.a + (read(uNoise, p, 2.3).g - 0.5) * 0.9);
  c = mix(c, lin(96., 84., 60.) * (0.7 + readTurned(uRough, texP2, 4.73).rgb * 0.6), bank * 0.85);
}
if (uGrid > 0.0 && fa.r > -1.4) {
  vec2 w = fwidth(p);
  vec2 g = abs(fract(p - 0.5) - 0.5) / max(w, vec2(1e-4));
  float line = 1.0 - min(min(g.x, g.y) / 1.3, 1.0);
  c = mix(c, vec3(0.85, 0.95, 0.9), line * 0.17 * uGrid * smoothstep(40.0, 20.0, dist));
}
diffuseColor.rgb = c;
#ifdef ACTOR_SHADOWS
// The crew clears the greens, and the tees and paths roughly.
swept = max(turf.green * 0.86, max(turf.tee, turf.path) * 0.68); turfHere = 0.85 * (1.0 - max(max(bare, turf.sand), turf.duff));
#endif
gNormal = vec3(0.0);
// Healthy mown leaves have a soft grazing sheen. Dry rough and raked sand
// remain matte; only submerged or damp marine sand is appreciably glossy.
float leafRough = clamp(mix(0.94, 0.84, trim) + 0.045 * turf.dry + (grassShade - 0.5) * 0.045, 0.78, 0.99);
gRough = mix(mix(leafRough, 0.98, max(turf.sand, turf.waste)), 0.44, coastWet);
if (fine) {
float crumbs = max(loose, turf.duff); vec3 nt = vec3(0.5);
if (WHEN(crumbs < 1.0)) {
  vec3 a = vec3(0.0), b = vec3(0.0);
  if (WHEN(trim < 1.0)) a = read(uRoughN, grassP, 1.6).xyz;
  if (WHEN(trim > 0.0)) b = read(uMownN, grassP, 0.8).xyz;
  nt = mix(a, b, trim);
}
if (WHEN(crumbs > 0.0)) { vec3 s = read(uSandN, texP, 1.6).xyz; if (WHEN(turf.sand > 0.0)) s = mix(s, read(uSandN, texP2, 0.55).xyz * 0.55 + 0.225, turf.sand); nt = mix(nt, s, crumbs); }
nt = nt * 2.0 - 1.0;
float bump = mix(mix(0.48, 0.25, trim), 0.20, turf.green) * (1.0 - mid * 0.88);
bump = mix(bump, 0.75 * (1.0 - far), loose) * (1.0 - turf.path * 0.8);
bump = mix(bump, 0.9 * (1.0 - far * 0.6), turf.rock * turf.waste);
if (turf.rock * turf.waste > 0.02) nt.xy += (read(uNoise, p, 2.6).rg - 0.5) * 0.9 * turf.rock;
vec2 cut = marked ? marksTilt(p, mix(0.009, 0.075, smoothstep(3.5, 8.0, dist))) : vec2(0.0);
gNormal = vec3(nt.x, 0.0, nt.y) * bump - vec3(cut.x, 0.0, cut.y);
// Lumps are drawn steeper than they roll, or they would hardly show.
if (uPoor > 0.5 && trim > 0.5 && dist < 26.0) gNormal.xz -= clamp(lumpTilt(p) * 2.0, -0.4, 0.4) * trim * (1.0 - turf.sand) * smoothstep(26.0, 12.0, dist);
// The rake's teeth leave ridges across the way the sand falls from the lip.
if (raked > 0.0) {
float area = gX.x * gY.y - gX.y * gY.x;
vec2 away = abs(area) > 1e-9 ? vec2(fall.x * gY.y - fall.y * gX.y, fall.y * gX.x - fall.x * gY.x) / area : vec2(0.0);
gNormal.xz -= away / max(length(away), 1.0) * cos(furrow) * 0.27 * raked * rakeResolve * (1.0 - clamp(mk.g * 1.4 + mk.b, 0.0, 1.0)) * (1.0 - smoothstep(3.0, 22.0, dist));
}
// Only tall native grass has a coarse canopy normal. Maintained turf has
// its actual surveyed surface normal, with small blade relief above it.
vec4 h1 = read(uNoise, grassQ, 4.97), h2 = readTurned(uNoise, p, 1.9);
gNormal.xz += ((h1.rg - 0.5) * 0.16 + (h2.gb - 0.5) * 0.10) * turf.prairie * (1.0 - max(turf.sand, turf.path));
gNormal.xz += uCoastAxis * coastalRipple * coastalBump;
gNormal.xz += ((t1.rg - 0.5) * 0.095 + (t2.gb - 0.5) * 0.13) * turf.sand * (1.0 - smoothstep(30.0, 120.0, dist));
}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + (viewMatrix * vec4(gNormal, 0.0)).xyz);')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= mix(mix(0.35, 0.46, trim * leaves * (1.0 - turf.dry)), 0.78, coastWet); material.specularF90 = mix(0.3, 0.62, coastWet);')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= 1.0 - 0.45 * turf.duff;')
      .replace('#include <lights_fragment_begin>', /* glsl */`#include <lights_fragment_begin>
#if NUM_DIR_LIGHT_SHADOWS > 0
// The shadow map covers the ground nearby. Past its edge, trees cast the shade worked out in advance.
vec2 rim = abs(vDirectionalShadowCoord[0].xy - 0.5);
float past = smoothstep(0.45, 0.5, max(rim.x, rim.y));
if (past > 0.0) reflectedLight.directDiffuse *= 1.0 - textureLod(uFieldB, vec3(fieldUv(p), 0.0), 0.0).a * past;
#endif`);
  };
  return m;
}
