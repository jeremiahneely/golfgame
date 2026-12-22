import { Vector2, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { Body } from '../src/actors/body';
import { aimEyes } from '../src/actors/portrait';
import { golferAssets } from './golferFixture';

function gaze(body: Body): Vector2 {
  const mat = body.meshes.find(m => m.name === 'eyes')!.material;
  if (!('gaze' in mat) || !(mat.gaze instanceof Vector2)) throw new Error('missing eye material');
  return mat.gaze;
}

it('tracks the ball in head space independently for golfers sharing one atlas', () => {
  const assets = golferAssets(), a = new Body(assets), b = new Body(assets);
  a.group.position.set(30, 12, -17);
  a.bones.head.rotation.set(.87, -1.1, .25);
  const target = a.bones.head.localToWorld(new Vector3(.4, -.3, 1.5));
  const original = target.clone();
  aimEyes(a, 0, target);
  expect(target).toEqual(original);
  expect(gaze(a).x).toBeGreaterThan(0);
  expect(gaze(a).y).toBeLessThan(0);
  expect(gaze(b).length()).toBe(0);
  const first = gaze(a).length();
  aimEyes(a, 1 / 60, null);
  expect(gaze(a).length()).toBeGreaterThan(0);
  expect(gaze(a).length()).toBeLessThan(first);
  aimEyes(a, 1, null);
  expect(gaze(a).length()).toBeLessThan(1e-6);
});

it('blinks with the lashes attached and keeps both eyes open over the ball', () => {
  const body = new Body(golferAssets());
  const skin = body.meshes.find(m => m.name === 'skin')!;
  const lashes = body.meshes.find(m => m.name === 'lashes')!;
  // Check the actual lid displacement over each pupil, not just the controller.
  const p = skin.geometry.attributes.position, delta = skin.geometry.morphAttributes.position![0];
  for (const side of [-1, 1]) {
    const edges: number[] = [];
    for (let i = 0; i < p.count; i++) {
      if (Math.abs(p.getX(i) * side - .031) < .002 && p.getZ(i) > .15) edges.push(delta.getY(i));
    }
    expect(Math.max(...edges) - Math.min(...edges)).toBeGreaterThan(.008);
  }
  const ball = body.bones.head.localToWorld(new Vector3(.2, -.6, 1.5));
  let peak = 0, focused = 0;
  for (let tick = 0; tick < 600; tick++) {
    aimEyes(body, tick / 60, tick < 300 ? null : ball);
    const amount = skin.morphTargetInfluences![0];
    expect(lashes.morphTargetInfluences![0]).toBe(amount);
    if (tick < 300) peak = Math.max(peak, amount);
    else focused = Math.max(focused, amount);
  }
  expect(peak).toBeGreaterThan(.95);
  expect(focused).toBeLessThan(.35);
});
