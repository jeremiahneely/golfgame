/**
 * Grows tree skeletons with EZ-Tree (MIT, Daniel Greenheck) for tools/bake-foliage.py,
 * which hangs photographed leaves on them. Run: npm run assets:trees
 * A third argument names the set to grow: high-desert (the default), georgia, longleaf or cottonwood.
 */
import { build } from 'esbuild';
import { mkdtemp, writeFile, copyFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { COTTONWOODS, grow } from './cottonwoods.mjs';

const root = resolve(import.meta.dirname, '..');
const src = join(root, 'node_modules/@dgreenheck/ez-tree/src/lib');
const out = join(root, 'public/assets'), raw = process.argv[2], set = process.argv[3] ?? 'high-desert';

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
const loblolly = (seed, height, o) => ({
  base: 'Oak Medium', kind: 'loblolly', height, seed,
  // A straight, bare trunk under a short crown of upswept limbs.
  tweak(t) {
    Object.assign(t.branch.length, { 0: 62, 1: o.limb, 2: o.limb * 0.62, 3: 4.5 }); Object.assign(t.branch.radius, { 0: 1.05, 1: 0.42, 2: 0.55, 3: 0.8 });
    Object.assign(t.branch.gnarliness, { 0: 0.012, 1: 0.14, 2: 0.16, 3: 0.1 }); Object.assign(t.branch.sections, { 0: 12, 1: 5, 2: 3, 3: 1 });
    Object.assign(t.branch.angle, { 1: o.angle, 2: 48, 3: 40 }); Object.assign(t.branch.children, { 0: o.limbs, 1: 3, 2: 2 }); t.branch.start[1] = o.bare; t.branch.start[2] = 0.35;
    t.branch.taper[0] = 0.8; t.branch.twist[0] = 0; t.leaves.count = 7; t.leaves.size = 3;
  },
});
// Longleaf pine: a pole with an open, flat-topped crown of a few crooked limbs, each ending in great round tufts of needles.
const longleaf = (seed, height, o) => ({
  base: 'Oak Medium', kind: 'longleaf', height, seed,
  tweak(t) {
    Object.assign(t.branch.length, { 0: 62, 1: o.limb, 2: o.limb * 0.5, 3: 3.4 }); Object.assign(t.branch.radius, { 0: 0.98, 1: 0.46, 2: 0.6, 3: 0.85 });
    Object.assign(t.branch.gnarliness, { 0: 0.02, 1: 0.24, 2: 0.22, 3: 0.12 }); Object.assign(t.branch.sections, { 0: 12, 1: 6, 2: 3, 3: 1 });
    Object.assign(t.branch.angle, { 1: o.angle, 2: 42, 3: 36 }); Object.assign(t.branch.children, { 0: o.limbs, 1: 3, 2: 2 }); t.branch.start[1] = o.bare; t.branch.start[2] = 0.5;
    t.branch.taper[0] = 0.72; t.branch.twist[0] = 0; t.leaves.count = 4; t.leaves.size = 2.6;
  },
});
const shrub = (id, seed, height) => ({
  id, base: 'Bush 1', kind: 'azalea', height, seed, tweak(t) { t.leaves.count = 4; t.branch.levels = 2; },
});
const SETS = { 'high-desert': [
  { id: 'pine-a', ...pine(11, { height: 14, start: 0.12, branches: 88, reach: 22, angle: 98, tufts: 17, leaf: 4 }) },
  { id: 'pine-b', ...pine(29, { height: 11, start: 0.1, branches: 80, reach: 24, angle: 104, tufts: 17, leaf: 4.4 }) },
  { id: 'elm-a', ...broadleaf(35729, 13) },
  { id: 'elm-b', ...broadleaf(812, 11, { size: 3.7 }) },
  { id: 'cottonwood', ...broadleaf(4410, 15, { limbs: 8, start: 0.34, size: 3.8 }) },
], georgia: [
  { id: 'loblolly-a', ...loblolly(71, 30, { bare: 0.56, limbs: 19, limb: 7.6, angle: 66 }) },
  { id: 'loblolly-b', ...loblolly(208, 27, { bare: 0.47, limbs: 22, limb: 8.4, angle: 72 }) },
  { id: 'loblolly-c', ...loblolly(913, 20, { bare: 0.3, limbs: 25, limb: 10, angle: 70 }) },
  { id: 'magnolia', ...broadleaf(5521, 14, { limbs: 12, start: 0.1, size: 3.4 }), kind: 'magnolia' },
  { id: 'hardwood-a', ...broadleaf(35729, 21, { start: 0.3 }) },
  { id: 'hardwood-b', ...broadleaf(812, 17, { limbs: 8, start: 0.26, size: 3.7 }) },
  { id: 'live-oak', base: 'Oak Large', kind: 'oak', height: 15, seed: 40331, tweak(t) {
    Object.assign(t.branch.length, { 0: 18, 1: 27, 2: 14 }); t.branch.angle[1] = 68; t.branch.start[1] = 0.32; t.branch.children[0] = 9; t.branch.gnarliness[1] = 0.12;
  } },
  { ...shrub('dogwood', 77, 6), base: 'Ash Medium', kind: 'azalea', tweak(t) { t.leaves.count = 9; t.branch.start[1] = 0.25; } },
  shrub('azalea-pink', 5, 2), shrub('azalea-magenta', 6, 2), shrub('azalea-white', 9, 2),
], longleaf: [
  { id: 'longleaf-a', ...longleaf(1907, 26, { bare: 0.6, limbs: 15, limb: 8.6, angle: 72 }) },
  { id: 'longleaf-b', ...longleaf(1935, 22, { bare: 0.52, limbs: 16, limb: 8.2, angle: 76 }) },
  { id: 'longleaf-c', ...longleaf(1999, 14, { bare: 0.34, limbs: 17, limb: 8.6, angle: 66 }) },
], cottonwood: COTTONWOODS.map((v) => ({ ...v, kind: 'cottonwood' })) };
const VARIANTS = SETS[set];

const chunks = []; let offset = 0; const meta = [];
function push(typed) {
  const buf = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength);
  const pad = (4 - (buf.length % 4)) % 4;
  const at = offset;
  chunks.push(buf, Buffer.alloc(pad)); offset += buf.length + pad;
  return { offset: at, length: typed.length };
}

for (const v of VARIANTS) {
  let tree;
  if (v.grow) tree = grow(v.grow);
  else {
    tree = new Tree();
    tree.options.copy(TreePreset[v.base]);
    tree.options.seed = v.seed;
    v.tweak(tree.options);
    tree.generate();
  }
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
await writeFile(join(raw, 'trees.bin'), Buffer.concat(chunks));
await writeFile(join(raw, 'trees.json'), JSON.stringify(meta));

const assets = join(src, 'assets');
const convert = (from, to, ...args) => execFileSync('convert', [from, ...args, join(out, to)]);
for (const t of ['pine', 'oak']) for (const k of ['color', 'normal']) {
  convert(join(assets, `bark/${t}_${k}_1k.jpg`), `bark-${t}-${k}.webp`, '-resize', '512x512', '-quality', '82');
}
await copyFile(join(src, '../../LICENSE'), join(out, 'ez-tree-LICENSE.txt'));
