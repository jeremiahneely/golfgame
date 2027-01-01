import { PerspectiveCamera, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { Cart } from '../src/actors/cart';
import { Golfer } from '../src/actors/golfer';
import { CameraRig } from '../src/game/camera';
import { Explorer, footing, tipping, type Crash } from '../src/game/explore';
import { loadRound, saveRound, type Round } from '../src/game/round';
import { Caddie } from '../src/game/caddie';
import { add, fatal, healed, hurt, injuriesFrom, left, loss, severity, worsened, type Injury } from '../src/physics/injury';
import { SCRATCH } from '../src/physics/player';
import { CLUBS, judgeLie, typeBy } from '../src/physics/shot';
import { airDensity } from '../src/physics/types';
import { golferAssets } from './golferFixture';
import { loadCourse } from './helpers';
import { loopOf } from '../src/course/loop';
import { walkingOnly } from '../src/course/walking';

const DT = 1 / 60;
/** A course with a driver at the wheel, and what happens to them. */
function driver(id: string) {
  const course = loadCourse(id), golfer: Golfer = new Golfer(golferAssets(), { height: (x, z) => course.stand(x, z, golfer.group.position.y) }), cart = new Cart();
  const e = new Explorer(course, golfer, cart, new CameraRig(new PerspectiveCamera(), course)), downs: Crash[] = [], car = e.cartAt as { x: number; y: number; z: number; yaw: number; vx: number; vz: number };
  let fatal = false; e.onDown = (c) => { downs.push(c); return fatal; };
  const run = (seconds: number, ahead = 0, right = 0) => { for (let t = 0; t < seconds; t += DT) e.update(DT, { ahead, right, sprint: false, lookX: 0, lookY: 0 }); };
  return { course, golfer, cart, e, car, downs, run, deadly: (yes: boolean) => { fatal = yes; },
    /** Puts the cart down with the golfer in it, rolling at `speed`. */
    at(x: number, z: number, yaw: number, speed: number) {
      e.reset(); downs.length = 0; Object.assign(car, { x, z, y: course.height(x, z), yaw, vx: 0, vz: 0, steer: 0 }); e.start(x + 1.3, course.height(x, z), z, yaw, 0); golfer.cut(); run(DT); e.enter(); golfer.cut(); run(DT);
      expect(e.driving).toBe(true); car.vx = Math.sin(yaw) * speed; car.vz = Math.cos(yaw) * speed;
    } };
}
const dam = driver('dam9'), OPEN = { x: -195, z: -540, yaw: 4.68 };
const trunk = dam.course.trees.map((t) => dam.course.treesNear(t.x, t.z).find((m) => m.x === t.x && m.z === t.z)!).find((m) => m && m.trunkRadius > 0.15 && !dam.course.outOfBounds(m.x - 20, m.z) && [2, 4, 6, 8, 10].every((d) => !dam.course.treesNear(m.x - d, m.z).some((n) => n !== m && Math.hypot(n.x - m.x + d, n.z - m.z) < 2.5) && Math.abs(dam.course.height(m.x - d, m.z) - dam.course.height(m.x, m.z)) < 0.8))!;

it('tips only when a turn is hard and fast, or the ground helps', () => {
  const pull = (v: number, lock: number) => (v * v / 1.66) * Math.tan((0.58 + (0.085 - 0.58) * (v / 22)) * lock);
  expect(tipping(22, pull(22, 1), 0)).toBeGreaterThan(1); expect(tipping(22, pull(22, 0.6), 0)).toBeLessThan(1);
  for (const v of [4, 8, 10, 12]) expect(tipping(v, pull(v, 1), 0)).toBeLessThan(1);
  expect(tipping(11, pull(11, 1), 0.3)).toBeGreaterThan(1); expect(tipping(5, 0, 0.3)).toBeLessThan(1);
});
it('drives straight at full speed, and turns hard at an easy one, without harm', () => {
  dam.at(OPEN.x, OPEN.z, OPEN.yaw, 20); dam.run(3, 1); expect(dam.e.mode).toBe('cart');
  dam.at(OPEN.x, OPEN.z, OPEN.yaw, 8); dam.run(2.5, 0.2, 1); expect(dam.e.mode).toBe('cart'); expect(dam.e.health).toBe(1);
});
it('rolls over in a full turn at full speed, and can be tipped up and driven again', () => {
  dam.at(OPEN.x, OPEN.z, OPEN.yaw, 21); dam.run(2.5, 1, 1); expect(dam.e.crashing).toBe(true); dam.run(13);
  expect(dam.downs[0].kind).toBe('roll'); expect(dam.downs[0].bad).toBeLessThan(0.87); expect(dam.e.mode).toBe('foot'); expect(dam.e.health).toBeLessThan(1);
  if (dam.e.cartState === 'over') { dam.e.start(dam.car.x + 2, dam.car.y, dam.car.z, 0, 0); dam.run(DT); expect(dam.e.heave()).toBe(true); }
  expect(dam.e.cartState).toBe('fine'); expect(Math.abs(dam.cart.group.position.y)).toBeLessThan(1e4);
});
it('hurts more the faster it meets a tree, and can kill', () => {
  const bad = [6, 13, 21].map((v) => { dam.at(trunk.x - 6, trunk.z, Math.PI / 2, v); dam.run(12, v > 20 ? 1 : 0); expect(['foot', 'cart']).toContain(dam.e.mode); return dam.downs[0]?.bad ?? 0; });
  expect(bad[0]).toBe(0); expect(bad[1]).toBeGreaterThan(0.1); expect(bad[1]).toBeLessThan(0.65); expect(bad[2]).toBeGreaterThan(0.88);
});
it('leaves the dead where they lie, and starts afresh', () => {
  dam.deadly(true); dam.at(trunk.x - 6, trunk.z, Math.PI / 2, 21); dam.run(20, 1); dam.deadly(false); expect(dam.e.crashing).toBe(true); dam.e.reset(); expect(dam.e.mode).toBe('foot'); expect(dam.e.health).toBe(1); expect(dam.e.cartState).toBe('fine');
});
it('slides on its side for a moment, and only while it is moving', () => {
  dam.at(OPEN.x, OPEN.z, OPEN.yaw, 21); let most = 0; for (let t = 0; t < 14; t += DT) { dam.run(DT / 2, 1, 1); most = Math.max(most, dam.e.slide); }
  expect(most).toBeGreaterThan(3); expect(dam.e.slide).toBe(0); expect(dam.e.beneath).not.toBe('water');
});
it('leaves a wreck where it lies while the golfer is only away for a while', () => {
  dam.at(trunk.x - 6, trunk.z, Math.PI / 2, 21); dam.run(20, 1); expect(dam.e.cartState).not.toBe('fine');
  const before = { ...dam.car }, state = dam.e.cartState, far = { x: OPEN.x, y: 0, z: OPEN.z }; dam.e.leave = true; dam.e.park(far, 0); expect(dam.car).toEqual(before); expect(dam.e.cartState).toBe(state);
  dam.e.leave = false; dam.e.park(far, 0); expect(dam.car.x).not.toBe(before.x); expect(dam.e.cartState).toBe('fine');
});
it('goes under in deep water, only stalls in shallow water, and puts the driver ashore', () => {
  const s = driver('sandia'), f = s.course.fields.water, w = s.course.data.water[0].outline, cx = w.reduce((n, p) => n + p[0], 0) / w.length, cz = w.reduce((n, p) => n + p[1], 0) / w.length;
  let d = 0; while (f.bilinear(cx - d, cz) > -6) d++;
  s.at(cx - d, cz, Math.PI / 2, 14); s.run(16, 1); expect(s.e.sunk).toBe(true); expect(s.e.cartState).toBe('gone'); expect(s.downs[0].swam).toBe(true); expect(s.e.mode).toBe('foot'); expect(f.bilinear(s.e.at.x, s.e.at.z)).toBeLessThan(-0.35);
  // Rolling in gently, it stops with the roof still dry.
  s.at(cx - d, cz, Math.PI / 2, 4); s.run(2.2, 0.35); s.run(12); if (s.e.cartState === 'gone' && !s.e.sunk) expect(f.bilinear(s.car.x, s.car.z)).toBeLessThan(6);
  expect(s.e.call()).toBe(true); expect(s.e.cartState).toBe('fine'); expect(s.e.health).toBe(1);
}, 20_000);
it('never leaves the golfer stuck, wherever a cart is sent flying', () => {
  const s = driver('southern-hills'), h = s.course.heights, wide = (h.nx - 1) * h.cell - 60, deep = (h.nz - 1) * h.cell - 60; let tried = 0;
  for (let i = 0; i < 60; i++) {
    const x = h.minX + 30 + (((i * 7919) % 1000) / 1000) * wide, z = h.minZ + 30 + (((i * 104729) % 997) / 997) * deep;
    if (s.course.outOfBounds(x, z) || s.course.fields.water.bilinear(x, z) > -1 || s.course.structures.near(x, z) || s.course.treesNear(x, z).length) continue;
    s.at(x, z, i, 21); s.run(3, 1, Math.sin(i * 3)); s.run(18); const a = s.e.at; tried++;
    expect(['foot', 'cart'], `from ${x}, ${z}`).toContain(s.e.mode); expect(Number.isFinite(a.x + a.y + a.z + s.car.x + s.car.y)).toBe(true);
    if (s.e.mode === 'foot') { expect(s.course.outOfBounds(a.x, a.z)).toBe(false); expect(s.course.structures.near(a.x, a.z) || s.course.fields.water.bilinear(a.x, a.z) < -0.3).toBe(true); }
  }
  expect(tried).toBeGreaterThan(15);
}, 60_000);
it('dents the cart, and mends it like new', () => {
  const c = new Cart(), sum = () => { let n = 0; c.bodywork.traverse((o) => { const p = (o as { geometry?: { getAttribute(k: string): { array: ArrayLike<number> } } }).geometry?.getAttribute('position').array; if (p) for (let i = 0; i < p.length; i++) n += p[i] * ((i % 7) + 1); }); return n; }, was = sum();
  c.dent(new Vector3(0, 0.6, 1.2), new Vector3(0, 0, -1), 0.3); expect(sum()).not.toBeCloseTo(was, 1); c.mend(); expect(sum()).toBe(was);
});
it('keeps both hands on the wheel', () => {
  const g = new Golfer(golferAssets(), { height: () => 0 }), still = new Cart().bodywork.matrixWorld, inner = g as unknown as { want: { hands: { at: Vector3 }[] }; body: { bones: Record<string, { getWorldPosition(v: Vector3): Vector3 }> } };
  for (const steer of [0, 0.3, -0.3]) { g.cut(); g.drive(1, still, steer, 0, 0); g.group.updateMatrixWorld(true); for (const i of [0, 1]) expect(inner.body.bones[`wrist.${i ? 'R' : 'L'}`].getWorldPosition(new Vector3()).distanceTo(inner.want.hands[i].at)).toBeLessThan(0.02); }
});

it('takes distance away by how bad an injury is and what kind', () => {
  expect(severity('hit', 19.5)).toBeCloseTo(1, 1); expect(severity('roll', 22)).toBeLessThan(0.7); expect(severity('hit', 6)).toBeLessThan(0.2);
  const one = (kind: Injury['kind'], bad: number): Injury => ({ kind, bad, holes: null }); expect(loss(one('hit', 0.8))).toBeGreaterThan(loss(one('hit', 0.3))); expect(loss(one('fall', 0.5))).toBeGreaterThan(loss(one('sink', 0.5)));
  const course = dam.course, caddie = new Caddie(course, { windX: 0, windZ: 0, stimp: 10, firmness: 0.5, airDensity: airDensity(course.data.elevation, 22) }), lie = judgeLie('fairway', 0, () => 0.5), sore = [one('hit', 0.6)];
  for (const id of ['dr', '7i', 'pw']) { const club = CLUBS.find((c) => c.id === id)!, carry = () => caddie.stockCarry(club, typeBy('full'), 1, lie); caddie.player = SCRATCH; const whole = carry(); caddie.player = hurt(SCRATCH, sore); expect(carry() / whole).toBeGreaterThan(left(sore) - 0.06); expect(carry() / whole).toBeLessThan(left(sore) + 0.06); }
});
it('adds up injuries and lets the lighter ones heal', () => {
  let all = add([], 'roll', 0.2); all = add(all, 'roll', 0.2); expect(all).toHaveLength(1); expect(all[0].bad).toBeGreaterThan(0.2); all = add(all, 'hit', 0.8); expect(all).toHaveLength(2); expect(worsened(0.5, all)).toBeGreaterThan(0.5);
  for (let i = 0; i < 9; i++) all = healed(all); expect(all.map((i) => i.kind)).toEqual(['hit']); const nine = left(Array.from({ length: 9 }, () => all[0])); expect(nine).toBeGreaterThan(0); expect(nine).toBeLessThan(0.3);
});
it('keeps injuries with a saved round, and still opens rounds saved before there were any', () => {
  const kept = new Map<string, string>(); Object.assign(globalThis, { localStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) } });
  const holes = dam.course.holes, r: Round = { player: 'ten', tee: 'middle', day: { id: 'sunny', start: 9, pace: 0.25, luck: [0.1, 0.2, 0.3, 0.4] }, part: 'all', ground: 'normal', level: 'fair', pins: holes.map(() => 'middle'), scores: [4] };
  saveRound('x', r); expect(loadRound('x', holes)).toMatchObject({ scores: [4], hurts: [], carts: 0 });
  saveRound('x', { ...r, hurts: add([], 'roll', 0.6), carts: 2 }); expect(loadRound('x', holes)).toMatchObject({ carts: 2, hurts: [{ kind: 'roll', bad: 0.6 }] });
  // From when one of three levels stood for wind, pins and ground alike. The wind stays as it was.
  kept.set('veeter-round-x', JSON.stringify({ player: 'ten', tee: 'middle', part: 'all', day: 'tough', pins: r.pins, mph: 20, windX: 3, windZ: -8, scores: [4, 5] })); expect(loadRound('x', holes)).toMatchObject({ scores: [4, 5], level: 'hard', ground: 'firm', day: { id: 'windy', fixed: { mph: 20, windX: 3, windZ: -8 } } });
  kept.set('veeter-round-x', JSON.stringify({ ...r, day: { ...r.day, luck: [2] } })); expect(loadRound('x', holes)).toBeNull();
  expect(injuriesFrom([{ kind: 'nonsense', bad: 0.5, holes: 1 }, null, { kind: 'hit', bad: 4, holes: null }])).toEqual([]);
});

