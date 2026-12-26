import { BufferAttribute, Vector3, type BufferGeometry } from 'three';
import type { Look } from '../people/look';

/**
 * Gives a golfer a figure and a face of their own by moving the points of the standing body. The figure is the same as `BUILD`
 * in wardrobe.ts draws for people seen in passing; done here instead, the shadows and the hair know about it too.
 */
const step = (a: number, b: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, hill = (x: number, at: number, wide: number): number => Math.exp(-(((x - at) / wide) ** 2));

const SHOULDER = [0.215, 1.492, 0.023], UPPER = [0.652, -0.758, -0.004], ELBOW = [0.389, 1.29, 0.022], FORE = [0.505, -0.487, 0.713];
function figure(p: Vector3, l: Look): void {
  const b = l.belly, w = l.woman ? 1 : 0, k = l.broad ?? 0, trunk = step(0.27, 0.19, Math.abs(p.x)), front = step(-0.03, 0.12, p.z), gut = hill(p.y, 1.13, 0.115) * trunk * b;
  p.z += gut * (0.115 * front - 0.012 * (1 - front)); p.x *= 1 + gut * 0.17;
  const waist = hill(p.y, 1.17, 0.07) * trunk, hips = hill(p.y, 0.95, 0.09) * trunk, bust = hill(p.y, 1.315, 0.055) * hill(Math.abs(p.x), 0.075, 0.055) * front;
  p.x *= 1 + w * (0.13 * hips - 0.17 * waist - 0.06 * step(1.2, 1.3, p.y) * trunk) + k * (0.09 * waist + 0.05 * hips); p.z += w * (0.044 * bust - 0.012 * waist * front) + k * 0.022 * hill(p.y, 1.36, 0.1) * trunk * (front * 2 - 1);
  const s = Math.abs(p.x), side = Math.sign(p.x), out = step(0.08, 0.2, s) * (1 - step(0.24, 0.4, s)); p.x -= side * (w * 0.05 - k * 0.022) * out;
  // The upper arm and the forearm each thicken about their own bone, and share the elbow between them.
  const thick = (w * 0.26 - k * 0.2) * step(0.235, 0.3, s) * (1 - step(0.47, 0.53, s)); if (thick) {
    const x = Math.abs(p.x), low = step(0.34, 0.44, s), from = (a: readonly number[], d: readonly number[]) => { const o = [x - a[0], p.y - a[1], p.z - a[2]], on = o[0] * d[0] + o[1] * d[1] + o[2] * d[2]; return o.map((v, i) => v - on * d[i]); }, u = from(SHOULDER, UPPER), v = from(ELBOW, FORE), off = u.map((q, i) => (q + (v[i] - q) * low) * thick);
    p.x -= off[0] * side; p.y -= off[1]; p.z -= off[2];
  }
  // A thicker neck, and the collar that goes round it.
  { const neck = (k * 0.11 + b * 0.03) * step(1.5, 1.545, p.y) * (1 - step(1.575, 1.615, p.y)) * (1 - step(0.075, 0.14, s)); p.x *= 1 + neck; p.z = 0.01 + (p.z - 0.01) * (1 + neck); }
}
function face(p: Vector3, l: Look): void {
  const w = l.woman ? 1 : 0, { jaw = 0, chin = 0, cheeks = 0, nose = 0, bridge = 0, lips = 0 } = l.face ?? {}, fx = p.x * 1000, y = p.y * 1000, z = p.z * 1000, a = Math.abs(fx), on = step(60, 95, z), low = step(1702, 1648, y) * step(1604, 1622, y);
  if (y > 1600 && y < 1780 && z > 20) {
    p.x *= 1 - w * on * low * 0.2 + 0.09 * jaw * step(30, 80, z) * low; p.y += w * on * 0.009 * step(1660, 1630, y) * step(1600, 1622, y) * step(55, 20, a) - 0.007 * chin * on * step(1662, 1628, y) * step(1600, 1618, y) * step(60, 20, a);
    p.z += 0.004 * chin * hill(y, 1634, 16) * hill(a, 0, 22) * on;
    const full = hill(a, 47, 20) * hill(y, 1684, 24) * step(50, 90, z) * (cheeks + 0.7 * Math.max(0, l.belly - 0.2) + 0.25 * w); p.x += Math.sign(p.x) * 0.0055 * full; p.z += 0.0035 * full;
    const tip = hill(y, 1702, 15) * hill(a, 0, 17) * step(135, 160, z); p.z += on * tip * (-0.007 * w + 0.0035 * bridge); p.x *= 1 + on * tip * (0.24 * nose - 0.24 * w);
    const ridge = hill(y, 1724, 13) * hill(a, 0, 9) * step(135, 155, z); p.z += on * ridge * 0.004 * bridge;
    const mouth = hill(y, 1669, 8) * hill(a, 0, 20) * step(120, 145, z); p.z += mouth * (0.0022 * w + 0.0032 * lips); p.y += (y > 1669 ? 1 : -1) * mouth * 0.0012 * Math.max(0, lips);
  }
  if (y > 1500 && y < 1660) p.x *= 1 - w * 0.1 * step(1520, 1560, y) * step(1650, 1615, y);
}
/** Under a hat that sits close, the top of the head draws in, so that it cannot come through. */
function under(p: Vector3): void { const k = 0.2 * step(1.758, 1.785, p.y); p.x *= 1 - k; p.z += (0.05 - p.z) * k; }

const BARE = new WeakMap<BufferGeometry, BufferGeometry>();
/**
 * The shirt runs down to the wrists, and below a short sleeve it stands for the arm. Cloth stands off the arm and has a cuff,
 * so for bare arms that part is drawn in to the skin and evened out.
 */
function bared(g: BufferGeometry): BufferGeometry {
  const was = BARE.get(g); if (was) return was;
  const from = g.attributes.position, pos = new Float32Array(from.array), nor = new Float32Array(from.count * 3), p = new Vector3(), n = new Vector3(), index = g.index!.array, at = (i: number, to = new Vector3()) => to.fromArray(pos, i * 3);
  const past = (i: number): number => (Math.abs(from.getX(i)) - 0.215) * 0.65 + (1.492 - from.getY(i)) * 0.76, places = new Map<string, number>(), arm: number[] = [];
  const spot = Array.from({ length: from.count }, (_, i) => { const k = at(i, p).multiplyScalar(5000).round().toArray().join(); if (!places.has(k)) { places.set(k, i); if (Math.abs(from.getX(i)) > 0.26 && past(i) > 0.162) arm.push(i); } return places.get(k)!; });
  const line = (i: number, off: Vector3): number => {
    at(i, p); const side = Math.sign(p.x), one = (a: readonly number[], d: readonly number[], to: Vector3) => { to.set(p.x - a[0] * side, p.y - a[1], p.z - a[2]); const on = to.x * d[0] * side + to.y * d[1] + to.z * d[2]; to.x -= d[0] * side * on; to.y -= d[1] * on; to.z -= d[2] * on; return on; };
    const low = one(ELBOW, FORE, off), k = step(-0.05, 0.05, low), l = off.clone(), up = one(SHOULDER, UPPER, off); off.lerp(l, k); return up;
  };
  const off = new Vector3(); for (const i of arm) { line(i, off); const r = off.length(), k = step(0.166, 0.186, past(i)), end = step(0.44, 0.47, past(i)); at(i, p).addScaledVector(off, -k * (0.0085 - 0.0035 * end) / r).toArray(pos, i * 3); }
  const beside = new Map<number, Set<number>>(); for (let i = 0; i < index.length; i += 3) for (let k = 0; k < 3; k++) { const a = spot[index[i + k]], b = spot[index[i + ((k + 1) % 3)]]; if (a !== b) for (const [u, v] of [[a, b], [b, a]]) { if (!beside.has(u)) beside.set(u, new Set()); beside.get(u)!.add(v); } }
  // Two steps in and one out evens the arm without thinning it.
  for (let turn = 0; turn < 24; turn++) { const next = arm.map((i) => { const by = beside.get(i)!, mean = new Vector3(); for (const j of by) mean.add(at(j, p)); return at(i).lerp(mean.divideScalar(by.size), (turn % 2 ? -0.42 : 0.44) * step(0.172, 0.19, past(i)) * (by.size > 4 ? 1 : 0)); }); arm.forEach((i, k) => next[k].toArray(pos, i * 3)); }
  const facing = new Map<number, Vector3>(arm.map((i) => [i, new Vector3()])), u = new Vector3(), v = new Vector3();
  for (let i = 0; i < index.length; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => spot[index[i + k]]); if (!facing.has(a) && !facing.has(b) && !facing.has(c)) continue; at(a, p); n.crossVectors(at(b, u).sub(p), at(c, v).sub(p)); for (const j of [a, b, c]) facing.get(j)?.add(n); }
  spot.forEach((j, i) => { for (let c = 0; c < 3; c++) pos[i * 3 + c] = pos[j * 3 + c]; n.fromBufferAttribute(g.attributes.normal, i); const f = facing.get(j); if (f) n.lerp(f.normalize(), step(0.166, 0.176, past(j))).normalize(); n.toArray(nor, i * 3); });
  const out = new (g.constructor as new () => BufferGeometry)(); for (const [k, a] of Object.entries(g.attributes)) out.setAttribute(k, a); out.setAttribute('position', new BufferAttribute(pos, 3)); out.setAttribute('normal', new BufferAttribute(nor, 3)); out.setIndex(g.index); out.morphAttributes = g.morphAttributes; out.morphTargetsRelative = g.morphTargetsRelative; BARE.set(g, out); return out;
}

