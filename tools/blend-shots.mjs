/**
 * Photographs the same spots on the same courses with either renderer, for before-and-after pictures, and times them.
 *
 *     npm run build && npx vite preview --port 4173
 *     node tools/compare-renderers.mjs <playwright module> <folder> <webgl|webgpu> [name ...]
 *
 * SITE, WIDTH, HEIGHT and QUALITY change where the game is and how it is drawn. FRAMES=<n> also times that many frames.
 * PHONE=1 draws as a phone does, with its smaller pictures and simpler shaders.
 * Weather, time of day, pins and wind are fixed, so two runs differ only in how they are drawn.
 */
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const [, , playwright, out, renderer = 'webgl', ...only] = process.argv;
const { chromium } = createRequire(import.meta.url)(playwright);
const { SITE = 'http://localhost:4173', WIDTH = 1600, HEIGHT = 900, QUALITY = 'high', FRAMES = 0, PHONE = '' } = process.env;

/** Metres right, up and forward of a spot on a hole, looking down the hole. `from` is the tee, the green, or a share of the way along. */
const GOLFER = { from: 'tee', at: [-0.9, 1.0, -4.4], look: [-7, 0, 30], fov: 40, swing: 1.75 };
const SHOTS = {
  'castle-tee': { course: 'st-andrews-castle', hole: 17, ...GOLFER },
  'castle-cliff': { course: 'st-andrews-castle', hole: 17, from: 'green', at: [30, 15, -72], look: [-6, -5, 10], fov: 44 },
  'castle-green': { course: 'st-andrews-castle', hole: 17, from: 'green', at: [2, 1.6, -14], look: [0, 0.4, 0], fov: 45 },
  'castle-shore': { course: 'st-andrews-castle', hole: 17, from: 'sea', at: [0, 2.2, 0], look: [0, 0, 0], fov: 50 },
  'southern-tee': { course: 'southern-hills', hole: 12, ...GOLFER },
  'southern-fairway': { course: 'southern-hills', hole: 12, from: 0.55, at: [6, 1.7, 0], look: [0, 1, 80], fov: 45 },
  'southern-rough': { course: 'southern-hills', hole: 18, from: 0.4, at: [26, 1.2, 0], look: [10, 0.5, 40], fov: 50 },
  'southern-green': { course: 'southern-hills', hole: 18, from: 'green', at: [3, 9, -48], look: [0, 7, 60], fov: 44 },
  'paako-tee': { course: 'paako-ridge', hole: 17, ...GOLFER },
  'paako-desert': { course: 'paako-ridge', hole: 17, from: 0.5, at: [34, 1.7, 0], look: [46, 1, 34], fov: 50 },
  // From high up, where anything that repeats over the ground shows.
  'castle-far': { course: 'st-andrews-castle', hole: 17, from: 'green', at: [10, 32, -150], look: [-10, -6, 60], fov: 40 },
  'southern-far': { course: 'southern-hills', hole: 18, from: 'green', at: [0, 34, -190], look: [0, -4, 40], fov: 40 },
  'castle-above': { course: 'st-andrews-castle', hole: 17, from: 'green', at: [-150, 420, -60], look: [-150, 0, 0], fov: 50 },
  'southern-above': { course: 'southern-hills', hole: 18, from: 'green', at: [0, 420, -160], look: [0, 0, -100], fov: 50 },
  'paako-far': { course: 'paako-ridge', hole: 17, from: 'green', at: [0, 40, -200], look: [0, -4, 40], fov: 40 },
  'paako-green': { course: 'paako-ridge', hole: 17, from: 'green', at: [2, 1.6, -16], look: [0, 0.4, 0], fov: 45 },
};

