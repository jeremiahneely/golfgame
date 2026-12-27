import { DataTexture, FloatType, NearestFilter, RGBAFormat, type IUniform, type MeshStandardMaterial, type Texture, type Vector2, type Vector3 } from 'three';
import { NodeMaterial, PhysicalLightingModel } from 'three/webgpu';
import { FALL, RISE } from '../../people/acts';
import { PART } from '../../people/figure';
import { DOWN } from '../gallery';
import { live } from './material';
import { makers } from './ports';
import {
  type Node, Discard, Fn, abs, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, cross, dFdx, dFdy, diffuseColor, dot, float, frontFacing, fwidth, length, materialColor, materialNormal, max, min, mix, normalGeometry,
  normalLocal, normalView, normalViewGeometry, normalize, oneMinus, positionGeometry, positionLocal, positionView, reference, referenceAttribute, reflect, sign, smoothstep, texture, textureLevel, uniform, uv, varying, vec2, vec3, vec4, wgslFn,
} from './tsl';

/** WebGPU versions of the people: the crowds moved by poses in a picture, and the golfers' cloth, leather, skin, hair and eyes. */

const flatly = (node: Node, name: string): Node => varying(node, name).setInterpolation('flat', 'either');
type Made = NodeMaterial & Record<string, Node>;

// ---------------------------------------------------------------- the body under the clothes
/** The same changes of figure as `shaped` in actors/wardrobe.ts. */
const SHAPED: Node = wgslFn(/* wgsl */`
fn bodyShape(p0: vec3f, b: vec2f) -> vec3f {
  var p = p0;
  let trunk = smoothstep(0.27, 0.19, abs(p.x)); let front = smoothstep(-0.03, 0.12, p.z);
  let g = (p.y - 1.13) / 0.115; let gut = exp(-g * g) * trunk * b.x;
  p.z += gut * (0.115 * front - 0.012 * (1.0 - front)); p.x *= 1.0 + gut * 0.17;
  let w = (p.y - 1.17) / 0.07; let h = (p.y - 0.95) / 0.09; let waist = exp(-w * w) * trunk; let hips = exp(-h * h) * trunk;
  let u = (p.y - 1.315) / 0.055; let v = (abs(p.x) - 0.075) / 0.055; let bust = exp(-u * u) * exp(-v * v) * front;
  p.x *= 1.0 + b.y * (0.13 * hips - 0.17 * waist - 0.06 * smoothstep(1.2, 1.3, p.y) * trunk); p.z += b.y * (0.044 * bust - 0.012 * waist * front);
  let s = abs(p.x); p.x -= sign(p.x) * b.y * 0.05 * smoothstep(0.08, 0.2, s) * (1.0 - smoothstep(0.24, 0.4, s));
  // A slighter arm, drawn in toward the bone from the sleeve to the wrist.
  let q = vec3f(abs(p.x), p.y, p.z); let a = select(vec3f(0.389, 1.29, 0.022), vec3f(0.215, 1.492, 0.023), s < 0.389); let d = select(vec3f(0.505, -0.487, 0.713), vec3f(0.652, -0.758, -0.004), s < 0.389);
  var off = q - a; off -= d * dot(off, d); off *= b.y * 0.26 * smoothstep(0.235, 0.3, s) * (1.0 - smoothstep(0.47, 0.53, s)); p -= vec3f(off.x * sign(p.x), off.y, off.z);
  return p;
}`);
/** Changes the standing body before morphs and bones move it, which `positionNode` is too late for. */
function reshape(m: Made, shape: (p: Node) => Node): void {
  const own = m as unknown as Record<string, Node>, plain = Object.getPrototypeOf(m).setupPosition as (b: unknown) => unknown;
  own.setupPosition = function (this: unknown, builder: unknown) { positionLocal.assign(shape(positionGeometry)); return plain.call(this, builder); };
}

// ---------------------------------------------------------------- the crowds
const BONES: Node = wgslFn(/* wgsl */`
fn poseBone(t: texture_2d<f32>, b: f32, row: f32) -> mat4x4f {
  let x = i32(b + 0.5) * 3; let y = i32(row + 0.5);
  return transpose(mat4x4f(textureLoad(t, vec2i(x, y), 0), textureLoad(t, vec2i(x + 1, y), 0), textureLoad(t, vec2i(x + 2, y), 0), vec4f(0.0, 0.0, 0.0, 1.0)));
}`);
/** A point between two rows of the pose picture, held by up to two bones. */
const BLEND: Node = wgslFn(/* wgsl */`
fn poseBlend(t: texture_2d<f32>, rig: vec4f, rows: vec3f) -> mat4x4f {
  let w = rig.z / 255.0; let a = poseBone(t, rig.x, rows.x) * w + poseBone(t, rig.y, rows.x) * (1.0 - w); let b = poseBone(t, rig.x, rows.y) * w + poseBone(t, rig.y, rows.y) * (1.0 - w);
  return a * (1.0 - rows.z) + b * rows.z;
}`, [BONES]);
/** What somebody in the gallery is doing, worked out from the time and the mood, as in render/gallery.ts. */
const galleryPosed = (): Node => wgslFn(/* wgsl */`
fn galleryPosed(poses: texture_2d<f32>, clips: texture_2d<f32>, rig: vec4f, spot: vec4f, who: vec4f, hitAt: f32, now: f32, tumble: f32, ball: vec4f, mood: vec4f, duck: vec4f) -> mat4x4f {
  let idle = i32(who.y + 0.5); let own = who.z; var yaw = spot.w; var feet = spot.xyz; let sits = idle == 2;
  var r = clipAround(clips, idle, now + own * 9.0);
  // Clapping and cheering start and stop raggedly.
  let m = now - mood.x - own * 0.9; let last = mood.w * (0.55 + 0.6 * fract(own * 3.7)); let keen = fract(own * 7.3);
  if (m > 0.0 && m < last && keen < mood.y + mood.z) {
    let to = select(select(3, 5, keen < mood.z), 4, sits); let k = min(min(m, last - m) / 0.3, 1.0);
    if (k < 1.0) { r = vec3f(clipAt(clips, idle).x, clipAt(clips, to).x, k); } else { r = clipAround(clips, to, now * (0.9 + 0.25 * fract(own * 5.1))); }
  }
  let q = now - duck.w; if (!sits && q > 0.0 && q < 2.2 && distance(spot.xz, duck.xy) < duck.z) { r = vec3f(clipAt(clips, idle).x, clipAt(clips, 6).x, smoothstep(0.0, 0.25, q) * smoothstep(2.2, 1.7, q)); }
  let down = now - hitAt; let hit = hitAt > 0.0 && down > 0.0;
  // Heads follow the ball, and the rest of them as far as is comfortable.
  if (!hit) { let d = ball.xz - feet.xz; var turn = atan2(d.x, d.y) - yaw + 3.14159; turn = turn - 6.28318 * floor(turn / 6.28318) - 3.14159; let far = select(1.25, 0.45, sits); yaw += clamp(turn, -far, far) * ball.w * smoothstep(2.9, 2.2, abs(turn)); }
  else if (down < ${(FALL + DOWN).toFixed(2)}) { r = clipOnce(clips, 7, down); }
  else { feet.x += sin(yaw) * tumble; feet.z += cos(yaw) * tumble; if (down < ${(FALL + DOWN + RISE).toFixed(2)}) { r = clipOnce(clips, 8, down - ${(FALL + DOWN).toFixed(2)}); } else { r = clipAround(clips, 0, now); } }
  let c = cos(yaw) * who.w; let s = sin(yaw) * who.w;
  return mat4x4f(vec4f(c, 0.0, -s, 0.0), vec4f(0.0, who.w, 0.0, 0.0), vec4f(s, 0.0, c, 0.0), vec4f(feet, 1.0)) * poseBlend(poses, rig, r);
}`, [BLEND, wgslFn(/* wgsl */`fn clipAt(clips: texture_2d<f32>, k: i32) -> vec3f { return textureLoad(clips, vec2i(k, 0), 0).xyz; }`), wgslFn(/* wgsl */`
fn clipAround(clips: texture_2d<f32>, k: i32, t: f32) -> vec3f { let c = textureLoad(clips, vec2i(k, 0), 0).xyz; let f = fract(t / c.z) * c.y; let i = floor(f); return vec3f(c.x + i, c.x + i + 1.0, f - i); }`), wgslFn(/* wgsl */`
fn clipOnce(clips: texture_2d<f32>, k: i32, t: f32) -> vec3f { let c = textureLoad(clips, vec2i(k, 0), 0).xyz; let f = clamp(t / c.z, 0.0, 0.999) * c.y; let i = floor(f); return vec3f(c.x + i, c.x + i + 1.0, f - i); }`)]);
let GALLERY: Node;
/** Where each clip starts, how long it is and how long it takes, as a picture one row high. */
const CLIPS = new WeakMap<object, DataTexture>();
function clipsOf(list: Vector3[]): DataTexture {
  let t = CLIPS.get(list); if (t) return t;
  t = new DataTexture(new Float32Array(list.flatMap((c) => [c.x, c.y, c.z, 0])), list.length, 1, RGBAFormat, FloatType); t.minFilter = t.magFilter = NearestFilter; t.needsUpdate = true; CLIPS.set(list, t); return t;
}

