import {
  BoxGeometry, BufferAttribute, Color, CylinderGeometry, DepthTexture, DirectionalLight, DoubleSide, FloatType, Group, HalfFloatType, HemisphereLight, LatheGeometry, LinearFilter, LoadingManager, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry,
  PointLight, RepeatWrapping, SRGBColorSpace, Scene, SphereGeometry, TextureLoader, TorusGeometry, Vector2, WebGLRenderTarget, type BufferGeometry, type Object3D, type Texture,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CARDS } from '../course/catalogue';
import type { Bar, House } from '../course/bars';
import { Kit } from '../courses/kit';
import { ITEMS } from '../physics/refreshment';
import { chalk, panel } from './bars';
import { serve, serving } from './serving';
import type { Painter, View } from './view';
import { engine } from './port';

/** Half the room's width and depth, and its height, in metres. The door is in the middle of the wall at +z and the bar runs along the other end. */
export const ROOM = { x: 5.5, z: 4, high: 3.2 };
/** The counter's near edge and half its length. Staff stand behind it. */
export const COUNTER = { front: -1.72, back: -2.36, half: 3.3, high: 1.08 };
const TABLES: readonly [number, number][] = [[-3.7, 1.3], [3.7, 1.5], [-3.9, -0.9]], CHAIRS = [0.5, 2.6, 4.7], STOOLS = [-2.7, -1.95, -1.2, 1.2, 2.7];
/** Round things nobody can walk through. */
export const BLOCKS: readonly [x: number, z: number, r: number][] = [...TABLES.map(([x, z]): [number, number, number] => [x, z, 0.5]), ...TABLES.flatMap(([x, z], t) => CHAIRS.map((a): [number, number, number] => [x + Math.sin(a + t) * 0.78, z + Math.cos(a + t) * 0.78, 0.24])), ...STOOLS.map((x): [number, number, number] => [x, COUNTER.front + 0.33, 0.2])];
/** Where a regular leans on the bar, and where whoever is serving stands. */
export const REGULAR = { x: 1.95, z: COUNTER.front + 0.36 }, SERVER_Z = -2.86;

type Stuff = 'floor' | 'wood' | 'plaster' | 'cloth';
/** Boxes and other shapes with pictures laid on by the metre, painted one by one and drawn by the kind. */
class Joinery {
  private readonly parts: Record<Stuff, BufferGeometry[]> = { floor: [], wood: [], plaster: [], cloth: [] };
  add(stuff: Stuff, source: BufferGeometry, colour: string, size = 1.4): this {
    const g = source.index ? source.toNonIndexed() : source, p = g.getAttribute('position'), n = g.getAttribute('normal'), uv = new Float32Array(p.count * 2), rgb = new Float32Array(p.count * 3), c = new Color(colour); g.computeBoundingBox(); const b = g.boundingBox!, lx = b.max.x - b.min.x, ly = b.max.y - b.min.y, lz = b.max.z - b.min.z;
    for (let i = 0; i < p.count; i++) {
      const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)), x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      let [u, v, du, dv] = ay > ax && ay > az ? [x, z, lx, lz] : ax > az ? [z, y, lz, ly] : [x, y, lx, ly];
      // Grain runs along the longer side.
      if (stuff === 'wood' && dv > du) [u, v] = [v, u]; uv[i * 2] = u / size + b.min.y * 0.37; uv[i * 2 + 1] = v / size + b.min.x * 0.61; rgb.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('uv', new BufferAttribute(uv, 2)); g.setAttribute('color', new BufferAttribute(rgb, 3)); this.parts[stuff].push(g); return this;
  }
  box(stuff: Stuff, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, colour: string, size?: number): this { return this.add(stuff, new BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), colour, size); }
  build(materials: Record<Stuff, MeshStandardMaterial>): Mesh[] { return (Object.keys(this.parts) as Stuff[]).filter((k) => this.parts[k].length).map((k) => { const m = new Mesh(mergeGeometries(this.parts[k]), materials[k]); m.castShadow = m.receiveShadow = true; return m; }); }
}

