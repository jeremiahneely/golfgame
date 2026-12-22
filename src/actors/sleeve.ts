import { BufferAttribute, type BufferGeometry, Vector3 } from 'three';

export type Joints = Record<string, { head: Vector3; tail: Vector3 }>;
/** How far short of the wrist each sleeve stops, the width of its cuff, and the room between cloth and arm. */
const SIDES = ['.L', '.R'] as const, SHORT = { '.L': -0.012, '.R': 0.03 }, CUFF = 0.034, ROOM = 0.0085, STEP = 0.013;

const ramp = (x: number, lo: number, hi: number): number => { const k = Math.max(0, Math.min(1, (x - lo) / (hi - lo))); return k * k * (3 - 2 * k); };

/** The line of an arm from shoulder to wrist, measured along its length, rounded at the elbow. */
class Arm {
  readonly shoulder: Vector3; readonly elbow: Vector3; readonly wrist: Vector3;
  readonly upper: number; readonly length: number;
  constructor(rest: Joints, side: string) {
    this.shoulder = rest['upperarm01' + side].head; this.elbow = rest['lowerarm01' + side].head; this.wrist = rest['wrist' + side].head;
    this.upper = this.elbow.distanceTo(this.shoulder); this.length = this.upper + this.wrist.distanceTo(this.elbow);
  }
  at(s: number): Vector3 {
    return s < this.upper ? this.shoulder.clone().lerp(this.elbow, s / this.upper) : this.elbow.clone().lerp(this.wrist, (s - this.upper) / (this.length - this.upper));
  }
  along(s: number): Vector3 { return this.at(s + 0.04).sub(this.at(s - 0.04)).normalize(); }
  /** How far down the arm a point lies, and how far off its line. */
  find(p: Vector3): { s: number; off: number } {
    const near = (a: Vector3, b: Vector3, from: number, first: boolean) => {
      const d = b.clone().sub(a), l = d.length(), t = p.clone().sub(a).dot(d) / l, s = first ? Math.min(l, t) : Math.max(0, t);
      return { s: from + s, off: a.clone().addScaledVector(d, s / l).distanceTo(p) };
    };
    const u = near(this.shoulder, this.elbow, 0, true), f = near(this.elbow, this.wrist, this.upper, false);
    return u.off < f.off ? u : f;
  }
}

/** Leaves out the arms inside the sleeves and the slope of the shoulders outside the collar, so skin never shows through the cloth. */
export function tuck(g: BufferGeometry, rest: Joints): void {
  const pos = g.attributes.position, p = new Vector3(), hidden = new Uint8Array(pos.count);
  for (const side of SIDES) {
    const arm = new Arm(rest, side), end = arm.length - SHORT[side] - 0.03;
    for (let i = 0; i < pos.count; i++) {
      const { s, off } = arm.find(p.fromBufferAttribute(pos, i));
      if (off < 0.1 && s > -0.05 && (s < end || side === '.L')) hidden[i] = 1;
    }
  }
  // The shirt slides over the shoulder in the strike, and bare skin there would show beside the collar.
  for (let i = 0; i < pos.count; i++) if (Math.abs(pos.getX(i)) > 0.09 && pos.getY(i) > 1.45 && pos.getY(i) < 1.6) hidden[i] = 1;
  const all = g.index!.array, kept: number[] = [];
  for (let i = 0; i < all.length; i += 3) if (!(hidden[all[i]] && hidden[all[i + 1]] && hidden[all[i + 2]])) kept.push(all[i], all[i + 1], all[i + 2]);
  g.setIndex(kept);
}

/**
 * Carries a short-sleeved shirt on down to the wrists. The new cloth grows out of the old hems, so there is no join,
 * and follows the shape of the arm in `skin`, which must still be whole.
 */