const LOOK: Node = wgslFn(/* wgsl */`fn lookOf(looks: texture_2d<f32>, who: f32, i: i32) -> vec4f { return textureLoad(looks, vec2i(i, i32(who + 0.5)), 0); }`);
/** Hats, hair and club that this golfer does not have shrink to nothing. */
const WORN: Node = wgslFn(/* wgsl */`
fn partWorn(looks: texture_2d<f32>, who: f32, part: f32) -> f32 {
  let hat = lookOf(looks, who, 6).a; let p = i32(part + 0.5);
  if (p == ${PART.cap} && hat > 0.5) { return 0.0; }
  if (p == ${PART.bucket} && abs(hat - 1.0) > 0.5) { return 0.0; }
  if (p == ${PART.straw} && abs(hat - 2.0) > 0.5) { return 0.0; }
  if (p == ${PART.tail} && lookOf(looks, who, 3).a < 0.5) { return 0.0; }
  return 1.0;
}`, [LOOK]);
const DYE: Node = wgslFn(/* wgsl */`
fn partDye(looks: texture_2d<f32>, who: f32, part: f32) -> vec3f {
  let p = i32(part + 0.5);
  if (p == ${PART.skin}) { return lookOf(looks, who, 0).rgb; }
  if (p == ${PART.shirt}) { return lookOf(looks, who, 1).rgb; }
  if (p == ${PART.trousers}) { return lookOf(looks, who, 3).rgb; }
  if (p == ${PART.shoes}) { return lookOf(looks, who, 4).rgb; }
  if (p == ${PART.collar}) { return lookOf(looks, who, 2).rgb; }
  if (p == ${PART.hair} || p == ${PART.tail}) { return lookOf(looks, who, 5).rgb; }
  if (p == ${PART.cap} || p == ${PART.bucket} || p == ${PART.straw}) { return lookOf(looks, who, 6).rgb; }
  if (p == ${PART.steel}) { return vec3f(0.55); }
  if (p == ${PART.black}) { return vec3f(0.02); }
  return vec3f(0.85);
}`, [LOOK]);
const HOOPS: Node = wgslFn(/* wgsl */`
fn hoopBands(x: f32, h: f32) -> f32 { let w = fwidth(x); let d = abs(fract(x) - 0.5); return mix(1.0 - smoothstep(h - 0.6 * w, h + 0.6 * w, d), h * 2.0, smoothstep(0.35, 0.9, w)); }`);
/** Shirt patterns, belts and faces, painted by where each point is on the standing body. */
const DRESS: Node = wgslFn(/* wgsl */`
fn dressColour(p: vec3f, dye0: vec3f, trim: vec3f, sleeves: vec3f, how: vec4f, part0: f32) -> vec3f {
  var dye = dye0; let part = i32(part0 + 0.5); let arm = abs(p.x);
  // Bands are measured for every pixel, because WGSL asks no rates of change inside a branch that differs between them.
  let wide = hoopBands(p.y * 9.0, 0.2); let thin = hoopBands(p.y * 60.0, 0.17); let checkY = hoopBands(p.y * 14.0, 0.2); let checkX = hoopBands(p.x * 14.0, 0.2);
  if (part == ${PART.shirt}) {
    let hem = dot(vec2f(arm, -p.y) - vec2f(0.215, -1.492), vec2f(0.65, 0.76)); let sleeve = smoothstep(0.231, 0.257, arm); let cut = how.x; var k = 0.0;
    if (cut >= 0.5) {
      if (cut < 1.5) { k = wide; } else if (cut < 2.5) { k = thin; } else if (cut < 3.5) { k = smoothstep(1.39, 1.41, p.y - 0.13 * arm); }
      else { k = smoothstep(0.52, 0.46, abs(fract(p.x * 9.0) - 0.5) + abs(fract(p.y * 6.0) - 0.5)) * (1.0 - sleeve) * step(0.0, p.z) * 0.85; }
    }
    dye = mix(mix(dye, trim, k), sleeves, smoothstep(0.155, 0.17, hem) * sleeve) * 0.93;
  } else if (part == ${PART.trousers}) {
    if (how.w > 0.5) { dye = mix(dye, dye * 1.6 + 0.05, 0.4 * (checkY + checkX)); }
    dye = mix(dye, vec3f(0.05, 0.03, 0.02), smoothstep(0.024, 0.014, abs(p.y - 1.049)));
  } else if (part == ${PART.skin} && p.z > 0.09 && p.y > 1.6) {
    let beside = smoothstep(0.05, 0.04, arm) * smoothstep(0.012, 0.018, arm);
    let eye = smoothstep(0.012, 0.005, abs(p.y - 1.738)) * beside; let brow = smoothstep(0.007, 0.003, abs(p.y - 1.755)) * beside; let glass = smoothstep(0.018, 0.013, abs(p.y - 1.738)) * smoothstep(0.066, 0.058, arm);
    dye = mix(dye, vec3f(0.04), select(eye * 0.6, glass, how.z > 0.5)); if (how.z < 0.5) { dye = mix(dye, trim, brow * 0.7); }
    let jaw = smoothstep(1.673, 1.66, p.y - 0.62 * max(0.0, arm - 0.022)) * smoothstep(1.6, 1.624, p.y); let mouth = smoothstep(0.027, 0.02, arm) * smoothstep(0.012, 0.006, abs(p.y - 1.67));
    dye = mix(dye, trim, jaw * (1.0 - mouth) * how.y * 0.65); dye *= 1.0 - 0.3 * mouth;
  }
  return dye;
}`, [HOOPS]);

