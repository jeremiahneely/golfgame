/**
 * Renders the sky to public/assets/sky.webp. Azimuth is a compass bearing, so
 * one sky serves every hole. Run: npm run assets:sky [width]
 * Needs Playwright with Chromium.
 */
import { createRequire } from 'node:module';
import { writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const width = Number(process.argv[2] ?? 4096);
const out = process.argv[3] ?? resolve(import.meta.dirname, '../public/assets/sky.webp');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--allow-file-access-from-files'] });
const page = await browser.newPage();
page.on('pageerror', (e) => console.error(e.message));
// Keep the sun in step with src/render/sun.ts.
await page.goto(`${pathToFileURL(resolve(import.meta.dirname, 'bake-sky.html'))}?w=${width}&az=128&el=42`);
await page.waitForFunction(() => window.tiles, null, { timeout: 60000 });
const tiles = await page.evaluate(() => window.tiles);
const t0 = Date.now();
for (let i = 0; i < tiles; i++) await page.evaluate((k) => window.tile(k), i);
const png = await page.evaluate(() => window.png());
await browser.close();
const file = join(tmpdir(), 'sky.png');
await writeFile(file, Buffer.from(png.split(',')[1], 'base64'));
execFileSync('convert', [file, '-quality', '90', out]);
console.log(`sky ${width}px in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
