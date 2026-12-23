/**
 * Old plains cottonwoods: heavy dark stems that fork, lean and arch. Where they crowd they stand close to thirty metres tall,
 * bare to well above a drive, and in the open they spread as wide as they are high. EZ-Tree grows one straight trunk, so these skeletons are drawn here.
 * Each leans toward +x. `grow` returns what bake-trees.mjs reads from an EZ-Tree.
 */
import { BufferAttribute, BufferGeometry, Vector3 } from 'three';

const UP = new Vector3(0, 1, 0), rad = (d) => (d * Math.PI) / 180;
function dice(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** A direction `tilt` degrees off straight up, toward `turn` degrees round from +x. */
const toward = (tilt, turn) => new Vector3(Math.sin(rad(tilt)) * Math.cos(rad(turn)), Math.cos(rad(tilt)), Math.sin(rad(tilt)) * Math.sin(rad(turn)));

export function grow({ seed, stems }) {
  const random = dice(seed), pos = [], nor = [], uv = [], index = [], cards = [], some = (a, b) => a + (b - a) * random();
  /** A tapering tube along a path. The bark repeats every 90 cm round and along it. */
  function tube(path, r0, r1, sides, flare = 0, cap = false) {
    const first = pos.length / 3, round = Math.max(1, Math.round((r0 * 6.28) / 0.9)); let v = 0, side = new Vector3(1, 0, 0);
    path.forEach((p, i) => {
      const f = i / (path.length - 1), along = path[Math.min(path.length - 1, i + 1)].clone().sub(path[Math.max(0, i - 1)]).normalize(); if (i) v += p.distanceTo(path[i - 1]) / 0.9;
      side = side.clone().addScaledVector(along, -side.dot(along)).normalize(); const other = new Vector3().crossVectors(along, side), r = r0 + (r1 - r0) * f ** 0.85 + flare * Math.max(0, 1 - p.y / 1.3) ** 2, r2 = cap && i === path.length - 1 ? 0.02 : r;
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * 2 * Math.PI, n = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(other, Math.sin(a)), q = p.clone().addScaledVector(n, r2 * (1 + 0.09 * Math.sin(a * 3 + seed) * (sides > 6 ? 1 : 0)));
        pos.push(q.x, q.y, q.z); nor.push(n.x, n.y, n.z); uv.push((k / sides) * round, v);
        if (i && k) { const c = first + i * (sides + 1) + k, d = c - sides - 1; index.push(d - 1, c, d, d - 1, c - 1, c); }
      }
    });
  }
  /** Walks a stem out from `at`. `rise` turns it up toward the light, `wander` makes it crooked. */
  function walk(at, dir, length, step, rise, wander) {
    const path = [at.clone()], d = dir.clone(), n = Math.max(2, Math.round(length / step));
    for (let i = 0; i < n; i++) { d.add(new Vector3(some(-1, 1), some(-0.5, 0.5), some(-1, 1)).multiplyScalar(wander)).addScaledVector(UP, rise).normalize(); path.push(path[i].clone().addScaledVector(d, length / n)); }
    return path;
  }
  const leaf = (p, size) => { const a = new Vector3(some(-1, 1), some(-0.6, 0.6), some(-1, 1)).normalize().multiplyScalar(size), b = new Vector3(some(-1, 1), some(-1, 1), some(-1, 1)).cross(a).normalize().multiplyScalar(size); cards.push([p.clone().sub(a).sub(b), p.clone().add(a).sub(b), p.clone().add(a).add(b), p.clone().sub(a).add(b)]); };
  function limb(at, dir, length, r) {
    const path = walk(at, dir, length, 1.1, 0.1, 0.17); tube(path, r, r * 0.3, 5);
    for (let k = 0, turn = some(0, 360); k < Math.round(length * 1.15) + 2; k++, turn += 137.5) {
      const f = some(0.35, 1), i = Math.min(path.length - 1, Math.floor(f * (path.length - 1))), d = path[i].clone().sub(path[Math.max(0, i - 1)]).normalize();
      if (!d.lengthSq()) d.copy(dir);
      d.add(toward(80, turn).multiplyScalar(0.85)).normalize();
      const twig = walk(path[i], d, some(1.1, 2.3), 0.8, 0.04, 0.2); tube(twig, r * 0.28 + 0.012, 0.012, 3);
      for (const p of twig.slice(1)) leaf(p, some(0.3, 0.75));
    }
    leaf(path[path.length - 1], 0.6);
  }
  /** `bare` is the part of a stem without limbs, and `hang` lets the lowest limbs droop by so many degrees. */
  function stem({ at = [0, 0, 0], tilt, turn, length, radius, bare = 0.45, rise = 0.02, sides = 10, flare = 0, hang = 0, forks }) {
    const path = walk(new Vector3(...at), toward(tilt, turn), length, 1.15, rise, 0.095), end = forks ? radius * 0.8 : 0.07;
    const tip = path[path.length - 1], last = tip.clone().sub(path[path.length - 2]).normalize();
    // A stem that forks is closed with a blunt end, hidden among the forks.
    tube(forks ? [...path, tip.clone().addScaledVector(last, radius * 0.5)] : path, radius, end, sides, flare, !!forks);
    if (forks) {
      // The forks start inside the end of the stem, so that no gap opens between them.
      for (const f of forks) { stem({ ...f, at: tip.clone().addScaledVector(last, -radius * 1.5).toArray(), radius: f.radius ?? radius * 0.68, sides: 8 }); }
      return;
    }
    let turnBy = some(0, 360);
    for (let i = Math.ceil(bare * (path.length - 1)); i < path.length; i++) {
      const f = i / (path.length - 1), out = Math.max(1.8, 6.6 * (1 - 0.62 * ((f - bare) / (1 - bare)))), along = path[i].clone().sub(path[i - 1]).normalize(); turnBy += some(110, 165);
      const d = toward(some(48, 72) + hang * (1 - f), turnBy); limb(path[i], along.multiplyScalar(0.45).add(d).normalize(), out * some(0.5, 1.2), Math.max(0.035, (radius + (0.07 - radius) * f) * 0.46));
    }
  }
  for (const s of stems) stem({ flare: s.radius * 0.45, ...s });
  // Turned so that the crown stands off the foot toward +x.
  const all = cards.flat(), mx = all.reduce((s, p) => s + p.x, 0), mz = all.reduce((s, p) => s + p.z, 0), far = Math.hypot(mx, mz), c = mx / far, s = mz / far;
  for (const p of all) p.set(p.x * c + p.z * s, p.y, p.z * c - p.x * s);
  for (const list of [pos, nor]) for (let i = 0; i < list.length; i += 3) { const x = list[i], z = list[i + 2]; list[i] = x * c + z * s; list[i + 2] = z * c - x * s; }
  const mesh = (p, n, u, i) => { const g = new BufferGeometry(); for (const [name, data, size] of [['position', p, 3], ['normal', n, 3], ['uv', u, 2]]) g.setAttribute(name, new BufferAttribute(new Float32Array(data), size)); g.setIndex(i); return { geometry: g }; };
  const lp = cards.flat().flatMap((p) => p.toArray());
  return { branchesMesh: mesh(pos, nor, uv, index), leavesMesh: mesh(lp, lp.map((_, i) => (i % 3 === 1 ? 1 : 0)), cards.flatMap(() => [0, 0, 1, 0, 1, 1, 0, 1]), cards.flatMap((_, i) => [0, 1, 2, 0, 2, 3].map((k) => i * 4 + k))), options: { branch: { radius: [stems[0].radius] } } };
}

