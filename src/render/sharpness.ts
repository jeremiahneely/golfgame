/** Scene sizes to choose from, sharpest first. */
const SIZES = [1, 0.85, 0.7, 0.58];
const SETTLE = 12, SAMPLE = 45, SLOW = 21;

/**
 * Trades sharpness for smoothness, but only where that works. When frames run slow it tries a smaller picture and
 * times it: a phone held to 30 frames a second to save power gains nothing, so it goes straight back to full size.
 */
export class Sharpness {
  private size = 0;
  private count = 0; private sum = 0;
  /** Frame time at the size being compared against, and that size. */
  private before = 0; private from = 0;
  private mode: 'watch' | 'try' = 'watch';
  /** Frame time that has been accepted; only something clearly slower starts another search. */
  private accepted = SLOW;

  constructor(private readonly apply: (scale: number) => void) {}
  get scale(): number { return SIZES[this.size]; }

  /** Call once a frame with how long it took, in milliseconds. */
  frame(ms: number): void {
    if (++this.count <= SETTLE) return;
    this.sum += ms; if (this.count < SETTLE + SAMPLE) return;
    const pace = this.sum / SAMPLE; this.count = SETTLE; this.sum = 0;
    if (this.mode === 'watch') {
      if (pace > this.accepted && this.size < SIZES.length - 1) { this.before = pace; this.from = this.size; this.mode = 'try'; this.set(Math.min(SIZES.length - 1, Math.max(2, this.size + 1))); }
      return;
    }
    this.mode = 'watch';
    if (pace > this.before * 0.92) { this.accepted = this.before * 1.3; this.set(this.from); return; }
    // Smaller is faster. Keep it, then look again only if things get worse.
    this.accepted = Math.max(SLOW, pace * 1.2);
  }
  private set(size: number): void { this.size = size; this.count = 0; this.sum = 0; this.apply(SIZES[size]); }
}
