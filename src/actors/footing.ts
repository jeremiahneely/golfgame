import { BufferAttribute, BufferGeometry, DataTexture, LinearFilter, Mesh, MeshBasicMaterial, Vector3, type Object3D } from 'three';
import type { FootPose } from './rig';

/** From the ankle to the ball of the foot, which stays down when the heel comes up, and how high the ankle and that ball are on a flat foot. */
const BALL = new Vector3(-0.008, -0.0486, 0.133), ANKLE = 0.094, TREAD = 0.045;
let material: MeshBasicMaterial | undefined;
function soft(): MeshBasicMaterial {
  if (material) return material;
  const n = 32, px = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) { const k = Math.max(0, 1 - Math.hypot((i % n) + 0.5 - n / 2, Math.floor(i / n) + 0.5 - n / 2) / (n / 2)); px[i * 4 + 3] = 255 * 0.62 * k * k * (3 - 2 * k); }
  const map = new DataTexture(px, n, n); map.magFilter = map.minFilter = LinearFilter; map.needsUpdate = true;
  return material = new MeshBasicMaterial({ map, color: 0x000000, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
}

/** The dark line where shoes meet the ground, which a shadow map is too coarse for and an overcast day has none of. It draws in toward the toes as a heel comes up, and is gone in the air. */
export class Footing extends Mesh<BufferGeometry, MeshBasicMaterial> {
  private readonly ball = new Vector3(); private readonly along = new Vector3(); private readonly p = new Vector3();
  constructor() {
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(24), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1, 0, 0, 1, 0, 0, 1, 1, 1]), 2)); g.setIndex([0, 2, 1, 1, 2, 3, 4, 6, 5, 5, 6, 7]);
    super(g, soft()); this.name = 'footing'; this.frustumCulled = false; this.castShadow = this.receiveShadow = false; this.renderOrder = 1;
  }
  /** `group` is what the feet are placed in, and `height` the ground in the world. */
  place(group: Object3D, feet: readonly FootPose[], height: (x: number, z: number) => number): void {
    group.updateWorldMatrix(true, false); const at = this.geometry.attributes.position as BufferAttribute, { ball, along, p } = this; let any = false;
    feet.forEach((f, i) => {
      ball.copy(BALL).applyQuaternion(f.turn).add(f.at); along.set(0, 0, 1).applyQuaternion(f.turn).setY(0).normalize();
      p.copy(ball).applyMatrix4(group.matrixWorld); const low = p.y - TREAD - height(p.x, p.z);
      p.copy(f.at).applyMatrix4(group.matrixWorld); const heel = Math.min(1, Math.max(0, (p.y - ANKLE - height(p.x, p.z)) / 0.09)), size = Math.min(1, Math.max(0, 1 - (low - 0.01) / 0.08)); any ||= size > 0;
      const front = 0.105 * size, back = (0.225 - 0.15 * heel) * size, wide = 0.082 * size;
      for (let k = 0; k < 4; k++) {
        const s = k & 1 ? wide : -wide, t = k & 2 ? front : -back; p.set(ball.x + along.x * t + along.z * s, 0, ball.z + along.z * t - along.x * s).applyMatrix4(group.matrixWorld);
        p.y = height(p.x, p.z) + 0.006; group.worldToLocal(p); at.setXYZ(i * 4 + k, p.x, p.y, p.z);
      }
    });
    at.needsUpdate = true; this.visible = any;
  }
}
