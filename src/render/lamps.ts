import { AdditiveBlending, BoxGeometry, BufferGeometry, type Camera, ClampToEdgeWrapping, Color, CylinderGeometry, DataTexture, DataUtils, Group, HalfFloatType, InstancedMesh, LinearFilter, Matrix4, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, RedFormat, RGBAFormat, UnsignedByteType, Vector3, Vector4 } from 'three';
import { lampMap } from '../course/lamps';
import type { Course } from '../course/course';

/**
 * Night under floodlights. The scene is lit as by a high white lamp, and the last pass over the picture then turns each point down to the light that
 * reaches its spot on the ground (post.ts and gpu/film.ts). One small picture is read once a pixel, whatever the number of lamps.
 */
export interface NightLight { map: DataTexture; /** minX, minZ, 1 / width in metres, 1 / depth in metres. */ area: Vector4 }

/** The colour of ground the lamps miss, and of ground in full light, as shares of what it would be. */
export const UNLIT = [0.03, 0.05, 0.105] as const, LIT = [1.02, 1.0, 0.95] as const;
/** The air at night, in place of the blue of day. */
export const NIGHT_AIR = [0.028, 0.045, 0.095] as const;
/** Anything brighter than this is a lamp itself, and is left as it is. */
export const GLARE = 14;
const OUT = 170;

export function nightLight(course: Course): NightLight | null {
  const d = course.data; if (!d.look?.night) return null;
  // Reaches past the ground as far as any lamp does, so that its edge, which stands for everything beyond, is dark.
  const g = d.grid, m = lampMap(d.lights ?? [], g.x - OUT, g.z - OUT, (g.nx - 1) * g.cell + OUT * 2, (g.nz - 1) * g.cell + OUT * 2, 4, d.look.towers);
  const map = new DataTexture(m.data, m.width, m.height, RedFormat, UnsignedByteType);
  map.minFilter = map.magFilter = LinearFilter; map.wrapS = map.wrapT = ClampToEdgeWrapping; map.generateMipmaps = false; map.unpackAlignment = 1; map.needsUpdate = true;
  return { map, area: new Vector4(m.minX, m.minZ, 1 / (m.width * m.cell), 1 / (m.height * m.cell)) };
}

