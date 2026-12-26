/**
 * Photographs a whole course onto one sheet a kind, so that it can be checked by eye in a few looks.
 *
 *     npm run build && npx vite preview --port 4173 &
 *     node tools/course-tour.mjs <playwright module> <folder> <course id> [kinds] [holes]
 *
 * `kinds` is any of `tees` (what the player sees from every tee of every hole), `approaches` (from 110 m out, or the middle of a par 3), `greens`
 * (from a raised spot short of each) and `above` (each hole from high up, tee at the foot), joined by commas; all four when left out.
 * A fifth kind, `views`, takes its spots from TOUR_VIEWS, to set beside a photograph taken there: x, z and height of the eye, then of what it looks at, and the
 * angle of view in degrees up and down, with `;` between views, such as TOUR_VIEWS='120,-40,1.7,300,-90,2,40'.
 * `holes` is a list such as 4,9,12. The sheets are <folder>/<id>-<kind>.jpg, captioned with hole, tee and yards.
 * It also prints how heavy the picture is, in draw calls and thousands of triangles, for the heaviest frame of each kind.
 *
 * Frames are drawn by the game itself with WebGL, which software rendering manages in about a second each. TOUR_URL, TOUR_QUALITY
 * (low, medium, high or ultra; medium when left out) and TOUR_WIDTH (of one frame, 400) change the rest.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const [, , playwright, out, id, kinds = 'tees,approaches,greens,above', only = ''] = process.argv;
if (!id) { console.error('usage: node tools/course-tour.mjs <playwright module> <folder> <course id> [kinds] [holes]'); process.exit(1); }
const { chromium } = createRequire(import.meta.url)(playwright);
const wide = Number(process.env.TOUR_WIDTH || 400), quality = process.env.TOUR_QUALITY || 'medium';

/** Runs in the page: draws every frame of one kind and lays them out on a sheet. */
async function sheet({ kind, only, wide, views }) {
  const { view: v, course: c, game: g } = window.golf, high = kind === 'above' ? Math.round(wide * 1.25) : Math.round(wide * 0.5625), shots = [];
  v.weather({ id: 'cloudy', hour: v.balloons ? 9.7 : 14.7, mph: 5, from: 0, windX: 2, windZ: 1, f: 70, much: 1 }, true);
  for (const l of views) { const near = c.holes.reduce((a, b) => (Math.hypot(b.centre.x - l[3], b.centre.z - l[4]) < Math.hypot(a.centre.x - l[3], a.centre.z - l[4]) ? b : a)); shots.push({ hole: near.number, at: [l[0], l[2], l[1]], to: [l[3], l[5], l[4]], fov: l[6] || 45, name: `from ${l[0]}, ${l[1]}` }); }
  for (const h of kind === 'views' ? [] : c.holes) {
    if (only.length && !only.includes(h.number)) continue;
    const back = h.tees[0], line = h.line, before = line[line.length - 2], x = h.centre.x, z = h.centre.z, d = Math.hypot(x - before.x, z - before.z), ux = (x - before.x) / d, uz = (z - before.z) / d;
    const from = (m, up, name) => ({ hole: h.number, at: [x - ux * m, up, z - uz * m], to: [x, 1, z], fov: 48, name: `${h.number} ${name}` });
    if (kind === 'tees') for (const t of h.tees) { const a = h.heading(t); shots.push({ hole: h.number, at: [t.x - Math.sin(a) * 3, 2.1, t.z + Math.cos(a) * 3], to: [t.x + Math.sin(a) * 130, 1, t.z - Math.cos(a) * 130], fov: 52, name: `${h.number} ${t.name} ${Math.round(h.length(t.id) / 0.9144)} yd, par ${h.par}` }); }
    else if (kind === 'approaches') shots.push(from(h.par === 3 ? Math.min(110, d / 2) : Math.min(110, d * 0.9), 1.8, 'approach'));
    else if (kind === 'greens') shots.push(from(38, 9, 'green'));
    else {
      const mx = (back.x + x) / 2, mz = (back.z + z) / 2, l = Math.hypot(x - back.x, z - back.z);
      shots.push({ hole: h.number, at: [mx, Math.max(l, 120) * 1.12, mz], to: [mx, 0, mz], up: [(x - back.x) / l, 0, (z - back.z) / l], fov: 60, name: `${h.number} from above` });
    }
  }
  const across = Math.max(1, Math.floor(1600 / wide)), paper = document.createElement('canvas'), pen = paper.getContext('2d'); paper.width = across * wide; paper.height = Math.ceil(shots.length / across) * high; pen.font = '600 15px sans-serif';
  const cam = v.camera, heavy = { calls: 0, triangles: 0, name: '' }; let was = 0;
  for (const [i, s] of shots.entries()) {
    if (s.hole !== was) { c.play(s.hole); v.movePin(); was = s.hole; }
    const ground = (x, z) => Math.max(c.height(x, z), c.waterLevel(x, z) === -Infinity ? -Infinity : c.waterLevel(x, z)), [x, up, z] = s.at, top = kind === 'above';
    cam.clearViewOffset(); cam.fov = s.fov; cam.up.set(...(s.up ?? [0, 1, 0])); cam.position.set(x, ground(x, z) + up, z); cam.lookAt(s.to[0], ground(s.to[0], s.to[2]) + s.to[1], s.to[2]); cam.updateProjectionMatrix();
    v.guide.group.visible = v.beads.mesh.visible = v.ball.group.visible = g.golfer.group.visible = g.explorer.cart.group.visible = false; v.grid = 0; v.post.lens?.set(1, 0);
    for (let k = 0; k < 2; k++) { v.render(k ? 0.016 : 4, { windX: 2, windZ: 1 }); await v.finished?.(); }
    const info = v.renderer?.info?.render; if (info && info.triangles > heavy.triangles) Object.assign(heavy, { calls: info.calls, triangles: info.triangles, name: s.name });
    const px = (i % across) * wide, py = Math.floor(i / across) * high, view = document.getElementById('view'), k = Math.max(wide / view.width, high / view.height), w = wide / k, t = high / k;
    pen.drawImage(view, (view.width - w) / 2, (view.height - t) / 2, w, t, px, py, wide, high);
    pen.fillStyle = '#000a'; pen.fillRect(px, py, pen.measureText(s.name).width + 12, 22); pen.fillStyle = '#fff'; pen.fillText(s.name, px + 6, py + 16); if (top) cam.up.set(0, 1, 0);
  }
  return { jpg: paper.toDataURL('image/jpeg', 0.86).split(',')[1], heavy, shots: shots.length };
}

mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-proxy-server'] });
let faults = 0;
for (const kind of kinds.split(',')) {
  const page = await browser.newPage({ viewport: kind === 'above' ? { width: wide, height: Math.round(wide * 1.25) } : { width: wide, height: Math.round(wide * 0.5625) } });
  let broke; const broken = new Promise((_, no) => { broke = no; }); broken.catch(() => {}); page.on('pageerror', (e) => { faults++; console.error(id, e.message); broke(new Error('the page broke before the course was ready; a new course needs npm run assets:menu and a fresh build first')); });
  await page.goto(`${process.env.TOUR_URL || 'http://localhost:4173'}/?manual&renderer=webgl&q=${quality}&course=${id}`, { waitUntil: 'domcontentloaded' });
  await Promise.race([broken, page.waitForFunction(() => window.golf?.view && window.golf.course && document.getElementById('menu').hidden, null, { timeout: 300000 })]);
  const { jpg, heavy, shots } = await page.evaluate(sheet, { kind, only: only.split(',').filter(Boolean).map(Number), wide, views: kind === 'views' ? (process.env.TOUR_VIEWS || '').split(';').filter(Boolean).map((v) => v.split(',').map(Number)) : [] });
  writeFileSync(`${out}/${id}-${kind}.jpg`, Buffer.from(jpg, 'base64')); console.log(`${out}/${id}-${kind}.jpg: ${shots} frames, heaviest ${heavy.name}: ${heavy.calls} calls, ${Math.round(heavy.triangles / 1000)}k triangles`);
  await page.close();
}
await browser.close();
if (faults) process.exitCode = 1;
