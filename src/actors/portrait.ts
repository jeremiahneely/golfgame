import { BufferAttribute, Color, DoubleSide, MathUtils, MeshPhysicalMaterial, MeshStandardMaterial, Vector2, Vector3, type BufferGeometry, type IUniform } from 'three';
import type { Body, GolferAssets } from './body';
import type { Look } from '../people/look';
import { smooth } from './smooth';
import { BUILD } from './wardrobe';
import { port } from '../render/port';
import { hairColour } from './hair';

const { smoothstep, clamp } = MathUtils;

/** Facial landmarks are in millimetres on the MakeHuman bind mesh (+z forward).
 * Shape the two eyelids and their lashes together, before binding to the head.
 * One relative morph lets the upper lid follow a downward glance as well as blink. */
export function shapePortrait(g: BufferGeometry, name: string) {
  if (name === 'eyes') { smooth(g); return; }
  if (name === 'hair') {
    // Light overlapping cards as a single scalp. Keep the original packed
    // normals intact because several golfers may share the same ArrayBuffer.
    const p = g.attributes.position, n = new Vector3(), radial = new Vector3();
    const normals = new BufferAttribute(new Float32Array(p.count * 3), 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      // The rear rim drops about 25 mm. Tuck only the strands above the ears.
      const rim = 1.766 - .025 * clamp((.077 - z) / .1, 0, 1);
      const fit = smoothstep(y, rim - .016, rim) * (1 - smoothstep(z, .078, .11));
      const width = .082 - 2.9 * (z - .037) ** 2;
      p.setX(i, MathUtils.lerp(x, clamp(x, -width, width), fit));
      radial.set(x, .7 * (y - 1.74), .65 * (z - .052)).normalize();
      n.fromBufferAttribute(g.attributes.normal, i).lerp(radial, .82).normalize();
      normals.setXYZ(i, n.x, n.y, n.z);
    }
    g.setAttribute('normal', normals);
    return;
  }
  if (name !== 'skin' && name !== 'lashes' && name !== 'brows') return;
  const p = g.attributes.position, lid = new BufferAttribute(new Float32Array(p.count * 3), 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) * 1000, a = Math.abs(x), y = p.getY(i) * 1000, z = p.getZ(i) * 1000;
    if (y < 1615 || z < 50) continue;
    // Slightly higher cheekbones, stronger jaw, less protruding lips. Let each
    // change die out before the corresponding seam at the neck, ear or cap.
    const oval = (cx: number, cy: number, w: number, h: number) => Math.exp(-(((a - cx) / w) ** 2) - ((y - cy) / h) ** 2);
    if (name === 'skin') {
      const front = smoothstep(z, 70, 125) * smoothstep(y, 1615, 1629);
      const jaw = 4 * oval(50, 1652, 28, 26) + 1.8 * oval(32, 1630, 22, 21);
      const cheek = 1.6 * oval(46, 1711, 17, 12) - 2.4 * oval(47, 1686, 14, 18);
      p.setXYZ(i, (x + front * Math.sign(x) * (jaw + cheek)) / 1000,
        (y + front * (2.2 + .03 * x) * oval(24, 1665, 11, 8)) / 1000,
        (z + front * (cheek + 3.4 * oval(0, 1639, 21, 16) - 3.6 * oval(0, 1671, 19, 10))) / 1000);
    }
    if (name === 'brows') {
      p.setY(i, (y - 1.5 * oval(16, 1748, 14, 9) + .65 * oval(42, 1751, 12, 8)) / 1000);
      continue;
    }
    if (a < 16 || a > 49 || y < 1725 || y > 1750 || z < 137) continue;
    const top = name === 'lashes' ? g.attributes.uv.getY(i) > .4 : y > 1737.45;
    const gap = Math.max(0, 1 - ((a - 32.8) / 14.2) ** 2);
    const weight = name === 'lashes' ? 1 : smoothstep(z, 137, 144) * (1 - smoothstep(Math.abs(y - (top ? 1741 : 1735)), 3, 8));
    lid.setXYZ(i, 0, gap * weight * (top ? -.0066 : .0025), gap * weight * .00065);
  }
  if (name === 'brows') return;
  g.morphTargetsRelative = true;
  g.morphAttributes.position = [lid];
}

/** The eyeballs have two separate UV islands with the same scale and handedness.
 * Move the irises inside the sockets, leaving the highlight on the cornea. */
class Eyes extends MeshStandardMaterial {
  readonly gaze = new Vector2();
  /** Colour of the iris. Black leaves the picture's own brown. */
  readonly iris: IUniform<Color> = { value: new Color(0) };
  last = -1;
  readonly local = new Vector3();

