import type { IUniform, Material, MeshStandardMaterial, Texture, Vector3 } from 'three';
import { EnvironmentNode, MeshBasicNodeMaterial } from 'three/webgpu';
import type { CourseData } from '../../course/data';
import type { GroundUniforms } from '../ground';
import { NaturalMaterial, live } from './material';
import { makers } from './ports';
import { skyAt } from './sky';
import {
  type Node, Fn, abs, atan, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, cameraWorldMatrix, cos, cross, dFdx, dFdy, diffuseColor, dot, exp, faceDirection, float, fwidth, instanceColor,
  length, materialColor, max, min, mix, modelViewMatrix, modelWorldMatrix, normalGeometry, normalLocal, normalView, normalViewGeometry, normalize, oneMinus, output, positionGeometry, positionLocal, positionView, positionViewDirection,
  positionWorld, referenceAttribute, sampler, saturate, screenSize, select, sin, smoothstep, step, texture, uniform, uv, varying, vec2, vec3, vec4, wgslFn, floor, fract,
} from './tsl';
import { grain } from './steady';
import { TURF } from './turf';

/** WebGPU versions of the odds and ends of the scene. Each follows the GLSL beside the material it stands for. */

/** Where this instance stands. Three has already applied it to `positionLocal` by the time a material may move a point. */
const placed = (): Node => referenceAttribute('instanceMatrix', 'mat4');
/** Three's own material that keeps a weaker reflection, with everything the standard one holds. */
function natural(from: Material): NaturalMaterial {
  const m = new NaturalMaterial(); for (const key in from) (m as unknown as Record<string, unknown>)[key] = (from as unknown as Record<string, unknown>)[key];
  return m;
}
/** A colour that takes the place of the instance's own as well as the material's, which three would otherwise multiply in afterwards. */
const instead = (colour: Node): Node => vec4(colour.div(max(instanceColor, 1e-4)), 1);
const flatly = (node: Node, name: string): Node => varying(node, name).setInterpolation('flat', 'either');
const unlit = (from: Material): MeshBasicNodeMaterial => {
  const m = new MeshBasicNodeMaterial(); m.transparent = from.transparent; m.depthWrite = from.depthWrite; m.depthTest = from.depthTest; m.side = from.side; return m;
};

// ---------------------------------------------------------------- noise shared by several
const HASH2: Node = wgslFn(/* wgsl */`fn hashTwo(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453); }`);
const NOISE2: Node = wgslFn(/* wgsl */`
fn noiseTwo(p: vec2f) -> f32 { let i = floor(p); var f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hashTwo(i), hashTwo(i + vec2f(1.0, 0.0)), f.x), mix(hashTwo(i + vec2f(0.0, 1.0)), hashTwo(i + vec2f(1.0, 1.0)), f.x), f.y); }`, [HASH2]);

// ---------------------------------------------------------------- balloons
const BAG_PICK: Node = wgslFn(/* wgsl */`
fn bagPick(i: f32, a: vec3f, b: vec3f, c: vec3f) -> vec3f { let k = floor(i + 0.01); let m = k - 3.0 * floor(k / 3.0); return select(select(c, b, m < 1.5), a, m < 0.5); }`);
const BAG_COLOUR: Node = wgslFn(/* wgsl */`
fn bagColour(a: f32, v: f32, style: vec4f, A: vec3f, B: vec3f, C: vec3f) -> vec3f {
  let k = style.x; let n = style.y; let g = floor(a); let zig = abs(fract(a * 0.5) - 0.5) * 2.0;
  if (k < 0.5) { return bagPick(g, A, B, C); }
  if (k < 1.5) { return bagPick(v * 9.0, A, B, C); }
  if (k < 2.5) { return bagPick(a + v * n * 0.55 * style.w, A, B, C); }
  if (k < 3.5) { return bagPick(v * 10.0 + zig * 1.6, A, B, C); }
  if (k < 4.5) { let s = g + floor(v * 13.0); return select(B, A, s - 2.0 * floor(s / 2.0) < 0.5); }
  if (k < 5.5) { let s = floor(a); return select(A, bagPick(1.0 + s - 2.0 * floor(s / 2.0), A, B, C), v > 0.44 && v < 0.62); }
  if (k < 6.5) { let d = abs(v - 0.55) * 4.4 + zig * 0.9; return select(select(A, B, d < 1.35), C, d < 0.75); }
  if (k < 7.5) { return select(select(select(A, C, g - 4.0 * floor(g / 4.0) < 1.0), C, v < 0.42 + zig * 0.1), B, v < 0.3 + zig * 0.1); }
  // The Zia sun, once on each side: a ring with four rays each way.
  let p = vec2f(abs(fract(a / n * 2.0) - 0.5) * 1.57, abs(v - 0.56) * 1.18); let ring = abs(length(p) - 0.115); var rays = 0.0;
  let q = select(p.yx, p.xy, p.x > p.y);
  for (var i = 0; i < 2; i++) { let at = select(0.052, 0.017, i == 0); rays = max(rays, step(abs(q.y - at), 0.0095) * step(0.14, q.x) * step(q.x, select(0.265, 0.31, i == 0))); }
  return mix(A, B, max(rays, step(ring, 0.017)));
}`, [BAG_PICK]);
/** The cloth's colour, and in the second column how many gores a pixel covers and where round its own gore this spot is. */
const BAG: Node = wgslFn(/* wgsl */`
fn bagSkin(bag: vec3f, part: f32, style: vec4f, A: vec3f, B: vec3f, C: vec3f) -> mat4x4f {
  let dx = dpdx(bag); let dy = -dpdy(bag); let wide = length(abs(dx) + abs(dy));
  let gores = style.y; let spin = atan2(bag.z, bag.x) / 6.2831853 + 0.5; let around = spin * gores; let high = clamp((bag.y - 0.27) / 1.1, 0.0, 1.0);
  var colour = vec3f(1.0); var blur = 0.0;
  if (part < 0.5) {
    // Far off, one pixel covers several gores, so it takes their mean.
    blur = wide * max(gores / max(6.2831853 * length(bag.xz), 0.4), 11.0);
    let mean = select(A * 0.76 + B * 0.24, A, style.x > 7.5 || (style.x > 4.5 && style.x < 5.5));
    let near = 0.25 * (bagColour(around, high, style, A, B, C) + bagColour(around + dx.y, high + 0.5 * dx.y, style, A, B, C) + bagColour(around, high + 0.45 * dy.y, style, A, B, C) + bagColour(around, high - 0.45 * dy.y, style, A, B, C));
    var dye = select(mix(near, mean, smoothstep(1.0, 2.2, blur)), mean, blur > 2.2);
    if (high > 0.975) { dye = C; }
    // Tapes run up every seam.
    let seam = abs(fract(around) - 0.5); dye *= 1.0 - 0.22 * smoothstep(0.44, 0.49, seam) * (1.0 - smoothstep(0.1, 0.4, blur));
    colour = dye * 0.62;
  } else if (part < 1.5) {
    colour = select(vec3f(0.07, 0.06, 0.055), mix(vec3f(0.20, 0.115, 0.052), vec3f(0.055, 0.03, 0.018), step(0.8, fract(bag.y * 90.0)) + step(0.056, bag.y)), bag.y < 0.067);
  } else if (part > 2.5) { colour = C * 0.5; }
  return mat4x4f(vec4f(colour, wide * gores), vec4f(fract(around) - 0.5, high, 0.0, 0.0), vec4f(0.0), vec4f(0.0));
}`, [BAG_COLOUR]);

/** The same as LIMP in balloons.ts: an envelope that hangs loose, lies on the ground or flutters. */
const SLACK: Node = wgslFn(/* wgsl */`
fn bagSlack(cut: vec3f, limp: vec4f, own: f32, time: f32) -> vec3f {
  var p = cut; let r = length(p.xz); let up = smoothstep(0.27, 0.45, p.y); let a = atan2(p.z, p.x + 1e-6); let thin = 1.0 - limp.x;
  let folds = sin(a * 9.0 + own * 20.0) * 0.5 + sin(a * 5.0 - p.y * 7.0 + own * 9.0) * 0.5; let k = mix(1.0, limp.x * (1.0 + 0.55 * thin * folds), up); p = vec3f(p.x * k, p.y, p.z * k);
  let t = time * 7.0 + own * 30.0; let blow = limp.z * smoothstep(0.3, 1.3, p.y); p += blow * vec3f(0.05 * sin(t + p.y * 9.0 + a), 0.03 * sin(t * 1.3 + a * 3.0), 0.05 * cos(t * 0.83 + p.y * 11.0 - a));
  let wide = r * limp.x; let lump = 0.10 + 0.09 * sin(p.y * 13.0 + own * 40.0) * sin(p.z * 15.0 + own * 11.0); p.x = mix(p.x, 0.045 - (wide - p.x) * lump, limp.y * up); p.z *= 1.0 + 0.55 * limp.y * up * thin;
  return p;
}`);
const SLACK_NORMAL: Node = wgslFn(/* wgsl */`
fn bagSlope(p: vec3f, n: vec3f, limp: vec4f, own: f32, time: f32, part: f32) -> vec3f {
  if (part > 0.5 || (limp.x > 0.999 && limp.y <= 0.0 && limp.z <= 0.0)) { return n; }
  let side = normalize(vec3f(-n.z + 1e-4, 0.0, n.x)); let rise = cross(n, side); let at = bagSlack(p, limp, own, time);
  let bent = cross(bagSlack(p + rise * 0.02, limp, own, time) - at, bagSlack(p + side * 0.02, limp, own, time) - at); if (dot(bent, bent) < 1e-12) { return n; } return -normalize(bent);
}`, [SLACK]);

