import { expect, it } from 'vitest';
import { Matrix4, Vector3 } from 'three';
import { Golfer } from '../src/actors/golfer';
import { Looper } from '../src/game/looper';
import { caddieLook } from '../src/course/walking';
import { golferAssets } from './golferFixture';
import type { Course } from '../src/course/course';

it('carries the bag and its strap with the animated chest while walking, turning and relocating', () => {
  const height = (x: number, z: number) => 5 + x * 0.02 + z * 0.03;
  // An unobstructed sloping patch: Looper still uses its real movement and gait.
  const field = { bilinear: () => -10 };
  const course = { height, outOfBounds: () => false, structures: { near: () => false }, fields: { water: field, sand: field, green: field }, tall: () => 0, treesNear: () => [] } as unknown as Course;
  const person = new Golfer(golferAssets(), { height }, undefined, caddieLook('pacific-dunes'));
  const looper = new Looper(course, person), { body } = person.figure, chest = body.bones.spine01;
  const carried = person.group.getObjectByName('caddie-bag')!;
  const bag = carried.getObjectByName('golf-bag')!, strap = carried.getObjectByName('bag-strap')!;
  expect(carried.parent).toBe(chest);
  expect(carried.children).toEqual([bag, strap]);
  carried.traverse(o => expect(o.layers.mask).toBe(2));
  const point = new Vector3(0, 0.5, 0);
  const chestSpace = () => chest.worldToLocal(bag.localToWorld(point.clone()));
  const rootSpace = () => person.group.worldToLocal(bag.localToWorld(point.clone()));
  const strapFromBag = () => new Matrix4().copy(bag.matrixWorld).invert().multiply(strap.matrixWorld);
  const update = (x: number, z: number, pace = 1.7) => {
    looper.update(1 / 60, { x, z }, pace, { x: x + 1, z: z + 2 }, { x: x + 1, z: z + 2 });
    person.group.updateMatrixWorld(true);
  };
  update(10, 4, 0);
  const initialChest = chestSpace(), initialRoot = rootSpace(), initialWorld = bag.getWorldPosition(new Vector3()), initialStrap = strapFromBag();
  let gaitMotion = 0;
  const check = () => {
    expect(chestSpace().distanceTo(initialChest)).toBeLessThan(1e-6);
    expect(strapFromBag().elements.every((v, i) => Math.abs(v - initialStrap.elements[i]) < 1e-6)).toBe(true);
    gaitMotion = Math.max(gaitMotion, rootSpace().distanceTo(initialRoot));
  };
  for (let i = 1; i <= 120; i++) { update(10 + Math.sin(i / 70) * 2, 4 + i / 30); check(); }
  expect(gaitMotion).toBeGreaterThan(0.02);
  expect(bag.getWorldPosition(new Vector3()).distanceTo(initialWorld)).toBeGreaterThan(1);
  update(100, -80, 0); check();
  expect(bag.getWorldPosition(new Vector3()).distanceTo(person.group.position)).toBeLessThan(2);
});
