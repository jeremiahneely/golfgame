import { BufferAttribute, BufferGeometry, DataTexture, DataUtils, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, NoColorSpace, RedFormat, RepeatWrapping, ShaderMaterial, UnsignedByteType, Vector3, Vector4 } from 'three';
import type { Texture } from 'three';
import type { Course } from '../course/course';
import type { Assets } from './assets';
import type { GroundUniforms } from './ground';
import { rippleNormals } from './sky';
import { SKY_GLSL, lightOf, skyUniforms } from './sun';

const RINGS = 44, SPOKES = 96, REACH = 45000;

/** Tileable Voronoi foam cells. Their bright thin walls leave holes of dark water
 * in dissipating foam. Generated once, not an animated texture or a photo. */
export function foamCells(): DataTexture {
  const size = 256, side = 20, points = new Float32Array(side * side * 2), data = new Uint8Array(size * size);
  let seed = 37491;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < points.length; i += 2) { points[i] = 0.08 + random() * 0.84; points[i + 1] = 0.08 + random() * 0.84; }
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
    const u = (x + 0.5) * side / size, v = (y + 0.5) * side / size, cx = Math.floor(u), cy = Math.floor(v);
    let d = Infinity, next = Infinity;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const q = (((cy + dy + side) % side) * side + (cx + dx + side) % side) * 2;
      const a = cx + dx + points[q] - u, b = cy + dy + points[q + 1] - v, dist = a * a + b * b;
      if (dist < d) { next = d; d = dist; } else if (dist < next) next = dist;
    }
    const wall = Math.sqrt(next) - Math.sqrt(d), froth = Math.exp(-wall * wall / 0.012);
    data[i] = Math.round((0.09 + 0.91 * froth) * 255);
  }
  const foamMap = new DataTexture(data, size, size, RedFormat, UnsignedByteType);
  foamMap.wrapS = foamMap.wrapT = RepeatWrapping; foamMap.magFilter = LinearFilter; foamMap.minFilter = LinearMipmapLinearFilter;
  foamMap.generateMipmaps = true; foamMap.colorSpace = NoColorSpace; foamMap.needsUpdate = true;
  return foamMap;
}

/** A coarse distance to the nearest surveyed dry land, for shading only.
 * Coastal topographic lidar often records the *surface of water* instead of
 * its bed; the Bandon survey reads roughly 0.3–1.2 m deep even hundreds of
 * metres offshore. Treating that as bathymetry paints a huge field of
 * breakers. A 4–6 m chamfer distance on the actual shoreline gives us a
 * defensible visual seabed slope while leaving the physical heights intact.
 *
 * Two passes over a small float raster, no new geometry or terrain fields.
 */
export function coastDistance(course: Course): { map: DataTexture; area: Vector4 } {
  const h = course.heights, sea = course.data.sea!;
  const width = (h.nx - 1) * h.cell, length = (h.nz - 1) * h.cell;
  const cell = Math.max(4, Math.max(width, length) / 480);
  const nx = Math.ceil(width / cell) + 1, nz = Math.ceil(length / cell) + 1, d = new Float32Array(nx * nz);
  const FAR = 2048, diag = Math.SQRT2 * cell;
  for (let z = 0, i = 0; z < nz; z++) for (let x = 0; x < nx; x++, i++) {
    const y = h.bilinear(h.minX + Math.min(x * cell, width), h.minZ + Math.min(z * cell, length));
    d[i] = y > sea + 0.18 ? 0 : FAR;
  }
  for (let z = 0, i = 0; z < nz; z++) for (let x = 0; x < nx; x++, i++) {
    let m = d[i]; if (x) m = Math.min(m, d[i - 1] + cell);
    if (z) { m = Math.min(m, d[i - nx] + cell); if (x) m = Math.min(m, d[i - nx - 1] + diag); if (x + 1 < nx) m = Math.min(m, d[i - nx + 1] + diag); }
    d[i] = m;
  }
  for (let z = nz - 1, i = d.length - 1; z >= 0; z--) for (let x = nx - 1; x >= 0; x--, i--) {
    let m = d[i]; if (x + 1 < nx) m = Math.min(m, d[i + 1] + cell);
    if (z + 1 < nz) { m = Math.min(m, d[i + nx] + cell); if (x) m = Math.min(m, d[i + nx - 1] + diag); if (x + 1 < nx) m = Math.min(m, d[i + nx + 1] + diag); }
    d[i] = m;
  }
  const data = new Uint16Array(d.length);
  for (let i = 0; i < d.length; i++) data[i] = DataUtils.toHalfFloat(d[i]);
  const map = new DataTexture(data, nx, nz, RedFormat, HalfFloatType);
  map.minFilter = map.magFilter = LinearFilter; map.colorSpace = NoColorSpace; map.needsUpdate = true;
  return { map, area: new Vector4(h.minX - cell / 2, h.minZ - cell / 2, 1 / (nx * cell), 1 / (nz * cell)) };
}

