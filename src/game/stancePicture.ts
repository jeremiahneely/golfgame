import { SETUP_RANGE, type Setup } from '../physics/shot';
import { alignment } from '../actors/finesse';

/** Pixels to an inch in the picture, and where the middle of the stance and the ball's line sit. */
const INCH = 10, MIDDLE = 84, LINE = 88, GRIP = 50;
const clamp = (v: number, [lo, hi]: readonly [number, number]) => Math.max(lo, Math.min(hi, v)), half = (v: number) => Math.round(v * 2) / 2;

/**
 * The golfer's stance seen from above, with the target at the top, as the camera sees it. The ball drags up and down
 * between the feet, the clubhead turns as it is dragged sideways, and the hands drag ahead or behind.
 */
export class StancePicture {
  readonly element = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  private now: Setup = { face: 0, ball: 0, hands: 0 };
  /** A left-hander's stance is the same picture in a mirror. */
  set left(v: boolean) { this.mirrored = v; this.element.style.transform = v ? 'scaleX(-1)' : ''; }
  private mirrored = false;
  constructor(private readonly change: (c: Partial<Setup>) => void) {
    const e = this.element; e.setAttribute('viewBox', '0 0 124 168'); e.setAttribute('class', 'stance'); e.setAttribute('aria-hidden', 'true');
    e.innerHTML = `<path class="line" d="M${LINE} 164V10M${LINE - 5} 16L${LINE} 8L${LINE + 5} 16"/>
      <g data-p="feet"><path class="toes" d="M44 20V148"/><path class="shoe" d="M8 48c0-7 8-9 15-8 8 1 18-1 18 8s-10 9-18 9-15-2-15-9z"/><path class="shoe" d="M8 120c0-7 8-9 15-8 8 1 18-1 18 8s-10 9-18 9-15-2-15-9z"/></g>
      <path class="shaft" data-p="shaft"/><g data-p="head"><path class="blade" d="M-17 3.5Q-19-2-14-3L13-4.500Q19-4 18 3Q16 7 8 7L-10 5Z"/></g>
      <circle class="ball" r="6.500" cx="${LINE}" data-p="ball"/><circle class="hands" r="7" cx="${GRIP}" data-p="hands"/>`;
    let drag: { x: number; y: number; from: Setup; what: 'hands' | 'ball' | 'face' | null; hands: boolean } | null = null;
    e.addEventListener('pointerdown', (p) => {
      e.setPointerCapture(p.pointerId); p.preventDefault(); const r = e.getBoundingClientRect(), across = ((p.clientX - r.left) / r.width) * 124, hands = (this.mirrored ? 124 - across : across) < (GRIP + LINE) / 2 - 2;
      drag = { x: p.clientX, y: p.clientY, from: { ...this.now }, what: hands ? 'hands' : null, hands };
    });
    e.addEventListener('pointermove', (p) => {
      if (!drag) return; const k = 124 / e.getBoundingClientRect().width, dx = (p.clientX - drag.x) * k * (this.mirrored ? -1 : 1), dy = (p.clientY - drag.y) * k, f = drag.from;
      // The first few pixels say whether the ball is being moved or the face turned.
      if (!drag.what) { if (Math.hypot(dx, dy) < 5) return; drag.what = Math.abs(dx) > Math.abs(dy) ? 'face' : 'ball'; }
      const next = drag.what === 'face' ? { face: Math.round(clamp(f.face + dx * 0.8, SETUP_RANGE.face)) } : drag.what === 'ball' ? { ball: half(clamp(f.ball - dy / INCH, SETUP_RANGE.ball)) } : { hands: half(clamp(f.hands - dy / INCH, SETUP_RANGE.hands)) };
      const [key, v] = Object.entries(next)[0] as [keyof Setup, number]; if (this.now[key] !== v) this.change(next);
    });
    for (const t of ['pointerup', 'pointercancel']) e.addEventListener(t, () => { drag = null; });
  }
  show(s: Setup): void {
    this.now = { ...s }; const part = (n: string) => this.element.querySelector(`[data-p=${n}]`)!, ball = MIDDLE - s.ball * INCH, head = ball + 11, hands = MIDDLE - (1.8 + s.hands) * INCH;
    part('ball').setAttribute('cy', String(ball)); part('hands').setAttribute('cy', String(hands)); part('head').setAttribute('transform', `translate(${LINE} ${head}) rotate(${s.face})`);
    const a = (s.face * Math.PI) / 180; part('shaft').setAttribute('d', `M${GRIP} ${hands}L${LINE - 15 * Math.cos(a)} ${head - 15 * Math.sin(a)}`);
    part('feet').setAttribute('transform', `rotate(${-6 - alignment(s.face)} ${LINE} ${MIDDLE})`);
  }
}
