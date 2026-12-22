import type { Course } from '../course/course';
import { YARD } from '../physics/types';
import type { Spot } from './caddie';

interface View { x: number; z: number; w: number; h: number; k: number }

/** The yardage book: the hole from above, or the green with its contours. */
export class YardageMap {
  readonly canvas = document.createElement('canvas');
  private readonly base = document.createElement('canvas');
  private baseKey = '';
  private view: View = { x: 0, z: 0, w: 1, h: 1, k: 1 };
  onPick: ((p: Spot) => void) | null = null;

  constructor(private readonly course: Course) {
    this.canvas.className = 'map';
    this.canvas.addEventListener('pointerdown', (e) => {
      const r = this.canvas.getBoundingClientRect(), v = this.view;
      this.onPick?.({ x: v.x + ((e.clientX - r.left) / r.width) * v.w, z: v.z + ((e.clientY - r.top) / r.height) * v.h });
    });
  }

  draw(cssWidth: number, cssHeight: number, ball: Spot, target: Spot, dots: { x: number; z: number; wet: boolean }[], path: Spot[] | null): void {
    const c = this.course, pin = c.pin, close = Math.hypot(ball.x - pin.x, ball.z - pin.z) < 32;
    let v: View;
    if (close) {
      const reach = Math.max(19, Math.abs(ball.x - c.greenCentre.x) + 4, Math.abs(ball.z - c.greenCentre.z) + 4);
      const k = Math.min(cssWidth, cssHeight) / (reach * 2);
      v = { k, w: cssWidth / k, h: cssHeight / k, x: c.greenCentre.x - cssWidth / k / 2, z: c.greenCentre.z - cssHeight / k / 2 };
    } else {
      const z1 = Math.min(12, ball.z + 12), z0 = c.greenCentre.z - 30, k = cssHeight / (z1 - z0);
      v = { k, h: z1 - z0, w: cssWidth / k, z: z0, x: (ball.x + pin.x) / 2 - cssWidth / k / 2 };
    }
    this.view = v;
    const dpr = Math.min(2, devicePixelRatio), W = Math.round(cssWidth * dpr), H = Math.round(cssHeight * dpr);
    this.canvas.width = W; this.canvas.height = H; this.canvas.style.width = `${cssWidth}px`; this.canvas.style.height = `${cssHeight}px`;
    const key = [W, H, v.x.toFixed(2), v.z.toFixed(2), v.k.toFixed(3)].join();
    if (key !== this.baseKey) { this.paintGround(W, H, v, close); this.baseKey = key; }
    const g = this.canvas.getContext('2d')!;
    g.drawImage(this.base, 0, 0);
    g.setTransform(dpr * v.k, 0, 0, dpr * v.k, -v.x * v.k * dpr, -v.z * v.k * dpr);
    const px = 1 / v.k;
    g.font = `600 ${11 * px}px "Archivo Variable", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (!close) {
      // Distance arcs from the ball.
      const far = Math.hypot(ball.x - pin.x, ball.z - pin.z) / YARD, a = Math.atan2(pin.z - ball.z, pin.x - ball.x);
      for (let d = far > 90 ? 50 : 25; d < far + 30; d += far > 90 ? 25 : 10) {
        g.strokeStyle = 'rgba(255,255,255,.34)'; g.lineWidth = px;
        g.beginPath(); g.arc(ball.x, ball.z, d * YARD, a - 0.28, a + 0.28); g.stroke();
        g.fillStyle = 'rgba(255,255,255,.9)'; g.fillText(String(d), ball.x + Math.cos(a + 0.31) * d * YARD, ball.z + Math.sin(a + 0.31) * d * YARD);
      }
    }
    g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 1.5 * px; g.setLineDash([5 * px, 4 * px]);
    g.beginPath(); g.moveTo(ball.x, ball.z); g.lineTo(target.x, target.z); g.stroke(); g.setLineDash([]);
    if (path && path.length > 2) { g.strokeStyle = '#ffd34d'; g.lineWidth = 2 * px; g.beginPath(); path.forEach((p, i) => (i ? g.lineTo(p.x, p.z) : g.moveTo(p.x, p.z))); g.stroke(); }
    for (const d of dots) { g.fillStyle = d.wet ? '#ff6b52' : 'rgba(255,255,255,.92)'; g.beginPath(); g.arc(d.x, d.z, 2.4 * px, 0, 7); g.fill(); }
    g.strokeStyle = '#fff'; g.lineWidth = 2 * px; g.beginPath(); g.arc(target.x, target.z, 7 * px, 0, 7); g.stroke();
    g.strokeStyle = '#141a14'; g.lineWidth = 2 * px; g.beginPath(); g.moveTo(pin.x, pin.z); g.lineTo(pin.x, pin.z - 15 * px); g.stroke();
    g.fillStyle = '#d5362b'; g.beginPath(); g.moveTo(pin.x, pin.z - 15 * px); g.lineTo(pin.x + 10 * px, pin.z - 11.5 * px); g.lineTo(pin.x, pin.z - 8 * px); g.fill();
    g.fillStyle = '#fff'; g.strokeStyle = '#141a14'; g.lineWidth = 1.5 * px; g.beginPath(); g.arc(ball.x, ball.z, 4.5 * px, 0, 7); g.fill(); g.stroke();
    g.setTransform(1, 0, 0, 1, 0, 0);
  }

  private paintGround(W: number, H: number, v: View, close: boolean): void {
    this.base.width = W; this.base.height = H;
    const ctx = this.base.getContext('2d')!, img = ctx.createImageData(W, H), f = this.course.fields, grad = { x: 0, y: 0, z: 0 };
    const step = close ? 0.05 : 0.5;
    for (let j = 0, o = 0; j < H; j++) for (let i = 0; i < W; i++, o += 4) {
      const x = v.x + (i / W) * v.w, z = v.z + (j / H) * v.h;
      const green = f.green.bilinear(x, z), h = this.course.height(x, z);
      let c = [88, 116, 60];
      const dry = f.dry.bilinear(x, z);
      c = [88 + 70 * dry, 116 + 22 * dry, 60 + 36 * dry];
      if (f.fairway.bilinear(x, z) > 0) c = [112, 148, 78];
      if (green > -1.4) c = [122, 160, 88];
      if (f.tee.bilinear(x, z) > 0) c = [122, 160, 88];
      if (green > 0) c = [156, 192, 116];
      if (f.sand.bilinear(x, z) > 0) c = [232, 216, 178];
      const wet = f.water.bilinear(x, z) > 0;
      if (wet) c = [70, 116, 142];
      this.course.gradient(x, z, grad);
      let l = wet ? 1 : 1 + Math.max(-0.4, Math.min(0.4, (grad.x * 0.9 + grad.z * -0.6) * (close ? 2.2 : 1.4)));
      // Contour every 5 cm on the green, 50 cm elsewhere.
      if (!wet && (!close || green > -1.4)) {
        const s = Math.hypot(grad.x, grad.z), near = Math.abs(h / step - Math.round(h / step)) * step;
        if (near < s * (v.w / W) * 0.75) l *= close ? 0.78 : 0.87;
      }
      img.data[o] = c[0] * l; img.data[o + 1] = c[1] * l; img.data[o + 2] = c[2] * l; img.data[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    ctx.setTransform((W / v.w), 0, 0, H / v.h, -v.x * (W / v.w), -v.z * (H / v.h));
    for (const t of this.course.data.trees) {
      ctx.fillStyle = t[4] ? 'rgba(40,66,40,.88)' : 'rgba(62,92,44,.85)';
      ctx.beginPath(); ctx.arc(t[0], t[1], t[3], 0, 7); ctx.fill();
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
}
