import { Color, DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, Vector2, Vector4, type Texture, Vector3 } from 'three';
import type { Course } from '../../course/course';
import type { Assets } from '../assets';
import type { GroundUniforms } from '../ground';
import { GROUND } from './sunlight';
import { NaturalMaterial, live } from './material';
import { KEPT_WGSL, type Kept } from './kept';
import { finer, grain } from './steady';
import { type Node, cameraPosition, dFdx, dFdy, float, normalLocal, normalize, positionWorld, sampler, smoothstep, texture, transformNormalToView, uniform, varying, vec3, vec4, wgsl, wgslFn } from './tsl';
import { TURF } from './turf';

/** Rows of the detail pictures: mown grass, rough, sand, needles, dry earth, gravel. */
const LAYERS = 6;

/**
 * Packs the close-up photographs into one texture with a layer each: brightness, warmth and slope. One read then gives everything about a
 * surface, and all of it takes one of the sixteen pictures a phone lets a shader see.
 */
function detail(assets: Assets, size: number): DataArrayTexture {
  const t = assets.tex, out = new Uint8Array(size * size * 4 * LAYERS), canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
  const g = canvas.getContext('2d', { willReadFrequently: true })!, pixels = (p: Texture) => { g.drawImage(p.image as CanvasImageSource, 0, 0, size, size); return g.getImageData(0, 0, size, size).data; };
  const put = (layer: number, bright: (i: number) => number, warm: (i: number) => number, slope: ((i: number) => [number, number]) | null) => {
    const at = layer * size * size * 4, n = size * size; let sum = 0; const l = new Float32Array(n); for (let i = 0; i < n; i++) sum += l[i] = bright(i * 4);
    const k = (127.5 * n) / sum;
    for (let i = 0; i < n; i++) {
      out[at + i * 4] = Math.min(255, l[i] * k); out[at + i * 4 + 1] = Math.max(0, Math.min(255, 127.5 + warm(i * 4)));
      const x = i % size, y = (i / size) | 0, s = slope ? slope(i * 4) : [(l[y * size + ((x + size - 1) % size)] - l[y * size + ((x + 1) % size)]) * 0.9 + 127.5, (l[((y + size - 1) % size) * size + x] - l[((y + 1) % size) * size + x]) * 0.9 + 127.5];
      out[at + i * 4 + 2] = Math.max(0, Math.min(255, s[0])); out[at + i * 4 + 3] = Math.max(0, Math.min(255, s[1]));
    }
  };
  ([[t.mown, t.mownNormal], [t.rough, t.roughNormal], [t.sand, t.sandNormal]] as const).forEach(([c, n], i) => { const a = pixels(c), b = pixels(n); put(i, (k) => a[k] * 0.3 + a[k + 1] * 0.6 + a[k + 2] * 0.1, (k) => a[k] - a[k + 2], (k) => [b[k], 255 - b[k + 1]]); });
  const e = pixels(t.earth); for (let c = 0; c < 3; c++) put(3 + c, (k) => e[k + c], () => 0, null);
  const m = new DataArrayTexture(out, size, size, LAYERS); m.wrapS = m.wrapT = RepeatWrapping; m.magFilter = LinearFilter; m.minFilter = LinearMipmapLinearFilter; m.generateMipmaps = true; m.anisotropy = size > 600 ? 8 : 2; m.colorSpace = NoColorSpace; m.needsUpdate = true; return m;
}

