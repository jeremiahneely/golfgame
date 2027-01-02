/**
 * Photographs every course in the game for the menus, then run tools/menu-pictures.py on the folder.
 *
 *     npm run build && npx vite preview --port 4173
 *     node tools/menu-pictures.mjs <playwright module> <folder> [course ids]
 *
 * Draws with WebGPU unless MENU_RENDERER=webgl. MENU_SHOTS=view,view-tall takes only those pictures.
 * MENU_SCALE=2 draws at twice the size, and tools/menu-pictures.py brings it down, for smoother edges.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const [, , playwright, out, ...only] = process.argv;
const { chromium } = createRequire(import.meta.url)(playwright);
/** For each course: the tee the golfer plays from, the green shown on its page, and which view of it. */
const SHOTS = { 'lost-marsh': [1, 1, 'homeward'], 'tobacco-road': [1, 11, 'pit'], 'shadow-creek': [18, 17, 'waterfall'], 'shadow-creek-night': [17, 18, 'under-lights'], 'wynn': [18, 18, 'homeward'], 'winged-foot-west': [18, 18, 'homeward'], 'fantasy-parkland': [16, 3, 'cauldron'], 'fantasy-links': [1, 12, 'short'], 'royal-portrush': [16, 5, 'white-rocks'], 'royal-portrush-valley': [15, 15, 'strand-dunes'], 'paradise-hills': [18, 18, 'sandia-view'], 'royal-county-down': [9, 9, 'mourne'], oakmont: [3, 3, 'pews'], 'bethpage-black': [4, 4, 'glacier'], 'pinehurst-2': [2, 18, 'homeward'], 'canyon-springs': [10, 18, 'falls'], 'carroll-national': [14, 14, 'short'], 'bailey-ranch': [4, 5, 'yards'], 'south-lakes': [2, 14, 'short'], 'puerto-del-sol': [3, 3, 'tank'], 'balloon-fiesta-park': [1, 3, 'ascent'], 'los-altos': [16, 8, 'pondRight'], 'los-altos-short': [3, 3, 'short'], 'arroyo-del-oso': [4, 4, 'pond'], ladera: [16, 16, 'short'], 'ladera-executive': [9, 9, 'short'], 'auburn-hills': [16, 16, 'short'], 'arthur-b-sim': [4, 4, 'nearLeft'], 'macdonald': [17, 17, 'short'], 'tex-consolver': [9, 9, 'nearLeft'], 'crans-sur-sierre': [7, 7, 'nearLeft'], 'lofoten-links': [2, 2, 'short'], 'westman-islands': [17, 17, 'behind'], 'kawana-fuji': [15, 15, 'fromTee'], 'sunningdale-old': [10, 10, 'fromTee'], 'cape-kidnappers': [15, 15, 'air'], 'tapatio-springs': [17, 18, 'nearLeft'], 'st-andrews-new': [9, 9, 'nearLeft'], 'st-andrews-jubilee': [8, 15, 'short'], 'st-andrews-eden': [4, 3, 'short'], 'st-andrews-strathtyrum': [7, 11, 'short'], 'st-andrews-balgove': [6, 6, 'nearRight'], 'st-andrews-castle': [17, 17, 'short'], 'st-andrews-craigtoun': [4, 4, 'nearLeft'], 'pacific-dunes': [4, 13, 'short'], 'bandon-trails': [2, 14, 'short'], 'old-macdonald': [3, 7, 'nearLeft'], 'sheep-ranch': [6, 16, 'short'], 'bandon-preserve': [3, 5, 'nearLeft'], 'shortys': [6, 6, 'nearRight'], 'bandon-dunes': [5, 16, 'ocean'], 'bad-little-nine': [5, 5, 'short'], 'pebble-beach': [18, 7, 'right'], dam9: [6, 6, 'nearLeft'], 'unm-north': [7, 7, 'lowShort'], 'unm-championship': [18, 11, 'short'], sandia: [9, 18, 'right'], cochiti: [7, 18, 'right'], augusta: [12, 12, 'right'], 'prairie-dunes': [8, 8, 'right'], 'little-miami': [8, 8, 'lowLeft'], 'st-andrews': [18, 18, 'swilcan'], 'blackjack-ridge': [12, 12, 'drop'], lafortune: [15, 15, 'short'], 'lafortune-par3': [5, 4, 'short'], shinnecock: [7, 9, 'left'], 'paako-ridge': [17, 17, 'short'], 'southern-hills': [1, 12, 'right'], 'tpc-scottsdale': [16, 16, 'right'], 'tpc-sawgrass': [17, 17, 'island'] };
// Places are metres to the right, up and forward of the tee or green, looking down the hole. `spot` stands for a landmark instead,
// in metres east and north on the course's own grid, looking toward the green. `tall` is for the phone's picture, where it differs.
const VIEWS = { pit: { spot: [348, -200], at: [0, 2.6, 0], look: [6, 2.5, 60], fov: 44, tall: { at: [0, 3, 0], look: [4, 3, 60], fov: 58 } }, waterfall: { at: [2, 5.5, -78], look: [-9, 3, 12], fov: 36, tall: { at: [2, 7, -84], look: [-9, 4, 12], fov: 44 } }, 'under-lights': { at: [14, 6, -88], look: [-2, 8, 0], fov: 46, tall: { at: [10, 7, -96], look: [-2, 8, 0], fov: 52 } }, cauldron: { at: [1.5, 7, -7], look: [0, 17, 0], fov: 44, tee: true, atGreen: true, tall: { at: [1.5, 7, -7], look: [0, 17, 0], fov: 56 } }, 'strand-dunes': { spot: [-556, 316], at: [0, 10, 0], look: [-4, 2, 90], fov: 40, tall: { at: [0, 11, 0], look: [2, 0, 90], fov: 52 } }, 'white-rocks': { spot: [628, 362], at: [0, 13, 0], look: [6, 3, 130], fov: 38, tall: { at: [0, 15, 0], look: [4, 2, 130], fov: 50 } }, 'sandia-view': { spot: [268, 348], at: [0, 26, -10], look: [0, 1, 155], fov: 52, tall: { at: [0, 30, -13], look: [0, 1, 155], fov: 57 } }, mourne: { spot: [-240, -350], at: [0, 5, 0], look: [6, 7, 200], fov: 40, tall: { at: [0, 7, -6], look: [0, 6, 200], fov: 50 } }, pews: { spot: [566, 75], at: [-62, 19, 16], look: [3, 0, -2], fov: 44, tall: { at: [-66, 34, 6], look: [0, 4, 0], fov: 52 } }, glacier: { at: [-1, 6, -82], look: [-1, -1, 0], fov: 40, tall: { at: [2, 6, -80], look: [-2, 5, 0], fov: 50 } }, homeward: { at: [9, 3.2, -52], look: [-3, 2.4, 20], fov: 42, tall: { at: [6, 3.6, -56], look: [-6, 4.5, 20], fov: 52 } }, yards: { at: [7, 4.6, -29], look: [-5, 1.2, 30], fov: 42, tall: { at: [2, 5, -31], look: [-3, 3, 30], fov: 50 } }, tank: { spot: [-66, 330], at: [0, 6, 0], look: [7, 3, 66], fov: 52 }, ascent: { spot: [60, 165], at: [-14, 4.7, -26], look: [12.4, 8.7, 41.6], fov: 52, tall: { at: [-6, 4.7, -30], look: [4, 15, 40], fov: 62 } }, pondRight: { at: [-10, 15, -128], look: [6, -3, -20], fov: 42 }, pond: { at: [0, 13, -65], look: [0, -2, 5], fov: 42, tall: { at: [-6, 13, -62], look: [12, -4, 0] } }, nearRight: { at: [24, 8, -42], look: [-4, -1, 4], fov: 44 }, behind: { at: [22, 11, 42], look: [-3, -2, -20], fov: 48 }, fromTee: { at: [1.5, 6, -9], look: [0, 3, 0], fov: 36, tee: true, atGreen: true }, air: { at: [-50, 30, -85], look: [6, -4, 0], fov: 42 }, swilcan: { spot: [-247, 6.55], at: [9, 2.3, -25], look: [-3, 4.5, 40], fov: 20, tall: { at: [4, 2.6, -30], look: [0, 6, 40], fov: 34 } }, ocean: { at: [-36, 11, 20], look: [18, -2, -4], fov: 44 }, island: { at: [14, 7, -46], look: [1, -1, 4], fov: 38 }, lowLeft: { at: [-22, 6, -38], look: [3, 0, 4], fov: 44 }, lowShort: { at: [-10, 5, -44], look: [2, 1, 4], fov: 42 }, nearLeft: { at: [-24, 8, -42], look: [4, -1, 4], fov: 44 }, short: { at: [0, 13, -65], look: [0, -2, 5], fov: 42 }, right: { at: [30, 13, -55], look: [-3, -1, 5], fov: 42 }, left: { at: [-30, 13, -55], look: [3, -1, 5], fov: 42 }, falls: { at: [5, 6, -52], look: [0, 3.5, 20], fov: 44, tall: { at: [3, 6, -56], look: [0, 6, 20], fov: 56 } }, drop: { at: [0, 8, 2], look: [0, 17, 0], fov: 30, tee: true, atGreen: true } };
// Early in the follow-through, hands high and the face clear: a held finish wraps the arms round the head.
const GOLFER = { at: [-0.9, 0.7, -4.4], look: [-7, 3.2, 30], fov: 36, swing: 1.45, focus: 5 };
const GOLFER_TALL = { at: [-0.55, 0.75, -6], look: [-2.8, -1.2, 30], fov: 46, swing: 1.45, focus: 6.5 };