// ---------------------------------------------------------------- walls
const STUCCO_WALL: Node = wgslFn(/* wgsl */`
fn stuccoWall(style: f32, spot: vec3f, out: vec3f, dist: f32) -> mat4x4f {
  let made = i32(style + 0.5); var rough = 0.94; var glass = 0.0; let near = 1.0 - smoothstep(20.0, 110.0, dist); var c = vec3f(1.0);
  // Metres across the face and up it.
  let q = select(vec2f(dot(spot.xz, normalize(vec2f(-out.z, out.x) + 1e-5)), spot.y), spot.xz, abs(out.y) > 0.6);
  if (made == 0) {
    // Hand-floated stucco: soft patches, faint runs below the parapet, fine grit up close.
    let patchy = noiseTwo(q * 0.35) * 0.6 + noiseTwo(q * 1.7 + 9.0) * 0.4; let runs = noiseTwo(vec2f(q.x * 2.6, q.y * 0.16));
    c *= 0.86 + 0.2 * patchy + 0.07 * runs + 0.12 * (noiseTwo(q * 26.0) - 0.5) * near;
    c = mix(c, c * vec3f(1.06, 0.97, 0.88), noiseTwo(q * 0.12 + 4.0));
  } else if (made == 1) {
    let row = floor(q.y / 0.24); let shift = hashTwo(vec2f(row, 1.0)); let k = vec2f(q.x / (0.42 + 0.2 * shift) + shift * 3.0, q.y / 0.24); let e = abs(fract(k) - 0.5);
    c *= mix(1.0, 0.7 + 0.55 * hashTwo(floor(k)), 0.4 + 0.6 * near) * (1.0 - 0.5 * smoothstep(0.43, 0.49, max(e.x, e.y)) * near);
  } else if (made == 2) { rough = 0.08; glass = 1.0; c *= 0.7 + 0.9 * step(0.55, hashTwo(floor(q / vec2f(2.05, 4.6)))) * noiseTwo(vec2f(q.x * 9.0, 2.0)); }
  else if (made == 3) { c *= 0.75 + 0.45 * noiseTwo(vec2f(q.x * 3.0, q.y * 40.0)) * near + 0.2 * (1.0 - near); }
  else if (made == 4) { c *= 0.85 + 0.22 * noiseTwo(q * 0.4) + 0.1 * noiseTwo(q * 11.0) * near; }
  return mat4x4f(vec4f(c, rough), vec4f(glass), vec4f(0.0), vec4f(0.0));
}`, [NOISE2]);

