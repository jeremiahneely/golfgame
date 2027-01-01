import { BufferGeometry, CanvasTexture, DoubleSide, Group, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, type Object3D } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Gate, GateKind } from '../course/loop';

/** How many gates are lit at once: the one to drive through, and a glimpse of where to go after it. */
const SHOWN = 3;
/** How strongly each of them shines. */
const SHINE = [1, 0.5, 0.25];
/** Height and width of a beam, which shows over most trees and from the gate before, and height of the glow between the two of a gate, in metres. */
const TALL = 30, BROAD = 2.4, LOW = 1.3;
/** Brighter than white paper in the sun, or it would look like paint. */
const GLOW = 1.9;
/** The colours of the bars on screen: green along the path, and amber where there is none. The finish is white. */
const PATH = 0x3dff8b, GAP = 0xff7a00;
const COLOURS: Record<GateKind, number> = { start: PATH, path: PATH, leave: GAP, join: GAP, grass: GAP, finish: 0xffffff };

/** The gates of a time trial: two beams of light standing in the grass, with a glow along the ground between them. They move on ahead of the cart as it goes through. */
export class Gates {
  readonly group = new Group();
  private readonly lights: Mesh<BufferGeometry, MeshBasicMaterial>[] = [];
  /** The shape of a gate, by half its width. */
  private readonly shapes = new Map<number, BufferGeometry>();
  private readonly sheet = print();

  constructor(private readonly scene: Object3D) {
    this.group.userData.moves = true;
    for (const shine of SHINE.slice(0, SHOWN)) {
      const m = new Mesh(this.shape(2), new MeshBasicMaterial({ map: this.sheet, transparent: true, opacity: shine, depthWrite: false, side: DoubleSide, fog: false }));
      m.layers.set(1); m.renderOrder = 4; m.visible = false; this.group.add(m); this.lights.push(m);
    }
    scene.add(this.group);
  }

  /** Lights the gates from the `next`th on. */
  show(gates: readonly Gate[], next: number): void {
    this.lights.forEach((m, i) => {
      const g = gates[next + i]; m.visible = !!g; if (!g) return;
      m.geometry = this.shape(g.half); m.material.color.set(COLOURS[g.kind]).multiplyScalar(GLOW); m.position.set(g.x, g.y, g.z); m.rotation.y = Math.atan2(g.ux, g.uz);
    });
  }
  private shape(half: number): BufferGeometry {
    const had = this.shapes.get(half); if (had) return had; const parts: BufferGeometry[] = [];
    // Three sheets through one line look round from anywhere. They start below the ground, which may slope.
    for (const x of [-half, half]) for (const turn of [0, 1, 2]) { const p = new PlaneGeometry(BROAD, TALL); crop(p, 0, 0.5); p.rotateY((turn * Math.PI) / 3); p.translate(x, TALL / 2 - 0.4, 0); parts.push(p); }
    const low = new PlaneGeometry(half * 2, LOW); crop(low, 0.5, 1); low.translate(0, LOW / 2 - 0.2, 0); parts.push(low);
    const g = mergeGeometries(parts); this.shapes.set(half, g); return g;
  }
  dispose(): void { this.scene.remove(this.group); this.shapes.forEach((g) => g.dispose()); for (const m of this.lights) m.material.dispose(); this.sheet.dispose(); }
}
/** Takes only the part of the sheet between `a` and `b` across. */
function crop(g: BufferGeometry, a: number, b: number): void { const uv = g.getAttribute('uv'); for (let i = 0; i < uv.count; i++) uv.setX(i, a + (b - a) * uv.getX(i)); }

/** Light on a clear sheet: a beam on the left half, and on the right the glow between two of them. */
function print(): CanvasTexture {
  const w = 128, h = 128, c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!, d = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const up = 1 - y / (h - 1), i = (y * w + x) * 4, beam = x < w / 2, off = (x - w / 4 + 0.5) / (w / 4);
    // A bright core in a soft halo, gone before the edge and fading toward the top.
    const a = beam ? (0.6 * Math.exp(-((off / 0.15) ** 2)) + 0.3 * Math.exp(-((off / 0.45) ** 2))) * (1 - off * off) * (1 - up) ** 1.5 : 0.5 * (1 - up) ** 2.2;
    d.data[i] = d.data[i + 1] = d.data[i + 2] = 255; d.data[i + 3] = Math.round(255 * Math.max(0, a));
  }
  g.putImageData(d, 0, 0); const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; return t;
}
