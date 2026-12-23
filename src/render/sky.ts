import {
  BackSide, CanvasTexture, ClampToEdgeWrapping, LinearFilter, Mesh, PMREMGenerator, RepeatWrapping, Scene, ShaderChunk, ShaderMaterial,
  SphereGeometry, type Texture, type WebGLRenderer,
} from 'three';
import type { CourseData } from '../course/data';
import { skyTurn, sunDirection } from './sun';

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
    uniforms: { uSky: { value: texture }, uHeading: { value: skyTurn(course) }, uSun: { value: sunDirection(course) } },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() { vDir = (modelMatrix * vec4(position, 0.0)).xyz; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * vDir, 1.0); gl_Position.z = gl_Position.w; }`,
    fragmentShader: /* glsl */`
      uniform sampler2D uSky; uniform float uHeading; uniform vec3 uSun; varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float az = atan(d.x, -d.z) / 6.2831853 + uHeading;
        float el = asin(clamp(d.y, 0.0, 1.0)) / 1.5707963;
        // The bake gives the horizon more rows, so undo that here.
        vec3 s = textureLod(uSky, vec2(az, clamp(sqrt(el), 0.002, 0.998)), 0.0).rgb;
        s = s * s; vec3 c = min(s / max(1.0 - s, 0.004), 40.0) * vec3(0.93, 1.02, 1.07);
        float m = dot(d, uSun);
        c += vec3(1.0, 0.93, 0.8) * (smoothstep(0.99994, 0.99997, m) * 60.0 + pow(max(m, 0.0), 900.0) * 2.5);
        // Below the horizon is sunlit turf, which is what bounces light up under trees and chins.
        c = mix(c, vec3(0.17, 0.20, 0.10), smoothstep(0.0, -0.06, d.y));
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(new SphereGeometry(1, 48, 24), material);
  mesh.frustumCulled = false; mesh.renderOrder = -10;
  return mesh;
}

export function skyEnvironment(renderer: WebGLRenderer, sky: Mesh): Texture {
  const scene = new Scene();
  scene.add(sky);
  const pmrem = new PMREMGenerator(renderer);
  const env = pmrem.fromScene(scene, 0, 0.1, 10).texture;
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