export const COTTONWOODS = [
  // Three stems from one root, fanning out and arching, as on the left of the 15th tee at Prairie Dunes.
  { id: 'cottonwood-fork', height: 28, grow: { seed: 15, stems: [
    { tilt: 7, turn: 200, length: 25, radius: 0.46, bare: 0.44 },
    { at: [0.45, 0, 0.35], tilt: 23, turn: 25, length: 25, radius: 0.42, bare: 0.42, rise: 0.022 },
    { at: [0.3, 0, -0.45], tilt: 33, turn: -28, length: 21, radius: 0.36, bare: 0.46, rise: 0.035 }] } },
  // One great upright trunk that forks above head height again and again.
  { id: 'cottonwood-tall', height: 30, grow: { seed: 27, stems: [
    { tilt: 3, turn: 0, length: 9, radius: 0.64, rise: 0, forks: [
      { tilt: 9, turn: 170, length: 19, bare: 0.36 }, { tilt: 17, turn: 15, length: 19, bare: 0.38 }, { tilt: 24, turn: 280, length: 15, bare: 0.4, radius: 0.32 }] }] } },
  // A leaning trunk that turns up and splits.
  { id: 'cottonwood-lean', height: 27, grow: { seed: 8, stems: [
    { tilt: 27, turn: 0, length: 9.5, radius: 0.56, rise: 0.022, forks: [
      { tilt: 8, turn: 150, length: 18, bare: 0.34 }, { tilt: 34, turn: 12, length: 17, bare: 0.38, rise: 0.03 }] }] } },
  // Two trunks grown together at the foot that part and open into one broad, domed crown, as beside the 12th fairway there.
  { id: 'cottonwood-broad', height: 22, grow: { seed: 12, stems: [
    { tilt: 4, turn: 20, length: 5.2, radius: 0.66, rise: 0, forks: [
      { tilt: 6, turn: 75, length: 16.5, bare: 0.26, hang: 20 }, { tilt: 27, turn: 40, length: 15, bare: 0.24, rise: 0.015, hang: 30, radius: 0.36 },
      { tilt: 47, turn: 345, length: 13, bare: 0.28, rise: 0.02, hang: 36 }, { tilt: 30, turn: 285, length: 14.5, bare: 0.24, rise: 0.015, hang: 30, radius: 0.36 }] },
    { at: [-0.9, 0, 0.35], tilt: 13, turn: 170, length: 4.8, radius: 0.52, rise: 0.01, forks: [
      { tilt: 22, turn: 200, length: 15, bare: 0.24, hang: 26 }, { tilt: 48, turn: 235, length: 12.5, bare: 0.28, rise: 0.02, hang: 36, radius: 0.3 }, { tilt: 44, turn: 130, length: 13, bare: 0.28, rise: 0.02, hang: 36 }] }] } },
  // One trunk that opens into a vase of long limbs.
  { id: 'cottonwood-vase', height: 22, grow: { seed: 33, stems: [
    { tilt: 4, turn: 0, length: 6, radius: 0.6, rise: 0, forks: [
      { tilt: 5, turn: 120, length: 15.8, bare: 0.24, hang: 20 }, { tilt: 27, turn: 20, length: 14.5, bare: 0.24, rise: 0.015, hang: 28 }, { tilt: 30, turn: 250, length: 14, bare: 0.24, rise: 0.015, hang: 28 },
      { tilt: 46, turn: 140, length: 12.5, bare: 0.3, rise: 0.02, hang: 34, radius: 0.32 }, { tilt: 48, turn: 315, length: 12, bare: 0.3, rise: 0.02, hang: 34, radius: 0.32 }] }] } },
];
