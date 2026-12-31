import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { packGround } from './src/course/packing';

/** Swaps each course's `<id>.b64.txt` in the build for a smaller `<id>.ground.b64.txt`. A new name, so that a page left open over an update never reads one for the other. */
function packCourses(): Plugin {
  let out = '';
  return {
    name: 'pack-courses', apply: 'build',
    configResolved: (c) => { out = join(c.root, c.build.outDir, 'assets'); },
    closeBundle() {
      for (const file of readdirSync(out)) {
        if (!file.endsWith('.json')) continue;
        const id = file.slice(0, -5), data = JSON.parse(readFileSync(join(out, file), 'utf8')) as { grid?: { nx: number; nz: number } };
        if (!data.grid) continue;
        const from = join(out, `${id}.b64.txt`), bin = Buffer.from(readFileSync(from, 'utf8'), 'base64'), own = new Uint8Array(bin).buffer;
        writeFileSync(join(out, `${id}.ground.b64.txt`), Buffer.from(packGround({ grid: data.grid }, own)).toString('base64'));
        rmSync(from);
      }
    },
  };
}

export default defineConfig({
  // Relative URLs, so the build runs from any folder or host.
  base: './',
  plugins: [packCourses()],
  build: { target: 'es2022', chunkSizeWarningLimit: 1500, assetsInlineLimit: 0 },
});