const constant = (v: Vector4): string => `vec4f(${v.toArray().map((x) => x.toFixed(5)).join(', ')})`;
/** What never changes on a course goes in as constants, so that the code for shores, links and cliffs is not even built where there are none. */
const surface = (flags: Vector4, sea: Vector4, mownTint: Vector4, roughTint: Vector4, lean: boolean): Node => wgslFn(/* wgsl */`
fn groundSurface(w: vec3f, up: vec3f, eye: vec3f, dx: vec2f, dy: vec2f, shapes: texture_2d<f32>, shapesS: sampler, cover: texture_2d_array<f32>, coverS: sampler, noise: texture_2d<f32>, noiseS: sampler, fine: texture_2d_array<f32>, fineS: sampler, marks: texture_2d_array<f32>, marksS: sampler,
  area: vec4f, marksWindow: vec4f, sandColor: vec3f, clay: vec4f, gust: vec4f, extra: vec4f, coast: vec2f, kept: texture_2d_array<f32>, keptS: sampler, keptMid: vec4f, keptHalf: vec2f, dots: f32) -> mat4x4f {
  const flags = ${constant(flags)}; const sea = ${constant(sea)};
  // Wear stays a number sent along, so that courses of every condition share one shader.
  // Two more than it stands for a course in poor condition.
  let poor = step(1.5, extra.w); let worn = extra.w - 2.0 * poor; let mownTint = vec4f(${constant(mownTint)}.rgb, worn); const roughTint = ${constant(roughTint)};
  // What the speed test leaves out to see what it costs.
  if (extra.x > 1.5) { return mat4x4f(vec4f(0.09, 0.14, 0.03, 0.88), vec4f(0.0, 0.0, 0.42, 0.22), vec4f(0.02, 0.03, 0.01, 1.0), vec4f(0.0)); }
  let p = w.xz; let uv = (p - area.xy) * area.zw; let toEye = eye - w; let dist = length(toEye); let v = toEye / max(dist, 0.001); let foot = max(length(dx), length(dy));
  let a = textureSampleLevel(shapes, shapesS, uv, 0.0); let store = keptIn(p, keptMid, keptHalf, dots);
  // The finest octave fades to its mean where a pixel covers several of its spots, or the sum of the two would draw stripes of its own.
  var n1 = vec4f(0.5); var n2 = vec4f(0.5); let n3 = textureSampleLevel(noise, noiseS, turned(p, 0.80, 0.60) / 2.97 + vec2f(0.71, 0.23), levelOf(noise, foot / 2.97));
  var t: Turf; var t1: vec4f;
  if (store >= 0) { t = turfKept(kept, keptS, p, store); t1 = keptAt(kept, keptS, p, store, 4); }
  if (store < 0 || max(t.waste, t.path) > 0.01) { n1 = noiseAt(noise, noiseS, p, 0); n2 = freely(noise, noiseS, turned(p, 0.62, -0.78) / 23.1 + vec2f(0.37, 0.82), foot / 23.1); }
  if (store < 0) {
  let b = textureSampleLevel(cover, coverS, uv, 0, 0.0); let g = textureSampleLevel(cover, coverS, uv, 1, 0.0);
  var wide = vec4f(0.5); var near = vec4f(0.5); if (worn > 0.0) { wide = wearAt(noise, noiseS, p, 0, foot); near = wearAt(noise, noiseS, p, 1, foot); }
  var ill = vec4f(0.0); if (poor > 0.5) { ill = vec4f(blightSeen(p, foot * 0.5), 1.0); }
  t = turfOf(p, a, b, g, n1, n2, n3, wide, near, flags, mownTint, roughTint, ill);
  // Tufts a hand across.
  t1 = freely(noise, noiseS, turned(p, 0.36, 0.93) / 9.7 + vec2f(0.19, 0.57), foot / 9.7);
  }
  let plain = extra.x > 0.5;
  // The upright face of a revetted bunker is stacked turf, not sand.
  let wall = sea.z * smoothstep(-0.3, -0.05, a.b) * smoothstep(1.35, 0.95, a.b) * smoothstep(0.9, 0.74, up.y); t.sand *= 1.0 - wall;
  let trim = max(t.trim, t.green); let bare = max(t.waste, t.path); let loose = max(t.sand, t.waste);
  let mid = smoothstep(6.0, 30.0, dist); let far = smoothstep(30.0, 140.0, dist);
  // Patches a stride across, and grit, each at a slant of its own and each fading as it shrinks below a pixel.
  var t2 = vec4f(0.5); let dice = fract(dots * 7.13 + 0.37); if (foot < 0.8) { t2 = ${lean ? 'freelyOne' : 'freely'}(noise, noiseS, turned(p, -0.74, 0.67) / 1.63 + vec2f(0.48, 0.17), foot / 1.63${lean ? ', dots' : ''}); }
  let pick = t1.a * 0.7 + n3.a * 0.3;

  // Grass. Rough is a mat of leaves with dark gaps, and gets paler where leaf tips catch the light; mown turf is short, dense and even.
  let grassy = 1.0 - max(max(bare, t.sand), t.duff * 0.8);
  var c = t.color; var tilt = vec2f(0.0); var rough = 0.88; var shine = 0.42; var edge = 0.22; var glow = vec3f(0.0); var hollow = 1.0;
  if (grassy > 0.01) {
    var d = vec4f(0.5); var weight = 0.0;
    if (trim < 0.99) { d = mix(d, detail(fine, fineS, 1, p, 1.35, dx, dy, pick, dice), 1.0 - trim); }
    if (trim > 0.01) { let size = mix(0.62, 0.34, t.green); d = mix(d, detail(fine, fineS, 0, p, size, dx, dy, pick, dice), trim); }
    let depth = mix(1.0, mix(0.7, 0.62, t.green), trim); let l = d.r * 2.0;
    // Squaring pulls the gaps between leaves down to real shadow close by. Its average stays where it was.
    let close = mix(l, l * l * 0.86, 0.55 * (1.0 - mid));
    c *= mix(1.0, close, depth * (1.0 - 0.45 * far));
    c *= vec3f(1.0) + vec3f(0.5, 0.05, -0.5) * (d.g - 0.5) * mix(0.9, 0.35, trim);
    let clump = (t2.r - 0.5) * mix(0.85, 0.16, trim) + (t1.g - 0.5) * mix(0.55, 0.2, trim); c *= 1.0 + clump * mix(1.0, 0.35, t.green) * grassy;
    // Here and there leaves have dried, or thinned down to thatch.
    c = mix(c, c * vec3f(1.42, 1.12, 0.78), smoothstep(0.58, 0.8, t2.b * 0.6 + t1.r * 0.4) * mix(0.55, 0.2, trim) * (1.0 - t.green * 0.8));
    c *= napLight(t.nap, v);
    // From low down one looks at the sunlit tips of the rough, from above into it.
    hollow = mix(mix(0.72, 1.0, 1.0 - v.y), 1.0, trim);
    tilt = (d.ba * 2.0 - 1.0) * mix(mix(0.75, 0.34, trim), 0.2, t.green) * (1.0 - mid * 0.75) * grassy + ((t2.gb - 0.5) * 0.35 + (t1.ba - 0.5) * 0.25) * (1.0 - trim) * grassy;
    rough = mix(0.86, 0.74, trim); shine = mix(0.4, 0.62, trim); edge = mix(0.18, 0.3, trim);
    glow = c * vec3f(1.05, 1.12, 0.38) * mix(0.75, 0.32, trim) * grassy;
  }
  // Lumps are drawn steeper than they roll, or they would hardly show.
  if (poor > 0.5 && trim > 0.5 && dist < 26.0) { tilt -= clamp(lumpTilt(p) * 2.0, vec2f(-0.4), vec2f(0.4)) * trim * (1.0 - t.sand) * smoothstep(26.0, 12.0, dist); }
  if (t.prairie > 0.0) {
    let open = smoothstep(8.0, gust.w * 0.8, dist); let wave = textureSampleLevel(noise, noiseS, (p - gust.xy) / 47.0, 0.0).r;
    c *= mix(1.0, mix(0.42, 1.0 + (t2.g - 0.5) * 0.9 + (t1.r - 0.5) * 0.5 + (wave - 0.5) * 0.7 * gust.z, open), t.prairie);
    tilt += ((t1.rg - 0.5) * 0.35 + (t2.gb - 0.5) * 0.3) * t.prairie;
  }

  // Bare ground: needles under trees, dry grass, paths, and desert of gravel over sand with darker crust.
  if (t.duff > 0.01) { let d = detail(fine, fineS, 3, p, 1.5, dx, dy, pick, dice); c = mix(c, lin(128., 94., 62.) * d.r * d.r * 3.6 * (0.75 + 0.5 * t1.g), t.duff * 0.85); tilt = mix(tilt, d.ba * 2.0 - 1.0, t.duff * 0.6); }
  if (t.bald > 0.01) { let d = detail(fine, fineS, 4, p, 1.9, dx, dy, pick, dice); c = mix(c, c * d.r * 2.0, t.bald * 0.7); tilt *= 1.0 - 0.5 * t.bald; glow *= 1.0 - t.bald; }
  if (t.dry > 0.01) { let d = detail(fine, fineS, 4, p, 2.9, dx, dy, pick, dice); c = mix(c, c * mix(1.0, d.r * 2.0, 0.8), t.dry * 0.8); }
  if (t.waste > 0.01 || t.path > 0.01) {
    var earth = mix(lin(168., 140., 108.), lin(208., 184., 150.), clamp(0.5 + (n1.r - 0.5) * 0.9 + (n2.r - 0.5) * 0.7 + (t1.b - 0.5) * 0.5, 0.0, 1.0));
    earth = mix(earth, mix(lin(106., 84., 62.), lin(162., 136., 104.), clamp(0.5 + (n1.r - 0.5) + (t1.b - 0.5), 0.0, 1.0)), min(flags.z, 1.0) * 0.85);
    // Pale quartz sand under fallen wiregrass and stray needles.
    if (flags.z > 1.5) { earth = mix(mix(lin(160., 134., 100.), lin(200., 176., 138.), n2.r), mix(lin(120., 90., 56.), lin(158., 126., 82.), n3.a), 0.80 * smoothstep(0.38, 0.62, n2.a * 0.5 + n3.g * 0.35 + t1.b * 0.15)); earth = mix(earth, mix(lin(92., 94., 50.), lin(134., 128., 74.), n3.r), 0.6 * smoothstep(0.52, 0.66, n2.b * 0.6 + n3.a * 0.4)); }
    let stone = detail(fine, fineS, 5, p, 2.1, dx, dy, pick, dice); let crust = detail(fine, fineS, 4, p, 5.3, dx, dy, t1.g, dice);
    // Pebbles stand proud of the sand, with a dark side, and litter gathers between the bushes.
    let pebbles = smoothstep(0.52, 0.74, stone.r);
    earth *= mix(crust.r * 2.0, 1.0, 0.45) * (0.72 + 0.56 * t2.g) * mix(1.0, stone.r * 2.0, 0.75); earth = mix(earth, earth * vec3f(1.05, 1.02, 1.0) + 0.02, pebbles);
    earth = mix(earth, lin(118., 98., 72.) * (0.5 + stone.r), smoothstep(0.55, 0.72, t1.r * 0.55 + n3.g * 0.45) * 0.45 * (1.0 - flags.x));
    earth = mix(earth, mix(lin(200., 184., 148.), lin(224., 211., 180.), n2.r) * mix(1.0, stone.r * 2.0, 0.35), flags.x);
    let stoneTilt = (stone.ba * 2.0 - 1.0) * 0.95 * (1.0 - far) + (t2.gb - 0.5) * 0.5;
    if (flags.w > 0.5) {
      var rock = mix(lin(64., 57., 47.), lin(132., 118., 94.), smoothstep(0.3, 0.72, n2.g * 0.4 + t1.b * 0.6)) * (0.7 + 0.6 * stone.r); rock = mix(rock, lin(108., 110., 60.) * (0.6 + 0.8 * stone.r), smoothstep(0.58, 0.76, t1.b) * 0.5);
      rock = mix(rock, vec3f(dot(rock, vec3f(0.3, 0.6, 0.1))) * vec3f(0.42, 0.45, 0.48), sea.w * 0.9);
      earth = mix(mix(lin(150., 138., 116.), lin(184., 170., 145.), n2.r) * (0.7 + 0.6 * stone.r), rock, smoothstep(0.2, 0.52, t.rock + (n3.r - 0.5) * 0.4));
      // Cliffs stand upright, so their beds and cracks are read down the face, not from above.
      let upright = 1.0 - smoothstep(0.6, 0.9, up.y);
      if (upright > 0.01) {
        let q = vec2f((p.x + p.y) * 0.7, w.y * 2.6); let face = textureSampleLevel(noise, noiseS, q / 11.0, 0.0); let crack = textureSampleLevel(noise, noiseS, q.yx / vec2f(3.1, 9.7), 0.0);
        let bed = smoothstep(0.35, 0.65, fract(w.y * 0.55 + face.r * 1.7)); let cliff = mix(lin(48., 41., 34.), lin(142., 124., 98.), smoothstep(0.25, 0.75, face.g * 0.6 + crack.r * 0.4)) * mix(0.7, 1.08, bed) * mix(0.45, 1.1, smoothstep(0.28, 0.5, crack.b));
        let face_ = mix(cliff, vec3f(dot(cliff, vec3f(0.3, 0.6, 0.1))) * vec3f(0.42, 0.45, 0.48), sea.w * 0.9);
        earth = mix(earth, face_, upright * t.rock);
      }
    }
    c = mix(c, earth, t.waste); tilt = mix(tilt, stoneTilt, t.waste);
    let paved = mix(mix(mix(mix(lin(166., 157., 142.), lin(176., 153., 115.), flags.y * (1.0 - parkOf(flags))), lin(104., 101., 98.), sea.w), lin(136., 127., 108.), sea.z), lin(92., 91., 92.), t.tarmac) * mix(1.0, crust.r * 2.0, 0.3) * (0.92 + 0.16 * t1.g);
    // Old paths are stained and cracked.
    let cracks = 0.25 * smoothstep(0.42, 0.65, n2.g) + 0.30 * (1.0 - smoothstep(0.0, 0.010, abs(n2.a - 0.5)));
    c = mix(c, paved * (1.0 - worn * cracks), t.path); tilt = mix(tilt, (stone.ba * 2.0 - 1.0) * 0.18, t.path);
    rough = mix(rough, 0.95, bare); shine = mix(shine, 0.55, bare); edge = mix(edge, 0.3, bare);
  }

  // The shore. Sand near the tide is dark, smooth and shining, dries to pale in ragged lobes, and the last of each wave slides up it.
  let above = w.y - sea.x; var wet = 0.0;
  let marine = sea.y * t.waste * (1.0 - t.sand) * (1.0 - t.rock);
  if (marine > 0.02 && above < 14.0) {
    let q = vec2f(dot(p, coast), dot(p, vec2f(-coast.y, coast.x))); let lobes = textureSampleLevel(noise, noiseS, q / vec2f(19.3, 71.7) + vec2f(0.13, 0.49), 0.0); let streak = textureSampleLevel(noise, noiseS, q / vec2f(4.1, 23.9) + vec2f(0.4, 0.2), 0.0);
    let s = detail(fine, fineS, 2, p, 1.1, dx, dy, pick, dice);
    let damp = 1.0 - smoothstep(0.35, 2.3, above + (lobes.r - 0.5) * 1.5 + (streak.g - 0.5) * 0.5);
    let phase = extra.z * 0.105 + lobes.g * 0.9; let run = 0.5 + 0.5 * sin(phase * 6.2832); let reach = 0.12 + 0.55 * run + (streak.r - 0.5) * 0.25; let film = 1.0 - smoothstep(reach - 0.04, reach + 0.02, above);
    var beach = mix(mix(lin(186., 172., 146.), lin(214., 201., 174.), lobes.b), mix(lin(104., 96., 82.), lin(136., 124., 104.), streak.b), damp) * mix(1.0, s.r * 2.0, 0.7 * (1.0 - damp * 0.6));
    // Ripples left by the tide, seen only near by.
    let ripple = sin((q.x / 0.21 + streak.r * 9.0 + lobes.a * 14.0)); let seen = (1.0 - smoothstep(0.03, 0.09, foot)) * smoothstep(0.25, 0.7, damp) * (1.0 - film);
    beach *= 1.0 + ripple * 0.09 * seen; var bt = (s.ba * 2.0 - 1.0) * 0.6 * (1.0 - damp * 0.7) * (1.0 - mid) + coast * cos(q.x / 0.21 + streak.r * 9.0 + lobes.a * 14.0) * 0.22 * seen;
    let lace = textureSampleLevel(noise, noiseS, p / 0.83 + streak.rg * 0.6, 0.0); let rim = smoothstep(0.075, 0.0, abs(above - reach + 0.03)) * smoothstep(0.25, 0.55, lace.r * 0.6 + streak.a * 0.4);
    let suds = film * smoothstep(0.52, 0.66, lace.g * 0.65 + streak.b * 0.35) * 0.55; beach = mix(beach, vec3f(0.78, 0.82, 0.82), clamp(rim * 0.85 + suds, 0.0, 0.9)); bt *= 1.0 - film * 0.9;
    let blend = marine * (1.0 - smoothstep(8.0, 14.0, above)); c = mix(c, beach, blend); tilt = mix(tilt, bt, blend); wet = blend * max(damp * 0.75, film) * (1.0 - rim);
  }
  // Rock and weed at the tide's foot.
  if (above < 1.8 && t.waste > 0.02 && marine < 0.98 && sea.x > -500.0) {
    let soak = smoothstep(1.5, 0.2, above + (t2.g - 0.5) * 0.9) * t.waste * (1.0 - marine); c = mix(c, c * mix(vec3f(0.5, 0.47, 0.42), vec3f(0.24, 0.24, 0.14), t.rock * smoothstep(0.4, 0.7, t1.g)), soak); wet = max(wet, soak * 0.8);
  }

  if (t.sand > 0.005) {
    let s = detail(fine, fineS, 2, p, 0.95, dx, dy, pick, dice); let coarse = detail(fine, fineS, 2, turned(p, 0.8, 0.6), 3.7, dx, dy, t1.g, dice);
    // Rake lines follow the bunker's edge, and are lost where the sand has slumped or been stood on.
    let line = a.b * 118.0 + n3.r * 14.0 + t1.r * 3.0; let raked = smoothstep(0.12, 0.5, a.b) * smoothstep(0.3, 0.55, t1.b * 0.7 + 0.25) * (1.0 - worn) * (1.0 - smoothstep(0.02, 0.055, foot));
    var sc = sandColor * mix(1.0, s.r * 2.0, 0.85) * mix(1.0, coarse.r * 2.0, 0.4) * (0.86 + 0.28 * t1.g) * (1.0 + 0.09 * sin(line) * raked);
    sc *= mix(vec3f(0.86, 0.87, 0.88), vec3f(1.06, 1.04, 1.0), smoothstep(0.2, 0.8, t2.r * 0.4 + t1.a * 0.6));
    // Sand that is seldom raked or topped up goes grey-brown, with earth washed in.
    sc *= mix(vec3f(1.0), mix(vec3f(0.42, 0.36, 0.28), vec3f(0.78, 0.70, 0.58), t1.g), worn);
    // Clay washes down from the faces in tongues.
    if (clay.a > 0.0) { let stain = textureSampleLevel(cover, coverS, uv, 0, 0.0).g; sc *= mix(vec3f(1.0), clay.rgb, clamp(stain * (0.55 + 0.55 * t2.b + 0.45 * t1.r), 0.0, 1.0)); }
    let area2 = dx.x * dy.y - dx.y * dy.x; let gx = textureSampleLevel(shapes, shapesS, uv + vec2f(0.4 * area.z, 0.0), 0.0).b - a.b; let gz = textureSampleLevel(shapes, shapesS, uv + vec2f(0.0, 0.4 * area.w), 0.0).b - a.b; let away = vec2f(gx, gz) / max(length(vec2f(gx, gz)), 1e-3);
    var st = (s.ba * 2.0 - 1.0) * 0.8 * (1.0 - mid) + (coarse.ba * 2.0 - 1.0) * 0.5 * (1.0 - far) + (t2.rg - 0.5) * 0.28; st -= away * cos(line) * 0.42 * raked;
    c = mix(c, sc, t.sand); tilt = mix(tilt, st, t.sand); rough = mix(rough, 0.97, t.sand); shine = mix(shine, 0.5, t.sand); edge = mix(edge, 0.25, t.sand); glow *= 1.0 - t.sand; hollow = mix(hollow, 1.0, t.sand);
  }
  if (wall > 0.0) {
    let row = w.y / 0.085 + (t1.r - 0.5) * 0.7; let at = fract(row); let id = fract(sin(floor(row) * 12.9898) * 43758.5453); let blurred = smoothstep(0.02, 0.09, foot * 1.4);
    c = mix(c, mix(lin(80., 78., 45.), lin(116., 122., 62.), 0.35 * id + 0.65 * t2.r) * mix(mix(0.42, 1.18, smoothstep(0.05, 0.5, at)), 0.88, blurred), wall);
  }
  // Divots, craters, footprints and ruts: earth laid bare, turf pressed flat, old scars, and shade in the hollows.
  if (!plain) {
    let mk = marksAt(marks, marksS, marksWindow, p);
    if (dot(abs(mk), vec4f(1.0)) > 0.0) {
      let soil = mix(lin(62., 49., 35.), lin(104., 86., 63.), t2.g) * (0.7 + 0.6 * t1.b); c = mix(c, mix(soil, c * 0.8, loose), clamp(mk.g, 0.0, 1.0));
      c *= 1.0 - mix(0.26, 0.08, loose) * clamp(mk.b, 0.0, 1.0); c = mix(c, mix(lin(190., 172., 134.), lin(136., 128., 76.), t.green) * (0.8 + 0.4 * t2.r), clamp(mk.a, 0.0, 1.0) * (1.0 - loose)); c *= clamp(1.0 + mk.r * mix(0.3, 0.12, loose), 0.5, 1.06);
      let e = mix(0.009, 0.075, smoothstep(3.5, 8.0, dist)); let sx = marksAt(marks, marksS, marksWindow, p + vec2f(e, 0.0)).r - marksAt(marks, marksS, marksWindow, p - vec2f(e, 0.0)).r; let sz = marksAt(marks, marksS, marksWindow, p + vec2f(0.0, e)).r - marksAt(marks, marksS, marksWindow, p - vec2f(0.0, e)).r;
      tilt -= vec2f(sx, sz) * 0.01 / (2.0 * e); glow *= 1.0 - clamp(mk.g + mk.a, 0.0, 1.0);
    }
  }
  // The lip of a bunker overhangs a line of shade; a pond's bank is bare and damp.
  c *= 1.0 - 0.5 * smoothstep(0.3, 0.02, abs(a.b + 0.04)) * (1.0 - t.sand * 0.6);
  if (a.a > -1.2 && flags.w < 0.5) { let bank = smoothstep(-0.75, -0.1, a.a + (t2.g - 0.5) * 0.9); c = mix(c, lin(88., 76., 54.) * (0.55 + 0.9 * t2.r), bank * 0.88); wet = max(wet, bank * 0.5 * smoothstep(-0.4, 0.1, a.a)); glow *= 1.0 - bank; }
  if (extra.y > 0.0 && a.r > -1.4) { let q = abs(fract(p - 0.5) - 0.5) / max(abs(dx) + abs(dy), vec2f(1e-4)); c = mix(c, vec3f(0.85, 0.95, 0.9), (1.0 - min(min(q.x, q.y) / 1.3, 1.0)) * 0.17 * extra.y * smoothstep(40.0, 20.0, dist)); }
  rough = mix(rough, 0.16, wet); shine = mix(shine, 1.0, wet); edge = mix(edge, 1.0, wet); tilt *= 1.0 - 0.7 * wet;
  return mat4x4f(vec4f(max(c, vec3f(0.0)), rough), vec4f(tilt, shine, edge), vec4f(max(glow, vec3f(0.0)) * (1.0 - wet), hollow * (1.0 - 0.35 * t.duff) * (1.0 - roofAt(cover, coverS, uv))), vec4f(max(t.green * 0.86, max(t.tee, t.path) * 0.68), 0.85 * grassy * (1.0 - t.duff), 0.0, 0.0));
}`, [TURF, wgsl(KEPT_WGSL, [TURF]), wgslFn(lean ? /* wgsl */`
// On a phone one look each, at a level between what the long and the short side of the stretched pixel ask for. Two looks along the slope cost it several times more.
fn detail(t: texture_2d_array<f32>, s: sampler, layer: i32, p: vec2f, size: f32, dx: vec2f, dy: vec2f, pick: f32, dice: f32) -> vec4f {
  let l = pick * 13.0; let i = floor(l); let f = fract(l); let u = p / size; let wide = max(max(length(dx), length(dy)), 1e-6); let thin = max(abs(dx.x * dy.y - dx.y * dy.x) / wide, wide / 8.0);
  let level = log2(max(pow(wide, 0.6) * pow(thin, 0.4) * f32(textureDimensions(t).x) / size, 1.0)); // Where one look gives way to the next, each pixel takes either, by chance, and the blended frames make up the mix.
  return textureSampleLevel(t, s, u + fract(sin((i + step(dice, smoothstep(0.3, 0.7, f))) * vec2f(12.9898, 78.233)) * 437.58), layer, level);
}` : /* wgsl */`
// Two looks at the picture, each slid by an amount that changes every few strides, so no square of it repeats next to itself.
fn detail(t: texture_2d_array<f32>, s: sampler, layer: i32, p: vec2f, size: f32, dx: vec2f, dy: vec2f, pick: f32, dice: f32) -> vec4f {
  let l = pick * 13.0; let i = floor(l); let f = fract(l); let u = p / size;
  let a = textureSampleGrad(t, s, u + fract(sin(i * vec2f(12.9898, 78.233)) * 437.58), layer, dx / size, dy / size); let b = textureSampleGrad(t, s, u + fract(sin((i + 1.0) * vec2f(12.9898, 78.233)) * 437.58), layer, dx / size, dy / size);
  return mix(a, b, smoothstep(0.2, 0.8, f - 0.4 * (a.r - b.r)));
}`)]);

