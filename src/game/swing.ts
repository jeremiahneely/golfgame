import { sideways } from './hud';

export type SwingStyle = 'drag' | 'tap';

/** How the player's motion compared with the plan, before it becomes golf. */
export interface SwingResult {
  /** Length of the backswing on the meter, 0 to 1.1. */
  length: number;
  /** Offline movement at impact: -1 far left, 1 far right. */
  side: number;
  /** Downswing time over the ideal. 1 is perfect tempo. */
  tempo: number;
}

const IDEAL_DOWNSWING = 0.26;
const TAP_RISE = 1.15;

/**
 * The swing pad. Drag: pull back to the mark, then push through the ball.
 * Tap: one tap starts, one sets the length, one meets the ball. Both read the
 * same on touch and mouse because every measure is relative to the pad.
 */
export class SwingPad {
  readonly element: HTMLDivElement;
  private readonly canvas = document.createElement('canvas');
  private target = 1;
  /** Past this the ball hops, for a wood used to putt. */
  private limit: number | undefined;
  private active = false;
  private pointer: { id: number; x0: number; y0: number; top: number; topTime: number; topX: number } | null = null;
  private position = 0;
  private side = 0;
  private tap: { phase: 'back' | 'through'; start: number; top: number } | null = null;
  private cooldown = 0;
  onSwing: ((r: SwingResult) => void) | null = null;

  constructor(public style: SwingStyle, signal: AbortSignal) {
    this.element = document.createElement('div');
    this.element.className = 'pad'; this.element.tabIndex = 0;
    this.element.setAttribute('role', 'button'); this.element.setAttribute('aria-label', 'Swing pad');
    this.element.append(this.canvas);
    this.element.addEventListener('pointerdown', (e) => this.down(e));
    this.element.addEventListener('pointermove', (e) => this.move(e));
    this.element.addEventListener('pointerup', (e) => this.up(e));
    this.element.addEventListener('pointercancel', (e) => this.up(e));
    addEventListener('keydown', (e) => { if (this.active && e.code === 'Space' && !e.repeat) { e.preventDefault(); this.press(); } }, { signal });
  }

  start(target: number, limit?: number): void { this.target = target; this.limit = limit; this.active = true; this.drawn = ''; this.reset(); this.cooldown = performance.now() + 250; }
  stop(): void { this.active = false; this.reset(); }
  private reset(): void { this.pointer = null; this.tap = null; this.position = 0; this.side = 0; }
  /** Room is left at the foot for the buttons, which stand elsewhere on a sideways phone. */
  private get track(): number { return Math.max(110, this.element.clientHeight - (sideways() ? 62 : 84)); }

  private down(e: PointerEvent): void {
    if (!this.active || performance.now() < this.cooldown) return;
    e.preventDefault();
    if (this.style === 'tap') { this.press(); return; }
    this.element.setPointerCapture(e.pointerId);
    this.pointer = { id: e.pointerId, x0: e.clientX, y0: e.clientY, top: 0, topTime: e.timeStamp, topX: e.clientX };
  }

  private move(e: PointerEvent): void {
    const p = this.pointer;
    if (!p || p.id !== e.pointerId || !this.active) return;
    for (const c of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) {
      const pull = ((c.clientY - p.y0) / this.track) * 1.1;
      this.position = Math.max(-0.1, Math.min(1.1, pull));
      if (this.position >= p.top) {
        p.top = this.position; p.topTime = c.timeStamp; p.topX = c.clientX;
      }
      this.side = (c.clientX - p.topX) / (this.track * 0.55);
      if (p.top > 0.1 && pull <= 0) {
        this.finish({ length: p.top, side: clamp((c.clientX - p.topX) / Math.max(60, p.top * this.track) / 0.6), tempo: Math.max(0.02, (c.timeStamp - p.topTime) / 1000) / this.ideal(p.top) });
        return;
      }
    }
  }
  /** Shorter swings take less time to come down. */
  private ideal(top: number): number { return IDEAL_DOWNSWING * (0.55 + 0.45 * Math.min(1, top)); }

