/** Scene sizes to choose from, sharpest first. */
const SIZES = [1, 0.92, 0.85, 0.7, 0.58];
/**
 * Frames left out after a change, frames timed together, and the frame times in milliseconds that are too slow and that leave room for more. A screen that shows 60 pictures
 * a second takes 16.7 for each. The two slowest of every 45 do not count, so that a hitch costs no sharpness; past that, 17 means that a third one was late: where a phone that is getting warm starts to slip.
 * Above the last one, small steps are not worth trying.
 */
const SETTLE = 12, SAMPLE = 45, SLOW = 17, EASY = 16.95, FAR = 24;
/** How many easy spells in a row, of three quarters of a second each, before a larger picture is tried again. Each failure doubles it. */
const PATIENT = 14, MOST = 224;
/** In spells too: a size that has to be given up again so soon after it was tried counts as a failure, and after how many a slow pace is no longer accepted. */
const SOON = 27, WEARS = 80;

/**
 * Trades sharpness for smoothness, but only where that works. When frames run slow it tries a smaller picture and
 * times it: a phone held to 30 frames a second to save power gains nothing, so it goes straight back to full size.
 * After a good while at ease it tries the next size up again, so that one bad moment does not cost sharpness for good.
 */
export class Sharpness {
  private size = 0;
  /** Frames and their time in this spell, and its two slowest. */
  private count = 0; private sum = 0; private top = 0; private next = 0;
  /** Spells since the last change that mattered, and whether that was a step up. */
  private calm = 0; private rose = false;
  /** Frame time at the size being compared against, and that size. */
  private before = 0; private from = 0;
  private mode: 'watch' | 'try' | 'climb' = 'watch'; private easy = 0; private patience = PATIENT;
  private readonly sizes: number[];
  /** Frame time that has been accepted; only something clearly slower starts another search. */
  private accepted = SLOW;
  /** How long it stays accepted. Doubled by each smaller picture that gained nothing, as on a screen held to 30 pictures a second. */
  private wears = WEARS;

  /** `least` is the smallest size that may be used. */
  constructor(private readonly apply: (scale: number) => void, least = 0) { this.sizes = SIZES.filter((s, i) => !i || s >= least); }
  get scale(): number { return this.sizes[this.size]; }

  /** Call once a frame with how long it took, in milliseconds. */
  frame(ms: number): void {
    if (++this.count <= SETTLE) return;
    this.sum += ms; if (ms > this.top) { this.next = this.top; this.top = ms; } else if (ms > this.next) this.next = ms;
    if (this.count < SETTLE + SAMPLE) return;
    const pace = (this.sum - this.top - this.next) / (SAMPLE - 2); this.count = SETTLE; this.sum = this.top = this.next = 0;
    this.calm++; if (this.accepted > SLOW && this.calm > this.wears) { this.accepted = SLOW; this.calm = 0; }
    if (this.mode === 'watch') {
      if (pace > this.accepted && this.size < this.sizes.length - 1) {
        if (this.rose && this.calm < SOON) this.patience = Math.min(MOST, this.patience * 2);
        this.rose = false; this.before = pace; this.from = this.size; this.calm = 0; this.mode = 'try'; this.set(Math.min(this.sizes.length - 1, Math.max(pace > FAR ? 3 : 0, this.size + 1))); return;
      }
      this.easy = this.size && pace < EASY ? this.easy + 1 : 0;
      if (this.easy >= this.patience) { this.mode = 'climb'; this.set(this.size - 1); }
      return;
    }
    const climbed = this.mode === 'climb'; this.mode = 'watch';
    if (climbed) { if (pace > SLOW) { this.patience = Math.min(MOST, this.patience * 2); this.set(this.size + 1); } else { this.accepted = SLOW; this.rose = true; this.calm = 0; } return; }
    if (pace > EASY && pace > this.before * 0.95) { this.accepted = this.before * 1.3; this.calm = 0; this.wears = Math.min(WEARS * 8, this.wears * 2); this.set(this.from); return; }
    // Smaller is faster. Keep it, and go on if that was not enough.
    this.accepted = SLOW;
  }
  private set(size: number): void { this.size = size; this.count = 0; this.sum = this.top = this.next = 0; this.easy = 0; this.apply(this.sizes[size]); }
}
