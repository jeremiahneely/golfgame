import { Color, type Texture } from 'three';
import type { GroundUniforms } from '../ground';
import { NaturalMaterial } from './material';
import { makers } from './ports';
import { attribute, cameraPosition, float, normalGeometry, normalLocal, normalize, positionGeometry, positionLocal, sampler, texture, transformNormalToView, varying, vec4, wgslFn } from './tsl';
import { TURF } from './turf';

/** Bedded shale and sandstone: dark in the joints and at the foot, ochre soil above, turf hanging over the brow, weed and wet where the tide reaches. */
const ROCK = wgslFn(/* wgsl */`
fn rockSurface(p: vec3f, out: vec3f, tone: vec2f, eye: vec3f, sea: f32, bareCoast: f32, broad: texture_2d<f32>, broadS: sampler, close: texture_2d<f32>, closeS: sampler, noise: texture_2d<f32>, noiseS: sampler, turf: texture_2d<f32>, turfS: sampler) -> mat4x4f {
  let N = normalize(out); var w = pow(abs(N), vec3f(4.0)); w /= w.x + w.y + w.z; let dist = distance(p, eye);
  let n1 = textureSample(noise, noiseS, turned(p.xz, 0.8, 0.6) / 71.0); let n2 = textureSample(noise, noiseS, vec2f(p.x * 1.4 + p.z * 0.2, p.y * 0.9) / 19.0); 
  // Taken from all three sides, or whatever one of them looks along is drawn out into streaks.
  let n3 = around(noise, noiseS, p / 5.3, w); let n4 = around(noise, noiseS, p.zxy / 4.1, w.zxy); let n5 = around(noise, noiseS, p / 1.27 + 0.37, w);
  let wide = sides(broad, broadS, p / 17.0, w); let near = sides(close, closeS, p / 3.1, w); let grit = sides(close, closeS, p.zxy / 0.83, w.zxy);
  let up = N.y; let over = p.y - sea; let ao = tone.x; let far = smoothstep(30.0, 200.0, dist); let by = 1.0 - smoothstep(6.0, 28.0, dist);
  let shade = wide.w * 0.5 + near.w * 0.35 + mix(near.w, grit.w, by) * 0.15;
  // Beds dip gently along the coast. Each has a colour and hardness of its own, and a dark line under it where softer rock has washed out.
  let bed = (p.y + dot(p.xz, vec2f(0.045, 0.028)) + (n2.r - 0.5) * 1.6 + (n4.g - 0.5) * 0.3) / 0.62; let layer = floor(bed); let within = fract(bed);
  let kind = fract(sin(layer * 12.9898) * 43758.5453); let steep = 1.0 - smoothstep(0.45, 0.85, up);
  let seam = 1.0 - smoothstep(0.0, 0.13, within) * smoothstep(1.0, 0.94, within);
  var dark = mix(lin(52., 45., 38.), lin(138., 122., 101.), smoothstep(0.15, 0.8, shade * 0.75 + n2.g * 0.25)); dark = mix(dark, lin(118., 112., 105.), smoothstep(0.5, 0.75, n4.r) * 0.5);
  dark *= mix(1.0, mix(0.72, 1.2, kind), steep);
  var ochre = mix(lin(104., 82., 60.), lin(186., 160., 124.), smoothstep(0.15, 0.85, shade * 0.7 + n4.g * 0.3)); ochre = mix(ochre, lin(152., 100., 68.), smoothstep(0.5, 0.75, n2.b) * 0.4);
  let soil = smoothstep(0.53, 0.7, n1.r * 0.62 + n2.r * 0.22 + clamp(over / 15.0, 0.0, 1.0) * 0.36 - (1.0 - ao) * 0.25) * smoothstep(2.8, 7.0, over + (n2.g - 0.5) * 3.0);
  var c = mix(dark * mix(0.72, 1.0, smoothstep(1.5, 7.0, over)), ochre, soil); c *= 1.0 - 0.5 * seam * steep * (1.0 - soil * 0.6) * (1.0 - far * 0.5);
  // Lichen on what faces the weather, and rain streaks under the edge.
  c = mix(c, mix(lin(158., 154., 128.), lin(150., 128., 62.), n5.g), smoothstep(0.6, 0.78, n5.r * 0.5 + n3.b * 0.5) * smoothstep(0.1, 0.6, up) * smoothstep(3.0, 5.0, over) * 0.45);
  c = mix(c, lin(206., 200., 184.), smoothstep(0.62, 0.74, n3.g * 0.6 + near.w * 0.4) * smoothstep(0.55, 0.85, up) * smoothstep(1.4, 2.4, over) * (1.0 - smoothstep(5.0, 7.0, over)) * step(tone.y, 0.5) * 0.7);
  // Dry grass and low plants hang over the brow and hold wherever it is not too steep.
  var hold = smoothstep(0.38, 0.72, up + (n2.b - 0.5) * 0.45 + (n3.r - 0.5) * 0.45 + (n5.b - 0.5) * 0.2) * smoothstep(0.42, 0.93, tone.y + (n2.g - 0.5) * 0.35) * smoothstep(2.6, 4.6, over); hold = max(hold, smoothstep(0.93, 1.0, tone.y) * smoothstep(1.8, 3.0, over));
  // Blades and tufts, from the photograph of rough grass, at two sizes so that it still shows from across the bay.
  let blade = around(turf, turfS, p / 1.3, w).g; let tuft = around(turf, turfS, p.zyx / 6.1, w.zyx).g; let fur = 0.25 + 2.1 * mix(tuft, blade, 0.35 + 0.35 * by) + 0.35 * (near.w - 0.5);
  var leaf = mix(mix(lin(70., 74., 44.), lin(104., 104., 62.), n3.b), mix(lin(134., 120., 78.), lin(174., 156., 108.), n3.g), smoothstep(0.36, 0.66, n2.r * 0.55 + n3.r * 0.3 + n4.a * 0.15)) * fur; c = mix(c, mix(lin(54.,58.,58.), lin(140.,144.,138.), smoothstep(0.15,0.82,shade * 0.75 + n2.g * 0.25)), max(bareCoast, 0.0) * 0.82); hold *= mix(1.0, 0.16, max(bareCoast, 0.0)); let basalt = max(-bareCoast, 0.0); c = mix(c, vec3f(dot(c, vec3f(0.3, 0.6, 0.1))) * vec3f(0.42, 0.45, 0.48), basalt * 0.9); leaf *= mix(vec3f(1.0), vec3f(0.55, 0.85, 0.6), basalt); c = mix(c, leaf, hold);
  let wet = smoothstep(1.9, 0.4, over + (n3.a - 0.5) * 1.1); let weed = wet * smoothstep(0.4, 0.62, n3.r) * smoothstep(0.35, 0.8, up);
  c *= mix(1.0, 0.42, wet); c = mix(c, lin(70., 66., 30.) * (0.4 + shade), weed * 0.8); c *= mix(0.28 + 1.44 * shade, 0.75 + 0.5 * shade, hold);
  let bend = (wide.xyz * 1.5 * (1.0 - by * 0.3) + near.xyz * 1.5 * (1.0 - 0.6 * far) + grit.xyz * 1.1 * by) * (1.0 - 0.5 * hold) + vec3f(0.0, (0.5 - within) * 0.55 * steep * (1.0 - soil) * (1.0 - far), 0.0);
  let slick = wet * (1.0 - hold);
  return mat4x4f(vec4f(c, mix(mix(0.92, 0.85, soil), 0.24, slick * (0.4 + 0.6 * n5.a))), vec4f(normalize(N + bend), mix(1.0, ao, 0.9) * mix(0.55, 1.0, near.w)), vec4f(leaf * vec3f(1.0, 1.05, 0.4) * hold * 0.5, mix(0.45, 1.0, slick)), vec4f(0.0));
}`, [TURF, wgslFn(/* wgsl */`
fn sides(t: texture_2d<f32>, s: sampler, p: vec3f, w: vec3f) -> vec4f {
  let x = textureSample(t, s, p.zy).rgb; let y = textureSample(t, s, p.xz).rgb; let z = textureSample(t, s, p.xy).rgb; let a = x.rg * 2.0 - 1.0; let b = y.rg * 2.0 - 1.0; let c = z.rg * 2.0 - 1.0;
  return vec4f(vec3f(0.0, a.y, a.x) * w.x + vec3f(b.x, 0.0, b.y) * w.y + vec3f(c.x, c.y, 0.0) * w.z, dot(vec3f(x.b, y.b, z.b), w));
}`), wgslFn(/* wgsl */`
fn around(t: texture_2d<f32>, s: sampler, p: vec3f, w: vec3f) -> vec4f { return textureSample(t, s, p.zy) * w.x + textureSample(t, s, p.xz) * w.y + textureSample(t, s, p.xy) * w.z; }`)]);

