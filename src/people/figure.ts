import { BufferAttribute, BufferGeometry, CylinderGeometry, Vector3, type Color, type Mesh, type Object3D } from 'three';
import { knuckles } from '../actors/knuckles';
import { shapes, type Body, type GolferAssets } from '../actors/body';
import { buildClub, clubSpec } from '../actors/clubs';
import { hatShape, tailShape } from '../actors/wardrobe';
import { STROKES } from './acts';
import type { Look } from './look';
import { BONES } from './poses';

/** What each piece of a far golfer is, for its colour. */
export const PART = { skin: 0, shirt: 1, trousers: 2, shoes: 3, collar: 4, cap: 5, hair: 6, glove: 7, bucket: 8, straw: 9, tail: 10, steel: 11, black: 12 } as const;
type Piece = keyof typeof PART;
/** Width in metres of the cubes whose points are merged into one. */
const CELL: Partial<Record<Piece, number>> = { skin: 0.027, shirt: 0.038, trousers: 0.042, shoes: 0.036, collar: 0.034, cap: 0.034, hair: 0.04, glove: 0.032, steel: 0.014, black: 0.02 };

/** A stand-in with a tenth of a golfer's triangles, made from the same shapes so that nothing jumps when one takes over from the other. */
/** `rough` makes it plainer still, for a crowd: a multiple of the usual cube, and nobody carries a club. */
export function lowFigure(assets: GolferAssets, body: Body, rough = 1): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], rig: number[] = [], index: number[] = [], names = knuckles(assets.data.bones).map((b) => b[0]);
  const keep = names.map((n) => { const i = BONES.indexOf(n); if (i >= 0) return i; const side = n.slice(-2); return n.startsWith('finger') ? BONES.indexOf(`wrist${side}`) : BONES.indexOf('head'); });
  const A = new Vector3(), B = new Vector3(), C = new Vector3(), D = new Vector3();
  const add = (g: BufferGeometry, piece: Piece, bone: number | null, cell = (CELL[piece] ?? (rough > 1 ? 0.045 : 0)) * rough) => {
    const p = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, idx = g.index ? g.index.array : Array.from({ length: p.count }, (_, i) => i), into = new Map<string | number, number>(), at = new Int32Array(p.count).fill(-1), base = pos.length / 3, seen = new Set<string>();
    const sums: { p: Vector3; n: Vector3; k: number; w: Map<number, number> }[] = [];
    const merge = (i: number): number => {
      if (at[i] >= 0) return at[i];
      // A coarse figure still needs a head that looks like one.
      const v = D.fromBufferAttribute(p, i), size = rough > 1 && v.y > 1.52 ? Math.min(cell, 0.085) : cell, key = cell ? `${Math.round(v.x / size)},${Math.round(v.y / size)},${Math.round(v.z / size)},${piece === 'trousers' && v.y < 0.86 ? Math.sign(v.x) : 0}` : i;
      let j = into.get(key); if (j === undefined) { j = sums.length; into.set(key, j); sums.push({ p: new Vector3(), n: new Vector3(), k: 0, w: new Map() }); }
      const s = sums[j]; s.p.add(v); s.k++; at[i] = j;
      if (bone === null) for (let c = 0; c < 4; c++) { const w = sw.getComponent(i, c); if (w) { const b = keep[si.getComponent(i, c)]; s.w.set(b, (s.w.get(b) ?? 0) + w); } }
      return j;
    };
    for (let i = 0; i < idx.length; i += 3) {
      A.fromBufferAttribute(p, idx[i]); const n = B.fromBufferAttribute(p, idx[i + 1]).sub(A).cross(C.fromBufferAttribute(p, idx[i + 2]).sub(A)), size = n.length() || 1e-9;
      // The mouth, nostrils and eye sockets would only show as holes.
      if (piece === 'skin' && A.y > 1.6 && (n.x * A.x + n.y * (A.y - 1.7) * 0.6 + n.z * (A.z - 0.05)) / size < 0.012) continue;
      // The collar is drawn from both sides, so its triangles do not say which way is out.
      if (piece === 'collar' && n.x * A.x + n.z * (A.z - 0.02) + n.y * 0.03 < 0) n.negate();
      const [a, b, c] = [merge(idx[i]), merge(idx[i + 1]), merge(idx[i + 2])]; for (const j of [a, b, c]) sums[j].n.add(n);
      if (a === b || b === c || a === c) continue; const key = [a, b, c].sort((x, y) => x - y).join(); if (seen.has(key)) continue; seen.add(key); index.push(base + a, base + b, base + c);
    }
    for (const s of sums) {
      s.p.divideScalar(s.k); s.n.normalize(); pos.push(s.p.x, s.p.y, s.p.z); nor.push(s.n.x, s.n.y, s.n.z);
      const top = [...s.w].sort((a, b) => b[1] - a[1]), a = top[0] ?? [bone ?? 0, 1], b = top[1] ?? [a[0], 0]; rig.push(a[0], b[0], Math.round((a[1] / (a[1] + b[1])) * 255), rough > 1 && piece === 'glove' ? PART.skin : PART[piece]);
    }
  };
  for (const { name, geometry } of shapes(assets, { ...assets.data, bones: knuckles(assets.data.bones) }, body.rest)) if (name in PART && !(rough > 1 && name === 'collar')) add(geometry, name as Piece, null);
  const head = BONES.indexOf('head'); for (const hat of ['bucket', 'straw'] as const) add(hatShape({ hat } as Look, 14)!, hat, head); add(tailShape(8, 8), 'tail', head);
  if (rough === 1) Object.values(STROKES).filter((s) => !s.short).forEach((s, i) => {
    const spec = clubSpec(s.id, s.loft), club = buildClub(spec, true), L = spec.length, rod = (r: number, top: number, end: number) => { const g = new CylinderGeometry(r, r * 0.8, top - end, 4, 1, true); g.translate(0, (top + end) / 2, 0); return g; }; club.updateMatrixWorld(true);
    add(rod(0.013, 0, -0.27), 'black', BONES.length + i, 0); add(rod(0.0065, -0.27, -L + 0.03), 'steel', BONES.length + i, 0);
    // Only the head needs its real shape.
    club.traverse((o: Object3D) => {
      const m = o as Mesh; if (!m.isMesh) return; const c = (m.material as { color?: Color }).color, g = m.geometry.clone().applyMatrix4(m.matrixWorld), p = g.attributes.position, all = g.index ? [...g.index.array] : Array.from({ length: p.count }, (_, k) => k), low: number[] = [];
      for (let k = 0; k < all.length; k += 3) if ([0, 1, 2].every((n) => p.getY(all[k + n]) < -L + 0.09)) low.push(all[k], all[k + 1], all[k + 2]);
      if (low.length) { g.setIndex(low); add(g, c && c.r + c.g + c.b > 0.6 ? 'steel' : 'black', BONES.length + i); } g.dispose();
    });
  });
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); g.setAttribute('aRig', new BufferAttribute(new Uint8Array(rig), 4)); g.setIndex(index); return g;
}
