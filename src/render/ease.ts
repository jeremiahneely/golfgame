/** Pictures in a row that are judged together, half a second at 60, and the first ones after a change, which say nothing yet. */
const SPELL = 30, SETTLE = 4;
/** One late picture may be anything. Two in a spell, or three in four spells, mean that the graphics chip does not keep up. */
const LATE = 2, OFTEN = 3, BACK = 4;
/** A screen that asks for a picture less often than this, in milliseconds, is held back by the phone to save power, or by a browser that waits for the chip. */
const HELD = 25;
/** What one step up gives back, and how many spells without a late picture come before it. */
const UP = 0.02, CALM = 6;
/** How many spells a size that was too much is left alone, at first and at most. */
const WARY = 60, MOST = 480;
/** Spells at the smallest scene, no better for it, before that is given up, and how long the full size then stays. */
const VAIN = 10, REST = 120, LONGEST = REST * 16;
/** Spells on a slow screen before a smaller scene is tried against it, how many that gets, and how long until the next try after one in vain. */
const ASK = 2, TRY = 4, AGAIN = 120;
/** Spells at the smallest scene for the sake of its better pace, and otherwise before full size is tried against it, how many that takes, and the late pictures a spell below which there is nothing to win. */
const KEEP = 40, PROOF = 20, FEW = 0.1;

/**
 * Keeps a phone at 60 pictures a second by drawing the scene a little smaller as soon as pictures come late, and larger again by small steps once they have not for a while.
 * It goes by single late pictures, not by the average, which hides them: 55 a second on paper is a stutter every fifth of a second. A change of size costs nothing (`narrow` in
 * gpu/film.ts) and the picture put together from the scene keeps its own, so the steps can be as many as it takes, and too small to see.
 */
export class Ease {
  private size = 1; private seen = -SETTLE; private late = 0; private readonly before: number[] = []; private calm = 0; private rest = 0; private pause = REST;
  private readonly ticks: number[] = [];
  /** The smallest size that was too much of late, for how many spells it is left alone, how long the next time, and the one before it, which is remembered for longer. */
  private wall = Infinity; private wary = 0; private longer = WARY; private was = Infinity;
  /** Late pictures in a spell when the scene was last of full size, and how many spells it has been at its smallest without gain. */
  private first = 0; private vain = 0;
  /** Time a picture took on average in this spell, when the scene was last of full size, and at its smallest. Where every picture is late, only this tells whether a smaller scene helps. */
  private sum = 0; private pace = 0; private whole = 0; private small = 0;
  /** Spells stayed at the smallest scene for its better pace, before full size is tried again all the same. */
  private kept = 0;
  /** Spells in a row on a slow screen, and how many it takes before a smaller scene is tried. */
  private slow = 0; private ask = ASK; private again = AGAIN;
  /** Spells and late pictures at the smallest scene, or at full size while `rate`, the late pictures a spell at the smallest, is held against it. */
  private spells = 0; private lates = 0; private rate = -1; private proof = PROOF;
  /** `least` is the smallest size that may be used, as a share of the full one. `drawn` is the least time between two pictures that the game itself keeps to, in milliseconds. */
  constructor(private readonly apply: (scale: number) => void, private readonly least: number, private readonly drawn = 10) {}
  get scale(): number { return this.size; }

  /** Call each time the screen asks for a picture, drawn or not, with the time since it last did. */
  tick(ms: number): void { if (this.ticks.length < SPELL * 2) this.ticks.push(ms); }

