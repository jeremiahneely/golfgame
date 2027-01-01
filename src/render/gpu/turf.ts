import { TALL } from '../ground';
import { BLIGHT_WGSL } from '../../course/blight';
import { type Node, wgsl } from './tsl';

/** Metres across the two windows that divots, footprints and wheel tracks are drawn into. */
export const MARKS = { near: 11, far: 72 };

/**
 * What grows and lies at a spot, from the course's own maps. Written once in WGSL because the ground, the blades that stand on it and the
 * compute pass that plants them all have to agree. `flags` holds links, fescue, forest and rocky shore. A forest a little over 1 has stripes, paved paths and bluestem;
 * a mere trace of it (MIXED in ground.ts) marks a links with stretches of ordinary turf, for which the needles' channel stands.
 */
export const TURF: Node = wgsl(/* wgsl */`
struct Turf { color: vec3f, nap: vec2f, green: f32, fair: f32, trim: f32, sand: f32, dry: f32, duff: f32, tee: f32, waste: f32, path: f32, tarmac: f32, prairie: f32, rock: f32, deep: f32, bald: f32, weed: f32 };
${BLIGHT_WGSL}
fn turned(p: vec2f, c: f32, s: f32) -> vec2f { return vec2f(c * p.x - s * p.y, s * p.x + c * p.y); }
fn hash21(p: vec2f) -> f32 { var q = fract(p * vec2f(0.1031, 0.1030)); q += dot(q, q.yx + 33.33); return fract((q.x + q.y) * q.x); }
// Soft noise that never comes round again. The plain laid out in triangles: each corner takes its own piece of the picture, and the three are blended by nearness.
// Blending evens out the contrast, so it is put back.
// 'foot' is how much of the picture a pixel spans. Asking for the level outright saves the graphics card from working it out from two slopes, for the same answer.
fn freely(t: texture_2d<f32>, s: sampler, q: vec2f, foot: f32) -> vec4f {
  let level = levelOf(t, foot);
  let k = q * 1.7; let skew = vec2f(k.x + k.y * 0.57735, k.y * 1.1547); let cell = floor(skew); let f = fract(skew); let up = step(1.0, f.x + f.y); let side = 1.0 - 2.0 * up;
  let near = vec3f(side * (1.0 - f.x - f.y), select(f.x, 1.0 - f.y, up > 0.5), select(f.y, 1.0 - f.x, up > 0.5));
  let c0 = cell + up; let c1 = cell + vec2f(1.0, 0.0); let c2 = cell + vec2f(0.0, 1.0); var b = max(near, vec3f(0.0)); b = b * b; b /= max(b.x + b.y + b.z, 1e-5);
  // A corner that hardly counts is not looked up: over much of a triangle one or two carry it all.
  b = max(b - 0.03, vec3f(0.0)); b /= b.x + b.y + b.z; var sum = vec4f(0.0);
  if (b.x > 0.0) { sum += b.x * (textureSampleLevel(t, s, q + strew(c0), level) - 0.5); }
  if (b.y > 0.0) { sum += b.y * (textureSampleLevel(t, s, q + strew(c1), level) - 0.5); }
  if (b.z > 0.0) { sum += b.z * (textureSampleLevel(t, s, q + strew(c2), level) - 0.5); }
  return clamp(sum / sqrt(dot(b, b)) + 0.5, vec4f(0.0), vec4f(1.0));
}
// The same from one look instead of up to three: each pixel takes one corner, by chance and as often as it counts, and the blended frames make up the mix.
fn freelyOne(t: texture_2d<f32>, s: sampler, q: vec2f, foot: f32, dice: f32) -> vec4f {
  let k = q * 1.7; let skew = vec2f(k.x + k.y * 0.57735, k.y * 1.1547); let cell = floor(skew); let f = fract(skew); let up = step(1.0, f.x + f.y); let side = 1.0 - 2.0 * up;
  let near = vec3f(side * (1.0 - f.x - f.y), select(f.x, 1.0 - f.y, up > 0.5), select(f.y, 1.0 - f.x, up > 0.5)); var b = max(near, vec3f(0.0)); b = b * b; b /= max(b.x + b.y + b.z, 1e-5); b = max(b - 0.03, vec3f(0.0)); b /= b.x + b.y + b.z;
  let corner = select(select(cell + vec2f(0.0, 1.0), cell + vec2f(1.0, 0.0), dice < b.x + b.y), cell + up, dice < b.x);
  return clamp((textureSampleLevel(t, s, q + strew(corner), levelOf(t, foot)) - 0.5) / sqrt(dot(b, b)) + 0.5, vec4f(0.0), vec4f(1.0));
}
fn levelOf(t: texture_2d<f32>, foot: f32) -> f32 { return log2(max(foot * f32(textureDimensions(t).x), 1.0)); }
fn strew(c: vec2f) -> vec2f { return vec2f(hash21(c + 17.31), hash21(c.yx + 91.77)); }
// Three octaves whose directions and periods share no common step, so their sum never comes round again on a course.
fn noiseAt(t: texture_2d<f32>, s: sampler, p: vec2f, octave: i32) -> vec4f {
  if (octave == 0) { return freely(t, s, turned(p, 0.91, 0.41) / 163.7 + vec2f(0.17, 0.63), 0.0); }
  if (octave == 1) { return freely(t, s, turned(p, 0.62, -0.78) / 23.1 + vec2f(0.37, 0.82), 0.0); }
  return textureSampleLevel(t, s, turned(p, 0.80, 0.60) / 2.97 + vec2f(0.71, 0.23), 0.0);
}
/** Two more octaves for worn turf, at periods of their own so that bare patches never repeat. Octave 0 is the wide one. */
fn wearAt(t: texture_2d<f32>, s: sampler, p: vec2f, octave: i32, foot: f32) -> vec4f {
  if (octave == 0) { return textureSampleLevel(t, s, turned(p, 0.28, 0.96) / 37.3 + vec2f(0.55, 0.08), levelOf(t, foot / 37.3)); }
  return textureSampleLevel(t, s, turned(p, -0.52, 0.85) / 5.87 + vec2f(0.23, 0.91), levelOf(t, foot / 5.87));
}
fn parkOf(flags: vec4f) -> f32 { return step(1.1, flags.z) * step(flags.z, 1.5); }
/** Drifts of straw, rust and olive, greener where the grass is lush. */
fn prairieColor(deep: f32, n1: vec4f, n2: vec4f, n3: vec4f, flags: vec4f) -> vec3f {
  let links = flags.x; let fescue = flags.y; let dune = links * fescue;
  var c = mix(lin(104., 112., 56.), lin(172., 150., 92.), smoothstep(0.34, 0.66, n1.r * 0.35 + n2.b * 0.65));
  c = mix(c, lin(146., 98., 66.), smoothstep(0.5, 0.74, n2.r * 0.6 + n1.a * 0.4) * 0.55);
  c = mix(c, lin(84., 102., 50.), smoothstep(0.75, 1.15, deep + (n2.g - 0.5) * 0.3) * 0.65);
  c = mix(c, mix(lin(118., 120., 66.), lin(188., 170., 118.), smoothstep(0.3, 0.7, n1.r * 0.3 + n2.b * 0.7)), links * 0.8);
  c = mix(c, lin(66., 74., 38.), links * 0.8 * smoothstep(0.72, 1.0, deep));
  c = mix(c, mix(mix(lin(138., 126., 74.), lin(206., 180., 116.), smoothstep(0.3, 0.7, n1.r * 0.3 + n2.b * 0.7)), lin(166., 124., 78.), smoothstep(0.55, 0.78, n2.r * 0.6 + n1.a * 0.4) * 0.5), fescue);
  c = mix(c, c * vec3f(0.86, 0.77, 0.72), parkOf(flags));  // browner than gold
  c = mix(c, mix(lin(118., 74., 50.), lin(166., 116., 78.), smoothstep(0.3, 0.7, n2.b * 0.5 + n3.g * 0.5)), parkOf(flags) * smoothstep(0.62, 0.86, deep) * 0.85);
  c = mix(c, lin(158., 108., 72.), dune * 0.5 * smoothstep(0.46, 0.7, n1.g * 0.45 + n2.a * 0.55));
  c = mix(c, mix(lin(112., 122., 80.), lin(186., 180., 134.), smoothstep(0.3, 0.7, n1.r * 0.3 + n2.b * 0.7)), dune * smoothstep(0.36, 0.58, deep) * 0.8);
  c = mix(c, mix(lin(40., 54., 28.), lin(66., 80., 42.), n2.g), dune * smoothstep(0.82, 1.02, deep));
  return c * (0.82 + 0.36 * n3.r);
}
/** Lays thirst, weeds and foot traffic over mown and long grass, with the colour in xyz and in w where nothing grows. The path is metres in from a path's edge. */
fn wornTurf(c0: vec3f, green: f32, tee: f32, worn: f32, path: f32, m1: vec4f, m2: vec4f, n3: vec4f, wide: vec4f, near: vec4f) -> vec4f {
  // These two octaves have their contrast put back, which the thresholds here do not expect.
  let n1 = 0.5 + (m1 - 0.5) * 0.4; let n2 = 0.5 + (m2 - 0.5) * 0.55;
  // Sprinklers miss some places, so dry turf lies in broad drifts with ragged edges. Greens are watered by hand and suffer least.
  let cared = 1.0 - 0.45 * green; let drift = n1.g * 0.20 + wide.b * 0.30 + n2.b * 0.30 + near.r * 0.20; let need = 0.70 - 0.28 * worn;
  let thirst = smoothstep(need, need + 0.16, drift) * cared;
  var c = mix(c0, mix(lin(132., 126., 70.), lin(172., 154., 98.), n3.g), thirst * (0.25 + 0.55 * worn));
  // Clover and crabgrass come up darker and coarser than the grass around them.
  let weeds = smoothstep(0.62 - 0.14 * worn, 0.72 - 0.14 * worn, n2.a * 0.3 + near.b * 0.4 + n3.b * 0.3) * (1.0 - thirst) * (1.0 - 0.8 * green);
  c = mix(c, mix(lin(46., 76., 32.), lin(74., 104., 46.), n3.a), weeds * 0.75 * worn);
  c *= mix(1.0, 0.84 + 0.32 * (near.a * 0.5 + n3.b * 0.5), green * worn);
  c = mix(c, lin(124., 128., 74.), green * worn * (0.15 + 0.4 * smoothstep(0.4, 0.6, wide.g * 0.5 + near.r * 0.5)));  // thin, pale greens
  // Bare soil: the heart of the driest places, beside paths where carts leave them, and where everyone tees off.
  let bare = smoothstep(0.74 - 0.18 * worn, 0.84 - 0.18 * worn, drift * 0.6 + near.a * 0.25 + n3.a * 0.15);
  let verge = smoothstep(-0.4 - 2.2 * worn, -0.1, path) * smoothstep(0.60 - 0.25 * worn, 0.78 - 0.25 * worn, n2.g * 0.4 + near.a * 0.35 + n3.a * 0.25);
  let divots = tee * smoothstep(0.64 - 0.15 * worn, 0.78 - 0.15 * worn, near.g * 0.45 + n3.b * 0.3 + wide.r * 0.25);
  let bald = clamp(max(max(bare, verge), divots) * smoothstep(0.1, 0.6, worn), 0.0, 1.0) * (1.0 - green);
  return vec4f(mix(c, mix(lin(128., 106., 78.), lin(168., 144., 110.), n3.r), bald * 0.85), bald);
}
/** How much of the skylight trees and bushes keep from a spot. Some always comes in from the side and off the ground. */
fn roofAt(cover: texture_2d_array<f32>, coverS: sampler, uv: vec2f) -> f32 { return 0.72 * textureSampleLevel(cover, coverS, uv, 2, 0.0).r; }
/** \`a\` holds signed distances to green, fairway, sand and water. \`b\` and \`g\` are the two layers of cover. The last number of mownTint is how worn the course is, from 0 to 1. \`ill\` holds the thin, bare and weedy patches of a course in poor condition, and in w whether it is in one. */
fn turfOf(p: vec2f, a: vec4f, b: vec4f, g: vec4f, n1: vec4f, n2: vec4f, n3: vec4f, wide: vec4f, near: vec4f, flags: vec4f, mownTint: vec4f, roughTint: vec4f, ill: vec4f) -> Turf {
  let mixed = step(0.001, flags.z) * step(flags.z, 0.01); let lawn = mixed * b.b; let links = flags.x * (1.0 - lawn); let fescue = flags.y * (1.0 - lawn); let shore = flags.w; let dune = links * fescue; let worn = mownTint.w; let soft = worn * worn; let hill = step(1.5, flags.z);  // hill: sandhills of longleaf and wiregrass
  let striped = (1.0 - links) * (1.0 - fescue * (1.0 - parkOf(flags))) * (1.0 - 0.75 * hill) * (1.0 - smoothstep(0.13, 0.24, worn));  // only courses above four stars are striped
  let wob = (n3.r - 0.5) * 0.35; var t: Turf;
  // Tired mowers and fewer of them: one cut runs into the next, and edges wander.
  t.green = smoothstep(-0.04 - 0.3 * soft, 0.04 + 0.3 * soft, a.r + wob * (0.2 + worn));
  let fringe = smoothstep(-0.05 - 0.5 * soft, 0.05 + 0.5 * soft, a.r + 1.4 + wob * (0.4 + 2.0 * worn)); t.fair = smoothstep(-0.1 - 2.4 * soft, 0.1 + 2.4 * soft, a.g + wob * (1.0 + 2.0 * worn + 2.2 * hill) + (n2.r - 0.5) * 4.0 * soft);
  t.tee = smoothstep(-0.05 - 0.3 * soft, 0.05 + 0.3 * soft, (b.r - 0.5) * 8.0 + wob * (0.3 + 1.5 * worn)); t.sand = smoothstep(-0.03, 0.05, a.b + wob * (0.45 + 0.9 * worn));
  if (worn > 0.3) { t.sand *= 1.0 - 0.9 * smoothstep(0.3, 0.8, worn) * smoothstep(0.50, 0.58, near.b * 0.55 + n3.g * 0.45) * smoothstep(1.6, 0.2, a.b); }  // weeds creep in from the lip
  t.duff = (1.0 - mixed) * b.b * smoothstep(0.25, 0.6, n2.g * 0.6 + n3.g * 0.4 + b.b * 0.35);
  t.dry = clamp(b.g * 1.25 + (n2.b - 0.5) * 0.5 * step(0.05, b.g), 0.0, 1.0);
  t.waste = smoothstep(0.38, 0.62, g.r + (n2.r - 0.5) * 0.5 + (n3.g - 0.5) * 0.35); t.rock = g.a * shore;
  t.path = smoothstep(-0.03, 0.05, (g.g - 0.5) * 6.0 + wob * 0.35); t.tarmac = g.b;
  // Water and feed vary from place to place, but good turf varies gently.
  let tone = (n1.r - 0.5) * 0.6 + (n2.r - 0.5) * 0.35; let fineTone = (n1.g - 0.5) * 0.35 + (n2.b - 0.5) * 0.16;

  var rough = mix(lin(56., 78., 33.), lin(98., 112., 52.), clamp(0.46 + tone * 0.8, 0.0, 1.0));
  rough = mix(rough, lin(136., 128., 76.), smoothstep(0.6, 0.85, n2.a * 0.55 + n1.g * 0.2 + n3.b * 0.25) * 0.3);
  let stripe = smoothstep(-0.12, 0.12, sin(p.x * 3.14159 / 2.6)); let weave = sin(dot(p, vec2f(0.819, 0.574)) * 3.14159 / 2.6);
  var fairway = mix(lin(62., 88., 37.), lin(92., 115., 52.), clamp(0.12 * mix(0.5, stripe, striped) + 0.4 + tone * 0.6, 0.0, 1.0));
  fairway = mix(fairway, mix(lin(86., 100., 46.), lin(142., 136., 80.), clamp(0.5 + tone * 0.95, 0.0, 1.0)), links * 0.66);
  let cutA = smoothstep(-0.2, 0.2, sin((p.x * 0.8 + p.y * 0.6) * 3.14159 / 0.62)); let cutB = smoothstep(-0.2, 0.2, sin((p.x * 0.6 - p.y * 0.8) * 3.14159 / 0.62));
  var green = mix(lin(74., 104., 47.), lin(98., 126., 62.), clamp(0.46 + (0.07 * (cutA - 0.5) + 0.03 * (cutB - 0.5)) * striped + fineTone, 0.0, 1.0));
  var collar = lin(66., 91., 39.) * (1.0 + tone * 0.2);
  var teeC = mix(lin(66., 92., 39.), lin(92., 116., 54.), clamp(0.46 + 0.14 * (cutA - 0.5) * striped + tone * 0.45, 0.0, 1.0));
  if (dune > 0.0) {
    let parch = clamp(0.5 + tone * 0.95, 0.0, 1.0);
    fairway = mix(fairway, mix(lin(98., 106., 46.), lin(154., 143., 80.), parch), 0.72 * dune); green = mix(green, mix(lin(104., 116., 54.), lin(130., 134., 68.), clamp(0.5 + fineTone, 0.0, 1.0)), 0.68 * dune);
    collar = mix(collar, fairway, 0.75 * dune); teeC = mix(teeC, fairway, 0.75 * dune); rough = mix(rough, mix(lin(98., 100., 48.), lin(164., 144., 90.), parch), 0.72 * dune);
  }
  // One line of sprinklers down the middle: green there, and drier toward the sand on either side.
  fairway = mix(fairway, mix(lin(110., 114., 58.), lin(148., 138., 84.), n3.g), hill * (0.05 + 0.50 * smoothstep(7.0, 0.0, a.g + (n2.b - 0.5) * 7.0) * smoothstep(3.0, 9.0, -a.r)));
  collar = mix(collar, fairway, 0.6 * hill); teeC = mix(teeC, fairway, 0.55 * hill);
  fairway = mix(fairway, rough, 0.6 * soft); collar = mix(collar, fairway, 0.7 * worn); teeC = mix(teeC, fairway, 0.7 * worn);
  t.trim = max(max(t.fair, fringe), t.tee);
  t.path *= 1.0 - max(max(t.trim * (1.0 - t.tarmac * links), t.green), t.sand); t.waste *= 1.0 - max(max(t.trim, t.green), t.path);
  t.dry *= (1.0 - max(t.trim, t.green)) * (1.0 - t.waste) * (1.0 - t.path); t.duff *= 1.0 - max(t.trim, t.green);
  var c = mix(rough, lin(178., 158., 112.) * (0.85 + 0.4 * n2.b), t.dry);
  c = mix(c, fairway, t.fair); c = mix(c, collar, fringe); c = mix(c, teeC, t.tee); c = mix(c, green, t.green);
  if (worn > 0.0) { let tired = wornTurf(c, t.green, t.tee, worn, (g.g - 0.5) * 6.0, n1, n2, n3, wide, near); c = tired.rgb; t.bald = tired.w * (1.0 - t.sand) * (1.0 - t.path); }
  if (ill.w > 0.5) {
    let sick = ill.xyz * max(t.trim, t.green) * (1.0 - t.sand) * (1.0 - t.path);
    c = mix(c, mix(lin(96., 112., 54.), lin(146., 140., 84.), smoothstep(0.3, 0.7, n2.g * 0.5 + n3.b * 0.5)), t.green * 0.55);  // hungry, and never one colour
    c = mix(c, mix(lin(148., 132., 84.), lin(188., 168., 116.), n3.g), sick.x * 0.75);
    c = mix(c, mix(lin(58., 80., 36.), lin(88., 108., 50.), n3.a), sick.z * 0.7);
    c = mix(c, mix(lin(118., 98., 68.), lin(156., 132., 96.), n3.r), sick.y * 0.85);
    t.bald = max(t.bald, sick.y); t.weed = sick.z;
  }
  t.waste *= 1.0 - 0.8 * hill * t.duff; t.duff *= 1.0 - max(t.path, t.waste * 0.6);
  t.nap = vec2f(0.0, 1.0) * (stripe * 2.0 - 1.0) * 0.8 + vec2f(0.574, -0.819) * smoothstep(-0.15, 0.15, weave) * 0.45;
  t.nap = mix(t.nap * t.fair, vec2f(-0.6, 0.8) * (cutA * 2.0 - 1.0) * 0.75, t.tee);
  t.nap = mix(t.nap, vec2f(-0.6, 0.8) * (cutA * 2.0 - 1.0) * 0.2 + vec2f(0.8, 0.6) * (cutB * 2.0 - 1.0) * 0.08, t.green) * (1.0 - t.sand) * striped;
  t.deep = g.a * ${TALL.toFixed(2)} * (1.0 - shore * (1.0 - mixed * (1.0 - smoothstep(0.02, 0.12, g.r)))); t.prairie = smoothstep(0.1, 0.32, t.deep + wob * 0.22) * step(0.004, t.deep);
  if (t.prairie > 0.0) { c = mix(c, prairieColor(t.deep, n1, n2, n3, flags), t.prairie); }
  let living = (1.0 - t.waste) * (1.0 - t.path) * (1.0 - t.sand); let mown = max(t.trim, t.green);
  c *= mix(vec3f(1.0), mix(roughTint.rgb, mownTint.rgb, mown), living * (1.0 - lawn));
  // Heather is dark stems under a haze of bloom, in clumps with ragged edges.
  if (roughTint.a > 0.0) { c = mix(c, mix(mix(lin(58., 56., 40.), lin(84., 74., 58.), n3.a), lin(126., 92., 114.), smoothstep(0.42, 0.66, n3.g)), living * (1.0 - mown) * 0.88 * smoothstep(0.5, 0.6, n2.a * 0.45 + n1.b * 0.3 + n3.r * 0.25)); }
  // Even well-watered grass is more grey than paint, as photographs taken on a clear day show.
  t.color = mix(vec3f(dot(c, vec3f(0.3, 0.6, 0.1))), c, 0.84); return t;
}
/** Brightness of mown grass seen along toEye: pale where the blades lean away from the viewer and show their backs, dark where they point at them. */
fn napLight(nap: vec2f, toEye: vec3f) -> f32 { let low = 1.0 - toEye.y; return 1.0 - dot(nap, normalize(toEye.xz + 1e-4)) * (0.12 + 0.24 * low * low); }
fn marksAt(t: texture_2d_array<f32>, s: sampler, at: vec4f, p: vec2f) -> vec4f {
  let n = (p - at.xy) / ${MARKS.near.toFixed(1)}; let f = (p - at.zw) / ${MARKS.far.toFixed(1)}; let wide = max(abs(f.x), abs(f.y));
  if (wide > 0.495) { return vec4f(0.0); }
  let close = smoothstep(0.495, 0.42, max(abs(n.x), abs(n.y))); let b = textureSampleLevel(t, s, vec2f(f.x + 0.5, 0.5 - f.y), 1, 0.0) * smoothstep(0.495, 0.4, wide);
  if (close <= 0.0) { return b; }
  return mix(b, textureSampleLevel(t, s, vec2f(n.x + 0.5, 0.5 - n.y), 0, 0.0), close);
}
`);
