import { SkinnedMesh, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { shortImpact } from '../src/actors/finesse';
import { Golfer } from '../src/actors/golfer';
import { typeBy } from '../src/physics/shot';
import { GOLFER_LOOKS } from '../src/people/golfers';
import { golferAssets } from './golferFixture';

const golfer = new Golfer(golferAssets(), { height: () => 0 }), body = (golfer as unknown as { body: { bones: Record<string, { getWorldPosition(v: Vector3): Vector3 }>; meshes: SkinnedMesh[] } }).body;
const shirt = body.meshes.find((m) => m.name === 'shirt')!, names = shirt.skeleton.bones.map((b) => b.name);
const TRUNK = /^(root|spine|clavicle|neck|upperleg01)/, owner = (i: number) => {
  const { skinIndex: bone, skinWeight: weight } = shirt.geometry.attributes; let most = 0;
  for (let k = 1; k < 4; k++) if (weight.getComponent(i, k) > weight.getComponent(i, most)) most = k;
  return names[bone.getComponent(i, most)];
};
const index = Array.from(shirt.geometry.index!.array), faces: number[] = [];
for (let i = 0; i < index.length; i += 3) if ([0, 1, 2].every((k) => TRUNK.test(owner(index[i + k])))) faces.push(index[i], index[i + 1], index[i + 2]);
const used = [...new Set(faces)];

/** How much of the view from a point the trunk of the shirt fills: near 1 inside it and near 0 outside. */
function within(p: Vector3, at: Map<number, Vector3>): number {
  let sum = 0; const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  for (let i = 0; i < faces.length; i += 3) {
    a.copy(at.get(faces[i])!).sub(p); b.copy(at.get(faces[i + 1])!).sub(p); c.copy(at.get(faces[i + 2])!).sub(p);
    const la = a.length(), lb = b.length(), lc = c.length();
    sum += 2 * Math.atan2(a.dot(b.clone().cross(c)), la * lb * lc + a.dot(b) * lc + b.dot(c) * la + c.dot(a) * lb);
  }
  return Math.abs(sum) / (4 * Math.PI);
}

it.each(['jerry', 'tank', 'gus'])('keeps the bones of both arms outside the body of %s in every kind of shot', (who) => {
  golfer.become(GOLFER_LOOKS[who]);
  const ball = { x: 0, y: 0.02135, z: 0 };
  for (const [club, loft, length, kind] of [['dr', 10.5, 1], ['7i', 33, 1], ['7i', 33, 0.6], ['sw', 56, 1, 'chip'], ['sw', 56, 1, 'pitch'], ['sw', 56, 1, 'flop'], ['pt', 3, 0.6]] as const) {
    const short = kind ? { kind, ...typeBy(kind).setup! } : undefined;
    for (let t = 0; t <= 2.2; t += 0.15) {
      golfer.cut(); for (let n = 0; n < 2; n++) golfer.play(5, club, loft, ball, 90, length, t, 0, short);
      golfer.group.updateMatrixWorld(true);
      const at = new Map(used.map((i) => [i, shirt.getVertexPosition(i, new Vector3()).applyMatrix4(shirt.matrixWorld)]));
      for (const side of ['L', 'R']) {
        const [shoulder, elbow, wrist] = ['upperarm01', 'lowerarm01', 'wrist'].map((n) => body.bones[`${n}.${side}`].getWorldPosition(new Vector3()));
        for (const p of [shoulder.clone().lerp(elbow, 0.6), shoulder.clone().lerp(elbow, 0.8), elbow, elbow.clone().lerp(wrist, 0.5), wrist]) expect(within(p, at), `${kind ?? club} ${length} ${side} at ${t.toFixed(2)}`).toBeLessThan(0.5);
      }
    }
  }
});

it('keeps the trail elbow under the hands, with the forearm never rolled over on the way down', () => {
  golfer.become(GOLFER_LOOKS.jerry); const at = (n: string) => body.bones[n].getWorldPosition(new Vector3()), ball = { x: 0, y: 0.02135, z: 0 };
  for (const [club, loft, length, kind] of [['dr', 10.5, 1], ['7i', 33, 1], ['7i', 33, 0.6], ['pw', 46, 1], ['pw', 46, 0.5], ['sw', 56, 1, 'chip'], ['sw', 56, 1, 'pitch'], ['sw', 56, 1, 'flop'], ['sw', 56, 1, 'splash']] as const) {
    const short = kind ? { kind, ...typeBy(kind).setup! } : undefined, hit = kind ? shortImpact(kind) : Golfer.impact(false, length);
    for (let t = hit - 0.3; t <= hit; t += 0.03) {
      golfer.cut(); for (let n = 0; n < 2; n++) golfer.play(5, club, loft, ball, 90, length, t, 0, short); golfer.group.updateMatrixWorld(true);
      const [shoulder, elbow, wrist] = ['upperarm01.R', 'lowerarm01.R', 'wrist.R'].map(at), upper = elbow.clone().sub(shoulder).normalize(), fore = wrist.clone().sub(elbow).normalize();
      if (upper.angleTo(fore) < 0.35) continue; // An arm nearly straight has no elbow to point anywhere.
      const palm = at('finger3-1.R').sub(wrist).cross(at('finger2-1.R').sub(at('finger5-1.R'))).negate(), up = upper.clone().cross(fore).negate().normalize(); palm.addScaledVector(fore, -palm.dot(fore)).normalize();
      const turn = Math.atan2(up.clone().cross(palm).dot(fore), up.dot(palm)) * 180 / Math.PI; expect(turn, `${kind ?? club} ${length}, ${(hit - t).toFixed(2)} s before the ball`).toBeGreaterThan(-25); expect(turn).toBeLessThan(85);
    }
  }
});