  /** Call for every picture drawn, with the time since the one before. */
  frame(ms: number): void {
    const due = this.due(); if (this.seen >= 0) this.sum += ms; if (++this.seen > 0 && ms > due * 1.45) this.late++;
    if (this.seen < SPELL || this.least >= 1) return;
    const { late } = this; this.pace = this.sum / SPELL; this.sum = 0; if (this.size === 1) this.whole = this.pace; this.seen = this.late = 0; this.ticks.length = 0; if (this.wary > 0 && !--this.wary) this.wall = Infinity;
    if (due > HELD) { this.held(); return; } this.slow = 0; if (this.size < 1) this.ask = ASK;
    if (this.rest > 0) { this.rest--; return; } if (this.weigh(late)) return;
    this.before.push(late); if (this.before.length > BACK) this.before.shift();
    if (late >= LATE || this.before.reduce((a, b) => a + b, 0) >= OFTEN) { this.calm = 0; this.down(late); return; }
    this.vain = 0; if (late) { this.calm = 0; return; }
    if (++this.calm >= CALM && this.size < 1 && Math.min(1, this.size + UP) < this.wall) { this.calm = 0; this.set(this.size + UP); }
  }
  /** The time between two pictures when none is late: as long as the screen takes, or several times that where the game leaves some out. */
  private due(): number { const t = this.ticks; if (!t.length) return 1000 / 60; const mid = [...t].sort((a, b) => a - b)[t.length >> 1]; return mid * Math.max(1, Math.ceil((this.drawn * 0.99) / mid)); }
  /** The screen asks seldom: the phone holds it back, or the browser waits for the chip. Only a smaller scene tells which, so it is tried, and after a try in vain ever more seldom. */
  private held(): void {
    if (++this.slow < (this.size > this.least ? this.ask : TRY)) return; this.slow = 0;
    if (this.size > this.least) { this.shun(); this.set(this.least); return; }
    if (this.pace < this.whole * 0.9 && ++this.kept < KEEP) return; this.kept = 0;
    this.ask = this.again; this.again = Math.min(LONGEST, this.again * 4); this.wall = Infinity; this.set(1);
  }
  /** At the smallest scene with pictures still late now and then, full size is tried against it: where it does no worse, the chip is not to blame. True while that settles the size. */
  private weigh(late: number): boolean {
    if (this.rate < 0) {
      if (this.size > this.least) { this.spells = this.lates = 0; return false; }
      this.lates += late; if (++this.spells < this.proof) return false;
      const rate = this.lates / this.spells; this.spells = this.lates = 0; if (rate < FEW) return false;
      this.small = this.pace; this.rate = rate; this.wall = Infinity; this.set(1); return true;
    }
    this.spells++; this.lates += late; const worse = this.lates > Math.max(3, this.rate * this.spells * 2.5) || (this.spells > 1 && this.pace > this.small * 1.1); if (!worse && this.spells < PROOF) return true;
    this.rate = -1; this.spells = this.lates = 0;
    if (worse) { this.proof = Math.min(LONGEST, this.proof * 2); this.set(this.least); } else this.leave();
    return true;
  }
  private down(late: number): void {
    if (this.size === 1) this.first = late;
    if (this.size > this.least) { this.shun(); this.vain = 0; this.set(this.size - (late >= 10 ? 0.12 : late >= 4 ? 0.07 : 0.04)); return; }
    // No better at its smallest than at full size: the time goes somewhere else, and the sharpness comes back.
    if (late < this.first * 0.8 || this.pace < this.whole * 0.9) { this.vain = 0; return; }
    if (++this.vain >= VAIN) { this.vain = 0; this.leave(); this.set(1); }
  }
  /** Just under a size that was too much is where to stay, and each time it turns out to be too much again it is left alone for longer. */
  private shun(): void { this.longer = Math.abs(this.size - this.was) < 0.05 ? Math.min(MOST, this.longer * 2) : WARY * 2; this.wall = this.was = this.size; this.wary = this.longer; }
  /** Leaves the size as it is for a while, because it makes no difference. */
  private leave(): void { this.rest = this.pause; this.pause = Math.min(LONGEST, this.pause * 2); this.wall = Infinity; }
  private set(size: number): void { const to = Math.round(Math.min(1, Math.max(this.least, size)) * 1000) / 1000; if (to === this.size) return; this.size = to; this.seen = -SETTLE; this.sum = 0; this.before.length = 0; this.apply(to); }
}
