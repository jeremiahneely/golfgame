import { BufferAttribute, Color, Group, IcosahedronGeometry, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3, type BufferGeometry } from 'three';
import type { Course } from '../course/course';
import { rng } from '../physics/types';

/** Metres of shore gathered into one mesh, so that what is out of view costs nothing. */
const BLOCK = 110, STEP = 2.6;
const TONES = ['#8d7d66', '#a2937a', '#76695a', '#b3a488', '#6a6152'], WEED = new Color('#45442c');

/**
 * Boulders along the foot of a rocky coast and stacks standing off it, where the survey shows rock meeting the water.
 * They are only looked at: a ball meets the ground they stand on, which plays as rock.
 */
export function createRocks(course: Course): Group {
  const group = new Group(), tide = course.data.sea;
  if (!course.shore || tide === undefined) return group;
  const random = rng(1919), h = course.heights, f = course.fields, blocks = new Map<string, { matrix: Matrix4; tint: Color }[]>();
  const up = new Vector3(), at = new Vector3(), size = new Vector3(), turn = new Quaternion();
  const put = (x: number, y: number, z: number, r: number, tall: number) => {
    turn.setFromAxisAngle(up.set(random() - 0.5, 1.6, random() - 0.5).normalize(), random() * 6.283);
    const matrix = new Matrix4().compose(at.set(x, y, z), turn, size.set(r * (0.8 + 0.7 * random()), r * tall, r * (0.8 + 0.5 * random())));
    const tint = new Color(TONES[(random() * TONES.length) | 0]).multiplyScalar(0.8 + 0.35 * random());
    if (y < tide + 0.5) tint.lerp(WEED, 0.3);
    const k = `${Math.floor(x / BLOCK)},${Math.floor(z / BLOCK)}`, list = blocks.get(k); if (list) list.push({ matrix, tint }); else blocks.set(k, [{ matrix, tint }]);
  };
  const maxX = h.minX + (h.nx - 1) * h.cell, maxZ = h.minZ + (h.nz - 1) * h.cell;
  for (let z0 = h.minZ + 4; z0 < maxZ - 4; z0 += STEP) for (let x0 = h.minX + 4; x0 < maxX - 4; x0 += STEP) {
    const x = x0 + (random() - 0.5) * STEP, z = z0 + (random() - 0.5) * STEP, chance = random(), big = random() ** 3;
    if (Math.max(f.green.bilinear(x, z), f.fairway.bilinear(x, z), f.tee.bilinear(x, z), f.sand.bilinear(x, z)) > -3) continue;
    const y = course.height(x, z), over = y - tide, wet = f.water.bilinear(x, z);
    if (wet > 0) {
      // In the shallows off rock, not off a beach.
      if (wet > 16 || course.stony(x, z) < 0.05 && !rockNear(course, x, z)) continue;
      if (chance < 0.11 * (1 - wet / 18)) put(x, Math.max(y, tide - 0.35), z, 0.7 + 2.2 * big, 0.7 + 0.6 * random());
      if (chance > 0.9985 && wet > 5) put(x, tide - 0.8, z, 1.4 + 1.8 * random(), 0.8 + 0.8 * random());
    } else if (course.stony(x, z) > 0.55) {
      if (over < 2.2 ? chance < 0.5 : chance < 0.1) put(x, y - 0.15, z, over < 2.2 ? 0.4 + 1.7 * big : 0.3 + 0.9 * big, 0.45 + 0.45 * random());
    }
  }
  const shapes = [boulder(random), boulder(random), boulder(random)];
  const material = new MeshStandardMaterial({ roughness: 0.95, flatShading: true });
  let n = 0;
  for (const list of blocks.values()) {
    const mesh = new InstancedMesh(shapes[n++ % shapes.length], material, list.length);
    list.forEach((r, i) => { mesh.setMatrixAt(i, r.matrix); mesh.setColorAt(i, r.tint); });
    mesh.computeBoundingSphere(); mesh.castShadow = mesh.receiveShadow = true; group.add(mesh);
  }
  return group;
}

function rockNear(course: Course, x: number, z: number): boolean {
  for (let a = 0; a < 8; a++) { const px = x + Math.cos(a * 0.785) * 9, pz = z + Math.sin(a * 0.785) * 9; if (course.stony(px, pz) > 0.5 || course.height(px, pz) > course.data.sea! + 3) return true; }
  return false;
}

/** A broken lump about a metre across each way. */
function boulder(random: () => number): BufferGeometry {
  const g = new IcosahedronGeometry(1, 1), p = g.attributes.position as BufferAttribute, bumps = new Map<string, number>();
  for (let i = 0; i < p.count; i++) {
    const k = `${p.getX(i).toFixed(2)},${p.getY(i).toFixed(2)},${p.getZ(i).toFixed(2)}`; let s = bumps.get(k); if (!s) bumps.set(k, s = 0.62 + random() * 0.62);
    p.setXYZ(i, p.getX(i) * s, p.getY(i) * s, p.getZ(i) * s);
  }
  g.computeVertexNormals(); return g;
}
