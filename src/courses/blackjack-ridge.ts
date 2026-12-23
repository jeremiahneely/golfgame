import type { Object3D } from 'three';
import type { Course } from '../course/course';
import { skyline } from './tulsa';

/** Height of the streets downtown in the frame, less the curve of the earth over ten kilometres. */
const STREET = 214 - 273.7 - 6;

/** The skyline that shows over the woods from the 10th, 11th and 12th. */
export function build(_course: Course): Object3D {
  return skyline((x, z) => [x, z], 0, STREET);
}