const BUILT_TOOLS: Node = wgslFn(/* wgsl */`
fn builtBox(p: vec2f, a: vec2f, b: vec2f, f: vec2f) -> f32 { let w = max(f, vec2f(1e-4)); let q = smoothstep(a - w, a + w, p) * (1.0 - smoothstep(b - w, b + w, p)); return q.x * q.y; }`);
const BUILT_LINE: Node = wgslFn(/* wgsl */`
fn builtLine(v: f32, h: f32, w: f32) -> f32 { return (1.0 - smoothstep(h, h + w, abs(v))) * clamp(h * 3.0 / max(w, 1e-5), 0.0, 1.0); }`);
/** Painted colour and roughness, then the height of the relief, the slopes of the photographed surface and how much is glass. */
const BUILT: Node = wgslFn(/* wgsl */`
fn builtSurface(base: vec3f, q: vec2f, info: vec3f, at: vec3f, dist: f32, plaster: texture_2d<f32>, plasterS: sampler, wood: texture_2d<f32>, woodS: sampler, stone: texture_2d<f32>, stoneS: sampler, ground: texture_2d<f32>, groundS: sampler) -> mat4x4f {
  var rough = 0.92; var glass = 0.0; var relief = 0.0; var slopes = vec2f(0.0);
  let kind = i32(info.x + 0.5); let near = 1.0 - smoothstep(25.0, 90.0, dist); let fq = fwidth(q);
  let grit = mix(1.0, 0.9 + 0.2 * noiseTwo((at.xz + at.y * 1.7) * 9.0), near); let stain = 0.92 + 0.14 * noiseTwo((at.xz + at.y) * 0.5);
  var paint = base * grit * stain;
  let detail = 1.0 - smoothstep(22.0, 75.0, dist);
  // Every picture is read whichever face this is, because WGSL allows no filtered read inside a branch that differs between pixels.
  let pPlaster = textureSample(plaster, plasterS, q / 0.95).xy; let pStone = textureSample(stone, stoneS, q / 1.5).xy;
  let pGround = textureSample(ground, groundS, q / 0.65).b; let pWood = dot(textureSample(wood, woodS, vec2f(q.y / 1.8, q.x / 0.55)).rgb, vec3f(0.2126, 0.7152, 0.0722));
  if (detail > 0.0) {
    if (kind == 1 || kind == 7 || kind == 0) { slopes = (pPlaster * 2.0 - 1.0) * 0.40 * detail; rough = 0.89; }
    else if (kind == 8) { slopes = (pStone * 2.0 - 1.0) * 0.35 * detail; }
    else if (kind == 2 || kind == 3 || kind == 5) { paint *= mix(1.0, 0.82 + 0.36 * pGround, detail); relief += (pGround - 0.5) * 0.0025 * detail; }
    else if (kind == 4 || kind == 14) { paint *= mix(1.0, 0.77 + 0.70 * pWood, detail); relief += (pWood - 0.48) * 0.002 * detail; rough = 0.75; }
  }
  let brick = kind >= 9 && kind <= 12;
  if (brick) {
    // Courses of brick, each a shade of its own, in pale mortar. From further off only the mix of the two is left.
    let course = floor(q.y / 0.076); let c = vec2f(q.x / 0.215 + 0.5 * (course - 2.0 * floor(course / 2.0)), q.y / 0.076);
    let joint = max(builtLine(fract(c.x) - 0.5, 0.028, fq.x / 0.215), builtLine(fract(c.y) - 0.5, 0.075, fq.y / 0.076));
    paint *= mix(1.0, 0.74 + 0.5 * hashTwo(floor(c + vec2f(0.5, 0.0))), detail) * (0.94 + 0.12 * noiseTwo(q * 1.3));
    paint = mix(paint, vec3f(0.50, 0.46, 0.40), 0.55 * joint * detail + 0.10 * (1.0 - detail)); relief -= 0.004 * detail * joint; rough = 0.9;
  }
  if (kind == 1 || kind == 7 || brick) {
    // Splash and dust along the foot of the wall, and shade under the eaves.
    paint *= mix(0.74, 1.0, smoothstep(-0.1, 0.55, q.y)) * mix(1.0, 0.78, smoothstep(info.z - 0.55, info.z, q.y));
    let bays = max(1.0, floor(info.y / 3.6)); let bay = info.y / bays; let storeys = max(1.0, floor(info.z / 2.7 + 0.2)); let tall = info.z / storeys;
    let id = floor(vec2f(q.x / bay, q.y / tall)); let r = vec2f(q.x - (id.x + 0.5) * bay, q.y - id.y * tall);
    let entry = (kind == 7 || kind == 10) && id.y < 0.5 && abs(id.x - floor(bays * 0.5)) < 0.5;
    let seed = hashTwo(id + info.yz); let wide = min(bay * 0.36, 0.55 + 0.5 * step(0.45, seed));
    let mid = q.x - info.y * 0.5;
    if ((kind == 11 || kind == 12) && q.y < tall) {
      // Garage doors of four rows of panels, or glass doors that slide.
      let wide2 = select(min(1.8, info.y * 0.4), select(min(1.35, info.y * 0.44), 2.45, info.y > 5.4), kind == 11); let high = min(2.15, info.z - 0.2); let r2 = vec2f(mid, q.y);
      let frame = builtBox(r2, vec2f(-wide2 - 0.12, 0.0), vec2f(wide2 + 0.12, high + 0.12), fq); let pane = builtBox(r2, vec2f(-wide2, 0.03), vec2f(wide2, high), fq);
      let trim = vec3f(0.70, 0.67, 0.60); paint = mix(paint, trim, frame); slopes *= 1.0 - frame; relief += detail * (0.009 * frame - 0.02 * pane);
      if (kind == 11) {
        let p2 = vec2f(mid / 0.61, q.y / (high / 4.0)); let f = abs(fract(p2) - 0.5); let groove = max(builtLine(fract(p2.y + 0.5) - 0.5, 0.02, fq.y / (high / 4.0)), 0.5 * (1.0 - smoothstep(0.0, 0.08, abs(max(f.x * 0.9, f.y) - 0.36))));
        paint = mix(paint, vec3f(0.76, 0.73, 0.66) * (1.0 - 0.35 * groove * max(detail, 0.35)), pane); rough = mix(rough, 0.55, pane);
      } else {
        let bars = max(builtLine(mid, 0.05, fq.x), builtLine(abs(mid) - wide2, 0.05, fq.x)); let inside = mix(vec3f(0.025, 0.030, 0.034), vec3f(0.17, 0.16, 0.14), smoothstep(0.3, 0.95, noiseTwo(vec2f(q.x * 3.0, 2.0)))) * (1.0 - 0.5 * smoothstep(high - 0.3, high, q.y));
        paint = mix(paint, mix(inside, trim, bars), pane); glass = pane * (1.0 - bars); rough = mix(rough, 0.1, glass);
      }
    } else if (id.y >= 0.0 && id.y < storeys && info.y > 1.9 && (entry || seed > 0.16)) {
      let lo = select(vec2f(-wide, 0.95), vec2f(-0.55, 0.0), entry); let hi = select(vec2f(wide, min(2.15, tall - 0.35)), vec2f(0.55, 2.1), entry);
      let frame = builtBox(r, lo - 0.1, hi + 0.1, fq); let pane = builtBox(r, lo, hi, fq);
      let trim = mix(vec3f(0.72, 0.69, 0.62), base * 0.6, step(0.5, hashTwo(info.yz)));
      paint = mix(paint, trim, frame);
      slopes *= 1.0 - frame; relief += detail * (0.009 * frame - 0.017 * pane);
      if (entry) { paint = mix(paint, vec3f(0.16, 0.10, 0.07) * (0.85 + 0.3 * noiseTwo(r * vec2f(30.0, 2.0))) * (1.0 - 0.4 * builtBox(r, vec2f(-0.36, 1.2), vec2f(0.36, 1.9), fq)), pane); }
      else {
        let bars = max(builtLine(r.x, 0.022, fq.x), builtLine(r.y - (lo.y + hi.y) * 0.5, 0.018, fq.y) * step(0.5, seed));
        let curtain = smoothstep(0.35, 0.95, abs(r.x) / wide + 0.25 * noiseTwo(vec2f(r.x * 22.0, 1.0)));
        var inside = mix(vec3f(0.020, 0.024, 0.028), vec3f(0.20, 0.19, 0.17), curtain * step(0.35, fract(seed * 7.0)));
        // The reveal throws a shadow along the top of the glass.
        inside *= 1.0 - 0.6 * smoothstep(hi.y - 0.22, hi.y - 0.05, r.y);
        paint = mix(paint, mix(inside, trim, bars), pane);
        glass = pane * (1.0 - bars); rough = mix(rough, 0.12, glass); relief += detail * 0.012 * pane * bars;
      }
      paint *= 1.0 - 0.45 * builtBox(r, vec2f(lo.x - 0.1, lo.y - 0.2), vec2f(hi.x + 0.1, lo.y - 0.12), fq) * select(1.0, 0.0, entry);
    }
  } else if (kind == 2) {
    let row = floor(q.y / 0.19); let half = row - 2.0 * floor(row / 2.0); let across = q.x / 0.31 + 0.5 * half; let tab = floor(across);
    relief -= 0.006 * detail * builtLine(fract(q.y / 0.19) - 0.06, 0.09, fq.y / 0.19);
    paint *= mix(1.0, 0.8 + 0.42 * hashTwo(vec2f(row, tab)), 0.85 * near + 0.1) * (1.0 - 0.4 * builtLine(fract(q.y / 0.19) - 0.06, 0.07, fq.y / 0.19)) * (1.0 - 0.25 * builtLine(fract(across) - 0.5, 0.04, fq.x / 0.31));
  } else if (kind == 3) { paint *= 0.85 + 0.3 * noiseTwo(q * 14.0) * near; }
  else if (kind == 4) { let f = fract(q.x / 0.15) - 0.5; relief -= 0.003 * detail * builtLine(f, 0.06, fq.x / 0.15); let board = floor(q.x / 0.15); paint *= (0.78 + 0.4 * hashTwo(vec2f(board, 3.0))) * (0.9 + 0.2 * noiseTwo(vec2f(q.x * 60.0, q.y * 3.0)) * near) * (1.0 - 0.7 * builtLine(f, 0.05, fq.x / 0.15)); }
  else if (kind == 5) { paint *= 0.82 + 0.36 * hashTwo(floor(q * 60.0)) * near + 0.18 * (1.0 - near); }
  else if (kind == 6) { paint *= 0.7 + 0.6 * noiseTwo(q * 23.0) * noiseTwo(q * 3.0 + 4.0) + 0.2; }
  else if (kind == 8) {
    let row = floor(q.y / 0.28); let shift = hashTwo(vec2f(row, 1.0)) * 0.5; let k = vec2f(q.x / 0.55 + shift, q.y / 0.28); let wx = fq.x / 0.55; let wy = fq.y / 0.28;
    relief -= 0.008 * detail * max(builtLine(fract(k.x) - 0.03, 0.04, wx), builtLine(fract(k.y) - 0.05, 0.06, wy));
    paint *= (0.75 + 0.45 * hashTwo(floor(k))) * (1.0 - 0.5 * max(builtLine(fract(k.x) - 0.03, 0.03, wx), builtLine(fract(k.y) - 0.05, 0.05, wy)));
  }
  else if (kind == 13) { let lap = fract(q.y / 0.19); paint *= 1.0 - 0.32 * builtLine(lap - 0.06, 0.09, fq.y / 0.19) * max(near, 0.2); relief += 0.006 * detail * (1.0 - lap); rough = 0.8; }
  else if (kind == 14) {
    // Upright boards, weathered each in its own way, with the cut tops and the shade between them.
    let board = floor(q.x / 0.142); let f = fract(q.x / 0.142) - 0.5;
    paint *= (0.74 + 0.5 * hashTwo(vec2f(board, info.y))) * (1.0 - 0.6 * (1.0 - smoothstep(0.0, 0.05, 0.5 - abs(f))) * near) * mix(0.72, 1.0, smoothstep(0.0, 0.5, q.y)) * (1.0 - 0.25 * smoothstep(info.z - 0.06, info.z, q.y)); rough = 0.9;
  } else if (kind == 15) {
    // Pool water over a painted floor, with light playing on it.
    let net = 1.0 - abs(noiseTwo(q * 2.3) * 2.0 - 1.0); paint = base * (0.82 + 0.45 * pow(net, 5.0) * near); glass = 0.7; rough = 0.09; relief += 0.012 * noiseTwo(q * 3.1) * detail;
  }
  return mat4x4f(vec4f(paint, rough), vec4f(relief, slopes, glass), vec4f(0.0), vec4f(0.0));
}`, [NOISE2, BUILT_TOOLS, BUILT_LINE]);
/** Raises the relief and lays the photographed slopes on a normal, in view space. Screen y runs downward here, hence the signs. */
const BUILT_NORMAL: Node = wgslFn(/* wgsl */`
fn builtNormal(n0: vec3f, p: vec3f, uv: vec2f, height: f32, slopes: vec2f) -> vec3f {
  var n = n0; let dp0 = dpdx(p); let dp1 = -dpdy(p);
  let r0 = cross(dp1, n); let r1 = cross(n, dp0); let det = dot(dp0, r0);
  let grad = sign(det) * (dpdx(height) * r0 - dpdy(height) * r1);
  if (abs(det) > 1e-10) { n = normalize(abs(det) * n - grad); }
  // Derivative tangent frame: each face has metre UVs already, including the roof slopes.
  let s0 = dpdx(uv); let s1 = -dpdy(uv); let a = cross(dp1, n); let b = cross(n, dp0); let t = a * s0.x + b * s1.x; let u = a * s0.y + b * s1.y;
  let k = inverseSqrt(max(1e-12, max(dot(t, t), dot(u, u))));
  return normalize(mat3x3f(t * k, u * k, n) * normalize(vec3f(slopes, 1.0)));
}`);

