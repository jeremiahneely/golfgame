/**
 * Grows two square, seamless plots of turf blade by blade and photographs them from straight above:
 * public/assets/mown.webp (tee, fairway and green) and rough.webp, each with a matching -normal.webp.
 * Colour is stored relative to its average, so the game sets the actual shade of green.
 *
 *     node tools/bake-turf.mjs <path to a playwright package>        also needs numpy and Pillow
 */
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..'), out = join(root, 'public/assets');
const { chromium } = createRequire(import.meta.url)(process.argv[2] ?? 'playwright');
const server = createServer(async (q, r) => {
  if (q.url === '/') { r.setHeader('content-type', 'text/html'); r.end('<!doctype html>'); return; }
  try { const f = await readFile(join(root, 'node_modules/three/build', q.url.slice(1))); r.setHeader('content-type', 'text/javascript'); r.end(f); } catch { r.statusCode = 404; r.end(); }
}).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
page.on('console', (m) => console.log(m.text())); page.on('pageerror', (e) => console.log(String(e)));
await page.goto(`http://localhost:${server.address().port}/`);

const plots = {
  mown: { tile: 0.8, blades: 175000, long: [0.012, 0.026], wide: 0.0011, flat: 0.62, dead: 0.10, clump: 0.25, size: 2048 },
  rough: { tile: 1.6, blades: 52000, long: [0.05, 0.11], wide: 0.0019, flat: 0.75, dead: 0.16, clump: 0.8, size: 2048 },
};
for (const [name, plot] of Object.entries(plots)) {
  const shots = await page.evaluate(async (o) => {
    const T = await import('/three.module.js');
    let seed = 71; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    const r = new T.WebGLRenderer({ preserveDrawingBuffer: true, antialias: false }); r.setPixelRatio(1); r.outputColorSpace = T.LinearSRGBColorSpace;
    const S = o.size * 2, bands = 5, g = new T.InstancedBufferGeometry(), side = [], index = [];
    for (let i = 0; i <= bands; i++) { side.push(-1, i / bands, 0, 1, i / bands, 0); if (i < bands) { const a = i * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    g.setAttribute('position', new T.Float32BufferAttribute(side, 3)); g.setIndex(index);
    // Slow tileable waves make the grass lean together in patches.
    const wave = Array.from({ length: 9 }, () => [Math.round(rnd() * 6 - 3), Math.round(rnd() * 6 - 3), rnd() * 6.28, rnd()]);
    const field = (x, y, k) => wave.reduce((s, [a, b, p, w]) => s + w * Math.sin(6.2832 * (a * x + b * y) / o.tile + p + k), 0) / 3;
    const place = [], shape = [], tint = [];
    for (let i = 0; i < o.blades; i++) {
      const x = rnd() * o.tile, y = rnd() * o.tile, thick = 0.6 + 0.8 * rnd(), len = (o.long[0] + (o.long[1] - o.long[0]) * rnd()) * (1 + o.clump * 0.5 * field(x, y, 2)), dir = field(x, y, 0) * o.clump * 2.4 + rnd() * 6.2832 * (1 - o.clump * 0.45), flat = Math.min(0.97, o.flat * (0.55 + 0.7 * rnd()));
      const dead = rnd() < o.dead * (1 + field(x, y, 4)), v = 0.72 + 0.5 * rnd(), yellow = rnd() * 0.3, c = dead ? [1.55 * v, 1.12 * v, 0.95 * v] : [(0.86 + yellow) * v, (0.98 + yellow * 0.35) * v, (0.82 - yellow * 0.3) * v];
      for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) {
        const px = x + dx * o.tile, py = y + dy * o.tile; if (px < -o.long[1] || py < -o.long[1] || px > o.tile + o.long[1] || py > o.tile + o.long[1]) continue;
        place.push(px, py, dir, len); shape.push(o.wide * thick, flat, rnd(), dead ? 1 : 0); tint.push(...c);
      }
    }
    for (const [n, a, k] of [['aPlace', place, 4], ['aShape', shape, 4], ['aTint', tint, 3]]) g.setAttribute(n, new T.InstancedBufferAttribute(new Float32Array(a), k));
    g.instanceCount = place.length / 4;
    const top = o.long[1] * 0.9, make = (mode) => new T.ShaderMaterial({ side: T.DoubleSide, vertexShader: `attribute vec4 aPlace, aShape; attribute vec3 aTint; varying vec3 vN, vC; varying float vH, vU, vS;
      void main(){ float u=position.y, L=aPlace.w, f=aShape.y*1.45; vec2 d=vec2(cos(aPlace.z),sin(aPlace.z)), s=vec2(-d.y,d.x);
        float a=f*u*1.25, along=L*(1.0-cos(a))/max(f*1.25,.05), h=L*sin(a)/max(f*1.25,.05); h=max(h,0.0);
        vec2 p=aPlace.xy+d*along+s*position.x*aShape.x*(1.0-pow(u,3.0)*.85);
        vec3 t=normalize(vec3(d*sin(a),cos(a))); vec3 b=vec3(s,0.0); vN=normalize(cross(t,b)); if(vN.z<0.0) vN=-vN; vN=normalize(vN+b*position.x*.45);
        vC=aTint*(1.0+.35*u); vH=h/${top.toFixed(4)}; vU=u; vS=position.x; gl_Position=vec4(p/${o.tile.toFixed(4)}*2.0-1.0, -h/${(top * 1.2).toFixed(4)}, 1.0); }`,
      fragmentShader: `varying vec3 vN, vC; varying float vH, vU, vS; void main(){ ${mode === 'color'
        ? 'float deep=mix(.2,1.0,smoothstep(0.0,.5,vH)); vec3 c=vC*deep*(1.0-.22*exp(-vS*vS*14.0)); gl_FragColor=vec4(c*.5,1.0);'
        : 'vec3 n=normalize(vN); gl_FragColor=vec4(n.xy*.5+.5, clamp(vH,0.0,1.0), 1.0);'} }` });
    const scene = new T.Scene(), camera = new T.Camera(), mesh = new T.Mesh(g, null); mesh.frustumCulled = false; scene.add(mesh);
    const shot = {}; r.setSize(S, S, false);
    for (const mode of ['color', 'normal']) {
      mesh.material = make(mode); r.setClearColor(mode === 'color' ? new T.Color(0.07, 0.055, 0.04) : new T.Color(0.5, 0.5, 0), 1); r.render(scene, camera);
      const c = document.createElement('canvas'); c.width = c.height = o.size; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(r.domElement, 0, 0, o.size, o.size); shot[mode] = c.toDataURL('image/png').split(',')[1];
    }
    r.dispose(); return shot;
  }, plot);
  for (const [mode, data] of Object.entries(shots)) await writeFile(join(process.argv[3] ?? '/tmp', `${name}-${mode}.png`), Buffer.from(data, 'base64'));
}
await browser.close(); server.close();
execFileSync('python3', ['-c', `
import sys, numpy as np
from PIL import Image
for n in ('mown', 'rough'):
    c = np.asarray(Image.open(f'{sys.argv[1]}/{n}-color.png').convert('RGB')).astype(float)
    c = np.clip(c * (127 / c.mean((0, 1))), 0, 255)          # neutral average; every shade of green comes from the game
    Image.fromarray(np.uint8(c)).save(f'{sys.argv[2]}/{n}.webp', quality=60, method=6)
    Image.open(f'{sys.argv[1]}/{n}-normal.png').convert('RGB').save(f'{sys.argv[2]}/{n}-normal.webp', quality=55, method=6)
`, process.argv[3] ?? '/tmp', out], { stdio: 'inherit' });
