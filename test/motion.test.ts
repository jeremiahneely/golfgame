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
  expect(top.hip.x).toBeLessThan(0);
  expect(impact.hip.x).toBeGreaterThan(top.hip.x + 0.06);
  expect(finish.hip.x).toBeGreaterThan(impact.hip.x);
  expect(finish.feet[0].at).toEqual(top.feet[0].at);
  expect(finish.feet[1].toe).toBeGreaterThan(0.5);
  const trailToe = (pose: Pose) => {
    rig.apply(pose);
    return rig.body.bones['toe1-1.R'].getWorldPosition(new Vector3());
  };
  const planted = trailToe(top);
  for (const offset of [0.1, 0.25, 0.55, 1.3, 3.9]) {
    expect(trailToe(at(offset).pose).distanceTo(planted)).toBeLessThan(0.001);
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

it('swings the putter through the ball without a speed step or a premature head turn', () => {
  const t = impactAt(true, 1), at = (offset: number) => sample(putter, 1, t + offset);
  const strike = at(0);
  const before = at(-0.01).face.distanceTo(strike.face), after = at(0.01).face.distanceTo(strike.face);
  expect(before).toBeCloseTo(after, 6);
  expect(at(-0.3).pose.head.angleTo(strike.pose.head)).toBeLessThan(1e-6);
  expect(at(0.8).pose.head.angleTo(strike.pose.head)).toBeGreaterThan(0.5);
  expect(at(1.8).club.at.distanceTo(putter.butt)).toBeLessThan(at(0.4).club.at.distanceTo(putter.butt));
});
