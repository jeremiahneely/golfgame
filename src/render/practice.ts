import {
  BufferAttribute, CanvasTexture, CircleGeometry, Color, CylinderGeometry, DoubleSide, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, Sphere, Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Course } from '../course/course';
import type { Pin } from '../course/data';
import { rangeLine } from '../course/practice';
import { Kit } from '../courses/kit';
import { BALL_RADIUS, HOLE_RADIUS, YARD, rng } from '../physics/types';
import { port } from './port';

/** Balls left lying on the range before anyone hits, and how many of the player's own stay out there. */
const LITTER = 420, OWN = 120;
const HIDDEN = new Matrix4().makeScale(0, 0, 0);

/** What stands on the practice ground: ball baskets, bag stands and yardage boards on the range, and short pins on the practice greens. A handful of draw calls in all. */
export class PracticeGround {
  readonly group = new Group();
  private readonly balls: InstancedMesh;
  private readonly pins: { at: Pin[]; meshes: InstancedMesh[] };
  private spent = 0; private readonly fixed: number;
  /** How many of the first balls sit in baskets, and where the others were lying to begin with. */
  private baskets = 0; private lies: [number, number, number][] = [];

  constructor(private readonly course: Course) {
    const line = rangeLine(course), spots: [number, number, number][] = [], random = rng(8161);
    if (line) {
      const { x, z, fx, fz, reach, width } = line, at = (along: number, across: number): [number, number] => [x + fx * along - fz * across, z + fz * along + fx * across];
      const kit = new Kit(), facing = Math.atan2(-fx, -fz), ground = (p: readonly [number, number]) => course.height(...p);
      const free = (p: readonly [number, number]) => !course.structures.near(...p) && course.treesNear(...p).length === 0;
      for (let across = -width / 2; across <= width / 2; across += 4) {
        const basket = at(0.35, across + 1.25), stand = at(-3.4, across + 1.6);
        if (free(basket) && course.surface(...basket) === 'tee') {
          kit.at(basket[0], ground(basket), basket[1], facing).pole(0, 0, -0.03, 0.2, 0.1, 0x2c4a36, 14, 0.13);
          for (let i = 0; i < 9; i++) spots.push([basket[0] + Math.cos(i * 2.4) * 0.03 * Math.sqrt(i), ground(basket) + 0.2 + 0.03 * (1 - i / 9), basket[1] + Math.sin(i * 2.4) * 0.03 * Math.sqrt(i)]);
        }
        if (free(stand)) bagStand(kit.at(stand[0], ground(stand), stand[1], facing));
      }
      // Boards beside the flags give the yardage. Ranges that aim at greens, as Augusta's does, have none.
      const boards = course.data.practice.range!.targets.filter((t) => t.green === undefined).map((t) => {
        const yards = Math.round(Math.hypot(t.x - x, t.z - z) / YARD / 5) * 5, p: [number, number] = [t.x - fz * 4.5, t.z + fx * 4.5], turn = Math.atan2(x - p[0], z - p[1]);
        kit.at(p[0], ground(p), p[1], turn).pole(-0.7, -0.06, -0.3, 1.5, 0.04, 0xd8d4c6, 8).pole(0.7, -0.06, -0.3, 1.5, 0.04, 0xd8d4c6, 8).box(-0.95, 0.95, 0.62, 1.68, -0.05, 0, 0x22382b);
        return { yards, m: new Matrix4().makeRotationY(turn).setPosition(p[0], ground(p) + 1.15, p[1]) };
      });
      if (boards.length) this.group.add(numbers(boards));
      this.group.add(kit.build());
      this.baskets = spots.length;
      for (let i = 0; i < LITTER; i++) {
        const along = 25 + (reach - 35) * random() ** 1.15, p = at(along, (random() + random() - 1) * (width * 0.5 + along * 0.1));
        if (['fairway', 'rough', 'green', 'fringe', 'waste'].includes(course.surface(...p))) spots.push([p[0], ground(p) + BALL_RADIUS * 0.7, p[1]]);
      }
    }
    // Distant balls keep a little size, or they would flicker in and out of the grass.
    const m = new MeshStandardMaterial({ color: 0xf2f1ea, roughness: 0.4 });
    m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position * clamp(distance(instanceMatrix[3].xyz, cameraPosition) / 24.0, 1.0, 3.2);'); };
    port(m, 'litter');
    this.balls = new InstancedMesh(new IcosahedronGeometry(BALL_RADIUS, 1), m, spots.length + OWN); this.fixed = spots.length; this.lies = spots.slice(this.baskets);
    spots.forEach((p, i) => this.balls.setMatrixAt(i, new Matrix4().setPosition(...p))); this.balls.count = spots.length; this.group.add(this.balls);
    this.round = this.balls.boundingSphere = new Sphere(); if (spots.length) this.round.setFromPoints(spots.map((p) => new Vector3(...p))); this.round.radius += 1;

    // A practice green has several holes cut at once, marked by short pins. The one in play gets the real flag.
    const greens = new Map(course.areas.filter((a) => a.kind !== 'range').flatMap((a) => a.holes).map((h) => [h.outline, h])), at = [...greens.values()].flatMap((h) => h.pins);
    const cup = new CircleGeometry(HOLE_RADIUS, 24); cup.rotateX(-Math.PI / 2); cup.translate(0, 0.006, 0);
    const stick = new CylinderGeometry(0.006, 0.006, 0.75, 6); stick.translate(0, 0.375, 0);
    const cloth = new PlaneGeometry(0.17, 0.11); cloth.translate(0.09, 0.68, 0);
    const paint = (g: typeof stick | typeof cloth, hex: number) => { const c = new Color(hex), n = g.getAttribute('position').count, rgb = new Float32Array(n * 3); for (let i = 0; i < n; i++) rgb.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new BufferAttribute(rgb, 3)); return g; };
    const flagged = mergeGeometries([paint(stick, 0xf2efe2), paint(cloth, new Color(course.data.look?.flag ?? '#c92f25').getHex())])!;
    const meshes = [new InstancedMesh(cup, new MeshBasicMaterial({ color: 0x12110e, polygonOffset: true, polygonOffsetFactor: -2 }), at.length), new InstancedMesh(flagged, new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: 0.7 }), at.length)];
    for (const mesh of meshes) { mesh.frustumCulled = false; this.group.add(mesh); } meshes[1].castShadow = true;
    this.pins = { at, meshes };
  }

  /** Takes away the short pin where the real flag now stands. */
  setPin(pin: { x: number; z: number }): void {
    this.pins.at.forEach((p, i) => { const m = Math.hypot(p.x - pin.x, p.z - pin.z) < 0.4 ? HIDDEN : new Matrix4().makeRotationY(0.9).setPosition(p.x, this.course.height(p.x, p.z), p.z); for (const mesh of this.pins.meshes) mesh.setMatrixAt(i, m); });
    for (const mesh of this.pins.meshes) mesh.instanceMatrix.needsUpdate = true;
  }
  /** Where all the balls lie. */
  private readonly round: Sphere;
  /** From here on even the balls drawn a little large are a small part of a pixel. */
  look(eye: Vector3): void { this.balls.visible = this.round.center.distanceTo(eye) - this.round.radius < 600; }
  /** Leaves a struck ball where it finished. The oldest is picked up once there are many. */
  leave(p: { x: number; y: number; z: number }): void {
    this.balls.setMatrixAt(this.fixed + (this.spent++ % OWN), new Matrix4().setPosition(p.x, p.y, p.z));
    this.round.expandByPoint(this.lying.set(p.x, p.y, p.z)); this.balls.count = this.fixed + Math.min(OWN, this.spent); this.balls.instanceMatrix.needsUpdate = true;
  }
  private readonly gathered = new Matrix4(); private readonly lying = new Vector3();
  /** Picks up every ball within `wide` of the middle of a line across the range at `x, z`, facing `fx, fz`. Someone else soon hits it out again somewhere further on. */
  sweep(x: number, z: number, fx: number, fz: number, wide: number): number {
    let n = 0;
    for (let i = this.baskets; i < this.balls.count; i++) {
      this.balls.getMatrixAt(i, this.gathered); const p = this.lying.setFromMatrixPosition(this.gathered), dx = p.x - x, dz = p.z - z; if (Math.abs(dx * fx + dz * fz) > 0.7 || Math.abs(dx * fz - dz * fx) > wide) continue;
      n++; const to = i < this.fixed ? this.lies[(Math.random() * this.lies.length) | 0] : null;
      this.balls.setMatrixAt(i, to && Math.hypot(to[0] - x, to[2] - z) > 20 ? this.gathered.makeTranslation(to[0], to[1], to[2]) : HIDDEN);
    }
    if (n) this.balls.instanceMatrix.needsUpdate = true; return n;
  }
  /** Picks up the player's own balls. */
  clear(): void { this.spent = 0; this.balls.count = this.fixed; }
}

