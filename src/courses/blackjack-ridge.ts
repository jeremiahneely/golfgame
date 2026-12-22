import { BoxGeometry, Color, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3, type Object3D } from 'three';
import type { Course } from '../course/course';

/** Downtown Tulsa: middle in the frame, height, two sides in metres, and the turn of the first side, from the map. */
const TOWERS: readonly (readonly [number, number, number, number, number, number, number])[] = [
  [9835, 496, 203, 50, 49, -2.01, 0x8d9196], // BOK Tower
  [9959, 842, 157, 43, 31, 2.7, 0xb5aa99], // First Place Tower
  [9996, 761, 156, 43, 37, -0.44, 0xc9c3b4], // Mid-Continent Tower
  [9939, 815, 152, 46, 26, 2.7, 0x7d8a94],
  [9855, 1007, 126, 52, 43, 1.13, 0xb9b4a8],
  [9856, 1225, 118, 56, 32, -0.44, 0xa39d92],
  [10021, 813, 104, 43, 30, -0.44, 0xb09a80], // Philtower
  [9700, 643, 87, 78, 33, 2.71, 0x9aa0a4], [9703, 956, 77, 47, 44, -2.01, 0xa58a72], [10123, 2048, 77, 59, 66, 1.54, 0xb8b2a4],
  [9756, 1013, 67, 85, 40, -0.43, 0x86929c], [9996, 891, 66, 47, 25, 1.14, 0xb3a48c], [9884, 1065, 61, 42, 28, -0.44, 0xaea798], [9711, 694, 57, 89, 30, 0.35, 0x9aa0a4],
  [9965, 966, 57, 41, 38, 2.71, 0xbab3a5], [10020, 1876, 52, 80, 37, -0.03, 0xada695], [10047, 872, 51, 46, 42, 1.13, 0xa8957c], [10069, 919, 49, 43, 30, 2.7, 0xb9b4a8],
  [9792, 633, 46, 91, 79, 1.13, 0xb4aa9a], [9830, 701, 42, 28, 25, -0.43, 0xa89d8a],
];
/** Height of the streets downtown in the frame, less the curve of the earth over ten kilometres. */
const STREET = 214 - 273.7 - 6;

/** Ten kilometres of air, mixed in here instead of by the fog, which fades the towers more than photographs from the 10th show. */
const AIR = new Color(0x8fa0b8);

/** The skyline that shows over the woods from the 10th, 11th and 12th. */
export function build(_course: Course): Object3D {
  const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new MeshStandardMaterial({ roughness: 0.8, fog: false }), TOWERS.length);
  const m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0), c = new Color();
  TOWERS.forEach(([x, z, height, a, b, turn, colour], i) => {
    // The boxes reach below the streets, so that no gap shows over the coarse horizon.
    mesh.setMatrixAt(i, m.compose(new Vector3(x, STREET - 30, z), q.setFromAxisAngle(up, turn), new Vector3(a, height + 30, b))); mesh.setColorAt(i, c.set(colour).lerp(AIR, 0.45).multiplyScalar(0.8));
  });
  mesh.computeBoundingSphere(); return mesh;
}
