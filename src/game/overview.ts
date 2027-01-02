import type { Course } from '../course/course';
import { paintGround, screen, ground, type View } from './map';
import type { Spot } from './caddie';
import { sideways } from './hud';

/** Where everything that moves is, when the map is opened. */
export interface Whereabouts {
  /** The tee being played from, and the hole, or null off the course. */
  tee: string; hole: number | null;
  me: Spot & { facing: number };
  ball: Spot | null; cart: Spot | null; drinks: Spot[];
  friends: (Spot & { name: string; colour: string })[];
}
type Kind = 'tee' | 'green' | 'food' | 'practice' | 'cart' | 'ball' | 'friend';
/** Something marked on the map. `weight` settles whose label wins where two would overlap: the higher. */
interface Mark { x: number; z: number; kind: Kind; badge: string; label: string; weight: number; colour?: string; always?: boolean }

/** Pixels painted for the whole course, which is enough to move about on while a sharper piece is painted. */
const WHOLE = 700_000;
const CLOSEST = 6;

/** The whole course from above, to drag and pinch about, with the tees, the food and the practice ground marked. */
export class CourseMap {
  readonly canvas = document.createElement('canvas');
  private readonly whole = document.createElement('canvas');
  private readonly near = document.createElement('canvas');
  private wholeView: View | null = null;
  private nearView: View | null = null;
  /** The corners of everything worth showing. */
  private readonly corners: Spot[];
  private view: View = { x: 0, z: 0, k: 1, sin: 0, cos: 1, w: 1, h: 1 };
  private fitted = 1;
  private where: Whereabouts | null = null;
  private marks: Mark[] = [];
  private readonly fingers = new Map<number, { x: number; y: number }>();
  private settle = 0; private frame = 0;

  constructor(private readonly course: Course) {
    this.canvas.className = 'courseplan';
    this.canvas.setAttribute('role', 'img'); this.canvas.setAttribute('aria-label', `Map of ${course.data.name}`);
    const pad = 25, points = [...course.data.bounds, ...course.data.tees.flatMap((t) => t.outline)];
    const xs = points.map((p) => p[0]), zs = points.map((p) => p[1]);
    const x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, z0 = Math.min(...zs) - pad, z1 = Math.max(...zs) + pad;
    this.corners = [{ x: x0, z: z0 }, { x: x1, z: z0 }, { x: x1, z: z1 }, { x: x0, z: z1 }];
    this.listen();
  }

  /** The buttons under the map. */
  controls(close: () => void): HTMLElement {
    const bar = document.createElement('div'); bar.className = 'mapbar';
    const button = (text: string, label: string, cls: string, act: () => void) => {
      const b = document.createElement('button'); b.textContent = text; b.className = cls; b.setAttribute('aria-label', label); b.onclick = act; bar.append(b);
    };
    button('−', 'Zoom out', 'step', () => this.zoom(1 / 1.6));
    button('+', 'Zoom in', 'step', () => this.zoom(1.6));
    button('Me', 'Find me', '', () => this.findMe());
    button('Course', 'Show the whole course', '', () => { this.fit(); this.changed(); });
    button('Close', 'Close the map', 'go', close);
    return bar;
  }

  /** Shows the whole course. The canvas must be on the page, so that it has a size. */
  open(where: Whereabouts): void {
    this.where = where; this.marks = this.gather(where); this.fingers.clear();
    this.size(); this.fit(); this.fill();
    // The panel is on the screen before the course is painted, which takes a moment on a phone.
    this.changed();
  }
  close(): void { clearTimeout(this.settle); cancelAnimationFrame(this.frame); this.frame = 0; this.fingers.clear(); }
  resize(): void { if (!this.where) return; this.size(); this.fit(); this.fill(); this.changed(); }

