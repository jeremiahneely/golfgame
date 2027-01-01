import { BufferAttribute, BufferGeometry, CanvasTexture, CylinderGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, type Object3D } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Gate, GateKind } from '../course/loop';

/** How many gates stand at once: the one to drive through, and a glimpse of where to go after it. */
const SHOWN = 3;
/** Height of the cloth's lower edge, clear of the roof of a cart, and how deep it hangs. */
const CLEAR = 2.35, DEEP = 0.72;
const POST = 0.07;
/** What each kind says on its cloth, the colours of the cloth and the writing, in the order of the strips on the sheet. */
const LOOKS: Record<GateKind, [string, string, string]> = {
  start: ['START', '#1f8a4c', '#ffffff'], path: ['', '#f4f3ec', '#14201b'], leave: ['PATH ENDS', '#ff9a1f', '#1d1204'],
  join: ['PATH RESUMES', '#ff9a1f', '#1d1204'], grass: ['', '#ff9a1f', '#1d1204'], finish: ['FINISH', 'checks', '#ffffff'],
};
const KINDS = Object.keys(LOOKS) as GateKind[], WIDE = 1024, TALL = 160;

/** The gates of a time trial. Each is two posts and a cloth between them, and they move on ahead of the cart as it goes through. */
export class Gates {
  readonly group = new Group();
  private readonly spots: { frame: Mesh; cloth: Mesh }[] = [];
  private readonly cloths = new Map<GateKind, BufferGeometry>();
  private readonly sheet: CanvasTexture; private readonly cloth: MeshStandardMaterial; private readonly faint: MeshStandardMaterial; private readonly post: MeshStandardMaterial;
  /** The posts of a gate, by half its width. */
  private readonly posts = new Map<number, BufferGeometry>();

  constructor(private readonly scene: Object3D) {
    this.sheet = print(); this.group.userData.moves = true;
    // A little light of its own keeps the cloth readable in shade and after dark.
    const cloth = (shine: number) => new MeshStandardMaterial({ map: this.sheet, emissiveMap: this.sheet, emissive: 0xffffff, emissiveIntensity: shine, roughness: 0.8, side: DoubleSide });
    this.cloth = cloth(0.45); this.faint = cloth(0.12); this.post = new MeshStandardMaterial({ color: 0xf4f3ec, roughness: 0.45 });
    KINDS.forEach((k, i) => {
      // Two faces, so that the words read the right way round from either side.
      const both = [0, Math.PI].map((turn) => { const g = new PlaneGeometry(2, DEEP), uv = g.getAttribute('uv') as BufferAttribute; for (let n = 0; n < uv.count; n++) uv.setY(n, 1 - (i + 1 - uv.getY(n)) / KINDS.length); g.translate(0, CLEAR + DEEP / 2, 0.02); g.rotateY(turn); return g; });
      this.cloths.set(k, mergeGeometries(both));
    });
    for (let i = 0; i < SHOWN; i++) {
      const frame = new Mesh(this.pair(1), this.post), cloth = new Mesh(this.cloths.get('path'), i ? this.faint : this.cloth); for (const m of [frame, cloth]) { m.layers.set(1); m.castShadow = false; m.receiveShadow = false; m.visible = false; this.group.add(m); } this.spots.push({ frame, cloth });
    }
    scene.add(this.group);
  }

  /** Stands up the gates from the `next`th on. */
  show(gates: readonly Gate[], next: number): void {
    this.spots.forEach(({ frame, cloth }, i) => {
      const g = gates[next + i]; frame.visible = cloth.visible = !!g; if (!g) return; cloth.geometry = this.cloths.get(g.kind)!;
      for (const m of [frame, cloth]) { m.position.set(g.x, g.y, g.z); m.rotation.y = Math.atan2(g.ux, g.uz) + Math.PI; }
      cloth.scale.x = g.half; frame.geometry = this.pair(g.half);
    });
  }
  private pair(half: number): BufferGeometry {
    let g = this.posts.get(half); if (!g) this.posts.set(half, g = mergeGeometries([-half, half].map((x) => { const p = new CylinderGeometry(POST, POST, CLEAR + DEEP + 0.35, 10); p.translate(x, (CLEAR + DEEP - 0.25) / 2, 0); return p; }))); return g;
  }
  dispose(): void { this.scene.remove(this.group); this.posts.forEach((g) => g.dispose()); this.cloths.forEach((g) => g.dispose()); for (const m of [this.cloth, this.faint, this.post]) m.dispose(); this.sheet.dispose(); }
}

/** All the cloths on one sheet, a strip for each kind. */
function print(): CanvasTexture {
  const c = document.createElement('canvas'); c.width = WIDE; c.height = TALL * KINDS.length; const g = c.getContext('2d')!; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 ${TALL * 0.66}px 'Archivo Variable', system-ui, sans-serif`;
  KINDS.forEach((k, i) => {
    const [text, ground, ink] = LOOKS[k], y = i * TALL, size = TALL / 4;
    if (ground === 'checks') { for (let a = 0; a * size < WIDE; a++) for (let b = 0; b < 4; b++) { g.fillStyle = (a + b) % 2 ? '#111' : '#f4f3ec'; g.fillRect(a * size, y + b * size, size, size); } g.fillStyle = '#111'; g.fillRect(WIDE * 0.24, y + 14, WIDE * 0.52, TALL - 28); }
    else { g.fillStyle = ground; g.fillRect(0, y, WIDE, TALL); }
    g.fillStyle = g.strokeStyle = ink;
    // A gate along the way says nothing: three arrowheads point on through it.
    if (!text) { g.lineWidth = 20; g.lineJoin = 'miter'; for (const x of [0.25, 0.5, 0.75]) { g.beginPath(); g.moveTo(WIDE * x - 62, y + TALL * 0.72); g.lineTo(WIDE * x, y + TALL * 0.3); g.lineTo(WIDE * x + 62, y + TALL * 0.72); g.stroke(); } }
    else g.fillText(text, WIDE / 2, y + TALL * 0.54, WIDE * 0.92);
  });
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; return t;
}
