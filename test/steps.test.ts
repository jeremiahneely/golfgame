import { Vector3 } from 'three';
import { expect, it } from 'vitest';
import { Golfer } from '../src/actors/golfer';
import { golferAssets } from './golferFixture';

/** The furthest a foot on the ground moves in one frame while the golfer does something, in metres, and that no moment finds both feet in the air. */
function slide(golfer: Golfer, frames: number, act: (i: number) => void): number {
  const bones = golfer as unknown as { body: { bones: Record<string, { getWorldPosition(v: Vector3): Vector3 }> } }, toes = ['toe1-1.L', 'toe1-1.R'].map((n) => bones.body.bones[n]);
  const ankles = ['foot.L', 'foot.R'].map((n) => bones.body.bones[n]); let last: Vector3[] | null = null, worst = 0;
  for (let i = 0; i < frames; i++) {
    act(i); golfer.group.updateMatrixWorld(true); const now = toes.map((t) => t.getWorldPosition(new Vector3()));
    // A foot stands on its toes or on its heel.
    expect(Math.min(...now.map((p, k) => Math.min(p.y - 0.045, ankles[k].getWorldPosition(new Vector3()).y - 0.094)))).toBeLessThan(0.013);
    if (last) now.forEach((p, k) => { if (p.y < 0.047 && last![k].y < 0.047) worst = Math.max(worst, Math.hypot(p.x - last![k].x, p.z - last![k].z)); }); last = now;
  }
  return worst;
}

it('steps into place instead of sliding when stopping, turning on the spot, addressing the ball and walking off', () => {
  const golfer = new Golfer(golferAssets(), { height: () => 0 }), dt = 1 / 30, ball = { x: 0, y: 0.02135, z: 0 }, at = golfer.stance('dr', 10.5, ball, 90);
  let x = at.x - 2.4; const walk = (speed: number, yaw = Math.PI / 2) => { x += speed * dt; golfer.move(dt, x, at.z, yaw, { speed, lean: 0, bank: 0 }, null); };
  for (let i = 0; i < 40; i++) walk(1.4);
  expect(slide(golfer, 40, (i) => walk(Math.max(0, 1.4 * (1 - i / 12))))).toBeLessThan(0.022);
  expect(slide(golfer, 63, (i) => walk(0, Math.PI / 2 + Math.sin(i * 0.1) * 0.9))).toBeLessThan(0.022);
  expect(slide(golfer, 24, () => golfer.play(dt, 'dr', 10.5, ball, 90, 1, null, 0))).toBeLessThan(0.022);
  x = golfer.group.position.x;
  expect(slide(golfer, 30, (i) => walk(Math.min(1.4, i * 0.12)))).toBeLessThan(0.022);
});
