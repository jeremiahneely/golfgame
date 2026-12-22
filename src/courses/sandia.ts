import { Group, type Object3D } from 'three';
import type { Course } from '../course/course';
import { createCascades } from '../render/cascade';
import { createPueblo } from '../render/pueblo';
import { createShrubs } from '../render/shrubs';

export function build(course: Course): Object3D {
  const group = new Group(); group.add(createShrubs(course), createPueblo(course, course.data.buildings.filter((b) => b.hidden)));
  // The 18th's pond runs down two rock pools to the pond behind the hotel. Fountains stand where the aerial photograph shows spray.
  group.add(createCascades(course, [
    { from: [-30.2, 159.6], to: [-36.2, 160], top: -4.36, foot: -5.3, width: 3.2 },
    { from: [-49, 160.3], to: [-55.4, 160.3], top: -5.3, foot: -6.14, width: 2.6 },
    { from: [-69.6, 158.6], to: [-78.6, 151], top: -6.14, foot: -7.56, width: 3 },
  ], [{ x: 14, z: 159, level: -4.36, tall: 4.2, wide: 3.4 }, { x: 433, z: 427, level: 14.61, tall: 5, wide: 4.5 }]));
  return group;
}