/**
 * Open water out to the horizon, one curved sheet at the level of the tide
 * under the whole course. Analytic swell and foam are a visual surface only;
 * the measured ground and the game's water level never move. One sky
 * reflection, no second rendering of the scene.
 */
export class Sea {
  readonly mesh: Mesh;
  private readonly time: { value: number };
  private readonly owned: Texture[];

  constructor(course: Course, assets: Assets, ground: GroundUniforms, sun: Vector3) {
    // The same time drives the swash and damp beach shader.
    this.time = ground.uSeaTime;
    const s = course.data.look?.surf, run = s ? Math.hypot(s[2] - s[0], s[3] - s[1]) : 1;
    const out: [number, number, number, number] = s && run > 0 ? [(s[3] - s[1]) / run, -(s[2] - s[0]) / run, 0, 1] : [0, 0, 0, 0];
    if (s) out[2] = s[0] * out[0] + s[1] * out[1];
    const { x: cx, z: cz } = course.data.horizon, pos = new Float32Array((RINGS * SPOKES + 1) * 3), index: number[] = [];
    pos.set([cx, 0, cz]);
    for (let i = 0, k = 3; i < RINGS; i++) for (let j = 0; j < SPOKES; j++, k += 3) {
      const r = 300 * (REACH / 300) ** (i / (RINGS - 1)), a = (j / SPOKES) * Math.PI * 2; pos[k] = cx + Math.sin(a) * r; pos[k + 1] = (-r * r) / (2 * 6371000 * 1.16); pos[k + 2] = cz - Math.cos(a) * r;
      const p = 1 + i * SPOKES + j, q = 1 + i * SPOKES + ((j + 1) % SPOKES);
      if (!i) index.push(0, q, p); else index.push(p - SPOKES, q - SPOKES, p, q - SPOKES, q, p);
    }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setIndex(index);
    const ripple = rippleNormals(); ripple.wrapS = ripple.wrapT = RepeatWrapping;
    const h = course.heights, distance = coastDistance(course), foam = foamCells();
    this.owned = [ripple, foam, distance.map];
    const material = new ShaderMaterial({
      uniforms: {
        uTime: this.time, uSurf: { value: out }, uSky: { value: assets.tex.sky }, ...skyUniforms(course.data), uSun: { value: sun }, uSunColor: { value: lightOf(course.data).color }, uRipple: { value: ripple }, uFoam: { value: foam },
        uNoise: ground.uNoise, uShore: ground.uShore, uHeight: ground.uHeight, uCoastDistance: { value: distance.map }, uCoastArea: { value: distance.area }, uArea: ground.uArea, uLevel: { value: course.data.sea! }, uEdge: { value: [h.minX + 2, h.minZ + 2, h.minX + (h.nx - 1) * h.cell - 2, h.minZ + (h.nz - 1) * h.cell - 2] },
      },
      vertexShader: 'varying vec3 vWorld; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: /* glsl */`
        uniform sampler2D uRipple, uFoam, uNoise, uHeight, uCoastDistance; uniform vec4 uArea, uEdge, uSurf, uCoastArea; uniform float uTime, uLevel, uShore; uniform vec3 uSunColor;
        varying vec3 vWorld;
        const float TAU = 6.283185307;
        ${SKY_GLSL}
        // Fresh lip and the fading trail it leaves on the back of a moving
        // wave. Pixel-footprint filtering makes thin foam crests fade into
        // their average coverage instead of flickering on a distant horizon.
        float lip(float phase) {
          float d = abs(fract(phase + 0.5) - 0.5), aa = max(fwidth(phase), 0.001);
          return (1.0 - smoothstep(max(0.0, 0.016 - aa * 0.5), 0.056 + min(aa, 0.18) * 0.5, d))
            * min(1.0, 0.075 / aa) * (1.0 - smoothstep(0.12, 0.32, aa));
        }
        float trail(float phase, float decay) {
          float f = fract(phase);
          return smoothstep(0.0, 0.025, f) * exp(-decay * f) * (1.0 - smoothstep(0.48, 0.92, f));
        }
        void main() {
          vec2 p = vWorld.xz; vec3 ray = vWorld - cameraPosition; float dist = max(length(ray), 0.001); vec3 v = -ray / dist;
          float footprint = max(length(dFdx(p)), length(dFdy(p)));
          bool openBeach = uSurf.w > 0.5;
          vec2 outward = openBeach ? uSurf.xy : normalize(vec2(0.82, -0.57)), alongAxis = vec2(-outward.y, outward.x);
          float offshore = dot(p, outward) - uSurf.z, along = dot(p, alongAxis);
          vec2 q = vec2(offshore, along);
          vec4 broad = texture2D(uNoise, mat2(0.88, 0.47, -0.47, 0.88) * p / 357.3 + uTime * vec2(0.0017, -0.001));
          vec2 warped = q + (broad.rg - 0.5) * vec2(116.0, 243.0);
          vec4 group = texture2D(uNoise, warped / vec2(281.3, 817.7) + vec2(uTime * 0.008, 0.17));
          vec4 local = texture2D(uNoise, (warped + (group.rg - 0.5) * vec2(37.0, 72.0)) / vec2(83.7, 227.3) + vec2(uTime * 0.014, 0.63));
          // Blend the measured near-shore depth to an offshore profile at the
          // edge of the height grid. There is no rectangular discontinuity in
          // the surf as we leave the detailed course.
          vec2 fromEdge = min(p - uEdge.xy, uEdge.zw - p);
          float measured = smoothstep(0.0, 38.0, min(fromEdge.x, fromEdge.y));
          float shoreDistance = openBeach ? max(offshore, 0.0) : 430.0;
          float rawDepth = openBeach ? max(0.026 * offshore + (group.r - 0.5) * 1.4, 0.2) : 11.0;
          if (measured > 0.0) {
            vec2 uv = (p - uCoastArea.xy) * uCoastArea.zw;
            shoreDistance = mix(shoreDistance, textureLod(uCoastDistance, uv, 0.0).r, measured);
            rawDepth = mix(rawDepth, max(uLevel - textureLod(uHeight, (p - uArea.xy) * uArea.zw, 0.0).r, 0.015), measured);
          }
          // A floor on the optical depth avoids treating water-surface laser
          // returns as shallow sand bars; local surveyed troughs still count.
          float profile = max(shoreDistance - 5.0, 0.0) * (openBeach ? 0.027 : 0.053);
          // Some surveyed shallow water contains spurious little dry lidar
          // ridges. The coarse designer coastline is a secondary lower bound
          // on how far offshore we can be: never turn an ocean-size field into
          // breaking surf just because of a stray return in the terrain grid.
          shoreDistance = openBeach ? max(shoreDistance, max(offshore - 42.0, 0.0)) : shoreDistance;
          float depth = max(rawDepth, max(profile, max(shoreDistance - 5.0, 0.0) * (openBeach ? 0.027 : 0.053)));
          float surfRegion = openBeach ? (1.0 - smoothstep(1.0, 3.9, depth)) * (1.0 - smoothstep(30.0, 73.0, shoreDistance)) : 0.0;

          // Two swells with different wavelengths, direction and periods.
          // Their long, irregular wave groups stretch and interfere rather
          // than generating endless evenly spaced stripes. Time travels them
          // towards shore and their curved fronts shoal over shallow bars.
          float bend = (group.b - 0.5) * 68.0 + (local.r - 0.5) * 30.0 + sin(along * 0.013 + group.g * 4.0) * 9.0;
          // Shoaling slows crests and brings them closer together: phase is
          // integrated along an approximate sloping shelf, not a repeated
          // forty-metre stripe painted on a flat plane.
          float shoal = offshore / 110.0 + 0.38 * (sqrt(max(offshore + 26.0, 1.0)) - sqrt(26.0));
          float phase = shoal + bend / 58.0 + uTime * 0.12 + local.a * 0.67 + broad.a * 1.15;
          float phase2 = shoal * 1.41 + along * 0.006 + bend / 71.0 + uTime * 0.16 + group.a * 0.58 + broad.g * 0.85;
          float w1 = sin(TAU * phase), w2 = sin(TAU * phase2);
          float set = smoothstep(0.22, 0.78, group.r * 0.68 + local.g * 0.32);
          float slope1 = cos(TAU * phase) * mix(0.055, 0.16, set);
          float slope2 = cos(TAU * phase2) * 0.070;
          float waveDetail = 1.0 - smoothstep(6.0, 55.0, footprint);
          vec2 shoreSwell = outward * slope1 + normalize(outward * 0.89 + alongAxis * 0.20) * slope2;
          // Offshore, two crossing long swells and a third smaller wind
          // wave carry the light instead of the nearshore breaker direction.
          // Their amplitudes and phases change slowly with each packet.
          vec2 d1 = normalize(vec2(0.69, -0.72)), d2 = normalize(vec2(-0.88, -0.48)), d3 = normalize(vec2(0.10, 0.99));
          float open1 = dot(p, d1) / 73.0 + uTime * 0.105 + broad.a * 1.7;
          float open2 = dot(p, d2) / 39.3 + uTime * 0.16 + group.b * 1.4;
          float open3 = dot(p, d3) / 19.9 + uTime * 0.21 + local.r * 0.9;
          // Far offshore a coherent linear slope field acts like a
          // row of tiny mirrors; a narrow specular rail is far more obvious
          // than the actual swell. Use slow, unaligned packet variations for
          // the open ocean and keep visible periodic swells close to shore.
          vec2 oceanSwell = (broad.rg - 0.5) * 0.035 + (group.ba - 0.5) * 0.026
                          + (d1 * cos(TAU * open1) + d2 * cos(TAU * open2) + d3 * cos(TAU * open3)) * 0.009;
          vec2 swell = mix(oceanSwell, shoreSwell, surfRegion) * waveDetail;

          // Short capillary waves ride on those long waves. At distance they
          // merge into a slightly rough sky reflection instead of sparkles.
          vec2 ripplePos = p + (local.ba - 0.5) * 13.0 + (broad.rg - 0.5) * 37.0;
          vec2 rippleCoord = ripplePos / 14.73 + uTime * vec2(0.023, -0.012);
          vec2 capA = texture2D(uRipple, rippleCoord).xy * 2.0 - 1.0;
          vec2 capB = texture2D(uRipple, mat2(0.77, 0.64, -0.64, 0.77) * (ripplePos + (group.ba - 0.5) * 7.0) / 4.93 - uTime * vec2(0.027, 0.018)).xy * 2.0 - 1.0;
          float fine = 1.0 - smoothstep(0.5, 6.0, footprint);
          vec2 caps = (capA * (0.14 + 0.06 * broad.g) + capB * 0.09 * fine) * (0.18 + 0.82 * fine);
          vec3 n = normalize(vec3(swell + caps * mix(0.46, 1.0, surfRegion), 1.0).xzy);
          float facing = clamp(dot(v, n), 0.0, 1.0), fresnel = 0.0204 + 0.9796 * pow(1.0 - facing, 5.0);
          vec3 reflected = reflect(-v, n); float bearing = atan(reflected.x, -reflected.z) / TAU;
          float skyward = clamp(abs(reflected.y) + 0.085, 0.0, 1.0); vec3 reflectedSky = skyWeather(min(skyPhoto(bearing, skyward), 12.0), normalize(vec3(reflected.x, skyward, reflected.z)));
          vec3 far_ = vec3(0.0); float look = atan(ray.x, -ray.z) / TAU;
          for (int i = -2; i <= 2; i++) far_ += skyPhoto(look + float(i) * 0.02, 0.0308) / 5.0;
          far_ = skyWeather(far_, normalize(vec3(ray.x, 0.0308 * length(ray.xz), ray.z)));
          // Rough distant waves spread reflections across a patch of sky;
          // there are no continuous mirror-bright rails out to the horizon.
          // Integrate the rough sky at grazing angles. Retain a reflection
          // that changes with the view, but not sharp cloud bands traced
          // around individual distant wave normals.
          // A rough sea at this scale reflects a wide hemisphere, not a
          // strip of the photographed panorama at the horizon. Tint the
          // integrated reflection towards the diffuse marine skylight;
          // retain the detailed sky only near the eye/in active surf.
          vec3 marineSky = mix(mix(vec3(0.075, 0.135, 0.19), uVeil.rgb * vec3(0.30, 0.36, 0.42), uVeil.a), far_, 0.34);
          reflectedSky = mix(reflectedSky, marineSky, mix(0.91, 0.44, surfRegion) * (1.0 - 0.22 * fine));
          // Absorption makes deep water slate blue; suspended coastal sand
          // scatters greener light on the bar, and the shallow wash is tinted
          // by the submerged sediment. Low swells gently darken the troughs.
          vec3 deep = mix(vec3(0.018, 0.048, 0.072), vec3(0.033, 0.082, 0.106), broad.r * 0.59 + group.g * 0.21 + local.r * 0.20);
          vec3 shallow = openBeach ? vec3(0.072, 0.132, 0.125) : vec3(0.037, 0.111, 0.105);
          vec3 body = mix(shallow, deep, smoothstep(0.12, 8.5, depth));
          body *= 0.98 + mix((group.g - 0.5) * 0.14 + (local.r - 0.5) * 0.08, 0.055 * w1 + 0.06 * w2, surfRegion) * waveDetail;
          if (openBeach) body = mix(body, vec3(0.109, 0.128, 0.106), (1.0 - smoothstep(0.05, 0.65, depth)) * 0.55);
          if (uShore > 0.5) {
            float reef = smoothstep(0.60, 0.80, texture2D(uNoise, p / 63.0).g) * smoothstep(0.6, 1.8, depth) * (1.0 - smoothstep(4.5, 7.0, depth));
            body *= 1.0 - reef * 0.36;
          }
          body *= 1.0 - 0.35 * uVeil.a;
          vec3 halfVector = normalize(v + uSun);
          float sun = max(dot(n, halfVector), 0.0);
          float sheen = pow(sun, mix(230.0, 80.0, 1.0 - fine)) * mix(0.07, 1.35, fine) + pow(sun, 55.0) * 0.05;
          float reflectance = fresnel * mix(0.72, 0.92, surfRegion);
          sheen *= mix(0.12 + 0.15 * fine, 0.69, surfRegion);
          vec3 c = mix(body, reflectedSky * 0.90, reflectance) + uSunColor * sheen * uLook.z;
          float offshoreTexture = 0.90 + 0.20 * group.r + 0.08 * local.g + 0.055 * capA.x * fine;
          c *= mix(offshoreTexture, 1.0, surfRegion);
          c += vec3(0.014, 0.049, 0.039) * pow(max(w1, 0.0), 3.0) * surfRegion * set * waveDetail * smoothstep(0.3,0.8,local.b);

          // Foam is white only on the turbulent lip; older water has broken
          // patches and darker holes, and is stretched shoreward by the run-up.
          vec4 tear = texture2D(uNoise, (warped + (local.rg - 0.5) * vec2(26.0, 63.0)) / vec2(23.1, 97.3) + vec2(uTime * 0.07, 0.31));
          vec4 eddy = texture2D(uNoise, mat2(0.90, 0.44, -0.44, 0.90) * (ripplePos + (tear.ba - 0.5) * 11.3) / 12.37 + vec2(-uTime * 0.025, uTime * 0.013));
          vec2 foamUv = (ripplePos + (eddy.rg - 0.5) * 5.5 + (tear.gb - 0.5) * 4.0) / 9.5;
          float lace = texture2D(uFoam, foamUv + outward * uTime * 0.22).r;
          float bigLace = texture2D(uFoam, foamUv * 0.47 + vec2(0.37, 0.59)).r;
          float web = max(lace * 0.82, bigLace * 0.65);
          float tearFront = smoothstep(0.27, 0.71, tear.r * 0.55 + eddy.g * 0.24 + local.b * 0.21);
          float fresh = 0.0, lingering = 0.0;
          if (openBeach) {
            // Each group's largest waves break in deeper water. Secondary
            // rows disappear between them, and the broken foam decays.
            float id = floor(phase + 0.02);
            float waveSize = fract(sin(id * 29.673 + 1.17) * 43758.5453);
            float segment = 0.5 + 0.5 * sin(along * 0.026 + id * 2.19 + group.b * 5.0);
            float packet = smoothstep(0.30, 0.76, waveSize * 0.30 + group.r * 0.39 + local.g * 0.31);
            float gap = smoothstep(0.46, 0.77, segment * 0.22 + tear.r * 0.35 + eddy.b * 0.29 + local.a * 0.14);
            float breakerDepth = 0.9 + packet * 2.65;
            float breaking = (1.0 - smoothstep(breakerDepth - 0.5, breakerDepth + 0.42, depth)) * (1.0 - smoothstep(31.0, 74.0, shoreDistance));
            float secondary = (1.0 - smoothstep(0.3, 1.3 + local.b * 0.8, depth)) * (1.0 - smoothstep(19.0, 42.0, shoreDistance));
            fresh = lip(phase) * tearFront * gap * breaking * mix(0.32, 1.0, packet)
                  + lip(phase2) * secondary * smoothstep(0.45, 0.77, tear.g) * gap * 0.34;
            float dissipate = mix(9.0, 4.8, 1.0 - smoothstep(0.4, 2.6, depth));
            float cloud = smoothstep(0.18, 0.64, tear.b * 0.55 + eddy.r * 0.45);
            lingering = trail(phase, dissipate) * breaking * (0.30 + 0.70 * web) * cloud * gap * (0.22 + packet * 0.69)
                      + trail(phase2, 7.0) * secondary * web * cloud * 0.42;
          }
          // The thin moving fan at the real shoreline has both an opaque
          // leading edge and the remaining lace. Rocky coves and open beaches
          // share it, with a slightly larger surge around the ledges.
          float pulse = 0.5 + 0.5 * sin(uTime * 0.82 + local.r * TAU + offshore * 0.022);
          float bank = measured * (1.0 - smoothstep(0.20 + pulse * 0.16, 1.20 + pulse * (0.75 + uShore * 0.8), depth)) * (1.0 - smoothstep(9.0, 38.0 + 18.0 * float(openBeach), shoreDistance));
          fresh += bank * (1.0 - smoothstep(0.04, 0.21 + pulse * 0.12, depth)) * (0.45 + 0.50 * tearFront);
          lingering += bank * smoothstep(0.30, 0.65, tear.r * 0.40 + eddy.b * 0.38 + web * 0.22) * (0.35 + 0.65 * web);
          // Rare torn whitecaps out to sea, visible on wave fronts only.
          // Offshore caps are individual turbulence patches, not copies
          // of a periodic swell phase. Distant white fades to a small patch
          // of reflected sky, rather than a line across the viewport.
          fresh += (1.0 - smoothstep(0.4, 2.0, footprint)) * smoothstep(0.77, 0.88, broad.b * 0.30 + local.g * 0.24 + eddy.a * 0.46) * smoothstep(0.61, 0.82, eddy.b) * 0.16;
          lingering *= 0.42 + 0.58 * waveDetail;
          c = mix(c, mix(vec3(0.29, 0.44, 0.46), vec3(0.63, 0.74, 0.75), eddy.g), clamp(lingering, 0.0, 0.66));
          c = mix(c, mix(vec3(0.65, 0.78, 0.78), vec3(0.91, 0.95, 0.93), eddy.r), clamp(fresh, 0.0, 0.92));

          // Soft atmospheric extinction and a sky-matched horizon. This is
          // just the reflected environment, with no separate reflection pass.
          gl_FragColor = vec4(mix(c, far_ * 0.92, 1.0 - exp(-dist / 6500.0)), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new Mesh(g, material); this.mesh.position.y = course.data.sea!; this.mesh.frustumCulled = false;
    this.mesh.layers.set(1);
  }
  update(time: number): void { this.time.value = time; }
  /** The mesh itself is disposed with the world; its locally generated maps are ours. */
  dispose(): void { for (const texture of this.owned) texture.dispose(); }
}