makers({
  cliffs: (_, data) => {
    const { rock, ground, sea, turf: grass, bareCoast } = data as unknown as { turf: Texture; rock: { broad: Texture; close: Texture }; ground: GroundUniforms; sea: number; bareCoast?: boolean }, m = new NaturalMaterial(); m.color = new Color(1, 1, 1);
    const broad = texture(rock.broad), close = texture(rock.close), noise = texture(ground.uNoise.value as Texture), turf = texture(grass);
    const s = ROCK({ p: varying(positionGeometry, 'vRock'), out: varying(normalGeometry, 'vOut'), tone: attribute('tone', 'vec4').xy, eye: cameraPosition, sea: float(sea), bareCoast: float(bareCoast ?? 0), broad, broadS: sampler(broad), close, closeS: sampler(close), noise, noiseS: sampler(noise), turf, turfS: sampler(turf) }).toVar('cliff');
    m.colorNode = vec4(s.element(0).xyz, 1); m.roughnessNode = s.element(0).w; m.metalnessNode = float(0); m.normalNode = transformNormalToView(normalize(s.element(1).xyz)); m.aoNode = s.element(1).w;
    m.throughNode = s.element(2).xyz; m.specularNode = s.element(2).w; m.edgeNode = s.element(2).w;
    // What casts the shadow lies a little inside what is seen, or rock that the sun only grazes would be flecked with its own shade.
    m.castShadowPositionNode = positionLocal.sub(normalLocal.mul(0.18)); return m;
  },
});