async function shoot(s) {
  const { view: v, course: c, game: g } = window.golf;
  c.play(s.hole); v.movePin();
  // Every course is pictured on the same fair afternoon, with the balloons up where they fly.
  v.weather({ id: 'cloudy', hour: v.balloons ? 9.7 : 14.7, mph: 5, from: 0, windX: 2, windZ: 1, f: 70, much: 1 }, true);
  const h = c.hole, tee = h.tees[0], turn = (c.data.heading * Math.PI) / 180, sin = Math.sin(turn), cos = Math.cos(turn), from = s.spot ? { x: s.spot[0] * cos - s.spot[1] * sin, z: -(s.spot[0] * sin + s.spot[1] * cos) } : s.swing || s.tee ? tee : h.centre, before = h.line[h.line.length - 2];
  const a = s.spot ? Math.atan2(h.centre.x - from.x, from.z - h.centre.z) : s.swing || s.tee ? h.heading(tee) : Math.atan2(h.centre.x - before.x, before.z - h.centre.z), fx = Math.sin(a), fz = -Math.cos(a), y = c.height(from.x, from.z);
  const place = ([r, u, f]) => [from.x + fx * f - fz * r, y + u, from.z + fz * f + fx * r];
  const cam = v.camera, [x, up, z] = place(s.at); cam.clearViewOffset(); cam.fov = s.fov; cam.position.set(x, Math.max(up, c.height(x, z) + 0.3, c.waterLevel(x, z) + 0.3), z); cam.lookAt(...(s.atGreen ? [h.centre.x, c.height(h.centre.x, h.centre.z) + s.look[1], h.centre.z] : place(s.look))); cam.updateProjectionMatrix();
  v.guide.group.visible = v.beads.mesh.visible = v.ball.group.visible = g.explorer.cart.group.visible = false; v.grid = 0;
  // Balloons keep the time of day, so their pictures are always taken at the same moment.
  if (v.ascent) { v.ascent.morning.clock = () => 5000150; cam.updateMatrixWorld(); g.others.gallery.update(1, h.centre, false, cam); }
  g.golfer.group.visible = !!s.swing;
  if (s.swing) { const club = g.debug.clubs[0]; g.golfer.cut(); g.golfer.play(0.016, club.id, club.loft, { x: tee.x, y: y + 0.0214, z: tee.z }, (a * 180) / Math.PI, 1, s.swing, 0); }
  for (let i = 0; i < (s.fast ? 1 : 3); i++) { v.post.lens?.set(s.focus ?? 1, s.focus ? 0.004 : 0); v.render(i ? 0.016 : 4, { windX: 2, windZ: 1 }); await v.finished?.(); }
  return document.getElementById('view').toDataURL('image/png').split(',')[1];
}

