/**
 * Grows the tree models with EZ-Tree (MIT, Daniel Greenheck) and packs them
 * into public/assets/trees.b64.txt + trees.json. Run: npm run assets:trees
 */
import { build } from 'esbuild';
import { mkdtemp, writeFile, copyFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = resolve(import.meta.dirname, '..');
const src = join(root, 'node_modules/@dgreenheck/ez-tree/src/lib');
const out = join(root, 'public/assets');

// EZ-Tree loads its textures through the DOM; the geometry does not need them.
const bundle = join(await mkdtemp(join(tmpdir(), 'trees-')), 'ez-tree.mjs');
await build({
  entryPoints: [join(src, 'index.js')], bundle: true, format: 'esm', outfile: bundle, platform: 'node',
  plugins: [{
    name: 'no-textures',
    setup(b) {
      b.onLoad({ filter: /lib[\\/]textures\.js$/ }, () => ({
        contents: 'export const getBarkTexture=()=>null;export const getLeafTexture=()=>null;', loader: 'js',
      }));
    },
  }],
  nodePaths: [join(root, 'node_modules')],
});
const { Tree, TreePreset } = await import(pathToFileURL(bundle).href);

const pine = (seed, o) => ({
  base: 'Pine Medium', kind: 'pine', height: o.height, seed,
  tweak(t) {
    t.branch.start[1] = o.start; t.branch.children[0] = o.branches; t.branch.length[1] = o.reach;
    t.branch.angle[1] = o.angle; t.branch.gnarliness[1] = 0.1;
    t.branch.sections[1] = 6; t.branch.segments[1] = 4;
    t.leaves.count = o.tufts; t.leaves.size = o.leaf; t.leaves.sizeVariance = 0.35; t.leaves.start = 0.12; t.leaves.angle = 44;
  },
});
const broadleaf = (seed, height, o = {}) => ({
  base: 'Oak Medium', kind: 'oak', height, seed,
  tweak(t) { t.leaves.size = o.size ?? 3.4; t.leaves.count = 13; t.branch.children[0] = o.limbs ?? 7; t.branch.start[1] = o.start ?? 0.42; },
});
// Heights here must match src/course/treeSpecs.ts.
const VARIANTS = [
  { id: 'pine-a', ...pine(11, { height: 14, start: 0.12, branches: 88, reach: 22, angle: 98, tufts: 17, leaf: 4 }) },
  { id: 'pine-b', ...pine(29, { height: 11, start: 0.1, branches: 80, reach: 24, angle: 104, tufts: 17, leaf: 4.4 }) },
  { id: 'elm-a', ...broadleaf(35729, 13) },
  { id: 'elm-b', ...broadleaf(812, 11, { size: 3.7 }) },
  { id: 'cottonwood', ...broadleaf(4410, 15, { limbs: 8, start: 0.34, size: 3.8 }) },
];

const chunks = []; let offset = 0; const meta = [];
function push(typed) {
  const buf = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength);
  const pad = (4 - (buf.length % 4)) % 4;
  const at = offset;
  chunks.push(buf, Buffer.alloc(pad)); offset += buf.length + pad;
  return { offset: at, length: typed.length };
}

for (const v of VARIANTS) {
  const tree = new Tree();
  tree.options.copy(TreePreset[v.base]);
  tree.options.seed = v.seed;
  v.tweak(tree.options);
  tree.generate();
  const parts = {};
  tree.leavesMesh.geometry.computeBoundingBox(); tree.branchesMesh.geometry.computeBoundingBox();
  const scale = v.height / tree.leavesMesh.geometry.boundingBox.max.y;
  const lp = tree.leavesMesh.geometry.attributes.position;
  const radii = [], heights = [];
  for (let i = 0; i < lp.count; i++) { radii.push(Math.hypot(lp.getX(i), lp.getZ(i)) * scale); heights.push(lp.getY(i) * scale); }
  radii.sort((a, b) => a - b); heights.sort((a, b) => a - b);
  const canopyR = radii[(radii.length * 0.9) | 0], bottom = heights[(heights.length * 0.04) | 0];
  const midY = (bottom + v.height) / 2, halfY = (v.height - bottom) / 2;

  for (const [name, mesh] of [['bark', tree.branchesMesh], ['leaves', tree.leavesMesh]]) {
    const g = mesh.geometry, p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
    const pos = new Int16Array(p.count * 3), nor = new Int8Array(p.count * 3), uv = new Float32Array(p.count * 2), ao = new Uint8Array(p.count);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) * scale, y = p.getY(i) * scale, z = p.getZ(i) * scale;
      pos.set([x, y, z].map((c) => Math.max(-32767, Math.min(32767, Math.round(c * 1000)))), i * 3);
      let nx = n.getX(i), ny = n.getY(i), nz = n.getZ(i);
      // How far out in the crown this vertex sits: 0 at the core, 1 at the skin.
      const depth = Math.min(1, Math.hypot(x / canopyR, (y - midY) / halfY, z / canopyR));
      if (name === 'leaves') {
        // Shade each clump as part of a rounded crown, not as flat cards.
        let cx = x / canopyR, cy = ((y - midY) / halfY) * 0.8 + 0.35, cz = z / canopyR;
        const l = Math.hypot(cx, cy, cz) || 1;
        nx = nx * 0.3 + cx / l; ny = Math.abs(ny) * 0.3 + cy / l; nz = nz * 0.3 + cz / l;
      }
      const l = Math.hypot(nx, ny, nz) || 1;
      nor.set([nx / l, ny / l, nz / l].map((c) => Math.round(c * 127)), i * 3);
      uv.set([u.getX(i), u.getY(i)], i * 2);
      ao[i] = Math.round(255 * (name === 'leaves' ? 0.38 + 0.62 * depth ** 1.5 : y > bottom ? 0.55 : 0.95));
    }
    const count = p.count;
    parts[name] = {
      count, position: push(pos), normal: push(nor), uv: push(uv), ao: push(ao),
      index: push(count > 65535 ? new Uint32Array(g.index.array) : new Uint16Array(g.index.array)), wide: count > 65535,
    };
  }
  meta.push({ id: v.id, kind: v.kind, height: v.height, ...parts });
  console.log(v.id, 'tris', (parts.bark.index.length + parts.leaves.index.length) / 3,
    `trunk ${(tree.options.branch.radius[0] * scale).toFixed(2)} canopy from ${bottom.toFixed(1)} radius ${canopyR.toFixed(1)}`);
}
await writeFile(join(out, 'trees.b64.txt'), Buffer.concat(chunks).toString('base64'));
await writeFile(join(out, 'trees.json'), JSON.stringify(meta));

const assets = join(src, 'assets');
const convert = (from, to, ...args) => execFileSync('convert', [from, ...args, join(out, to)]);
convert(join(assets, 'leaves/pine_color.png'), 'leaf-pine.webp', '-quality', '88', '-define', 'webp:alpha-quality=95');
convert(join(assets, 'leaves/oak_color.png'), 'leaf-oak.webp', '-quality', '88', '-define', 'webp:alpha-quality=95');
for (const t of ['pine', 'oak']) for (const k of ['color', 'normal']) {
  convert(join(assets, `bark/${t}_${k}_1k.jpg`), `bark-${t}-${k}.webp`, '-resize', '512x512', '-quality', '82');
}
await copyFile(join(src, '../../LICENSE'), join(out, 'ez-tree-LICENSE.txt'));