  private up(e: PointerEvent): void { if (this.pointer?.id === e.pointerId) this.reset(); }

  /** One tap or press of the space bar. */
  press(): void {
    if (!this.active || performance.now() < this.cooldown) return;
    const now = performance.now() / 1000;
    if (!this.tap) { this.tap = { phase: 'back', start: now, top: 0 }; return; }
    if (this.tap.phase === 'back') { this.tap = { phase: 'through', start: now, top: Math.max(0.08, this.position) }; return; }
    this.finish({ length: this.tap.top, side: clamp((this.position / 0.12) * -1), tempo: 1 });
  }

  private finish(r: SwingResult): void { this.active = false; this.reset(); this.onSwing?.(r); }

  update(): void {
    if (this.tap) {
      const t = performance.now() / 1000 - this.tap.start;
      if (this.tap.phase === 'back') {
        const k = t / TAP_RISE;
        this.position = k <= 1 ? 1.1 * k : 1.1 * (2 - k);
        if (k >= 2) this.reset();
      } else {
        this.position = this.tap.top - t * 1.25;
        if (this.position < -0.12) this.finish({ length: this.tap.top, side: 1, tempo: 1 });
      }
    }
    // Off the screen there is nothing to draw, and even asking for the size would cost a layout.
    if (this.active) this.draw();
  }

  /** What the picture shows now, so that a still one is not drawn again. */
  private drawn = '';
  private draw(): void {
    const w = this.element.clientWidth, h = this.element.clientHeight, dpr = Math.min(2, devicePixelRatio);
    if (!w) return; const key = [w, h, dpr, this.target, this.limit, this.position, this.side, !!this.pointer, !!this.tap].join(' '); if (key === this.drawn) return; this.drawn = key;
    const c = this.canvas, g = c.getContext('2d')!;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    const cx = w / 2, y0 = 34, L = this.track, y = (p: number) => y0 + (p / 1.1) * L;
    g.lineCap = 'round';
    g.strokeStyle = 'rgba(255,255,255,.22)'; g.lineWidth = 10; line(g, cx, y(0), cx, y(1.1));
    // The good zone around the planned length.
    g.strokeStyle = '#ff5a33'; g.lineWidth = 10; line(g, cx, y(Math.max(0.02, this.target - 0.03)), cx, y(Math.min(1.1, this.target + 0.03)));
    if (this.limit !== undefined) {
      g.lineCap = 'butt'; g.strokeStyle = 'rgba(255,176,32,.5)'; g.lineWidth = 10; line(g, cx, y(this.limit), cx, y(1.1));
      g.strokeStyle = '#ffb020'; g.lineWidth = 3; line(g, cx - 34, y(this.limit), cx + 34, y(this.limit)); g.lineCap = 'round';
    }
    g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 3; line(g, cx - 34, y(this.target), cx - 14, y(this.target)); line(g, cx + 14, y(this.target), cx + 34, y(this.target));
    g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 2; line(g, cx - 46, y(0), cx + 46, y(0));
    g.fillStyle = '#f6f6f1'; g.beginPath(); g.arc(cx, y(0), 7, 0, 7); g.fill();
    if (this.pointer || this.tap) {
      const px = cx + Math.max(-w / 2 + 20, Math.min(w / 2 - 20, this.pointer ? this.side * 60 : 0));
      g.fillStyle = Math.abs(this.position - this.target) < 0.03 ? '#ff5a33' : '#ffffff';
      g.beginPath(); g.arc(px, y(this.position), 15, 0, 7); g.fill();
    }
  }
}
const clamp = (v: number) => Math.max(-1, Math.min(1, v));
function line(g: CanvasRenderingContext2D, a: number, b: number, c: number, d: number): void { g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); }
