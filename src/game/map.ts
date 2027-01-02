import type { Course } from '../course/course';
import type { Point } from '../course/shapes';
import { YARD } from '../physics/types';
import type { Spot } from './caddie';

/** What part of the course is shown: its middle, pixels per metre, and which way is up. */
export interface View { x: number; z: number; k: number; sin: number; cos: number; w: number; h: number }
export interface MapMarks {
  ball: Spot; target: Spot; dots: { x: number; z: number; wet: boolean }[]; path: Spot[] | null;
  /** Where the golfer is, when away from the ball. */
  me: Spot | null;
}

/** The yardage book: the hole from above with the green at the top, or the green with its contours. */
export class YardageMap {
  readonly canvas = document.createElement('canvas');
  private readonly base = document.createElement('canvas');
  private baseKey = '';
  private view: View = { x: 0, z: 0, k: 1, sin: 0, cos: 1, w: 1, h: 1 };
  onPick: ((p: Spot) => void) | null = null;

  constructor(private readonly course: Course) {
    this.canvas.className = 'map';
    this.canvas.addEventListener('pointerdown', (e) => {
      const r = this.canvas.getBoundingClientRect(), v = this.view;
      this.onPick?.(ground(v, ((e.clientX - r.left) / r.width) * v.w, ((e.clientY - r.top) / r.height) * v.h));
    });
  }

  /** Turns the hole so play runs up the page, or across it from left to right on a screen that is wide and low, then fits everything that matters into it. */
  private frame(w: number, h: number, marks: MapMarks, close: boolean, across: boolean): View {
    const c = this.course, g = c.greenCentre, from = marks.ball, d = Math.hypot(g.x - from.x, g.z - from.z) || 1;
    const ux = (g.x - from.x) / d, uz = (g.z - from.z) / d, [sin, cos] = close ? [0, 1] : across ? [uz, ux] : [ux, -uz];
    const points = close ? [g, from] : [g, from, ...Array.from({ length: 12 }, (_, i) => c.hole.toward(from, (d * i) / 6)), ...(marks.me ? [marks.me] : [])];
    const right = points.map((p) => p.x * cos + p.z * sin), down = points.map((p) => -p.x * sin + p.z * cos), pad = close ? 4 : 24;
    const span = (v: number[], least: number): [number, number] => { const lo = Math.min(...v) - pad, hi = Math.max(...v) + pad; return [(lo + hi) / 2, Math.max(least, hi - lo)]; };
    const [u, width] = span(right, close ? 38 : 60), [v, height] = span(down, close ? 38 : 60);
    return { x: u * cos - v * sin, z: u * sin + v * cos, k: Math.min(w / width, h / height), sin, cos, w, h };
  }

