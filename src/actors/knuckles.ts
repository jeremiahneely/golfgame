import { BufferAttribute, MathUtils, Vector3, type BufferGeometry } from 'three';
import type { GolferData } from './body';

const { smoothstep } = MathUtils;
/** How far behind the web of the fingers each knuckle lies, index finger first, in metres. */
const BACK = [0.018, 0.017, 0.017, 0.015], FINGERS = [2, 3, 4, 5];

/**
 * The source skeleton hinges the fingers at their webs, so a closed hand stays a flat paddle with folded tips.
 * This moves the first joints back to where the knuckles are. `bendPalm` then lets the skin follow.
 */
export function knuckles(bones: GolferData['bones']): GolferData['bones'] {
  const at = (n: string) => new Vector3(...(bones.find((b) => b[0] === n)!.slice(2, 5) as [number, number, number]));
  return bones.map((b) => {
    const m = /^finger([2-5])-1(\.[LR])$/.exec(b[0]); if (!m) return b;
    const p = at(b[0]), q = p.clone().add(at(`wrist${m[2]}`).sub(p).setLength(BACK[+m[1] - 2]));
    return [b[0], b[1], q.x, q.y, q.z, b[5], b[6], b[7]];
  });
}

/** Hands the front of the palm and the back of the knuckles over to the fingers, shared between neighbours across the webs. */
export function bendPalm(g: BufferGeometry, bones: GolferData['bones'], side: '.L' | '.R'): void {
  // The loaded data is kept for the next course, so it must not be written to.
  const { position } = g.attributes, skinIndex = g.attributes.skinIndex.clone() as BufferAttribute, skinWeight = new BufferAttribute(new Float32Array(position.count * 4), 4), old = g.attributes.skinWeight;
  for (let i = 0; i < position.count; i++) for (let k = 0; k < 4; k++) skinWeight.setComponent(i, k, old.getComponent(i, k));
  g.setAttribute('skinIndex', skinIndex); g.setAttribute('skinWeight', skinWeight);
  const index = (n: string) => bones.findIndex((b) => b[0] === n + side);
  const head = (n: string) => new Vector3(...(bones[index(n)].slice(2, 5) as [number, number, number]));
  const wrist = index('wrist'), root = head('wrist'), across = head('finger2-1').sub(head('finger5-1')).normalize();
  const rays = FINGERS.map((f) => { const from = head(`finger${f}-1`), run = head(`finger${f}-2`).sub(from); return { bone: index(`finger${f}-1`), from, along: from.clone().sub(root).normalize(), slope: run.dot(across) / run.length() }; });
  const p = new Vector3(), d = new Vector3();
  for (let i = 0; i < position.count; i++) {
    const held = new Map<number, number>();
    for (let k = 0; k < 4; k++) { const w = skinWeight.getComponent(i, k); if (w) held.set(skinIndex.getComponent(i, k), (held.get(skinIndex.getComponent(i, k)) ?? 0) + w); }
    const palm = held.get(wrist); if (!palm) continue;
    p.fromBufferAttribute(position, i); let total = 0, reach = 0;
    const near = rays.map((r) => {
      d.subVectors(p, r.from); const t = d.dot(r.along), off = d.dot(across) - Math.max(0, t) * r.slope, w = Math.exp(-((off / 0.0095) ** 2)) + 1e-9;
      total += w; reach += w * t; return w;
    });
    const share = palm * smoothstep(reach / total, -0.013, 0.015); if (share < 0.004) continue;
    held.set(wrist, palm - share);
    rays.forEach((r, k) => held.set(r.bone, (held.get(r.bone) ?? 0) + (share * near[k]) / total));
    const best = [...held].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = best.reduce((s, [, w]) => s + w, 0);
    for (let k = 0; k < 4; k++) { skinIndex.setComponent(i, k, best[k]?.[0] ?? 0); skinWeight.setComponent(i, k, best[k] ? best[k][1] / sum : 0); }
  }
}
