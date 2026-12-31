/**
 * Takes the picture of every golfer for the menus, in the game itself, and writes public/menu/golfers/<id>.webp and
 * a small one of the face, <id>-face.webp. Run it after changing src/people/golfers.ts or how a golfer is drawn.
 *
 *     npm run build && npx vite preview --port 4173
 *     node tools/golfer-portraits.mjs <playwright module> [golfer ids]
 *
 * Draws with WebGPU unless MENU_RENDERER=webgl. MENU_URL is where the game is, and MENU_KEEP a folder for the full-size pictures.
 * Needs python3 with Pillow, which makes the small files.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'esbuild';

const [, , playwright, ...only] = process.argv, { chromium } = createRequire(import.meta.url)(playwright);
const made = await build({ entryPoints: ['src/people/golfers.ts'], bundle: true, format: 'esm', write: false }), { GOLFER_LOOKS } = await import(`data:text/javascript;base64,${Buffer.from(made.outputFiles[0].contents).toString('base64')}`);
/** Everybody stands in the same place, in the same light, a little turned from the camera. */
const SPOT = { course: 'dam9', hole: 6, back: 2.6, high: 1.6, turn: 0.42, lift: 0.1, fov: 16 }, SIZE = { width: 1280, height: 1600 }, FROM_SUN = 0.7;

function pose(s) {
  const { view: v, course: c, game: g } = window.golf, body = g.golfer.figure.body, warm = window.warm;
  if (!warm) {
    c.play(s.hole); v.movePin(); v.weather({ id: 'sunny', hour: 7.7, mph: 3, from: 0, windX: 1, windZ: 0.5, f: 70, much: 0 }, true); window.warm = true;
    v.guide.group.visible = v.beads.mesh.visible = v.ball.group.visible = g.explorer.cart.group.visible = false; v.grid = 0;
  }
  body.dress(s.look); if (v.backend === 'webgl') v.join(g.golfer.group);
  const sun = v.sun;
  return Math.atan2(sun.x, sun.z); // the way to the sun
}
async function shoot(s) {
  const { view: v, course: c, game: g } = window.golf, h = c.hole, tee = h.tees[0], x = tee.x, z = tee.z, y = c.height(x, z), yaw = s.yaw, tall = s.look.tall, cam = v.camera;
  g.golfer.group.visible = true; g.golfer.tall = tall; g.golfer.group.scale.setScalar(tall); g.golfer.cut();
  g.golfer.gesture = (p) => { const q = p.head.clone(); q.setFromAxisAngle({ x: 0, y: 1, z: 0 }, s.turn * 0.8); p.head.premultiply(q); q.setFromAxisAngle({ x: Math.cos(s.turn), y: 0, z: -Math.sin(s.turn) }, -s.lift); p.head.premultiply(q); };
  for (let i = 0; i < 3; i++) g.golfer.move(0.016, x, z, yaw, { speed: 0, lean: 0, bank: 0 }, '7i'); g.golfer.gesture = null;
  const a = yaw + s.turn; cam.clearViewOffset(); cam.fov = s.fov; cam.position.set(x + Math.sin(a) * s.back, y + s.high * tall, z + Math.cos(a) * s.back); cam.lookAt(x, y + 1.572 * tall, z); cam.updateProjectionMatrix();
  for (let i = 0; i < 3; i++) { v.post.lens?.set(s.back, 0.018); v.render(i ? 0.016 : 1, { windX: 1, windZ: 0.5 }); await v.finished?.(); }
  return document.getElementById('view').toDataURL('image/png').split(',')[1];
}

const renderer = process.env.MENU_RENDERER || 'webgpu', out = 'public/menu/golfers', keep = process.env.MENU_KEEP || mkdtempSync(join(tmpdir(), 'golfers-')); mkdirSync(out, { recursive: true }); mkdirSync(keep, { recursive: true });
const args = renderer === 'webgpu' ? ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--use-gl=angle', '--use-angle=vulkan', '--use-vulkan=swiftshader', '--enable-features=Vulkan', '--disable-gpu-watchdog'] : ['--use-angle=swiftshader'];
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: process.env.REAL_GPU ? [] : [...args, '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-proxy-server'] });
const page = await browser.newPage({ viewport: { width: 320, height: 400 } }); page.on('pageerror', (e) => console.error(e.stack)); page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GL Driver/.test(m.text())) console.error(m.text().slice(0, 1200)); });
await page.goto(`${process.env.MENU_URL || 'http://localhost:4173'}/?manual&q=${process.env.MENU_QUALITY || 'high'}&renderer=${renderer}&course=${SPOT.course}`, { waitUntil: 'domcontentloaded', timeout: 60000 }); await page.waitForFunction(() => window.golf && document.getElementById('menu').hidden, null, { timeout: 600000 });
const drawn = await page.evaluate(() => window.golf.view.backend ?? 'webgl'); if (drawn !== renderer) throw new Error(`Drawn with ${drawn}, not ${renderer}`); console.log('loaded');
await page.setViewportSize(SIZE); await page.waitForFunction((w) => document.getElementById('view').width >= w, SIZE.width, { timeout: 300000 });
for (const id of only.length ? only : Object.keys(GOLFER_LOOKS)) {
  const s = { ...SPOT, look: id === 'jerry' ? { ...GOLFER_LOOKS[id], hat: 'none' } : GOLFER_LOOKS[id], yaw: 0 }; s.yaw = await page.evaluate(pose, s) + Number(process.env.MENU_YAW ?? FROM_SUN) - s.turn;
  const file = join(keep, `${id}.png`); writeFileSync(file, Buffer.from(await page.evaluate(shoot, s), 'base64')); console.log(id);
  execFileSync('python3', ['-c', `import sys
from PIL import Image
i = Image.open(sys.argv[1]).convert('RGB'); i = i.resize((640, 800), Image.LANCZOS); w, h = i.size; i.save(sys.argv[2] + '.webp', quality=80, method=6)
s = int(w * 0.54); x, y = (w - s) // 2, int(h * 0.012); i.crop((x, y, x + s, y + s)).resize((144, 144), Image.LANCZOS).save(sys.argv[2] + '-face.webp', quality=78, method=6)`, file, join(out, id)]);
}
await browser.close();