  private size(): void {
    const w = Math.max(1, this.canvas.clientWidth), h = Math.max(1, this.canvas.clientHeight), dpr = Math.min(2, devicePixelRatio);
    this.view = { ...this.view, w, h }; this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr); this.nearView = null;
  }

  /** North is kept at the top unless a quarter turn would show the course much larger. */
  private fit(): void {
    const [a, , c] = this.corners, { w, h } = this.view, dx = c.x - a.x, dz = c.z - a.z;
    const straight = Math.min(w / dx, h / dz), turned = Math.min(w / dz, h / dx), turn = turned > straight * 1.15;
    this.fitted = turn ? turned : straight;
    this.view = { x: (a.x + c.x) / 2, z: (a.z + c.z) / 2, k: this.fitted, sin: turn ? 1 : 0, cos: turn ? 0 : 1, w, h };
    if (this.wholeView && this.wholeView.sin !== this.view.sin) this.wholeView = null;
    this.nearView = null;
  }

  /** On a phone held sideways, opens near the golfer, as large as the width allows, because a whole course is a small square in the middle of a low screen. */
  private fill(): void {
    if (!sideways()) return;
    const v = this.view, me = this.where!.me, [a, , c] = this.corners, dx = c.x - a.x, dz = c.z - a.z, [across, down] = v.sin ? [dz, dx] : [dx, dz], k = v.k = Math.min(this.fitted * 2, Math.max(v.w / across, v.h / down));
    const near = (at: number, lo: number, hi: number, shown: number) => (hi - lo <= shown ? (lo + hi) / 2 : Math.max(lo + shown / 2, Math.min(hi - shown / 2, at)));
    v.x = near(me.x, a.x, c.x, (v.sin ? v.h : v.w) / k); v.z = near(me.z, a.z, c.z, (v.sin ? v.w : v.h) / k);
  }

  private findMe(): void {
    const me = this.where!.me; this.view = { ...this.view, x: me.x, z: me.z, k: Math.max(this.view.k, Math.min(CLOSEST, 2.2)) }; this.changed();
  }

  /** Zooms by `by`, keeping what is under `px, py` where it is. */
  private zoom(by: number, px = this.view.w / 2, py = this.view.h / 2): void {
    const v = this.view, at = ground(v, px, py), k = Math.max(this.fitted * 0.85, Math.min(CLOSEST, v.k * by));
    v.k = k; const now = ground(v, px, py); v.x += at.x - now.x; v.z += at.z - now.z; this.changed();
  }
  private drag(dx: number, dy: number): void {
    const v = this.view, from = ground(v, v.w / 2 - dx, v.h / 2 - dy), [a, , c] = this.corners;
    v.x = Math.max(a.x, Math.min(c.x, from.x)); v.z = Math.max(a.z, Math.min(c.z, from.z)); this.changed();
  }

  private listen(): void {
    const c = this.canvas, at = (e: { clientX: number; clientY: number }) => { const r = c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    c.addEventListener('pointerdown', (e) => {
      c.setPointerCapture(e.pointerId); this.fingers.set(e.pointerId, at(e));
    });
    c.addEventListener('pointermove', (e) => {
      const was = this.fingers.get(e.pointerId); if (!was) return;
      const now = at(e), other = [...this.fingers].find(([id]) => id !== e.pointerId)?.[1];
      this.fingers.set(e.pointerId, now);
      if (!other) { this.drag(now.x - was.x, now.y - was.y); return; }
      const before = Math.hypot(was.x - other.x, was.y - other.y), after = Math.hypot(now.x - other.x, now.y - other.y);
      this.drag((now.x - was.x) / 2, (now.y - was.y) / 2);
      if (before > 10) this.zoom(after / before, (now.x + other.x) / 2, (now.y + other.y) / 2);
    });
    for (const t of ['pointerup', 'pointercancel'] as const) c.addEventListener(t, (e) => { this.fingers.delete(e.pointerId); this.changed(); });
    c.addEventListener('wheel', (e) => { e.preventDefault(); const p = at(e); this.zoom(Math.exp(-e.deltaY * 0.0015), p.x, p.y); }, { passive: false });
  }

  /** Draws on the next frame, and sharpens once the map has been still for a moment. */
  private changed(): void {
    this.frame ||= requestAnimationFrame(() => { this.frame = 0; this.draw(); });
    clearTimeout(this.settle); this.settle = window.setTimeout(() => this.sharpen(), 180);
  }

  private paintWhole(): View {
    if (this.wholeView) return this.wholeView;
    const [a, , c] = this.corners, { sin, cos } = this.view, dx = c.x - a.x, dz = c.z - a.z;
    const k = Math.min(2, Math.sqrt(WHOLE / (dx * dz)));
    const view: View = { x: (a.x + c.x) / 2, z: (a.z + c.z) / 2, k, sin, cos, w: Math.round((sin ? dz : dx) * k), h: Math.round((sin ? dx : dz) * k) };
    paintGround(this.course, this.whole, view, false, 1, false);
    return (this.wholeView = view);
  }
  private sharpen(): void {
    if (!this.canvas.isConnected || this.fingers.size) return;
    const v = this.view; if (!this.wholeView || v.k < this.wholeView.k * 1.25) return;
    const n = this.nearView; if (n && n.x === v.x && n.z === v.z && n.k === v.k) return;
    this.nearView = { ...v };
    paintGround(this.course, this.near, this.nearView, false, Math.min(1.5, devicePixelRatio), v.k > 2);
    this.draw();
  }

  private draw(): void {
    if (!this.canvas.isConnected) return;
    const v = this.view, g = this.canvas.getContext('2d')!, dpr = this.canvas.width / v.w, whole = this.paintWhole();
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#26331f'; g.fillRect(0, 0, v.w, v.h);
    const lay = (image: HTMLCanvasElement, from: View) => {
      const s = v.k / from.k, at = screen(v, from); g.drawImage(image, at.x - (from.w * s) / 2, at.y - (from.h * s) / 2, from.w * s, from.h * s);
    };
    lay(this.whole, whole); if (this.nearView && v.k >= whole.k * 1.25) lay(this.near, this.nearView);
    // What is not the golf course is dimmed.
    g.beginPath(); g.rect(0, 0, v.w, v.h);
    this.course.data.bounds.forEach(([x, z], i) => { const s = screen(v, { x, z }); if (i) g.lineTo(s.x, s.y); else g.moveTo(s.x, s.y); });
    g.closePath(); g.fillStyle = 'rgba(8,14,11,.42)'; g.fill('evenodd');
    this.drawMarks(g);
  }

  private gather(w: Whereabouts): Mark[] {
    const c = this.course, out: Mark[] = [];
    for (const h of c.holes) {
      const playing = h.number === w.hole, mine = h.tee(w.tee);
      for (const t of h.tees) out.push({ x: t.x, z: t.z, kind: 'tee', badge: t === mine ? String(h.number) : '', label: `${h.number} ${t.name}`, weight: (t === mine ? 40 : 10) + (playing ? 20 : 0), always: t === mine });
      out.push({ x: h.centre.x, z: h.centre.z, kind: 'green', badge: String(h.number), label: `${h.number} green`, weight: playing ? 45 : 15 });
    }
    for (const b of c.bars) out.push({ x: b.x, z: b.z, kind: 'food', badge: '', label: b.name, weight: 90, always: true });
    for (const d of w.drinks) out.push({ x: d.x, z: d.z, kind: 'food', badge: '', label: 'Drinks cart', weight: 70 });
    const range = c.data.practice.range;
    if (range) out.push({ x: range.tee[0], z: range.tee[1], kind: 'practice', badge: 'R', label: 'Driving range', weight: 80, always: true });
    for (const area of c.areas) {
      if (area.kind === 'range') continue;
      const n = area.holes.length, x = area.holes.reduce((s, h) => s + h.centre.x, 0) / n, z = area.holes.reduce((s, h) => s + h.centre.z, 0) / n;
      // Putting and chipping share a green on some courses.
      const same = out.find((m) => m.kind === 'practice' && Math.hypot(m.x - x, m.z - z) < 5);
      if (same) same.label += ` and ${area.name.toLowerCase()}`;
      else out.push({ x, z, kind: 'practice', badge: area.kind === 'putting' ? 'P' : 'C', label: area.name, weight: 75, always: true });
    }
    if (w.cart) out.push({ x: w.cart.x, z: w.cart.z, kind: 'cart', badge: '', label: 'Your cart', weight: 85 });
    if (w.ball) out.push({ x: w.ball.x, z: w.ball.z, kind: 'ball', badge: '', label: 'Your ball', weight: 95, always: true });
    for (const f of w.friends) out.push({ x: f.x, z: f.z, kind: 'friend', badge: '', label: f.name, colour: f.colour, weight: 88, always: true });
    return out.sort((a, b) => a.weight - b.weight);
  }

  private drawMarks(g: CanvasRenderingContext2D): void {
    const v = this.view, me = this.where!.me, close = v.k > 1.4;
    g.font = '700 11px "Archivo Variable", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const dot = (x: number, y: number, r: number, fill: string, stroke = '#141a14') => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = fill; g.fill(); g.lineWidth = 1.5; g.strokeStyle = stroke; g.stroke(); };
    // Lowest first, so that what matters most lies on top.
    for (const m of this.marks) {
      const { x, y } = screen(v, m);
      if (m.kind === 'tee') {
        if (m.badge) { dot(x, y, 8.5, '#f4f3ec'); g.fillStyle = '#141a14'; g.fillText(m.badge, x, y + 0.5); }
        else { g.fillStyle = '#f4f3ec'; g.strokeStyle = '#141a14'; g.lineWidth = 1; g.fillRect(x - 3, y - 3, 6, 6); g.strokeRect(x - 3, y - 3, 6, 6); }
      } else if (m.kind === 'green') {
        g.strokeStyle = '#141a14'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - 13); g.stroke();
        g.fillStyle = '#d5362b'; g.beginPath(); g.moveTo(x, y - 13); g.lineTo(x + 9, y - 10); g.lineTo(x, y - 7); g.fill();
        if (v.k > 0.7) { g.fillStyle = '#fff'; g.strokeStyle = 'rgba(10,16,12,.85)'; g.lineWidth = 3; g.strokeText(m.badge, x, y + 8); g.fillText(m.badge, x, y + 8); }
      } else if (m.kind === 'food') {
        dot(x, y, 10, '#ffb23e');
        // A fork and a knife.
        g.strokeStyle = '#141a14'; g.lineWidth = 1.5; g.beginPath();
        for (const dx of [-4.5, -2.5]) { g.moveTo(x + dx, y - 5); g.lineTo(x + dx, y - 1); }
        g.moveTo(x - 3.5, y - 2); g.lineTo(x - 3.5, y + 5.5); g.moveTo(x + 3, y + 5.5); g.lineTo(x + 3, y - 5.5); g.quadraticCurveTo(x + 6, y - 2, x + 3, y + 0.5); g.stroke();
      } else if (m.kind === 'practice') {
        g.fillStyle = '#7fd0ff'; g.strokeStyle = '#141a14'; g.lineWidth = 1.5; g.beginPath(); g.roundRect(x - 9, y - 9, 18, 18, 4); g.fill(); g.stroke(); g.fillStyle = '#141a14'; g.fillText(m.badge, x, y + 0.5);
      } else if (m.kind === 'cart') {
        g.fillStyle = '#f4f3ec'; g.strokeStyle = '#141a14'; g.lineWidth = 1.5; g.beginPath(); g.roundRect(x - 8, y - 6, 16, 9, 2); g.fill(); g.stroke(); dot(x - 4, y + 4.5, 2.6, '#141a14', '#f4f3ec'); dot(x + 4, y + 4.5, 2.6, '#141a14', '#f4f3ec');
      } else if (m.kind === 'ball') dot(x, y, 4.5, '#fff');
      else dot(x, y, 6, m.colour!);
    }
    // The golfer, with the way they are facing.
    const at = screen(v, me), ahead = screen(v, { x: me.x + Math.sin(me.facing) * 10, z: me.z + Math.cos(me.facing) * 10 });
    const turn = Math.atan2(ahead.y - at.y, ahead.x - at.x);
    g.fillStyle = 'rgba(255,90,51,.4)'; g.beginPath(); g.moveTo(at.x, at.y); g.arc(at.x, at.y, 22, turn - 0.5, turn + 0.5); g.fill();
    dot(at.x, at.y, 7, '#ff5a33', '#fff');
    this.drawLabels(g, close);
  }

  /** Names, the most important first, leaving out any that would sit on another. Tee boxes are named only up close. */
  private drawLabels(g: CanvasRenderingContext2D, close: boolean): void {
    const v = this.view, taken: [number, number, number, number][] = [];
    g.font = '600 12px "Archivo Variable", sans-serif';
    for (let i = this.marks.length - 1; i >= 0; i--) {
      const m = this.marks[i];
      if (m.kind === 'green' || (m.kind === 'tee' && !close) || (!m.always && !close)) continue;
      const { x, y } = screen(v, m); if (x < 0 || y < 0 || x > v.w || y > v.h) continue;
      const w = g.measureText(m.label).width + 10, box: [number, number, number, number] = [x - w / 2, y + 11, x + w / 2, y + 28];
      if (taken.some((t) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1])) continue;
      taken.push(box);
      g.fillStyle = 'rgba(13,21,18,.82)'; g.beginPath(); g.roundRect(box[0], box[1], w, 17, 3); g.fill();
      g.fillStyle = '#f4f3ec'; g.fillText(m.label, x, box[1] + 9);
    }
  }
}
