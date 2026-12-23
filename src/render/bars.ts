import { CanvasTexture, CylinderGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import type { Bar, Decor } from '../course/bars';
import { BAY, WIDE, houseOf } from '../course/bars';
import type { Course } from '../course/course';
import { Kit } from '../courses/kit';
import { ITEMS } from '../physics/refreshment';
import { serve } from './serving';

const FONT = `'Archivo Variable', system-ui, sans-serif`;
/** A painted or chalked panel `w` by `h` metres that faces +z. */
export function panel(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, glow = 0): Mesh {
  const c = document.createElement('canvas'), k = Math.min(320, 640 / w, 640 / h); c.width = Math.round(w * k); c.height = Math.round(h * k); draw(c.getContext('2d')!, c.width, c.height);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; const m = new MeshStandardMaterial({ map: t, roughness: 0.85 }); if (glow) { m.emissive.set(0xffffff); m.emissiveMap = t; m.emissiveIntensity = glow; }
  return new Mesh(new PlaneGeometry(w, h), m);
}
/** Lettering across the middle of a panel, as large as fits. */
export function letter(g: CanvasRenderingContext2D, text: string, x: number, y: number, wide: number, tall: number, colour: string, weight = 800): void {
  g.fillStyle = colour; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `${weight} ${tall}px ${FONT}`; const w = g.measureText(text).width; if (w > wide) g.font = `${weight} ${(tall * wide) / w}px ${FONT}`; g.fillText(text, x, y);
}
/** The menu in chalk, with prices, for a wall or an easel. */
export function chalk(title: string, menu: Record<string, number>, currency: string, most = 8): (g: CanvasRenderingContext2D, w: number, h: number) => void {
  return (g, w, h) => {
    g.fillStyle = '#1d2422'; g.fillRect(0, 0, w, h); for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(230,235,225,${0.012 + Math.random() * 0.02})`; g.fillRect(Math.random() * w, Math.random() * h, w * 0.3 * Math.random(), 2 + Math.random() * 9); }
    letter(g, title, w / 2, h * 0.1, w * 0.86, h * 0.1, '#f3efe2'); g.fillStyle = 'rgba(243,239,226,.55)'; g.fillRect(w * 0.08, h * 0.175, w * 0.84, 2);
    const rows = Object.entries(menu).slice(0, most), step = (h * 0.74) / rows.length, size = Math.min(step * 0.62, w * 0.075);
    rows.forEach(([id, price], i) => {
      const y = h * 0.215 + step * (i + 0.5), cost = `${currency}${price % 1 ? price.toFixed(2) : price}`, name = ITEMS.get(id)!.name; g.font = `600 ${size}px ${FONT}`; g.textBaseline = 'middle'; g.fillStyle = '#f3d27a'; g.textAlign = 'right'; g.fillText(cost, w * 0.93, y); const room = w * 0.84 - g.measureText(cost).width - w * 0.04;
      g.fillStyle = '#eeeadd'; g.textAlign = 'left'; const wide = g.measureText(name).width; if (wide > room) g.font = `600 ${(size * room) / wide}px ${FONT}`; g.fillText(name, w * 0.07, y);
    });
  };
}
/** Canvas on a frame: stripes running down from the wall, and a front edge for the name. */
function awning(k: Kit, d: Decor, wide: number, y: number, from: number, out: number, drop: number): void {
  const n = Math.round(wide / 0.32), s = wide / n, x0 = -wide / 2;
  for (let i = 0; i < n; i++) {
    const a = x0 + i * s, b = a + s, c = i % 2 ? '#f1ece0' : d.awning, far = from + out, low = y - drop;
    k.faces([[[a, low, far], [b, low, far], [b, y, from], [a, y, from]], [[b, low - 0.012, far], [a, low - 0.012, far], [a, y - 0.012, from], [b, y - 0.012, from]]], c);
  }
  k.box(x0, -x0, y - drop - 0.3, y - drop, from + out - 0.02, from + out, d.awning);
  for (const e of [x0 + 0.02, -x0 - 0.02]) k.faces([[[e, y - drop, from + out], [e, y, from], [e, y - drop, from]], [[e, y - drop, from], [e, y, from], [e, y - drop, from + out]]], d.awning);
}

/** The doors and serving windows, seen from outside. */
export function createBars(course: Course): Group {
  const group = new Group(), house = houseOf(course.data.id); if (!house) return group;
  for (const b of course.bars) {
    const out = b.stand ?? 0, k = new Kit().at(b.x + b.out[0] * out, b.y, b.z + b.out[1] * out, b.yaw), d = house.decor, put = (m: Mesh, x: number, y: number, z: number, tilt = 0) => { m.position.set(x, y, z + out); m.rotation.x = tilt; const g = new Group(); g.position.set(b.x, b.y, b.z); g.rotation.y = b.yaw; m.castShadow = false; m.receiveShadow = true; g.add(m); group.add(g); };
    const sign = (wide: number, y: number, z: number) => put(panel(wide, 0.26, (g, w, h) => { g.fillStyle = d.awning; g.fillRect(0, 0, w, h); letter(g, b.name, w / 2, h * 0.54, w * 0.94, h * 0.66, '#f6f1e4'); }), 0, y, z);
    if (b.kind === 'room') {
      const w = WIDE.room / 2;
      if (out) k.box(-w - 0.13, w + 0.13, -0.9, 2.72, -out - 0.05, -0.02, d.wall).box(-w - 0.2, w + 0.2, 2.72, 2.84, -out - 0.05, 0.06, d.wood);
      // A stoop deep enough for uneven ground, a frame, and two glazed leaves.
      k.box(-w - 0.35, w + 0.35, -0.9, 0.05, -0.05, 1.15, '#b7aea0').box(-0.75, 0.75, 0.05, 0.065, 0.25, 0.95, '#3a3430');
      k.box(-w - 0.13, w + 0.13, 0.02, 2.5, -0.02, 0.05, d.wood).box(-w - 0.02, w + 0.02, 2.2, 2.4, 0.05, 0.07, '#2a3238', 'glass');
      for (const s of [-1, 1]) {
        const a = s < 0 ? -w : 0.02, e = a + w - 0.02; k.box(a, e, 0.07, 2.16, 0.05, 0.1, d.panel).box(a + 0.13, e - 0.13, 0.34, 2.03, 0.1, 0.106, '#33291c', 'glass').box(a + 0.13, e - 0.13, 1.16, 1.2, 0.1, 0.12, d.panel);
        k.box(s * 0.1 - 0.015, s * 0.1 + 0.015, 0.85, 1.35, 0.14, 0.17, '#c9a45a', 'glass').box(s * 0.1 - 0.015, s * 0.1 + 0.015, 0.88, 0.91, 0.1, 0.16, '#c9a45a', 'glass').box(s * 0.1 - 0.015, s * 0.1 + 0.015, 1.29, 1.32, 0.1, 0.16, '#c9a45a', 'glass');
        // A lamp and a pot plant either side.
        k.box(s * (w + 0.4) - 0.07, s * (w + 0.4) + 0.07, 1.85, 2.15, 0.0, 0.16, '#26282a').box(s * (w + 0.4) - 0.05, s * (w + 0.4) + 0.05, 1.89, 2.09, 0.03, 0.166, '#ffe2a8');
        k.add(new CylinderGeometry(0.24, 0.17, 0.46, 12).translate(s * (w + 0.62), 0.28, 0.42), '#8d5a3f');
        for (let i = 0; i < 26; i++) { const a = i * 2.4, r = 0.05 + (i % 5) * 0.025, t = 0.5 + (i % 7) * 0.035; k.faces([[[s * (w + 0.62) + Math.cos(a) * r * 0.4, 0.5, 0.42 + Math.sin(a) * r * 0.4], [s * (w + 0.62) + Math.cos(a) * (r + 0.13) - Math.sin(a) * 0.035, 0.5 + t * 0.55, 0.42 + Math.sin(a) * (r + 0.13) + Math.cos(a) * 0.035], [s * (w + 0.62) + Math.cos(a) * (r + 0.2), 0.5 + t * 0.85, 0.42 + Math.sin(a) * (r + 0.2)]], [[s * (w + 0.62) + Math.cos(a) * (r + 0.2), 0.5 + t * 0.85, 0.42 + Math.sin(a) * (r + 0.2)], [s * (w + 0.62) + Math.cos(a) * (r + 0.13) + Math.sin(a) * 0.035, 0.5 + t * 0.55, 0.42 + Math.sin(a) * (r + 0.13) - Math.cos(a) * 0.035], [s * (w + 0.62) + Math.cos(a) * r * 0.4, 0.5, 0.42 + Math.sin(a) * r * 0.4]]], i % 3 ? '#4d7038' : '#648a44'); }
      }
      awning(k, d, 3.1, 2.95, 0.02, 1.25, 0.4); sign(2.9, 2.4, 1.275);
    } else {
      const w = WIDE.window / 2, front = BAY;
      k.box(-w, w, -0.9, 1, 0, front - 0.06, d.panel).box(-w - 0.02, w + 0.02, -0.9, 0.12, 0, front - 0.03, d.wood);
      for (let i = 0; i <= 6; i++) { const x = -w + (i * 2 * w) / 6; k.box(x - 0.02, x + 0.02, 0.12, 1, front - 0.06, front - 0.045, d.wood); }
      k.box(-w - 0.06, w + 0.06, 1, 1.05, 0.72, front + 0.2, d.wood).box(-w, w, 1, 1.005, 0.02, 0.72, '#2d2a26');
      for (const s of [-1, 1]) k.box(s < 0 ? -w : w - 0.09, s < 0 ? -w + 0.09 : w, 1, 2.52, 0, front - 0.03, d.panel);
      k.box(-w - 0.08, w + 0.08, 2.52, 2.66, -0.02, front + 0.05, d.wood).box(-w + 0.09, w - 0.09, 1, 2.52, 0.0, 0.03, d.wall).box(-w + 0.09, w - 0.09, 2.36, 2.52, front - 0.12, front - 0.05, d.wood);
      // Stock on the shelves, and a few things on the counter.
      const sold = Object.keys(b.menu).map((id) => ITEMS.get(id)!), tins = sold.filter((i) => ['can', 'bottle', 'cup', 'bag'].includes(i.kind));
      for (const [row, y] of [1.42, 1.78].entries()) { k.box(-w + 0.12, 0.1, y - 0.03, y, 0.03, 0.2, d.wood); for (let i = 0; i < 9; i++) k.within(-w + 0.22 + i * 0.145, y, 0.12, i, () => serve(k, tins[(i + row * 3) % tins.length])); }
      for (const [i, x] of [-1.15, -1, -0.86].entries()) k.within(x, 1.05, 0.98, 0.4 * i, () => serve(k, sold[i % sold.length])); k.box(0.98, 1.24, 1.05, 1.32, 0.78, 1, '#35383a').box(1.0, 1.22, 1.12, 1.28, 1, 1.004, '#9ec3cf', 'glass');
      put(panel(1.12, 0.84, chalk(b.name, b.menu, house.currency)), 0.76, 1.78, 0.045);
      awning(k, d, 3.3, 2.66, front - 0.03, 0.85, 0.24); sign(2.6, 2.27, front + 0.83);
    }
    // A chalkboard on the grass says what this is from a distance.
    const e = b.kind === 'room' ? 2.35 : 2.15; k.within(e, 0, 1.35, -0.25, () => { k.box(-0.3, 0.3, 0.02, 1.02, -0.03, 0, d.wood); k.box(-0.3, -0.26, 0, 1, -0.38, -0.34, d.wood).box(0.26, 0.3, 0, 1, -0.38, -0.34, d.wood); });
    const easel = panel(0.52, 0.86, (g, w, h) => { g.fillStyle = '#1d2422'; g.fillRect(0, 0, w, h); letter(g, 'FOOD', w / 2, h * 0.2, w * 0.8, h * 0.2, '#f3efe2'); letter(g, 'COLD', w / 2, h * 0.47, w * 0.8, h * 0.17, '#f3d27a'); letter(g, 'DRINKS', w / 2, h * 0.65, w * 0.8, h * 0.17, '#f3d27a'); letter(g, b.kind === 'room' ? 'Come in' : 'Order here', w / 2, h * 0.88, w * 0.7, h * 0.09, '#eeeadd', 600); });
    const g = new Group(); g.position.set(b.x, b.y, b.z); g.rotation.y = b.yaw; const h = new Group(); h.position.set(e, 0.54, 1.355 + out); h.rotation.y = -0.25; h.add(easel); g.add(h); group.add(g);
    group.add(k.build());
  }
  return group;
}
export type { Bar };