/** The plain figure for everyone seen from a distance: on a golf course `crowd`, in the gallery `gallery`. */
function figure(data: Record<string, IUniform>, gallery: boolean, like: () => NodeMaterial): NodeMaterial {
  const m = like() as Made, rig = vec4(attribute('aRig', 'uvec4')), poses = texture(data.uPoses.value as Texture), looks = texture(data.uLooks.value as Texture);
  const who: Node = gallery ? attribute('aWho', 'vec4') : attribute('aPose', 'vec4'), look = gallery ? who.x : who.w, L = (i: number): Node => LOOK({ looks, who: look, i: float(i).toInt() });
  const posed = (): Node => gallery
    ? (GALLERY ??= galleryPosed())({ poses, clips: texture(clipsOf(data.uClips.value as Vector3[])), rig, spot: attribute('aAt', 'vec4'), who, hitAt: attribute('aHit', 'float'), now: live(data.uTime, 'float'), tumble: live(data.uTumble, 'float'), ball: live(data.uBall, 'vec4'), mood: live(data.uMood, 'vec4'), duck: live(data.uDuck, 'vec4') })
    : BLEND({ t: poses, rig, rows: who.xyz });
  const part = rig.w, isPart = (p: number): Node => part.sub(p).abs().lessThan(0.5);
  m.positionNode = Fn(() => {
    const pose = posed().toVar('posed'), M: Node = gallery ? null : referenceAttribute('instanceMatrix', 'mat4');
    const normal = normalize(pose.mul(vec4(normalGeometry, 0)).xyz), shape = SHAPED({ p0: positionGeometry, b: vec2(L(2).a, L(3).a) });
    const p = isPart(PART.shirt).or(isPart(PART.trousers)).select(shape, positionGeometry), stood = pose.mul(vec4(p, 1)).xyz.mul(WORN({ looks, who: look, part }));
    normalLocal.assign(M ? M.mul(vec4(normal, 0)).xyz : normal);
    return M ? M.mul(vec4(stood, 1)).xyz : stood;
  })();
  // Merged corners keep the way they really faced, whichever side of a triangle is seen.
  m.normalNode = normalViewGeometry;
  const trim = isPart(PART.skin).select(L(5).rgb, L(2).rgb);
  m.colorNode = vec4(DRESS({
    p: varying(positionGeometry, 'vRest'), dye0: flatly(DYE({ looks, who: look, part }), 'vDye'), trim: flatly(trim, 'vTrim'), sleeves: flatly(L(7).rgb, 'vArm'), how: flatly(vec4(L(1).a, L(0).a, L(4).a, L(5).a), 'vHow'), part0: varying(part, 'vPart'),
  }), 1);
  return m;
}