  constructor(tex: GolferAssets['tex']) {
    super({ map: tex.eyes, roughness: .25, color: 0xd2c4b8 });
    this.onBeforeCompile = (s) => {
      s.uniforms.uGaze = { value: this.gaze }; s.uniforms.uIris = this.iris;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nuniform vec2 uGaze;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv -= uGaze;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uIris;').replace('#include <map_fragment>', /* glsl */`#include <map_fragment>
        { float d = min(distance(vMapUv, vec2(.7055, .7035)), distance(vMapUv, vec2(.2935, .2975))), lit = dot(diffuseColor.rgb, vec3(.3, .59, .11));
          diffuseColor.rgb = mix(diffuseColor.rgb, uIris * lit * 7., step(.001, uIris.r + uIris.g + uIris.b) * smoothstep(.119, .106, d)); }`).replace('#include <aomap_fragment>', /* glsl */`#include <aomap_fragment>
        // Small sky reflection even when the brim cuts off direct sunlight.
        vec3 ray = reflect(-normalize(vViewPosition), normal);
        float glint = smoothstep(.989, .999, dot(ray, normalize(vec3(-.33, .03, 1.))));
        reflectedLight.indirectSpecular += vec3(.23, .26, .31) * glint;`);
    };
    port(this, 'eyes', { map: tex.eyes, gaze: this.gaze, iris: this.iris });
  }
}

export function aimEyes(body: Body, seconds: number, target: { x: number; y: number; z: number } | null) {
  const eyes = body.meshes.find(m => m.name === 'eyes')?.material;
  if (!(eyes instanceof Eyes)) return;
  const follow = eyes.last < 0 ? 1 : 1 - Math.exp(-24 * (seconds - eyes.last));
  eyes.last = seconds;
  const v = eyes.local.set(0, 0, 0);
  if (target) {
    body.bones.head.worldToLocal(v.copy(target));
    // Midpoint between the eyes relative to the head pivot.
    v.y -= .039; v.z -= .088; v.normalize();
  }
  // A 12 mm eyeball and 17 UV units per metre. Compress vertical
  // motion slightly to avoid disappearing beneath the lower eyelid.
  eyes.gaze.x += (clamp(v.x * .204, -.09, .09) - eyes.gaze.x) * follow;
  eyes.gaze.y += (clamp(v.y * .164, -.049, .049) - eyes.gaze.y) * follow;
  const t = seconds % 4.8, blink = target ? 0 : smoothstep(t, 3.45, 3.52) * (1 - smoothstep(t, 3.52, 3.65));
  const close = Math.max(blink, clamp(.09 - 2.4 * eyes.gaze.y, 0, 1));
  for (const m of body.meshes) {
    if ((m.name === 'skin' || m.name === 'lashes') && m.morphTargetInfluences) m.morphTargetInfluences[0] = close;
  }
}

/** Other golfers than the player have a `look`: their own skin, hair and perhaps a beard, on the same pictures. */
export function portraitMaterials(tex: GolferAssets['tex'], look?: Look) {
  const hair = new MeshPhysicalMaterial({
    map: tex.hair, alphaTest: .28, alphaToCoverage: true, roughness: .8, specularIntensity: .14, side: DoubleSide, color: 0xb39b81,
  });
  hair.onBeforeCompile = s => {
    // Both sides of each hair card share an outward normal.
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
  };
  port(hair, 'hair');
  const skin = new MeshPhysicalMaterial({
    map: tex.skin, bumpMap: tex.skin, bumpScale: .27, color: 0xf4e7df, roughness: .59,
    specularIntensity: .5, sheen: .11, sheenRoughness: .6, sheenColor: new Color(.9, .35, .22),
  });
  // Warm wrap at the light terminator. Keep the actor shadow over the face.
  const marks: FaceMarks = { uBeard: { value: 0 }, uStubble: { value: new Color() }, uUnder: { value: 0 }, uWoman: { value: 0 }, uShape: { value: 0 }, uShaven: { value: 0 }, uAge: { value: 0 }, uSleeve: { value: 0 }, uArm: { value: new Color() }, uBuild: { value: new Vector2() } };
  if (look) skin.customProgramCacheKey = () => 'skin-other';
  skin.onBeforeCompile = (s) => {
    if (look) {
      Object.assign(s.uniforms, marks);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec3 rest; varying vec3 vFace; uniform float uUnder, uShape; uniform vec2 uBuild;\n${BUILD}`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvFace = rest; if (position.y < 1.6) transformed = shaped(transformed, uBuild);
{ // A narrower jaw, a smaller chin and nose, and fuller lips.
  vec3 f = position * 1000.0; float a = abs(f.x), on = uShape * smoothstep(60.0, 95.0, f.z), low = smoothstep(1702.0, 1648.0, f.y) * smoothstep(1604.0, 1622.0, f.y);
  transformed.x *= 1.0 - on * low * 0.23; transformed.x *= 1.0 - uShape * 0.1 * smoothstep(1520.0, 1560.0, f.y) * smoothstep(1650.0, 1615.0, f.y); transformed.y += on * 0.009 * smoothstep(1660.0, 1630.0, f.y) * smoothstep(1600.0, 1622.0, f.y) * smoothstep(55.0, 20.0, a);
  float nose = exp(-pow((f.y - 1702.0) / 15.0, 2.0) - pow(a / 15.0, 2.0)) * smoothstep(135.0, 160.0, f.z); transformed.z -= on * nose * 0.008; transformed.x *= 1.0 - on * nose * 0.26;
  float lips = exp(-pow((f.y - 1669.0) / 7.0, 2.0) - pow(a / 17.0, 2.0)); transformed.z += on * lips * 0.0024; }\n{ float under = smoothstep(1.758, 1.785, position.y); transformed.xz = mix(transformed.xz, vec2(0.0, 0.05), uUnder * under); }`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vFace; uniform float uBeard, uWoman, uShaven, uAge; uniform float uSleeve; uniform vec3 uStubble, uArm;').replace('#include <map_fragment>', /* glsl */`#include <map_fragment>
        {
          // Millimetres. Jaw, chin and upper lip, clear of the mouth.
          vec3 f = vFace * 1000.0; float a = abs(f.x), top = 1664.0 + 0.62 * max(0.0, a - 22.0);
          float jaw = smoothstep(top + 9.0, top - 5.0, f.y) * smoothstep(1600.0, 1624.0, f.y) * smoothstep(40.0, 70.0, f.z);
          float lip = smoothstep(30.0, 22.0, a) * smoothstep(1676.0, 1680.0, f.y) * smoothstep(1691.0, 1685.0, f.y) * step(110.0, f.z);
          float mouth = smoothstep(27.0, 20.0, a) * smoothstep(1660.0, 1664.0, f.y) * smoothstep(1680.0, 1675.0, f.y);
          float grain = 0.72 + 0.28 * fract(sin(dot(floor(f.xyz.xy * 3.0), vec2(12.9898, 78.233))) * 43758.5453);
          diffuseColor.rgb = mix(diffuseColor.rgb, uStubble, clamp(max(jaw, lip) * (1.0 - mouth), 0.0, 1.0) * uBeard * grain);
          // The arm of somebody in long sleeves, down to the cuff.
          float wrist = dot(vec3(abs(vFace.x), vFace.yz) - vec3(0.527, 1.157, 0.218), vec3(-0.505, 0.483, -0.716)), covered = uSleeve * smoothstep(0.2, 0.21, abs(vFace.x)) * smoothstep(0.012, 0.0135, wrist);
          diffuseColor.rgb = mix(diffuseColor.rgb, uArm * (0.93 - 0.2 * smoothstep(0.003, 0.0, abs(wrist - 0.028))), covered);
          // Clear skin where the picture has a shadow of a beard, and a little colour on the lips and cheeks.
          vec3 clear = diffuse * vec3(0.6, 0.32, 0.215);
          diffuseColor.rgb = mix(diffuseColor.rgb, clear, uShaven * max(jaw, lip) * (1.0 - mouth) * 0.85);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * vec3(0.5, 0.115, 0.115), uWoman * mouth * 0.7 * step(120.0, f.z));
          diffuseColor.rgb *= mix(vec3(1.0), vec3(1.1, 0.93, 0.93), uWoman * exp(-pow((a - 42.0) / 15.0, 2.0) - pow((f.y - 1700.0) / 13.0, 2.0)));
          // Age: across the forehead, from the nose to the corners of the mouth, beside the eyes and beneath them.
          float bend = f.y + 2.0 * sin(f.x * 0.11), brow = (exp(-pow((bend - 1772.0) / 1.1, 2.0)) + exp(-pow((bend - 1780.0) / 1.1, 2.0)) * 0.9 + exp(-pow((bend - 1788.0) / 1.1, 2.0)) * 0.6) * smoothstep(40.0, 24.0, a);
          float fold = exp(-pow((a - 19.0 - 0.36 * (1700.0 - f.y)) / 1.7, 2.0)) * smoothstep(1662.0, 1674.0, f.y) * smoothstep(1704.0, 1694.0, f.y);
          float crow = exp(-pow((abs(f.y - 1737.0) - 0.35 * (a - 50.0)) / 0.9, 2.0)) * smoothstep(50.0, 55.0, a) * smoothstep(68.0, 60.0, a), bag = exp(-pow((f.y - 1726.0 + 0.012 * (a - 32.0) * (a - 32.0) * -1.0) / 1.6, 2.0)) * smoothstep(17.0, 24.0, a) * smoothstep(50.0, 42.0, a);
          diffuseColor.rgb *= 1.0 - uAge * step(90.0, f.z + 30.0 * step(50.0, a)) * min(0.6, brow * 0.3 + fold * 0.42 + crow * 0.3 + bag * 0.32) * vec3(0.8, 1.0, 1.0);
        }`);
    }
    s.fragmentShader = s.fragmentShader.replace('#include <aomap_fragment>', /* glsl */`#include <aomap_fragment>
#if NUM_DIR_LIGHTS > 0
float turned = dot(normal, directionalLights[0].direction);
float wrap = smoothstep(-.45, .2, turned) - smoothstep(.0, .63, turned);
#ifdef ACTOR_SHADOWS
  wrap *= actorLight;
#endif
reflectedLight.directDiffuse += diffuseColor.rgb * vec3(.85, .3, .13) * directionalLights[0].color * wrap * .22 * RECIPROCAL_PI;
#endif
// Attenuate grazing reflections inside occluded folds, especially at the lips.
float cavity = smoothstep(.08, .34, diffuseColor.r);
reflectedLight.indirectSpecular *= cavity;
reflectedLight.directSpecular *= cavity;
#ifdef USE_SHEEN
  sheenSpecularDirect *= cavity;
  sheenSpecularIndirect *= cavity;
#endif
// A little warm scatter in reflected ground light under the cap.
reflectedLight.indirectDiffuse *= vec3(1.12, .98, 1.02);`);
  };
  port(skin, 'skin', look ? { marks } : {}); skin.userData.marks = marks;
  const made = {
    skin,
    eyes: new Eyes(tex),
    brows: new MeshStandardMaterial({ map: tex.brows, color: 0x705341, transparent: true, opacity: 1, depthWrite: false, roughness: .9 }),
    lashes: new MeshStandardMaterial({ map: tex.lashes, color: 0x594232, transparent: true, opacity: .46, depthWrite: false, roughness: .9, side: DoubleSide }),
    hair,
  };
  if (look) makeUp(made, look); return made;
}
type FaceMarks = Record<'uBeard' | 'uUnder' | 'uWoman' | 'uShape' | 'uShaven' | 'uAge', IUniform<number>> & { uStubble: IUniform<Color>; uArm: IUniform<Color>; uSleeve: IUniform<number>; uBuild: IUniform<Vector2> };
/** Gives the face and hair that `portraitMaterials` made for a look the colours of this one. */
export function makeUp(m: Record<string, MeshStandardMaterial>, l: Look): void {
  const marks = m.skin.userData.marks as FaceMarks, true_ = hairColour(l), dark = !!l.face;
  m.skin.color.set(0xf4e7df).multiply(new Color(l.skin));
  // The picture of the hair is very dark, so its tint is worked out from what the hair should look like.
  m.hair.color.set(true_.r / .062, true_.g / .044, true_.b / .033);
  marks.uBeard.value = l.beard; marks.uStubble.value.copy(dark ? true_ : new Color(l.hair).multiplyScalar(.55)); marks.uUnder.value = l.face || l.hat === 'cap' ? 0 : .2; marks.uWoman.value = l.woman ? 1 : 0; marks.uShape.value = l.woman && !l.face ? 1 : 0; marks.uShaven.value = l.woman ? 1 : l.shaven ?? 0; marks.uAge.value = l.age ?? 0;
  marks.uSleeve.value = l.sleeve === null ? 0 : 1; marks.uArm.value.set(l.sleeve ?? 0); marks.uBuild.value.set(l.face ? 0 : l.belly, l.face || !l.woman ? 0 : 1);
  m.brows.color.copy(dark ? true_.clone().multiplyScalar(1.15) : new Color(l.hair).multiplyScalar(.7)); m.brows.opacity = l.woman ? .62 : 1; m.lashes.color.set(l.woman ? 0x1c1410 : 0x594232); m.lashes.opacity = l.woman ? .95 : .46;
  if (m.eyes instanceof Eyes) m.eyes.iris.value.set(l.iris ?? 0);
}
