/** Every sound is synthesised, so there is nothing to download. */
export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private windGain!: GainNode;
  private noise!: AudioBuffer;
  private nextBird = 0;
  muted = false;

  /** Browsers only allow audio after a tap or key press. */
  unlock(): void {
    if (this.ctx) { void this.ctx.resume(); return; }
    try { this.ctx = new AudioContext(); } catch { return; }
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.7; this.master.connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const low = c.createBiquadFilter(); low.type = 'lowpass'; low.frequency.value = 420;
    this.windGain = c.createGain(); this.windGain.gain.value = 0.02;
    src.connect(low).connect(this.windGain).connect(this.master); src.start();
  }
  setMuted(m: boolean): void { this.muted = m; if (this.ctx) this.master.gain.value = m ? 0 : 0.7; }

  ambience(mph: number, time: number): void {
    if (!this.ctx) return;
    const gust = 0.7 + 0.3 * Math.sin(time * 0.5) * Math.sin(time * 0.23 + 1);
    this.windGain.gain.setTargetAtTime((0.012 + mph * 0.0065) * gust, this.ctx.currentTime, 0.4);
    if (time > this.nextBird) {
      if (this.nextBird) this.bird();
      this.nextBird = time + 3 + Math.random() * 9;
    }
  }
  private bird(): void {
    const c = this.ctx!, base = 2400 + Math.random() * 1800, n = 2 + ((Math.random() * 4) | 0), pan = c.createStereoPanner();
    pan.pan.value = Math.random() * 1.6 - 0.8; pan.connect(this.master);
    for (let i = 0; i < n; i++) {
      const t = c.currentTime + i * 0.13, o = c.createOscillator(), g = c.createGain();
      o.frequency.setValueAtTime(base, t); o.frequency.exponentialRampToValueAtTime(base * (0.75 + Math.random() * 0.6), t + 0.08);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.018, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0004, t + 0.1);
      o.connect(g).connect(pan); o.start(t); o.stop(t + 0.12);
    }
  }
  private burst(freq: number, q: number, gain: number, length: number, type: BiquadFilterType = 'bandpass', delay = 0): void {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0005, t + length);
    s.connect(f).connect(g).connect(this.master); s.start(t, Math.random()); s.stop(t + length);
  }
  private ping(freq: number, gain: number, length: number, delay = 0): void {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.frequency.value = freq; g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0004, t + length);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + length);
  }
  strike(power: number, sand: boolean, flush: number): void {
    if (sand) { this.burst(900, 0.6, 0.5, 0.22); this.burst(260, 0.8, 0.4, 0.16); return; }
    const k = 0.35 + 0.65 * power;
    this.burst(3100, 1.6, 0.9 * k * flush, 0.045); this.burst(1500, 1.2, 0.6 * k, 0.07); this.burst(240, 0.9, 0.5 * k, 0.09);
    this.ping(2650, 0.10 * k * flush, 0.09);
  }
  whoosh(): void { this.burst(520, 0.7, 0.05, 0.4); }
  putt(speed: number): void { const k = Math.min(1, 0.25 + speed / 6); this.burst(1900, 3, 0.4 * k, 0.03); this.ping(1250, 0.14 * k, 0.05); }
  bounce(speed: number, surface: string): void {
    const k = Math.min(1, speed / 14); if (k < 0.05) return;
    if (surface === 'sand') this.burst(700, 0.5, 0.35 * k, 0.12); else this.burst(170, 1, 0.8 * k, 0.09);
  }
  leaves(): void { for (let i = 0; i < 4; i++) this.burst(2600 + Math.random() * 2200, 0.8, 0.13, 0.12, 'bandpass', i * 0.05); }
  trunk(): void { this.burst(420, 3, 0.9, 0.09); this.ping(310, 0.2, 0.08); }
  splash(): void { this.burst(600, 0.5, 0.6, 0.5, 'lowpass'); this.burst(1700, 0.7, 0.3, 0.7, 'bandpass', 0.05); }
  pin(): void { this.ping(1750, 0.16, 0.35); this.ping(2900, 0.08, 0.2); }
  cup(): void { for (const [d, f] of [[0, 520], [0.07, 640], [0.15, 560], [0.2, 600]]) { this.ping(f, 0.22 - d * 0.6, 0.09, d); this.burst(1200, 2, 0.2 - d * 0.6, 0.04, 'bandpass', d); } }
  step(surface: string): void { this.burst(surface === 'sand' ? 900 : 620, 0.7, surface === 'green' ? 0.02 : 0.04, 0.09); }
}
