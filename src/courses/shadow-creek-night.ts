import { Color, DoubleSide, InstancedMesh, Matrix4, MeshBasicMaterial, PlaneGeometry, Quaternion, Vector3, type Object3D } from 'three';
import type { Course } from '../course/course';
import CITY from './planting/shadow-creek-city.json';
import { build as byDay } from './shadow-creek';

/** Shadow Creek after dark: the same ground with its light towers (shadow-creek.ts draws them), and the lights of Las Vegas out across the valley. */
export function build(course: Course): Object3D { const group = byDay(course); group.add(city()); return group; }

/** Every lamp a small bright pane facing the course, a pixel or two across from there, all in one draw. Brighter than any lit ground, so the night leaves them be. */
function city(): Object3D {
  const tints = [new Color(34, 17, 5), new Color(30, 26, 19), new Color(16, 22, 34), new Color(34, 9, 15)], material = new MeshBasicMaterial({ fog: false, side: DoubleSide }); material.userData.far = true;
  const mesh = new InstancedMesh(new PlaneGeometry(1, 1), material, CITY.length), at = new Matrix4(), up = new Vector3(0, 1, 0), turn = new Quaternion();
  CITY.forEach(([x, z, y, tint], i) => { const far = Math.hypot(x, z), size = far * (tint ? 0.0015 : 0.0012); mesh.setMatrixAt(i, at.compose(new Vector3(x, y, z), turn.setFromAxisAngle(up, Math.atan2(-x, -z)), new Vector3(size, size, size))); mesh.setColorAt(i, tints[tint]); });
  mesh.computeBoundingSphere(); return mesh;
}