// ---------------------------------------------------------------- the land out to the horizon
const SHORE_COLOUR: Node = wgslFn(/* wgsl */`
fn shoreColour(p: vec2f, y: f32, ordinary: vec3f, ocean: f32, axis: vec2f, noise: texture_2d<f32>, noiseS: sampler) -> vec3f {
  let q = vec2f(dot(p, axis), dot(p, vec2f(-axis.y, axis.x)));
  let damp = textureSample(noise, noiseS, turned(q, 0.985, 0.172) / vec2f(16.3, 103.7) + vec2f(0.13, 0.49));
  let stain = textureSample(noise, noiseS, turned(q, 0.98, 0.20) / vec2f(43.7, 193.1) + vec2f(0.31, 0.72));
  let runnel = textureSample(noise, noiseS, (q + (stain.gr - 0.5) * vec2f(28.0, 74.0)) / vec2f(7.37, 37.3));
  if (ocean < 0.5) { return ordinary; }
  let tone = smoothstep(0.20, 0.81, stain.r * 0.56 + runnel.g * 0.44);
  let dry = mix(lin(166., 155., 136.), lin(201., 189., 164.), tone); let dark = mix(lin(94., 100., 97.), lin(145., 137., 120.), tone);
  let wet = 1.0 - smoothstep(0.3, 2.85, y + (damp.r - 0.5) * 1.25 + (damp.a - 0.5) * 0.48);
  let silt = smoothstep(0.61, 0.77, runnel.b * 0.67 + stain.b * 0.33) * wet;
  return mix(dry, dark, wet) * (0.86 + 0.30 * runnel.r) * (1.0 - silt * 0.30);
}`, [TURF]);

/** The same choices of land as render/scenery.ts makes, in the same order. `kinds` holds bare edge, grassland, coast and pinon; `river` is empty except by the Rio Grande. */
const horizonLand = (river: [string, string][] | null): Node => wgslFn(/* wgsl */`
fn horizonLand(land: vec3f, lie: vec4f, up0: f32, eye: vec3f, window: vec4f, flags: vec4f, kinds: vec4f, ocean: f32, axis: vec2f, tide: f32, noise: texture_2d<f32>, noiseS: sampler) -> vec4f {
  let p = land.xz;
  let inside = all(p > window.xy) && all(p < window.zw);
  let r = length(max(max(window.xy - p, p - window.zw), vec2f(0.0)));
  let uLinks = flags.x; let uForest = flags.z; let uShore = flags.w; let uBare = kinds.x; let uGrassland = kinds.y; let uCoast = kinds.z; let uPinon = kinds.w;
  let n3 = textureSample(noise, noiseS, turned(p, 0.93, 0.36) / 3137.0 + vec2f(0.19, 0.37));
  let drift = (n3.rg - 0.5) * 680.0;
  let n2 = textureSample(noise, noiseS, turned(p + drift, 0.67, -0.74) / 473.0 + vec2f(0.31, 0.63));
  let local = p + drift * 0.44 + (n2.gb - 0.5) * 63.0;
  let q1 = turned(local, 0.80, 0.60) / 59.7; let n1 = freely(noise, noiseS, q1, max(length(dpdx(q1)), length(dpdy(q1)))); let q4 = (local + (n1.ba - 0.5) * 13.0) / 9.71 + vec2f(0.71, 0.23); let n4 = freely(noise, noiseS, q4, max(length(dpdx(q4)), length(dpdy(q4))));
  let fineG = textureSample(noise, noiseS, p / 3.7).g;
  if (inside) { discard; }
  let turf = mix(lin(82., 108., 44.), lin(118., 132., 62.), n1.r);
  let town = mix(lin(150., 134., 106.), lin(108., 112., 80.), smoothstep(0.35, 0.65, n1.g * 0.5 + n2.g * 0.5));
  let mesa = mix(lin(164., 142., 108.), lin(132., 124., 88.), n3.r);
  let rock = mix(lin(142., 118., 100.), lin(172., 150., 132.), n2.b * 0.6 + n1.b * 0.4);
  let wood = mix(lin(52., 64., 44.), lin(86., 92., 64.), n2.r);
  var c = mix(turf, town, max(uBare, smoothstep(60.0, 260.0, r + (n2.a - 0.5) * 240.0)));
  // Desert hills are dotted with junipers.
  let dots = mix(smoothstep(0.58, 0.64, n4.b * 0.7 + n1.a * 0.3) * 0.9, 0.22 + 0.3 * n1.g, smoothstep(200.0, 900.0, distance(land, eye)));
  c = mix(c, mix(lin(162., 136., 106.), lin(58., 64., 46.), dots), uBare * (1.0 - smoothstep(6000.0, 14000.0, r)));
  c = mix(c, mesa, (1.0 - uBare * 0.6) * smoothstep(2500.0, 6500.0, r));
  if (uGrassland > 0.5) {
    // Rolling prairie by the course, then pasture and wheat in squares of half a mile, with lines of trees between them.
    let field = p / 805.0; let f = abs(fract(field) - 0.5); let id = floor(field); let pick = fract(sin(dot(id, vec2f(12.9898, 78.233))) * 43758.5453);
    var crop = select(select(select(lin(156., 146., 88.), lin(146., 126., 94.), pick < 0.8), lin(112., 122., 62.), pick < 0.6), lin(196., 172., 112.), pick < 0.35);
    crop = mix(crop, lin(62., 72., 42.), smoothstep(0.478, 0.488, max(f.x, f.y)) * 0.8 * smoothstep(0.3, 0.6, n2.g));
    c = mix(prairieColor(0.8, n1, n2, n4, flags), crop, smoothstep(700.0, 1300.0, r));
  }
  if (uPinon > 0.5) {
    // Junipers and pinons, plant by plant close by and a dark cover from afar, thinning to grassland down in the valley and closing to fir and pine up the mountain.
    let thick = 0.5 + 0.35 * n2.g + 0.25 * (n3.g - 0.5); let plant = smoothstep(0.62 - 0.26 * thick, 0.68 - 0.26 * thick, n4.b * 0.6 + n1.a * 0.4);
    let tree = mix(plant, thick * 0.92, smoothstep(250.0, 900.0, distance(land, eye)));
    let soil = mix(lin(136., 108., 82.), lin(168., 140., 108.), n1.g); let brush = mix(lin(46., 53., 34.), lin(78., 84., 56.), n1.r);
    c = mix(mix(soil, lin(176., 158., 116.), smoothstep(-40.0, -160.0, land.y)), brush, tree * (1.0 - 0.8 * smoothstep(-50.0, -170.0, land.y)));
    c = mix(c, mix(lin(34., 46., 32.), lin(62., 74., 48.), n2.r * 0.6 + n1.r * 0.4), smoothstep(120.0, 380.0, land.y + (n2.b - 0.5) * 160.0) * 0.94);
  }
  ${river ? `{
    // Early in October the wood along the river is part green and part gold.
    var river = array<vec2f, ${river.length}>(${river.map(([x, z]) => `vec2f(${x}, ${z})`).join(', ')}); var bank = 1e9;
    for (var i = 1; i < ${river.length}; i++) { let a = p - river[i - 1]; let b = river[i] - river[i - 1]; bank = min(bank, length(a - b * clamp(dot(a, b) / dot(b, b), 0.0, 1.0))); }
    let leaves = mix(lin(96., 108., 46.), lin(204., 158., 42.), smoothstep(0.35, 0.65, n2.g * 0.6 + n1.r * 0.4)) * (0.7 + 0.6 * n4.g);
    c = mix(c, leaves, 0.9 * (1.0 - smoothstep(260.0, 520.0, bank + (n2.r - 0.5) * 420.0)));
  }` : ''}
  if (uForest > 0.5) {
    // Oak woods over the hills, crown by crown close by, with pasture and streets let into them further out.
    let crown = smoothstep(0.3, 0.7, n4.r * 0.6 + fineG * 0.4);
    let oaks = mix(lin(38., 50., 26.), lin(84., 98., 50.), crown) * (0.85 + 0.3 * n1.g);
    let open = mix(mix(lin(112., 124., 66.), lin(150., 146., 94.), n1.b), town, smoothstep(0.45, 0.6, n3.g));
    c = mix(oaks, open, smoothstep(0.52, 0.6, n2.b * 0.55 + n3.r * 0.45) * smoothstep(300.0, 900.0, r) * 0.9);
  }
  let beachAt = land.y - tide; let pale = mix(lin(206., 190., 154.), lin(222., 208., 176.), n1.r);
  if (uShore > 0.5) {
    // Pine and cypress forest over the hills, with beaches, houses and more golf where the map has them.
    let pines = mix(lin(34., 50., 36.), lin(70., 88., 56.), smoothstep(0.3, 0.7, n4.r * 0.6 + n1.g * 0.4)) * (0.85 + 0.3 * n2.g);
    c = mix(turf, pines, smoothstep(30.0, 160.0, r));
    c = mix(c, turf * 0.95, (1.0 - min(lie.x + lie.y + lie.z + lie.w, 1.0)) * (1.0 - smoothstep(40.0, 200.0, r)));
    c = mix(c, town * 0.9, smoothstep(0.35, 0.65, lie.w) * 0.6);
    c = mix(c, shoreColour(p, beachAt, lin(206., 190., 156.), ocean, axis, noise, noiseS), smoothstep(0.35, 0.65, lie.x));
  } else if (uCoast * uLinks > 0.5) {
    // The Oregon coast: dark forest of spruce, fir and pine to the hills, dune grass and more golf beside the course, and one long beach.
    let firs = mix(lin(30., 46., 32.), lin(68., 86., 54.), smoothstep(0.3, 0.7, n4.r * 0.6 + n1.g * 0.4)) * (0.82 + 0.36 * n2.g);
    let dune = mix(lin(116., 122., 70.), lin(182., 166., 112.), smoothstep(0.35, 0.65, n1.b * 0.6 + n2.b * 0.4));
    c = mix(dune, firs, smoothstep(50.0, 210.0, r + (n2.r - 0.5) * 160.0)); c = mix(c, dune, smoothstep(0.66, 0.74, n2.b * 0.55 + n3.r * 0.45) * 0.7);
    c = mix(c, firs, smoothstep(0.35, 0.65, lie.y)); c = mix(c, mix(firs, lin(134., 128., 116.), n4.g), smoothstep(0.35, 0.65, lie.w) * 0.7);
  if (uCoast > 1.5) {
    // Below the Mournes: small green fields between hedges, a dark forest on the lower slopes, then heather moor and pale screes above it.
    let q = p / 190.0 + (n3.rg - 0.5) * 0.7; let f = abs(fract(q) - 0.5); let pick = fract(sin(dot(floor(q), vec2f(12.9898, 78.233))) * 43758.5453);
    let field = mix(mix(lin(88., 122., 54.), lin(122., 140., 74.), pick), lin(54., 66., 40.), smoothstep(0.44, 0.47, max(f.x, f.y)) * 0.8);
    let moor = mix(mix(lin(66., 50., 46.), lin(92., 70., 60.), n1.g), lin(98., 100., 56.), smoothstep(0.40, 0.60, n2.b * 0.5 + n3.g * 0.3 + n4.r * 0.2));
    c = mix(field, dune, smoothstep(420.0, 120.0, r) * step(lie.z + lie.y + lie.w, 0.5)); c = mix(c, firs, smoothstep(0.35, 0.65, lie.y));
    c = mix(c, firs, smoothstep(45.0, 80.0, land.y + (n2.r - 0.5) * 60.0) * smoothstep(0.34, 0.5, n3.b * 0.5 + n2.g * 0.5 + 0.12)); c = mix(c, moor, smoothstep(150.0, 230.0, land.y + (n2.g - 0.5) * 120.0));
    c = mix(c, lin(146., 140., 134.), smoothstep(380.0, 800.0, land.y + (n2.b - 0.5) * 260.0) * smoothstep(0.46, 0.62, n1.b * 0.5 + n4.g * 0.5) * 0.4);
    c = mix(c, mix(lin(128., 126., 116.), lin(168., 164., 154.), n4.g), smoothstep(0.35, 0.65, lie.w) * 0.75);
  }
    c = mix(c, shoreColour(p, beachAt, pale, ocean, axis, noise, noiseS), max(smoothstep(0.35, 0.65, lie.x), smoothstep(5.0, 2.5, beachAt) * step(r, 6000.0)));
  } else if (uCoast > 0.5) {
    // The end of Long Island: oak and pine woods with fields, houses and beach let into them.
    let crown = smoothstep(0.3, 0.7, n4.r * 0.6 + fineG * 0.4);
    let oaks = mix(lin(40., 56., 30.), lin(86., 104., 54.), crown) * (0.85 + 0.3 * n1.g);
    let open = mix(lin(120., 128., 66.), lin(174., 156., 100.), smoothstep(0.35, 0.65, n1.b * 0.6 + n2.b * 0.4));
    c = mix(oaks, open, smoothstep(0.56, 0.64, n2.b * 0.55 + n3.r * 0.45) * 0.85);
    c = mix(c, oaks, smoothstep(0.35, 0.65, lie.y));
    c = mix(c, mix(lin(96., 108., 70.), lin(140., 134., 122.), n4.g), smoothstep(0.35, 0.65, lie.w));
    c = mix(c, shoreColour(p, beachAt, mix(lin(206., 190., 154.), lin(226., 212., 180.), n1.r), ocean, axis, noise, noiseS), smoothstep(0.35, 0.65, lie.x));
  }
  if (uLinks * (1.0 - uCoast) > 0.5) {
    // Fife: small fields of barley, stubble and grass between hedges, dark woods, and slate roofs in the town.
    let field = turned(p, 0.88, 0.47) / vec2f(310.0, 230.0) + (n3.rg - 0.5) * 0.5; let f = abs(fract(field) - 0.5); let id = floor(field); let pick = fract(sin(dot(id, vec2f(12.9898, 78.233))) * 43758.5453);
    var crop = select(select(select(lin(140., 118., 88.), lin(120., 134., 72.), pick < 0.82), lin(98., 122., 58.), pick < 0.62), lin(190., 170., 108.), pick < 0.3);
    crop = mix(crop, lin(54., 66., 40.), smoothstep(0.465, 0.485, max(f.x, f.y)) * 0.85);
    let grass = mix(turf, lin(168., 156., 104.), smoothstep(0.35, 0.7, n2.b * 0.6 + n1.g * 0.4) * 0.6);
    c = mix(grass, shoreColour(p, beachAt, pale, ocean, axis, noise, noiseS), smoothstep(0.35, 0.65, lie.x));
    c = mix(c, wood * 0.75, smoothstep(0.35, 0.65, lie.y)); c = mix(c, crop, smoothstep(0.35, 0.65, lie.z)); c = mix(c, mix(lin(96., 104., 72.), lin(122., 118., 110.), n4.g), smoothstep(0.35, 0.65, lie.w));
  }
  let up = land.y; let steep = 1.0 - smoothstep(0.62, 0.86, up0 + (n2.g - 0.5) * 0.2);
  if (uLinks + uPinon < 0.5 && uShore < 0.5) { c = mix(c, mix(rock, wood, smoothstep(0.35, 0.7, n2.r + (n1.a - 0.5) * 0.7)), smoothstep(260.0, 520.0, up)); }
  c = mix(c, wood, smoothstep(850.0, 1250.0, up + (n2.b - 0.5) * 500.0) * 0.85 * (1.0 - uPinon));
  c = mix(c, rock, steep * smoothstep(330.0, 600.0, up) * select(1.0, 0.25, uCoast > 1.5) * (1.0 - 0.6 * uPinon));
  return vec4f(c * (0.82 + 0.36 * n4.r), 1.0);
}`, [TURF, SHORE_COLOUR]);

