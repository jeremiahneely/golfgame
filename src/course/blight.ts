/**
 * What ails the short grass of a course in poor condition: thin, dead patches with bare soil at their hearts, and clumps of coarse weeds.
 * The ball and both renderers must agree on where these lie, so the pattern is hashed from whole numbers, which come out the same
 * everywhere: once here for the ball, and once each in GLSL and WGSL. Change all three together, and friends in one room stay on the same greens.
 */
export interface Blight { /** 0 to 1 each: dead or missing grass, bare soil in the middle of that, and weeds. */ thin: number; bare: number; weed: number }

const hash = (x: number, y: number, s: number): number => {
  let h = Math.imul(x, 0x9e3779b1) ^ Math.imul(y, 0x85ebca77) ^ Math.imul(s, 0xc2b2ae3d);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return ((h ^ (h >>> 15)) >>> 8) / 16777216;
};
/** Soft noise from 0 to 1, with a lattice one unit wide. */
function noise(x: number, y: number, s: number): number {
  const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b);
  const top = hash(i, j, s) * (1 - u) + hash(i + 1, j, s) * u, low = hash(i, j + 1, s) * (1 - u) + hash(i + 1, j + 1, s) * u; return top * (1 - v) + low * v;
}
const step = (a: number, b: number, v: number): number => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** What the short grass is like at a spot. Neglect comes in stretches some strides wide, so no green is bad all over. */
export function blightAt(x: number, z: number, out: Blight): Blight {
  const p = 0.8 * x - 0.6 * z, q = 0.6 * x + 0.8 * z, broad = noise(p / 7.3, q / 7.3, 1), rag = noise(x / 0.31, z / 0.31, 4);
  const dead = 0.26 * broad + 0.42 * noise(x / 1.9, z / 1.9, 2) + 0.2 * noise(p / 0.83, q / 0.83, 3) + 0.12 * rag;
  const wild = 0.2 * (1 - broad) + 0.34 * noise(q / 1.3, p / 1.3, 5) + 0.32 * noise(x / 0.43, z / 0.43, 6) + 0.14 * rag;
  out.thin = step(0.55, 0.625, dead); out.bare = step(0.63, 0.7, dead); out.weed = step(0.585, 0.665, wild) * (1 - out.thin); return out;
}

const HERE: Blight = { thin: 0, bare: 0, weed: 0 };
/** Metres the ground stands above or below a good green: dead patches have sunk, weeds stand proud, and all of it is lumpy. */
export function lumpAt(x: number, z: number): number {
  const b = blightAt(x, z, HERE); return 0.008 * b.weed - 0.007 * b.thin - 0.004 * b.bare + 0.004 * (noise(x / 0.23, z / 0.23, 7) - 0.5);
}
/** Adds the tilt of the lumps to a slope. */
export function lumpTilt(x: number, z: number, out: { x: number; z: number }): void {
  const e = 0.03; out.x += (lumpAt(x + e, z) - lumpAt(x - e, z)) / (2 * e); out.z += (lumpAt(x, z + e) - lumpAt(x, z - e)) / (2 * e);
}

/** The same for GLSL. xyz is thin, bare and weed. `foot` is how many metres a pixel spans: patches too small to see give way to their average. */
export const BLIGHT_GLSL = /* glsl */`
float blightHash(ivec2 c, uint s) { uint h = (uint(c.x) * 0x9e3779b1u) ^ (uint(c.y) * 0x85ebca77u) ^ (s * 0xc2b2ae3du); h = (h ^ (h >> 15u)) * 0x2c1b3c6du; h = (h ^ (h >> 12u)) * 0x297a2d39u; return float((h ^ (h >> 15u)) >> 8u) / 16777216.0; }
float blightNoise(vec2 p, uint s) {
  vec2 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f); ivec2 c = ivec2(i);
  return mix(mix(blightHash(c, s), blightHash(c + ivec2(1, 0), s), f.x), mix(blightHash(c + ivec2(0, 1), s), blightHash(c + ivec2(1, 1), s), f.x), f.y);
}
vec3 blightAt(vec2 w, float foot) {
  vec2 p = vec2(0.8 * w.x - 0.6 * w.y, 0.6 * w.x + 0.8 * w.y); float broad = blightNoise(p / 7.3, 1u), rag = blightNoise(w / 0.31, 4u);
  float dead = 0.26 * broad + 0.42 * blightNoise(w / 1.9, 2u) + 0.2 * blightNoise(p / 0.83, 3u) + 0.12 * rag;
  float wild = 0.2 * (1.0 - broad) + 0.34 * blightNoise(p.yx / 1.3, 5u) + 0.32 * blightNoise(w / 0.43, 6u) + 0.14 * rag;
  float thin = smoothstep(0.55, 0.625, dead); vec3 b = vec3(thin, smoothstep(0.63, 0.7, dead), smoothstep(0.585, 0.665, wild) * (1.0 - thin));
  return mix(b, vec3(0.75, 0.3, 0.2) * smoothstep(0.2, 0.9, broad), smoothstep(0.7, 2.5, foot));
}
// The same patches as they look: frayed at blade scale, with stray tufts left inside and specks outside.
vec3 blightSeen(vec2 p, float foot) {
  float near = 1.0 - smoothstep(0.03, 0.14, foot); vec3 b = blightAt(p, foot);
  float grain = 0.55 * blightNoise(p / 0.085, 8u) + 0.45 * blightNoise(p / 0.031, 9u) * near + 0.225 * (1.0 - near);
  return mix(b, smoothstep(vec3(0.22), vec3(0.78), b + (grain - 0.5) * 1.5), 1.0 - smoothstep(0.1, 0.4, foot));
}
float lumpAt(vec2 p) { vec3 b = blightAt(p, 0.0); return 0.008 * b.z - 0.007 * b.x - 0.004 * b.y + 0.004 * (blightNoise(p / 0.23, 7u) - 0.5); }
vec2 lumpTilt(vec2 p) { const float e = 0.03; return vec2(lumpAt(p + vec2(e, 0.0)) - lumpAt(p - vec2(e, 0.0)), lumpAt(p + vec2(0.0, e)) - lumpAt(p - vec2(0.0, e))) / (2.0 * e); }
`;

