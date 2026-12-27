/**
 * Renders a thin actor silhouette against nearby scenery and reads the film's
 * WebGPU history back. Start npm run dev first, then pass the Playwright module.
 *
 *     node tools/check-shade-history.mjs <playwright module>
 *
 * Set SITE or CHROMIUM_PATH to override the Vite URL or Chromium executable.
 * REAL_GPU=1 uses the browser's default adapter. Both modes read offscreen.
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const [, , playwright] = process.argv;
const { chromium } = createRequire(import.meta.url)(playwright);
const { SITE = 'http://localhost:5173', CHROMIUM_PATH, REAL_GPU } = process.env;
const args = REAL_GPU ? [] : ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'];
const browser = await chromium.launch({ executablePath: CHROMIUM_PATH, args });

try {
  const page = await browser.newPage();
  await page.route('**/contact-shade-fixture', (route) => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><title>WebGPU contact shade</title>',
  }));
  await page.goto(SITE + '/contact-shade-fixture');
  const result = await page.evaluate(async () => {
    const three = await import('/node_modules/.vite/deps/three.js');
    const gpu = await import('/node_modules/.vite/deps/three_webgpu.js');
    const tsl = await import('/node_modules/.vite/deps/three_tsl.js');
    const { Film } = await import('/src/render/gpu/film.ts');

    const width = 161, height = 101; // Exercise odd sizes at the downsampled edge.
    const renderer = new gpu.WebGPURenderer({ reversedDepthBuffer: true, antialias: false, depth: false });
    await renderer.init();
    if (!renderer.backend.isWebGPUBackend) throw new Error('WebGPU renderer unavailable');
    const { device } = renderer.backend, errors = [];
    device.addEventListener('uncapturederror', (e) => errors.push(e.error.message));
    renderer.setSize(width, height, false);
    const film = new Film(renderer, 4, 7);
    film.resize(width, height);
    const output = new gpu.RenderTarget(width, height, { depthBuffer: false });
    const drawPass = film.draw.bind(film);
    film.draw = (material, target) => drawPass(material, target ?? output);

    const scene = new three.Scene(), camera = new three.PerspectiveCamera(48, width / height, 0.03, 400);
    camera.position.set(0, 1.4, 4);
    camera.lookAt(0, 0.75, 0);
    camera.updateMatrixWorld();
    const sun = new three.Vector3(-0.7, 0.15, 0.65).normalize();
    const shade = film.shadeAt(tsl.positionWorld).toVar('nearShade');
    renderer.contextNode = tsl.context(tsl.builtinAOContext(shade.x).value);

    const lit = new gpu.MeshStandardNodeMaterial({ color: 0x558631 });
    const box = (w, h, d, x, y, z, material = lit) => {
      const mesh = new three.Mesh(new three.BoxGeometry(w, h, d), material);
      mesh.position.set(x, y, z);
      return mesh;
    };
    const floor = box(20, 0.2, 20, 0, -0.1, 0);
    const wall = box(3, 2.3, 0.04, -1.08, 1.15, -0.29);
    const staticWall = box(1.5, 2.3, 0.04, 1.4, 1.15, -0.29);
    const still = box(0.48, 1.6, 0.4, 1.35, 0.8, 0);
    const actor = new three.Group();
    actor.add(box(0.48, 1.6, 0.4, 0, 0.8, 0)); // Shares the static object's material.
    const glass = box(0.24, 0.8, 0.03, 0, 0.9, 0.29, new gpu.MeshBasicNodeMaterial({ transparent: true, opacity: 0.2, depthWrite: false }));
    const foreground = box(0.17, 0.35, 0.05, 0, 1.32, 0.39);
    foreground.renderOrder = 10;
    glass.visible = foreground.visible = false;
    const light = new three.DirectionalLight(0xffffff, 2);
    light.position.copy(sun);
    scene.add(floor, wall, staticWall, still, actor, glass, foreground, light, new three.AmbientLight(0xffffff, 2));

    const w = film.flat.width, h = film.flat.height;
    const render = async () => {
      film.render(scene, camera, sun, 0);
      const depth = await renderer.readRenderTargetPixelsAsync(film.flat, 0, 0, w, h);
      const shade = await renderer.readRenderTargetPixelsAsync(film.shade, 0, 0, w, h);
      return { depth, shade: Float32Array.from(shade, three.DataUtils.fromHalfFloat) };
    };
    const before = await render();
    film.trackActor(actor);
    const tagged = await render();
    glass.visible = true;
    const behindGlass = await render();
    foreground.visible = true;
    const occluded = await render();
    actor.position.x = -0.7;
    actor.rotation.y = 0.7;
    camera.position.x = 0.15;
    camera.lookAt(0, 0.75, 0);
    camera.updateMatrixWorld();
    const moved = await render();

    const count = (values, matches) => values.reduce((n, value, i) => n + Number(matches(value, i)), 0);
    const tags = ({ depth }) => count(depth, (d) => d < 0);
    const result = {
      errors,
      untracked: tags(before),
      tracked: tags(tagged),
      withGlass: tags(behindGlass),
      withForeground: tags(occluded),
      moved: tags(moved),
      changedCoverage: count(tagged.depth, (d, i) => (d < 0) !== (moved.depth[i] < 0)),
      actorInHistory: count(tagged.depth, (d, i) => d < 0 && tagged.shade[4 * i + 3] > 0),
      recovered: count(tagged.depth, (d, i) => d > 0 && Math.abs(i % w - w / 2) < w * 0.16 &&
        (tagged.shade[4 * i] - before.shade[4 * i] > 0.05 || tagged.shade[4 * i + 1] - before.shade[4 * i + 1] > 0.05)),
      staticContact: count(tagged.depth, (d, i) => d > 0 && i % w > w * 0.7 &&
        (tagged.shade[4 * i] < 0.995 || tagged.shade[4 * i + 1] < 0.995)),
      changedStaticContact: count(tagged.depth, (d, i) => d > 0 && i % w > w * 0.7 &&
        (tagged.shade[4 * i] !== before.shade[4 * i] || tagged.shade[4 * i + 1] !== before.shade[4 * i + 1])),
    };
    output.dispose();
    film.dispose();
    renderer.dispose();
    return result;
  });
  console.log(result);
  assert.deepEqual(result.errors, []);
  assert.equal(result.untracked, 0);
  assert.ok(result.tracked > 40);
  assert.equal(result.withGlass, result.tracked);
  assert.ok(result.withForeground < result.tracked);
  assert.ok(result.moved > 40 && result.changedCoverage > 40);
  assert.equal(result.actorInHistory, 0);
  assert.ok(result.recovered > 0);
  assert.ok(result.staticContact > 0);
  assert.equal(result.changedStaticContact, 0);
} finally {
  await browser.close();
}