// ---------------------------------------------------------------- town, water, rock
const TOWN: Node = wgslFn(/* wgsl */`
fn townFace(base: vec3f, box: vec3f, size: vec3f, face: vec3f, pitched: f32, eaves: f32) -> vec3f {
  if (pitched > 0.5 && face.y > 0.3) { return select(vec3f(0.095, 0.105, 0.125) * (0.8 + 0.6 * fract(size.y * 9.1)), vec3f(0.19, 0.080, 0.048), fract(size.x * 7.13 + size.z * 3.7) < 0.16); }
  if (face.y > 0.5) { return mix(base, vec3f(0.42, 0.38, 0.33), 0.7); }
  // Windows and a shadow line under the parapet.
  let along = select(box.x * size.x, box.z * size.z, abs(face.x) > 0.5);
  let cell = vec2f(fract(along / 3.4 + 0.5), fract(box.y * size.y / 3.1));
  let w = step(0.3, cell.x) * step(cell.x, 0.68) * step(0.32, cell.y) * step(cell.y, 0.72) * step(box.y * size.y, size.y * eaves - 0.8);
  return mix(base, vec3f(0.07, 0.085, 0.1), w * 0.85);
}`);
const FALL_NOISE: Node = wgslFn(/* wgsl */`fn fallHash(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(41.3, 289.1))) * 43758.5453); }`);
const FALL_WATER: Node = wgslFn(/* wgsl */`
fn fallNoise(p: vec2f) -> f32 { let i = floor(p); var f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(fallHash(i), fallHash(i + vec2f(1.0, 0.0)), f.x), mix(fallHash(i + vec2f(0.0, 1.0)), fallHash(i + vec2f(1.0, 1.0)), f.x), f.y); }`, [FALL_NOISE]);
const FALL_SHEET: Node = wgslFn(/* wgsl */`
fn fallSheet(run: vec2f, steep: f32, flow: f32) -> vec4f {
  let streak = fallNoise(vec2f(run.x * 9.0, run.y * 1.6 - flow * 3.4)) * 0.6 + fallNoise(vec2f(run.x * 23.0, run.y * 3.0 - flow * 5.2)) * 0.4;
  let white = smoothstep(0.1, 0.5, steep) * smoothstep(0.25, 0.7, streak + 0.12);
  return vec4f(mix(vec3f(0.10, 0.17, 0.16), vec3f(0.86, 0.9, 0.92), white), mix(0.45, 0.95, white));
}`, [FALL_WATER]);
const SILK_HASH: Node = wgslFn(/* wgsl */`fn silkHash(q: vec2f) -> f32 { var p = fract(q * vec2f(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }`);
const SILK_NOISE: Node = wgslFn(/* wgsl */`
fn silkNoise(p: vec2f) -> f32 { let i = floor(p); var f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(silkHash(i), silkHash(i + vec2f(1.0, 0.0)), f.x), mix(silkHash(i + vec2f(0.0, 1.0)), silkHash(i + vec2f(1.0, 1.0)), f.x), f.y) * 2.0 - 1.0; }`, [SILK_HASH]);
const SILK: Node = wgslFn(/* wgsl */`
fn silkWater(fall: vec4f, flow: f32) -> vec4f {
  let down = fall.z * 1.25 - flow * 3.6; let x = fall.y; let foam = max(fall.w, 0.0);
  let nA = silkNoise(vec2f(x * 2.2, down * 0.2 + flow * 0.11)); let nB = silkNoise(vec2f(x * 5.3, down * 0.5 + 4.7));
  let nC = silkNoise(vec2f(x * 1.1 + 17.0, down * 0.9)) * 0.37 + silkNoise(vec2f(x * 2.3, down * 1.9)) * 0.18; let nD = silkNoise(vec2f(x * 11.4, down * 1.35 + 8.3));
  let streak = smoothstep(0.22, 0.66, (nA * 0.44 + nB * 0.3 + nC * 0.26 + nD * 0.2) * 0.75 + 0.5);
  let clump = smoothstep(0.22, 0.8, (silkNoise(vec2f(x * 1.25 + 0.37, down * 0.22 + 1.7)) * 0.6 + silkNoise(vec2f(x * 0.45 + 5.0, fall.z * 0.5)) * 0.4) * 0.9 + 0.5);
  let thick = clamp(streak * (clump * 0.6 + 0.52) * 1.12, 0.0, 1.0);
  let churn = smoothstep(0.5, 1.0, foam) * smoothstep(0.0, 0.55, silkNoise(vec2f(x * 4.0, down * 2.2 + flow * 1.3))) * clump;
  let pale = clamp(thick * 1.15 + foam * 0.18 + churn, 0.0, 1.0);
  let gap = mix(vec3f(0.52, 0.63, 0.72), vec3f(0.74, 0.83, 0.9), foam * 0.6);
  let colour = mix(gap, mix(vec3f(0.76, 0.84, 0.9), vec3f(1.0, 0.99, 0.96), pale), pale);
  let across = fall.x + nA * 0.06;
  let edge = smoothstep(0.0, 0.16, across) * (1.0 - smoothstep(0.84, 1.0, across));
  let threads = mix(mix(0.14, 0.3, foam), mix(0.8, 0.97, foam), thick * 0.9 + clump * 0.1);
  return vec4f(colour, clamp(threads * (0.55 + 0.6 * clump) + churn * 0.45, 0.0, 0.96) * edge * clamp(1.0 + fall.w, 0.0, 1.0));
}`, [SILK_NOISE]);
const ROCK_NOISE: Node = wgslFn(/* wgsl */`fn graniteHash(p: vec3f) -> f32 { return fract(sin(dot(p, vec3f(12.99, 78.23, 37.72))) * 43758.5453); }`);
const ROCK_VALUE: Node = wgslFn(/* wgsl */`
fn graniteNoise(p: vec3f) -> f32 { let i = floor(p); var f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(graniteHash(i), graniteHash(i + vec3f(1.0, 0.0, 0.0)), f.x), mix(graniteHash(i + vec3f(0.0, 1.0, 0.0)), graniteHash(i + vec3f(1.0, 1.0, 0.0)), f.x), f.y),
    mix(mix(graniteHash(i + vec3f(0.0, 0.0, 1.0)), graniteHash(i + vec3f(1.0, 0.0, 1.0)), f.x), mix(graniteHash(i + vec3f(0.0, 1.0, 1.0)), graniteHash(i + 1.0), f.x), f.y), f.z); }`, [ROCK_NOISE]);