// ---------------------------------------------------------------- cloth and leather
const SEAM: Node = wgslFn(/* wgsl */`
fn seamStripe(d: f32, h: f32) -> f32 { let aa = max(0.00005, 0.55 * fwidth(d)); return 1.0 - smoothstep(h - aa, h + aa, abs(d)); }`);
const MONOGRAM: Node = wgslFn(/* wgsl */`
fn monogram(p: vec2f) -> f32 {
  let edge = abs(p.x - p.y * 0.14) - p.y * 0.71;
  return seamStripe(edge - 0.0028, 0.0032) * seamStripe(p.y - 0.008, 0.008) * (1.0 - seamStripe(p.x + p.y * 0.36 - 0.003, 0.0011));
}`, [SEAM]);
/** Creases and seams from where each point sits on the standing body, as CREASES in actors/body.ts. */
const RIDGE: Node = wgslFn(/* wgsl */`
// The eight corners of a cell are worked out four at a time. Asked for one by one, they made up most of a shirt's shader.
fn clothPuff(p: vec3f) -> f32 {
  let i = floor(p); var f = fract(p); f = f * f * (3.0 - 2.0 * f); let a = fract(i * 0.3183099 + 0.1) * 17.0; let b = fract((i + 1.0) * 0.3183099 + 0.1) * 17.0;
  let x = vec4f(a.x, b.x, a.x, b.x); let y = vec4f(a.y, a.y, b.y, b.y); let h = mix(fract(x * y * a.z * (x + y + a.z)), fract(x * y * b.z * (x + y + b.z)), f.z);
  let k = mix(h.xy, h.zw, f.y); return mix(k.x, k.y, f.x);
}`);
const CREASE: Node = wgslFn(/* wgsl */`
fn clothRidge(p0: vec3f) -> f32 { let p = p0 + (clothPuff(p0 * 0.45) - 0.5) * 1.6; let a = 1.0 - abs(clothPuff(p) * 2.0 - 1.0); let b = 1.0 - abs(clothPuff(p * 2.1 + 9.0) * 2.0 - 1.0); return smoothstep(0.1, 1.05, a) * 0.72 + smoothstep(0.1, 1.05, b) * 0.28; }`, [RIDGE]);
const seamLine: Node = wgslFn(/* wgsl */`fn creaseLine(d: f32, w: f32) -> f32 { return 1.0 - smoothstep(0.0, w, abs(d)); }`);
/** The same ridges with their slope in xyz and height in w. See SHIRT_CREASES in actors/body.ts for why the shirt needs it. */
const PUFF_SLOPE: Node = wgslFn(/* wgsl */`
fn puffSlope(p: vec3f) -> vec4f {
  let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f); let a = fract(i * 0.3183099 + 0.1) * 17.0; let b = fract((i + 1.0) * 0.3183099 + 0.1) * 17.0;
  let x = vec4f(a.x, b.x, a.x, b.x); let y = vec4f(a.y, a.y, b.y, b.y); let near = fract(x * y * a.z * (x + y + a.z)); let deep = fract(x * y * b.z * (x + y + b.z)) - near;
  let h = near + deep * u.z; let k = mix(h.xy, h.zw, u.y); let d = mix(deep.xy, deep.zw, u.y);
  return vec4f(vec3f(k.y - k.x, mix(h.z - h.x, h.w - h.y, u.x), mix(d.x, d.y, u.x)) * 6.0 * f * (1.0 - f), mix(k.x, k.y, u.x));
}`);
const RIDGE_SLOPE: Node = wgslFn(/* wgsl */`
fn crestSlope(n: vec4f) -> vec4f { let m = n.w * 2.0 - 1.0; let t = clamp((0.9 - abs(m)) / 0.95, 0.0, 1.0); return vec4f(n.xyz * sign(m) * -12.0 * t * (1.0 - t) / 0.95, t * t * (3.0 - 2.0 * t)); }
fn ridgeSlope(p0: vec3f) -> vec4f {
  let bend = puffSlope(p0 * 0.45); let p = p0 + (bend.w - 0.5) * 1.6;
  let r = crestSlope(puffSlope(p)) * 0.72 + crestSlope(puffSlope(p * 2.1 + 9.0)) * vec4f(vec3f(2.1), 1.0) * 0.28;
  return vec4f(r.xyz + bend.xyz * 0.72 * (r.x + r.y + r.z), r.w);
}`, [PUFF_SLOPE]);
const SHIRT_FOLDS: Node = wgslFn(/* wgsl */`
fn shirtFolds(p: vec3f) -> vec4f {
  let n = puffSlope(p * vec3f(5.0, 4.0, 5.0)); let side = abs(p.x) + (n.w - 0.5) * 0.16; let away = vec3f(sign(p.x), 0.0, 0.0) + n.xyz * vec3f(0.8, 0.64, 0.8);
  let w = clamp((p.y - 1.06) / 0.2, 0.0, 1.0); let waist = 1.0 - w * w * (3.0 - 2.0 * w); let a = clamp((side - 0.19) / 0.06, 0.0, 1.0); let arm = a * a * (3.0 - 2.0 * a);
  // Gathered across the waist, pulled from chest to shoulder, bunched in the sleeve. Each is worked out only where it shows.
  var low = vec4f(0.0); var pull = vec4f(0.0); var bunch = vec4f(0.0);
  if (arm < 1.0 && waist > 0.0) { let r = ridgeSlope(vec3f(p.x * 6.0, p.y * 17.0 + side * 9.0, p.z * 6.0)); low = vec4f(r.xyz * vec3f(6.0, 17.0, 6.0) + away * 9.0 * r.y, r.w); }
  if (arm < 1.0 && waist < 1.0) { let r = ridgeSlope(vec3f(p.x * 7.0 + p.y * 6.0, p.y * 6.0 - side * 13.0, p.z * 7.0)); pull = vec4f(r.x * 7.0, (r.x + r.y) * 6.0, r.z * 7.0, r.w) - vec4f(away * 13.0 * r.y, 0.0); pull *= 0.55; }
  if (arm > 0.0) { let r = ridgeSlope(vec3f(side * 14.0 - p.y * 9.0, p.y * 9.0, p.z * 9.0)); bunch = vec4f(vec3f(0.0, r.y - r.x, r.z) * 9.0 + away * 14.0 * r.x, r.w) * 0.8; }
  var body = mix(pull, low, waist); body.y -= 30.0 * w * (1.0 - w) * (low.w - pull.w);
  return mix(body, bunch, arm) + vec4f(away * 100.0 * a * (1.0 - a) * (bunch.w - body.w), 0.0);
}`, [RIDGE_SLOPE]);
const TROUSER_FOLDS: Node = wgslFn(/* wgsl */`
fn trousersFolds(p: vec3f) -> f32 {
  let knee = 1.0 - smoothstep(0.0, 0.2, abs(p.y - 0.56)); let hem = 1.0 - smoothstep(0.1, 0.32, p.y); let seat = smoothstep(0.75, 0.95, p.y);
  let down = clothRidge(vec3f(p.x * 16.0, p.y * 3.2, p.z * 16.0)); let across = clothRidge(vec3f(p.x * 7.0, p.y * 21.0 + p.z * 13.0, p.z * 7.0));
  return mix(down * 0.55, across, clamp(knee * 0.8 + hem + seat * 0.65, 0.0, 1.0));
}`, [CREASE]);
const CAP_SEAM: Node = wgslFn(/* wgsl */`
fn capSeam(p: vec3f) -> f32 { let c = p.xz - vec2f(0.0, 0.056); let a = atan2(c.x, c.y) / 1.0471976; return creaseLine(fract(a + 0.5) - 0.5, 0.0022 / max(length(c), 0.012)) * step(length(c), 0.112) * step(1.752, p.y); }`, [seamLine]);
type Kind = 'shirt' | 'trousers' | 'cap' | 'plain';
/** How far the cloth stands proud, and how it darkens the bottoms of folds and the stitching. */
const HEIGHT: Record<'trousers' | 'cap', Node> = {
  trousers: wgslFn(/* wgsl */`fn trousersHeight(p: vec3f, folds: f32) -> f32 { return folds * 0.0085 + 0.0012 * creaseLine(abs(p.x) - 0.112, 0.004) * step(0.02, p.z) * step(p.y, 0.86); }`, [seamLine]),
  cap: wgslFn(/* wgsl */`fn capHeight(p: vec3f, folds: f32) -> f32 { return -0.0009 * capSeam(p); }`, [CAP_SEAM]),
};
const SHADE: Record<Exclude<Kind, 'plain'>, Node> = {
  shirt: wgslFn(/* wgsl */`fn shirtShade(p: vec3f, folds: f32) -> f32 { return 0.69 + 0.49 * folds - 0.12 * creaseLine(p.y - 1.05, 0.0025); }`, [seamLine]),
  trousers: wgslFn(/* wgsl */`fn trousersShade(p: vec3f, folds: f32) -> f32 { return 0.76 + 0.32 * folds - 0.14 * creaseLine(p.z - 0.018, 0.0016) * step(p.y, 1.0); }`, [seamLine]),
  cap: wgslFn(/* wgsl */`fn capShade(p: vec3f, folds: f32) -> f32 { return 1.0 - 0.22 * capSeam(p) - 0.12 * (1.0 - smoothstep(0.0, 0.004, abs(p.y - 1.75))); }`, [CAP_SEAM]),
};
/** The player's own clothes: PANELS in actors/kit.ts. */
const PANELS: Record<'shirt' | 'work' | 'trousers' | 'cap', Node> = {
  shirt: wgslFn(/* wgsl */`
fn kitShirt(c: vec3f, p: vec3f) -> vec3f {
  // Ocean panel, shadowed underarm gussets, fine engineered horizontal ribs.
  let arm = abs(p.x); let hem = dot(vec2f(arm, -p.y) - vec2f(0.215, -1.492), vec2f(0.65, 0.76));
  let under = seamStripe(p.z - 0.025, 0.045) * smoothstep(0.117, 0.15, arm) * (1.0 - smoothstep(0.182, 0.21, arm)) * (1.0 - smoothstep(1.32, 1.4, p.y));
  let line = p.y - 0.13 * arm; let band = smoothstep(1.11, 1.48, line);
  var dye = mix(vec3f(0.007, 0.029, 0.052), vec3f(0.012, 0.205, 0.222), band) * (1.0 - 0.55 * under);
  let rib = 0.5 + 0.5 * cos(line * 418.88);
  dye *= 1.0 + 0.25 * band * rib * rib * (1.0 - smoothstep(0.002, 0.009, fwidth(line)));
  // The fitted sun sleeves start below the rib-knit polo cuff.
  let sleeve = smoothstep(0.231, 0.257, arm); let cuff = smoothstep(0.162, 0.166, hem);
  dye = mix(dye, vec3f(0.009, 0.025, 0.044), sleeve * cuff);
  dye = mix(dye, vec3f(0.29, 0.69, 0.56), sleeve * seamStripe(hem - 0.179, 0.002));
  dye = mix(dye, vec3f(0.51, 0.63, 0.68), sleeve * smoothstep(0.19, 0.193, hem));
  let wrist = dot(vec3f(arm, p.y, p.z) - vec3f(0.527, 1.157, 0.218), vec3f(-0.505, 0.483, -0.716));
  dye *= 1.0 - sleeve * (0.16 * seamStripe(wrist - 0.046, 0.016) + 0.25 * seamStripe(wrist - 0.058, 0.001));
  let mark = monogram((p.xy - vec2f(0.094, 1.438)) * 0.63) * step(0.103, p.z);
  return c * mix(dye, vec3f(0.88, 0.96, 0.89), mark);
}`, [SEAM, MONOGRAM]),
  work: wgslFn(/* wgsl */`
fn kitWork(c: vec3f, p: vec3f) -> vec3f {
  let arm = abs(p.x); let sleeve = smoothstep(0.231, 0.257, arm); let hem = dot(vec2f(arm, -p.y) - vec2f(0.215, -1.492), vec2f(0.65, 0.76));
  let tape = max((1.0 - sleeve) * seamStripe(p.y - 1.2, 0.02), sleeve * seamStripe(hem - 0.13, 0.018)); let edge = max((1.0 - sleeve) * seamStripe(p.y - 1.2, 0.032), sleeve * seamStripe(hem - 0.13, 0.03));
  return mix(mix(c, vec3f(0.02, 0.024, 0.03), edge), vec3f(0.62, 0.65, 0.66), tape);
}`, [SEAM]),
  trousers: wgslFn(/* wgsl */`
fn kitTrousers(c0: vec3f, p: vec3f) -> vec3f {
  let y = p.y - 1.049; let loop0 = seamStripe(sin(atan2(p.x, p.z - 0.027) * 4.0 + 1.57), 0.17); let belt = seamStripe(y, 0.018) * (1.0 - loop0);
  var hide = vec3f(0.009, 0.014, 0.022) + 0.036 * seamStripe(abs(y) - 0.014, 0.0007);
  let buckle = seamStripe(y, 0.016) * seamStripe(p.x, 0.026) * step(0.11, p.z);
  hide = mix(hide, vec3f(0.43, 0.49, 0.51), buckle * (1.0 - 0.58 * seamStripe(y, 0.012) * seamStripe(p.x, 0.022)));
  return mix(c0, hide, belt) * (1.0 - 0.18 * seamStripe(abs(y) - 0.021, 0.0013));
}`, [SEAM]),
  cap: wgslFn(/* wgsl */`
fn kitCap(c0: vec3f, p: vec3f, front: bool) -> vec3f {
  let bill = step(0.115, p.z) * (1.0 - step(1.767, p.y)); let edge = length(vec2f(p.x * 1.08, p.z - 0.157));
  let piping = seamStripe(edge - 0.079, 0.0008) + seamStripe(edge - 0.074, 0.0006);
  let mark = monogram((p.xy - vec2f(0.0, 1.787)) * 0.54) * step(0.136, p.z);
  return mix(c0 * (1.0 - 0.27 * bill * piping), vec3f(0.006, 0.033, 0.05), max(mark, bill * select(1.0, 0.0, front)));
}`, [SEAM, MONOGRAM]),
};
const PLAIN_BAND: Node = wgslFn(/* wgsl */`fn kitBand(c: vec3f, v: f32) -> vec3f { return c * (1.0 + vec3f(1.6, 4.2, 2.1) * seamStripe(v - 0.456, 0.013)); }`, [SEAM]);
/** The other golfers' clothes: OTHERS in actors/wardrobe.ts. */
const BLOOMS: Node = wgslFn(/* wgsl */`
fn blooms(p: vec2f, ground: vec3f, petal: vec3f, leaf: vec3f, wide: f32) -> vec3f {
  var c = ground; let soft = max(0.012, wide * 14.0);
  for (var layer = 0; layer < 2; layer++) {
    var q = p * select(12.5, 17.0, layer == 0) + f32(layer) * vec2f(0.37, 0.61); let row = floor(q.y); q.x += 0.5 * (row - 2.0 * floor(row / 2.0));
    let id = floor(q); let f = fract(q) - 0.5; let h = fract(sin(dot(id, vec2f(12.9898, 78.233))) * 43758.5453); let a = atan2(f.y, f.x) + h * 6.283; let r = length(f);
    if (layer == 0) { c = mix(c, leaf, 1.0 - smoothstep(-soft, soft, r - 0.42 * pow(abs(cos(a * 1.5)), 0.6))); }
    else if (h > 0.25) { c = mix(c, petal * (0.75 + 0.5 * r / 0.36), 1.0 - smoothstep(-soft, soft, r - 0.36 * (0.72 + 0.28 * abs(cos(a * 2.5))))); c = mix(c, vec3f(0.75, 0.5, 0.06), 1.0 - smoothstep(-soft, soft, r - 0.075)); }
  }
  return c;
}`);
/** `how` is the pattern, bare arms, the mark on the chest and whether the sleeve has a hem. */
const THEIR_SHIRT: Node = wgslFn(/* wgsl */`
fn theirShirt(c0: vec3f, p: vec3f, dye0: vec3f, trim: vec3f, sleeves: vec3f, accent: vec3f, how: vec4f, folds: f32) -> vec3f {
  let cut = how.x; let bare = how.y; var c = c0;
  // Everything that asks how fast it changes from pixel to pixel is worked out first, outside the branches.
  let fineX = fwidth(p.x); let fineY = fwidth(p.y); let ribs = hoopBands(p.y * 150.0, 0.25); let gather = hoopBands(abs(p.x) * 160.0, 0.25); let paneX = hoopBands(p.x * 19.0, 0.035) + hoopBands(p.y * 19.0, 0.035); let paneY = hoopBands(p.x * 19.0 + 0.5, 0.03) + hoopBands(p.y * 19.0 + 0.5, 0.03);
  let slant = p.y + 0.62 * p.x - 1.3; let slantLine = seamStripe(slant + 0.022, 0.0055); let lie = abs(p.x) - 0.082 - 0.05 * smoothstep(1.3, 1.5, p.y); let strapWide = seamStripe(lie, 0.0145); let strapIn = seamStripe(lie, 0.0115); let clip = seamStripe(p.y - 1.088, 0.01);
  let pocketTop = seamStripe(p.y - 1.215, 0.0016); let pocketSide = seamStripe(abs(p.x) - 0.075 - 0.45 * max(0.0, 1.215 - p.y), 0.0016); let cord = seamStripe(abs(p.x) - 0.026 - 0.05 * (1.52 - p.y), 0.0028); let mark = monogram((p.xy - vec2f(0.094, 1.438)) * 0.8) * step(0.103, p.z);
  let arm = abs(p.x); let hem = dot(vec2f(arm, -p.y) - vec2f(0.215, -1.492), vec2f(0.65, 0.76)); let sleeve = smoothstep(0.231, 0.257, arm);
  let wide = hoopBands(p.y * 9.0, 0.2); let thin = hoopBands(p.y * 60.0, 0.17); var dye = dye0;
  if (cut >= 0.5) {
    if (cut < 1.5) { dye = mix(dye, trim, wide); } else if (cut < 2.5) { dye = mix(dye, trim, thin); } else if (cut < 3.5) { dye = mix(dye, trim, smoothstep(1.4, 1.404, p.y - 0.13 * arm)); }
    else if (cut < 4.5) { let q = p.xy * vec2f(9.0, 6.0); let d = abs(fract(q.x) - 0.5) + abs(fract(q.y) - 0.5); dye = mix(dye, trim, smoothstep(0.5, 0.48, d) * (1.0 - sleeve) * step(0.0, p.z) * 0.85); }
    else if (cut < 5.5) { dye = blooms(vec2f(p.x + 0.7 * p.z * sign(p.x), p.y), dye, trim, accent, fineY); }
    else if (cut < 6.5) { let k = abs(sin(arm * 95.0 + 1.1 * sin(p.y * 120.0))); dye *= mix(1.0, 0.72 + 0.4 * k, 1.0 - smoothstep(0.004, 0.012, fineX)) * (1.0 - 0.25 * ribs * step(p.y, 1.1)); }
    else if (cut < 7.5) { dye = mix(dye, trim, smoothstep(-0.0008, 0.0008, slant)); dye = mix(dye, accent, slantLine); }
    else if (cut < 8.5) {
      let front = step(0.03, p.z); let pocket = max(pocketTop * step(arm, 0.075), pocketSide * step(p.y, 1.215) * step(1.1, p.y)); dye *= 1.0 - 0.45 * pocket * front - 0.22 * gather * step(p.y, 1.095) * (1.0 - sleeve);
      dye = mix(dye, trim, front * cord * step(1.36 + 0.02 * step(0.0, p.x), p.y) * step(p.y, 1.53));
    }
    else if (cut < 9.5) { let strap = strapWide * (1.0 - sleeve); dye = mix(dye, accent * (0.72 + 0.28 * strapIn), strap); dye = mix(dye, vec3f(0.55, 0.42, 0.16), strap * clip); }
    else { dye = mix(mix(dye, trim, min(1.0, paneX)), accent, min(1.0, paneY) * 0.8); }
  }
  // The game's mark, and the fine rib of a good polo.
  let rib = 0.5 + 0.5 * cos(p.y * 418.88); dye *= 1.0 + 0.16 * how.z * rib * rib * (1.0 - smoothstep(0.002, 0.009, fineY)); dye = mix(dye, trim, how.z * mark);
  // A knitted top has no buttons.
  if ((cut > 5.5 && cut < 6.5) || (cut > 7.5 && cut < 8.5)) { c = mix(c, vec3f(0.86) * folds, (1.0 - smoothstep(0.024, 0.036, arm)) * step(1.36, p.y) * step(0.0, p.z)); }
  let cuff = smoothstep(0.162, 0.166, hem) * sleeve;
  dye = mix(dye, trim, sleeve * seamStripe(hem - 0.158, 0.004) * how.w);
  dye = mix(dye, sleeves, cuff);
  return mix(c, vec3f(1.0), cuff * bare) * dye;
}`, [HOOPS, SEAM, MONOGRAM, BLOOMS]);
/** A trucker's hat has netting behind, and a cap worn backward shows the forehead above its strap. `kind` is 1 for the one and -1 for the other. */
const THEIR_CAP: Node = wgslFn(/* wgsl */`
fn theirCap(c0: vec3f, p: vec3f, trim: vec3f, crest: f32, kind: f32) -> vec3f {
  let bill = step(0.115, p.z) * (1.0 - step(1.767, p.y)); let net = vec2f(atan2(p.x, p.z - 0.056) * 34.0, p.y * 330.0); let far = 1.0 - smoothstep(0.3, 0.9, fwidth(net.y)); let mark = monogram((p.xy - vec2f(0.0, 1.787)) * 0.54) * step(0.136, p.z); let mesh = max(0.0, kind);
  var c = mix(c0, trim * (1.0 - 0.6 * far * (1.0 - smoothstep(0.12, 0.34, length(fract(net) - 0.5)))), mesh * (1.0 - smoothstep(0.093, 0.0945, p.z)) * step(1.752, p.y));
  c = mix(c, trim, mesh * bill); c = mix(c, trim, crest * mark); return c * (1.0 - 0.18 * bill);
}`, [SEAM, MONOGRAM]);
const THEIR_TROUSERS: Node = wgslFn(/* wgsl */`
fn theirTrousers(c0: vec3f, p: vec3f, dye: vec3f, trim: vec3f, accent: vec3f, plaid: f32, cut: f32, belted: f32) -> vec3f {
  let q = vec2f(atan2(p.z - 0.02, abs(p.x) - 0.1) * 0.09, p.y) * 14.0;
  let warp = hoopBands(q.x, 0.2) + hoopBands(q.y, 0.2); let line = hoopBands(q.x + 0.5, 0.03) + hoopBands(q.y + 0.5, 0.03);
  var c = c0; if (plaid > 0.5) { c = mix(mix(c, c * dye * 1.3, warp * 0.5), trim, min(1.0, line) * 0.7); }
  let piping = seamStripe(p.z - 0.022, 0.006) * step(0.1, abs(p.x)) * step(p.y, 1.02); if (cut > 6.5 && cut < 7.5) { c = mix(c, accent, piping); }
  let y = p.y - 1.049; let belt = seamStripe(y, 0.018); let buckle = seamStripe(y, 0.016) * seamStripe(p.x, 0.026) * step(0.11, p.z);
  return mix(c, mix(vec3f(0.05, 0.03, 0.02), vec3f(0.43, 0.49, 0.51), buckle), belt * belted);
}`, [HOOPS, SEAM]);

