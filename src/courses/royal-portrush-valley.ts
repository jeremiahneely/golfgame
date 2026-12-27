import { Group } from 'three';
import type { Course } from '../course/course';
import { Kit } from './kit';
import { castle, clubhouse, coastline, lodge, poles } from './royal-portrush';

/** The Valley Links lie below the Dunluce in the same dunes, so they share its clubhouse, its lodge and its coast. A striped pole stands behind the 8th, which is played half blind. */
export function build(course: Course): Group {
  const kit = new Kit(), group = new Group(), datum = -0.6 - (course.data.sea ?? 0);
  clubhouse(kit, course); lodge(kit, course); poles(kit, course, [8]); castle(kit, datum);
  group.add(kit.build(), coastline(datum)); group.userData.painted = 800; return group;
}
