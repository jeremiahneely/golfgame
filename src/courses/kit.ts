import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, ExtrudeGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, Path, RepeatWrapping,
  Shape, SRGBColorSpace, TextureLoader, type ColorRepresentation, type Material,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const WHITE = 0xe9e7df, SHUTTER = 0x1f3d2c, BLACK = 0x1b1c1e, ROOF = 0x4a4d4b, GLASS = 0x18212a, BRICK = 0x8a4f3c, LAWN = 0x2f5a2a;
type Finish = 'matte' | 'glass' | 'stone';

/**
 * Collects painted boxes, roofs and stonework, then merges them, so a whole group of buildings costs a few draw calls.
 * Everything is added in the current place: x to the right of a front that faces +z, y up from the floor.
 */
export class Kit {
  private readonly parts: Record<Finish, BufferGeometry[]> = { matte: [], glass: [], stone: [] };
  private place = new Matrix4();
  /** Paint for the shutters of the windows that follow. */
  shutter = SHUTTER;

  /** Moves to a spot on the course. `angle` turns the front counter-clockwise from facing +z, in radians. */
  at(x: number, y: number, z: number, angle: number): this { this.place = new Matrix4().makeRotationY(angle).setPosition(x, y, z); return this; }
  /** Where the next part goes, for something that is not part of the kit. */
  get spot(): Matrix4 { return this.place.clone(); }
  /** Works in a part of the current place, then comes back. */
  within(x: number, y: number, z: number, angle: number, build: () => void): this {
    const was = this.place; this.place = was.clone().multiply(new Matrix4().makeRotationY(angle).setPosition(x, y, z)); build(); this.place = was; return this;
  }