/** A low timber frame that a golf bag leans on. */
function bagStand(kit: Kit): void {
  const wood = 0x6f5238;
  kit.box(-0.55, -0.49, 0, 0.78, -0.03, 0.03, wood).box(0.49, 0.55, 0, 0.78, -0.03, 0.03, wood).box(-0.6, 0.6, 0.72, 0.78, -0.04, 0.04, wood).box(-0.55, 0.55, 0.08, 0.12, 0.1, 0.36, wood).box(-0.55, -0.49, 0, 0.1, 0, 0.4, wood).box(0.49, 0.55, 0, 0.1, 0, 0.4, wood);
}

/** The faces of the yardage boards, all painted on one picture. */
function numbers(boards: { yards: number; m: Matrix4 }[]): Mesh {
  const n = boards.length, c = document.createElement('canvas'); c.width = 256; c.height = 128 * n;
  const g = c.getContext('2d')!; g.fillStyle = '#22382b'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#f4f3ec'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '800 96px "Archivo Variable", system-ui, sans-serif';
  const faces = boards.map((b, i) => {
    g.fillText(String(b.yards), 128, 128 * i + 70);
    const p = new PlaneGeometry(1.8, 0.96), uv = p.getAttribute('uv'); for (let k = 0; k < uv.count; k++) uv.setY(k, 1 - (i + 1 - uv.getY(k)) / n);
    p.translate(0, 0, 0.012); p.applyMatrix4(b.m); return p;
  });
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
  return new Mesh(mergeGeometries(faces)!, new MeshStandardMaterial({ map: t, roughness: 0.75 }));
}