function place(s) {
  const { view: v, course: c, game: g } = window.golf;
  c.play(s.hole); v.movePin();
  const h = c.hole, tee = h.tees[0], line = h.line, last = line.length - 1;
  let from = tee, a = h.heading(tee);
  if (s.from === 'green') { const b = line[last - 1]; from = h.centre; a = Math.atan2(h.centre.x - b.x, b.z - h.centre.z); }
  else if (s.from === 'sea') {
    // The closest beach to the green, seen along the water's edge.
    let best = Infinity; const sea = c.data.sea;
    for (let r = 20; r < 400; r += 4) for (let k = 0; k < 64; k++) { const x = h.centre.x + Math.cos(k / 10.186) * r, z = h.centre.z + Math.sin(k / 10.186) * r, y = c.height(x, z); if (c.fields.waste.bilinear(x, z) > 0.5 && y > sea + 0.5 && y < sea + 1.4 && r < best) { best = r; from = { x, z }; } }
    const g0 = { x: 0, y: 0, z: 0 }; c.groundGradient(from.x, from.z, g0); a = Math.atan2(-g0.x, g0.z) + 0.95; s = { ...s, look: [0, -1.5, 60] };
  } else if (typeof s.from === 'number') {
    const p = from = h.point(h.total * s.from), q = h.point(h.total * s.from + 0.1); a = Math.atan2(q.x - p.x, p.z - q.z);
  }
  const fx = Math.sin(a), fz = -Math.cos(a), y = c.height(from.x, from.z), spot = ([r, u, f]) => [from.x + fx * f - fz * r, y + u, from.z + fz * f + fx * r];
  // Nobody stands inside a tree: step aside until there is room.
  let at = s.at; if (typeof s.from === 'number') for (let i = 0; i < 40; i++) { const [px, , pz] = spot(at); if (!c.trees.some((t) => Math.hypot(t.x - px, t.z - pz) < 5.5)) break; at = [at[0] + 1, at[1], at[2]]; }
  const cam = v.camera, [x, up, z] = spot(at); cam.clearViewOffset(); cam.fov = s.fov;
  cam.position.set(x, typeof s.from === 'number' ? c.height(x, z) + s.at[1] : Math.max(up, c.height(x, z) + 0.6, c.waterLevel(x, z) + 0.3), z);
  const aim = spot(s.look); if (typeof s.from === 'number') aim[1] = c.height(aim[0], aim[2]) + s.look[1]; cam.lookAt(...aim); cam.updateProjectionMatrix();
  v.guide.group.visible = v.beads.mesh.visible = v.ball.group.visible = g.explorer.cart.group.visible = false; v.grid = 0;
  g.golfer.group.visible = !!s.swing;
  v.ball.group.visible = true; window.stand = { x: tee.x, y: y + 0.0214, z: tee.z }; window.aim = (a * 180) / Math.PI; if (s.swing) { const club = g.debug.clubs[0]; g.golfer.cut(); g.golfer.play(0.016, club.id, club.loft, { x: tee.x, y: y + 0.0214, z: tee.z }, (a * 180) / Math.PI, 1, s.swing, 0); }
  v.post.lens?.set(1, 0);
}
async function shoot({ s, blend, frames, move, dt, swing }) {
  const { view: v, golf } = { view: window.golf.view }, g = window.golf.game, wind = { windX: 2, windZ: 1 }; const cam = v.camera, at = cam.position.clone(); v.post.blend = blend; v.time = 40;
  if (window.at0) cam.position.copy(window.at0); else window.at0 = at.clone();
  const r = new cam.position.constructor(1, 0, 0).applyQuaternion(cam.quaternion), home = window.at0.clone();
  const k = document.getElementById('view'), c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }), snap = () => { c.width = k.width; c.height = k.height; x.drawImage(k, 0, 0); return x.getImageData(0, 0, c.width, c.height).data; };
  const b = v.ball.group, b0 = b.position.clone(); let url, A, B; if (swing) { b.visible = true; }
  for (let i = 0; i < frames + 1; i++) {
    cam.position.copy(home).addScaledVector(r, move * (i - frames + 1)); cam.updateMatrixWorld(); if (swing) { const tee = g.tee ?? null, club = g.debug.clubs[0]; g.golfer.play(0.016, club.id, club.loft, window.stand, window.aim, 1, 1.75 + swing * (i - frames + 1), 0); v.ball.mesh.position.set(window.stand.x, window.stand.y + 0.5, window.stand.z).addScaledVector(r, 0.05 * (i - frames + 1)); }
    v.render(i ? dt : 0.5, wind); if (i === frames - 1) { url = k.toDataURL('image/png'); A = snap(); } if (i === frames) B = snap(); await v.finished?.(); }
  let d = 0; for (let i = 0; i < A.length; i += 4) d += Math.abs(A[i + 1] - B[i + 1]); cam.position.copy(home);
  return { url, flicker: d / (A.length / 4), size: v.drawn(), loading: v.loading.slice(0, 2) };
}

mkdirSync(out, { recursive: true });
const args = renderer === 'webgpu' ? ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=vulkan', '--use-vulkan=swiftshader', '--enable-features=Vulkan', '--disable-gpu-watchdog'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: process.env.REAL_GPU ? [] : args });
const wanted = Object.entries(SHOTS).filter(([n]) => !only.length || only.some((o) => n.startsWith(o))), courses = [...new Set(wanted.map(([, s]) => s.course))];
for (const id of courses) {
  const page = await browser.newPage({ viewport: { width: Number(WIDTH), height: Number(HEIGHT) }, deviceScaleFactor: 3, hasTouch: !!PHONE, isMobile: !!PHONE });
  // The clock seeds the wind and the other golfers.
  await page.addInitScript(() => { const at = 1797900000000; Date.now = () => at; });
  page.on('pageerror', (e) => console.error(id, e.message)); page.on('console', (m) => { if (m.type() === 'error' || process.env.VERBOSE) console.error(id, m.text().slice(0, 1500)); if (process.env.VERBOSE && /GPUValidationError|parsing WGSL/.test(m.text())) process.exit(1); });
  const begun = Date.now();
  await page.goto(`${SITE}/?manual&q=${QUALITY}&renderer=${renderer}&course=${id}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.golf && document.getElementById('menu').hidden, null, { timeout: 400000 });
  const load = Date.now() - begun;
  for (const [name, s] of wanted.filter(([, s]) => s.course === id)) {
    await page.evaluate(place, s); await page.evaluate(() => { window.at0 = null; });
    for (const [tag, o] of Object.entries(JSON.parse(process.env.TAKES))) { const at = Date.now(), { url, ...rest } = await page.evaluate(shoot, { s, frames: 4, move: 0, dt: 0.016, ...o }); writeFileSync(`${out}/${name}-${tag}.png`, Buffer.from(url.split(',')[1], 'base64')); console.log(name, tag, JSON.stringify(rest), Date.now() - at); }
  }
  await page.close();
}
await browser.close();
