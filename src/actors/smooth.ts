import { BufferAttribute, type BufferGeometry, Vector3 } from 'three';

/**
 * Splits every triangle of a skinned mesh into four and lifts the new points onto the curve its normals describe
 * (Phong tessellation), so sleeves and trouser legs have round outlines up close.
 */
export function smooth(g: BufferGeometry): BufferGeometry {
  const read = (n: string, k: number) => { const a = g.getAttribute(n), out: number[] = []; for (let i = 0; i < a.count; i++) for (let j = 0; j < k; j++) out.push(a.getComponent(i, j)); return out; };
  const pos = read('position', 3), nor = read('normal', 3), uv = read('uv', 2), bone = read('skinIndex', 4), weight = read('skinWeight', 4), index: number[] = [], from = g.getIndex()!, made = new Map<number, number>();
  const at = (a: number[], i: number) => new Vector3(a[i * 3], a[i * 3 + 1], a[i * 3 + 2]), first = pos.length / 3;
  const middle = (a: number, b: number): number => {
    const key = Math.min(a, b) * first + Math.max(a, b), known = made.get(key); if (known !== undefined) return known;
    const i = pos.length / 3, pa = at(pos, a), pb = at(pos, b), na = at(nor, a), nb = at(nor, b), m = pa.clone().add(pb).multiplyScalar(0.5);
    const lift = na.clone().multiplyScalar(-m.clone().sub(pa).dot(na)).add(nb.clone().multiplyScalar(-m.clone().sub(pb).dot(nb))).multiplyScalar(0.5 * 0.7);
    if (lift.length() < pa.distanceTo(pb) * 0.3) m.add(lift);
    const n = na.add(nb).normalize(); pos.push(m.x, m.y, m.z); nor.push(n.x, n.y, n.z); uv.push((uv[a * 2] + uv[b * 2]) / 2, (uv[a * 2 + 1] + uv[b * 2 + 1]) / 2);
    const share = new Map<number, number>();
    for (const v of [a, b]) for (let k = 0; k < 4; k++) { const w = weight[v * 4 + k]; if (w > 0) share.set(bone[v * 4 + k], (share.get(bone[v * 4 + k]) ?? 0) + w); }
    const best = [...share].sort((p, q) => q[1] - p[1]).slice(0, 4), sum = best.reduce((s, [, w]) => s + w, 0) || 1;
    for (let k = 0; k < 4; k++) { bone.push(best[k]?.[0] ?? 0); weight.push((best[k]?.[1] ?? 0) / sum); }
    made.set(key, i); return i;
  };
  for (let i = 0; i < from.count; i += 3) {
    const a = from.getX(i), b = from.getX(i + 1), c = from.getX(i + 2), ab = middle(a, b), bc = middle(b, c), ca = middle(c, a);
    index.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
  }
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(bone), 4)); g.setAttribute('skinWeight', new BufferAttribute(new Float32Array(weight), 4)); g.setIndex(index);
  return g;
}