/** The inside of a clubhouse: a scene of its own, drawn instead of the course while the player is in it. */
export class Room {
  readonly scene = new Scene();
  /**
   * What the windows look out on. With WebGPU a shader is built for one number of samples, so this takes the same four as the film does. With any
   * other number every shader of the course is built again, all at once, and a phone gives up.
   */
  private readonly outside = new WebGLRenderTarget(1024, 512, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthTexture: new DepthTexture(1024, 512, FloatType), samples: engine.gpu ? 4 : 0 });
  /** True once every picture is in. */
  ready = false;
  private readonly light = new DirectionalLight(0xfff0d8, 5.5);
  private readonly textures: Texture[] = [];
  private readonly env: { texture: Texture; dispose(): void };
  private readonly lamps: PointLight[] = [];
  /** Things put down on the counter, and when each is picked up. */
  private readonly served: { group: Group; until: number }[] = []; private now = 0;

  constructor(light: View['roomLight'], course: string, bar: Bar, house: House) {
    const { decor: d } = house, s = this.scene, waits = new LoadingManager(() => { this.ready = true; }), loader = new TextureLoader(waits), picture = (name: string, colour: boolean, repeat = true) => { const t = loader.load(name.includes('/') ? `./${name}` : `./assets/${name}.webp`); if (repeat) t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = 4; if (colour) t.colorSpace = SRGBColorSpace; this.textures.push(t); return t; };
    const stage = new RoomEnvironment(); this.env = light(stage); stage.dispose(); s.environment = this.env.texture; s.environmentIntensity = 0.62; s.background = new Color('#0b0a09');
    const tiled = house.decor.beams, boards = picture(tiled ? 'room-tiles' : 'room-boards', true), grain = picture('room-grain', true), paint = (o: ConstructorParameters<typeof MeshStandardMaterial>[0]) => new MeshStandardMaterial({ vertexColors: true, ...o });
    const materials: Record<Stuff, MeshStandardMaterial> = {
      floor: paint({ map: boards, roughness: tiled ? 0.62 : 0.5, ...(tiled ? { normalMap: picture('room-tiles-normal', false) } : { bumpMap: boards, bumpScale: 0.5 }) }), wood: paint({ map: grain, roughness: 0.42 }),
      plaster: paint({ normalMap: picture('room-plaster-normal', false), normalScale: new Vector2(0.55, 0.55), roughness: 0.95 }), cloth: paint({ roughness: 0.75 }),
    };
    const j = new Joinery(), k = new Kit(), { x: X, z: Z, high: H } = ROOM, t = 0.22, rail = 1.02;
    j.box('floor', -X, X, -0.1, 0, -Z, Z, d.floor, tiled ? 2.6 : 2.2).box('plaster', -X - t, X + t, H, H + 0.1, -Z - t, Z + t, tiled ? '#e5d8c2' : '#efece4');

    // Walls with holes for the door and the windows. `span` runs from one end of a wall to the other.
    const wall = (side: 'front' | 'left' | 'right' | 'back', holes: [number, number, number, number][]) => {
      const long = side === 'front' || side === 'back' ? X : Z, put = (stuff: Stuff, a: number, b: number, y0: number, y1: number, near: number, far: number, colour: string) => { if (b - a < 0.005) return; const flat = side === 'front' || side === 'back', out = side === 'front' || side === 'right' ? 1 : -1, edge = flat ? Z : X, [p, q] = out > 0 ? [edge + near, edge + far] : [-edge - far, -edge - near]; if (flat) j.box(stuff, a, b, y0, y1, p, q, colour); else j.box(stuff, p, q, y0, y1, a, b, colour); };
      let from = -long; for (const [a, b, y0, y1] of [...holes, [long, long, 0, 0] as [number, number, number, number]]) {
        put('plaster', from, a, 0, H, 0, t, d.wall); if (a < b) { put('plaster', a - 0.03, b + 0.03, 0, y0, 0.001, t, d.wall); put('plaster', a - 0.03, b + 0.03, y1, H, 0.001, t, d.wall); }
        // Panelling up to the rail, in boards a hand and a half wide.
        for (let u = from; u < a - 0.01; u += 0.42) { const e = Math.min(a, u + 0.42); put('wood', u + 0.012, e - 0.012, 0.16, rail - 0.05, -0.018, 0, d.panel); } put('wood', from, a, 0, 0.15, -0.03, 0, d.wood); put('wood', from, a, rail - 0.05, rail, -0.045, 0, d.wood);
        if (a < b) {
          if (y0 > 0.2) { for (let u = a; u < b - 0.01; u += 0.42) put('wood', u + 0.012, Math.min(b, u + 0.42) - 0.012, 0.16, y0 - 0.06, -0.018, 0, d.panel); put('wood', a, b, 0, 0.15, -0.03, 0, d.wood); put('wood', a - 0.1, b + 0.1, y0 - 0.05, y0, -0.12, t, d.wood); }
          put('wood', a - 0.09, a, y0, y1 + 0.09, -0.03, t, d.wood); put('wood', b, b + 0.09, y0, y1 + 0.09, -0.03, t, d.wood); put('wood', a, b, y1, y1 + 0.09, -0.03, t, d.wood);
          const bars = Math.round((b - a) / 0.75); for (let i = 1; i < bars; i++) { const u = a + ((b - a) * i) / bars; put('wood', u - 0.02, u + 0.02, y0, y1, 0.08, 0.12, d.wood); } if (y0 > 0.2) put('wood', a, b, (y0 + y1) / 2 - 0.02, (y0 + y1) / 2 + 0.02, 0.08, 0.12, d.wood);
        }
        from = b;
      }
    };
    wall('front', [[-4.7, -1.9, 0.95, 2.55], [-1, 1, 0, 2.3], [1.9, 4.7, 0.95, 2.55]]); wall('left', [[-0.9, 3, 0.95, 2.55]]); wall('right', []); wall('back', []);
    for (const e of [-1, 1]) { const a = e < 0 ? -1 : 0.01, b = a + 0.99; j.box('wood', a, a + 0.12, 0.02, 2.3, Z + 0.06, Z + 0.12, d.panel).box('wood', b - 0.12, b, 0.02, 2.3, Z + 0.06, Z + 0.12, d.panel).box('wood', a, b, 0.02, 0.3, Z + 0.06, Z + 0.12, d.panel).box('wood', a, b, 2.16, 2.3, Z + 0.06, Z + 0.12, d.panel); k.box(e * 0.1 - 0.015, e * 0.1 + 0.015, 0.9, 1.4, Z, Z + 0.03, '#c9a45a', 'glass'); }
    j.box('cloth', -0.9, 0.9, 0, 0.012, Z - 1.35, Z - 0.15, '#2b2a2a');
    if (d.beams) for (let x = -4.8; x <= 4.9; x += 1.2) j.add('wood', new CylinderGeometry(0.11, 0.11, Z * 2, 14).rotateX(Math.PI / 2).translate(x, H - 0.09, 0), d.wood);
    else { for (const [a, b, p, q] of [[-X, X, Z - 0.1, Z], [-X, X, -Z, -Z + 0.1], [-X, -X + 0.1, -Z, Z], [X - 0.1, X, -Z, Z]]) j.box('wood', a, b, H - 0.14, H, p, q, d.wood); for (const x of [-1.85, 1.85]) j.box('wood', x - 0.09, x + 0.09, H - 0.16, H, -Z, Z, d.wood); }

    // The bar: a panelled front under a thick top, with a brass foot rail.
    const c = COUNTER, L = c.half; j.box('wood', -L, L, 0, c.high - 0.06, c.back + 0.06, c.front - 0.08, d.wood).box('wood', -L - 0.06, L + 0.06, c.high - 0.06, c.high, c.back, c.front, d.wood, 2.4);
    for (let i = 0; i < 8; i++) { const a = -L + 0.06 + (i * (2 * L - 0.12)) / 8, b = a + (2 * L - 0.12) / 8 - 0.06; j.box('wood', a, b, 0.2, 0.9, c.front - 0.08, c.front - 0.06, d.panel).box('wood', a + 0.09, b - 0.09, 0.29, 0.81, c.front - 0.06, c.front - 0.045, d.panel); }
    k.add(new CylinderGeometry(0.022, 0.022, L * 2 - 0.2, 10).rotateZ(Math.PI / 2).translate(0, 0.17, c.front + 0.1), '#c39a4e', 'glass'); for (let x = -L + 0.3; x < L; x += 1.2) k.box(x - 0.015, x + 0.015, 0.02, 0.17, c.front - 0.07, c.front + 0.1, '#c39a4e', 'glass');
    // Behind it: cupboards, shelves of bottles in front of a mirror, and a lit fridge.
    j.box('wood', -L, L, 0, 0.92, -Z, -Z + 0.42, d.wood).box('wood', -L - 0.03, L + 0.03, 0.92, 0.97, -Z, -Z + 0.46, d.wood, 2.4); for (let i = 0; i < 6; i++) { const a = -L + 0.05 + i * 1.095; if (i !== 4) j.box('wood', a, a + 1.02, 0.12, 0.86, -Z + 0.42, -Z + 0.44, d.panel); }
    k.box(-1.35, 1.35, 1.0, 2.38, -Z + 0.005, -Z + 0.02, '#8d9aa0', 'glass'); j.box('wood', -1.45, -1.33, 0.97, 2.5, -Z, -Z + 0.3, d.wood).box('wood', 1.33, 1.45, 0.97, 2.5, -Z, -Z + 0.3, d.wood).box('wood', -1.52, 1.52, 2.44, 2.56, -Z, -Z + 0.34, d.wood);
    for (const [row, y] of [1.36, 1.86].entries()) { j.box('wood', -1.33, 1.33, y - 0.03, y, -Z + 0.02, -Z + 0.27, d.wood); for (let i = 0; i < 17; i++) this.bottle(k, -1.22 + i * 0.152, y, -Z + 0.15, i * 3 + row * 5); } for (let i = 0; i < 9; i++) this.bottle(k, -1.2 + i * 0.152, 0.97, -Z + 0.14, i * 5 + 2);
    for (let i = 0; i < 8; i++) k.add(new CylinderGeometry(0.036, 0.03, 0.12, 12, 1, true).translate(0.35 + (i % 4) * 0.1, 1.03, -Z + 0.12 + (i >> 2) * 0.12), '#dfe8ea', 'glass');
    const sold = Object.keys(bar.menu).map((id) => ITEMS.get(id)!), cold = sold.filter((i) => ['can', 'bottle'].includes(i.kind)); if (cold.length) for (let row = 0; row < 3; row++) for (let i = 0; i < 8; i++) k.within(1.2 + i * 0.118, 0.16 + row * 0.235, -Z + 0.47, 0, () => serve(k, cold[(i + row) % cold.length]));
    k.box(1.13, 2.12, 0.13, 0.15, -Z + 0.42, -Z + 0.52, '#c8d2d6').box(1.13, 2.12, 0.37, 0.385, -Z + 0.42, -Z + 0.52, '#c8d2d6').box(1.13, 2.12, 0.605, 0.62, -Z + 0.42, -Z + 0.52, '#c8d2d6'); const glow = new Mesh(new PlaneGeometry(0.99, 0.72), new MeshBasicMaterial({ color: new Color(1.1, 1.25, 1.35) })); glow.position.set(1.625, 0.5, -Z + 0.425); s.add(glow);
    // Taps, a till, and today's sandwiches under glass.
    k.box(-0.42, 0.1, c.high, c.high + 0.012, -2.12, -1.86, '#7f878a', 'glass'); for (const [i, x] of [-0.34, -0.16, 0.02].entries()) k.pole(x, -2.1, c.high, c.high + 0.3, 0.02, 0xd2d6d8, 12).box(x - 0.012, x + 0.012, c.high + 0.24, c.high + 0.264, -2.1, -1.98, '#d2d6d8', 'glass').box(x - 0.018, x + 0.018, c.high + 0.3, c.high + 0.46, -2.115, -2.085, [d.awning, '#e8c04a', '#1f2428'][i]);
    k.box(-1.98, -1.62, c.high, c.high + 0.07, -2.3, -2.0, '#2b2e30').within(-1.8, c.high + 0.06, -2.12, Math.PI, () => k.box(-0.17, 0.17, 0, 0.26, -0.02, 0.02, '#2b2e30').box(-0.15, 0.15, 0.02, 0.24, 0.02, 0.022, '#9ec3cf', 'glass'));
    const food = sold.filter((i) => ['wrap', 'bag'].includes(i.kind)); k.pole(0.62, -1.98, c.high, c.high + 0.1, 0.05, 0xe8e6df, 16, 0.03); k.add(new CylinderGeometry(0.17, 0.17, 0.012, 24).translate(0.62, c.high + 0.106, -1.98), '#e8e6df'); for (let i = 0; i < 4; i++) k.within(0.62 + Math.cos(i * 1.57) * 0.085, c.high + 0.112, -1.98 + Math.sin(i * 1.57) * 0.085, i * 1.57, () => serve(k, food[i % food.length]));
    for (const x of [-2.4, 2.25]) k.pole(x, -1.95, c.high, c.high + 0.11, 0.028, 0xb3261e, 10, 0.022).pole(x + 0.08, -1.95, c.high, c.high + 0.11, 0.028, 0xe2b32c, 10, 0.022).box(x - 0.12, x - 0.05, c.high, c.high + 0.1, -2.02, -1.9, '#eceae2');

    // Stools, tables and chairs.
    for (const x of STOOLS) { const z = c.front + 0.33; j.add('cloth', new CylinderGeometry(0.19, 0.18, 0.09, 20).translate(x, 0.765, z), d.seat); k.pole(x, z, 0.03, 0.72, 0.025, 0x3a3634, 10); k.add(new CylinderGeometry(0.2, 0.22, 0.03, 20).translate(x, 0.015, z), '#3a3634').add(new TorusGeometry(0.15, 0.012, 6, 20).rotateX(Math.PI / 2).translate(x, 0.3, z), '#c39a4e', 'glass'); }
    TABLES.forEach(([x, z], n) => {
      j.add('wood', new CylinderGeometry(0.46, 0.45, 0.04, 32).translate(x, 0.74, z), d.wood); k.pole(x, z, 0.04, 0.72, 0.045, 0x2f2b29, 12); k.add(new CylinderGeometry(0.26, 0.29, 0.04, 24).translate(x, 0.02, z), '#2f2b29').pole(x + 0.05, z, 0.76, 0.84, 0.025, 0xd9dcdc, 10, 0.022); k.box(x - 0.09, x - 0.01, 0.76, 0.87, z - 0.03, z + 0.03, d.seat);
      for (const a0 of CHAIRS) {
        const a = a0 + n, cx = x + Math.sin(a) * 0.78, cz = z + Math.cos(a) * 0.78, turn = (g: BufferGeometry) => g.rotateY(a).translate(cx, 0, cz), leg = (lx: number, lz: number, top: number) => j.add('wood', turn(new BoxGeometry(0.035, top, 0.035).translate(lx, top / 2, lz)), d.wood);
        j.add('cloth', turn(new BoxGeometry(0.42, 0.06, 0.42).translate(0, 0.465, 0)), d.seat).add('wood', turn(new BoxGeometry(0.42, 0.035, 0.42).translate(0, 0.42, 0)), d.wood); leg(-0.18, -0.18, 0.42); leg(0.18, -0.18, 0.42); leg(-0.18, 0.18, 0.9); leg(0.18, 0.18, 0.9); for (const y of [0.64, 0.76, 0.87]) j.add('wood', turn(new BoxGeometry(0.4, 0.06, 0.022).translate(0, y, 0.185)), d.wood);
      }
    });
    // Lamps over the bar and the tables.
    const lamp = (x: number, z: number, y: number) => {
      k.pole(x, z, y + 0.2, H, 0.006, 0x1d1c1b, 6); const shade = new Mesh(new LatheGeometry([[0.03, 0.2], [0.05, 0.19], [0.13, 0.1], [0.17, 0]].map(([r, h]) => new Vector2(r, h)), 24), new MeshStandardMaterial({ color: d.beams ? '#54301e' : '#22302a', roughness: 0.45, metalness: 0.3, side: DoubleSide })); shade.position.set(x, y, z);
      const bulb = new Mesh(new SphereGeometry(0.045, 12, 8), new MeshBasicMaterial({ color: new Color(9, 6, 3) })); bulb.position.set(x, y + 0.07, z); s.add(shade, bulb);
    };
    for (const x of [-2.2, 0, 2.2]) lamp(x, -1.98, 2.12); for (const [x, z] of TABLES.slice(0, 2)) lamp(x, z, 1.95);
    for (const [x, y, z, power] of [[-1.6, 2, -1.75, 7], [1.6, 2, -1.75, 7], [3.7, 1.85, 1.5, 6]]) { const p = new PointLight(0xffbe7a, power, 7, 1.7); p.position.set(x, y, z); this.lamps.push(p); s.add(p); }
    // What is for sale, and where else there is to play.
    const board = (x: number, title: string, menu: Record<string, number>) => { const m = panel(1.45, 1.25, chalk(title, menu, house.currency), 0.12); m.position.set(x, 1.86, -Z + 0.035); s.add(m); j.box('wood', x - 0.78, x + 0.78, 1.18, 2.54, -Z, -Z + 0.03, d.wood); }, all = Object.entries(bar.menu), eats = Object.fromEntries(all.filter(([id]) => (ITEMS.get(id)!.food ?? 0) > 2)), drinks = Object.fromEntries(all.filter(([id]) => (ITEMS.get(id)!.food ?? 0) <= 2)); board(-2.4, 'Food', eats); board(2.4, 'Drinks', drinks);
    const frame = (id: string, z: number, y: number, w: number) => { const h = (w * 9) / 16, m = new Mesh(new PlaneGeometry(w, h), new MeshStandardMaterial({ map: picture(`menu/${id}-view.webp`, true, false), roughness: 0.35 })); m.position.set(X - 0.045, y, z); m.rotation.y = -Math.PI / 2; s.add(m); j.box('wood', X - 0.04, X, y - h / 2 - 0.05, y + h / 2 + 0.05, z - w / 2 - 0.05, z + w / 2 + 0.05, d.wood); }, rest = CARDS.filter((o) => o.id !== course).map((o) => o.id);
    frame(course, 0.6, 1.95, 1.9); frame(rest[course.length % rest.length], 2.6, 1.95, 1.1); frame(rest[(course.length + 3) % rest.length], -1.4, 1.95, 1.1);

    s.add(k.build(), ...j.build(materials));
    // The land outside, beyond the panes.
    // A picture drawn on the card is kept top row first under WebGPU.
    if (engine.gpu) { this.outside.texture.repeat.y = -1; this.outside.texture.offset.y = 1; }
    const view = new MeshBasicMaterial({ map: this.outside.texture }), front = new Mesh(new PlaneGeometry(17, 8.5), view), left = new Mesh(new PlaneGeometry(17, 8.5), view); front.position.set(0, 1.75, Z + 1.6); front.rotation.y = Math.PI; left.position.set(-X - 1.6, 1.75, 1.5); left.rotation.y = Math.PI / 2; s.add(front, left);
    const l = this.light; l.position.set(-6, 5.2, 6.5); l.target.position.set(0, 0, 0); l.castShadow = true; l.shadow.mapSize.set(1536, 1536); const e = l.shadow.camera; e.left = e.bottom = -7.5; e.right = e.top = 7.5; e.near = 0.5; e.far = 22; l.shadow.bias = -0.0006; l.shadow.normalBias = 0.02; l.shadow.radius = 2; s.add(l, l.target, new HemisphereLight(0xdfe8f2, 0x8a6a4a, 0.55));
  }

  private bottle(k: Kit, x: number, y: number, z: number, n: number): void {
    const tint = ['#7a3b12', '#1f4a2c', '#b8691c', '#cfd8d8', '#2a1a10', '#8a1c22', '#3a5f7a', '#c9a23a'][n % 8], tall = 0.22 + (n % 4) * 0.022, r = 0.032 + (n % 3) * 0.004;
    k.add(new LatheGeometry([[0.001, 0], [r, 0.003], [r, tall * 0.62], [0.013, tall * 0.8], [0.013, tall]].map(([a, b]) => new Vector2(a, b)), 12).translate(x, y, z), tint, 'glass').add(new CylinderGeometry(r + 0.0008, r + 0.0008, tall * 0.28, 12, 1, true).translate(x, y + tall * 0.33, z), ['#efe6cf', '#1b1b1b', '#e8d9a8', '#c9402c'][n % 4]).add(new CylinderGeometry(0.0145, 0.0145, 0.03, 10).translate(x, y + tall, z), n % 2 ? '#1b1b1b' : '#c39a4e');
  }

  /** Takes the picture the windows show, from just outside the door. */
  lookOut(renderer: Painter, scene: Scene, bar: Bar, hide: Object3D[]): void {
    const cam = new PerspectiveCamera(78, 2, 0.1, 60000), was = renderer.getRenderTarget(), seen = hide.map((o) => o.visible); cam.layers.enable(1); cam.position.set(bar.x + bar.out[0] * 3, bar.y + 1.75, bar.z + bar.out[1] * 3); cam.lookAt(bar.x + bar.out[0] * 40, bar.y + 1.4, bar.z + bar.out[1] * 40); cam.updateMatrixWorld();
    hide.forEach((o) => { o.visible = false; }); renderer.setRenderTarget(this.outside); renderer.render(scene, cam); renderer.setRenderTarget(was); hide.forEach((o, i) => { o.visible = seen[i]; });
  }
  /** Puts something on the bar for a moment. */
  put(id: string, seconds = 1.3): void { const g = serving(id); if (!g) return; g.position.set(0.28 + Math.random() * 0.1, COUNTER.high, COUNTER.front - 0.16); this.scene.add(g); this.served.push({ group: g, until: this.now + seconds }); }
  update(dt: number): void { this.now += dt; for (const o of [...this.served]) if (this.now > o.until) { this.scene.remove(o.group); o.group.traverse((m) => { if (m instanceof Mesh) { m.geometry.dispose(); m.material.dispose(); } }); this.served.splice(this.served.indexOf(o), 1); } }
  dispose(): void {
    this.scene.traverse((o) => { if (o instanceof Mesh && !o.userData.keep) { o.geometry.dispose(); for (const m of [o.material].flat() as MeshStandardMaterial[]) { m.map?.dispose(); m.dispose(); } } });
    for (const t of this.textures) t.dispose(); this.env.dispose(); this.outside.depthTexture?.dispose(); this.outside.dispose(); this.light.shadow.map?.dispose();
  }
}