/** The textures and numbers every ground shader reads, as nodes. */
export function groundNodes(u: GroundUniforms) {
  const flags = uniform(new Vector4(u.uLinks.value as number, u.uFescue.value as number, u.uForest.value as number, u.uShore.value as number)), sea = uniform(new Vector4(u.uTide.value as number, u.uOcean.value as number, u.uRevet.value as number, u.uBasalt.value as number));
  const mownTint = uniform(new Vector4(...(u.uTintMown.value as Vector3).toArray(), u.uWorn.value as number)), roughTint = uniform((u.uTintRough.value as Vector4).clone());
  const shapes = texture(u.uFieldA.value as Texture), cover = texture(u.uFieldB.value as Texture), noise = texture(u.uNoise.value as Texture), height = texture(u.uHeight.value as Texture), marks = texture(u.uMarks.value as Texture);
  const area = live(u.uArea, 'vec4');
  return {
    flags, sea, mownTint, roughTint, shapes, cover, noise, height, marks, area, window: live(u.uMarksAt, 'vec4'), gust: live(u.uGust, 'vec4'), wind: live(u.uWind, 'vec4'), uv: (p: Node): Node => p.sub(area.xy).mul(area.zw),
    /** Everything `turfOf` needs from textures, in the order WGSL functions here take them. */
    maps: { shapes, shapesS: sampler(shapes), cover, coverS: sampler(cover), noise, noiseS: sampler(noise), marks, marksS: sampler(marks) },
  };
}
export type GroundNodes = ReturnType<typeof groundNodes>;

