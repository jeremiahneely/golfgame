/**
 * Photographs tall grass and gorse in the full game at set distances, for before-and-after pictures of what is far away.
 *
 *     npm run build && npx vite preview --port 4173
 *     node tools/vegetation-shots.mjs <playwright module> <folder> <course> [name ...]
 *
 * A patch of tall grass and a thicket are looked for on the course, each in plain sight from 2 to 150 m off, so two builds are always photographed
 * from the same spots. Weather, wind, clock and settings are fixed. Names: `grass-40`, `gorse-150`, `grass-raised`, `gorse-raised`, `above`, `walk`.
 * SITE, WIDTH, HEIGHT, QUALITY, PHONE and FRAMES are as in compare-renderers.mjs. DPR=<n> is how many pixels a point of the screen has. TIME=<s> sets the clock the wind runs on.
 * WALK=<frames> walks at the thicket from WALK_FROM metres off, STEP metres a frame. WALK_AT=grass walks at the grass instead.
 */
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const [, , playwright, out, id = 'royal-county-down', ...only] = process.argv;
const { chromium } = createRequire(import.meta.url)(playwright);
const { SITE = 'http://localhost:4173', WIDTH = 1600, HEIGHT = 900, QUALITY = 'high', PHONE = '', DPR = 1, FRAMES = 0, TIME = 40, WALK = 0, STEP = 0.5, WALK_FROM = 60, WALK_AT = 'gorse' } = process.env;
const METRES = [2, 5, 10, 20, 40, 80, 150], EYE = 1.7;

/** The best patch of each kind and the way to look at it from, found from the course's own maps. */
function find([metres, eye]) {
  const c = window.golf.course, h = c.heights, shrubs = c.data.shrubs ?? [], bush = new Map(), key = (x, z) => `${Math.floor(x / 6)},${Math.floor(z / 6)}`;
  for (const s of shrubs) { const k = key(s[0], s[1]); bush.set(k, (bush.get(k) ?? 0) + s[2]); }
  const around = (x, z) => { let n = 0; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) n += bush.get(key(x + i * 6, z + j * 6)) ?? 0; return n; };
  const long = (x, z) => { const t = c.tall(x, z); return t > 0.3 && t < 0.72; };
  // Only where a player goes.
  const line = c.holes.flatMap((o) => Array.from({ length: 12 }, (_, i) => o.point((o.total * i) / 11))), played = (x, z) => line.some((p) => Math.hypot(p.x - x, p.z - z) < 45);
  const best = { grass: { score: -1 }, gorse: { score: -1 } };
  for (let z = h.minZ + 170; z < h.minZ + (h.nz - 1) * h.cell - 170; z += 9) for (let x = h.minX + 170; x < h.minX + (h.nx - 1) * h.cell - 170; x += 9) {
    const crowd = around(x, z), y = c.height(x, z); if (c.fields.water.bilinear(x, z) > -5 || !played(x, z)) continue;
    for (const kind of ['grass', 'gorse']) {
      if (kind === 'grass' ? !long(x, z) || crowd > 0 : crowd < 6) continue;
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * 6.2832, dx = Math.sin(a), dz = -Math.cos(a); let open = true;
        for (const m of metres) {
          const px = x - dx * m, pz = z - dz * m, top = c.height(px, pz) + eye;
          if ((m > 6 && around(px, pz) > 1.5) || c.trees.some((t) => Math.hypot(t.x - px, t.z - pz) < 4)) open = false;
          for (let s = 3; open && s < m - 3; s += 2) if (c.height(px + dx * s, pz + dz * s) + 0.2 > top + ((y + 0.6 - top) * s) / m) open = false;
          if (!open) break;
        }
        if (!open) continue;
        // Tall grass on the way there and to both sides shows more than a lone patch does.
        let wild = 0, near = 0; for (let s = -20; s < 140; s += 5) for (const w of [-12, 0, 12]) { if (long(x - dx * s - dz * w, z - dz * s + dx * w)) { wild++; if (s < 15) near++; } }
        const score = kind === 'grass' ? wild + near * 3 : Math.min(crowd, 25) * 2 + wild * 0.3; if (score > best[kind].score) best[kind] = { score, x, z, a };
      }
    }
  }
  return best;
}

