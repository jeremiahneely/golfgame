import { Group, type Object3D } from 'three';
import type { Course } from '../course/course';
import { createPueblo } from '../render/pueblo';
import { createShrubs } from '../render/shrubs';

export function build(course: Course): Object3D {
  const group = new Group(); group.add(createShrubs(course), createPueblo(course, course.data.buildings.filter((b) => b.hidden)));
  return group;
}
