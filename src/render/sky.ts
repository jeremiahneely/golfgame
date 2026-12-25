import {
  BackSide, CanvasTexture, ClampToEdgeWrapping, LinearFilter, Mesh, PMREMGenerator, RepeatWrapping, Scene, ShaderChunk, ShaderMaterial,
  SphereGeometry, type Texture, type WebGLRenderer, type WebGLRenderTarget,
} from 'three';
import type { CourseData } from '../course/data';
import { SKY_GLSL, airOf, skyUniforms } from './sun';

// Straight exponential haze; three's own fog is either linear or squared.
ShaderChunk.fog_fragment = /* glsl */`
#ifdef USE_FOG
  float hazeAmount = 1.0 - exp( - fogDensity * vFogDepth );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, hazeAmount );
#endif`;

export function createSky(texture: Texture, course: CourseData): Mesh {
  texture.minFilter = LinearFilter; texture.generateMipmaps = false;
  texture.wrapS = RepeatWrapping; texture.wrapT = ClampToEdgeWrapping;
  const material = new ShaderMaterial({
    side: BackSide, depthWrite: false, depthTest: false, toneMapped: true,
    uniforms: { uSky: { value: texture }, ...skyUniforms(course), uNight: { value: 0 }, uCover: airOf(course).cover },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() { vDir = (modelMatrix * vec4(position, 0.0)).xyz; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * vDir, 1.0); gl_Position.z = gl_Position.w; }`,
    fragmentShader: /* glsl */`
      const vec2 WEST = vec2(-1.0, 0.0);
      uniform float uNight; uniform vec4 uCover; varying vec3 vDir;
      ${SKY_GLSL}
      void main() {
        vec3 d = normalize(vDir);
        vec3 c = skyPhoto(atan(d.x, -d.z) / 6.2831853, d.y) * vec3(0.93, 1.02, 1.07);
        float m = dot(d, uSun);
        c = skyWeather(c, d) + vec3(1.0, 0.93, 0.8) * mix(vec3(1.0), vec3(1.0, 0.75, 0.45), uLook.y) * (smoothstep(0.99994, 0.99997, m) * 60.0 + pow(max(m, 0.0), 900.0) * 2.5) * uLook.z * uLook.z;
        // Thin aerosol layer above the horizon, warmed toward the sun. The
        // photograph remains the dominant sky; the extra term is restrained.
        float horizon = exp(-max(d.y, 0.0) * 35.0);
        c += uLook.z * vec3(0.14, 0.13, 0.11) * horizon * (0.28 + 0.72 * pow(max(m, 0.0), 8.0)) + uLook.z * vec3(0.045, 0.040, 0.030) * pow(max(m, 0.0), 32.0);
        // The lower hemisphere is reflected indirect light, not a uniformly
        // glowing green dome. Less daylight reaches anything facing straight
        // down; this helps the PMREM light shoes, trunks and leaves naturally.
        float below = smoothstep(0.0, 0.075, -d.y);
        vec3 bounce = mix(vec3(0.20, 0.23, 0.13), vec3(0.10, 0.13, 0.069), smoothstep(0.05, 0.85, -d.y));
        // Snow throws back most of what falls on it, and under thick cloud there is less to throw back.
        bounce = mix(mix(bounce, uVeil.rgb * vec3(0.20, 0.22, 0.13), uVeil.a), uVeil.rgb * 0.62, uCover.x);
        c = mix(c, bounce, below);
        // The blue hour: deep blue overhead, a last warmth low in the west, and the first stars.
        if (uNight > 0.5 && d.y > -0.02) {
          float h = max(d.y, 0.0), west = max(dot(normalize(d.xz + 1e-5), WEST), 0.0);
          vec3 dusk = mix(vec3(0.055, 0.12, 0.36), vec3(0.006, 0.022, 0.13), pow(h, 0.5));
          dusk += vec3(0.55, 0.17, 0.05) * pow(west, 2.5) * exp(-h * 13.0) + vec3(0.05, 0.04, 0.03) * exp(-h * 22.0);
          vec2 at = vec2(atan(d.x, -d.z), d.y) * 170.0, cell = floor(at);
          float pick = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453), star = step(0.996, pick) * smoothstep(0.32, 0.08, distance(fract(at), vec2(0.5)));
          c = dusk + vec3(0.8, 0.88, 1.0) * star * (0.3 + 175.0 * (pick - 0.996)) * smoothstep(0.1, 0.5, h);
        }
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(new SphereGeometry(1, 48, 24), material);
  mesh.frustumCulled = false; mesh.renderOrder = -10;
  return mesh;
}

export function skyEnvironment(renderer: WebGLRenderer, sky: Mesh): WebGLRenderTarget {
  const scene = new Scene();
  scene.add(sky);
  const pmrem = new PMREMGenerator(renderer);
  const env = pmrem.fromScene(scene, 0, 0.1, 10);
  scene.remove(sky); pmrem.dispose();
  return env;
}

/** Tileable ripples for the ponds, as a normal map. */
export function rippleNormals(size = 256): Texture {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!, img = ctx.createImageData(size, size);
  const waves = Array.from({ length: 42 }, (_, i) => {
    const k = 2 + (i % 21), a = i * 2.399;
    return { kx: Math.round(Math.cos(a) * k), kz: Math.round(Math.sin(a) * k), p: i * 1.7, amp: 1 / Math.pow(k, 1.15) };
  });
  for (let y = 0, o = 0; y < size; y++) for (let x = 0; x < size; x++, o += 4) {
    let dx = 0, dy = 0;
    for (const w of waves) {
      const c = Math.cos((2 * Math.PI * (w.kx * x + w.kz * y)) / size + w.p) * w.amp;
      dx += c * w.kx; dy += c * w.kz;
    }
    const nx = -dx * 0.09, ny = -dy * 0.09, l = Math.hypot(nx, ny, 1);
    img.data[o] = (nx / l * 0.5 + 0.5) * 255; img.data[o + 1] = (ny / l * 0.5 + 0.5) * 255; img.data[o + 2] = (1 / l) * 255; img.data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new CanvasTexture(canvas); t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = 8;
  return t;
}