const LEATHER: Record<'shoe' | 'glove', Node> = {
  shoe: wgslFn(/* wgsl */`
fn shoeLeather(c0: vec3f, p: vec3f) -> vec3f {
  let sole = p.y - 0.004 * cos(31.0 * p.z); let tread = 1.0 - smoothstep(0.011, 0.014, sole);
  var rubber = mix(vec3f(0.74, 0.76, 0.72), vec3f(0.01, 0.027, 0.038), tread); rubber *= 1.0 - 0.28 * seamStripe(sole - 0.025, 0.001);
  let c = mix(min(vec3f(0.9), c0 * 1.34), rubber, 1.0 - smoothstep(0.029, 0.031, sole));
  let counter = seamStripe(p.y + 0.45 * p.z - 0.056, 0.007) * (1.0 - smoothstep(-0.01, 0.03, p.z));
  return mix(c, vec3f(0.01, 0.27, 0.24), counter);
}`, [SEAM]),
  glove: wgslFn(/* wgsl */`
fn gloveLeather(c0: vec3f, p: vec3f) -> vec3f {
  let hand = p - vec3f(0.52704, 1.15746, 0.21769);
  let along = dot(hand, vec3f(0.5052, -0.4825, 0.7155)); let across = dot(hand, vec3f(-0.43, 0.59, 0.68)); let side = dot(hand, vec3f(0.75, 0.66, -0.08));
  let cuff = seamStripe(along - 0.009, 0.015); let seam = seamStripe(along - 0.022, 0.001) + seamStripe(along + 0.002, 0.001);
  let lattice = vec2f(across, along + 0.18 * across) / 0.005; let panel = smoothstep(0.013, 0.025, side) * (1.0 - smoothstep(0.096, 0.115, along));
  let fade = 1.0 - smoothstep(0.3, 0.95, max(fwidth(lattice.x), fwidth(lattice.y))); let holes = 1.0 - smoothstep(0.065, 0.18, length(fract(lattice) - 0.5));
  let c = c0 * (1.0 - 0.45 * panel * fade * holes * (1.0 - cuff) - 0.28 * seam);
  return mix(c, vec3f(0.012, 0.047, 0.065), seamStripe(along - 0.003, 0.003));
}`, [SEAM]),
};

