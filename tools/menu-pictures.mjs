/**
 * Photographs every course in the game for the menus, then run tools/menu-pictures.py on the folder.
 *
 *     npm run build && npx vite preview --port 4173
 *     node tools/menu-pictures.mjs <playwright module> <folder> [course ids]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const [, , playwright, out, ...only] = process.argv;
const { chromium } = createRequire(import.meta.url)(playwright);
/** For each course: the tee the golfer plays from, the green shown on its page, and which view of it. */
const SHOTS = { 'auburn-hills': [16, 16, 'auburn16'], 'arthur-b-sim': [4, 4, 'sim4'], 'macdonald': [17, 17, 'mac17'], 'tex-consolver': [9, 9, 'tex9'], 'crans-sur-sierre': [7, 7, 'high'], 'lofoten-links': [2, 14, 'cliff'], 'westman-islands': [17, 4, 'cliff'], 'kawana-fuji': [15, 11, 'cliff'], 'sunningdale-old': [10, 18, 'low'], 'cape-kidnappers': [15, 15, 'cliff'], 'tapatio-springs': [17, 18, 'high'], 'st-andrews-new': [9, 9, 'high'], 'st-andrews-jubilee': [8, 9, 'cliff'], 'st-andrews-eden': [4, 4, 'high'], 'st-andrews-strathtyrum': [7, 11, 'high'], 'st-andrews-balgove': [6, 6, 'high'], 'st-andrews-castle': [17, 17, 'cliff'], 'st-andrews-craigtoun': [4, 4, 'high'], 'pacific-dunes': [4, 13, 'cliff'], 'bandon-trails': [2, 14, 'uphill'], 'old-macdonald': [3, 7, 'high'], 'sheep-ranch': [6, 6, 'cliff'], 'bandon-preserve': [3, 10, 'high'], 'shortys': [6, 15, 'high'], 'bandon-dunes': [5, 16, 'cliff'], 'bad-little-nine': [5, 5, 'high'], 'pebble-beach': [18, 7, 'sea'], dam9: [6, 6, 'high'], ladera: [16, 16, 'ladera16'], 'ladera-executive': [9, 9, 'exec9'], 'unm-north': [7, 7, 'low'], 'unm-championship': [18, 11, 'low'], sandia: [9, 18, 'low'], cochiti: [7, 18, 'high'], augusta: [12, 12, 'low'], 'prairie-dunes': [8, 8, 'low'], 'little-miami': [8, 8, 'low'], 'st-andrews': [18, 18, 'low'], 'blackjack-ridge': [12, 12, 'tee'], shinnecock: [7, 9, 'low'], 'paako-ridge': [17, 17, 'tee'], 'southern-hills': [1, 18, 'uphill'], 'tpc-scottsdale': [16, 16, 'tee'], 'tpc-sawgrass': [17, 17, 'high'] };
// Places are metres to the right, up and forward of the tee or green, looking down the hole.
const VIEWS = { ladera16: { at: [14, 9, -70], look: [-4, -2, 20], fov: 40 }, exec9: { at: [4, 6, -38], look: [2, 2, 60], fov: 44 }, auburn16: {at:[0,8,-8],look:[0,-1,170],fov:50,tee:true}, sim4: {at:[-12,13,-98],look:[0,-3,8],fov:55}, mac17: {at:[5,7,-9],look:[0,-1,138],fov:48,tee:true}, tex9: {at:[25,35,-195],look:[-15,-6,-60],fov:58}, cliff: { at: [30, 15, -72], look: [-6, -5, 10], fov: 44 }, uphill: { at: [3, 9, -48], look: [0, 7, 60], fov: 44 }, sea: { at: [42, 24, 66], look: [-2, -4, -14], fov: 44 }, low: { at: [14, 7, -62], look: [2, -1, 5], fov: 40 }, high: { at: [-34, 16, 50], look: [-4, -6, -60], fov: 46 }, tee: { at: [2.5, 4.2, 1.5], look: [2, -10, 60], fov: 40, tee: true } };
const GOLFER = { at: [-0.9, 0.7, -4.4], look: [-7, 3.2, 30], fov: 36, swing: 1.75, focus: 5 };
const GOLFER_TALL = { at: [-0.55, 0.75, -6], look: [-2.8, -1.2, 30], fov: 46, swing: 1.75, focus: 6.5 };