/** How dark the shade of far trees is at a spot, where no shadow map reaches. */
export const treeShade = (g: GroundNodes) => (p: Node): Node => {
  // It lies on the ground. A crown standing in it is as bright as its own leaves let it be.
  const at = g.uv(p.xz), over = p.y.sub(texture(g.height.value, at).level(0).r);
  return float(1).sub(texture(g.cover.value, at).depth(0).level(0).a.mul(0.9).mul(smoothstep(3.5, 0.4, over)));
};

export function terrainMaterial(assets: Assets, course: Course, u: GroundUniforms, g: GroundNodes, size: number, lean: boolean, kept: Kept): { material: NaturalMaterial; pictures: Texture[] } {
  const store = texture(kept.picture), m = new NaturalMaterial(), fine = detail(assets, size), pic = texture(fine), grid = u.uGrid ?? (u.uGrid = { value: 0 });
  const at = varying(positionWorld, 'vGround'), up = normalize(varying(normalLocal, 'vUpward')), extra = uniform(new Vector4()).onRenderUpdate(() => EXTRA.set(u.uPlain.value as number, grid.value as number, u.uSeaTime.value as number, (u.uWorn.value as number) + 2 * (u.uPoor.value as number)));
  const s = surface(g.flags.value, g.sea.value, g.mownTint.value, g.roughTint.value, lean)({
    w: at, up, eye: cameraPosition, dx: dFdx(at.xz).mul(finer), dy: dFdy(at.xz).mul(finer), ...g.maps, fine: pic, fineS: sampler(pic), area: g.area, marksWindow: g.window,
    sandColor: uniform(new Color(course.data.look?.sand ?? '#c4ae8a')), clay: uniform(u.uClay.value as Vector4), gust: g.gust, extra, coast: uniform(u.uCoastAxis.value as Vector2), kept: store, keptS: sampler(store), keptMid: uniform(kept.at), keptHalf: uniform(kept.half), dots: grain(),
  }).toVar('surface');
  const e = (i: number): Node => s.element(i);
  m.userData[GROUND] = true;
  m.colorNode = vec4(e(0).xyz, 1); m.roughnessNode = e(0).w; m.metalnessNode = float(0);
  m.normalNode = transformNormalToView(normalize(up.add(vec3(e(1).x, 0, e(1).y))));
  m.specularNode = e(1).z; m.edgeNode = e(1).w; m.throughNode = e(2).xyz; m.aoNode = e(2).w;
  // The crew clears snow off the greens, and roughly off the tees and paths.
  m.sweptNode = e(3).x; m.turfNode = e(3).y;
  return { material: m, pictures: [fine] };
}
const EXTRA = new Vector4();