/** Sets the eye down and draws. Everything that moves by itself is started from the same moment each time. */
async function shoot({ spot, m, up, down, fov, time, settle, frames }) {
  const { view: v, course: c, game: g } = window.golf, cam = v.camera, dx = Math.sin(spot.a), dz = -Math.cos(spot.a), x = spot.x - dx * m, z = spot.z - dz * m, wind = { windX: 4, windZ: 2 };
  v.guide.group.visible = v.beads.mesh.visible = v.ball.group.visible = g.explorer.cart.group.visible = g.golfer.group.visible = false; v.grid = 0;
  // The other golfers and the carts are never twice in the same place.
  for (const o of [g.others, g.drinks, g.collectors, g.looper]) if (o?.group) o.group.visible = false;
  cam.clearViewOffset(); cam.fov = fov; cam.position.set(x, c.height(x, z) + up, z); cam.lookAt(spot.x, c.height(spot.x, spot.z) + down, spot.z); cam.updateProjectionMatrix(); v.post.lens?.set(1, 0);
  v.uniforms.uGust.value.x = v.uniforms.uGust.value.y = 0; v.time = time;
  for (let i = 0; i < settle; i++) { v.render(0, wind); await v.finished(); }
  const times = [];
  for (let i = 0; i < frames; i++) { cam.position.x += 0.002; const t = performance.now(); v.render(0.016, wind); await v.finished(); times.push(performance.now() - t); }
  times.sort((a, b) => a - b); if (frames) v.render(0, wind);
  return { url: document.getElementById('view').toDataURL('image/png'), backend: v.backend, ms: times[times.length >> 1] ?? null, ...v.stats() };
}

mkdirSync(out, { recursive: true });
const args = ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=vulkan', '--use-vulkan=swiftshader', '--enable-features=Vulkan', '--disable-gpu-watchdog'];
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: process.env.REAL_GPU ? [] : args });
const page = await browser.newPage({ viewport: { width: Number(WIDTH), height: Number(HEIGHT) }, deviceScaleFactor: Number(DPR), hasTouch: !!PHONE, isMobile: !!PHONE });
await page.addInitScript(() => { const at = 1797900000000; Date.now = () => at; });
let faults = 0; page.on('pageerror', (e) => { faults++; console.error(e.message); }); page.on('console', (m) => { if (m.type() === 'error' || /GPUValidation|parsing WGSL/.test(m.text())) { faults++; console.error(m.text().slice(0, 1200)); } });
await page.goto(`${SITE}/?manual&q=${QUALITY}&renderer=webgpu&course=${id}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => window.golf && document.getElementById('menu').hidden, null, { timeout: 400000 });
// The same fine afternoon each time.
await page.evaluate(() => { window.golf.game.setDay({ id: 'sunny', start: 15, pace: 0, luck: [0.5, 0.5, 0.5, 0.5] }, 'normal'); });
const spots = await page.evaluate(find, [METRES, EYE]), shots = [], level = { up: EYE, down: 0.5, fov: 42 }, any = spots.gorse.score < 0 ? spots.grass : spots.gorse;
console.log(JSON.stringify({ id, spots }));
for (const kind of ['grass', 'gorse']) {
  if (spots[kind].score < 0) { console.error(`No ${kind} in plain sight on ${id}`); continue; }
  for (const m of METRES) shots.push([`${kind}-${m}`, { spot: spots[kind], m, ...level }]);
  shots.push([`${kind}-raised`, { spot: spots[kind], m: 110, up: 22, down: 0, fov: 42 }]);
}
shots.push(['above', { spot: any, m: 60, up: 60, down: 0, fov: 50 }]);
for (let i = 0; i < Number(WALK); i++) shots.push([`walk-${String(i).padStart(3, '0')}`, { spot: spots[WALK_AT], m: Number(WALK_FROM) - i * Number(STEP), ...level, walking: i }]);
for (const [name, s] of shots) {
  if (only.length && !only.some((o) => (/\d$/.test(o) ? name === o : name.startsWith(o)))) continue;
  const { url, ...rest } = await page.evaluate(shoot, { ...s, time: Number(TIME) + (s.walking ?? 0) / 30, settle: s.walking ? 1 : 3, frames: Number(FRAMES) });
  writeFileSync(`${out}/${name}.png`, Buffer.from(url.split(',')[1], 'base64'));
  const line = JSON.stringify({ name, id, quality: QUALITY, size: `${WIDTH}x${HEIGHT}`, faults, ...rest }); console.log(line); appendFileSync(`${out}/measured.jsonl`, `${line}\n`);
}
await browser.close();