/** And for WGSL. */
export const BLIGHT_WGSL = /* wgsl */`
fn blightHash(c: vec2i, s: u32) -> f32 { var h = (bitcast<u32>(c.x) * 0x9e3779b1u) ^ (bitcast<u32>(c.y) * 0x85ebca77u) ^ (s * 0xc2b2ae3du); h = (h ^ (h >> 15u)) * 0x2c1b3c6du; h = (h ^ (h >> 12u)) * 0x297a2d39u; return f32((h ^ (h >> 15u)) >> 8u) / 16777216.0; }
fn blightNoise(p: vec2f, s: u32) -> f32 {
  let i = floor(p); var f = p - i; f = f * f * (3.0 - 2.0 * f); let c = vec2i(i);
  return mix(mix(blightHash(c, s), blightHash(c + vec2i(1, 0), s), f.x), mix(blightHash(c + vec2i(0, 1), s), blightHash(c + vec2i(1, 1), s), f.x), f.y);
}
fn blightAt(w: vec2f, foot: f32) -> vec3f {
  let p = vec2f(0.8 * w.x - 0.6 * w.y, 0.6 * w.x + 0.8 * w.y); let broad = blightNoise(p / 7.3, 1u); let rag = blightNoise(w / 0.31, 4u);
  let dead = 0.26 * broad + 0.42 * blightNoise(w / 1.9, 2u) + 0.2 * blightNoise(p / 0.83, 3u) + 0.12 * rag;
  let wild = 0.2 * (1.0 - broad) + 0.34 * blightNoise(p.yx / 1.3, 5u) + 0.32 * blightNoise(w / 0.43, 6u) + 0.14 * rag;
  let thin = smoothstep(0.55, 0.625, dead); let b = vec3f(thin, smoothstep(0.63, 0.7, dead), smoothstep(0.585, 0.665, wild) * (1.0 - thin));
  return mix(b, vec3f(0.75, 0.3, 0.2) * smoothstep(0.2, 0.9, broad), smoothstep(0.7, 2.5, foot));
}
// The same patches as they look: frayed at blade scale, with stray tufts left inside and specks outside.
fn blightSeen(p: vec2f, foot: f32) -> vec3f {
  let near = 1.0 - smoothstep(0.03, 0.14, foot); let b = blightAt(p, foot);
  let grain = 0.55 * blightNoise(p / 0.085, 8u) + 0.45 * blightNoise(p / 0.031, 9u) * near + 0.225 * (1.0 - near);
  return mix(b, smoothstep(vec3f(0.22), vec3f(0.78), b + (grain - 0.5) * 1.5), 1.0 - smoothstep(0.1, 0.4, foot));
}
fn lumpAt(p: vec2f) -> f32 { let b = blightAt(p, 0.0); return 0.008 * b.z - 0.007 * b.x - 0.004 * b.y + 0.004 * (blightNoise(p / 0.23, 7u) - 0.5); }
fn lumpTilt(p: vec2f) -> vec2f { let e = 0.03; return vec2f(lumpAt(p + vec2f(e, 0.0)) - lumpAt(p - vec2f(e, 0.0)), lumpAt(p + vec2f(0.0, e)) - lumpAt(p - vec2f(0.0, e))) / (2.0 * e); }
`;