function shoot(s) {
  const { view: v, course: c, game: g } = window.golf;
  c.play(s.hole); v.movePin();
  const h = c.hole, tee = h.tees[0], from = s.swing || s.tee ? tee : h.centre, before = h.line[h.line.length - 2];
  const a = s.swing || s.tee ? h.heading(tee) : Math.atan2(h.centre.x - before.x, before.z - h.centre.z), fx = Math.sin(a), fz = -Math.cos(a), y = c.height(from.x, from.z);
  const place = ([r, u, f]) => [from.x + fx * f - fz * r, y + u, from.z + fz * f + fx * r];
  const cam = v.camera, [x, up, z] = place(s.at); cam.clearViewOffset(); cam.fov = s.fov; cam.position.set(x, Math.max(up, c.height(x, z) + 0.3, c.waterLevel(x, z) + 0.3), z); cam.lookAt(...place(s.look)); cam.updateProjectionMatrix();
  v.guide.group.visible = v.beads.mesh.visible = v.ball.group.visible = g.explorer.cart.group.visible = false; v.grid = 0;
  g.golfer.group.visible = !!s.swing;
  if (s.swing) { const club = g.debug.clubs[0]; g.golfer.cut(); g.golfer.play(0.016, club.id, club.loft, { x: tee.x, y: y + 0.0214, z: tee.z }, (a * 180) / Math.PI, 1, s.swing, 0); }
  for (let i = 0; i < (s.fast ? 1 : 3); i++) { v.post.lens.x = s.focus ?? 1; v.post.lens.y = s.focus ? 0.004 : 0; v.render(i ? 0.016 : 4, { windX: 2, windZ: 1 }); }
  return document.getElementById('view').toDataURL('image/png').split(',')[1];
}

mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-proxy-server'] });
for (const id of only.length ? only : Object.keys(SHOTS)) {
  const [tee, green, kind] = SHOTS[id], page = await browser.newPage({ viewport: { width: Number(process.env.MENU_WIDTH || 1920), height: Number(process.env.MENU_HEIGHT || 1080) } });
  page.on('pageerror', e => console.error(id, e.message));
  console.log(id, 'loading');
  await page.goto(`${process.env.MENU_URL || 'http://localhost:4173'}/?manual&q=${process.env.MENU_QUALITY || 'ultra'}&course=${id}`, { waitUntil: 'domcontentloaded', timeout: 60000 }); console.log(id, 'document ready'); await page.waitForFunction(() => window.golf && document.getElementById('menu').hidden, null, { timeout: 300000 });
  console.log(id, 'loaded');
  const take = async (name, s) => { writeFileSync(`${out}/f-${id}-${name}.png`, Buffer.from(await page.evaluate(shoot, {...s, fast: !!process.env.MENU_FAST}), 'base64')); console.log(id, name); };
  await take('golfer', { ...GOLFER, hole: tee }); await take('view', { ...VIEWS[kind], hole: green });
  if (process.env.MENU_FAST) { await page.close(); continue; }
  await page.setViewportSize({ width: Number(process.env.MENU_TALL_WIDTH || 900), height: Number(process.env.MENU_TALL_HEIGHT || 1600) }); await page.waitForFunction(() => window.golf.view.camera.aspect < 1);
  await take('golfer-tall', { ...GOLFER_TALL, hole: tee }); await take('view-tall', { ...VIEWS[kind], fov: 60, hole: green });
  await page.close();
}
await browser.close();