/** The same mesh on this golfer. Only places and directions are its own; everything else is shared with the rest. */
export function fitted(g: BufferGeometry, name: string, l: Look): BufferGeometry {
  const head = name === 'skin' || name === 'lashes' || name === 'brows'; if (!['shirt', 'trousers', 'collar', 'skin'].includes(name)) return g;
  if (name === 'shirt' && l.sleeve === null) g = bared(g);
  const move = (p: Vector3) => { if (name !== 'skin' || p.y < 1.62) figure(p, l); if (head) { face(p, l); if (['bucket', 'straw', 'backward'].includes(l.hat)) under(p); } };
  const at = g.attributes.position, nor = g.attributes.normal, pos = new Float32Array(at.count * 3), dir = new Float32Array(at.count * 3), p = new Vector3(), n = new Vector3(), s = new Vector3(), t = new Vector3(), q = new Vector3(), e = 0.002;
  for (let i = 0; i < at.count; i++) {
    n.fromBufferAttribute(nor, i).normalize(); s.set(-n.z, 0, n.x); if (s.lengthSq() < 0.01) s.set(1, 0, 0); s.addScaledVector(n, -s.dot(n)).normalize(); t.crossVectors(n, s);
    // How two short steps along the cloth come out tells which way it now faces.
    const u = q.fromBufferAttribute(at, i).addScaledVector(s, e).clone(), v = q.fromBufferAttribute(at, i).addScaledVector(t, e).clone(); p.fromBufferAttribute(at, i); move(p); move(u); move(v);
    u.sub(p); v.sub(p); n.crossVectors(u, v).normalize(); p.toArray(pos, i * 3); n.toArray(dir, i * 3);
  }
  const out = new (g.constructor as new () => BufferGeometry)(); for (const [k, a] of Object.entries(g.attributes)) out.setAttribute(k, a); out.setAttribute('position', new BufferAttribute(pos, 3)); out.setAttribute('normal', new BufferAttribute(dir, 3)); out.setIndex(name === 'skin' ? shown(g) : g.index);
  out.morphAttributes = g.morphAttributes; out.morphTargetsRelative = g.morphTargetsRelative; return out;
}
const SHOWN = new WeakMap<BufferGeometry, BufferAttribute>();
/** The skin without the arms inside the sleeves, which come through the cloth of somebody broad. */
function shown(g: BufferGeometry): BufferAttribute {
  let made = SHOWN.get(g); if (made) return made; const p = g.attributes.position, from = g.index!.array, index: number[] = [], inside = (i: number) => { const x = Math.abs(p.getX(i)); return x > 0.13 && x < 0.47 && p.getY(i) > 1.18 && p.getY(i) < 1.56; };
  for (let i = 0; i < from.length; i += 3) if (![0, 1, 2].every((k) => inside(from[i + k]))) index.push(from[i], from[i + 1], from[i + 2]);
  SHOWN.set(g, made = new BufferAttribute(new Uint16Array(index), 1)); return made;
}
/** The same mesh turned to face backward on the head, and tipped back off the forehead. */
export function reversed(g: BufferGeometry): BufferGeometry {
  const out = g.clone(), p = out.attributes.position, n = out.attributes.normal; for (let i = 0; i < p.count; i++) { p.setXYZ(i, -p.getX(i) * 1.04, 1.756 + (p.getY(i) - 1.75) * 1.05 + 0.16 * (0.057 - p.getZ(i)), 0.057 - (p.getZ(i) - 0.057) * 1.04); n.setXYZ(i, -n.getX(i), n.getY(i), -n.getZ(i)); } return out;
}
