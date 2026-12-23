import { CylinderGeometry, Group, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import type { Course } from '../course/course';

/** The solitary weathered snag on the right behind the opening green, referenced in the club's description.
 * The point is the nearest local raised surface return; shape is an interpretation of the club's photograph.
 */
export function build(course: Course): Group {
  const group = new Group();
  const x = -215.5, z = -683.5, y = course.height(x, z);
  const bark = new MeshStandardMaterial({ color: 0x827568, roughness: 0.95 });
  const stem = (a: Vector3, b: Vector3, r0: number, r1: number) => {
    const d = b.clone().sub(a);
    const m = new Mesh(new CylinderGeometry(r1, r0, d.length(), 6), bark);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.quaternion.copy(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.normalize()));
    m.castShadow = true;
    group.add(m);
  };
  const p = new Vector3(x, y, z), q = new Vector3(x + 0.16, y + 2.8, z + 0.06), tip = new Vector3(x + 0.11, y + 5.2, z - 0.03);
  stem(p, q, 0.17, 0.075);
  stem(q, tip, 0.075, 0.025);
  stem(new Vector3(x + 0.12, y + 2.1, z + 0.03), new Vector3(x + 0.55, y + 2.5, z + 0.13), 0.055, 0.012);
  return group;
}