/** Glare round lamps, and the lights of the town: small soft discs that always face the eye, all in one draw. */
class Glare {
  readonly mesh: InstancedMesh;
  private readonly at = new Matrix4(); private readonly place = new Vector3(); private readonly size = new Vector3();
  constructor(private readonly spots: { x: number; y: number; z: number; near: number; far: number; colour: Color }[]) {
    // Held in half floats: in eight bits the faint outer glow would end in a visible ring. Faint spikes, as a lens or tired eyes give.
    const n = 64, px = new Uint16Array(n * n * 4);
    for (let j = 0, o = 0; j < n; j++) for (let i = 0; i < n; i++, o += 4) {
      const u = (i - n / 2 + 0.5) / (n / 2), v = (j - n / 2 + 0.5) / (n / 2), r = Math.min(1, Math.hypot(u, v)), out = (1 - r) ** 2, spike = Math.max(0, 1 - Math.abs(Math.sin(Math.atan2(v, u) * 4 + 0.6)) * (2 + r * 14));
      px[o] = px[o + 1] = px[o + 2] = DataUtils.toHalfFloat(Math.min(1, 1.1 * Math.exp(-r * r * 160) + out * (0.018 * Math.exp(-r * 3.2) + 0.035 * spike * Math.exp(-r * 4)))); px[o + 3] = DataUtils.toHalfFloat(1);
    }
    const map = new DataTexture(px, n, n, RGBAFormat, HalfFloatType); map.minFilter = map.magFilter = LinearFilter; map.needsUpdate = true;
    this.mesh = new InstancedMesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map, transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false }), spots.length);
    spots.forEach((s, i) => this.mesh.setColorAt(i, s.colour)); this.mesh.frustumCulled = false; this.mesh.renderOrder = 4;
  }
  update(eye: Vector3, facing: Quaternion): void {
    this.spots.forEach((s, i) => { const k = s.near + s.far * this.place.set(s.x, s.y, s.z).distanceTo(eye); this.mesh.setMatrixAt(i, this.at.compose(this.place, facing, this.size.set(k, k, k))); });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** The poles and their heads, and at night the lamps shining and the town's lights beyond. Four draws for a whole course. */
export class Lamps {
  readonly group: Group; private readonly glare: Glare | null = null;
  constructor(course: Course) {
    this.group = poles(course); const d = course.data; if (!d.look?.night) return;
    const white = new Color(26, 25.5, 24), spots = (d.lights ?? []).map(([x, z, h]) => ({ x, y: course.height(x, z) + h, z, near: 6, far: 0.075, colour: white }));
    // Street lamps and windows, most of them sodium yellow, by every few buildings of the town.
    const tints = [new Color(30, 19, 8), new Color(27, 23, 16), new Color(24, 25, 27)], every = Math.max(1, Math.ceil(d.town.length / 380));
    d.town.forEach(([x, z, y, length, width, , height], i) => { if (i % every === 0) spots.push({ x: x + length * 0.7, y: y + Math.min(9, height + 1), z: z + width * 0.7, near: 0.5, far: 0.0075, colour: tints[(i / every) % 5 < 3 ? 0 : (i / every) % 5 === 3 ? 1 : 2] }); });
    d.buildings.forEach((b, i) => { const [p, q] = b.outline; if (!b.hidden && b.kind !== 'shed') spots.push({ x: (p[0] + q[0]) / 2, y: b.base + Math.min(3.2, b.eaves), z: (p[1] + q[1]) / 2, near: 0.7, far: 0.0075, colour: tints[i % 3] }); });
    this.glare = new Glare(spots); this.group.add(this.glare.mesh);
  }
  update(camera: Camera): void { this.glare?.update(camera.position, camera.quaternion); }
}

function poles(course: Course): Group {
  const lamps = course.data.lights ?? [], group = new Group(); if (!lamps.length || course.data.look?.towers) return group;
  const night = !!course.data.look?.night, steel = new MeshStandardMaterial({ color: 0x8d9296, roughness: 0.5, metalness: 0.6 });
  const post = new CylinderGeometry(0.09, 0.17, 1, 8).translate(0, 0.5, 0), arm = new BoxGeometry(1.5, 0.12, 0.12), head = new BoxGeometry(0.55, 0.36, 0.2);
  const stems = new InstancedMesh(post as BufferGeometry, steel, lamps.length), arms = new InstancedMesh(arm, steel, lamps.length);
  const bright = new MeshBasicMaterial({ color: night ? new Color(46, 44, 38) : new Color(0.55, 0.57, 0.6), fog: false }), heads = new InstancedMesh(head, bright, lamps.length * 2);
  const at = new Matrix4(), turn = new Quaternion(), up = new Vector3(0, 1, 0), tilt = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 0.5), one = new Vector3(1, 1, 1);
  lamps.forEach(([x, z, h, ax, az], i) => {
    const y = course.height(x, z); turn.setFromAxisAngle(up, Math.atan2(ax - x, az - z));
    stems.setMatrixAt(i, at.compose(new Vector3(x, y, z), turn, new Vector3(1, h, 1)));
    arms.setMatrixAt(i, at.compose(new Vector3(x, y + h, z), turn, one));
    for (const side of [0, 1]) {
      const o = new Vector3(side ? 0.55 : -0.55, 0.02, 0.12).applyQuaternion(turn);
      heads.setMatrixAt(i * 2 + side, at.compose(new Vector3(x + o.x, y + h + o.y, z + o.z), turn.clone().multiply(tilt), one));
    }
  });
  group.add(stems, arms, heads);
  return group;
}