// ---------------------------------------------------------------- the face
const FACE_SHAPE: Node = wgslFn(/* wgsl */`
fn faceShape(position: vec3f, under: f32, woman: f32) -> vec3f {
  // A narrower jaw, a smaller chin and nose, and fuller lips.
  var t = position; let f = position * 1000.0; let a = abs(f.x); let on = woman * smoothstep(60.0, 95.0, f.z); let low = smoothstep(1702.0, 1648.0, f.y) * smoothstep(1604.0, 1622.0, f.y);
  t.x *= 1.0 - on * low * 0.23; t.x *= 1.0 - woman * 0.1 * smoothstep(1520.0, 1560.0, f.y) * smoothstep(1650.0, 1615.0, f.y); t.y += on * 0.009 * smoothstep(1660.0, 1630.0, f.y) * smoothstep(1600.0, 1622.0, f.y) * smoothstep(55.0, 20.0, a);
  let n = (f.y - 1702.0) / 15.0; let w = a / 15.0; let nose = exp(-n * n - w * w) * smoothstep(135.0, 160.0, f.z); t.z -= on * nose * 0.008; t.x *= 1.0 - on * nose * 0.26;
  let l = (f.y - 1669.0) / 7.0; let m = a / 17.0; t.z += on * exp(-l * l - m * m) * 0.0024;
  let hat = under * smoothstep(1.758, 1.785, position.y); t.x = mix(t.x, 0.0, hat); t.z = mix(t.z, 0.05, hat);
  return t;
}`);
const FACE_PAINT: Node = wgslFn(/* wgsl */`
fn facePaint(c0: vec3f, face: vec3f, beard: f32, woman: f32, shaven: f32, age: f32, stubble: vec3f, own: vec3f) -> vec3f {
  // Millimetres. Jaw, chin and upper lip, clear of the mouth.
  var c = c0; let f = face * 1000.0; let a = abs(f.x); let top = 1664.0 + 0.62 * max(0.0, a - 22.0);
  let jaw = smoothstep(top + 9.0, top - 5.0, f.y) * smoothstep(1600.0, 1624.0, f.y) * smoothstep(40.0, 70.0, f.z);
  let lip = smoothstep(30.0, 22.0, a) * smoothstep(1676.0, 1680.0, f.y) * smoothstep(1691.0, 1685.0, f.y) * step(110.0, f.z);
  let mouth = smoothstep(27.0, 20.0, a) * smoothstep(1660.0, 1664.0, f.y) * smoothstep(1680.0, 1675.0, f.y);
  let grain = 0.72 + 0.28 * fract(sin(dot(floor(f.xy * 3.0), vec2f(12.9898, 78.233))) * 43758.5453);
  c = mix(c, stubble, clamp(max(jaw, lip) * (1.0 - mouth), 0.0, 1.0) * beard * grain);
  // Clear skin where the picture has a shadow of a beard, and a little colour on the lips and cheeks.
  c = mix(c, own * vec3f(0.6, 0.32, 0.215), shaven * max(jaw, lip) * (1.0 - mouth) * 0.85);
  c = mix(c, own * vec3f(0.5, 0.115, 0.115), woman * mouth * 0.7 * step(120.0, f.z));
  let k = (a - 42.0) / 15.0; let j = (f.y - 1700.0) / 13.0;
  c *= mix(vec3f(1.0), vec3f(1.1, 0.93, 0.93), woman * exp(-k * k - j * j));
  // Age: across the forehead, from the nose to the corners of the mouth, beside the eyes and beneath them.
  let bend = f.y + 2.0 * sin(f.x * 0.11); let b1 = (bend - 1772.0) / 1.1; let b2 = (bend - 1780.0) / 1.1; let b3 = (bend - 1788.0) / 1.1; let brow = (exp(-b1 * b1) + 0.9 * exp(-b2 * b2) + 0.6 * exp(-b3 * b3)) * (1.0 - smoothstep(24.0, 40.0, a));
  let e = (a - 19.0 - 0.36 * (1700.0 - f.y)) / 1.7; let fold = exp(-e * e) * smoothstep(1662.0, 1674.0, f.y) * (1.0 - smoothstep(1694.0, 1704.0, f.y));
  let g = (abs(f.y - 1737.0) - 0.35 * (a - 50.0)) / 0.9; let crow = exp(-g * g) * smoothstep(50.0, 55.0, a) * (1.0 - smoothstep(60.0, 68.0, a)); let h = (f.y - 1726.0 - 0.012 * (a - 32.0) * (a - 32.0)) / 1.6; let bag = exp(-h * h) * smoothstep(17.0, 24.0, a) * (1.0 - smoothstep(42.0, 50.0, a));
  return c * (vec3f(1.0) - age * step(90.0, f.z + 30.0 * step(50.0, a)) * min(0.6, brow * 0.3 + fold * 0.42 + crow * 0.3 + bag * 0.32) * vec3f(0.8, 1.0, 1.0));
}`);