  draw(width: number, height: number, marks: MapMarks, across = false): void {
    const { ball, target } = marks, c = this.course, pin = c.pin, close = !marks.me && Math.hypot(ball.x - pin.x, ball.z - pin.z) < 32;
    const v = this.view = this.frame(width, height, marks, close, across), at = (p: Spot) => screen(v, p);
    const dpr = Math.min(2, devicePixelRatio);
    this.canvas.width = Math.round(width * dpr); this.canvas.height = Math.round(height * dpr); this.canvas.style.width = `${width}px`; this.canvas.style.height = `${height}px`;
    const key = [width, height, v.x.toFixed(1), v.z.toFixed(1), v.k.toFixed(3), v.sin.toFixed(3)].join();
    if (key !== this.baseKey) { paintGround(this.course, this.base, v, close, close ? dpr : 1); this.baseKey = key; }
    const g = this.canvas.getContext('2d')!; g.scale(dpr, dpr);
    g.drawImage(this.base, 0, 0, width, height);
    g.font = across ? '700 14px "Archivo Variable", sans-serif' : '600 11px "Archivo Variable", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const b = at(ball), t = at(target), p = at(pin);
    if (!close) {
      // Distance arcs from the ball, up the line of the shot.
      const far = Math.hypot(ball.x - pin.x, ball.z - pin.z) / YARD, a = Math.atan2(t.y - b.y, t.x - b.x), step = far > 260 ? 50 : far > 90 ? 25 : 10, open = far > 260 ? 0.2 : 0.28;
      for (let d = far > 90 ? 50 : 20; d < Math.min(far + 30, 330); d += step) {
        const r = d * YARD * v.k;
        g.strokeStyle = 'rgba(255,255,255,.34)'; g.lineWidth = 1; g.beginPath(); g.arc(b.x, b.y, r, a - open, a + open); g.stroke();
        g.fillStyle = 'rgba(255,255,255,.9)'; g.fillText(String(d), b.x + Math.cos(a + open + 0.04) * r + 6, b.y + Math.sin(a + open + 0.04) * r);
      }
    }
    g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 1.5; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(b.x, b.y); g.lineTo(t.x, t.y); g.stroke(); g.setLineDash([]);
    if (marks.path && marks.path.length > 2) { g.strokeStyle = '#ffd34d'; g.lineWidth = 2; g.beginPath(); marks.path.forEach((q, i) => { const s = at(q); if (i) g.lineTo(s.x, s.y); else g.moveTo(s.x, s.y); }); g.stroke(); }
    for (const d of marks.dots) { const s = at(d); g.fillStyle = d.wet ? '#ff6b52' : 'rgba(255,255,255,.92)'; g.beginPath(); g.arc(s.x, s.y, 2.4, 0, 7); g.fill(); }
    g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(t.x, t.y, 7, 0, 7); g.stroke();
    g.strokeStyle = '#141a14'; g.lineWidth = 2; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x, p.y - 15); g.stroke();
    g.fillStyle = '#d5362b'; g.beginPath(); g.moveTo(p.x, p.y - 15); g.lineTo(p.x + 10, p.y - 11.5); g.lineTo(p.x, p.y - 8); g.fill();
    g.fillStyle = '#fff'; g.strokeStyle = '#141a14'; g.lineWidth = 1.5; g.beginPath(); g.arc(b.x, b.y, 4.5, 0, 7); g.fill(); g.stroke();
    if (marks.me) { const s = at(marks.me); g.fillStyle = '#ff5a33'; g.beginPath(); g.arc(s.x, s.y, 5.5, 0, 7); g.fill(); g.stroke(); }
  }
}

