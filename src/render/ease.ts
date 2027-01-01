/** Pictures in a row that are judged together, half a second at 60, and the first ones after a change, which say nothing yet. */
const SPELL = 30, SETTLE = 4;
/** One late picture may be anything. Two in a spell, or three in four spells, mean that the graphics chip does not keep up. */
const LATE = 2, OFTEN = 3, BACK = 4;
/** A screen that asks for a picture less often than this, in milliseconds, is held back by the phone to save power, and a smaller scene gains nothing. */
const HELD = 25;
/** What one step up gives back, and how many spells without a late picture come before it. */
const UP = 0.02, CALM = 6;
/** How many spells a size that was too much is left alone, at first and at most. */
const WARY = 60, MOST = 480;
/** Spells at the smallest scene, no better for it, before that is given up, and how long the full size then stays. */
const VAIN = 10, REST = 120;

/**
 * Keeps a phone at 60 pictures a second by drawing the scene a little smaller as soon as pictures come late, and larger again by small steps once they have not for a while.
 * It goes by single late pictures, not by the average, which hides them: 55 a second on paper is a stutter every fifth of a second. A change of size costs nothing (`narrow` in
 * gpu/film.ts) and the picture put together from the scene keeps its own, so the steps can be as many as it takes, and too small to see.
 */
export class Ease {
  private size = 1; private seen = -SETTLE; private late = 0; private readonly before: number[] = []; private calm = 0; private rest = 0; private pause = REST;
  private readonly ticks: number[] = [];
  /** The smallest size that was too much of late, for how many spells it is left alone, and how long the next time. */
  private wall = Infinity; private wary = 0; private longer = WARY;
  /** Late pictures in a spell when the scene was last of full size, and how many spells it has been at its smallest without gain. */
  private first = 0; private vain = 0;
  /** `least` is the smallest size that may be used, as a share of the full one. `drawn` is the least time between two pictures that the game itself keeps to, in milliseconds. */
  constructor(private readonly apply: (scale: number) => void, private readonly least: number, private readonly drawn = 10) {}
  get scale(): number { return this.size; }

  /** Call each time the screen asks for a picture, drawn or not, with the time since it last did. */
  tick(ms: number): void { if (this.ticks.length < SPELL * 2) this.ticks.push(ms); }

  /** Call for every picture drawn, with the time since the one before. */
  frame(ms: number): void {
    const due = this.due(); if (++this.seen > 0 && ms > due * 1.45) this.late++;
    if (this.seen < SPELL) return;
    const { late } = this; this.seen = this.late = 0; this.ticks.length = 0; if (this.wary > 0 && !--this.wary) this.wall = Infinity;
    if (due > HELD) return; if (this.rest > 0) { this.rest--; return; }
    this.before.push(late); if (this.before.length > BACK) this.before.shift();
    if (late >= LATE || this.before.reduce((a, b) => a + b, 0) >= OFTEN) { this.calm = 0; this.down(late); return; }
    this.vain = 0; if (late) { this.calm = 0; return; }
    if (++this.calm >= CALM && this.size < 1 && Math.min(1, this.size + UP) < this.wall) { this.calm = 0; this.set(this.size + UP); }
  }
  /** The time between two pictures when none is late: as long as the screen takes, or several times that where the game leaves some out. */
  private due(): number { const t = this.ticks; if (!t.length) return 1000 / 60; const mid = [...t].sort((a, b) => a - b)[t.length >> 1]; return mid * Math.max(1, Math.ceil((this.drawn * 0.99) / mid)); }
  private down(late: number): void {
    if (this.size === 1) this.first = late;
    if (this.size > this.least) {
      // Just under a size that was too much is where to stay, and each time it turns out to be too much again it is left alone for longer.
      if (Math.abs(this.size - this.wall) < 0.05 || this.longer === WARY) this.longer = Math.min(MOST, this.longer * 2); else this.longer = WARY * 2;
      this.wall = this.size; this.wary = this.longer; this.vain = 0; this.set(this.size - (late >= 10 ? 0.12 : late >= 4 ? 0.07 : 0.04)); return;
    }
    // No better at its smallest than at full size: the time goes somewhere else, and the sharpness comes back.
    if (late < this.first * 0.8) { this.vain = 0; return; }
    if (++this.vain >= VAIN) { this.vain = 0; this.rest = this.pause; this.pause = Math.min(REST * 16, this.pause * 2); this.wall = Infinity; this.set(1); }
  }
  private set(size: number): void { const to = Math.round(Math.min(1, Math.max(this.least, size)) * 1000) / 1000; if (to === this.size) return; this.size = to; this.seen = -SETTLE; this.before.length = 0; this.apply(to); }
}