export function lengthen(shirt: BufferGeometry, skin: BufferGeometry, rest: Joints, bones: string[]): void {
  const read = (n: string, k: number) => { const a = shirt.getAttribute(n), out: number[] = []; for (let i = 0; i < a.count; i++) for (let j = 0; j < k; j++) out.push(a.getComponent(i, j)); return out; };
  const pos = read('position', 3), nor = read('normal', 3), uv = read('uv', 2), bone = read('skinIndex', 4), weight = read('skinWeight', 4); let index = [...shirt.index!.array];
  const point = (i: number) => new Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
  // Corners are stored once for each piece of the texture, so edges are matched by place, not by number.
  const places = new Map<string, number>(), place = Array.from({ length: pos.length / 3 }, (_, i) => { const k = point(i).multiplyScalar(5000).round().toArray().join(); if (!places.has(k)) places.set(k, i); return places.get(k)!; });
  const rims = (): [number, number][] => {
    const edges = new Map<string, [number, number]>();
    for (let i = 0; i < index.length; i += 3) for (let k = 0; k < 3; k++) { const a = index[i + k], b = index[i + ((k + 1) % 3)]; if (place[a] !== place[b]) edges.set(`${place[a]},${place[b]}`, [a, b]); }
    return [...edges.values()].filter(([a, b]) => !edges.has(`${place[b]},${place[a]}`));
  };
  const arms = SIDES.map((side) => new Arm(rest, side)), onArm = (i: number) => arms.some((arm) => { const f = arm.find(point(i)); return f.off < 0.12 && f.s > 0.02; });
  // Unpick the old hem: its turned-under lip, then the flared row above it.
  for (let n = 0; n < 2; n++) {
    const rim = new Set(rims().filter(([a]) => onArm(a)).map(([a]) => place[a])), kept: number[] = [];
    for (let i = 0; i < index.length; i += 3) if (!index.slice(i, i + 3).some((v) => rim.has(place[v]))) kept.push(...index.slice(i, i + 3));
    index = kept;
  }
  const open = rims().filter(([a]) => onArm(a)), corners = pos.length / 3, count = index.length;
  /** Evens out the shape and the pull of the bones where old cloth meets new, so the shoulder does not crease there. */
  const relax = () => {
    const spots = new Map<string, number>(), spot = Array.from({ length: pos.length / 3 }, (_, i) => { const k = point(i).multiplyScalar(5000).round().toArray().join(); if (!spots.has(k)) spots.set(k, i); return spots.get(k)!; });
    const beside = new Map<number, Set<number>>(), zone = new Map<number, number>();
    for (let i = 0; i < index.length; i += 3) for (let k = 0; k < 3; k++) { const a = spot[index[i + k]], b = spot[index[i + ((k + 1) % 3)]]; if (a === b) continue; for (const [u, v] of [[a, b], [b, a]]) { if (!beside.has(u)) beside.set(u, new Set()); beside.get(u)!.add(v); } }
    // Feather the yoke into the torso. A hard radius leaves one row of
    // vertices behind as the shoulder crosses the chest at the finish.
    for (const i of beside.keys()) for (const arm of arms) {
      const at = point(i), { s, off } = arm.find(at);
      const yoke = ramp(Math.abs(at.x), 0.081, 0.143) * (1 - ramp(off, 0.105, 0.205));
      const k = yoke * ramp(s, -0.145, -0.02) * (1 - ramp(s, 0.13, 0.22));
      if (k > 0) zone.set(i, Math.max(k, zone.get(i) ?? 0));
    }
    const near = new Set([...zone.keys()].flatMap((i) => [i, ...beside.get(i)!])), used = [...new Set([...near].flatMap((i) => bone.slice(i * 4, i * 4 + 4)))];
    const pull = new Map([...near].map((i) => { const m = used.map(() => 0); for (let k = 0; k < 4; k++) m[used.indexOf(bone[i * 4 + k])] += weight[i * 4 + k]; return [i, m] as const; }));
    for (let n = 0; n < 60; n++) {
      const next = [...zone].map(([i, k]) => {
        const by = [...beside.get(i)!], mean = by.reduce((v, j) => v.add(point(j)), new Vector3()).divideScalar(by.length), was = pull.get(i)!, theirs = by.map((j) => pull.get(j)!);
        // Two steps in, one step out, which smooths without shrinking.
        return { i, at: n < 12 ? point(i).lerp(mean, k * (n % 2 ? -0.4 : 0.42)) : point(i), m: was.map((w, b) => w + (theirs.reduce((x, t) => x + t[b], 0) / by.length - w) * k * 0.6) };
      });
      for (const { i, at, m } of next) { pos[i * 3] = at.x; pos[i * 3 + 1] = at.y; pos[i * 3 + 2] = at.z; pull.set(i, m); }
    }
    const facing = new Map<number, Vector3>();
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => spot[index[i + k]]), v = point(b).sub(point(a)).cross(point(c).sub(point(a)));
      for (const u of [a, b, c]) if (zone.has(u)) facing.set(u, (facing.get(u) ?? new Vector3()).add(v));
    }
    spot.forEach((j, i) => {
      const k = zone.get(j); if (!k) return;
      const best = pull.get(j)!.map((w, b) => [used[b], w]).sort((x, y) => y[1] - x[1]).slice(0, 4), sum = best.reduce((x, [, w]) => x + w, 0), v = new Vector3(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]).lerp(facing.get(j)!.normalize(), Math.min(1, k * 3)).normalize();
      best.forEach(([b, w], c) => { bone[i * 4 + c] = b; weight[i * 4 + c] = w / sum; });
      for (let c = 0; c < 3; c++) { pos[i * 3 + c] = pos[j * 3 + c]; nor[i * 3 + c] = v.getComponent(c); }
    });
  };

  for (const [which, side] of SIDES.entries()) {
    const arm = arms[which], hem = open.filter(([a]) => arm.find(point(a)).off < 0.12), end = arm.length - SHORT[side];
    // A frame that is carried down the arm without twisting.
    const front = new Vector3(0, 0, 1), frame = (s: number) => { const d = arm.along(s), a = front.clone().addScaledVector(d, -front.dot(d)).normalize(); return { d, a, b: new Vector3().crossVectors(d, a) }; };
    const flesh: { s: number; angle: number; off: number; i: number }[] = [], p = new Vector3(), from = skin.attributes.position;
    for (let i = 0; i < from.count; i++) {
      p.fromBufferAttribute(from, i); const f = arm.find(p); if (f.off > 0.09 || f.s < 0) continue;
      const { a, b } = frame(f.s), v = p.clone().sub(arm.at(f.s)); flesh.push({ s: f.s, angle: Math.atan2(v.dot(b), v.dot(a)), off: f.off, i });
    }
    // The skin is cut away under the old shirt. This is where it is whole all the way round.
    const first = Math.max(...Array.from({ length: 12 }, (_, k) => Math.min(...flesh.filter((f) => Math.cos(f.angle - (k / 12) * Math.PI * 2) > 0.8).map((f) => f.s)))) + 0.005;
    /** The arm's thickness and the bones that move it, at one place on its surface. */
    const feel = (place: number, angle: number) => {
      const s = Math.max(place, first);
      let off = 0, sum = 0; const share = new Map<number, number>(), si = skin.attributes.skinIndex, sw = skin.attributes.skinWeight;
      for (const f of flesh) {
        const ds = (f.s - s) / 0.014; if (Math.abs(ds) > 3.5) continue;
        const da = Math.atan2(Math.sin(f.angle - angle), Math.cos(f.angle - angle)) / 0.32, w = Math.exp(-ds * ds - da * da) + 1e-9; off += f.off * w; sum += w;
        for (let k = 0; k < 4; k++) { const v = sw.getComponent(f.i, k); if (v > 0) share.set(si.getComponent(f.i, k), (share.get(si.getComponent(f.i, k)) ?? 0) + v * w); }
      }
      return { off: off / sum, share: [...share].sort((x, y) => y[1] - x[1]).slice(0, 4) };
    };
    // Take in what is left of the old sleeve to the fit of the new one, the more so the further it is from the body.
    const upper = bones.flatMap((name, i) => (name.startsWith('upperarm') || name.startsWith('lowerarm')) && name.endsWith(side) ? [i] : []);
    for (let i = 0; i < corners; i++) {
      let share = 0; for (let k = 0; k < 4; k++) if (upper.includes(bone[i * 4 + k])) share += weight[i * 4 + k];
      const at = point(i), { s, off } = arm.find(at), k = ramp(share, 0.55, 0.95) * ramp(s, -0.03, 0.06); if (!k) continue;
      const { a, b } = frame(s), v = at.clone().sub(arm.at(s)), r = feel(s, Math.atan2(v.dot(b), v.dot(a))).off + ROOM + 0.002 + Math.max(0, first - s) * 0.15;
      v.multiplyScalar(1 + (Math.min(1, r / off) - 1) * k).add(arm.at(s)); pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z;
    }
    const glove = bones.indexOf('wrist.L'), down = arm.wrist.clone().sub(arm.elbow).normalize();
    const ends = [...new Set(hem.flat())], start = new Map(ends.map((i) => {
      const at = point(i), { s } = arm.find(at), { a, b } = frame(s), v = at.clone().sub(arm.at(s));
      // The cloth pattern runs back and forth over the piece of the old sleeve next to the hem.
      let slope = [0, 0], best = 0; const d = arm.along(s);
      for (let t = 0; t < count; t += 3) { const tri = index.slice(t, t + 3); if (tri.includes(i)) for (const o of tri) { const w = at.clone().sub(point(o)), l = w.length(), up = l ? w.dot(d) / l : 0; if (up > best) { best = up; slope = [(uv[o * 2] - uv[i * 2]) / l, (uv[o * 2 + 1] - uv[i * 2 + 1]) / l]; } } }
      return [i, { s, angle: Math.atan2(v.dot(b), v.dot(a)), spare: v.length() - feel(s, Math.atan2(v.dot(b), v.dot(a))).off, slope }] as const;
    }));
    // Down the sleeve, then the outline of the cuff: gathered in, a raised band, and turned under at the edge.
    const rows: [t: number, off: number][] = [], hemAt = [...start.values()].reduce((m, v) => m + v.s, 0) / start.size, body = end - CUFF, n = Math.round((body - hemAt) / STEP);
    for (let k = 1; k <= n; k++) { const t = k / n, slack = Math.sin(Math.PI * t) * 0.002; rows.push([t, ROOM + slack - 0.0035 * Math.max(0, t * 6 - 5) ** 2]); }
    const band = (d: number, off: number) => rows.push([1 + d / CUFF, off]);
    // The lead sleeve narrows and disappears inside the glove; the other ends in a cuff.
    if (side === '.L') { band(0.008, 0.005); band(0.014, 0.0035); band(0.02, 0.001); band(0.026, -0.002); band(CUFF, -0.004); }
    else { band(0.002, 0.0062); band(0.012, 0.0062); band(0.024, 0.0058); band(CUFF - 0.002, 0.0056); band(CUFF, 0.0042); band(CUFF - 0.003, 0.0016); band(CUFF - 0.014, 0.0006); }
    const made = new Map<number, number[]>(), twin = new Map<string, Vector3>();
    for (const i of ends) {
      const h = start.get(i)!, chain = [i];
      for (const [t, room] of rows) {
        const s = t <= 1 ? h.s + (body - h.s) * t : body + (t - 1) * CUFF, { a, b } = frame(s), f = feel(s, h.angle), ease = Math.max(0, 1 - t * 2.2), k = ease * ease * (3 - 2 * ease);
        const r = f.off + room * (1 - k) + h.spare * k, at = arm.at(s).addScaledVector(a, Math.cos(h.angle) * r).addScaledVector(b, Math.sin(h.angle) * r), id = pos.length / 3;
        // The hand can flex far enough for the open end of the sleeve to
        // escape the glove. Bind its last ring to the same joint as the cuff.
        if (side === '.L' && s > end - 0.065) {
          const fit = ramp(s, end - 0.065, end - 0.01);
          const target = arm.wrist.clone().addScaledVector(down, s - arm.length)
            .addScaledVector(a, Math.cos(h.angle) * 0.022).addScaledVector(b, Math.sin(h.angle) * 0.022);
          at.lerp(target, fit);
          f.share = [[glove, fit], [bones.indexOf('lowerarm02.L'), 1 - fit]];
        }
        const run = s - h.s, fold = 0.05 - Math.abs((run % 0.1) - 0.05);
        pos.push(at.x, at.y, at.z); nor.push(0, 0, 0); uv.push(uv[i * 2] + h.slope[0] * fold, uv[i * 2 + 1] + h.slope[1] * fold);
        const sum = f.share.reduce((x, [, w]) => x + w, 0); for (let c = 0; c < 4; c++) { bone.push(f.share[c]?.[0] ?? 0); weight.push((f.share[c]?.[1] ?? 0) / sum); }
        chain.push(id);
      }
      made.set(i, chain);
    }
    const face = (a: number, b: number, c: number) => {
      index.push(a, b, c); const v = point(b).sub(point(a)).cross(point(c).sub(point(a)));
      for (const i of [a, b, c]) { const k = point(i).multiplyScalar(5000).round().toArray().join(); twin.set(k, (twin.get(k) ?? new Vector3()).add(v)); }
    };
    for (const [a, b] of hem) { const p = made.get(a)!, q = made.get(b)!; for (let k = 0; k < rows.length; k++) { face(p[k], p[k + 1], q[k]); face(q[k], p[k + 1], q[k + 1]); } }
    for (const [i, chain] of made) for (const v of chain) {
      const m = twin.get(point(v).multiplyScalar(5000).round().toArray().join())!.clone().normalize();
      if (v === i) m.add(new Vector3(nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2])).normalize();
      nor[v * 3] = m.x; nor[v * 3 + 1] = m.y; nor[v * 3 + 2] = m.z;
    }
  }
  relax();
  shirt.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); shirt.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); shirt.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  shirt.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(bone), 4)); shirt.setAttribute('skinWeight', new BufferAttribute(new Float32Array(weight), 4)); shirt.setIndex(index);
}