it('gets easier to die of a crash as the injuries pile up', () => {
  const hit = severity('hit', 13), hurtBy = (...bad: number[]): Injury[] => bad.map((b, i) => ({ kind: (['roll', 'fall', 'ball'] as const)[i], bad: b, holes: null }));
  expect(fatal(hit, [])).toBe(false); expect(fatal(hit, hurtBy(0.3))).toBe(false); expect(fatal(hit, hurtBy(0.65, 0.65, 0.65))).toBe(true);
  // Never kinder than before, and a gentle bump still cannot do it.
  expect(fatal(0.9, hurtBy(0.5))).toBe(true); expect(fatal(severity('hit', 6), hurtBy(0.99, 0.99, 0.99))).toBe(false); expect(fatal(0.99, [])).toBe(false);
});

it('counts each cart written off once, and sends none to somebody barred', () => {
  let wrecks = 0; dam.e.onWrecked = () => { wrecks++; };
  dam.at(trunk.x - 6, trunk.z, Math.PI / 2, 21); dam.run(20, 1); dam.at(trunk.x - 6, trunk.z, Math.PI / 2, 21); dam.run(20, 1);
  expect(wrecks).toBeLessThanOrEqual(2); dam.e.onWrecked = null;
  dam.e.barred = true; dam.e.reset(); expect(dam.e.cartState).toBe('gone'); expect(dam.e.call()).toBe(false); dam.e.tidy({ x: OPEN.x, z: OPEN.z }, 0, 1); expect(dam.e.cartState).toBe('gone'); expect(dam.e.nearCart).toBe(false); expect(dam.cart.group.visible).toBe(false);
  dam.e.barred = false; dam.e.reset(); expect(dam.e.cartState).toBe('fine'); expect(dam.cart.group.visible).toBe(true);
});
it.each([['fantasy-links', 3], ['lafortune', 3], ['lafortune-par3', 2]])('carries a cart over every bridge of %s, both ways', (id, bridges) => {
  const d = driver(id); expect(walkingOnly(id)).toBe(false); expect(d.course.data.decks.length).toBe(bridges);
  for (const deck of d.course.data.decks) for (const line of [deck.line, [...deck.line].reverse()]) {
    const [a, b] = line, l = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], end = line[line.length - 1]; let short = Infinity, low = Infinity;
    d.at(a[0] - u[0] * 4, a[1] - u[1] * 4, Math.atan2(u[0], u[1]), 3);
    for (let i = 0; i < 60 * 60 && short > 1.5; i++) {
      const at = d.e.at, near = line.reduce((n, p, k) => (Math.hypot(p[0] - at.x, p[1] - at.z) < Math.hypot(line[n][0] - at.x, line[n][1] - at.z) ? k : n), 0), to = line[Math.min(near + 1, line.length - 1)];
      const turn = Math.atan2(Math.sin(Math.atan2(to[0] - at.x, to[1] - at.z) - d.car.yaw), Math.cos(Math.atan2(to[0] - at.x, to[1] - at.z) - d.car.yaw));
      d.run(DT, Math.hypot(d.car.vx, d.car.vz) < 5 ? 0.5 : 0, Math.max(-1, Math.min(1, -turn * 2))); short = Math.min(short, Math.hypot(end[0] - at.x, end[1] - at.z)); low = Math.min(low, at.y);
    }
    expect(short, `from ${a}`).toBeLessThan(1.6); expect(d.downs).toEqual([]); expect(low, `from ${a}`).toBeGreaterThan(Math.min(...deck.top) - 0.8);
  }
});
it('holds the ground less in rain, slides on icy paths and ploughs through snow', () => {
  const g = loopOf(dam.course)!.gates[0], yaw = Math.atan2(g.ux, g.uz), PATH = { x: g.x, z: g.z, yaw }, skies = { dry: {}, rain: { wet: 1 }, snow: { snow: 1 } };
  const brake = (o: typeof PATH) => Object.values(skies).map((sky) => { dam.e.sky = () => sky; dam.at(o.x, o.z, o.yaw, 14); let far = 0; for (let t = 0; t < 8 && dam.e.cartSpeed > 0.5; t += DT) { far += dam.e.cartSpeed * DT; dam.run(DT / 2, -1); } return far; });
  const slip = Object.values(skies).map((sky) => { dam.e.sky = () => sky; dam.at(PATH.x, PATH.z, yaw, 9); let most = 0; for (let t = 0; t < 1; t += DT) { dam.run(DT / 2, 0.3, 0.5); most = Math.max(most, Math.abs(dam.car.vx * Math.cos(dam.car.yaw) - dam.car.vz * Math.sin(dam.car.yaw))); } return most; });
  const pace = Object.values(skies).map((sky) => { dam.e.sky = () => sky; dam.at(OPEN.x, OPEN.z, OPEN.yaw, 12); dam.run(3, 1); return dam.e.cartSpeed; }); const path = brake(PATH), grass = brake(OPEN); dam.e.sky = () => ({});
  expect(path[1]).toBeGreaterThan(path[0] * 1.25); expect(path[2]).toBeGreaterThan(path[0] * 1.7); expect(grass[1]).toBeGreaterThan(grass[0] * 1.3);
  expect(slip[1]).toBeGreaterThan(slip[0]); expect(slip[2]).toBeGreaterThan(slip[0] * 1.7); expect(pace[1]).toBeGreaterThan(pace[0] * 0.85); expect(pace[2]).toBeLessThan(pace[0] * 0.55);
  expect(footing('path', 0, 0)).toEqual({ grip: 1, top: 1, drag: 1 }); expect(footing('path', 0, 1).top).toBe(1);
});