const GRANITE: Node = wgslFn(/* wgsl */`
fn graniteTone(p: vec3f, base: vec3f) -> vec3f {
  let broad = graniteNoise(p * 1.7); let fine = graniteNoise(p * 9.0); let grain = graniteNoise(p * 31.0);
  var c = base * (0.55 + 0.4 * broad + 0.35 * fine + 0.35 * (grain - 0.5));
  c = mix(c, vec3f(0.2, 0.22, 0.14), smoothstep(0.62, 0.74, graniteNoise(p * 2.6 + 11.0)) * 0.6);
  return c * (1.0 - 0.45 * smoothstep(0.06, 0.0, abs(graniteNoise(p * vec3f(1.1, 4.0, 1.1)) - 0.5)));
}`, [ROCK_VALUE]);

type Live = Record<string, IUniform>;
type Skylit = { setupEnvironment(builder: { environmentNode: never }): unknown };
makers({
  flag: (_, data, { like }) => {
    const { time, wind, checks } = data as unknown as Live, m = like() as never as NaturalMaterial, t = live(time, 'float'), blow = live(wind, 'float');
    // A travelling fold with secondary diagonal creases; the hoist remains attached to the pole.
    const clothAt = Fn(([p]: Node[]) => {
      const k = p.x.div(0.5), w = blow.add(0.4), main = sin(p.x.mul(13).sub(t.mul(blow.mul(7).add(5))).add(p.y.mul(2.5))), wrinkle = sin(p.x.mul(24).add(p.y.mul(12)).sub(t.mul(blow.mul(2).add(3))));
      return vec3(p.x.mul(mix(0.45, 1, blow)), p.y.sub(k.mul(k).mul(0.3).mul(oneMinus(blow))).sub(k.mul(0.012).mul(sin(p.x.mul(9).sub(t.mul(5))))), p.z.add(k.mul(w).mul(main.mul(0.05).add(wrinkle.mul(0.01)))));
    });
    m.positionNode = Fn(() => {
      const p = positionGeometry, at = clothAt(p).toVar();
      normalLocal.assign(normalize(cross(clothAt(p.add(vec3(0.001, 0, 0))).sub(at), clothAt(p.add(vec3(0, 0.001, 0))).sub(at))));
      return at;
    })();
    const v = varying(positionGeometry.xy, 'vCloth'), thread = v.mul(1100), weave = sin(thread.x).mul(sin(thread.y)).mul(exp(max(fwidth(thread.x), fwidth(thread.y)).negate())), hem = max(smoothstep(0.485, 0.498, v.x), smoothstep(0.155, 0.167, abs(v.y)));
    const square = v.mul(vec2(10, 11.76)).add(40).floor(), cloth = mix(materialColor.rgb, vec3(0.86), live(checks, 'float').mul(square.x.add(square.y).mod(2)));
    m.colorNode = vec4(cloth.mul(weave.mul(0.045).add(0.96)).mul(oneMinus(hem.mul(0.14))), 1);
    return m;
  },
  tracer: (from, data) => {
    const { uOpacity, uColour } = data as unknown as Live, m = unlit(from); m.fog = false;
    m.colorNode = live(uColour, 'color'); m.opacityNode = varying(attribute('aFade', 'float'), 'vF').mul(live(uOpacity, 'float'));
    return m;
  },
  // Distant balls keep a little size, or they would flicker in and out of the grass.
  litter: (_, __, { like }) => {
    const m = like() as never as NaturalMaterial, at = placed().element(3).xyz, grow = at.distance(cameraPosition).div(24).clamp(1, 3.2);
    m.positionNode = at.add(positionLocal.sub(at).mul(grow));
    return m;
  },
  // The cups are cut out of the carpet, so a ball can be seen to drop.
  carpet: (_, data, { like }) => {
    const m = like() as never as NaturalMaterial, from = varying(positionGeometry.xz.sub(attribute('aCup', 'vec2')), 'vCup');
    m.maskNode = dot(from, from).greaterThanEqual((data as unknown as { hole: number }).hole ** 2);
    return m;
  },
  scrub: (from) => {
    const m = natural(from);
    // Leaves are lit by the way their clump faces, from whichever side they are seen.
    m.normalNode = normalViewGeometry; m.specularNode = float(0.3); m.edgeNode = float(0.1); m.throughNode = diffuseColor.rgb.mul(0.35);
    return m;
  },
  gorse: (from, data) => {
    const { map, focus } = data as unknown as { map: Texture; focus: IUniform }, m = natural(from); m.map = null; m.alphaTest = 0;
    const at = varying(uv(), 'vSpray'), pic = texture(map, at).bias(-0.5).toVar(), shrunk = length(fwidth(at.mul((map.image as ImageBitmap).width))).toVar(), grit = grain();
    // Crisp shoots close by. Smaller than a pixel, the picture's own blur stands for the share of light that gets through.
    const cut = pic.a.sub(0.42).div(max(fwidth(pic.a), 0.02)).add(0.5), way = live(focus, 'vec3').sub(cameraPosition).toVar(), here = positionWorld.sub(cameraPosition).toVar(), along = saturate(dot(here, way).div(max(dot(way, way), 0.01)));
    // Shoots thin out right in front of the lens, and wherever they would hide the golfer.
    const open = min(smoothstep(0.5, 2, length(here)), smoothstep(0.55, 1.15, length(here.sub(way.mul(along)))));
    // A spray seen edge on would be a streak, so it is left out.
    const broad = smoothstep(0.08, 0.32, abs(dot(normalize(cross(dFdx(positionView), dFdy(positionView))), positionViewDirection)));
    const cover = saturate(mix(cut, pic.a.mul(1.6), smoothstep(3, 8, shrunk))).mul(step(grit, min(open, broad).mul(1.001))).toVar(), ao = varying(attribute('ao', 'float'), 'vGorseAo');
    // Little light finds its way in under the skirts of a bush, which is what sets it on the ground.
    const foot = varying(mix(0.5, 1, smoothstep(-0.02, 0.26, positionGeometry.y)), 'vGorseFoot');
    m.maskNode = cover.greaterThan(0.06); m.maskShadowNode = pic.a.greaterThan(0.4); m.opacityNode = cover; m.colorNode = vec4(pic.rgb.mul(ao.mul(0.95).add(0.3)).mul(foot), 1);
    m.normalNode = normalViewGeometry; m.specularNode = float(0.35); m.edgeNode = float(0.1); m.aoNode = mix(0.45, 1.1, ao); m.throughNode = diffuseColor.rgb.mul(vec3(0.5, 0.52, 0.24)).mul(ao);
    return m;
  },
  reeds: (_, data, { like }) => {
    const m = like() as never as NaturalMaterial, t = live((data as unknown as Live).time, 'float');
    m.positionNode = Fn(() => {
      const M = placed(), root = M.element(3).xyz, sway = positionGeometry.y.mul(positionGeometry.y);
      const x = sway.mul(sin(t.mul(1.7).add(root.x.mul(0.4)).add(root.z.mul(0.3))).mul(0.07).add(sin(t.mul(4.1).add(root.x.mul(2))).mul(0.02)));
      const z = sway.mul(sin(t.mul(1.3).add(root.z.mul(0.5)))).mul(0.05);
      return positionLocal.add(M.mul(vec4(x, 0, z, 0)).xyz);
    })();
    return m;
  },
  balloon: (from, data) => {
    const { sun, time, limp } = data as unknown as { sun: Vector3; time: IUniform; limp: boolean }, m = natural(from);
    const bag = varying(positionGeometry, 'vBag'), part = varying(attribute('aPart', 'float'), 'vPart'), style = flatly(attribute('aStyle', 'vec4'), 'vStyle');
    const [dyeA, dyeB, dyeC] = ['aDyeA', 'aDyeB', 'aDyeC'].map((name) => attribute(name, limp ? 'vec4' : 'vec3')), A = flatly(dyeA.xyz, 'vDyeA'), B = flatly(dyeB.xyz, 'vDyeB'), C = flatly(dyeC.xyz, 'vDyeC');
    const slack = limp ? vec4(dyeA.w, dyeB.w, fract(dyeC.w).div(0.9), floor(dyeC.w.add(0.001)).div(20)) : vec4(1, 0, 0, 0), own = { limp: slack, own: attribute('aStyle', 'vec4').z, time: live(time, 'float') }, M = placed(), stood = limp ? select(attribute('aPart', 'float').lessThan(0.5), SLACK({ cut: positionGeometry, ...own }), positionGeometry) : null;
    if (stood) m.positionNode = M.mul(vec4(stood, 1)).xyz;
    // Every balloon is the same size each way, so its frame turns a slope without bending it.
    const out = varying(limp ? normalize(M.mul(vec4(SLACK_NORMAL({ p: positionGeometry, n: normalGeometry, ...own, part: attribute('aPart', 'float') }), 0)).xyz) : normalLocal, 'vOut'), face = limp ? normalize(cameraViewMatrix.mul(vec4(out, 0)).xyz).mul(faceDirection) : normalView;
    const s = BAG({ bag, part, style, A, B, C }).toVar('bagSkinned'), colour = s.element(0).xyz, round = s.element(1).x, high = s.element(1).y, cloth = part.lessThan(0.5), flame = part.greaterThan(1.5).and(part.lessThan(2.5));
    const burning = live(time, 'float'), burn = step(0.72, sin(burning.mul(0.42).add(style.z.mul(40)))).mul(step(-0.4, sin(burning.mul(1.9).add(style.z.mul(9)))));
    m.colorNode = vec4(colour, 1); const gone = flame.and(burn.lessThan(0.5));
    if (limp) {
      // Ripped along a seam or two, from near the crown down.
      const tear = varying(slack.w, 'vTear'), rip = abs(fract(atan(bag.z, bag.x).div(6.2831853).add(0.5).mul(2).add(style.z)).sub(0.5)).add(sin(high.mul(70)).mul(0.012)).add(sin(high.mul(23)).mul(0.02));
      m.maskNode = gone.or(flame.and(tear.greaterThan(0))).or(cloth.and(tear.greaterThan(0)).and(rip.lessThan(tear.mul(0.11).mul(smoothstep(0.2, 0.55, high)).mul(oneMinus(smoothstep(0.9, 1, high)))))).not();
    } else m.maskNode = gone.not();
    // Each gore bellies out between its tapes.
    const way = normalize(cross(vec3(0, 1, 0), out).add(1e-5)), belly = round.mul(-0.55).mul(oneMinus(smoothstep(0.1, 0.5, s.element(0).w))).mul(faceDirection);
    m.normalNode = select(cloth, normalize(face.add(cameraViewMatrix.mul(vec4(way, 0)).xyz.mul(belly))), face);
    // Sunlight comes through the cloth, and more through the crown than the thicker mouth. The sun is stronger here than under WebGL.
    const through = max(0, dot(normalize(out), uniform(sun)).negate()).mul(0.95 * 1.3).add(0.1), flicker = vec3(1, 0.72, 0.4).mul(burn.mul(0.7).mul(oneMinus(smoothstep(0, 0.55, high))));
    m.emissiveNode = select(cloth, colour.mul(flicker.add(through)), select(flame, vec3(5, 2.6, 1), vec3(0)));
    return m;
  },
  pueblo: (from) => {
    const m = natural(from);
    const s = STUCCO_WALL({ style: varying(attribute('aStyle', 'float'), 'vStyle'), spot: varying(positionGeometry, 'vSpot'), out: varying(normalGeometry, 'vOut'), dist: length(positionView) }).toVar('wall');
    m.colorNode = vec4(s.element(0).xyz, 1); m.roughnessNode = s.element(0).w; m.specularNode = mix(0.4, 2.5, s.element(1).x);
    return m;
  },
  built: (from, data) => {
    const { plaster, wood, stone, earth } = data as unknown as Record<'plaster' | 'wood' | 'stone' | 'earth', Texture>, m = natural(from); m.vertexColors = false;
    const p = texture(plaster), w = texture(wood), s0 = texture(stone), g = texture(earth), face = varying(attribute('aUv', 'vec2'), 'vFace');
    const s = BUILT({ base: materialColor.rgb.mul(attribute('color', 'vec3')), q: face, info: flatly(attribute('aInfo', 'vec3'), 'vInfo'), at: varying(positionGeometry, 'vSpot'), dist: length(positionView), plaster: p, plasterS: sampler(p), wood: w, woodS: sampler(w), stone: s0, stoneS: sampler(s0), ground: g, groundS: sampler(g) }).toVar('built');
    const relief = s.element(1).x, glass = s.element(1).w;
    m.colorNode = vec4(s.element(0).xyz, 1); m.roughnessNode = s.element(0).w; m.normalNode = BUILT_NORMAL({ n0: normalView, p: positionView, uv: face, height: relief, slopes: s.element(1).yz });
    m.specularNode = mix(0.5, 1.375, glass); m.edgeNode = mix(0.12, 1, glass);
    return m;
  },
  horizon: (from, data) => {
    const d = data as unknown as { ground: GroundUniforms; sky: Texture; course: CourseData; window: { x: number; y: number; z: number; w: number }; kinds: [number, number, number, number]; river: [string, string][] | null }, u = d.ground, m = natural(from);
    const n = (name: string) => float(u[name].value as number), noise = texture(u.uNoise.value as Texture);
    m.colorNode = horizonLand(d.river)({
      land: varying(positionGeometry, 'vLand'), lie: varying(attribute('aLie', 'vec4'), 'vLie'), up0: normalize(varying(normalGeometry, 'vOut')).y, eye: cameraPosition, window: uniform(d.window),
      flags: vec4(n('uLinks'), n('uFescue'), n('uForest'), n('uShore')), kinds: vec4(...d.kinds), ocean: n('uOcean'), axis: uniform(u.uCoastAxis.value as never), tide: n('uTide'), noise, noiseS: sampler(noise),
    });
    m.specularNode = float(0.2);
    // Far land goes on into the very sky behind it, so there is never a hard line at the horizon. The nearer haze is the air's own.
    const sky = skyAt(d.sky, d.course), ray = positionWorld.sub(cameraPosition), bearing = atan(ray.x, ray.z.negate()), up = 0.0308;
    const air = Fn(() => {
      let sum: Node = vec3(0);
      for (let i = -4; i <= 4; i++) { const a = bearing.add(i * 0.011 * 6.2831853); sum = sum.add(sky.photo(vec3(sin(a).mul(Math.cos(up)), Math.sin(up), cos(a).negate().mul(Math.cos(up)))).div(9)); }
      return sky.weather(sum, normalize(vec3(ray.x, length(ray.xz).mul(Math.tan(up)), ray.z)));
    })();
    m.outputNode = vec4(mix(output.rgb, air.mul(0.92), oneMinus(exp(max(length(ray).sub(2500), 0).div(d.kinds[2] > 1.5 ? -24000 : -6500)))), output.a);
    return m;
  },
  town: (from, data, { like }) => {
    const m = like() as never as NaturalMaterial, M = placed(), pitched = (from as MeshStandardMaterial).defines?.PITCHED !== undefined;
    const size = varying(vec3(length(M.element(0).xyz), length(M.element(1).xyz), length(M.element(2).xyz)), 'vSize');
    m.colorNode = instead(TOWN({ base: instanceColor, box: varying(positionGeometry, 'vBox'), size, face: varying(normalGeometry, 'vFace'), pitched: float(pitched ? 1 : 0), eaves: float((data as unknown as { eaves: number }).eaves) }));
    return m;
  },
  waterfall: (_, data, { like }) => {
    const m = like() as never as NaturalMaterial, steep = varying(oneMinus(normalGeometry.y.mul(normalGeometry.y)), 'vSteep');
    m.colorNode = FALL_SHEET({ run: varying(attribute('uv', 'vec2'), 'vRun'), steep, flow: live((data as unknown as Live).flow, 'float') });
    return m;
  },
  silk: (_, data, { like }) => {
    const m = like() as never as NaturalMaterial, water = SILK({ fall: varying(attribute('aFall', 'vec4'), 'vFall'), flow: live((data as unknown as Live).flow, 'float') });
    m.colorNode = water; m.emissiveNode = water.rgb.mul(0.6);
    return m;
  },
  // Drops are little squares that face the eye, because a point here is one pixel and no more.
  spray: (from, data) => {
    const u = data as unknown as Live, m = unlit(from), seed = attribute('seed', 'vec4'), flow = live(u.uFlow, 'float');
    const air = live(u.uAir, 'float').mul(seed.w), t = flow.div(air).add(seed.z).fract().mul(air), age = t.div(air), out = live(u.uOut, 'float').mul(seed.y).mul(t);
    const at = vec3(cos(seed.x).mul(out), live(u.uUp, 'float').mul(seed.w).mul(t).sub(t.mul(t).mul(4.9)), sin(seed.x).mul(out));
    const ahead = modelViewMatrix.mul(vec4(at, 1)).z.negate(), lens = cameraProjectionMatrix.element(1).y;
    const pixels = age.mul(0.06).add(0.035).mul(lens).mul(540).div(ahead).clamp(1, 40), wide = pixels.mul(2).mul(max(ahead, 0.1)).div(lens.mul(screenSize.y));
    m.positionNode = at.add(cameraWorldMatrix.element(0).xyz.mul(positionGeometry.x).add(cameraWorldMatrix.element(1).xyz.mul(positionGeometry.y)).mul(wide));
    const d = length(varying(positionGeometry.xy, 'vDrop')).mul(2);
    m.colorNode = vec3(0.82, 0.87, 0.9); m.opacityNode = oneMinus(smoothstep(0.2, 1, d)).mul(mix(0.6, 0.22, varying(age, 'vAge')));
    return m;
  },
  falling: (from, data) => {
    const u = data as unknown as Live, m = unlit(from), seed = attribute('aSeed', 'vec4'), shift = live(u.uShift, 'vec3'), box = live(u.uBox, 'vec3'), size = live(u.uSize, 'vec4'), sway = live(u.uSway, 'float'); m.fog = false;
    const q = fract(seed.xyz.add(shift.sub(cameraPosition).div(box))).sub(0.5).toVar(), w = cameraPosition.add(q.mul(box)).add(vec3(sin(seed.w.mul(40).add(shift.y.mul(1.3))), 0, cos(seed.w.mul(70).add(shift.y.mul(1.1)))).mul(sway));
    const a = cameraViewMatrix.mul(vec4(w, 1)).toVar(), run = cameraViewMatrix.mul(vec4(live(u.uRun, 'vec3'), 0)).xyz.toVar();
    // Never thinner than a pixel, only fainter.
    const wide = size.x.mul(seed.w.mul(0.6).add(0.7)), least = max(a.z.negate(), 0.1).mul(size.z), k = max(wide, least), along = run.xy.div(max(length(run.xy), 1e-4)).toVar(), side = vec2(along.y, along.x.negate());
    m.vertexNode = cameraProjectionMatrix.mul(vec4(a.xy.add(side.mul(positionGeometry.x).mul(k)).add(along.mul(positionGeometry.y).mul(k)).add(run.xy.mul(positionGeometry.y)), a.z, 1));
    const at = varying(vec3(positionGeometry.xy.mul(2), min(1, wide.div(least)).mul(oneMinus(smoothstep(0.36, 0.5, max(q.x.abs(), q.z.abs())))).mul(smoothstep(0.4, 1.4, a.z.negate()))), 'vDrop');
    const d = mix(length(at.xy), at.x.abs(), size.y); m.colorNode = live(u.uTint, 'color'); m.opacityNode = size.w.mul(at.z).mul(oneMinus(smoothstep(0.35, 1, d))).mul(mix(1, oneMinus(smoothstep(0.2, 1, at.y.abs())), size.y));
    return m;
  },
  puffs: (from) => {
    const m = unlit(from); m.fog = false;
    const M = placed(), look = varying(attribute('aLook', 'vec4'), 'vLook'), at = varying(attribute('uv', 'vec2').sub(0.5), 'vAt');
    const centre = cameraViewMatrix.mul(modelWorldMatrix).mul(M.element(3));
    m.vertexNode = cameraProjectionMatrix.mul(vec4(centre.xy.add(positionGeometry.xy.mul(length(M.element(0).xyz))), centre.z, centre.w));
    const r = length(at).mul(2), a = atan(at.y, at.x), n = sin(a.mul(3).add(look.a.mul(40))).mul(sin(a.mul(5).sub(look.a.mul(23)))).mul(0.5).add(0.5), d = smoothstep(1, 0, r.add(n.mul(0.22)));
    m.colorNode = look.rgb; m.opacityNode = d.mul(d).mul(look.a);
    return m;
  },
  granite: (_, __, { like }) => {
    const m = like() as never as NaturalMaterial;
    m.colorNode = instead(GRANITE({ p: positionWorld, base: instanceColor }));
    return m;
  },
  'stands-crowd': (_, data, { like }) => {
    const { time, cheer, boo } = data as unknown as Live, m = like() as never as NaturalMaterial, t = live(time, 'float'), up = max(live(cheer, 'float'), live(boo, 'float'));
    const own = sin(dot(placed().element(3).xz, vec2(12.9898, 78.233))).mul(43758.5453).fract(), part = attribute('part', 'float'), arm = part.greaterThan(2.5);
    const keen = smoothstep(0, 0.25, up.sub(own.mul(3.7).fract().mul(0.75)));
    m.positionNode = Fn(() => {
      // Arms go up over the head to cheer, and out in front to boo. Now and then somebody waves anyway.
      const idle = step(0.985, own.mul(5).add(t.mul(0.05)).fract()).mul(2.4);
      const reach = select(live(boo, 'float').greaterThan(live(cheer, 'float')), float(1.5), sin(t.mul(9).add(own.mul(40))).mul(0.3).add(2.75));
      const a = max(idle, keen.mul(reach)), p = vec2(positionGeometry.y.sub(0.56), positionGeometry.z);
      const turned = vec3(positionGeometry.x, p.x.mul(cos(a)).add(p.y.mul(sin(a))).add(0.56), p.y.mul(cos(a)).sub(p.x.mul(sin(a))));
      const lift = keen.mul(max(0, sin(t.mul(8).add(own.mul(30)))).mul(live(cheer, 'float')).mul(0.06).add(0.34)).add(sin(t.mul(1.3).add(own.mul(20))).mul(0.012));
      const moved = select(arm, turned, positionGeometry).add(vec3(0, lift, 0)).sub(positionGeometry);
      return positionLocal.add(placed().mul(vec4(moved, 0)).xyz);
    })();
    const skin = mix(vec3(0.55, 0.3, 0.18), vec3(0.19, 0.08, 0.04), step(0.72, own.mul(7).fract()));
    const head = varying(part.sub(1).abs().lessThan(0.5).toFloat(), 'vHead'), tone = varying(skin, 'vSkin');
    m.colorNode = vec4(mix(vec3(1), tone.div(max(instanceColor, 1e-4)), head), 1);
    // WebGL lights its Lambert materials by the sky as well. Three's node one takes only a map of its own, which leaves every back to the sun black.
    (m as unknown as Skylit).setupEnvironment = (builder) => (builder.environmentNode ? new EnvironmentNode(builder.environmentNode) : null);
    return m;
  },
});