  add(source: BufferGeometry, colour: ColorRepresentation, finish: Finish = 'matte'): this {
    const g = source.index ? source.toNonIndexed() : source, n = g.getAttribute('position').count, c = new Color(colour), rgb = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) rgb.set([c.r, c.g, c.b], i * 3);
    if (!g.getAttribute('uv')) g.setAttribute('uv', new BufferAttribute(new Float32Array(n * 2), 2));
    g.setAttribute('color', new BufferAttribute(rgb, 3)); g.applyMatrix4(this.place); this.parts[finish].push(g);
    return this;
  }
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, colour: ColorRepresentation = WHITE, finish: Finish = 'matte'): this {
    const g = new BoxGeometry(x1 - x0, y1 - y0, z1 - z0); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); return this.add(g, colour, finish);
  }
  pole(x: number, z: number, y0: number, y1: number, radius: number, colour = WHITE, sides = 10, top = radius): this {
    const g = new CylinderGeometry(top, radius, y1 - y0, sides); g.translate(x, (y0 + y1) / 2, z); return this.add(g, colour);
  }
  /** Flat-shaded faces, each a fan of corners seen counter-clockwise from outside. */
  faces(list: number[][][], colour: ColorRepresentation): this {
    const pos: number[] = [];
    for (const f of list) for (let i = 1; i < f.length - 1; i++) pos.push(...f[0], ...f[i], ...f[i + 1]);
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.computeVertexNormals();
    return this.add(g, colour);
  }
  /** Roof with its ridge along x over a `w` by `d` plan. White gable ends sit `lap` inside its edges. */
  gable(w: number, d: number, eave: number, ridge: number, lap = 0.45, roof = ROOF, wall = WHITE): this {
    const X = w / 2 + lap, Z = d / 2 + lap, drop = (lap * (ridge - eave)) / (d / 2), e = eave - drop, t = 0.16;
    this.faces([
      [[-X, e, Z], [X, e, Z], [X, ridge, 0], [-X, ridge, 0]], [[X, e, -Z], [-X, e, -Z], [-X, ridge, 0], [X, ridge, 0]],
    ], roof);
    this.faces([
      [[-X, e - t, Z], [X, e - t, Z], [X, e, Z], [-X, e, Z]], [[X, e - t, -Z], [-X, e - t, -Z], [-X, e, -Z], [X, e, -Z]],
      [[-X, ridge - t, 0], [X, ridge - t, 0], [X, e - t, Z], [-X, e - t, Z]], [[X, ridge - t, 0], [-X, ridge - t, 0], [-X, e - t, -Z], [X, e - t, -Z]],
      ...[-1, 1].flatMap((s) => [[-Z, e], [Z, e]].map(([z, y]) => { const q = [[s * X, y - t, z], [s * X, y, z], [s * X, ridge, 0], [s * X, ridge - t, 0]]; return (z > 0) === (s > 0) ? q : q.reverse(); })),
      [[w / 2, eave, d / 2], [w / 2, eave, -d / 2], [w / 2, ridge - 0.05, 0]], [[-w / 2, eave, -d / 2], [-w / 2, eave, d / 2], [-w / 2, ridge - 0.05, 0]],
    ], wall);
    return this;
  }
  /** Four slopes from a `w` by `d` edge up to a `tw` by `td` top. */
  hip(w: number, d: number, y0: number, y1: number, tw = 0, td = 0, colour = ROOF): this {
    const a = w / 2, b = d / 2, p = tw / 2, q = td / 2;
    return this.faces([
      [[-a, y0, b], [a, y0, b], [p, y1, q], [-p, y1, q]], [[a, y0, b], [a, y0, -b], [p, y1, -q], [p, y1, q]],
      [[a, y0, -b], [-a, y0, -b], [-p, y1, -q], [p, y1, -q]], [[-a, y0, -b], [-a, y0, b], [-p, y1, q], [-p, y1, -q]], [[-p, y1, q], [p, y1, q], [p, y1, -q], [-p, y1, -q]],
    ], colour);
  }
  /** A window or glazed door in a wall that faces +z at `z`, with shutters if asked. */
  window(x: number, y: number, z: number, w: number, h: number, shutters = true, bars: [number, number] = [2, 3]): this {
    const l = x - w / 2, r = x + w / 2;
    this.box(l - 0.09, r + 0.09, y - 0.09, y + h + 0.12, z - 0.02, z + 0.035).box(l, r, y, y + h, z, z + 0.05, GLASS, 'glass');
    for (let i = 1; i < bars[0]; i++) this.box(l + (w * i) / bars[0] - 0.02, l + (w * i) / bars[0] + 0.02, y, y + h, z, z + 0.07);
    for (let i = 1; i < bars[1]; i++) this.box(l, r, y + (h * i) / bars[1] - 0.018, y + (h * i) / bars[1] + 0.018, z, z + 0.07);
    if (shutters) for (const s of [l - 0.1 - w * 0.42, r + 0.1]) this.box(s, s + w * 0.42, y - 0.05, y + h + 0.05, z, z + 0.06, this.shutter);
    return this;
  }
  /** The same windows on all four sides of a `w` by `d` house. */
  around(w: number, d: number, build: (width: number, z: number, side: number) => void): this {
    for (let i = 0; i < 4; i++) this.within(0, 0, 0, (i * Math.PI) / 2, () => build(i % 2 ? d : w, (i % 2 ? w : d) / 2, i));
    return this;
  }

  /**
   * A stone footbridge along x, `length` by `width`, its deck `rise` above y = 0 in the middle. The far end is `climb` higher than the near one.
   * Arches spring from `foot` below. The kerb stands `kerb` over a deck of `path`.
   */
  bridge(length: number, width: number, rise: number, foot: number, arches: number, kerb: number, path: number, climb = 0, stone: ColorRepresentation = 0xf2ece0): this {
    const L = length / 2, steps = 24, deck = (x: number) => rise * (1 - (x / L) ** 2) + (climb * x) / length;
    const side = (top: number, holes: boolean): Shape => {
      const s = new Shape(); s.moveTo(-L, -foot - 1.5); s.lineTo(L, -foot - 1.5);
      for (let i = 0; i <= steps; i++) { const x = L - (2 * L * i) / steps; s.lineTo(x, deck(x) + top); }
      s.closePath();
      const bay = (length * 0.72) / arches;
      if (holes) for (let i = 0; i < arches; i++) {
        const x = (i - (arches - 1) / 2) * bay, r = bay * 0.41, tall = Math.min(r, deck(x) + foot - 0.55), h = new Path();
        h.moveTo(x - r, -foot - 1.4); h.lineTo(x - r, -foot);
        for (let j = 0; j <= 14; j++) { const a = Math.PI * (1 - j / 14); h.lineTo(x + Math.cos(a) * r, -foot + Math.sin(a) * tall); }
        h.lineTo(x + r, -foot - 1.4); h.closePath(); s.holes.push(h);
      }
      return s;
    };
    const slab = (shape: Shape, z0: number, z1: number, colour: ColorRepresentation) => {
      const g = new ExtrudeGeometry(shape, { depth: z1 - z0, bevelEnabled: false }); g.translate(0, 0, z0);
      const p = g.getAttribute('position'), n = g.getAttribute('normal'), uv = g.getAttribute('uv');
      for (let i = 0; i < p.count; i++) uv.setXY(i, (Math.abs(n.getZ(i)) > 0.5 || Math.abs(n.getY(i)) > 0.5 ? p.getX(i) : p.getZ(i)) / 2.2, (Math.abs(n.getY(i)) > 0.5 ? p.getZ(i) : p.getY(i)) / 2.2);
      this.add(g, colour, 'stone');
    };
    const w = width / 2, edge = 0.34;
    slab(side(0, true), -w + edge, w - edge, 0xd8d0c2);
    for (const s of [-1, 1]) slab(side(kerb, true), s > 0 ? w - edge : -w, s > 0 ? w : -w + edge, stone);
    const g = new BufferGeometry(), pos: number[] = [], b = w - edge;
    for (let i = 0; i < steps; i++) {
      const x0 = -L + (2 * L * i) / steps, x1 = -L + (2 * L * (i + 1)) / steps, y0 = deck(x0) + 0.02, y1 = deck(x1) + 0.02;
      pos.push(x0, y0, b, x1, y1, b, x1, y1, -b, x0, y0, b, x1, y1, -b, x0, y0, -b);
    }
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.computeVertexNormals(); this.add(g, path);
    return this;
  }

  /** Every part so far, merged by finish. */
  build(): Group {
    const group = new Group(), loader = new TextureLoader();
    const stone = (name: string, colour: boolean) => { const t = loader.load(`./assets/${name}.webp`); t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = 8; if (colour) t.colorSpace = SRGBColorSpace; return t; };
    const materials: Record<Finish, () => Material> = {
      matte: () => new MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }),
      glass: () => new MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0.2 }),
      stone: () => new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, map: stone('stone', true), normalMap: stone('stone-normal', false) }),
    };
    for (const finish of Object.keys(this.parts) as Finish[]) {
      if (!this.parts[finish].length) continue;
      const mesh = new Mesh(mergeGeometries(this.parts[finish]), materials[finish]()); mesh.castShadow = mesh.receiveShadow = true; group.add(mesh);
    }
    return group;
  }
}
