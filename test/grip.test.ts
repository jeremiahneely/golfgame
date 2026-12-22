import { Quaternion, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { Body } from '../src/actors/body';
import { clubSpec } from '../src/actors/clubs';
import { Finesse, type ShortSetup } from '../src/actors/finesse';
import { Rig } from '../src/actors/rig';
import { Strokes, impactAt, type Setup } from '../src/actors/strokes';
import { typeBy } from '../src/physics/shot';
import { golferAssets } from './golferFixture';

const body = new Body(golferAssets()), rig = new Rig(body);
const strokes = new Strokes(rig), finesse = new Finesse(rig);
const driver = strokes.setup(clubSpec('dr', 10.5)), putter = strokes.setup(clubSpec('pt', 3));
const short = (['chip', 'pitch', 'flop', 'splash'] as const).map(kind =>
  finesse.setup(clubSpec('sw', 55), { kind, ...typeBy(kind).setup! }));

function poseAt(s: Setup | ShortSetup, length: number, time: number) {
  const pose = rig.pose(), club = { at: new Vector3(), turn: new Quaternion() };
  if ('style' in s) finesse.pose(pose, club, s, length, time);
  else strokes.pose(pose, club, s, length, time);
  rig.apply(pose);
  body.group.updateMatrixWorld(true);
  const inverse = club.turn.clone().invert();
  return (p: Vector3) => p.sub(club.at).applyQuaternion(inverse);
}

it('keeps the rendered wrists and all finger joints locked to the moving club without stretching the arms', () => {
  const joints = Object.values(body.bones).filter(b => /^(wrist|finger)/.test(b.name));
  expect(joints).toHaveLength(32);
  for (const s of [driver, strokes.setup(clubSpec('7i', 32)), putter, ...short]) {
    for (const length of [0.5, 1]) {
      const impact = 'style' in s ? s.style.up + s.style.down : impactAt(s.putt, length);
      const initial = poseAt(s, length, 0);
      const start = joints.map(b => initial(new Vector3().setFromMatrixPosition(b.matrixWorld)));
      let drift = 0, stretch = 0, bend = 0;
      for (const t of [0.16, impact - 0.31, impact - 0.08, impact, impact + 0.08, impact + 0.62, impact + 1.25, impact + 3]) {
        const local = poseAt(s, length, t);
        joints.forEach((bone, i) => {
          const p = local(new Vector3().setFromMatrixPosition(bone.matrixWorld));
          drift = Math.max(drift, p.distanceTo(start[i]));
        });
        for (const side of ['L', 'R']) {
          const at = (bone: string) => new Vector3().setFromMatrixPosition(body.bones[bone + '.' + side].matrixWorld);
          const elbow = at('lowerarm01'), wrist = at('wrist');
          bend = Math.max(bend, wrist.clone().sub(elbow).angleTo(at('finger3-1').sub(wrist)));
          const reach = elbow.distanceTo(wrist) + elbow.distanceTo(at('upperarm01'));
          stretch = Math.max(stretch, Math.abs(reach - rig.armLength));
        }
      }
      expect(drift).toBeLessThan(0.0001);
      expect(stretch).toBeLessThan(0.0005);
      expect(bend).toBeLessThan(Math.PI / 2);
    }
  }
});

// Distances to the tapered rubber or the putter paddle, in the local axes used by buildClub.
// The paddle is flat along +z, where both thumbs rest.
function clearance({ x, y, z }: Vector3, putt: boolean): number {
  const along = -y;
  const radius = putt ? 0.0142 : along < 0.13
    ? 0.0118 + (0.13 - along) * 0.0014 / 0.11
    : 0.0118 - (along - 0.13) * 0.0016 / 0.132;
  return Math.max(Math.hypot(x, z) - radius, y, putt ? z - 0.0105 : -Infinity);
}

it('wraps the skinned glove and bare fingers around the rubber, except the overlapping finger', () => {
  for (const s of [driver, putter]) {
    const local = poseAt(s, 1, impactAt(s.putt, 1));
    const overlap = s.putt ? '2.L' : '5.R';
    const upper: Vector3[] = [], lower: Vector3[] = [];
    for (const name of ['glove', 'skin']) {
      const mesh = body.meshes.find(m => m.name === name)!;
      const side = name === 'glove' ? 'L' : 'R';
      const { skinIndex } = mesh.geometry.attributes;
      const contact = Array<number>(5).fill(Infinity);
      const p = new Vector3();
      for (let i = 0; i < skinIndex.count; i++) {
        const bone = mesh.skeleton.bones[skinIndex.getX(i)].name;
        if (!bone.startsWith('finger') || !bone.endsWith(side)) continue;
        const digit = Number(bone[6]) - 1;
        local(mesh.getVertexPosition(i, p));
        // The knuckle of the overlapping finger may rest on the grip, but the finger itself lies over the other hand.
        if (`${digit + 1}.${side}` !== overlap || bone[8] !== '1') contact[digit] = Math.min(contact[digit], clearance(p, s.putt));
        if (`${digit + 1}.${side}` === overlap) upper.push(p.clone());
        if (s.putt ? side === 'R' && digit === 3 : side === 'L' && digit === 1) lower.push(p.clone());
      }
      contact.forEach((distance, i) => {
        expect(distance).toBeGreaterThan(-0.001);
        if (`${i + 1}.${side}` === overlap) expect(distance).toBeGreaterThan(0.004);
        else expect(distance).toBeLessThan(0.002);
      });
    }
    // On a putt the lead index lies on the trail ring finger. Otherwise the trail
    // pinky rests on the lead index. Allow for the spacing of the mesh samples.
    let nearest = Infinity;
    for (const a of upper) for (const b of lower) nearest = Math.min(nearest, a.distanceToSquared(b));
    expect(Math.sqrt(nearest)).toBeLessThan(0.003);
  }
});

it('bends the hands at the knuckles without writing to the loaded data, which the next course uses again', () => {
  const assets = golferAssets(), before = new Uint8Array(assets.bin.slice(0));
  const first = new Body(assets), second = new Body(assets);
  expect(new Uint8Array(assets.bin)).toEqual(before);
  for (const name of ['glove', 'skin']) {
    const weights = (b: Body) => b.meshes.find(m => m.name === name)!.geometry.attributes.skinWeight.array;
    expect(weights(second)).toEqual(weights(first));
  }
  for (const side of ['L', 'R']) {
    const at = (bone: string) => first.rest[`${bone}.${side}`].head;
    // The first finger bone is the longest, as in a real hand.
    for (const f of [2, 3, 4, 5]) {
      expect(at(`finger${f}-1`).distanceTo(at(`finger${f}-2`))).toBeGreaterThan(1.3 * at(`finger${f}-2`).distanceTo(at(`finger${f}-3`)));
    }
  }
});

it('leaves no bare shoulder under the shirt to show through beside the collar', () => {
  const { index, attributes: { position } } = body.meshes.find(m => m.name === 'skin')!.geometry;
  const corners = Array.from(index!.array).filter(i => position.getY(i) > 1.46 && position.getY(i) < 1.6).map(i => Math.abs(position.getX(i)));
  // One row of vertices reaches past the edge, still under the collar.
  expect(Math.max(...corners)).toBeLessThan(0.13);
});
