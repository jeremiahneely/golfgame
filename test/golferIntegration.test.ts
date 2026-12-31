import { expect, it, vi } from 'vitest';
import { Matrix4, SkinnedMesh, Vector3 } from 'three';
import { Golfer } from '../src/actors/golfer';
import { Game } from '../src/game/game';
import { CLUBS, PUTTER, typeBy } from '../src/physics/shot';
import { BALL_RADIUS } from '../src/physics/types';
import { golferAssets } from './golferFixture';

const ball = { x: 12, y: 5 + BALL_RADIUS, z: -28 };
const player = () => new Golfer(golferAssets(), { height: () => 5 });

// Exercise the actual strike controller without creating a canvas or a course.
// The boundary to physics is hit(). Observe its arguments and the drawn pose.
it.each([
  [CLUBS[0], typeBy('full'), 1.21],
  [PUTTER, typeBy('full'), 0.94],
  [CLUBS[12], typeBy('chip'), 0.86],
  [CLUBS[12], typeBy('pitch'), 1],
  [CLUBS[13], typeBy('flop'), 1.1],
  [CLUBS[12], typeBy('splash'), 1.07],
] as const)('draws contact once and passes the original execution through unchanged at %s %s', (club, type, contact) => {
  const play = vi.fn<Golfer['play']>(), hit = vi.fn();
  const ex = Object.freeze({ power: -0.031, face: 1.6, path: -0.43, strike: 0.88 });
  const game = Object.assign(Object.create(Game.prototype), {
    state: 'strike', decision: { club, type, aim: 72 }, ball: { pos: ball },
    pending: ex, swung: contact - 0.07, reach: 1, hit, golfer: { play },
  });
  game.swingClub(0.04);
  expect(hit).not.toHaveBeenCalled();
  game.swingClub(0.05);
  expect(play.mock.calls[1][6]).toBeCloseTo(contact, 9);
  expect(play.mock.calls[1][3]).toEqual(ball);
  expect(play.mock.invocationCallOrder[1]).toBeLessThan(hit.mock.invocationCallOrder[0]);
  expect(hit).toHaveBeenCalledExactlyOnceWith(ex);
  expect(game.pending).toBeNull();
  game.state = 'flight';
  game.shotStart = { ...ball, y: 5 };
  game.showGolfer(0.04);
  expect(play.mock.calls[2][3]).toEqual(ball);
  expect(play.mock.calls[2][6]).toBeCloseTo(contact + 0.06, 9);
});

it('keeps both wrist anchors rigid in club space through an interrupted equipment change', () => {
  const g = player(), dt = 1 / 60;
  const address = (i: number) => g.play(dt, CLUBS[i].id, CLUBS[i].loft, ball, 60, 1, null, 0);
  address(0);
  const wrist = (side: string) => {
    g.group.updateMatrixWorld(true);
    const clubs = g.group.children.slice(1).filter(c => c.visible && c.name !== 'footing');
    expect(clubs).toHaveLength(1);
    return g.group.getObjectByName('wrist.' + side)!.getWorldPosition(new Vector3())
      .applyMatrix4(new Matrix4().copy(clubs[0].matrixWorld).invert());
  };
  const lead = wrist('L'), trail = wrist('R');
  for (let i = 0; i < 52; i++) {
    address(i < 15 ? 12 : 7);
    expect(wrist('L').distanceTo(lead)).toBeLessThan(0.0001);
    expect(wrist('R').distanceTo(trail)).toBeLessThan(0.0001);
  }
  expect(g.busy).toBe(false);
});

it('keeps the tailored kit skinned and bounded through the swing, walk and cart transitions', () => {
  const g = player();
  const pieces: SkinnedMesh[] = [];
  g.group.traverse(m => { if (m instanceof SkinnedMesh) pieces.push(m); });
  expect(pieces.map(m => m.name)).toContain('glove');
  for (const m of pieces) {
    const { position, skinIndex, skinWeight } = m.geometry.attributes;
    expect(skinIndex.count).toBe(position.count);
    expect(skinWeight.count).toBe(position.count);
    let maxError = 0;
    for (let i = 0; i < position.count; i++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += skinWeight.getComponent(i, k);
      maxError = Math.max(maxError, Math.abs(1 - sum));
    }
    expect(maxError).toBeLessThan(1e-5);
  }
  const sample = new Vector3();
  const check = () => {
    g.group.updateMatrixWorld(true);
    for (const m of pieces) {
      let max = 0;
      for (let i = 0; i < m.geometry.attributes.position.count; i++) {
        m.getVertexPosition(i, sample);
        max = Math.max(max, sample.length());
      }
      expect(max).toBeLessThan(3);
    }
  };
  for (const t of [0, 0.92, 1.21, 1.84]) { g.play(0.02, 'dr', 10, ball, 60, 1, t, 0); check(); }
  g.move(0.5, 12, -28, 0, { speed: 3, lean: 0.1, bank: 0 }, 'dr'); check();
  g.drive(1, new Matrix4().makeTranslation(12, 5, -28), 0.2, 0.02, 4); check();
});
