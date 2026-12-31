import { Quaternion, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { Body } from '../src/actors/body';
import { clubSpec, faceOffset } from '../src/actors/clubs';
import { Finesse, shortImpact, type ShortKind, type ShortSetup } from '../src/actors/finesse';
import { Golfer } from '../src/actors/golfer';
import { Pose, Rig } from '../src/actors/rig';
import { Strokes, impactAt, type Setup } from '../src/actors/strokes';
import { typeBy } from '../src/physics/shot';
import { golferAssets } from './golferFixture';

const rig = new Rig(new Body(golferAssets()));
const full = new Strokes(rig), finesse = new Finesse(rig);
const driver = full.setup(clubSpec('dr', 10)), putter = full.setup(clubSpec('pt', 3));

function sample(s: Setup | ShortSetup, length: number, time: number) {
  const pose = new Pose(), club = { at: new Vector3(), turn: new Quaternion() };
  if ('style' in s) finesse.pose(pose, club, s, length, time);
  else full.pose(pose, club, s, length, time);
  const face = faceOffset(s.spec).applyQuaternion(club.turn).add(club.at);
  return { pose, club, face };
}

it('keeps the strike on the original game clock, from punch shots to driver and long putts', () => {
  for (const s of [driver, full.setup(clubSpec('7i', 32)), full.setup(clubSpec('sw', 55)), putter]) {
    for (const length of [0.18, 0.5, 0.85, 0.96, 1]) {
      const t = Golfer.impact(s.putt, length);
      expect(t).toBeCloseTo(s.putt ? 0.94 : 0.91 + 0.3 * length, 10);
      const { face } = sample(s, length, t);
      expect(face.distanceTo(s.ball.clone().add(new Vector3(-0.021, 0.02, 0)))).toBeLessThan(0.003);
      expect(sample(s, length, t - 0.01).face.x).toBeLessThan(face.x);
      expect(sample(s, length, t + 0.01).face.x).toBeGreaterThan(face.x);
    }
  }
});

it('anchors all four wedge setups at address and impact despite different wrist releases', () => {
  const times: Record<ShortKind, number> = { chip: 0.86, pitch: 1, flop: 1.1, splash: 1.07 };
  for (const kind of Object.keys(times) as ShortKind[]) {
    const short = { kind, ...typeBy(kind).setup! };
    const s = finesse.setup(clubSpec('sw', 55), short);
    const t = shortImpact(kind);
    expect(Golfer.impact(false, 1, short)).toBeCloseTo(times[kind], 10);
    for (const length of [0.12, 0.55, 1]) {
      const start = sample(s, length, 0), strike = sample(s, length, t);
      expect(start.club.at.distanceTo(s.butt)).toBeLessThan(0.001);
      expect(strike.face.distanceTo(start.face)).toBeLessThan(0.001);
      expect(sample(s, length, t - 0.02).face.x).toBeLessThan(strike.face.x);
      expect(sample(s, length, t + 0.02).face.x).toBeGreaterThan(strike.face.x);
    }
  }
});

it('keeps the club continuous at the top and across the old 85% finish cutoff', () => {
  for (const length of [0.18, 0.25, 0.5, 0.85, 0.96, 0.995, 1]) {
    const top = impactAt(false, length) - 0.31;
    const before = sample(driver, length, top - 0.0001), after = sample(driver, length, top + 0.0001);
    expect(before.face.distanceTo(after.face)).toBeLessThan(0.001);
    expect(before.club.turn.angleTo(after.club.turn)).toBeLessThan(0.001);
  }
  const finish = (length: number) => sample(driver, length, impactAt(false, length) + 1.3).face;
  expect(finish(0.84999).distanceTo(finish(0.85001))).toBeLessThan(0.002);
});

it('loads the trail side, transfers toward a planted lead foot and accelerates through contact', () => {
  const t = impactAt(false, 1), at = (offset: number) => sample(driver, 1, t + offset);
  const top = at(-0.31).pose, impact = at(0).pose, finish = at(1.3).pose;
  expect(impact.hip.x).toBeGreaterThan(top.hip.x + 0.06);
  expect(finish.hip.x).toBeGreaterThan(impact.hip.x);
  expect(finish.feet[0].at).toEqual(top.feet[0].at);
  expect(finish.feet[1].toe).toBeGreaterThan(0.5);
  const trailToe = (pose: Pose) => {
    rig.apply(pose);
    return rig.body.bones['toe1-1.R'].getWorldPosition(new Vector3());
  };
  const planted = trailToe(top);
  expect(trailToe(at(0).pose).distanceTo(planted)).toBeLessThan(0.001);
  // After the ball the toe is drawn along the ground behind the body, so that the knees finish side by side.
  for (const offset of [0.1, 0.25, 0.55, 1.3, 3.9]) {
    const moved = trailToe(at(offset).pose).sub(planted);
    expect(Math.abs(moved.y)).toBeLessThan(0.001);
    expect(moved.x).toBeGreaterThan(-0.001);
    expect(moved.length()).toBeLessThan(0.14);
  }
  const speed = (offset: number) => at(offset + 0.005).face.distanceTo(at(offset - 0.005).face) / 0.01;
  expect(speed(-0.15)).toBeLessThan(speed(-0.06));
  expect(speed(-0.06)).toBeLessThan(speed(0));
  expect(speed(0)).toBeGreaterThan(34);
  expect(speed(0.06)).toBeLessThan(speed(0));
  expect(at(4).club.at.y).toBeLessThan(1.1);
  // Seeking and dropped frames must land on the same sample without advancing a second clock.
  expect(at(0).pose).toEqual(impact);
});

it('gives the driver and the irons swings of their own', () => {
  const iron = full.setup(clubSpec('7i', 33)), t = impactAt(false, 1), climb = (s: typeof iron) => sample(s, 1, t + 0.002).face.y - sample(s, 1, t - 0.002).face.y;
  expect(driver.swing).toBe('driver'); expect(iron.swing).toBe('iron');
  // The driver sweeps up through a ball off the lead heel, and an iron is still falling at one in the middle.
  expect(climb(driver)).toBeGreaterThan(0); expect(climb(iron)).toBeLessThan(0);
  expect(driver.ball.x).toBeGreaterThan(iron.ball.x + 0.08);
  const shaft = (s: typeof iron) => new Vector3(0, -1, 0).applyQuaternion(sample(s, 1, t).club.turn);
  expect(shaft(iron).x).toBeLessThan(-0.08); expect(shaft(driver).x).toBeGreaterThan(shaft(iron).x);
});

it('turns the hips first, then the chest, then the arms, each slowing before the ball', () => {
  for (const s of [driver, full.setup(clubSpec('7i', 33))]) {
    const t = impactAt(false, 1), facing = (q: Quaternion) => { const z = new Vector3(0, 0, 1).applyQuaternion(q); return Math.atan2(z.x, z.z); }, peak = (of: (time: number) => Quaternion) => { let best = 0, when = 0; for (let k = -0.3; k < 0.1; k += 0.01) { const w = facing(of(t + k + 0.004)) - facing(of(t + k - 0.004)); if (w > best) { best = w; when = k; } } return when; };
    const hips = peak((k) => sample(s, 1, k).pose.pelvis.clone()), chest = peak((k) => sample(s, 1, k).pose.chest.clone());
    expect(hips).toBeLessThan(chest); expect(chest).toBeLessThan(-0.03);
  }
});

// Over the last tenth of a second the club swings past the hands and holds them back, as it does in a real swing.
it('stops the hands once, at the top, and has them gather speed all the way down', () => {
  for (const [club, loft] of [['dr', 10], ['7i', 33], ['pw', 46]] as const) for (const length of [1, 0.95, 0.85, 0.7, 0.5]) {
    const s = full.setup(clubSpec(club, loft)), hit = impactAt(false, length), hands = (t: number) => sample(s, length, hit + t).club.at, name = `${club} ${length}`;
    const speeds = Array.from({ length: 29 }, (_, i) => { const t = -0.6 + i * 0.02; return { t, v: hands(t + 0.005).distanceTo(hands(t - 0.005)) / 0.01 }; });
    const top = speeds.reduce((a, b) => (b.v < a.v ? b : a)), down = speeds.filter((q) => q.t >= top.t); expect(top.v, name).toBeLessThan(1.2); expect(top.t, name).toBeLessThan(-0.2);
    for (let i = 1; i < down.length; i++) { expect(down[i].v, `${name} hands slow down at ${down[i].t.toFixed(2)}`).toBeGreaterThan(down[i - 1].v - (down[i].t > -0.13 ? 1.7 : 0.6)); expect(hands(down[i].t).y - hands(down[i - 1].t).y, `${name} hands rise at ${down[i].t.toFixed(2)}`).toBeLessThan(down[i].t > -0.07 ? 0.028 : 0.004); }
  }
});

it('swings the putter through the ball without a speed step or a premature head turn', () => {
  const t = impactAt(true, 1), at = (offset: number) => sample(putter, 1, t + offset);
  const strike = at(0);
  const before = at(-0.01).face.distanceTo(strike.face), after = at(0.01).face.distanceTo(strike.face);
  expect(before).toBeCloseTo(after, 6);
  expect(at(-0.3).pose.head.angleTo(strike.pose.head)).toBeLessThan(1e-6);
  expect(at(0.8).pose.head.angleTo(strike.pose.head)).toBeGreaterThan(0.5);
  expect(at(1.8).club.at.distanceTo(putter.butt)).toBeLessThan(at(0.4).club.at.distanceTo(putter.butt));
});

it('brings the hands and the club down on one tilted path, as seen from behind the golfer', () => {
  for (const [club, loft] of [['dr', 10], ['3w', 15], ['7i', 32], ['pw', 46]] as const) for (const length of [1, 0.75]) {
    const s = full.setup(clubSpec(club, loft)), hit = impactAt(false, length), at = sample(s, length, hit), heads: Vector3[] = [];
    let out = -1;
    for (let t = -0.15; t <= 0.08; t += 0.01) {
      const now = sample(s, length, hit + t); heads.push(now.face.sub(at.face));
      // Until the hands are at hip height they stay about as far out as they are at the ball.
      if (t < -0.08) out = Math.max(out, now.club.at.z - at.club.at.z);
    }
    let off = Infinity, tilt = 0;
    for (let k = 40; k <= 90; k++) for (let j = -12; j <= 12; j += 2) { const a = k * Math.PI / 180, up = new Vector3(0, Math.cos(a), Math.sin(a)).applyAxisAngle(new Vector3(0, 1, 0), j * Math.PI / 180), far = Math.max(...heads.map((h) => Math.abs(h.dot(up)))); if (far < off) { off = far; tilt = k; } }
    expect(off, `${club} ${length} strays from its path`).toBeLessThan(0.2); expect(out, `${club} ${length} hands`).toBeLessThan(0.23);
    expect(tilt).toBeGreaterThan(45); expect(tilt).toBeLessThan(75);
  }
});

it('keeps the back long, the trail arm easy going back, and takes the club round the body after the ball', () => {
  for (const [club, loft] of [['dr', 10], ['7i', 33]] as const) {
    const s = full.setup(clubSpec(club, loft)), hit = impactAt(false, 1), at = (t: number) => sample(s, 1, hit + t);
    const up = (q: Quaternion) => new Vector3(0, 1, 0).applyQuaternion(q), bend = (t: number) => up(at(t).pose.pelvis).angleTo(up(at(t).pose.chest)) * 57.3;
    // The hips tip with the chest. Upright hips under a bent chest look like a broken back.
    for (const t of [-1.2, -0.9, -0.6, -0.31, -0.17, -0.1]) expect(bend(t), `${club} back bends at ${t}`).toBeLessThan(26);
    // Through the ball the head stays back while the hips go on, so the back bends to the side.
    for (const t of [0, 0.08, 0.16, 0.25]) expect(bend(t), `${club} back bends at ${t}`).toBeLessThan(36);
    // How far the trail arm is folded, from the shoulder to the wrist.
    const fold = (t: number) => { const { pose, club: c } = at(t); rig.join(1, pose.hands[1], c.at, c.turn); return 2 * Math.acos(Math.min(1, pose.hands[1].at.distanceTo(rig.shoulder(pose, 1)) / rig.armLength)) * 57.3; };
    expect(fold(-0.95), `${club} trail elbow`).toBeLessThan(25); expect(fold(-0.85), `${club} trail elbow`).toBeLessThan(35);
    // The hands go round and up over the cap, then settle behind the neck.
    for (let t = 0.1; t < 1; t += 0.05) expect(at(t).club.at.y, `${club} hands at ${t.toFixed(2)}`).toBeLessThan(2.1); expect(at(1).club.at.y).toBeLessThan(1.8);
    expect(at(0.15).face.y).toBeLessThan(at(0.15).club.at.y + s.spec.length * 0.99);
  }
});

// Joints that hurry and wait again and again look jerky, however good each still picture is.
it('moves every part of the body in one flow back and one flow through', () => {
  for (const [club, loft] of [['dr', 10], ['7i', 33]] as const) {
    const s = full.setup(clubSpec(club, loft)), hit = impactAt(false, 1), step = 0.01;
    const frames = Array.from({ length: Math.round((hit + 0.9) / step) }, (_, i) => { const { pose, club: c, face } = sample(s, 1, i * step); return { hips: pose.hip.clone(), neck: rig.trunkPoint(pose, rig.body.rest.neck01.head), hands: c.at.clone(), face: face.clone(), turns: [pose.pelvis.clone(), pose.chest.clone(), pose.chest.clone().multiply(pose.head)] }; });
    // How often a speed drops by `least` and then picks up again by as much.
    const dips = (v: number[], least: number) => { let count = 0, up = true, edge = v[0]; for (const x of v) { if (up ? x > edge : x < edge) edge = x; else if (up ? x < edge - least : x > edge + least) { if (!up) count++; up = !up; edge = x; } } return count; };
    const speed = (of: (f: (typeof frames)[0]) => Vector3) => frames.slice(1).map((f, i) => of(f).distanceTo(of(frames[i])) / step);
    expect(dips(speed((f) => f.hips), 0.15), `${club} hips`).toBeLessThan(2); expect(dips(speed((f) => f.neck), 0.15), `${club} neck`).toBeLessThan(2);
    expect(dips(speed((f) => f.hands), 1), `${club} hands`).toBeLessThan(2); expect(dips(speed((f) => f.face), 3), `${club} clubhead`).toBeLessThan(2);
    for (const k of [0, 1, 2]) expect(dips(frames.slice(1).map((f, i) => (f.turns[k].angleTo(frames[i].turns[k]) * 57.3) / step), 90), `${club} turn ${k}`).toBeLessThan(2);
  }
});

it('swings a clubhead that has weight: one arc after the ball, slowed gradually, its face rolling shut', () => {
  for (const [club, loft] of [['dr', 10], ['7i', 33]] as const) {
    const s = full.setup(clubSpec(club, loft)), hit = impactAt(false, 1), at = (t: number) => sample(s, 1, hit + t), name = (t: number) => `${club} at ${t.toFixed(2)}`;
    const way = Array.from({ length: 61 }, (_, i) => { const t = i * 0.01, a = at(t - 0.005), b = at(t + 0.005); return { t, y: at(t).face.y, v: b.face.clone().sub(a.face).divideScalar(0.01), hands: b.club.at.distanceTo(a.club.at) / 0.01 }; });
    // It rises once and falls once, behind the back, before the club settles across the shoulders.
    const high = way.reduce((a, b) => (b.y > a.y ? b : a)); expect(high.t).toBeGreaterThan(0.14); expect(high.t).toBeLessThan(0.36);
    for (let i = 3; i < 33; i++) { const { t, y } = way[i]; if (t <= high.t) expect(y, name(t)).toBeGreaterThan(way[i - 1].y); else expect(y, name(t)).toBeLessThan(way[i - 1].y + 0.004); }
    for (let i = 2; i < 46; i++) {
      // Nothing pushes it along again, nothing stops it dead, and it never turns a corner.
      expect(way[i].v.length(), name(way[i].t)).toBeLessThan(way[i - 1].v.length() + 1.4);
      expect(way[i].v.angleTo(way[i - 1].v) * 57.3, name(way[i].t)).toBeLessThan(25);
      if (i > 4) expect(way[i].v.length(), name(way[i].t)).toBeGreaterThan(way[i - 4].v.length() * 0.58);
    }
    expect(at(0.03).face.y).toBeLessThan(0.45); expect(way[8].hands, club).toBeGreaterThan(way[0].hands * 0.6);
    // The forearms roll the clubface shut after the ball: it looks away from the golfer going down, along the target line at the ball, and back past the golfer once the club is level again.
    const looks = (t: number) => new Vector3(1, 0, 0).applyQuaternion(at(t).club.turn).z;
    expect(looks(-0.06), club).toBeGreaterThan(0.6); expect(Math.abs(looks(0)), club).toBeLessThan(0.1); for (const t of [0.04, 0.06, 0.08, 0.1, 0.12, 0.16, 0.2, 0.25]) expect(looks(t), name(t)).toBeLessThan(-0.6);
    // Behind the neck the club hangs: the shaft slopes down from the hands and the toe of the clubhead points at the ground, not the sky.
    for (const t of [0.4, 0.5, 0.6, 0.9]) { const turn = at(t).club.turn, shaft = new Vector3(0, -1, 0).applyQuaternion(turn); expect(shaft.y, name(t)).toBeLessThan(-0.2); expect(shaft.cross(new Vector3(1, 0, 0).applyQuaternion(turn)).y, name(t)).toBeLessThan(-0.35); }
  }
});
