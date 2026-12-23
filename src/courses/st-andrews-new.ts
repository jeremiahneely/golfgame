import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import type { Course } from '../course/course';
import { resortSkyline } from './st-andrews';

/** The white aiming post on the blind tenth. Its exact position is inferred
 *  from the measured crest 110 m along the tee-shot line, not a photo model. */
export function build(course: Course): Group {
  const group = new Group();
  const x = -682.3, z = -1939.8, height = 1.55;
  const marker = new Mesh(new BoxGeometry(.14, height, .14),
    new MeshStandardMaterial({ color: '#f3efdd', roughness: .8 }));
  marker.position.set(x, course.height(x, z) + height / 2, z);
  marker.castShadow = true;
  group.add(marker, resortSkyline(course, 350000, 717300));
  return group;
}