mkdirSync(out, { recursive: true });
const renderer = process.env.MENU_RENDERER || 'webgpu', shots = process.env.MENU_SHOTS?.split(','), scale = Number(process.env.MENU_SCALE || 1);
// Without a graphics card, WebGPU needs a software Vulkan underneath it, or the device is lost.
const args = renderer === 'webgpu' ? ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--use-gl=angle', '--use-angle=vulkan', '--use-vulkan=swiftshader', '--enable-features=Vulkan', '--disable-gpu-watchdog'] : ['--use-angle=swiftshader'];
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: process.env.REAL_GPU ? [] : [...args, '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-proxy-server'] });
for (const id of only.length ? only : Object.keys(SHOTS)) {
  const [tee, green, kind] = SHOTS[id], page = await browser.newPage({ viewport: { width: 480, height: 270 }, deviceScaleFactor: scale });
  page.on('pageerror', e => console.error(id, e.message));
  console.log(id, 'loading');
  await page.goto(`${process.env.MENU_URL || 'http://localhost:4173'}/?manual&q=${process.env.MENU_QUALITY || 'ultra'}&renderer=${renderer}&course=${id}`, { waitUntil: 'domcontentloaded', timeout: 60000 }); console.log(id, 'document ready'); await page.waitForFunction(() => window.golf && document.getElementById('menu').hidden, null, { timeout: 300000 });
  // The game falls back to WebGL by itself when WebGPU fails; a picture must not be taken that way unnoticed.
  const drawn = await page.evaluate(() => window.golf.view.backend ?? 'webgl');
  if (drawn !== renderer) throw new Error(`${id} is drawn with ${drawn}, not ${renderer}`);
  console.log(id, 'loaded');
  const take = async (name, s) => { if (shots && !shots.includes(name)) return; writeFileSync(`${out}/f-${id}-${name}.png`, Buffer.from(await page.evaluate(shoot, {...s, fast: !!process.env.MENU_FAST}), 'base64')); console.log(id, name); };
  // Loaded small, because the game gives up on WebGPU when its first pictures take too long, as large ones do in software.
  const wide = { width: Number(process.env.MENU_WIDTH || 1920), height: Number(process.env.MENU_HEIGHT || 1080) };
  await page.setViewportSize(wide); await page.waitForFunction((w) => document.getElementById('view').width >= w, wide.width, { timeout: 300000 });
  await take('golfer', { ...GOLFER, hole: tee }); await take('view', { ...VIEWS[kind], hole: green });
  if (process.env.MENU_FAST) { await page.close(); continue; }
  await page.setViewportSize({ width: Number(process.env.MENU_TALL_WIDTH || 900), height: Number(process.env.MENU_TALL_HEIGHT || 1600) }); await page.waitForFunction(() => window.golf.view.camera.aspect < 1, null, { timeout: 300000 });
  await take('golfer-tall', { ...GOLFER_TALL, hole: tee }); await take('view-tall', { ...VIEWS[kind], fov: 60, ...VIEWS[kind].tall, hole: green });
  await page.close();
}
await browser.close();