/** Paints the ground of `v`, and all that stands on it, into `into`. Contours are left off where they would be too fine to read. */
export function paintGround(course: Course, into: HTMLCanvasElement, v: View, close: boolean, dpr: number, contours = true): void {
  const W = into.width = Math.round(v.w * dpr), H = into.height = Math.round(v.h * dpr);
  const ctx = into.getContext('2d')!, img = ctx.createImageData(W, H), f = course.fields, grad = { x: 0, y: 0, z: 0 };
  const step = close ? 0.05 : 0.5;
  for (let j = 0, o = 0; j < H; j++) for (let i = 0; i < W; i++, o += 4) {
    const { x, z } = ground(v, i / dpr, j / dpr);
    const green = f.green.bilinear(x, z), h = course.height(x, z);
    let c = [88, 116, 60];
    const dry = f.dry.bilinear(x, z);
    c = [88 + 70 * dry, 116 + 22 * dry, 60 + 36 * dry];
    const waste = f.waste.bilinear(x, z), rock = waste > 0.1 ? course.stony(x, z) : 0; if (waste > 0.1) c = [c[0] + (196 - 76 * rock - c[0]) * waste, c[1] + (170 - 58 * rock - c[1]) * waste, c[2] + (132 - 32 * rock - c[2]) * waste];
    const tall = Math.min(1, course.tall(x, z) / 0.45); if (tall > 0) c = [c[0] + (168 - c[0]) * tall, c[1] + (142 - c[1]) * tall, c[2] + (86 - c[2]) * tall];
    if (f.path.bilinear(x, z) > 0) c = f.tarmac.bilinear(x, z) > 0.5 ? [112, 112, 114] : [196, 188, 170];
    if (f.fairway.bilinear(x, z) > 0) c = [112, 148, 78];
    if (green > -1.4) c = [122, 160, 88];
    if (f.tee.bilinear(x, z) > 0) c = [122, 160, 88];
    if (green > 0) c = [156, 192, 116];
    if (f.sand.bilinear(x, z) > 0) c = [232, 216, 178];
    const wet = f.water.bilinear(x, z) > 0;
    if (wet) c = [70, 116, 142];
    course.gradient(x, z, grad);
    let l = wet ? 1 : 1 + Math.max(-0.4, Math.min(0.4, (grad.x * 0.9 + grad.z * -0.6) * (close ? 2.2 : 1.4)));
    // Contour every 5 cm on the green, 50 cm elsewhere.
    if (contours && !wet && (!close || green > -1.4)) {
      const s = Math.hypot(grad.x, grad.z), near = Math.abs(h / step - Math.round(h / step)) * step;
      if (s < 0.5 && near < (s / v.k / dpr) * 0.75) l *= close ? 0.78 : 0.87;
    }
    img.data[o] = c[0] * l; img.data[o + 1] = c[1] * l; img.data[o + 2] = c[2] * l; img.data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0); ctx.scale(dpr, dpr);
  const shape = (points: readonly Point[]) => { ctx.beginPath(); points.forEach(([x, z], i) => { const s = screen(v, { x, z }); if (i) ctx.lineTo(s.x, s.y); else ctx.moveTo(s.x, s.y); }); };
  for (const d of course.data.decks) { shape(d.line); ctx.lineWidth = d.width * v.k; ctx.strokeStyle = d.kind === 'grass' ? '#74985a' : d.kind === 'road' ? '#707072' : '#b7a98f'; ctx.stroke(); }
  ctx.fillStyle = '#5d5148';
  for (const h of course.data.homes ?? []) { ctx.fillStyle = h.roof; for (const [t, , u0, u1, v0, v1] of h.blocks) { const c = Math.cos(t), s = Math.sin(t); shape([[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(([u, w]): Point => [u * c - w * s, u * s + w * c])); ctx.closePath(); ctx.fill(); } }
  ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(96,74,52,.7)'; ctx.beginPath(); for (const [ax, az, bx, bz] of course.data.fences ?? []) { const a = screen(v, { x: ax, z: az }), b = screen(v, { x: bx, z: bz }); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); } ctx.stroke();
  for (const p of course.data.pools ?? []) { ctx.fillStyle = '#5fb4cf'; shape(p.outline); ctx.closePath(); ctx.fill(); }
  ctx.fillStyle = '#5d5148'; ctx.strokeStyle = 'rgba(20,24,20,.55)'; ctx.lineWidth = 1;
  for (const b of course.data.buildings) { shape(b.outline); ctx.closePath(); ctx.fill(); ctx.stroke(); }
  for (const t of course.data.trees) {
    const s = screen(v, { x: t[0], z: t[1] });
    ctx.fillStyle = t[4] ? 'rgba(40,66,40,.88)' : 'rgba(62,92,44,.85)';
    ctx.beginPath(); ctx.arc(s.x, s.y, t[3] * v.k, 0, 7); ctx.fill();
  }
}

export function ground(v: View, px: number, py: number): Spot {
  const u = (px - v.w / 2) / v.k, d = (py - v.h / 2) / v.k;
  return { x: v.x + u * v.cos - d * v.sin, z: v.z + u * v.sin + d * v.cos };
}
export function screen(v: View, p: Spot): { x: number; y: number } {
  const x = p.x - v.x, z = p.z - v.z;
  return { x: v.w / 2 + (x * v.cos + z * v.sin) * v.k, y: v.h / 2 + (-x * v.sin + z * v.cos) * v.k };
}