/** Skin: a warm wrap where the light runs out, no shine inside folds, and a little warm scatter in light from the ground. */
class SkinLight extends PhysicalLightingModel {
  constructor() { super(false, true); }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  direct(input: any, builder: any): void {
    (super.direct as (a: unknown, b: unknown) => void)(input, builder);
    if (input.lightNode?.light && !input.lightNode.light.isDirectionalLight) return;
    const turned = dot(normalView, input.lightDirection), wrap = smoothstep(-0.45, 0.2, turned).sub(smoothstep(0, 0.63, turned));
    input.reflectedLight.directDiffuse.addAssign(diffuseColor.rgb.mul(vec3(0.85, 0.3, 0.13)).mul(input.lightColor).mul(wrap).mul(0.22 / Math.PI));
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  indirect(builder: any): void {
    (super.indirect as (b: unknown) => void)(builder);
    const light = builder.context.reflectedLight, cavity = smoothstep(0.08, 0.34, diffuseColor.r), sheen = this as unknown as { sheenSpecularDirect: Node; sheenSpecularIndirect: Node };
    for (const k of [light.indirectSpecular, light.directSpecular, sheen.sheenSpecularDirect, sheen.sheenSpecularIndirect]) k?.mulAssign(cavity);
    light.indirectDiffuse.mulAssign(vec3(1.12, 0.98, 1.02));
  }
}

type Look = Record<string, { value: unknown }>;
/** Where the shadows of the distant figures are drawn, as in people/crowd.ts. */
const tileAt = (i: Node, across: number): Node => vec2(i.mod(across), i.div(across).floor());

makers({
  crowd: (_, data, { like }) => figure(data as unknown as Record<string, IUniform>, false, like),
  gallery: (_, data, { like }) => figure(data as unknown as Record<string, IUniform>, true, like),
  'crowd-cast': (from, data) => {
    const d = data as unknown as Record<string, IUniform> & { grid: { value: { across: number; down: number; reach: number } } }, { across, down, reach } = d.grid.value, m = new NodeMaterial();
    m.side = from.side; m.blending = from.blending; m.depthTest = m.depthWrite = false; m.fog = false;
    const rig = vec4(attribute('aRig', 'uvec4')), who = attribute('aPose', 'vec4'), poses = texture(d.uPoses.value as Texture), looks = texture(d.uLooks.value as Texture), right = uniform(d.uRight.value as Vector3), up = uniform(d.uUp.value as Vector3);
    const part = rig.w, isPart = (p: number): Node => part.sub(p).abs().lessThan(0.5), L = (i: number): Node => LOOK({ looks, who: who.w, i: float(i).toInt() });
    const place = Fn(() => {
      const shape = SHAPED({ p0: positionGeometry, b: vec2(L(2).a, L(3).a) }), p = isPart(PART.shirt).or(isPart(PART.trousers)).select(shape, positionGeometry);
      const stood = BLEND({ t: poses, rig, rows: who.xyz }).mul(vec4(p, 1)).xyz.mul(WORN({ looks, who: who.w, part }));
      const q = referenceAttribute('instanceMatrix', 'mat4').mul(vec4(stood, 0)).xyz.sub(vec3(0, 0.85, 0));
      return vec2(dot(q, right), dot(q, up)).div(reach);
    })();
    const at = varying(place, 'vAt'), slot = attribute('aSlope', 'vec3').z;
    m.vertexNode = vec4(tileAt(slot, across).add(place.mul(0.5)).add(0.5).div(vec2(across, down)).mul(2).sub(1), 0.5, 1);
    m.fragmentNode = Fn(() => { Discard(max(abs(at.x), abs(at.y)).greaterThan(0.95)); return vec4(1); })();
    return m;
  },
  'crowd-ground': (from, data) => {
    const d = data as unknown as Record<string, IUniform> & { grid: { value: { across: number; down: number; reach: number; tile: number } } }, { across, down, reach, tile } = d.grid.value, m = new NodeMaterial(), was = from as unknown as { blendSrc: never; blendDst: never };
    m.transparent = true; m.depthWrite = false; m.side = from.side; m.blending = from.blending; m.blendSrc = was.blendSrc; m.blendDst = was.blendDst; m.fog = false;
    const M = referenceAttribute('instanceMatrix', 'mat4'), slope = attribute('aSlope', 'vec3'), sun = uniform(d.uSun.value as Vector3), right = uniform(d.uRight.value as Vector3), up = uniform(d.uUp.value as Vector3);
    const n = vec3(slope.x.negate(), 1, slope.y.negate()), flat = vec3(0, 0.85, 0).add(right.mul(positionGeometry.x).add(up.mul(positionGeometry.y)).mul(reach));
    // Slide the picture down the sunlight until it lies on the slope the golfer stands on.
    const t = dot(flat, n).div(dot(sun, n)), q = M.element(3).xyz.add(flat.sub(sun.mul(t))), far = length(q.sub(cameraPosition));
    const w = q.add(normalize(cameraPosition.sub(q)).mul(far.mul(0.004).add(0.03))).add(vec3(0, 0.012, 0));
    m.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(w, 1));
    const at = varying(tileAt(slope.z, across).add(positionGeometry.xy.mul(0.5)).add(0.5).div(vec2(across, down)), 'vTile'), far3 = varying(vec3(positionGeometry.xy, t.div(2.2).clamp(0, 1)), 'vFar');
    const tiles = texture(d.uTiles.value as Texture);
    m.fragmentNode = Fn(() => {
      Discard(max(abs(far3.x), abs(far3.y)).greaterThan(0.93));
      // Softer the further it falls. A picture drawn on the card is kept top row first here.
      const r = vec2(1 / (tile * across), 1 / (tile * down)).mul(far3.z.mul(1.6).add(0.6)), c = vec2(at.x, oneMinus(at.y)), read = (o: Node): Node => textureLevel(tiles, c.add(o), 0).r;
      const s = read(vec2(0, 0)).add(read(vec2(r.x, 0))).add(read(vec2(r.x.negate(), 0))).add(read(vec2(0, r.y))).add(read(vec2(0, r.y.negate())));
      return vec4(mix(vec3(1), vec3(0.27, 0.34, 0.47), s.div(5)), 1);
    })();
    return m;
  },
  shoe: (_, __, { like }) => leather(like, 'shoe'),
  glove: (_, __, { like }) => leather(like, 'glove'),
  cloth: (_, data, { like }) => {
    const d = data as unknown as { kind: Kind; panel: Kind | 'work'; weave: number; knit: Texture; own?: Look }, m = like() as Made;
    const u = d.own, rest = varying(u ? attribute('rest', 'vec3') : positionGeometry, 'vRest'), woven = varying(uv(), 'vCloth'), v = (name: string, type: string): Node => live(u![name] as IUniform, type);
    if (u) reshape(m, (p) => SHAPED({ p0: p, b: live(u.uBuild as IUniform, 'vec2') }));
    // Worked out once, for the colour and the slope alike.
    const folds: Node = d.kind === 'shirt' ? SHIRT_FOLDS({ p: rest }).toVar('folds') : d.kind === 'trousers' ? TROUSER_FOLDS({ p: rest }).toVar('folds') : float(0);
    let c: Node = materialColor.rgb; if (d.kind !== 'plain') c = c.mul(SHADE[d.kind]({ p: rest, folds: d.kind === 'shirt' ? folds.w : folds }));
    if (u) {
      if (d.kind === 'shirt') c = THEIR_SHIRT({ c0: c, p: rest, dye0: v('uDye', 'color'), trim: v('uTrim', 'color'), sleeves: v('uArm', 'color'), accent: v('uAccent', 'color'), how: vec4(v('uCut', 'float'), v('uBare', 'float'), v('uCrest', 'float'), v('uHem', 'float')), folds: SHADE.shirt({ p: rest, folds: folds.w }) });
      else if (d.kind === 'trousers') c = THEIR_TROUSERS({ c0: c, p: rest, dye: v('uDye', 'color'), trim: v('uTrim', 'color'), accent: v('uAccent', 'color'), plaid: v('uPlaid', 'float'), cut: v('uCut', 'float'), belted: v('uBelt', 'float') });
      else if (d.kind === 'cap') { const kind = v('uMesh', 'float'), plain = THEIR_CAP({ c0: c, p: rest, trim: v('uTrim', 'color'), crest: v('uCrest', 'float'), kind }); c = Fn(() => { Discard(kind.lessThan(-0.5).and(rest.z.lessThan(0)).and(rest.y.greaterThan(1.757)).and(length(vec2(rest.x.div(0.036), rest.y.sub(1.757).div(0.034))).lessThan(1))); return plain; })(); }
    } else if (d.panel === 'plain') c = PLAIN_BAND({ c, v: woven.y });
    else if (d.panel === 'cap') c = PANELS.cap({ c0: c, p: rest, front: frontFacing });
    else if (d.panel === 'trousers') c = PANELS.trousers({ c0: c, p: rest });
    else c = PANELS[d.panel]({ c, p: rest });
    m.colorNode = vec4(c, 1);
    const knit = texture(d.knit, woven.mul(d.weave));
    m.normalNode = Fn(() => {
      const slopes = knit.xy.mul(2).sub(1).mul(oneMinus(smoothstep(1, 5, length(positionView))));
      const threads = max(fwidth(woven.x), fwidth(woven.y)).mul(d.weave * 8);
      const n = normalize(materialNormal.add(vec3(slopes.mul(0.11).mul(oneMinus(smoothstep(0.14, 0.5, threads))), 0))).toVar();
      if (d.kind !== 'plain') {
        const across = (f: Node): Node => {
          if (d.kind !== 'shirt') return f(HEIGHT[d.kind as 'trousers' | 'cap']({ p: rest, folds }));
          return dot(folds.xyz, f(rest)).mul(0.0085);
        };
        const px = dFdx(positionView), py = dFdy(positionView), rx = cross(py, n), ry = cross(n, px), area = dot(px, rx);
        const slope = sign(area).mul(rx.mul(across(dFdx)).add(ry.mul(across(dFdy))));
        n.assign(normalize(n.mul(abs(area)).sub(slope)));
        // Bare skin has no weave and no folds.
        if (u && d.kind === 'shirt') { const arm = abs(rest.x), hem = dot(vec2(arm, rest.y.negate()).sub(vec2(0.215, -1.492)), vec2(0.65, 0.76)); n.assign(normalize(mix(n, normalView, smoothstep(0.162, 0.166, hem).mul(smoothstep(0.231, 0.257, arm)).mul(v('uBare', 'float'))))); }
      }
      return n;
    })();
    return m;
  },
  // The irises move inside their sockets, and hold a small sky reflection even when the brim cuts off the sun.
  eyes: (_, data, { like }) => {
    const { map, gaze, iris } = data as unknown as { map: Texture; gaze: Vector2; iris: IUniform }, m = like() as Made; m.map = null;
    const at = uv().sub(uniform(gaze)), white = materialColor.mul(texture(map, at)), tint = live(iris, 'color'), out = min(length(at.sub(vec2(0.7055, 0.7035))), length(at.sub(vec2(0.2935, 0.2975))));
    m.colorNode = vec4(mix(white.rgb, tint.mul(dot(white.rgb, vec3(0.3, 0.59, 0.11))).mul(26), oneMinus(smoothstep(0.106, 0.119, out)).mul(tint.r.add(tint.g).add(tint.b).greaterThan(0.001).toFloat())), 1);
    const ray = reflect(normalize(positionView), normalView);
    m.emissiveNode = vec3(0.23, 0.26, 0.31).mul(smoothstep(0.989, 0.999, dot(ray, normalize(vec3(-0.33, 0.03, 1)))));
    return m;
  },
  // Both sides of each hair card share an outward normal.
  hair: (_, __, { like }) => { const m = like() as Made; m.normalNode = normalViewGeometry; return m; },
  skin: (from, data, { like }) => {
    const marks = (data as unknown as { marks?: Record<string, IUniform> }).marks, m = like() as Made;
    m.setupLightingModel = () => new SkinLight();
    if (marks) {
      // Values that are read again for every picture, so that a new face needs no shader of its own.
      const v = (name: string, type = 'float'): Node => live(marks[name], type);
      reshape(m, (p) => FACE_SHAPE({ position: p, under: v('uUnder'), woman: v('uShape') }));
      m.colorNode = vec4(FACE_PAINT({ c0: materialColor.rgb, face: varying(attribute('rest', 'vec3'), 'vFace'), beard: v('uBeard'), woman: v('uWoman'), shaven: v('uShaven'), age: v('uAge'), stubble: v('uStubble', 'color'), own: reference('color', 'color', from as MeshStandardMaterial) }), 1);
    }
    return m;
  },
});

function leather(like: () => NodeMaterial, kind: 'shoe' | 'glove'): NodeMaterial {
  const m = like() as Made;
  m.colorNode = vec4(LEATHER[kind]({ c0: materialColor.rgb, p: varying(positionGeometry, 'vRest') }), 1);
  return m;
}
